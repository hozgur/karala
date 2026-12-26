import { useCallback, useEffect, useMemo, useState } from 'react';
import { listLevels, listPacks } from './api';
import type { Level, Pack } from './core/types';
import { DesignerScreen } from './designer/DesignerScreen';
import { GameScreen } from './game/GameScreen';
import { groupLevels } from './game/groups';
import { LevelSelect } from './game/LevelSelect';
import { StatsScreen } from './game/StatsScreen';
import { importSolved } from './game/stats';
import { loadChallenge, loadProgress, saveChallenge } from './game/progress';

const go = (hash: string) => {
  window.location.hash = hash;
};

export function App() {
  const [data, setData] = useState<{ levels: Level[]; packs: Pack[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [route, setRoute] = useState(window.location.hash);
  const [challenge, setChallenge] = useState(loadChallenge);
  const toggleChallenge = () => {
    saveChallenge(!challenge);
    setChallenge(!challenge);
  };

  const reload = useCallback(() => {
    Promise.all([listLevels(), listPacks()])
      .then(([levels, packs]) => {
        importSolved(levels);
        setData({ levels, packs });
        setError(null);
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  useEffect(reload, [reload]);
  useEffect(() => {
    const onHash = () => setRoute(window.location.hash);
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const groups = useMemo(() => (data ? groupLevels(data.levels, data.packs) : []), [data]);

  if (error) return <p className="empty">Seviyeler yüklenemedi: {error}</p>;
  if (!data) return <p className="empty">Yükleniyor…</p>;

  if (route === '#/tasarim') {
    return <DesignerScreen levels={data.levels} packs={data.packs} onChanged={reload} onBack={() => go('#/')} />;
  }

  if (route === '#/istatistik') {
    return <StatsScreen levels={data.levels} onBack={() => go('#/')} onPlay={(id) => go(`#/oyna/${id}`)} />;
  }

  const playId = route.startsWith('#/oyna/') ? route.slice('#/oyna/'.length) : null;
  const ordered = groups.flatMap((g) => g.levels);
  const level = playId ? ordered.find((l) => l.id === playId) : undefined;
  if (level) {
    // Sonraki: ekrandaki sırada bu seviyeden sonra gelen ilk çözülmemiş seviye.
    const index = ordered.indexOf(level);
    const next = [...ordered.slice(index + 1), ...ordered.slice(0, index)].find(
      (l) => !loadProgress(l.id, l.size)?.done,
    );
    return (
      <GameScreen
        key={level.id}
        level={level}
        challenge={challenge}
        onBack={() => go('#/')}
        onNext={next ? () => go(`#/oyna/${next.id}`) : undefined}
      />
    );
  }

  return (
    <LevelSelect
      groups={groups}
      challenge={challenge}
      onToggleChallenge={toggleChallenge}
      onPlay={(id) => go(`#/oyna/${id}`)}
      onStats={() => go('#/istatistik')}
      onDesigner={() => go('#/tasarim')}
    />
  );
}
