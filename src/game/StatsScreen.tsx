import { useMemo, useState } from 'react';
import { parseRows } from '../core/clues';
import type { Level } from '../core/types';
import { Thumb } from '../ui/Thumb';
import { formatTime } from './progress';
import { addDays, computeStats, dayKey, loadRecords, type Breakdown } from './stats';

const WEEKS = 26;
const RECENT = 6;
/** Takvim renginin 1–4. basamaklarına giren en az çözüm sayıları. */
const STEPS = [1, 2, 4, 7];
const STEP_LABELS = ['1', '2–3', '4–6', '7+'];
const WEEKDAYS = ['Pzt', '', 'Çar', '', 'Cum', '', 'Paz'];

const number = (n: number) => n.toLocaleString('tr-TR');
const percent = (part: number, whole: number) => Math.floor((100 * part) / whole);
const dayName = (d: Date) => d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', weekday: 'long' });
const shortDay = (d: Date) => d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric' });

function formatDuration(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return `${Math.floor(ms / 1000)} sn`;
  const hours = Math.floor(minutes / 60);
  return hours ? `${number(hours)} sa ${minutes % 60} dk` : `${minutes} dk`;
}

interface Props {
  levels: Level[];
  onBack: () => void;
  onPlay: (id: string) => void;
}

export function StatsScreen({ levels, onBack, onPlay }: Props) {
  const stats = useMemo(() => computeStats(levels, loadRecords(), new Date()), [levels]);
  const names = useMemo(() => new Map(levels.map((l) => [l.id, l.name])), [levels]);
  const challengeGames = stats.challengeWon + stats.challengeLost;

  return (
    <div className="screen">
      <header className="bar">
        <button className="nav" onClick={onBack} aria-label="Seviyelere dön">
          ‹
        </button>
        <h1>İstatistikler</h1>
      </header>

      {stats.wins === 0 && challengeGames === 0 ? (
        <p className="empty">
          Henüz çözülmüş bulmaca yok. İlkini çözünce sürelerin, serilerin ve rekorların burada birikir.
        </p>
      ) : (
        <>
          <section className="panel">
            <h2>Çözülen bulmaca</h2>
            <div className="hero">
              {number(stats.solved)} <small>/ {number(stats.total)}</small>
            </div>
            <Meter value={stats.solved} total={stats.total} />
          </section>

          <div className="tiles">
            <Tile
              label="Günlük seri"
              value={`${number(stats.streak)} gün`}
              note={`En uzun: ${number(stats.longestStreak)} gün`}
            />
            <Tile label="Çözme süresi" value={formatDuration(stats.time)} note={`${number(stats.wins)} çözümde`} />
            <Tile label="Karalanan kare" value={number(stats.filled)} note="Çözdüğün resimlerde" />
            <Tile
              label="İpucusuz"
              value={stats.hintKnown ? `%${percent(stats.hintless, stats.hintKnown)}` : '–'}
              note={
                stats.hintKnown
                  ? `${number(stats.hintKnown)} çözümün ${number(stats.hintless)} tanesi`
                  : 'Yeni çözümlerden sayılır'
              }
            />
            <Tile
              label="Challenge"
              value={challengeGames ? `${number(stats.challengeWon)} / ${number(challengeGames)}` : '–'}
              note={
                challengeGames ? `kazanıldı, ${number(stats.challengeFlawless)} tanesi hatasız` : 'Henüz oynanmadı'
              }
            />
          </div>

          <Calendar days={stats.days} />

          <section className="panel">
            <h2>Süreler</h2>
            <TimeTable heading="Ebat" rows={stats.bySize} names={names} />
            <TimeTable heading="Zorluk" rows={stats.byDifficulty} names={names} />
            <p className="note">
              Tipik süre, bulmacaları ilk çözüşlerinin ortancasıdır. İpucu kullanılan oyunlar sürelere katılmaz.
            </p>
          </section>

          {stats.recent.length > 0 && (
            <section>
              <h2>Son çözülenler</h2>
              <div className="cards">
                {stats.recent.slice(0, RECENT).map(({ level, record }) => (
                  <button key={level.id} className="card done" onClick={() => onPlay(level.id)}>
                    <Thumb grid={parseRows(level.rows)} />
                    <span className="card-name">{level.name}</span>
                    <span className="card-meta">
                      {record.challenge ? '♥ ' : ''}
                      {formatTime(record.elapsed)}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}

function Tile({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="tile">
      <span className="card-meta">{label}</span>
      <span className="tile-value">{value}</span>
      <span className="card-meta">{note}</span>
    </div>
  );
}

function Meter({ value, total }: { value: number; total: number }) {
  return (
    <span className="pack-bar" aria-hidden="true">
      <span style={{ width: `${total ? (100 * value) / total : 0}%` }} />
    </span>
  );
}

function TimeTable({ heading, rows, names }: { heading: string; rows: Breakdown[]; names: Map<string, string> }) {
  return (
    <table className="times">
      <thead>
        <tr>
          <th scope="col">{heading}</th>
          <th scope="col">Çözülen</th>
          <th scope="col">Tipik süre</th>
          <th scope="col">En iyi süre</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.key}>
            <th scope="row">{r.key}</th>
            <td>
              {number(r.solved)}/{number(r.total)}
              <Meter value={r.solved} total={r.total} />
            </td>
            <td>{r.typical === null ? '–' : formatTime(r.typical)}</td>
            <td>
              {r.best ? formatTime(r.best.elapsed) : '–'}
              {r.best && names.has(r.best.id) && <span className="best-name">{names.get(r.best.id)}</span>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Son yarım yılın gün gün çözüm sayısı; sütunlar hafta, satırlar pazartesiden pazara günler. */
function Calendar({ days }: { days: Map<string, number> }) {
  const [hovered, setHovered] = useState<Date | null>(null);
  const today = new Date();
  const monday = addDays(today, -((today.getDay() + 6) % 7));
  const start = addDays(monday, -7 * (WEEKS - 1));
  const weeks = Array.from({ length: WEEKS }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => addDays(start, w * 7 + d)),
  );
  const count = (d: Date) => days.get(dayKey(d)) ?? 0;
  const step = (n: number) => STEPS.filter((min) => n >= min).length;
  const visible = weeks.flat().filter((d) => d <= today);
  const active = visible.filter((d) => count(d) > 0).reverse();
  const total = active.reduce((sum, d) => sum + count(d), 0);

  return (
    <section className="panel">
      <h2>Son {WEEKS} hafta</h2>
      <div className="calendar" aria-hidden="true" onPointerLeave={() => setHovered(null)}>
        <span />
        {weeks.map((week, w) => {
          // Ay adı, ayın ilk gününün düştüğü haftanın üstüne yazılır.
          const first = week.find((d) => d.getDate() === 1);
          return (
            <span key={w} className="month">
              {first && w < WEEKS - 1 ? first.toLocaleDateString('tr-TR', { month: 'short' }) : ''}
            </span>
          );
        })}
        {WEEKDAYS.map((name, d) => [
          <span key={`ad-${d}`} className="weekday">
            {name}
          </span>,
          ...weeks.map((week, w) =>
            week[d] > today ? (
              <span key={w} />
            ) : (
              <span key={w} className="day-hit" onPointerEnter={() => setHovered(week[d])}>
                <span className={`day d${step(count(week[d]))}`} />
              </span>
            ),
          ),
        ])}
      </div>
      <div className="row calendar-foot">
        <span className="note">
          {hovered
            ? `${dayName(hovered)}: ${count(hovered) ? `${number(count(hovered))} çözüm` : 'çözüm yok'}`
            : `${number(active.length)} günde ${number(total)} çözüm`}
        </span>
        <span className="legend note">
          Günde
          {STEP_LABELS.map((label, i) => (
            <span key={label}>
              <span className={`day d${i + 1}`} />
              {label}
            </span>
          ))}
        </span>
      </div>
      {active.length > 0 && (
        <details>
          <summary className="note">Gün gün listele</summary>
          <table className="times days">
            <thead>
              <tr>
                <th scope="col">Gün</th>
                <th scope="col">Çözüm</th>
              </tr>
            </thead>
            <tbody>
              {active.map((d) => (
                <tr key={dayKey(d)}>
                  <th scope="row">{shortDay(d)}</th>
                  <td>{number(count(d))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </section>
  );
}
