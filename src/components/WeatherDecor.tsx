import type { CSSProperties } from 'react';
import type { WeatherInfo } from '../lib/weather';

interface Props {
  weather: WeatherInfo | null;
  enabled: boolean;
}

type WeatherVariant = WeatherInfo['kind'] | 'clear-night' | 'partly-night';

const NIGHT_STARS: Array<{ x: string; y: string; s: number; d: string; del: string }> = [
  { x: '7%', y: '10%', s: 7, d: '4.4s', del: '0s' },
  { x: '15%', y: '15%', s: 5, d: '5.2s', del: '1.1s' },
  { x: '24%', y: '9%', s: 6, d: '3.9s', del: '0.6s' },
  { x: '34%', y: '14%', s: 4, d: '5.8s', del: '2.2s' },
  { x: '46%', y: '8%', s: 6, d: '4.8s', del: '0.4s' },
  { x: '58%', y: '13%', s: 5, d: '4.1s', del: '1.8s' },
  { x: '68%', y: '9%', s: 7, d: '5.5s', del: '0.9s' },
  { x: '77%', y: '16%', s: 4, d: '4.6s', del: '2.5s' },
  { x: '84%', y: '11%', s: 6, d: '3.7s', del: '1.4s' },
  { x: '93%', y: '15%', s: 5, d: '5.1s', del: '0.3s' },
  { x: '11%', y: '24%', s: 4, d: '6.0s', del: '1.9s' },
  { x: '89%', y: '25%', s: 4, d: '5.4s', del: '2.8s' },
];

const PARTLY_NIGHT_STARS = [
  NIGHT_STARS[0],
  NIGHT_STARS[2],
  NIGHT_STARS[5],
  NIGHT_STARS[7],
  NIGHT_STARS[9],
  NIGHT_STARS[10],
];

const RAIN_DROPS: Array<{ x: string; len: number; d: string; del: string; o: number }> = [
  { x: '3%', len: 24, d: '1.35s', del: '0.1s', o: 0.44 },
  { x: '7%', len: 30, d: '1.18s', del: '0.7s', o: 0.54 },
  { x: '11%', len: 22, d: '1.45s', del: '0.3s', o: 0.36 },
  { x: '15%', len: 28, d: '1.25s', del: '0.9s', o: 0.42 },
  { x: '19%', len: 20, d: '1.5s', del: '0.5s', o: 0.28 },
  { x: '29%', len: 18, d: '1.62s', del: '1.15s', o: 0.14 },
  { x: '71%', len: 18, d: '1.56s', del: '0.45s', o: 0.14 },
  { x: '81%', len: 22, d: '1.4s', del: '0.8s', o: 0.3 },
  { x: '85%', len: 26, d: '1.22s', del: '0.2s', o: 0.48 },
  { x: '89%', len: 32, d: '1.12s', del: '0.6s', o: 0.56 },
  { x: '93%', len: 24, d: '1.32s', del: '1.0s', o: 0.45 },
  { x: '96%', len: 28, d: '1.24s', del: '0.35s', o: 0.5 },
  { x: '5%', len: 20, d: '1.42s', del: '1.25s', o: 0.35 },
  { x: '91%', len: 21, d: '1.38s', del: '0.88s', o: 0.38 },
];

const SNOW_FLAKES: Array<{ x: string; r: number; d: string; del: string; sway: string; crystal?: boolean }> = [
  { x: '4%', r: 5, d: '8.5s', del: '0s', sway: '18px' },
  { x: '10%', r: 10, d: '10.2s', del: '1.8s', sway: '-20px', crystal: true },
  { x: '14%', r: 4, d: '7.8s', del: '3.4s', sway: '14px' },
  { x: '18%', r: 6, d: '9.6s', del: '0.9s', sway: '-16px' },
  { x: '22%', r: 5, d: '11.2s', del: '4.1s', sway: '12px' },
  { x: '33%', r: 4, d: '11.6s', del: '2.6s', sway: '-12px' },
  { x: '67%', r: 4, d: '10.4s', del: '5.2s', sway: '13px' },
  { x: '78%', r: 9, d: '11.0s', del: '1.2s', sway: '-18px', crystal: true },
  { x: '83%', r: 5, d: '8.2s', del: '2.9s', sway: '16px' },
  { x: '87%', r: 11, d: '10.5s', del: '0.4s', sway: '-22px', crystal: true },
  { x: '92%', r: 5, d: '7.6s', del: '3.8s', sway: '14px' },
  { x: '95%', r: 8, d: '9.4s', del: '4.6s', sway: '-16px', crystal: true },
  { x: '8%', r: 4, d: '8.9s', del: '5.5s', sway: '12px' },
  { x: '89%', r: 5, d: '9.1s', del: '6.1s', sway: '-14px' },
];

function HangCharm({ variant }: { variant: WeatherVariant }) {
  return (
    <div className="weather-charm">
      <div className="weather-charm-thread" />

      {variant === 'clear' && (
        <svg className="weather-charm-svg" width="56" height="118" viewBox="0 0 56 118" aria-hidden="true">
          <defs>
            <linearGradient id="furin-glass" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="rgba(186, 230, 253, 0.78)" />
              <stop offset="55%" stopColor="rgba(224, 242, 254, 0.45)" />
              <stop offset="100%" stopColor="rgba(147, 197, 253, 0.65)" />
            </linearGradient>
          </defs>
          {/* 水引红绳结 */}
          <line x1="28" y1="0" x2="28" y2="11" stroke="var(--wd-accent)" strokeWidth="1.5" />
          <circle cx="28" cy="11" r="2.3" fill="var(--wd-accent)" />
          {/* 江戸玻璃风铃罩 */}
          <path
            d="M12 29 C12 16 44 16 44 29 L46 40 Q40 43 35 40.5 Q28 43 21 40.5 Q16 43 10 40 Z"
            fill="url(#furin-glass)"
            stroke="rgba(56, 130, 188, 0.65)"
            strokeWidth="1.2"
          />
          {/* 铃身水波纹与高光 */}
          <path
            d="M15 29.5 Q21.5 25.5 28 29.5 T41 29.5"
            fill="none"
            stroke="var(--wd-accent)"
            strokeOpacity="0.65"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
          <path
            d="M18 22 Q22 18.8 26 19.8"
            fill="none"
            stroke="rgba(255, 255, 255, 0.88)"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
          {/* 铃舌与细线 */}
          <line x1="28" y1="32" x2="28" y2="50" stroke="var(--wd-accent)" strokeWidth="1.1" />
          <circle cx="28" cy="40.5" r="2.6" fill="var(--wd-accent)" />
          {/* 摇曳和纸短冊 */}
          <g className="weather-tanzaku">
            <rect
              x="20.5"
              y="50"
              width="15"
              height="52"
              rx="1.6"
              fill="var(--wd-paper)"
              stroke="var(--wd-accent)"
              strokeOpacity="0.52"
              strokeWidth="1"
            />
            <line x1="20.5" y1="54.5" x2="35.5" y2="54.5" stroke="var(--wd-accent)" strokeOpacity="0.35" strokeWidth="0.9" />
            <text
              x="28"
              y="76"
              textAnchor="middle"
              fontSize="10"
              fontWeight="600"
              fill="var(--wd-accent)"
              fontFamily="serif"
            >
              晴
            </text>
            <rect
              x="25.5"
              y="84"
              width="5"
              height="5"
              rx="0.8"
              fill="none"
              stroke="var(--wd-accent)"
              strokeOpacity="0.6"
              strokeWidth="0.9"
            />
          </g>
        </svg>
      )}

      {variant === 'clear-night' && (
        <svg className="weather-charm-svg" width="56" height="102" viewBox="0 0 56 102" aria-hidden="true">
          <defs>
            <linearGradient id="moon-gold" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#fde68a" />
              <stop offset="100%" stopColor="#eab308" />
            </linearGradient>
          </defs>
          <line x1="28" y1="0" x2="28" y2="12" stroke="rgba(232, 196, 104, 0.72)" strokeWidth="1.2" />
          <circle cx="28" cy="12.5" r="2" fill="var(--wd-accent)" />
          {/* 鎏金弦月 */}
          <path
            d="M34 15 A15 15 0 1 0 40 41 A11.4 11.4 0 1 1 34 15 Z"
            fill="url(#moon-gold)"
            stroke="rgba(217, 165, 58, 0.8)"
            strokeWidth="1"
          />
          {/* 轻烟夜云剪影 */}
          <path
            d="M13 38 Q22 33 32 37 T47 36"
            fill="none"
            stroke="rgba(203, 213, 225, 0.48)"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          {/* 错落星坠 */}
          <line x1="21" y1="39" x2="21" y2="63" stroke="rgba(232, 196, 104, 0.55)" strokeWidth="0.9" />
          <path d="M21 61 L22.8 65.5 L27.3 67.3 L22.8 69.1 L21 73.6 L19.2 69.1 L14.7 67.3 L19.2 65.5 Z" fill="#f6d365" />
          <circle cx="21" cy="79" r="1.4" fill="rgba(253, 230, 138, 0.8)" />
          <line x1="35" y1="40" x2="35" y2="54" stroke="rgba(232, 196, 104, 0.45)" strokeWidth="0.9" />
          <path d="M35 53 L36.2 55.9 L39.1 57.1 L36.2 58.3 L35 61.2 L33.8 58.3 L30.9 57.1 L33.8 55.9 Z" fill="rgba(246, 211, 101, 0.88)" />
        </svg>
      )}

      {variant === 'partly' && (
        <svg className="weather-charm-svg" width="64" height="82" viewBox="0 0 64 82" aria-hidden="true">
          <defs>
            <linearGradient id="sun-warm" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#fcd34d" />
              <stop offset="100%" stopColor="#f59e0b" />
            </linearGradient>
          </defs>
          <line x1="32" y1="0" x2="32" y2="14" stroke="var(--wd-thread)" strokeWidth="1.2" />
          {/* 暖阳微芒 */}
          <g stroke="rgba(245, 158, 11, 0.72)" strokeWidth="1.3" strokeLinecap="round">
            <line x1="40" y1="10" x2="40" y2="7" />
            <line x1="49.5" y1="14" x2="52" y2="11.5" />
            <line x1="53.5" y1="23.5" x2="56.5" y2="23.5" />
          </g>
          <circle cx="40" cy="24" r="10.5" fill="url(#sun-warm)" stroke="rgba(217, 130, 43, 0.7)" strokeWidth="1" />
          {/* 后层浅云 */}
          <path
            d="M23 36 C20 36 18 33.5 19.5 31 C20.5 27.5 25 26 28.5 28 C31 24.5 37 24.5 39.5 28.5 C43.5 28 46.5 30.5 46.5 33.5 C46.5 35.2 44.8 36 42.5 36 Z"
            fill="rgba(203, 213, 225, 0.45)"
          />
          {/* 前层和纸瑞云 */}
          <path
            d="M15 41 C11 41 9 37 12 33.5 C13 29 19 27.5 23.5 30 C26 26 33 26.5 35.5 31 C40 30.5 44 33.5 43.5 37.5 C43.5 39.8 41.2 41 38.5 41 Z"
            fill="var(--wd-paper)"
            stroke="var(--wd-ink)"
            strokeOpacity="0.45"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <line x1="25" y1="41" x2="25" y2="57" stroke="rgba(217, 130, 43, 0.6)" strokeWidth="1" />
          <circle cx="25" cy="59.5" r="2.4" fill="#f5b041" />
          <line x1="36" y1="41" x2="36" y2="51" stroke="var(--wd-thread)" strokeWidth="1" />
          <circle cx="36" cy="53.2" r="2" fill="rgba(148, 163, 184, 0.88)" />
        </svg>
      )}

      {variant === 'partly-night' && (
        <svg className="weather-charm-svg" width="64" height="82" viewBox="0 0 64 82" aria-hidden="true">
          <defs>
            <linearGradient id="moon-soft" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#fef08a" />
              <stop offset="100%" stopColor="#eab308" />
            </linearGradient>
          </defs>
          <line x1="32" y1="0" x2="32" y2="14" stroke="rgba(180, 192, 210, 0.6)" strokeWidth="1.2" />
          {/* 云后微月 */}
          <path
            d="M42 13 A11 11 0 1 0 47 32 A8.5 8.5 0 1 1 42 13 Z"
            fill="url(#moon-soft)"
            stroke="rgba(217, 165, 58, 0.72)"
            strokeWidth="0.9"
          />
          {/* 墨蓝层云 */}
          <path
            d="M15 41 C11 41 9 37 12 33.5 C13 29 19 27.5 23.5 30 C26 26 33 26.5 35.5 31 C40 30.5 44 33.5 43.5 37.5 C43.5 39.8 41.2 41 38.5 41 Z"
            fill="rgba(71, 85, 105, 0.84)"
            stroke="rgba(148, 163, 184, 0.58)"
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
          <line x1="25" y1="41" x2="25" y2="57" stroke="rgba(232, 196, 104, 0.55)" strokeWidth="0.95" />
          <path d="M25 56.5 L26.3 59.5 L29.3 60.8 L26.3 62.1 L25 65.1 L23.7 62.1 L20.7 60.8 L23.7 59.5 Z" fill="#f6d365" />
          <line x1="36" y1="41" x2="36" y2="51" stroke="rgba(148, 163, 184, 0.55)" strokeWidth="0.95" />
          <circle cx="36" cy="53" r="1.9" fill="rgba(226, 232, 240, 0.85)" />
        </svg>
      )}

      {variant === 'cloudy' && (
        <svg className="weather-charm-svg" width="60" height="76" viewBox="0 0 60 76" aria-hidden="true">
          <line x1="30" y1="0" x2="30" y2="21" stroke="var(--wd-thread)" strokeWidth="1.15" />
          <circle cx="30" cy="12" r="1.9" fill="var(--wd-accent)" />
          {/* 双色折纸千羽鹤 */}
          {/* 后翼：青灰和纸 */}
          <polygon
            points="30,30 50,17 37,36"
            fill="rgba(186, 200, 216, 0.9)"
            stroke="var(--wd-ink)"
            strokeOpacity="0.52"
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
          {/* 前翼：温润米白和纸 */}
          <polygon
            points="30,30 10,16 23,36"
            fill="var(--wd-paper)"
            stroke="var(--wd-ink)"
            strokeOpacity="0.58"
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
          {/* 鹤身菱形折面 */}
          <polygon
            points="23,36 30,29 37,36 30,45"
            fill="var(--wd-paper)"
            stroke="var(--wd-ink)"
            strokeOpacity="0.65"
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
          {/* 尾羽与颈喙 */}
          <polygon
            points="23,36 12,45 17,38"
            fill="rgba(226, 232, 240, 0.94)"
            stroke="var(--wd-ink)"
            strokeOpacity="0.58"
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
          <polygon
            points="37,36 47,26 44,33"
            fill="var(--wd-paper)"
            stroke="var(--wd-ink)"
            strokeOpacity="0.58"
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
          <polygon points="47,26 51.5,27.5 45.5,29" fill="var(--wd-accent)" opacity="0.88" />
          <line x1="30" y1="29" x2="30" y2="45" stroke="var(--wd-ink)" strokeOpacity="0.28" strokeWidth="0.9" />
        </svg>
      )}

      {variant === 'fog' && (
        <svg className="weather-charm-svg" width="50" height="96" viewBox="0 0 50 96" aria-hidden="true">
          <line x1="25" y1="0" x2="25" y2="11" stroke="var(--wd-thread)" strokeWidth="1.1" />
          <circle cx="25" cy="11.5" r="1.9" fill="var(--wd-accent)" />
          {/* 桧木横梁 */}
          <rect x="11" y="13" width="28" height="3.2" rx="1.4" fill="#9c7a5b" />
          {/* 朝雾水墨书签主体 */}
          <rect
            x="13"
            y="16"
            width="24"
            height="54"
            rx="2.5"
            fill="var(--wd-paper)"
            stroke="var(--wd-ink)"
            strokeOpacity="0.48"
            strokeWidth="1.1"
          />
          {/* 水墨远山与三道流岚 */}
          <path d="M14 48 L21 37 L27.5 44 L32 39 L36 48 Z" fill="rgba(120, 136, 152, 0.34)" />
          <line x1="16" y1="51.5" x2="34" y2="51.5" stroke="rgba(120, 136, 152, 0.52)" strokeWidth="1.3" strokeLinecap="round" />
          <line x1="18" y1="56.5" x2="32" y2="56.5" stroke="rgba(120, 136, 152, 0.38)" strokeWidth="1.2" strokeLinecap="round" />
          <line x1="16" y1="61.5" x2="28" y2="61.5" stroke="rgba(120, 136, 152, 0.28)" strokeWidth="1.1" strokeLinecap="round" />
          {/* 小印「霧」 */}
          <text
            x="29.5"
            y="29"
            textAnchor="middle"
            fontSize="8.5"
            fontWeight="600"
            fill="var(--wd-accent)"
            opacity="0.82"
            fontFamily="serif"
          >
            霧
          </text>
          {/* 下木杆与轻晃流苏 */}
          <rect x="12" y="69" width="26" height="2.8" rx="1.3" fill="#9c7a5b" />
          <g className="weather-tassel">
            <circle cx="25" cy="74" r="1.8" fill="var(--wd-accent)" />
            <line x1="25" y1="75" x2="25" y2="90" stroke="var(--wd-ink)" strokeOpacity="0.45" strokeWidth="1.4" strokeLinecap="round" />
            <line x1="23" y1="75.5" x2="22" y2="88.5" stroke="var(--wd-ink)" strokeOpacity="0.32" strokeWidth="1" strokeLinecap="round" />
            <line x1="27" y1="75.5" x2="28" y2="88.5" stroke="var(--wd-ink)" strokeOpacity="0.32" strokeWidth="1" strokeLinecap="round" />
          </g>
        </svg>
      )}

      {variant === 'rain' && (
        <svg className="weather-charm-svg" width="62" height="80" viewBox="0 0 62 80" aria-hidden="true">
          <defs>
            <linearGradient id="wagasa-canopy" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#6d94be" />
              <stop offset="100%" stopColor="#466b94" />
            </linearGradient>
          </defs>
          <line x1="31" y1="0" x2="31" y2="11" stroke="var(--wd-thread)" strokeWidth="1.2" />
          <circle cx="31" cy="12.5" r="2" fill="#8b6246" />
          {/* 蛇目和伞伞面 */}
          <path
            d="M8 40 C11 22 21 14 31 14 C41 14 51 22 54 40 Q48 36.5 42.5 39.5 Q36.8 36.5 31 39.5 Q25.2 36.5 19.5 39.5 Q14 36.5 8 40 Z"
            fill="url(#wagasa-canopy)"
            stroke="rgba(56, 84, 118, 0.72)"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          {/* 蛇目米白环纹 */}
          <path
            d="M14 31 C21 26 41 26 48 31 L50.5 35.5 C41 31.2 21 31.2 11.5 35.5 Z"
            fill="rgba(255, 252, 245, 0.9)"
          />
          {/* 细竹伞骨 */}
          <g stroke="rgba(56, 84, 118, 0.36)" strokeWidth="0.9">
            <line x1="31" y1="14" x2="13.5" y2="37.8" />
            <line x1="31" y1="14" x2="19.5" y2="39.5" />
            <line x1="31" y1="14" x2="31" y2="39.5" />
            <line x1="31" y1="14" x2="42.5" y2="39.5" />
            <line x1="31" y1="14" x2="48.5" y2="37.8" />
          </g>
          {/* 朱红伞顶帽 */}
          <path d="M27 16.5 Q31 13.5 35 16.5" fill="none" stroke="var(--wd-accent)" strokeWidth="1.8" strokeLinecap="round" />
          {/* 竹木伞柄与勾手 */}
          <path
            d="M31 39.5 L31 63 C31 67.5 26.5 68 25.5 64.5"
            fill="none"
            stroke="#8b6246"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          {/* 伞檐垂落雨滴玻璃珠 */}
          <line x1="14.5" y1="39" x2="14.5" y2="52" stroke="rgba(110, 148, 192, 0.54)" strokeWidth="0.9" />
          <path
            d="M14.5 51 C14.5 51 11.5 55.4 11.5 57.6 A3 3 0 0 0 17.5 57.6 C17.5 55.4 14.5 51 14.5 51 Z"
            fill="rgba(147, 197, 253, 0.8)"
            stroke="rgba(74, 118, 168, 0.65)"
            strokeWidth="0.9"
          />
          <line x1="47.5" y1="39" x2="47.5" y2="61" stroke="rgba(110, 148, 192, 0.54)" strokeWidth="0.9" />
          <path
            d="M47.5 60 C47.5 60 44.7 64.2 44.7 66.4 A2.8 2.8 0 0 0 50.3 66.4 C50.3 64.2 47.5 60 47.5 60 Z"
            fill="rgba(186, 230, 253, 0.88)"
            stroke="rgba(74, 118, 168, 0.62)"
            strokeWidth="0.9"
          />
        </svg>
      )}

      {variant === 'thunder' && (
        <svg className="weather-charm-svg" width="62" height="78" viewBox="0 0 62 78" aria-hidden="true">
          <line x1="31" y1="0" x2="31" y2="12" stroke="var(--wd-thread)" strokeWidth="1.2" />
          {/* 后层浅雷云 */}
          <path
            d="M22 29 C18.5 29 16 26.5 17.5 23.5 C18.5 19.5 23.5 18 27.5 20 C30.5 15.5 37.5 15.5 40.5 20 C44.5 19.5 48 22 48 25.5 C48 27.8 46 29 43.5 29 Z"
            fill="rgba(100, 116, 139, 0.65)"
          />
          {/* 前层深靛雷云 */}
          <path
            d="M14 36 C10 36 8 32.8 10.5 29.5 C11.5 25 17.5 23.5 21.8 26 C25 21.5 33 21.8 36 26.2 C40.5 25.5 44.5 28.5 44.2 32.5 C44 34.8 42 36 39.2 36 Z"
            fill="#52627a"
            stroke="rgba(71, 85, 105, 0.8)"
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
          {/* 暖金电光 */}
          <path
            d="M32 35 L25 48.5 H31 L27.6 61.5 L38.5 46 H31.8 Z"
            fill="#f5b041"
            stroke="#c88218"
            strokeWidth="0.9"
            strokeLinejoin="round"
          />
          {/* 错落雨滴玻璃珠 */}
          <line x1="17" y1="36" x2="17" y2="51" stroke="rgba(110, 148, 192, 0.56)" strokeWidth="0.9" />
          <path
            d="M17 50 C17 50 14.5 53.8 14.5 55.8 A2.5 2.5 0 0 0 19.5 55.8 C19.5 53.8 17 50 17 50 Z"
            fill="rgba(147, 197, 253, 0.82)"
            stroke="rgba(74, 118, 168, 0.65)"
            strokeWidth="0.85"
          />
          <line x1="42" y1="36" x2="42" y2="57" stroke="rgba(110, 148, 192, 0.52)" strokeWidth="0.9" />
          <path
            d="M42 56 C42 56 39.7 59.5 39.7 61.3 A2.3 2.3 0 0 0 44.3 61.3 C44.3 59.5 42 56 42 56 Z"
            fill="rgba(186, 230, 253, 0.86)"
            stroke="rgba(74, 118, 168, 0.62)"
            strokeWidth="0.85"
          />
        </svg>
      )}

      {variant === 'snow' && (
        <svg className="weather-charm-svg" width="58" height="86" viewBox="0 0 58 86" aria-hidden="true">
          <defs>
            <linearGradient id="yukiwa-ice" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="rgba(224, 242, 254, 0.88)" />
              <stop offset="100%" stopColor="rgba(186, 230, 253, 0.52)" />
            </linearGradient>
          </defs>
          <line x1="29" y1="0" x2="29" y2="13" stroke="rgba(120, 162, 204, 0.7)" strokeWidth="1.2" />
          {/* 朱红丝结对比寒雪 */}
          <circle cx="29" cy="14" r="2.2" fill="var(--wd-accent)" />
          {/* 和风雪轮外框（雪輪文様） */}
          <circle
            cx="29"
            cy="38"
            r="20"
            fill="url(#yukiwa-ice)"
            stroke="rgba(96, 150, 206, 0.68)"
            strokeWidth="1.2"
          />
          {/* 六角冰晶核心 */}
          <g stroke="rgba(72, 128, 188, 0.82)" strokeWidth="1.4" strokeLinecap="round" fill="none">
            <line x1="29" y1="22" x2="29" y2="54" />
            <line x1="15.1" y1="30" x2="42.9" y2="46" />
            <line x1="42.9" y1="30" x2="15.1" y2="46" />
            <path d="M25.5 25.5 L29 29 L32.5 25.5" />
            <path d="M25.5 50.5 L29 47 L32.5 50.5" />
            <path d="M17.5 34.5 L21.8 33.4 L20.7 29.1" />
            <path d="M40.5 41.5 L36.2 42.6 L37.3 46.9" />
            <path d="M37.3 29.1 L36.2 33.4 L40.5 34.5" />
            <path d="M20.7 46.9 L21.8 42.6 L17.5 41.5" />
            <circle cx="29" cy="38" r="3.4" fill="rgba(255, 255, 255, 0.9)" />
          </g>
          {/* 底部悬坠小冰晶 */}
          <line x1="29" y1="58" x2="29" y2="69" stroke="rgba(120, 162, 204, 0.6)" strokeWidth="1" />
          <polygon
            points="29,68 32.5,73 29,78 25.5,73"
            fill="rgba(224, 242, 254, 0.9)"
            stroke="rgba(96, 150, 206, 0.72)"
            strokeWidth="0.9"
          />
        </svg>
      )}
    </div>
  );
}

function AmbientLayer({ variant }: { variant: WeatherVariant }) {
  if (variant === 'clear') {
    return (
      <div className="weather-ambient weather-ambient--clear">
        {/* 左上/右上木漏れ日枝叶剪影与斑驳光斑 */}
        <svg className="komorebi-branch komorebi-branch--left" width="180" height="120" viewBox="0 0 180 120" aria-hidden="true">
          <path d="M-8 14 Q45 28 112 22" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <path d="M18 19 C28 6 44 10 40 24 C32 25 22 23 18 19 Z" fill="currentColor" />
          <path d="M48 22 C60 8 78 14 71 27 C62 28 53 26 48 22 Z" fill="currentColor" />
          <path d="M79 23 C94 12 108 19 101 30 C92 31 84 28 79 23 Z" fill="currentColor" />
          <path d="M35 24 C30 38 45 48 53 34 C48 28 41 25 35 24 Z" fill="currentColor" />
          <circle cx="48" cy="56" r="24" className="komorebi-spot" />
          <circle cx="104" cy="42" r="16" className="komorebi-spot komorebi-spot--delay" />
        </svg>
        <svg className="komorebi-branch komorebi-branch--right" width="150" height="110" viewBox="0 0 150 110" aria-hidden="true">
          <circle cx="88" cy="48" r="22" className="komorebi-spot komorebi-spot--delay" />
          <circle cx="46" cy="70" r="14" className="komorebi-spot" />
        </svg>
      </div>
    );
  }

  if (variant === 'clear-night') {
    return (
      <div className="weather-ambient weather-ambient--night">
        {NIGHT_STARS.map((st, idx) => (
          <svg
            key={idx}
            className="weather-star"
            width={st.s * 2}
            height={st.s * 2}
            viewBox="0 0 16 16"
            aria-hidden="true"
            style={
              {
                left: st.x,
                top: st.y,
                '--w-dur': st.d,
                '--w-delay': st.del,
              } as CSSProperties
            }
          >
            <path d="M8 1 L9.6 6.4 L15 8 L9.6 9.6 L8 15 L6.4 9.6 L1 8 L6.4 6.4 Z" fill="currentColor" />
          </svg>
        ))}
      </div>
    );
  }

  if (variant === 'partly' || variant === 'partly-night' || variant === 'cloudy') {
    return (
      <div className={`weather-ambient weather-ambient--${variant}`}>
        {variant === 'partly' && <div className="weather-sunbeam" />}
        {variant === 'partly-night' &&
          PARTLY_NIGHT_STARS.map((st, idx) => (
            <svg
              key={idx}
              className="weather-star"
              width={st.s * 2}
              height={st.s * 2}
              viewBox="0 0 16 16"
              aria-hidden="true"
              style={
                {
                  left: st.x,
                  top: st.y,
                  '--w-dur': st.d,
                  '--w-delay': st.del,
                } as CSSProperties
              }
            >
              <path d="M8 1 L9.6 6.4 L15 8 L9.6 9.6 L8 15 L6.4 9.6 L1 8 L6.4 6.4 Z" fill="currentColor" />
            </svg>
          ))}
        <svg className="weather-cloud weather-cloud--a" width="136" height="44" viewBox="0 0 136 44" aria-hidden="true">
          <path
            d="M22 36 H112 C121 36 126 28 120 22 C117 19 112 18 107 19 C104 10 92 6 82 11 C76 4 62 4 56 12 C48 10 38 14 36 22 C28 21 20 27 22 36 Z"
            fill="currentColor"
          />
        </svg>
        <svg className="weather-cloud weather-cloud--b" width="112" height="38" viewBox="0 0 112 38" aria-hidden="true">
          <path
            d="M16 32 H94 C101 32 104 25 99 20 C96 17 91 17 87 18 C84 10 73 7 65 11 C59 6 47 7 43 14 C36 13 28 17 27 23 C20 23 14 27 16 32 Z"
            fill="currentColor"
          />
        </svg>
      </div>
    );
  }

  if (variant === 'fog') {
    return (
      <div className="weather-ambient weather-ambient--fog">
        <div className="weather-mist weather-mist--left" />
        <div className="weather-mist weather-mist--right" />
        <div className="weather-mist weather-mist--low" />
      </div>
    );
  }

  if (variant === 'rain' || variant === 'thunder') {
    return (
      <div className={`weather-ambient weather-ambient--${variant}`}>
        {RAIN_DROPS.map((drop, idx) => (
          <span
            key={idx}
            className="weather-raindrop"
            style={
              {
                left: drop.x,
                height: `${drop.len}px`,
                '--w-dur': variant === 'thunder' ? `${parseFloat(drop.d) * 0.78}s` : drop.d,
                '--w-delay': drop.del,
                '--w-op': drop.o,
              } as CSSProperties
            }
          />
        ))}
        {/* 左下角绣球花水墨剪影 */}
        {variant === 'rain' && (
          <svg className="weather-hydrangea" width="84" height="68" viewBox="0 0 84 68" aria-hidden="true">
            <g fill="currentColor" opacity="0.85">
              <circle cx="24" cy="36" r="5.2" />
              <circle cx="34" cy="34" r="5.2" />
              <circle cx="29" cy="27" r="5" />
              <circle cx="39" cy="41" r="5" />
              <circle cx="21" cy="44" r="4.8" />
              <circle cx="30" cy="45" r="4.8" />
            </g>
            <path d="M12 60 Q22 50 32 54 Q23 64 12 60 Z" fill="currentColor" opacity="0.55" />
            <path d="M40 58 Q50 47 62 52 Q52 63 40 58 Z" fill="currentColor" opacity="0.48" />
          </svg>
        )}
        {/* 边角水纹 */}
        <span className="weather-ripple weather-ripple--a" />
        <span className="weather-ripple weather-ripple--b" />
        {variant === 'thunder' && (
          <svg className="weather-lightning" width="64" height="90" viewBox="0 0 64 90" aria-hidden="true">
            <path
              d="M42 4 L27 36 H39 L22 72 L31 44 H20 Z"
              fill="currentColor"
            />
          </svg>
        )}
      </div>
    );
  }

  // snow
  return (
    <div className="weather-ambient weather-ambient--snow">
      {/* 左上落雪松枝剪影 */}
      <svg className="weather-pine" width="110" height="64" viewBox="0 0 110 64" aria-hidden="true">
        <path d="M-4 14 Q36 24 78 20" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <g stroke="currentColor" strokeWidth="1.2" strokeLinecap="round">
          <line x1="22" y1="19" x2="16" y2="8" />
          <line x1="25" y1="19" x2="25" y2="7" />
          <line x1="28" y1="20" x2="34" y2="9" />
          <line x1="48" y1="21" x2="43" y2="10" />
          <line x1="51" y1="21" x2="52" y2="9" />
          <line x1="54" y1="21" x2="61" y2="12" />
        </g>
        <path d="M19 16 C28 14 37 16 42 19 C32 20 24 19 19 16 Z" fill="rgba(255, 255, 255, 0.72)" />
      </svg>
      {SNOW_FLAKES.map((fl, idx) =>
        fl.crystal ? (
          <svg
            key={idx}
            className="weather-snowflake weather-snowflake--crystal"
            width={fl.r * 2}
            height={fl.r * 2}
            viewBox="0 0 24 24"
            aria-hidden="true"
            style={
              {
                left: fl.x,
                '--w-dur': fl.d,
                '--w-delay': fl.del,
                '--w-sway': fl.sway,
              } as CSSProperties
            }
          >
            <g stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
              <line x1="12" y1="2" x2="12" y2="22" />
              <line x1="3.3" y1="7" x2="20.7" y2="17" />
              <line x1="20.7" y1="7" x2="3.3" y2="17" />
            </g>
          </svg>
        ) : (
          <span
            key={idx}
            className="weather-snowflake weather-snowflake--dot"
            style={
              {
                left: fl.x,
                width: `${fl.r}px`,
                height: `${fl.r}px`,
                '--w-dur': fl.d,
                '--w-delay': fl.del,
                '--w-sway': fl.sway,
              } as CSSProperties
            }
          />
        ),
      )}
    </div>
  );
}

export function WeatherDecor({ weather, enabled }: Props) {
  if (!enabled || !weather) return null;
  let variant: WeatherVariant = weather.kind;
  if (weather.kind === 'clear' && !weather.isDay) {
    variant = 'clear-night';
  } else if (weather.kind === 'partly' && !weather.isDay) {
    variant = 'partly-night';
  }

  return (
    <div className="weather-decor" data-weather={variant} aria-hidden="true">
      <AmbientLayer variant={variant} />
      <HangCharm variant={variant} />
    </div>
  );
}
