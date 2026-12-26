import type { Difficulty, Level } from '../core/types';
import { MAX_LIVES, loadProgress } from './progress';

/** Biten her oyun için günlüğe eklenen kayıt; yeniden oynamak eski kayıtları silmez. */
export interface GameRecord {
  id: string;
  size: number;
  difficulty: Difficulty;
  won: boolean;
  /** Oyunun süresi (ms). */
  elapsed: number;
  /** Bitiş anı (ms); günlükten önce çözülmüş bulmacalarda bilinmediği için null. */
  at: number | null;
  /** Kullanılan ipucu sayısı; bilinmiyorsa yoktur. */
  hints?: number;
  challenge?: boolean;
  /** Challenge oyununun sonunda kalan hak. */
  lives?: number;
}

const LOG_KEY = 'nonogram:gunluk';

export function loadRecords(): GameRecord[] {
  try {
    const list = JSON.parse(localStorage.getItem(LOG_KEY) ?? '[]') as GameRecord[];
    return Array.isArray(list)
      ? list.filter((r) => r && typeof r.id === 'string' && Number.isFinite(r.elapsed) && typeof r.won === 'boolean')
      : [];
  } catch {
    return [];
  }
}

function saveRecords(records: GameRecord[]): void {
  try {
    localStorage.setItem(LOG_KEY, JSON.stringify(records));
  } catch {
    // Saklanamazsa oyun sürer; bu sonuç istatistiklere girmez.
  }
}

export function addRecord(record: GameRecord): void {
  saveRecords([...loadRecords(), record]);
}

/** Günlük eklenmeden önce çözülmüş bulmacaları tarihsiz kayıt olarak günlüğe aktarır. */
export function importSolved(levels: Level[]): void {
  const records = loadRecords();
  const known = new Set(records.filter((r) => r.won).map((r) => r.id));
  const missing: GameRecord[] = [];
  for (const l of levels) {
    if (known.has(l.id)) continue;
    const p = loadProgress(l.id, l.size);
    if (!p?.done) continue;
    missing.push({
      id: l.id,
      size: l.size,
      difficulty: l.difficulty,
      won: true,
      elapsed: p.elapsed,
      at: null,
      ...(p.challenge ? { challenge: true, lives: p.lives } : {}),
    });
  }
  if (missing.length) saveRecords([...missing, ...records]);
}

export interface Breakdown {
  key: string;
  solved: number;
  total: number;
  /** Bulmacaların ilk çözümlerinin ortanca süresi; açık unutulan oyunlar sonucu bozmasın diye ortalama değil. */
  typical: number | null;
  best: GameRecord | null;
}

export interface Stats {
  solved: number;
  total: number;
  /** Tekrarlar dahil bütün çözümler. */
  wins: number;
  time: number;
  /** Çözülen resimlerdeki dolu hücreler. */
  filled: number;
  /** İpucu bilgisi olan çözümler ve bunların ipucusuz olanları. */
  hintKnown: number;
  hintless: number;
  challengeWon: number;
  challengeLost: number;
  challengeFlawless: number;
  streak: number;
  longestStreak: number;
  /** Gün anahtarına göre çözüm sayısı. */
  days: Map<string, number>;
  bySize: Breakdown[];
  byDifficulty: Breakdown[];
  /** Her bulmacanın son tarihli çözümü, yeniden eskiye. */
  recent: { level: Level; record: GameRecord }[];
}

/** Yerel saate göre YYYY-AA-GG. */
export function dayKey(d: Date): string {
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}

/** Takvim günü ekler; yaz saati geçişlerinde de doğru günü verir. */
export function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function streaks(days: Map<string, number>, now: Date): { streak: number; longestStreak: number } {
  let longestStreak = 0;
  for (const key of days.keys()) {
    const [y, m, d] = key.split('-').map(Number);
    let day = new Date(y, m - 1, d);
    if (days.has(dayKey(addDays(day, -1)))) continue;
    let length = 0;
    for (; days.has(dayKey(day)); day = addDays(day, 1)) length++;
    longestStreak = Math.max(longestStreak, length);
  }
  // Bugün henüz çözülmediyse dünkü seri gün bitene kadar sürer.
  let day = days.has(dayKey(now)) ? now : addDays(now, -1);
  let streak = 0;
  for (; days.has(dayKey(day)); day = addDays(day, -1)) streak++;
  return { streak, longestStreak };
}

export function computeStats(levels: Level[], records: GameRecord[], now: Date): Stats {
  const byId = new Map(levels.map((l) => [l.id, l]));
  const wins = records.filter((r) => r.won);
  const first = new Map<string, GameRecord>();
  for (const r of wins) if (!first.has(r.id)) first.set(r.id, r);

  const days = new Map<string, number>();
  for (const r of wins) {
    if (r.at === null) continue;
    const key = dayKey(new Date(r.at));
    days.set(key, (days.get(key) ?? 0) + 1);
  }

  const breakdown = (key: string, match: (x: { size: number; difficulty: Difficulty }) => boolean): Breakdown => {
    const own = levels.filter(match);
    // İpucuyla çözülen oyunlar rekor ve süre hesabına girmez.
    const fair = wins.filter((r) => match(r) && !r.hints);
    return {
      key,
      solved: own.filter((l) => first.has(l.id)).length,
      total: own.length,
      typical: median(fair.filter((r) => first.get(r.id) === r).map((r) => r.elapsed)),
      best: fair.reduce<GameRecord | null>((b, r) => (!b || r.elapsed < b.elapsed ? r : b), null),
    };
  };
  const sizes = [...new Set(levels.map((l) => l.size))].sort((a, b) => a - b);
  const difficulties: Difficulty[] = ['kolay', 'orta', 'zor'];

  const recent: Stats['recent'] = [];
  const seen = new Set<string>();
  for (const record of wins.filter((r) => r.at !== null).sort((a, b) => b.at! - a.at!)) {
    const level = byId.get(record.id);
    if (!level || seen.has(record.id)) continue;
    seen.add(record.id);
    recent.push({ level, record });
  }

  const solvedLevels = levels.filter((l) => first.has(l.id));
  const hintKnown = wins.filter((r) => r.hints !== undefined);
  const challenge = records.filter((r) => r.challenge);
  return {
    solved: solvedLevels.length,
    total: levels.length,
    wins: wins.length,
    time: wins.reduce((sum, r) => sum + r.elapsed, 0),
    filled: solvedLevels.reduce((sum, l) => sum + l.rows.join('').split('#').length - 1, 0),
    hintKnown: hintKnown.length,
    hintless: hintKnown.filter((r) => r.hints === 0).length,
    challengeWon: challenge.filter((r) => r.won).length,
    challengeLost: challenge.filter((r) => !r.won).length,
    challengeFlawless: challenge.filter((r) => r.won && r.lives === MAX_LIVES).length,
    ...streaks(days, now),
    days,
    bySize: sizes.map((s) => breakdown(`${s}×${s}`, (x) => x.size === s)),
    byDifficulty: difficulties.map((d) => breakdown(d, (x) => x.difficulty === d)).filter((b) => b.total > 0),
    recent,
  };
}
