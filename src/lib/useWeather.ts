import { useCallback, useEffect, useState } from 'react';
import { clearWeatherCache, fetchWeather, type WeatherInfo } from './weather';

export type WeatherStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface WeatherState {
  info: WeatherInfo | null;
  status: WeatherStatus;
  refresh: () => void;
}

const AUTO_REFRESH_MS = 30 * 60 * 1000;

/**
 * 在 App 顶层调用一次：获取当日实时天气与状态，供时间日期天气展示、右上角挂件与边角氛围装饰使用。
 */
export function useWeather(enabled: boolean): WeatherState {
  const [refreshTick, setRefreshTick] = useState(0);
  const [state, setState] = useState<{ info: WeatherInfo | null; status: WeatherStatus }>(() => ({
    info: null,
    status: enabled ? 'loading' : 'idle',
  }));

  const refresh = useCallback(() => {
    clearWeatherCache();
    setRefreshTick((t) => t + 1);
  }, []);

  useEffect(() => {
    if (!enabled) {
      setState({ info: null, status: 'idle' });
      return;
    }

    const controller = new AbortController();
    setState((prev) => ({ info: prev.info, status: 'loading' }));

    fetchWeather(controller.signal)
      .then((info) => {
        if (controller.signal.aborted) return;
        setState({ info, status: 'ready' });
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setState((prev) => ({ info: prev.info, status: 'error' }));
      });

    return () => {
      controller.abort();
    };
  }, [enabled, refreshTick]);

  useEffect(() => {
    if (!enabled) return;
    const timer = window.setInterval(() => {
      clearWeatherCache();
      setRefreshTick((t) => t + 1);
    }, AUTO_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [enabled]);

  return { ...state, refresh };
}
