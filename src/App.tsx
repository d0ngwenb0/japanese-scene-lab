import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import scenariosData from './data/scenarios.json';
import type { Scenario, Settings, ThemeMode } from './types';
import { loadState, saveState } from './lib/storage';
import { useFavorites } from './lib/favorites';
import { useWeather } from './lib/useWeather';
import { WeatherDecor } from './components/WeatherDecor';
import { stripFurigana } from './lib/copy';
import { ScenarioList } from './components/ScenarioList';
import { PlayerView } from './components/PlayerView';
import { resetFocusChrome } from './components/FocusLyricsOverlay';
import { PullToRefresh } from './components/PullToRefresh';
import { GlossaryTooltip, type GlossaryAskPayload } from './components/GlossaryTooltip';
import { ensureGlossaryLoaded } from './lib/glossary';

// scenarios.json 按新增时间顺序追加，前端展示按最新优先倒序排列。
const scenarios = [...(scenariosData as Scenario[])].reverse();

function readRoute(): { sceneId: string | null; lineId?: string } {
  const match = window.location.hash.match(/^#\/s\/([a-z0-9-]+)(?:\?([^#]*))?/i);
  if (!match) return { sceneId: null };
  const lineId = match[2] ? new URLSearchParams(match[2]).get('l') || undefined : undefined;
  return { sceneId: match[1], lineId };
}

export default function App() {
  const [state, setState] = useState(loadState);
  const [route, setRoute] = useState(readRoute);
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false,
  );

  const { settings } = state;

  const weatherState = useWeather(settings.weather);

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
    [route.sceneId],
  );

  const edgeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme;
    document.documentElement.dataset.palette = settings.palette;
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
  }, [resolvedTheme, settings.palette, active]);

  useEffect(() => {
    if (active) {
      void ensureGlossaryLoaded();
      return;
    }
    const ric = (window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    }).requestIdleCallback;
    const cic = (window as Window & { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback;
    if (typeof ric === 'function') {
      const id = ric(() => void ensureGlossaryLoaded(), { timeout: 1200 });
      return () => cic?.(id);
    }
    const timer = window.setTimeout(() => void ensureGlossaryLoaded(), 300);
    return () => window.clearTimeout(timer);
  }, [active]);

  const [autoPlayNext, setAutoPlayNext] = useState(false);
  const [replayTick, setReplayTick] = useState(0);
  const [focusMode, setFocusMode] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);

  useEffect(() => {
    document.title = active ? `${stripFurigana(active.title)} · Scene Lab` : 'Scene Lab · 场景日语';
    if (!focusMode && !document.fullscreenElement) {
      window.scrollTo(0, 0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);
  const { isFavorite, toggleFavorite, favoriteCount } = useFavorites();

  useEffect(() => {
    if (!focusMode) resetFocusChrome();
  }, [focusMode]);
  const [timerEndAt, setTimerEndAt] = useState<number | null>(null);
  const [timerPreset, setTimerPreset] = useState<number | null>(null);
  const [timerStopTick, setTimerStopTick] = useState(0);
  const [pendingAiAsk, setPendingAiAsk] = useState<{ id: number; text: string } | null>(null);
  const askIdRef = useRef(0);

  const open = useCallback((id: string) => {
    setAutoPlayNext(false);
    setPendingAiAsk(null);
    window.location.hash = `#/s/${id}`;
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
  }, [active]);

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

  return (
    <div className="app">
      <div ref={edgeRef} className="top-edge" aria-hidden="true" />
      <WeatherDecor weather={weatherState.info} enabled={settings.weather && !focusMode} />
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
          weatherState={weatherState}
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
          weatherState={weatherState}
        />
      )}
      <PullToRefresh />
      <GlossaryTooltip onAskWord={active ? handleAskWord : undefined} />
    </div>
  );
}
