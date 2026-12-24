import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import type { Plugin } from 'vite';
import type { Icon } from '../src/core/imageGrid.ts';
import type { Level, Pack, PackResult, SheetMeta, SheetStyle, SheetSubject } from '../src/core/types.ts';
import { buildPuzzle, decodeSheet } from './pipeline.ts';

const LEVELS_DIR = path.resolve('levels');
const SHEETS_DIR = path.join(LEVELS_DIR, '_sheets');
const PACKS_DIR = path.join(LEVELS_DIR, '_packs');
const SAFE_ID = /^[a-z0-9-]+$/;
const MAX_SUBJECTS = 16;
const MAX_PACK_SUBJECTS = 60;
const GENERATE_TIMEOUT_MS = 5 * 60 * 1000;
/** Sayfadan çıkan ikon tek çözümlü bulmaca vermezse konu başına tekil yeniden üretim sayısı. */
const SINGLE_RETRIES = 2;
const REPLACE_ATTEMPTS = 3;
/** Model istenen ızgarayı tutturamazsa sayfa başına üretim denemesi. */
const SHEET_ATTEMPTS = 3;

// Yerel üretici aynı anda tek iş yürütür; üretim isteklerini sıraya diz.
let generationQueue: Promise<unknown> = Promise.resolve();
function queued<T>(job: () => Promise<T>): Promise<T> {
  const run = generationQueue.then(job, job);
  generationQueue = run.catch(() => undefined);
  return run;
}

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function slugify(text: string): string {
  const map: Record<string, string> = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' };
  const slug = text
    .toLocaleLowerCase('tr')
    .replace(/[çğıöşü]/g, (ch) => map[ch])
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'seviye';
}

function sheetLayout(count: number): { cols: number; rows: number } {
  // Model kare tuvali kare ızgarayla doldurur; satır sayısı da sütun sayısına eşit tutulur.
  // Konu sayısı ızgarayı doldurmuyorsa sondaki hücreler kullanılmaz.
  const cols = Math.ceil(Math.sqrt(count));
  return { cols, rows: cols };
}

export function buildPrompt(subjects: string[], style: SheetStyle): string {
  const { cols, rows } = sheetLayout(subjects.length);
  const look =
    style === 'kontur'
      ? 'Each icon is 1-bit black and white pixel art drawn with thick black outlines on a coarse 32x32 pixel grid with large crisp square pixels, no anti-aliasing, no gradients.'
      : 'Each icon is a solid black silhouette with flat bold chunky shapes, no gradients, no fine details, no thin lines. Each icon is a large close-up that fills a square frame.';
  if (subjects.length === 1) {
    return `A single icon of a ${subjects[0]}, centered on a pure white background with clear white margins. ${look} No text, no borders.`;
  }
  const rowTexts: string[] = [];
  for (let r = 0; r * cols < subjects.length; r++) {
    rowTexts.push(`Row ${r + 1}: ${subjects.slice(r * cols, (r + 1) * cols).join(', ')}.`);
  }
  return (
    `A sprite sheet of icons arranged in a strict grid of ${cols} columns and ${rows} rows on a pure white background. ` +
    `Each icon is centered in its own equal cell with clear white margins, no text, no borders, no grid lines. ${look} ` +
    rowTexts.join(' ')
  );
}

function runQwen(prompt: string, outFile: string, quality: boolean): Promise<number | null> {
  const args = [prompt, '--cikti', outFile];
  if (!quality) args.push('--turbo');
  return new Promise((resolve, reject) => {
    execFile('qwen-image', args, { timeout: GENERATE_TIMEOUT_MS }, (err, stdout, stderr) => {
      if (err) {
        reject(new HttpError(502, `qwen-image başarısız: ${(stderr || err.message).trim().slice(-400)}`));
        return;
      }
      let seed: number | null = null;
      try {
        const info = JSON.parse(stdout.slice(stdout.indexOf('{')));
        seed = info.gorseller?.[0]?.seed ?? null;
      } catch {
        // Seed yalnızca bilgi amaçlı; okunamazsa üretim yine de geçerli.
      }
      resolve(seed);
    });
  });
}

/**
 * Bir ikon sayfası üretir, üst verisini yazar ve dilimlenmiş ikonları döndürür.
 * Model istenen ızgarayı tutturamazsa (örn. 4×4 yerine 3×4 çizerse) görseli atıp
 * yeniden üretir; hiçbir denemede tutmazsa null döner.
 */
async function createSheet(
  subjects: SheetSubject[],
  style: SheetStyle,
  quality: boolean,
): Promise<{ meta: SheetMeta; icons: (Icon | null)[] } | null> {
  const layout = sheetLayout(subjects.length);
  await fs.mkdir(SHEETS_DIR, { recursive: true });
  for (let attempt = 0; attempt < SHEET_ATTEMPTS; attempt++) {
    const id = `sayfa-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
    const file = path.join(SHEETS_DIR, `${id}.png`);
    const seed = await runQwen(buildPrompt(subjects.map((s) => s.en), style), file, quality);
    const { icons, fits } = decodeSheet(await fs.readFile(file), layout.cols, layout.rows);
    const filled = icons.slice(0, subjects.length).every(Boolean);
    if (!fits || !filled) {
      console.warn(`[karala] ${id} ${layout.cols}×${layout.rows} ızgaraya uymuyor, yeniden üretiliyor.`);
      await fs.rm(file, { force: true });
      continue;
    }
    const meta: SheetMeta = { id, file: `${id}.png`, ...layout, subjects, style, seed, createdAt: new Date().toISOString() };
    await fs.writeFile(path.join(SHEETS_DIR, `${id}.json`), JSON.stringify(meta, null, 2));
    return { meta, icons };
  }
  return null;
}

async function writeLevel(fields: Omit<Level, 'id' | 'createdAt'>): Promise<Level> {
  const level: Level = {
    ...fields,
    id: `${slugify(fields.name)}-${fields.size}-${crypto.randomBytes(3).toString('hex')}`,
    createdAt: new Date().toISOString(),
  };
  await fs.mkdir(LEVELS_DIR, { recursive: true });
  await fs.writeFile(path.join(LEVELS_DIR, `${level.id}.json`), JSON.stringify(level, null, 2));
  return level;
}

/** Tek bir konu için ayrı görsel üretip bulmaca çıkarmayı dener. */
async function buildSingle(
  subject: SheetSubject,
  size: number,
  style: SheetStyle,
  quality: boolean,
  attempts: number,
): Promise<{ rows: string[]; difficulty: Level['difficulty']; sheet: string } | null> {
  for (let i = 0; i < attempts; i++) {
    const sheet = await createSheet([subject], style, quality);
    const built = sheet?.icons[0] ? buildPuzzle(sheet.icons[0], size) : null;
    if (sheet && built) return { ...built, sheet: sheet.meta.id };
  }
  return null;
}

/**
 * Konuları sayfalara böler. Model kare tuvali her zaman tam bir kare ızgarayla
 * doldurduğu için (2 konu istenince 2×2 çiziyor) yalnızca tam dolan kare
 * düzenler kullanılır: 16, 9, 4 ya da tek ikon.
 */
function sheetSizes(total: number): number[] {
  const sizes: number[] = [];
  let left = total;
  for (const size of [16, 9, 4, 1]) {
    while (left >= size) {
      sizes.push(size);
      left -= size;
    }
  }
  return sizes;
}

async function createPack(
  name: string,
  size: number,
  style: SheetStyle,
  subjects: SheetSubject[],
  quality: boolean,
): Promise<PackResult> {
  const pack: Pack = {
    id: `${slugify(name)}-${crypto.randomBytes(2).toString('hex')}`,
    name,
    size,
    style,
    createdAt: new Date().toISOString(),
  };
  const levels: Level[] = [];
  const failed: string[] = [];
  let start = 0;
  for (const count of sheetSizes(subjects.length)) {
    const chunk = subjects.slice(start, start + count);
    const chunkStart = start;
    start += count;
    // Sayfa ızgarayı tutturamazsa konular tek tek üretilir.
    const sheet = await createSheet(chunk, style, quality);
    for (let i = 0; i < chunk.length; i++) {
      const subject = chunk[i];
      const icon = sheet?.icons[i];
      const fromSheet = icon ? buildPuzzle(icon, size) : null;
      const built = fromSheet && sheet
        ? { ...fromSheet, sheet: sheet.meta.id }
        : await buildSingle(subject, size, style, quality, SINGLE_RETRIES);
      if (!built) {
        failed.push(subject.name);
        continue;
      }
      levels.push(
        await writeLevel({
          name: subject.name,
          size,
          rows: built.rows,
          difficulty: built.difficulty,
          sheet: built.sheet,
          pack: pack.id,
          order: chunkStart + i,
          subject: subject.en,
        }),
      );
    }
  }
  if (levels.length === 0) throw new HttpError(502, 'Hiçbir konudan tek çözümlü bulmaca çıkmadı.');
  await fs.mkdir(PACKS_DIR, { recursive: true });
  await fs.writeFile(path.join(PACKS_DIR, `${pack.id}.json`), JSON.stringify(pack, null, 2));
  return { pack, levels, failed };
}

async function readLevel(id: string): Promise<Level> {
  if (!SAFE_ID.test(id)) throw new HttpError(400, 'Geçersiz kimlik.');
  try {
    return JSON.parse(await fs.readFile(path.join(LEVELS_DIR, `${id}.json`), 'utf8')) as Level;
  } catch {
    throw new HttpError(404, 'Seviye bulunamadı.');
  }
}

/** Seviyenin görselini yeniden üretir; istenirse konu ve ad da değişir. Sıra ve paket korunur. */
async function replaceLevel(id: string, body: any): Promise<Level> {
  const old = await readLevel(id);
  const en = String(body?.en ?? old.subject ?? '')
    .replace(/[^a-zA-Z0-9 -]/g, '')
    .trim()
    .slice(0, 40);
  if (!en) throw new HttpError(400, 'Yeniden üretmek için İngilizce konu gerekli.');
  const name = String(body?.name ?? '').trim().slice(0, 40) || (body?.en ? en : old.name);
  let style: SheetStyle = 'siluet';
  if (old.pack && SAFE_ID.test(old.pack)) {
    try {
      style = (JSON.parse(await fs.readFile(path.join(PACKS_DIR, `${old.pack}.json`), 'utf8')) as Pack).style;
    } catch {
      // Paket üst verisi yoksa varsayılan stil kullanılır.
    }
  }
  const built = await buildSingle({ en, name }, old.size, style, false, REPLACE_ATTEMPTS);
  if (!built) throw new HttpError(502, 'Bu konudan tek çözümlü bulmaca çıkmadı; yeniden dene ya da konuyu değiştir.');
  const level = await writeLevel({
    name,
    size: old.size,
    rows: built.rows,
    difficulty: built.difficulty,
    sheet: built.sheet,
    pack: old.pack,
    order: old.order,
    subject: en,
  });
  await fs.rm(path.join(LEVELS_DIR, `${old.id}.json`), { force: true });
  return level;
}

/**
 * Kayıtlı bir sayfayı aynı konularla yeniden üretir ve ondan türemiş seviyeleri
 * yeni sayfadan yeniden çıkarır; ad, paket ve sıra korunur, eski seviyeler silinir.
 */
export async function regenerateSheet(id: string, quality: boolean): Promise<{ levels: Level[]; failed: string[] }> {
  if (!SAFE_ID.test(id)) throw new HttpError(400, 'Geçersiz kimlik.');
  let old: SheetMeta;
  try {
    old = JSON.parse(await fs.readFile(path.join(SHEETS_DIR, `${id}.json`), 'utf8')) as SheetMeta;
  } catch {
    throw new HttpError(404, 'Sayfa bulunamadı.');
  }
  const affected = (await readJsonDir<Level>(LEVELS_DIR)).filter((l) => l.sheet === id);
  if (affected.length === 0) throw new HttpError(404, 'Bu sayfadan türemiş seviye yok.');
  const sheet = await createSheet(old.subjects, old.style, quality);
  const levels: Level[] = [];
  const failed: string[] = [];
  for (const level of affected) {
    const index = old.subjects.findIndex((s) => s.en === level.subject);
    const subject = old.subjects[index] ?? { en: level.subject ?? level.name, name: level.name };
    const icon = index >= 0 ? sheet?.icons[index] : null;
    const fromSheet = icon && sheet ? buildPuzzle(icon, level.size) : null;
    const built = fromSheet && sheet
      ? { ...fromSheet, sheet: sheet.meta.id }
      : await buildSingle(subject, level.size, old.style, quality, SINGLE_RETRIES);
    if (!built) {
      failed.push(level.name);
      continue;
    }
    levels.push(
      await writeLevel({
        name: level.name,
        size: level.size,
        rows: built.rows,
        difficulty: built.difficulty,
        sheet: built.sheet,
        pack: level.pack,
        order: level.order,
        subject: subject.en,
      }),
    );
    await fs.rm(path.join(LEVELS_DIR, `${level.id}.json`), { force: true });
  }
  return { levels, failed };
}

async function readJsonDir<T>(dir: string): Promise<T[]> {
  let names: string[];
  try {
    names = await fs.readdir(dir);
  } catch {
    return [];
  }
  const items: T[] = [];
  for (const name of names) {
    if (!name.endsWith('.json')) continue;
    try {
      items.push(JSON.parse(await fs.readFile(path.join(dir, name), 'utf8')) as T);
    } catch {
      // Bozuk dosya listeyi düşürmesin.
    }
  }
  return items;
}

async function readBody(req: IncomingMessage): Promise<any> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > 2_000_000) throw new HttpError(413, 'İstek çok büyük.');
    chunks.push(chunk as Buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  } catch {
    throw new HttpError(400, 'Geçersiz JSON.');
  }
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

function parseSubjects(raw: unknown, max = MAX_SUBJECTS): SheetSubject[] {
  if (!Array.isArray(raw)) throw new HttpError(400, 'Konu listesi gerekli.');
  const subjects: SheetSubject[] = [];
  for (const item of raw) {
    const en = String(item?.en ?? '')
      .replace(/[^a-zA-Z0-9 -]/g, '')
      .trim()
      .slice(0, 40);
    if (!en) continue;
    const name = String(item?.name ?? '').trim().slice(0, 40) || en;
    subjects.push({ en, name });
  }
  if (subjects.length === 0) throw new HttpError(400, 'En az bir İngilizce konu yaz.');
  if (subjects.length > max) throw new HttpError(400, `En çok ${max} konu verilebilir.`);
  return subjects;
}

function parseLevel(raw: any): Omit<Level, 'id' | 'createdAt'> {
  const size = Number(raw?.size);
  const rows = raw?.rows;
  if (!Number.isInteger(size) || size < 2 || size > 40) throw new HttpError(400, 'Geçersiz ebat.');
  if (!Array.isArray(rows) || rows.length !== size) throw new HttpError(400, 'Satır sayısı ebatla uyuşmuyor.');
  for (const row of rows) {
    if (typeof row !== 'string' || row.length !== size || !/^[#.]+$/.test(row)) {
      throw new HttpError(400, 'Geçersiz satır.');
    }
  }
  const difficulty = ['kolay', 'orta', 'zor'].includes(raw?.difficulty) ? raw.difficulty : 'orta';
  const name = String(raw?.name ?? '').trim().slice(0, 40) || 'Adsız';
  const sheet = typeof raw?.sheet === 'string' && SAFE_ID.test(raw.sheet) ? raw.sheet : undefined;
  return { name, size, rows, difficulty, sheet };
}

async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const parts = url.pathname.split('/').filter(Boolean);
  const method = req.method ?? 'GET';

  if (parts[0] === 'levels') {
    if (method === 'GET' && parts.length === 1) {
      const levels = await readJsonDir<Level>(LEVELS_DIR);
      levels.sort(
        (a, b) => a.size - b.size || (a.order ?? 0) - (b.order ?? 0) || a.createdAt.localeCompare(b.createdAt),
      );
      return sendJson(res, 200, levels);
    }
    if (method === 'POST' && parts.length === 3 && parts[2] === 'replace') {
      const body = await readBody(req);
      return sendJson(res, 201, await queued(() => replaceLevel(parts[1], body)));
    }
    if (method === 'POST' && parts.length === 1) {
      const body = await readBody(req);
      if (!Array.isArray(body.levels) || body.levels.length === 0) throw new HttpError(400, 'Seviye yok.');
      const parsed: Omit<Level, 'id' | 'createdAt'>[] = body.levels.map(parseLevel);
      const saved: Level[] = [];
      for (const item of parsed) saved.push(await writeLevel(item));
      return sendJson(res, 201, saved);
    }
    if (method === 'DELETE' && parts.length === 2) {
      if (!SAFE_ID.test(parts[1])) throw new HttpError(400, 'Geçersiz kimlik.');
      await fs.rm(path.join(LEVELS_DIR, `${parts[1]}.json`), { force: true });
      return sendJson(res, 200, { ok: true });
    }
  }

  if (parts[0] === 'sheets') {
    if (method === 'POST' && parts.length === 3 && parts[2] === 'regenerate') {
      const body = await readBody(req);
      return sendJson(res, 201, await queued(() => regenerateSheet(parts[1], body.quality === true)));
    }
    if (method === 'GET' && parts.length === 1) {
      const sheets = await readJsonDir<SheetMeta>(SHEETS_DIR);
      sheets.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return sendJson(res, 200, sheets);
    }
    if (method === 'GET' && parts.length === 2) {
      const id = parts[1].replace(/\.png$/, '');
      if (!SAFE_ID.test(id)) throw new HttpError(400, 'Geçersiz kimlik.');
      let data: Buffer;
      try {
        data = await fs.readFile(path.join(SHEETS_DIR, `${id}.png`));
      } catch {
        throw new HttpError(404, 'Sayfa bulunamadı.');
      }
      res.statusCode = 200;
      res.setHeader('Content-Type', 'image/png');
      res.end(data);
      return;
    }
  }

  if (parts[0] === 'generate' && method === 'POST') {
    const body = await readBody(req);
    const subjects = parseSubjects(body.subjects);
    const style: SheetStyle = body.style === 'kontur' ? 'kontur' : 'siluet';
    const sheet = await queued(() => createSheet(subjects, style, body.quality === true));
    if (!sheet) throw new HttpError(502, `Model istenen ızgarayı ${SHEET_ATTEMPTS} denemede tutturamadı; yeniden dene.`);
    const { meta } = sheet;
    return sendJson(res, 201, meta);
  }

  if (parts[0] === 'packs') {
    if (method === 'GET' && parts.length === 1) {
      const packs = await readJsonDir<Pack>(PACKS_DIR);
      packs.sort((a, b) => a.size - b.size || a.createdAt.localeCompare(b.createdAt));
      return sendJson(res, 200, packs);
    }
    if (method === 'POST' && parts.length === 1) {
      const body = await readBody(req);
      const name = String(body.name ?? '').trim().slice(0, 40);
      const size = Number(body.size);
      if (!name) throw new HttpError(400, 'Paket adı gerekli.');
      if (!Number.isInteger(size) || size < 5 || size > 30) throw new HttpError(400, 'Geçersiz ebat.');
      const subjects = parseSubjects(body.subjects, MAX_PACK_SUBJECTS);
      const style: SheetStyle = body.style === 'kontur' ? 'kontur' : 'siluet';
      const result = await queued(() => createPack(name, size, style, subjects, body.quality === true));
      return sendJson(res, 201, result);
    }
    if (method === 'DELETE' && parts.length === 2) {
      const id = parts[1];
      if (!SAFE_ID.test(id)) throw new HttpError(400, 'Geçersiz kimlik.');
      const levels = await readJsonDir<Level>(LEVELS_DIR);
      for (const level of levels) {
        if (level.pack === id && SAFE_ID.test(level.id)) {
          await fs.rm(path.join(LEVELS_DIR, `${level.id}.json`), { force: true });
        }
      }
      await fs.rm(path.join(PACKS_DIR, `${id}.json`), { force: true });
      return sendJson(res, 200, { ok: true });
    }
  }

  throw new HttpError(404, 'Bulunamadı.');
}

function middleware(req: IncomingMessage, res: ServerResponse): void {
  handle(req, res).catch((err: unknown) => {
    const status = err instanceof HttpError ? err.status : 500;
    const message = err instanceof Error ? err.message : 'Bilinmeyen hata.';
    sendJson(res, status, { error: message });
  });
}

/** Seviye dosyalarını ve görsel üretimini /api altında sunan Vite eklentisi. */
export function nonogramApi(): Plugin {
  return {
    name: 'nonogram-api',
    configureServer(server) {
      server.middlewares.use('/api', middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use('/api', middleware);
    },
  };
}
