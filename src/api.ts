import type { Level, NewLevel, Pack, PackResult, SheetMeta, SheetStyle, SheetSubject } from './core/types';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error ?? `Sunucu hatası (${res.status})`);
  return body as T;
}

const post = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

export const listLevels = () => request<Level[]>('/api/levels');
export const saveLevels = (levels: NewLevel[]) => request<Level[]>('/api/levels', post({ levels }));
export const deleteLevel = (id: string) => request<{ ok: true }>(`/api/levels/${id}`, { method: 'DELETE' });
export const listSheets = () => request<SheetMeta[]>('/api/sheets');
export const generateSheet = (subjects: SheetSubject[], style: SheetStyle, quality: boolean) =>
  request<SheetMeta>('/api/generate', post({ subjects, style, quality }));
export const listPacks = () => request<Pack[]>('/api/packs');
export const createPack = (name: string, size: number, style: SheetStyle, subjects: SheetSubject[]) =>
  request<PackResult>('/api/packs', post({ name, size, style, subjects }));
export const deletePack = (id: string) => request<{ ok: true }>(`/api/packs/${id}`, { method: 'DELETE' });
/** Seviyenin görselini yeniden üretir; subject verilirse konu ve ad da değişir. */
export const replaceLevel = (id: string, subject?: SheetSubject) =>
  request<Level>(`/api/levels/${id}/replace`, post(subject ?? {}));
export const sheetUrl =(sheet: SheetMeta) => `/api/sheets/${sheet.file}`;
