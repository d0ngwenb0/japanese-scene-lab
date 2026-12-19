import { useEffect, useState } from 'react';
import { fetchWeather, type WeatherInfo } from './weather';

export type WeatherStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface WeatherState {
  info: WeatherInfo | null;
  status: WeatherStatus;
}

/**
 * 在 App 顶层调用一次：启用时获取当日天气与状态，供右上角和风屋檐挂件与边角氛围装饰使用；
 * 关闭时取消请求并清空状态。
 */
export function useWeather(enabled: boolean): WeatherState {
  const [state, setState] = useState<WeatherState>(() => ({
    info: null,
    status: enabled ? 'loading' : 'idle',
  }));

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
        setState({ info: null, status: 'error' });
      });

    return () => {
      controller.abort();
    };
  }, [enabled]);

  return state;
}
