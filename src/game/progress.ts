export interface Progress {
  /** Her satır için '0' (boş), '1' (dolu), '2' (çarpı) karakterleri. */
  cells: string[];
  elapsed: number;
  done: boolean;
  /** Challenge modunda kalan hak; mod kapalıyken oynandıysa yoktur. */
  lives?: number;
  /** Seviye challenge modunda tamamlandı. */
  challenge?: boolean;
  /** Bu oyunda kullanılan ipucu sayısı; sayılmaya başlanmadan önceki oyunlarda yoktur. */
  hints?: number;
}

export const MAX_LIVES = 5;

const key = (id: string) => `nonogram:ilerleme:${id}`;
const CHALLENGE_KEY = 'nonogram:challenge';

export function loadChallenge(): boolean {
  try {
    return localStorage.getItem(CHALLENGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveChallenge(on: boolean): void {
  try {
    localStorage.setItem(CHALLENGE_KEY, on ? '1' : '0');
  } catch {
    // Ayar saklanamazsa yalnızca bu oturumda geçerli olur.
  }
}

export function loadProgress(id: string, size: number): Progress | null {
  try {
    const raw = localStorage.getItem(key(id));
    if (!raw) return null;
    const p = JSON.parse(raw) as Progress;
    const valid =
      Array.isArray(p.cells) &&
      p.cells.length === size &&
      p.cells.every((r) => typeof r === 'string' && r.length === size && /^[012]+$/.test(r));
    return valid ? p : null;
  } catch {
    return null;
  }
}

export function saveProgress(id: string, progress: Progress): void {
  try {
    localStorage.setItem(key(id), JSON.stringify(progress));
  } catch {
    // Depolama doluysa ya da kapalıysa oyun yine de sürer.
  }
}

export function formatTime(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
