import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Scenario, Settings, ThemeMode } from './types';
import { loadScenarios } from './lib/scenarios';
import { loadState, saveState } from './lib/storage';
import { useFavorites } from './lib/favorites';
import { stripFurigana } from './lib/copy';
import { ScenarioList } from './components/ScenarioList';
import { PlayerView } from './components/PlayerView';
import { TranslateView } from './components/TranslateView';
import { resetFocusChrome } from './components/FocusLyricsOverlay';
import { GlossaryTooltip, type GlossaryAskPayload } from './components/GlossaryTooltip';
import { ensureGlossaryLoaded } from './lib/glossary';

type AppRoute = { view: 'home' | 'translate' | 'scene'; sceneId: string | null; lineId?: string };

function readRoute(): AppRoute {
  const hash = window.location.hash;
  if (/^#\/translate(?:[/?#]|$)/i.test(hash)) {
    return { view: 'translate', sceneId: null };
  }
  const match = hash.match(/^#\/s\/([a-z0-9-]+)(?:\?([^#]*))?/i);
  if (!match) return { view: 'home', sceneId: null };
  const lineId = match[2] ? new URLSearchParams(match[2]).get('l') || undefined : undefined;
  return { view: 'scene', sceneId: match[1], lineId };
}

export default function App() {
  const [state, setState] = useState(loadState);
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [scenesLoaded, setScenesLoaded] = useState(false);
  const [route, setRoute] = useState(readRoute);
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false,
  );

  const { settings } = state;

  useEffect(() => {
    let alive = true;
    void loadScenarios().then((list) => {
      if (!alive) return;
      setScenarios(list);
      setScenesLoaded(true);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const onHashChange = () => setRoute(readRoute());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    saveState(state);
  }, [state]);

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  const resolvedTheme =
    settings.theme === 'auto' ? (systemDark ? 'dark' : 'light') : settings.theme;

  const active = useMemo(
    () => scenarios.find((scene) => scene.id === route.sceneId) ?? null,
    [scenarios, route.sceneId],
  );

  const edgeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme;
    const style = getComputedStyle(document.documentElement);
    const surface = style.getPropertyValue('--surface').trim() || style.getPropertyValue('--bg').trim();
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', surface || (resolvedTheme === 'dark' ? '#1c1e23' : '#fffdf9'));

    // 切页 / 换主题后强制顶端实色条重新合成，让 WebKit 重新采样顶部颜色，避免掉回模糊。
    const frame = window.requestAnimationFrame(() => {
      const edge = edgeRef.current;
      if (!edge) return;
      edge.style.display = 'none';
      void edge.offsetHeight;
      edge.style.display = '';
    });
    return () => window.cancelAnimationFrame(frame);
  }, [resolvedTheme, active]);

  useEffect(() => {
    // 只在真正打开场景或互译练习时按需加载词库；列表页不再无条件预取 2.5MB。
    if (active || route.view === 'translate') void ensureGlossaryLoaded();
  }, [active, route.view]);

  const [autoPlayNext, setAutoPlayNext] = useState(false);
  const [replayTick, setReplayTick] = useState(0);
  const [focusMode, setFocusMode] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);

  useEffect(() => {
    document.title = active
      ? `${stripFurigana(active.title)} · Scene Lab`
      : route.view === 'translate'
        ? '中日互译 · Scene Lab'
        : 'Scene Lab · 场景日语';
    if (!focusMode && !document.fullscreenElement) {
      window.scrollTo(0, 0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, route.view]);
  const { isFavorite, toggleFavorite, favoriteCount } = useFavorites();

  useEffect(() => {
    if (!focusMode) resetFocusChrome();
  }, [focusMode]);
  const [timerEndAt, setTimerEndAt] = useState<number | null>(null);
  const [timerPreset, setTimerPreset] = useState<number | null>(null);
  const [timerStopTick, setTimerStopTick] = useState(0);
  const [pendingAiAsk, setPendingAiAsk] = useState<{ id: number; text: string } | null>(null);
  const askIdRef = useRef(0);

  const open = useCallback((id: string, lineId?: string) => {
    setAutoPlayNext(false);
    setPendingAiAsk(null);
    window.location.hash = `#/s/${id}${lineId ? `?l=${encodeURIComponent(lineId)}` : ''}`;
  }, []);

  const back = useCallback(() => {
    setAutoPlayNext(false);
    setFocusMode(false);
    setAiOpen(false);
    setPendingAiAsk(null);
    window.location.hash = '#/';
  }, []);

  const handleAskWord = useCallback((payload: GlossaryAskPayload) => {
    const readingPart = payload.reading ? `（${payload.reading}）` : '';
    const sentencePart = payload.sentence ? `在「${payload.sentence}」中` : '在本句中';
    const text = `请结合上下文深入讲解「${payload.surface}」${readingPart}（${payload.pos}）${sentencePart}的准确含义、语法/语气细节及常见搭配。`;
    askIdRef.current += 1;
    setFocusMode(false);
    setPendingAiAsk({ id: askIdRef.current, text });
    setAiOpen(true);
  }, []);

  const advanceToRandomScene = useCallback(() => {
    if (!active) return;
    const pool = scenarios.length > 1
      ? scenarios.filter((s) => s.id !== active.id)
      : scenarios;
    const next = pool[Math.floor(Math.random() * pool.length)];
    if (!next) return;
    setAutoPlayNext(true);
    if (next.id === active.id) {
      setReplayTick((t) => t + 1);
    } else {
      window.location.hash = `#/s/${next.id}`;
    }
  }, [active, scenarios]);

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setState((prev) => ({ ...prev, settings: { ...prev.settings, ...patch } }));
  }, []);

  const setPlaybackTimer = useCallback((minutes: number | null) => {
    if (minutes === null || minutes <= 0) {
      setTimerEndAt(null);
      setTimerPreset(null);
      return;
    }
    setTimerEndAt(Date.now() + minutes * 60_000);
    setTimerPreset(minutes);
  }, []);

  useEffect(() => {
    if (timerEndAt === null) return;
    const triggerStop = () => {
      if (Date.now() < timerEndAt) return false;
      setTimerEndAt(null);
      setTimerPreset(null);
      setAutoPlayNext(false);
      setTimerStopTick((t) => t + 1);
      return true;
    };
    if (triggerStop()) return;
    const timeoutId = window.setTimeout(
      triggerStop,
      Math.max(0, timerEndAt - Date.now()) + 50,
    );
    const onVisibility = () => {
      if (document.visibilityState === 'visible') triggerStop();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearTimeout(timeoutId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [timerEndAt]);

  const changeTheme = useCallback(
    (theme: ThemeMode) => {
      updateSettings({ theme });
    },
    [updateSettings],
  );

  if (!scenesLoaded) {
    return (
      <div className="app" aria-busy="true">
        <div className="app-boot">
          <div className="app-boot-ring" />
          <span className="app-boot-text">加载中…</span>
        </div>
      </div>
    );
  }

  return (
    <div className="app">
      <div ref={edgeRef} className="top-edge" aria-hidden="true" />
      {active ? (
        <PlayerView
          key={`${active.id}:${route.lineId ?? ''}:${replayTick}`}
          scenario={active}
          scenarios={scenarios}
          initialLineId={route.lineId}
          settings={settings}
          theme={settings.theme}
          autoPlay={autoPlayNext}
          onBack={back}
          onThemeChange={changeTheme}
          onSettingsChange={updateSettings}
          onSceneChange={open}
          onSceneEnd={advanceToRandomScene}
          timerEndAt={timerEndAt}
          timerPreset={timerPreset}
          timerStopTick={timerStopTick}
          onTimerChange={setPlaybackTimer}
          focusMode={focusMode}
          onFocusModeChange={setFocusMode}
          aiOpen={aiOpen}
          onAiOpenChange={setAiOpen}
          pendingAiAsk={pendingAiAsk}
          onConsumePendingAiAsk={() => setPendingAiAsk(null)}
          isFavorite={isFavorite(active.id)}
          onToggleFavorite={() => toggleFavorite(active.id)}
        />
      ) : route.view === 'translate' ? (
        <TranslateView
          scenarios={scenarios}
          settings={settings}
          onSettingsChange={updateSettings}
          onOpenScene={open}
          isFavorite={isFavorite}
          favoriteCount={favoriteCount}
        />
      ) : (
        <ScenarioList
          scenarios={scenarios}
          settings={settings}
          onSettingsChange={updateSettings}
          onOpen={open}
          isFavorite={isFavorite}
          onToggleFavorite={toggleFavorite}
          favoriteCount={favoriteCount}
        />
      )}
      <GlossaryTooltip onAskWord={active ? handleAskWord : undefined} />
    </div>
  );
}
