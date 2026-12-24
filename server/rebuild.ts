// Bir paketin bulmacalarını, kayıtlı kaynak görsellerinden güncel üretim hattıyla yeniden türetir.
// Kullanım: node server/rebuild.ts <paket-kimliği> [--yaz]
import fs from 'node:fs';
import path from 'node:path';
import type { Level, SheetMeta } from '../src/core/types.ts';
import { buildPuzzle, decodeIcons } from './pipeline.ts';

const [packId, flag] = process.argv.slice(2);
if (!packId) {
  console.error('Kullanım: node server/rebuild.ts <paket-kimliği> [--yaz]');
  process.exit(1);
}
const write = flag === '--yaz';
const levelsDir = path.resolve('levels');
const sheetsDir = path.join(levelsDir, '_sheets');

let changed = 0;
let failed = 0;
for (const file of fs.readdirSync(levelsDir)) {
  if (!file.endsWith('.json')) continue;
  const levelPath = path.join(levelsDir, file);
  const level = JSON.parse(fs.readFileSync(levelPath, 'utf8')) as Level;
  if (level.pack !== packId || !level.sheet) continue;
  const meta = JSON.parse(fs.readFileSync(path.join(sheetsDir, `${level.sheet}.json`), 'utf8')) as SheetMeta;
  const index = meta.subjects.findIndex((s) => s.en === level.subject);
  const icons = decodeIcons(fs.readFileSync(path.join(sheetsDir, meta.file)), meta.cols, meta.rows);
  const icon = index >= 0 ? icons[index] : null;
  const built = icon ? buildPuzzle(icon, level.size) : null;
  if (!built) {
    failed++;
    console.log(`olmadı: ${level.name}`);
    continue;
  }
  if (built.rows.join() === level.rows.join()) continue;
  changed++;
  if (write) fs.writeFileSync(levelPath, JSON.stringify({ ...level, ...built }, null, 2));
}
console.log(`${changed} bulmaca ${write ? 'güncellendi' : 'değişecek'}, ${failed} tanesi türetilemedi.`);
