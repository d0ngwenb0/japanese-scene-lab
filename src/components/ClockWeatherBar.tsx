import { useEffect, useState } from 'react';
import type { WeatherState } from '../lib/useWeather';
import { WEATHER_LABELS, WEATHER_LABELS_JA } from '../lib/weather';
import { RefreshIcon } from './Icons';
import { WeatherIcon } from './WeatherChip';

const ZH_WEEKDAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
const ZH_SHORT_WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const JA_WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function useNow(intervalMs: number): Date {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let timerId: number | null = null;

    const tick = () => {
      setNow(new Date());
    };

    const start = () => {
      if (timerId !== null || document.visibilityState === 'hidden') return;
      tick();
      timerId = window.setInterval(tick, intervalMs);
    };

    const stop = () => {
      if (timerId !== null) {
        window.clearInterval(timerId);
        timerId = null;
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        stop();
      } else {
        start();
      }
    };

    start();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [intervalMs]);

  return now;
}

function formatClockParts(now: Date) {
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const day = now.getDate();
  const dow = now.getDay();
  const hours = pad2(now.getHours());
  const minutes = pad2(now.getMinutes());
  const seconds = pad2(now.getSeconds());

  const isoDate = `${year}-${pad2(month)}-${pad2(day)}`;
  const isoDateTime = `${isoDate}T${hours}:${minutes}:${seconds}`;
  const timeFull = `${hours}:${minutes}:${seconds}`;
  const timeShort = `${hours}:${minutes}`;

  const zhDate = `${year}年${month}月${day}日 ${ZH_WEEKDAYS[dow]}`;
  const shortDate = `${month}/${day} ${ZH_SHORT_WEEKDAYS[dow]}`;
  const jaDate = `${month}月${day}日（${JA_WEEKDAYS[dow]}）`;

  const h = now.getHours();
  const jaGreeting =
    h < 5 || h >= 18 ? 'こんばんは' : h < 11 ? 'おはようございます' : 'こんにちは';

  return { isoDate, isoDateTime, timeFull, timeShort, zhDate, shortDate, jaDate, jaGreeting };
}

export function ClockWeatherBar({ weatherState }: { weatherState: WeatherState }) {
  const now = useNow(1000);
  const { isoDate, isoDateTime, timeFull, zhDate, jaDate, jaGreeting } = formatClockParts(now);
  const { info, status, refresh } = weatherState;

  const metaParts: string[] = [];
  if (info?.city) metaParts.push(info.city);
  if (info?.tempMaxC != null && info?.tempMinC != null) {
    metaParts.push(`高 ${Math.round(info.tempMaxC)}° / 低 ${Math.round(info.tempMinC)}°`);
  }
  if (info?.humidity != null) {
    metaParts.push(`湿度 ${Math.round(info.humidity)}%`);
  }

  return (
    <section className="clock-weather-bar" aria-label="当前时间、日期与天气">
      <div className="cw-clock-block">
        <time className="cw-time" dateTime={isoDateTime}>
          {timeFull}
        </time>
        <div className="cw-date-stack">
          <time className="cw-date-zh" dateTime={isoDate}>
            {zhDate}
          </time>
          <span className="cw-date-ja" lang="ja">
            {jaDate} · {jaGreeting}
          </span>
        </div>
      </div>

      <div className="cw-weather-block">
        {info ? (
          <>
            <span className="cw-weather-icon" aria-hidden="true">
              <WeatherIcon kind={info.kind} isDay={info.isDay} size={20} />
            </span>
            <div className="cw-weather-info">
              <div className="cw-weather-main">
                {info.tempC != null ? (
                  <span className="cw-temp">{Math.round(info.tempC)}°C</span>
                ) : null}
                <span className="cw-weather-desc">
                  <span>{WEATHER_LABELS[info.kind]}</span>
                  <span className="cw-weather-ja" lang="ja">
                    {WEATHER_LABELS_JA[info.kind]}
                  </span>
                </span>
              </div>
              {metaParts.length > 0 ? (
                <div className="cw-weather-meta">{metaParts.join(' · ')}</div>
              ) : null}
            </div>
            <button
              type="button"
              className={status === 'loading' ? 'cw-refresh-btn is-spinning' : 'cw-refresh-btn'}
              onClick={refresh}
              aria-label="刷新当前天气"
              title="刷新当前天气"
            >
              <RefreshIcon width={13} height={13} />
            </button>
          </>
        ) : status === 'error' ? (
          <div className="cw-weather-fallback">
            <span>暂无法获取天气</span>
            <button type="button" className="cw-retry-btn" onClick={refresh}>
              重试
            </button>
          </div>
        ) : (
          <span className="cw-weather-loading">天气获取中…</span>
        )}
      </div>
    </section>
  );
}

export function ClockWeatherPill({ weatherState }: { weatherState: WeatherState }) {
  const now = useNow(15_000);
  const { isoDate, isoDateTime, timeShort, shortDate } = formatClockParts(now);
  const { info } = weatherState;

  return (
    <div className="cw-pill" aria-label="当前时间与天气">
      <time className="cw-pill-date" dateTime={isoDate}>
        {shortDate}
      </time>
      <time className="cw-pill-time" dateTime={isoDateTime}>
        {timeShort}
      </time>
      {info ? (
        <>
          <span className="cw-pill-sep" aria-hidden="true" />
          <span className="cw-pill-weather">
            <WeatherIcon kind={info.kind} isDay={info.isDay} size={13} />
            <span>
              {WEATHER_LABELS[info.kind]}
              {info.tempC != null ? ` ${Math.round(info.tempC)}°` : ''}
            </span>
          </span>
        </>
      ) : null}
    </div>
  );
}
