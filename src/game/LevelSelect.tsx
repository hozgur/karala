import { useState } from 'react';
import { parseRows } from '../core/clues';
import { Thumb } from '../ui/Thumb';
import type { LevelGroup } from './groups';
import { MAX_LIVES, formatTime, loadProgress } from './progress';

const OPEN_KEY = 'nonogram:acik-paket';

function loadOpen(): string | null {
  try {
    return localStorage.getItem(OPEN_KEY);
  } catch {
    return null;
  }
}

function saveOpen(key: string | null): void {
  try {
    if (key) localStorage.setItem(OPEN_KEY, key);
    else localStorage.removeItem(OPEN_KEY);
  } catch {
    // Saklanamazsa seçim yalnızca bu oturumda geçerli olur.
  }
}

interface Props {
  groups: LevelGroup[];
  challenge: boolean;
  onToggleChallenge: () => void;
  onPlay: (id: string) => void;
  onStats: () => void;
  onDesigner: () => void;
}

export function LevelSelect({ groups, challenge, onToggleChallenge, onPlay, onStats, onDesigner }: Props) {
  // Aynı anda tek paket açık durur; son açılan hatırlanır.
  const [openKey, setOpenKey] = useState<string | null>(loadOpen);
  const toggle = (key: string) => {
    const next = key === openKey ? null : key;
    saveOpen(next);
    setOpenKey(next);
  };

  const progressOf = (group: LevelGroup) => group.levels.map((l) => loadProgress(l.id, l.size));
  const open = groups.find((g) => g.key === openKey) ?? null;
  const openProgress = open ? progressOf(open) : [];

  return (
    <div className="screen">
      <header className="bar home">
        <h1>Karala</h1>
        <button
          className={challenge ? 'on' : ''}
          aria-pressed={challenge}
          onClick={onToggleChallenge}
          title={`Boş olması gereken hücreyi doldurmak bir hak götürür; ${MAX_LIVES} hak biterse oyun biter.`}
        >
          ♥ Challenge: {challenge ? 'açık' : 'kapalı'}
        </button>
        <button onClick={onStats}>İstatistikler</button>
        <button onClick={onDesigner}>Tasarımcı</button>
      </header>

      {groups.length === 0 && (
        <p className="empty">
          Henüz seviye yok. <button onClick={onDesigner}>Tasarımcıda</button> ilk paketi oluştur.
        </p>
      )}

      <div className="packs">
        {groups.map((group) => {
          const solved = progressOf(group).filter((p) => p?.done).length;
          const total = group.levels.length;
          const isOpen = group.key === openKey;
          return (
            <button
              key={group.key}
              className={`pack${isOpen ? ' open' : ''}`}
              aria-expanded={isOpen}
              onClick={() => toggle(group.key)}
            >
              <span className="pack-size">
                {group.size}×{group.size}
              </span>
              <span className="pack-name">{group.title}</span>
              <span className="card-meta">
                {solved}/{total} çözüldü
              </span>
              <span className="pack-bar" aria-hidden="true">
                <span style={{ width: `${total ? (100 * solved) / total : 0}%` }} />
              </span>
            </button>
          );
        })}
      </div>

      {open && (
        <section>
          <h2>
            {open.title}
            <small>
              {open.size}×{open.size}
            </small>
          </h2>
          <div className="cards">
            {open.levels.map((level, i) => {
              const p = openProgress[i];
              const done = p?.done === true;
              const started = !done && p?.cells.some((r) => /1/.test(r));
              return (
                <button key={level.id} className={`card${done ? ' done' : ''}`} onClick={() => onPlay(level.id)}>
                  {done ? <Thumb grid={parseRows(level.rows)} /> : <span className="thumb unknown">{i + 1}</span>}
                  <span className="card-name">{done ? level.name : `Bulmaca ${i + 1}`}</span>
                  <span className="card-meta">
                    {done
                      ? `${p.challenge ? '♥ ' : ''}${formatTime(p.elapsed)}`
                      : challenge && p?.lives !== undefined && p.lives <= 0
                        ? 'oyun bitti'
                        : started
                          ? 'devam ediyor'
                          : level.difficulty}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {groups.length > 0 && !open && <p className="empty">Bulmacalarını görmek için bir paket seç.</p>}
    </div>
  );
}
