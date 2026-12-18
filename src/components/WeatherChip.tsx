import type { WeatherKind } from '../lib/weather';
import { WEATHER_LABELS } from '../lib/weather';
import type { WeatherState } from '../lib/useWeather';

interface Props {
  weatherState: WeatherState;
  enabled: boolean;
  onToggle: () => void;
}

const STROKE = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const;

export function WeatherIcon({ kind, isDay, size }: { kind: WeatherKind; isDay: boolean; size: number }) {
  const cloud = <path d="M18.2 11.2h-1.26A8 8 0 1 0 9.3 20h8.9a5 5 0 0 0 0-8.8z" />;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" {...STROKE}>
      {kind === 'clear' && isDay && (
        <>
          <circle cx="12" cy="12" r="3.6" />
          <path d="M12 3.2v1.9M12 18.9v1.9M3.2 12h1.9M18.9 12h1.9M5.8 5.8l1.3 1.3M16.9 16.9l1.3 1.3M18.2 5.8l-1.3 1.3M7.1 16.9l-1.3 1.3" />
        </>
      )}
      {kind === 'clear' && !isDay && (
        <path d="M19.5 14.2A7.6 7.6 0 0 1 9.8 4.5a7.6 7.6 0 1 0 9.7 9.7z" />
      )}
      {kind === 'partly' && (
        <>
          {isDay ? (
            <>
              <circle cx="8" cy="7.6" r="2.5" />
              <path d="M8 3.4v1.6M3.6 7.6h1.6M4.9 4.5l1.1 1.1" />
            </>
          ) : (
            <path d="M9.6 4.4A3.8 3.8 0 0 0 6.1 9.8a3.8 3.8 0 0 0 5.3-1.9A3 3 0 0 1 9.6 4.4Z" />
          )}
          {cloud}
        </>
      )}
      {(kind === 'cloudy' || kind === 'fog' || kind === 'rain' || kind === 'snow' || kind === 'thunder') &&
        cloud}
      {kind === 'fog' && <path d="M5.5 19.5h8.5M16.5 19.5H19" />}
      {kind === 'rain' && <path d="M8.2 19.6v1.8M12.2 20.4v1.8M16.2 19.6v1.8" />}
      {kind === 'snow' && (
        <>
          <circle cx="8.2" cy="20.4" r="0.9" fill="currentColor" stroke="none" />
          <circle cx="12.2" cy="21.2" r="0.9" fill="currentColor" stroke="none" />
          <circle cx="16.2" cy="20.4" r="0.9" fill="currentColor" stroke="none" />
        </>
      )}
      {kind === 'thunder' && <path d="M12.8 12.6l-3.9 3.8h2.9l-1 3.1 3.9-3.8h-2.9z" />}
    </svg>
  );
}

export function WeatherChip({ weatherState, enabled, onToggle }: Props) {
  const { info, status } = weatherState;
  const kind: WeatherKind = enabled && info ? info.kind : 'cloudy';
  const isDay = info?.isDay ?? true;

  let ariaLabel = '天气装饰';
  let title = '天气装饰已关闭（点击开启）';

  if (enabled) {
    if (status === 'ready' && info) {
      const parts = [WEATHER_LABELS[info.kind]];
      if (info.tempC != null) parts.push(`${Math.round(info.tempC)}°`);
      if (info.city) parts.push(info.city);
      const summary = parts.join(' ');
      ariaLabel = `天气装饰（${summary}）`;
      title = `天气装饰：${summary}（点击关闭）`;
    } else if (status === 'error') {
      ariaLabel = '天气装饰（暂无法获取天气）';
      title = '天气装饰：暂无法获取当日天气（点击关闭）';
    } else {
      ariaLabel = '天气装饰（获取中）';
      title = '天气装饰：正在获取当日天气…';
    }
  }

  return (
    <button
      type="button"
      className={enabled ? 'icon-btn weather-chip is-on' : 'icon-btn weather-chip'}
      onClick={onToggle}
      aria-pressed={enabled}
      aria-label={ariaLabel}
      title={title}
    >
      <WeatherIcon kind={kind} isDay={isDay} size={15} />
    </button>
  );
}
