import { describe, expect, it } from 'vitest';
import type { Level } from '../core/types';
import { computeStats, type GameRecord } from './stats';

const level = (id: string, size = 10): Level => ({
  id,
  name: id,
  size,
  rows: ['##.', '..#'],
  difficulty: 'kolay',
  createdAt: '',
});
const at = (month: number, day: number, hour = 12) => new Date(2026, month - 1, day, hour).getTime();
const win = (id: string, when: number | null, extra: Partial<GameRecord> = {}): GameRecord => ({
  id,
  size: 10,
  difficulty: 'kolay',
  won: true,
  elapsed: 60_000,
  at: when,
  ...extra,
});
const now = new Date(2026, 11, 26, 9);

describe('istatistikler', () => {
  it('kayıt yokken boş sonuç verir', () => {
    const s = computeStats([level('a')], [], now);
    expect(s).toMatchObject({ solved: 0, total: 1, wins: 0, streak: 0, longestStreak: 0, filled: 0 });
    expect(s.bySize[0]).toMatchObject({ solved: 0, total: 1, typical: null, best: null });
  });

  it('tekrar çözülen ve silinmiş bulmacaları ilerlemede bir kez ya da hiç saymaz', () => {
    const s = computeStats([level('a'), level('b')], [win('a', null), win('a', at(12, 26)), win('silinmis', at(12, 26))], now);
    expect(s).toMatchObject({ solved: 1, total: 2, wins: 3, filled: 3 });
    expect(s.recent.map((r) => r.level.id)).toEqual(['a']);
  });

  it('seriyi ay sınırından geçirir, dün oynandıysa sürdürür', () => {
    const list = [at(11, 29), at(11, 30), at(12, 1, 0), at(12, 24, 23), at(12, 25)].map((t) => win('a', t));
    expect(computeStats([level('a')], list, now)).toMatchObject({ streak: 2, longestStreak: 3 });
    expect(computeStats([level('a')], list, new Date(2026, 11, 27))).toMatchObject({ streak: 0, longestStreak: 3 });
  });

  it('rekora ipuculu oyunu, tipik süreye tekrarı katmaz', () => {
    const list = [
      win('a', at(12, 1), { elapsed: 100, hints: 0 }),
      win('b', at(12, 1), { elapsed: 300, hints: 0 }),
      win('a', at(12, 2), { elapsed: 50, hints: 0 }),
      win('c', at(12, 2), { elapsed: 5, hints: 3 }),
    ];
    const s = computeStats([level('a'), level('b'), level('c')], list, now);
    expect(s.bySize[0].typical).toBe(200);
    expect(s.bySize[0].best?.elapsed).toBe(50);
    expect(s).toMatchObject({ hintKnown: 4, hintless: 3 });
  });

  it('challenge sonuçlarını ayırır; kayıp oyun çözüm sayılmaz', () => {
    const list = [
      win('a', at(12, 1), { challenge: true, lives: 5 }),
      win('a', at(12, 2), { challenge: true, lives: 1 }),
      win('b', at(12, 2), { challenge: true, lives: 0, won: false }),
    ];
    const s = computeStats([level('a'), level('b')], list, now);
    expect(s).toMatchObject({ solved: 1, challengeWon: 2, challengeLost: 1, challengeFlawless: 1 });
  });
});
