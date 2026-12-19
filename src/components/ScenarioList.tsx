import { useEffect, useId, useMemo, useState, type CSSProperties } from 'react';
import type { JlptLevel, Scenario, Settings } from '../types';
import { ThemeToggle } from './ThemeToggle';
import { FullscreenToggle } from './FullscreenToggle';
import { ForceRefreshButton } from './ForceRefreshButton';
import { ChevronRightIcon, CloseIcon, GridIcon, ListIcon, SearchIcon, ShuffleIcon, StarIcon } from './Icons';
import { Furigana } from '../lib/furigana';
import { stripFurigana } from '../lib/copy';
import { loadLastVisited } from '../lib/storage';
import {
  CATEGORY_OPTIONS,
  categoryLabel,
  isSceneCategory,
  sceneCategory,
  type CategoryFilter,
  type SceneCategory,
} from '../lib/sceneCategories';
import {
  JLPT_LEVELS,
  isJlptLevel,
  sceneLevel,
  type LevelFilter,
} from '../lib/jlptLevels';
import { SceneCategoryFilter } from './SceneCategoryFilter';

interface Props {
  scenarios: Scenario[];
  settings: Settings;
  onSettingsChange: (patch: Partial<Settings>) => void;
  onOpen: (id: string, lineId?: string) => void;
  isFavorite: (id: string) => boolean;
  onToggleFavorite: (id: string) => void;
  favoriteCount: number;
}

type KindFilter = 'all' | 'dialogue' | 'passage' | 'jlpt';

const KIND_OPTIONS: Array<{ value: KindFilter; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'dialogue', label: '对话' },
  { value: 'passage', label: '短文' },
  { value: 'jlpt', label: 'JLPT' },
];

const FILTER_STORAGE_KEY = 'scene-lab:filter:v1';
let lastRandomId: string | null = null;

interface StoredFilters {
  kind: KindFilter;
  category: CategoryFilter;
  level: LevelFilter;
}

function readStoredFilters(): StoredFilters {
  try {
    const raw = sessionStorage.getItem(FILTER_STORAGE_KEY);
    if (!raw) return { kind: 'all', category: 'all', level: 'all' };
    const parsed = JSON.parse(raw) as Partial<StoredFilters>;
    const kind = KIND_OPTIONS.some((item) => item.value === parsed.kind)
      ? (parsed.kind as KindFilter)
      : 'all';
    const category = parsed.category === 'all' || isSceneCategory(parsed.category)
      ? (parsed.category as CategoryFilter)
      : 'all';
    const level = parsed.level === 'all' || isJlptLevel(parsed.level)
      ? (parsed.level as LevelFilter)
      : 'all';
    return { kind, category, level };
  } catch {
    return { kind: 'all', category: 'all', level: 'all' };
  }
}

export function ScenarioList({
  scenarios,
  settings,
  onSettingsChange,
  onOpen,
  isFavorite,
  onToggleFavorite,
  favoriteCount,
}: Props) {
  const [storedFilters] = useState(readStoredFilters);
  const [kind, setKind] = useState<KindFilter>(storedFilters.kind);
  const [category, setCategory] = useState<CategoryFilter>(storedFilters.category);
  const [level, setLevel] = useState<LevelFilter>(storedFilters.level);
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [query, setQuery] = useState('');
  const [lastVisited] = useState(() => loadLastVisited());
  const kindLabelId = useId();
  const levelLabelId = useId();

  const lastScene = useMemo(() => {
    if (!lastVisited) return null;
    const scene = scenarios.find((s) => s.id === lastVisited.sceneId);
    if (!scene) return null;
    const clampedIndex = Math.min(lastVisited.lineIndex, Math.max(0, scene.lines.length - 1));
    return { scene, lineIndex: clampedIndex, lineId: lastVisited.lineId };
  }, [lastVisited, scenarios]);

  const totalLines = scenarios.reduce((sum, scene) => sum + scene.lines.length, 0);

  const categoryCounts = useMemo(() => {
    const result = Object.fromEntries([
      ...CATEGORY_OPTIONS.map((option) => [option.value, 0]),
      ['other', 0],
    ]) as Record<SceneCategory, number>;
    for (const scene of scenarios) {
      result[sceneCategory(scene)] += 1;
    }
    return result;
  }, [scenarios]);

  const levelCounts = useMemo(() => {
    const result = Object.fromEntries(
      JLPT_LEVELS.map((lv) => [lv, 0]),
    ) as Record<JlptLevel, number>;
    for (const scene of scenarios) {
      const lv = sceneLevel(scene);
      if (lv) result[lv] += 1;
    }
    return result;
  }, [scenarios]);

  const trimmedQuery = query.trim().toLowerCase();
  const activeFilters = Boolean(
    kind !== 'all' || category !== 'all' || level !== 'all' || onlyFavorites || trimmedQuery,
  );

  const filtered = useMemo(
    () =>
      scenarios.filter((scene) => {
        if (onlyFavorites && !isFavorite(scene.id)) return false;
        if (category !== 'all' && sceneCategory(scene) !== category) return false;
        if (kind !== 'all' && (scene.kind ?? 'dialogue') !== kind) return false;
        if (level !== 'all' && sceneLevel(scene) !== level) return false;
        if (trimmedQuery) {
          const lv = sceneLevel(scene) ?? '';
          const cat = categoryLabel(sceneCategory(scene));
          const titlePlain = stripFurigana(scene.title).toLowerCase();
          const haystack = `${titlePlain} ${scene.title.toLowerCase()} ${scene.titleZh.toLowerCase()} ${cat.toLowerCase()} ${lv.toLowerCase()}`;
          if (!haystack.includes(trimmedQuery)) return false;
        }
        return true;
      }),
    [scenarios, category, kind, level, onlyFavorites, trimmedQuery, isFavorite],
  );

  const filteredLines = filtered.reduce((sum, scene) => sum + scene.lines.length, 0);
  const filteredHasDialogue = filtered.some((scene) => scene.kind !== 'passage');
  const filteredHasPassage = filtered.some((scene) => scene.kind === 'passage');
  const filteredUnit =
    filteredHasDialogue && filteredHasPassage ? '句/段' : filteredHasPassage ? '段' : '句';

  useEffect(() => {
    if (category !== 'all' && (categoryCounts[category] ?? 0) === 0) {
      setCategory('all');
    }
  }, [category, categoryCounts]);

  useEffect(() => {
    if (level !== 'all' && (levelCounts[level] ?? 0) === 0) {
      setLevel('all');
    }
  }, [level, levelCounts]);

  useEffect(() => {
    try {
      sessionStorage.setItem(FILTER_STORAGE_KEY, JSON.stringify({ kind, category, level }));
    } catch {
      // 隐私模式下忽略即可。
    }
  }, [kind, category, level]);

  const resetFilters = () => {
    setKind('all');
    setCategory('all');
    setLevel('all');
    setOnlyFavorites(false);
    setQuery('');
  };

  const randomStudy = () => {
    if (!filtered.length) return;
    let pool = filtered;
    if (filtered.length > 1 && lastRandomId) {
      const withoutLast = filtered.filter((scene) => scene.id !== lastRandomId);
      if (withoutLast.length) pool = withoutLast;
    }
    const scene = pool[Math.floor(Math.random() * pool.length)];
    lastRandomId = scene.id;
    onOpen(scene.id);
  };

  return (
    <div className="page">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            あ
          </span>
          <span className="brand-name">Scene Lab</span>
          <span className="brand-sub">场景日语</span>
        </div>
        <div className="topbar-actions">
          <ThemeToggle
            mode={settings.theme}
            onChange={(theme) => onSettingsChange({ theme })}
          />
          <ForceRefreshButton />
          <FullscreenToggle />
        </div>
      </header>

      <main className="home">
        {lastScene ? (
          <button
            type="button"
            className="continue-bar"
            onClick={() => onOpen(lastScene.scene.id, lastScene.lineId)}
          >
            <span className="continue-badge">继续上次</span>
            <span className="continue-emoji" aria-hidden="true">{lastScene.scene.emoji}</span>
            <span className="continue-titles">
              <strong lang="ja">{stripFurigana(lastScene.scene.title)}</strong>
              <small>{lastScene.scene.titleZh}</small>
            </span>
            <span className="continue-progress">
              第 {lastScene.lineIndex + 1}/{lastScene.scene.lines.length} {lastScene.scene.kind === 'passage' ? '段' : '句'}
            </span>
            <ChevronRightIcon width={15} height={15} className="continue-arrow" />
          </button>
        ) : null}

        <div className="home-head">
          <h1>场景</h1>
          <div className="home-tools">
            <div className="home-search">
              <SearchIcon width={14} height={14} className="home-search-icon" />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="搜场景、主题或 N1–N5…"
                aria-label="搜索场景"
              />
              {query ? (
                <button
                  type="button"
                  className="home-search-clear"
                  onClick={() => setQuery('')}
                  aria-label="清空搜索"
                >
                  <CloseIcon width={12} height={12} />
                </button>
              ) : null}
            </div>
            <button
              type="button"
              className="random-btn"
              onClick={randomStudy}
              disabled={!filtered.length}
              title="从当前筛选结果随机打开一个场景"
            >
              <ShuffleIcon width={14} height={14} />
              <span>随机学</span>
            </button>
            <div className="view-toggle" role="group" aria-label="显示方式">
              <button
                type="button"
                className={settings.view === 'list' ? 'view-btn is-on' : 'view-btn'}
                onClick={() => onSettingsChange({ view: 'list' })}
                aria-pressed={settings.view === 'list'}
                aria-label="列表模式"
                title="列表模式"
              >
                <ListIcon width={15} height={15} />
              </button>
              <button
                type="button"
                className={settings.view === 'card' ? 'view-btn is-on' : 'view-btn'}
                onClick={() => onSettingsChange({ view: 'card' })}
                aria-pressed={settings.view === 'card'}
                aria-label="卡片模式"
                title="卡片模式"
              >
                <GridIcon width={15} height={15} />
              </button>
            </div>
            <span className="home-count" aria-live="polite">
              {activeFilters
                ? `找到 ${filtered.length} 个 · ${filteredLines} ${filteredUnit}`
                : `${scenarios.length} 个 · ${totalLines} 句/段`}
            </span>
          </div>
        </div>

        <SceneCategoryFilter value={category} onChange={setCategory} counts={categoryCounts} />

        <div className="filter-row home-filter-row">
          <div className="filter-group" role="group" aria-labelledby={kindLabelId}>
            <span id={kindLabelId} className="filter-label">类型</span>
            {KIND_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                className={kind === option.value ? 'filter-chip is-on' : 'filter-chip'}
                onClick={() => setKind(option.value)}
                aria-pressed={kind === option.value}
              >
                {option.label}
              </button>
            ))}
            <button
              type="button"
              className={onlyFavorites ? 'filter-chip fav-filter-chip is-on' : 'filter-chip fav-filter-chip'}
              onClick={() => setOnlyFavorites((v) => !v)}
              aria-pressed={onlyFavorites}
            >
              <StarIcon width={12} height={12} filled={onlyFavorites} />
              <span>收藏{favoriteCount > 0 ? ` (${favoriteCount})` : ''}</span>
            </button>
          </div>

          <div className="filter-group" role="group" aria-labelledby={levelLabelId}>
            <span id={levelLabelId} className="filter-label">等级</span>
            <button
              type="button"
              className={level === 'all' ? 'filter-chip is-on' : 'filter-chip'}
              onClick={() => setLevel('all')}
              aria-pressed={level === 'all'}
            >
              全部
            </button>
            {JLPT_LEVELS.filter((lv) => levelCounts[lv] > 0 || level === lv).map((lv) => (
              <button
                key={lv}
                type="button"
                className={level === lv ? 'filter-chip level-chip is-on' : 'filter-chip level-chip'}
                data-level={lv}
                onClick={() => setLevel(lv)}
                aria-pressed={level === lv}
                title={`${lv} · ${levelCounts[lv]} 个场景`}
              >
                {lv}
              </button>
            ))}
          </div>

          {activeFilters ? (
            <button type="button" className="filter-reset" onClick={resetFilters}>
              重置
            </button>
          ) : null}
        </div>

        {filtered.length === 0 ? (
          scenarios.length === 0 ? (
            <div className="empty-state">
              <strong>暂无场景</strong>
              <p>当前还没有添加场景。</p>
            </div>
          ) : (
            <div className="empty-state">
              <strong>没有符合条件的场景</strong>
              <p>换个分类、类型或等级试试。</p>
              <button type="button" onClick={resetFilters}>
                清除筛选
              </button>
            </div>
          )
        ) : settings.view === 'card' ? (
          <ul key="cards" className="scene-cards">
            {filtered.map((scene, idx) => {
              const lv = sceneLevel(scene);
              const catLabel = categoryLabel(sceneCategory(scene));
              return (
              <li
                key={scene.id}
                className="scene-card"
                style={
                  {
                    '--scene-light': scene.accent,
                    '--scene-dark': scene.accentDark,
                  } as CSSProperties
                }
              >
                <button
                  type="button"
                  className="scene-card-main"
                  onClick={() => onOpen(scene.id)}
                >
                  <div className="scene-cover-wrap">
                    <img
                      className="scene-cover"
                      src={`${import.meta.env.BASE_URL}covers/${scene.id}.webp`}
                      alt=""
                      width={640}
                      height={360}
                      decoding="async"
                      {...(idx < 2 ? { fetchPriority: 'high' as const } : { loading: 'lazy' as const })}
                      onError={(event) => {
                        event.currentTarget.parentElement?.classList.add('is-broken');
                      }}
                    />
                    <span className="scene-cover-badges">
                      {lv ? (
                        <span className="kind-badge level-badge" data-level={lv}>
                          {lv}
                        </span>
                      ) : null}
                      {scene.kind === 'jlpt' ? <span className="kind-badge kind-jlpt">JLPT</span> : null}
                      {scene.kind === 'passage' ? <span className="kind-badge">短文</span> : null}
                    </span>
                  </div>
                  <span className="scene-card-body">
                    <span className="card-title" lang="ja">
                      <Furigana text={scene.title} />
                    </span>
                    <span className="card-zh">{scene.titleZh}</span>
                    <span className="card-foot">
                      <span className="card-cat">{catLabel}</span>
                      <span className="card-dot" aria-hidden="true">·</span>
                      <span>{scene.lines.length} {scene.kind === 'passage' ? '段' : '句'}</span>
                    </span>
                  </span>
                </button>
                <div className="scene-card-actions">
                  <button
                    type="button"
                    className={isFavorite(scene.id) ? 'fav-btn is-on' : 'fav-btn'}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFavorite(scene.id);
                    }}
                    aria-label={isFavorite(scene.id) ? '取消收藏' : '收藏场景'}
                    aria-pressed={isFavorite(scene.id)}
                    title={isFavorite(scene.id) ? '取消收藏' : '收藏场景'}
                  >
                    <StarIcon width={15} height={15} filled={isFavorite(scene.id)} />
                  </button>
                </div>
              </li>
              );
            })}
          </ul>
        ) : (
          <ul key="list" className="scene-list">
            {filtered.map((scene, idx) => {
              const lv = sceneLevel(scene);
              const catLabel = categoryLabel(sceneCategory(scene));
              return (
              <li
                key={scene.id}
                className="scene-row"
                style={
                  {
                    '--scene-light': scene.accent,
                    '--scene-dark': scene.accentDark,
                  } as CSSProperties
                }
              >
                <button type="button" className="scene" onClick={() => onOpen(scene.id)}>
                  <span className="scene-row-cover-wrap" aria-hidden="true">
                    <img
                      className="scene-row-cover"
                      src={`${import.meta.env.BASE_URL}covers/${scene.id}.webp`}
                      alt=""
                      width={640}
                      height={360}
                      decoding="async"
                      {...(idx < 2 ? { fetchPriority: 'high' as const } : { loading: 'lazy' as const })}
                      onError={(event) => {
                        event.currentTarget.parentElement?.classList.add('is-broken');
                      }}
                    />
                  </span>
                  <span className="scene-main">
                    <span className="scene-title">
                      <span className="scene-jp" lang="ja">
                        <Furigana text={scene.title} />
                      </span>
                      {lv ? (
                        <span className="kind-badge level-badge" data-level={lv}>
                          {lv}
                        </span>
                      ) : null}
                      {scene.kind === 'jlpt' ? <span className="kind-badge kind-jlpt">JLPT</span> : null}
                      {scene.kind === 'passage' ? <span className="kind-badge">短文</span> : null}
                      <span className="scene-cat-tag">{catLabel}</span>
                    </span>
                    <span className="scene-zh">{scene.titleZh}</span>
                  </span>
                  <span className="scene-side">
                    <span className="scene-count">{scene.lines.length} {scene.kind === 'passage' ? '段' : '句'}</span>
                  </span>
                </button>
                <div className="scene-row-actions">
                  <button
                    type="button"
                    className={isFavorite(scene.id) ? 'fav-btn fav-btn-row is-on' : 'fav-btn fav-btn-row'}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFavorite(scene.id);
                    }}
                    aria-label={isFavorite(scene.id) ? '取消收藏' : '收藏场景'}
                    aria-pressed={isFavorite(scene.id)}
                    title={isFavorite(scene.id) ? '取消收藏' : '收藏场景'}
                  >
                    <StarIcon width={15} height={15} filled={isFavorite(scene.id)} />
                  </button>
                </div>
              </li>
              );
            })}
          </ul>
        )}
      </main>
    </div>
  );
}
