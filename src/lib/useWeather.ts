import { useEffect, useState } from 'react';
import { fetchWeather, type WeatherInfo } from './weather';

/**
 * 在 App 顶层调用一次：启用时抓取当日天气并写到 <html data-weather="...">，
 * CSS 依据该属性渲染环境色温洗；关闭时移除属性并清空状态。
 */
export function useWeather(enabled: boolean): WeatherInfo | null {
  const [weather, setWeather] = useState<WeatherInfo | null>(null);

  useEffect(() => {
    if (!enabled) {
      document.documentElement.removeAttribute('data-weather');
      setWeather(null);
      return;
    }

    let cancelled = false;
    fetchWeather(AbortSignal.timeout(12_000))
      .then((info) => {
        if (cancelled) return;
        document.documentElement.dataset.weather = info.kind;
        setWeather(info);
      })
      .catch(() => {
        if (cancelled) return;
        document.documentElement.removeAttribute('data-weather');
        setWeather(null);
      });

    return () => {
      cancelled = true;
    };
  }, [enabled]);

  return weather;
}
