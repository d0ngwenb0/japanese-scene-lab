/**
 * 当日天气装饰：纯前端获取（无后端、无 key）。
 *
 * - 定位：IP 地理（ipwho.is，城市级精度，无需授权、不弹权限框），超时或失败回退东京坐标。
 * - 天气：Open-Meteo 当前天气（免费、无 key、支持 CORS），含 30 分钟会话缓存。
 * - 支持 `?weather=clear|night|partly|partly-night|cloudy|fog|rain|snow|thunder` 预览不同天气挂件效果。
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
  apparentTempC: number | null;
  humidity: number | null;
  tempMaxC: number | null;
  tempMinC: number | null;
  city: string | null;
  isDay: boolean;
  updatedAt: number | null;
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

export const WEATHER_LABELS_JA: Record<WeatherKind, string> = {
  clear: '晴れ',
  partly: '晴れ時々くもり',
  cloudy: 'くもり',
  fog: '霧',
  rain: '雨',
  snow: '雪',
  thunder: '雷雨',
};

const WEATHER_CACHE_KEY = 'scene-lab:weather-cache:v2';
const WEATHER_CACHE_TTL_MS = 30 * 60 * 1000;
const GEO_TIMEOUT_MS = 3_500;
const WEATHER_TIMEOUT_MS = 8_000;

export function clearWeatherCache(): void {
  try {
    sessionStorage.removeItem(WEATHER_CACHE_KEY);
  } catch {
    // sessionStorage 不可写时忽略。
  }
}

interface CachedWeather {
  info: WeatherInfo;
  fetchedAt: number;
}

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

function readWeatherPreviewOverride(): WeatherInfo | null {
  try {
    const hashQuery = window.location.hash.split('?')[1] ?? '';
    const raw =
      new URLSearchParams(window.location.search).get('weather') ??
      new URLSearchParams(hashQuery).get('weather');
    if (!raw) return null;
    const mode = raw.trim().toLowerCase();
    const now = Date.now();
    if (mode === 'night' || mode === 'clear-night') {
      return {
        kind: 'clear',
        isDay: false,
        tempC: 16,
        apparentTempC: 15,
        humidity: 62,
        tempMaxC: 21,
        tempMinC: 12,
        city: 'Tokyo',
        updatedAt: now,
      };
    }
    if (mode === 'partly-night') {
      return {
        kind: 'partly',
        isDay: false,
        tempC: 17,
        apparentTempC: 16,
        humidity: 68,
        tempMaxC: 21,
        tempMinC: 13,
        city: 'Tokyo',
        updatedAt: now,
      };
    }
    if (mode === 'clear' || mode === 'partly' || mode === 'cloudy' || mode === 'fog' || mode === 'rain' || mode === 'snow' || mode === 'thunder') {
      const sampleTemps: Record<WeatherKind, number> = {
        clear: 22,
        partly: 20,
        cloudy: 18,
        fog: 15,
        rain: 16,
        snow: 1,
        thunder: 24,
      };
      const t = sampleTemps[mode];
      return {
        kind: mode,
        isDay: true,
        tempC: t,
        apparentTempC: t - 1,
        humidity: mode === 'rain' || mode === 'fog' || mode === 'thunder' ? 84 : 52,
        tempMaxC: t + 3,
        tempMinC: t - 5,
        city: 'Tokyo',
        updatedAt: now,
      };
    }
  } catch {
    // 忽略 URL 解析异常。
  }
  return null;
}

function isValidWeatherKind(value: unknown): value is WeatherKind {
  return (
    value === 'clear' ||
    value === 'partly' ||
    value === 'cloudy' ||
    value === 'fog' ||
    value === 'rain' ||
    value === 'snow' ||
    value === 'thunder'
  );
}

function readCachedWeather(): WeatherInfo | null {
  try {
    const raw = sessionStorage.getItem(WEATHER_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedWeather>;
    if (
      typeof parsed?.fetchedAt !== 'number' ||
      Date.now() - parsed.fetchedAt > WEATHER_CACHE_TTL_MS ||
      !parsed.info ||
      !isValidWeatherKind(parsed.info.kind)
    ) {
      return null;
    }
    return {
      kind: parsed.info.kind,
      tempC: typeof parsed.info.tempC === 'number' ? parsed.info.tempC : null,
      apparentTempC: typeof parsed.info.apparentTempC === 'number' ? parsed.info.apparentTempC : null,
      humidity: typeof parsed.info.humidity === 'number' ? parsed.info.humidity : null,
      tempMaxC: typeof parsed.info.tempMaxC === 'number' ? parsed.info.tempMaxC : null,
      tempMinC: typeof parsed.info.tempMinC === 'number' ? parsed.info.tempMinC : null,
      city: typeof parsed.info.city === 'string' ? parsed.info.city : null,
      isDay: typeof parsed.info.isDay === 'boolean' ? parsed.info.isDay : true,
      updatedAt: typeof parsed.info.updatedAt === 'number' ? parsed.info.updatedAt : parsed.fetchedAt,
    };
  } catch {
    return null;
  }
}

function writeCachedWeather(info: WeatherInfo): void {
  try {
    const payload: CachedWeather = { info, fetchedAt: Date.now() };
    sessionStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // sessionStorage 不可写时忽略。
  }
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
    apparent_temperature?: number;
    relative_humidity_2m?: number;
    weather_code?: number;
    is_day?: number;
  };
  daily?: {
    temperature_2m_max?: number[];
    temperature_2m_min?: number[];
  };
}

async function fetchJsonWithTimeout<T>(
  url: string,
  timeoutMs: number,
  parentSignal?: AbortSignal,
): Promise<T> {
  if (parentSignal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  const controller = new AbortController();
  const onParentAbort = () => controller.abort();
  parentSignal?.addEventListener('abort', onParentAbort, { once: true });
  const timerId = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return (await res.json()) as T;
  } finally {
    window.clearTimeout(timerId);
    parentSignal?.removeEventListener('abort', onParentAbort);
  }
}

export async function fetchWeather(signal?: AbortSignal): Promise<WeatherInfo> {
  const preview = readWeatherPreviewOverride();
  if (preview) return preview;

  const cached = readCachedWeather();
  if (cached) return cached;

  let latitude = 35.6762;
  let longitude = 139.6503;
  let city: string | null = null;

  try {
    const geo = await fetchJsonWithTimeout<IpWhoisResponse>(
      'https://ipwho.is/',
      GEO_TIMEOUT_MS,
      signal,
    );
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
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    // 定位超时或被拦截：继续用东京坐标，城市留空。
  }

  const query = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    current: 'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,is_day',
    daily: 'temperature_2m_max,temperature_2m_min',
    forecast_days: '1',
    timezone: 'auto',
  });
  const data = await fetchJsonWithTimeout<OpenMeteoResponse>(
    `https://api.open-meteo.com/v1/forecast?${query.toString()}`,
    WEATHER_TIMEOUT_MS,
    signal,
  );

  const code = data?.current?.weather_code;
  if (typeof code !== 'number') {
    throw new Error('Missing weather_code in Open-Meteo response');
  }

  const max0 = data?.daily?.temperature_2m_max?.[0];
  const min0 = data?.daily?.temperature_2m_min?.[0];
  const info: WeatherInfo = {
    kind: wmoToKind(code),
    tempC: typeof data?.current?.temperature_2m === 'number'
      ? data.current.temperature_2m
      : null,
    apparentTempC: typeof data?.current?.apparent_temperature === 'number'
      ? data.current.apparent_temperature
      : null,
    humidity: typeof data?.current?.relative_humidity_2m === 'number'
      ? data.current.relative_humidity_2m
      : null,
    tempMaxC: typeof max0 === 'number' ? max0 : null,
    tempMinC: typeof min0 === 'number' ? min0 : null,
    city,
    isDay: data?.current?.is_day !== 0,
    updatedAt: Date.now(),
  };
  writeCachedWeather(info);
  return info;
}
