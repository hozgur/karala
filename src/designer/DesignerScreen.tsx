import { useEffect, useState } from 'react';
import { deleteLevel, generateSheet, listSheets, sheetUrl } from '../api';
import { iconToGrid, sliceSheet, type Icon } from '../core/imageGrid';
import type { Level, Pack, SheetMeta, SheetStyle, SheetSubject } from '../core/types';
import { parseSubjectLines } from '../game/groups';
import { Thumb } from '../ui/Thumb';
import { DEFAULT_THRESHOLD, IconEditor } from './IconEditor';
import { PackManager } from './PackManager';

const SAMPLE = ['cat | Kedi', 'tree | Ağaç', 'house | Ev', 'fish | Balık'].join('\n');

const parseSubjects: (text: string) => SheetSubject[] = parseSubjectLines;

async function loadGray(url: string): Promise<{ gray: Uint8Array; width: number; height: number }> {
  const img = new Image();
  img.src = url;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0);
  const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const gray = new Uint8Array(width * height);
  for (let i = 0; i < gray.length; i++) {
    gray[i] = Math.round(0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]);
  }
  return { gray, width, height };
}

interface Props {
  levels: Level[];
  packs: Pack[];
  onChanged: () => void;
  onBack: () => void;
}

export function DesignerScreen({ levels, packs, onChanged, onBack }: Props) {
  const onLevelsChanged = onChanged;
  const packIds = new Set(packs.map((p) => p.id));
  const looseLevels = levels.filter((l) => !l.pack || !packIds.has(l.pack));
  const [sheets, setSheets] = useState<SheetMeta[]>([]);
  const [sheet, setSheet] = useState<SheetMeta | null>(null);
  const [icons, setIcons] = useState<(Icon | null)[]>([]);
  const [selected, setSelected] = useState(0);
  const [text, setText] = useState(SAMPLE);
  const [style, setStyle] = useState<SheetStyle>('siluet');
  const [quality, setQuality] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    listSheets()
      .then(setSheets)
      .catch((e: Error) => setMessage(e.message));
  }, []);

  useEffect(() => {
    if (!sheet) return;
    let cancelled = false;
    setIcons([]);
    loadGray(sheetUrl(sheet))
      .then(({ gray, width, height }) => {
        if (cancelled) return;
        const sliced = sliceSheet(gray, width, height, sheet.cols, sheet.rows);
        setIcons(sliced);
        setSelected(Math.max(0, sliced.findIndex((icon) => icon !== null)));
      })
      .catch(() => {
        if (!cancelled) setMessage('Sayfa görseli okunamadı.');
      });
    return () => {
      cancelled = true;
    };
  }, [sheet]);

  const generate = async () => {
    const subjects = parseSubjects(text);
    if (!subjects.length) {
      setMessage('En az bir konu yaz.');
      return;
    }
    setBusy(true);
    setMessage(quality ? 'Görsel üretiliyor (yaklaşık yarım dakika)…' : 'Görsel üretiliyor…');
    try {
      const meta = await generateSheet(subjects, style, quality);
      setSheets((s) => [meta, ...s]);
      setSheet(meta);
      setMessage('');
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (level: Level) => {
    if (!window.confirm(`"${level.name}" (${level.size}×${level.size}) silinsin mi?`)) return;
    try {
      await deleteLevel(level.id);
      onLevelsChanged();
    } catch (e) {
      setMessage((e as Error).message);
    }
  };

  const icon = icons[selected] ?? null;
  const subjectCount = parseSubjects(text).length;

  return (
    <div className="screen designer">
      <header className="bar">
        <button className="nav" onClick={onBack} aria-label="Oyuna dön">
          ‹
        </button>
        <h1>Seviye tasarımcısı</h1>
      </header>

      <PackManager packs={packs} levels={levels} onChanged={onChanged} />

      <h2 className="divider">Elle tasarım</h2>

      <section className="panel">
        <h2>1. Görsel üret</h2>
        <p className="note">
          Her satıra bir konu yaz: İngilizce konu, istersen <code>|</code> işaretinden sonra görünen ad. En çok 16
          konu tek sayfada üretilir.
        </p>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} spellCheck={false} />
        <div className="row">
          <label>
            Stil{' '}
            <select value={style} onChange={(e) => setStyle(e.target.value as SheetStyle)}>
              <option value="siluet">Siluet (dolu)</option>
              <option value="kontur">Kontur (çizgi)</option>
            </select>
          </label>
          <label>
            <input type="checkbox" checked={quality} onChange={(e) => setQuality(e.target.checked)} /> Kaliteli
            (yavaş)
          </label>
          <button className="primary" onClick={generate} disabled={busy || subjectCount === 0 || subjectCount > 16}>
            {busy ? 'Üretiliyor…' : `${subjectCount} ikon üret`}
          </button>
        </div>
        {message && (
          <p className="note" aria-live="polite">
            {message}
          </p>
        )}
        {sheets.length > 0 && (
          <div className="sheets">
            {sheets.map((s) => (
              <button
                key={s.id}
                className={`sheet${sheet?.id === s.id ? ' on' : ''}`}
                onClick={() => setSheet(s)}
                title={s.subjects.map((x) => x.name).join(', ')}
              >
                <img src={sheetUrl(s)} alt={`İkon sayfası: ${s.subjects.map((x) => x.name).join(', ')}`} />
              </button>
            ))}
          </div>
        )}
      </section>

      {sheet && (
        <section className="panel">
          <h2>2. İkon seç</h2>
          {icons.length === 0 ? (
            <p className="note">Sayfa dilimleniyor…</p>
          ) : (
            <div className="icons">
              {icons.map((ic, i) =>
                ic ? (
                  <button key={i} className={`icon${i === selected ? ' on' : ''}`} onClick={() => setSelected(i)}>
                    <Thumb grid={iconToGrid(ic, 24, DEFAULT_THRESHOLD)} />
                    <span>{sheet.subjects[i]?.name ?? `İkon ${i + 1}`}</span>
                  </button>
                ) : null,
              )}
            </div>
          )}
        </section>
      )}

      {sheet && icon && (
        <IconEditor
          key={`${sheet.id}:${selected}`}
          icon={icon}
          defaultName={sheet.subjects[selected]?.name ?? `İkon ${selected + 1}`}
          sheetId={sheet.id}
          onSaved={onLevelsChanged}
        />
      )}

      <section className="panel">
        <h2>Paketsiz seviyeler ({looseLevels.length})</h2>
        {looseLevels.length === 0 ? (
          <p className="note">Elle tasarlanıp kaydedilmiş seviye yok.</p>
        ) : (
          <ul className="level-list">
            {looseLevels.map((l) => (
              <li key={l.id}>
                <span>{l.name}</span>
                <span className="muted">
                  {l.size}×{l.size} · {l.difficulty}
                </span>
                <button onClick={() => remove(l)}>Sil</button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
