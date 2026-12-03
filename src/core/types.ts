/** true = dolu hücre. Dış dizi satırlar, iç dizi sütunlar. */
export type Grid = boolean[][];

export type Difficulty = 'kolay' | 'orta' | 'zor';

export interface Level {
  id: string;
  name: string;
  size: number;
  /** Her satır için '#' (dolu) ve '.' (boş) karakterlerinden oluşan dize. */
  rows: string[];
  difficulty: Difficulty;
  sheet?: string;
  /** Ait olduğu paketin kimliği; elle tasarlanan seviyelerde yoktur. */
  pack?: string;
  /** Paket içindeki sıra. */
  order?: number;
  /** Görselin üretildiği İngilizce konu; yeniden üretimde kullanılır. */
  subject?: string;
  createdAt: string;
}

export type NewLevel = Omit<Level, 'id' | 'createdAt'>;

export type SheetStyle = 'siluet' | 'kontur';

export interface Pack {
  id: string;
  name: string;
  size: number;
  style: SheetStyle;
  createdAt: string;
}

export interface PackResult {
  pack: Pack;
  levels: Level[];
  /** Tek çözümlü bulmaca çıkarılamayan konuların adları. */
  failed: string[];
}

export interface SheetSubject {
  /** Prompt'a giden İngilizce konu. */
  en: string;
  /** Seviyede görünen ad. */
  name: string;
}

export interface SheetMeta {
  id: string;
  file: string;
  cols: number;
  rows: number;
  subjects: SheetSubject[];
  style: SheetStyle;
  seed: number | null;
  createdAt: string;
}
