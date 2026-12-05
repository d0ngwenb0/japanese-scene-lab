/**
 * 当日天气装饰：纯前端获取（无后端、无 key）。
 *
 * - 定位：IP 地理（ipwho.is，城市级精度，无需授权、不弹权限框），失败回退东京坐标。
 * - 天气：Open-Meteo 当前天气（免费、无 key、支持 CORS）。
 * - 只读取当前天气码 + 温度，用于决定页面「色温洗」的天气类型；不持久化、不上报。
 */

export type WeatherKind =
  | 'clear'
  | 'partly'
  | 'cloudy'
  | 'fog'
  | 'rain'
  | 'snow'
  | 'thunder';

export interface WeatherInfo {
  kind: WeatherKind;
  tempC: number | null;
  city: string | null;
  isDay: boolean;
}

export const WEATHER_LABELS: Record<WeatherKind, string> = {
  clear: '晴',
  partly: '多云',
  cloudy: '阴',
  fog: '雾',
  rain: '雨',
  snow: '雪',
  thunder: '雷雨',
};

/** WMO Weather interpretation codes（Open-Meteo 使用）→ 简化天气类型。 */
function wmoToKind(code: number): WeatherKind {
  if (code === 0 || code === 1) return 'clear';
  if (code === 2) return 'partly';
  if (code === 3) return 'cloudy';
  if (code === 45 || code === 48) return 'fog';
  if (code >= 51 && code <= 67) return 'rain';
  if (code >= 71 && code <= 77) return 'snow';
  if (code >= 80 && code <= 82) return 'rain';
  if (code === 85 || code === 86) return 'snow';
  if (code >= 95) return 'thunder';
  return 'clear';
}

interface IpWhoisResponse {
  success?: boolean;
  latitude?: number;
  longitude?: number;
  city?: string;
}

interface OpenMeteoResponse {
  current?: {
    temperature_2m?: number;
    weather_code?: number;
    is_day?: number;
  };
}

async function fetchJson<T>(url: string, signal: AbortSignal): Promise<T> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return (await res.json()) as T;
}

export async function fetchWeather(signal: AbortSignal): Promise<WeatherInfo> {
  let latitude = 35.6762;
  let longitude = 139.6503;
  let city: string | null = null;

  try {
    const geo = await fetchJson<IpWhoisResponse>('https://ipwho.is/', signal);
    if (
      geo?.success &&
      typeof geo.latitude === 'number' &&
      typeof geo.longitude === 'number'
    ) {
      latitude = geo.latitude;
      longitude = geo.longitude;
      city = geo.city?.trim() || null;
    }
  } catch {
    // 定位失败：继续用东京坐标，城市留空（不误导用户）。
  }

  const query = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    current: 'temperature_2m,weather_code,is_day',
    timezone: 'auto',
  });
  const data = await fetchJson<OpenMeteoResponse>(
    `https://api.open-meteo.com/v1/forecast?${query.toString()}`,
    signal,
  );

  const code = data?.current?.weather_code;
  if (typeof code !== 'number') {
    throw new Error('Missing weather_code in Open-Meteo response');
  }

  return {
    kind: wmoToKind(code),
    tempC: typeof data?.current?.temperature_2m === 'number'
      ? data.current.temperature_2m
      : null,
    city,
    isDay: data?.current?.is_day !== 0,
  };
}
