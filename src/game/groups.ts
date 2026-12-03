import type { Level, Pack } from '../core/types';

export interface LevelGroup {
  key: string;
  title: string;
  size: number;
  levels: Level[];
}

/** Her satır "english" ya da "english | Görünen ad" biçimindedir. */
export function parseSubjectLines(text: string): { en: string; name: string }[] {
  return text
    .split('\n')
    .map((line) => {
      const [en, name] = line.split('|').map((s) => s.trim());
      return { en, name: name || en };
    })
    .filter((s) => s.en);
}

/** Seviyeleri paketlere göre gruplar; paketsiz olanlar ebatlarına göre sona eklenir. */
export function groupLevels(levels: Level[], packs: Pack[]): LevelGroup[] {
  const byOrder = (a: Level, b: Level) => (a.order ?? 0) - (b.order ?? 0) || a.createdAt.localeCompare(b.createdAt);
  const known = new Set(packs.map((p) => p.id));
  const groups: LevelGroup[] = [...packs]
    .sort((a, b) => a.size - b.size || a.createdAt.localeCompare(b.createdAt))
    .map((p) => ({
      key: p.id,
      title: p.name,
      size: p.size,
      levels: levels.filter((l) => l.pack === p.id).sort(byOrder),
    }));
  const loose = levels.filter((l) => !l.pack || !known.has(l.pack));
  for (const size of [...new Set(loose.map((l) => l.size))].sort((a, b) => a - b)) {
    groups.push({
      key: `paketsiz-${size}`,
      title: 'Paketsiz',
      size,
      levels: loose.filter((l) => l.size === size).sort(byOrder),
    });
  }
  return groups.filter((g) => g.levels.length > 0);
}
