import { useState } from 'react';
import { createPack, deleteLevel, deletePack, replaceLevel } from '../api';
import { parseRows } from '../core/clues';
import type { Level, Pack, SheetStyle } from '../core/types';
import { groupLevels, parseSubjectLines } from '../game/groups';
import { Thumb } from '../ui/Thumb';

const SIZES = [5, 10, 15, 20, 25, 30];
const MAX_SUBJECTS = 60;

interface Props {
  packs: Pack[];
  levels: Level[];
  onChanged: () => void;
}

export function PackManager({ packs, levels, onChanged }: Props) {
  const [packId, setPackId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [levelId, setLevelId] = useState<string | null>(null);
  const [subjectText, setSubjectText] = useState('');
  const [busyLevel, setBusyLevel] = useState<string | null>(null);
  const [message, setMessage] = useState('');

  // Yeni paket formu
  const [name, setName] = useState('');
  const [size, setSize] = useState(15);
  const [style, setStyle] = useState<SheetStyle>('siluet');
  const [text, setText] = useState('');
  const [building, setBuilding] = useState(false);

  const groups = groupLevels(levels, packs);
  const pack = packs.find((p) => p.id === packId) ?? null;
  const packLevels = groups.find((g) => g.key === packId)?.levels ?? [];
  const level = packLevels.find((l) => l.id === levelId) ?? null;
  const subjects = parseSubjectLines(text);

  const selectLevel = (l: Level) => {
    setLevelId(l.id);
    setSubjectText(`${l.subject ?? ''} | ${l.name}`);
    setMessage('');
  };

  const regenerate = async (l: Level, changeSubject: boolean) => {
    const subject = changeSubject ? parseSubjectLines(subjectText)[0] : undefined;
    if (changeSubject && !subject) {
      setMessage('Konu boş olamaz.');
      return;
    }
    setBusyLevel(l.id);
    setMessage(`"${subject?.name ?? l.name}" yeniden üretiliyor…`);
    try {
      const next = await replaceLevel(l.id, subject);
      setLevelId(next.id);
      setSubjectText(`${next.subject ?? ''} | ${next.name}`);
      setMessage(`"${next.name}" değiştirildi.`);
      onChanged();
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusyLevel(null);
    }
  };

  const removeLevel = async (l: Level) => {
    if (!window.confirm(`"${l.name}" paketten silinsin mi?`)) return;
    try {
      await deleteLevel(l.id);
      setLevelId(null);
      onChanged();
    } catch (e) {
      setMessage((e as Error).message);
    }
  };

  const removePack = async (p: Pack) => {
    if (!window.confirm(`"${p.name}" paketi ve içindeki ${packLevels.length} bulmaca silinsin mi?`)) return;
    try {
      await deletePack(p.id);
      setPackId(null);
      onChanged();
    } catch (e) {
      setMessage((e as Error).message);
    }
  };

  const build = async () => {
    setBuilding(true);
    setMessage(`${subjects.length} bulmaca üretiliyor; bu birkaç dakika sürebilir…`);
    try {
      const result = await createPack(name.trim(), size, style, subjects);
      const failed = result.failed.length ? ` Bulmaca çıkarılamayan konular: ${result.failed.join(', ')}.` : '';
      setMessage(`"${result.pack.name}" paketi ${result.levels.length} bulmacayla oluşturuldu.${failed}`);
      setCreating(false);
      setPackId(result.pack.id);
      setLevelId(null);
      setName('');
      setText('');
      onChanged();
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBuilding(false);
    }
  };

  return (
    <section className="panel">
      <h2>Bulmaca paketleri</h2>
      <div className="row">
        {packs.map((p) => (
          <button
            key={p.id}
            className={!creating && p.id === packId ? 'on' : ''}
            onClick={() => {
              setCreating(false);
              setPackId(p.id);
              setLevelId(null);
              setMessage('');
            }}
          >
            {p.name} · {p.size}×{p.size} · {levels.filter((l) => l.pack === p.id).length}
          </button>
        ))}
        <button className={creating ? 'on' : ''} onClick={() => setCreating(true)}>
          + Yeni paket
        </button>
      </div>

      {creating && (
        <>
          <p className="note">
            Her satıra bir konu yaz: İngilizce konu, istersen <code>|</code> işaretinden sonra görünen ad. Bir pakette
            en çok {MAX_SUBJECTS} konu olabilir; her konudan seçtiğin ebatta tek çözümlü bir bulmaca üretilir.
          </p>
          <div className="row">
            <label>
              Paket adı <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
            </label>
            <label>
              Ebat{' '}
              <select value={size} onChange={(e) => setSize(Number(e.target.value))}>
                {SIZES.map((s) => (
                  <option key={s} value={s}>
                    {s}×{s}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Stil{' '}
              <select value={style} onChange={(e) => setStyle(e.target.value as SheetStyle)}>
                <option value="siluet">Siluet (dolu)</option>
                <option value="kontur">Kontur (çizgi)</option>
              </select>
            </label>
          </div>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={10}
            spellCheck={false}
            placeholder={'cat | Kedi\ntree | Ağaç\n…'}
          />
          <div className="row">
            <button
              className="primary"
              onClick={build}
              disabled={building || !name.trim() || subjects.length === 0 || subjects.length > MAX_SUBJECTS}
            >
              {building ? 'Üretiliyor…' : `${subjects.length} bulmacalık paketi üret`}
            </button>
          </div>
        </>
      )}

      {!creating && pack && (
        <>
          <p className="note">
            Beğenmediğin bulmacaya tıkla; aynı konudan yeniden üretebilir ya da konusunu değiştirebilirsin.
          </p>
          <div className="pack-grid">
            {packLevels.map((l, i) => (
              <button
                key={l.id}
                className={`icon${l.id === levelId ? ' on' : ''}${l.id === busyLevel ? ' busy' : ''}`}
                onClick={() => selectLevel(l)}
              >
                <Thumb grid={parseRows(l.rows)} />
                <span>
                  {i + 1}. {l.name}
                </span>
              </button>
            ))}
          </div>
          {level && (
            <div className="row">
              <button className="primary" onClick={() => regenerate(level, false)} disabled={busyLevel !== null}>
                Yeniden üret
              </button>
              <label>
                Konu <input value={subjectText} onChange={(e) => setSubjectText(e.target.value)} maxLength={90} />
              </label>
              <button onClick={() => regenerate(level, true)} disabled={busyLevel !== null}>
                Bu konuyla değiştir
              </button>
              <button onClick={() => removeLevel(level)} disabled={busyLevel !== null}>
                Sil
              </button>
              <span className="muted">{level.difficulty}</span>
            </div>
          )}
          <div className="row">
            <button onClick={() => removePack(pack)} disabled={busyLevel !== null}>
              Paketi sil
            </button>
          </div>
        </>
      )}

      {message && (
        <p className="note" aria-live="polite">
          {message}
        </p>
      )}
    </section>
  );
}
