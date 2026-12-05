import type { CSSProperties } from 'react';
import type { WeatherInfo } from '../lib/weather';

interface Props {
  weather: WeatherInfo | null;
  enabled: boolean;
}

type WeatherVariant = WeatherInfo['kind'] | 'clear-night';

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

const RAIN_DROPS: Array<{ x: string; len: number; d: string; del: string; o: number }> = [
  { x: '4%', len: 24, d: '1.35s', del: '0.1s', o: 0.45 },
  { x: '9%', len: 30, d: '1.15s', del: '0.7s', o: 0.55 },
  { x: '14%', len: 22, d: '1.45s', del: '0.3s', o: 0.35 },
  { x: '19%', len: 28, d: '1.25s', del: '0.9s', o: 0.45 },
  { x: '26%', len: 20, d: '1.5s', del: '0.5s', o: 0.25 },
  { x: '38%', len: 18, d: '1.6s', del: '1.1s', o: 0.2 },
  { x: '62%', len: 18, d: '1.55s', del: '0.4s', o: 0.2 },
  { x: '74%', len: 22, d: '1.4s', del: '0.8s', o: 0.28 },
  { x: '81%', len: 26, d: '1.2s', del: '0.2s', o: 0.48 },
  { x: '86%', len: 32, d: '1.1s', del: '0.6s', o: 0.58 },
  { x: '91%', len: 24, d: '1.3s', del: '1.0s', o: 0.46 },
  { x: '95%', len: 28, d: '1.22s', del: '0.35s', o: 0.5 },
  { x: '6%', len: 20, d: '1.42s', del: '1.2s', o: 0.36 },
  { x: '93%', len: 22, d: '1.38s', del: '0.85s', o: 0.4 },
];

const SNOW_FLAKES: Array<{ x: string; r: number; d: string; del: string; sway: string; crystal?: boolean }> = [
  { x: '5%', r: 5, d: '8.5s', del: '0s', sway: '18px' },
  { x: '12%', r: 10, d: '10.2s', del: '1.8s', sway: '-22px', crystal: true },
  { x: '18%', r: 4, d: '7.8s', del: '3.4s', sway: '14px' },
  { x: '25%', r: 6, d: '9.6s', del: '0.9s', sway: '-16px' },
  { x: '34%', r: 4, d: '11.4s', del: '4.1s', sway: '12px' },
  { x: '48%', r: 5, d: '10.8s', del: '2.6s', sway: '-14px' },
  { x: '64%', r: 4, d: '9.9s', del: '5.2s', sway: '15px' },
  { x: '75%', r: 9, d: '11.0s', del: '1.2s', sway: '-20px', crystal: true },
  { x: '82%', r: 5, d: '8.2s', del: '2.9s', sway: '16px' },
  { x: '88%', r: 11, d: '10.5s', del: '0.4s', sway: '-24px', crystal: true },
  { x: '94%', r: 5, d: '7.5s', del: '3.8s', sway: '14px' },
  { x: '8%', r: 8, d: '9.4s', del: '4.6s', sway: '-18px', crystal: true },
  { x: '90%', r: 4, d: '8.9s', del: '5.5s', sway: '12px' },
  { x: '21%', r: 5, d: '9.1s', del: '6.1s', sway: '-15px' },
];

function HangCharm({ variant }: { variant: WeatherVariant }) {
  return (
    <div className="weather-charm">
      <div className="weather-charm-thread" />
      {variant === 'clear' && (
        <svg className="weather-charm-svg" width="52" height="114" viewBox="0 0 52 114" aria-hidden="true">
          <defs>
            <linearGradient id="furin-glass" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="rgba(186, 230, 253, 0.72)" />
              <stop offset="55%" stopColor="rgba(224, 242, 254, 0.42)" />
              <stop offset="100%" stopColor="rgba(147, 197, 253, 0.62)" />
            </linearGradient>
          </defs>
          {/* 红绳结 */}
          <line x1="26" y1="0" x2="26" y2="11" stroke="#d94f36" strokeWidth="1.5" />
          <circle cx="26" cy="11" r="2.2" fill="#d94f36" />
          {/* 玻璃风铃罩 */}
          <path
            d="M11 29 C11 17 41 17 41 29 L43 39 Q38 42 33 39.5 Q26 42 19 39.5 Q14 42 9 39 Z"
            fill="url(#furin-glass)"
            stroke="rgba(56, 130, 188, 0.6)"
            strokeWidth="1.2"
          />
          {/* 铃身水波手绘纹 */}
          <path
            d="M14 29 Q20 25.5 26 29 T38 29"
            fill="none"
            stroke="rgba(217, 79, 54, 0.55)"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
          <path
            d="M17 22 Q20 19 24 20"
            fill="none"
            stroke="rgba(255, 255, 255, 0.85)"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
          {/* 铃舌与细线 */}
          <line x1="26" y1="32" x2="26" y2="49" stroke="#d94f36" strokeWidth="1.1" />
          <circle cx="26" cy="40" r="2.6" fill="#d94f36" />
          {/* 短冊（风铃纸签） */}
          <g className="weather-tanzaku">
            <rect
              x="19"
              y="49"
              width="14"
              height="48"
              rx="1.5"
              fill="#fffaf0"
              stroke="rgba(217, 79, 54, 0.5)"
              strokeWidth="1"
            />
            <line x1="19" y1="53" x2="33" y2="53" stroke="rgba(217, 79, 54, 0.35)" strokeWidth="0.9" />
            <text
              x="26"
              y="74"
              textAnchor="middle"
              fontSize="9.5"
              fontWeight="600"
              fill="#c2412c"
              fontFamily="serif"
            >
              晴
            </text>
            <circle cx="26" cy="86" r="2.2" fill="none" stroke="rgba(217, 79, 54, 0.55)" strokeWidth="0.9" />
          </g>
        </svg>
      )}

      {variant === 'clear-night' && (
        <svg className="weather-charm-svg" width="52" height="98" viewBox="0 0 52 98" aria-hidden="true">
          <line x1="26" y1="0" x2="26" y2="12" stroke="rgba(232, 196, 104, 0.7)" strokeWidth="1.2" />
          <path
            d="M32 14 A15 15 0 1 0 38 40 A11.5 11.5 0 1 1 32 14 Z"
            fill="rgba(246, 211, 101, 0.9)"
            stroke="rgba(217, 165, 58, 0.75)"
            strokeWidth="1"
          />
          <line x1="20" y1="38" x2="20" y2="62" stroke="rgba(232, 196, 104, 0.5)" strokeWidth="0.9" />
          <path d="M20 60 L21.7 64.2 L26 66 L21.7 67.8 L20 72 L18.3 67.8 L14 66 L18.3 64.2 Z" fill="#f6d365" />
          <line x1="33" y1="39" x2="33" y2="52" stroke="rgba(232, 196, 104, 0.45)" strokeWidth="0.9" />
          <path d="M33 51 L34.1 53.8 L37 55 L34.1 56.2 L33 59 L31.9 56.2 L29 55 L31.9 53.8 Z" fill="rgba(246, 211, 101, 0.85)" />
        </svg>
      )}

      {variant === 'partly' && (
        <svg className="weather-charm-svg" width="60" height="76" viewBox="0 0 60 76" aria-hidden="true">
          <line x1="30" y1="0" x2="30" y2="14" stroke="rgba(166, 144, 118, 0.65)" strokeWidth="1.2" />
          <circle cx="37" cy="24" r="10.5" fill="rgba(245, 176, 65, 0.85)" stroke="rgba(217, 130, 43, 0.65)" strokeWidth="1" />
          {/* 瑞云流线 */}
          <path
            d="M15 39 C11 39 9 35 12 31.5 C13 27 19 25.5 23.5 28 C26 24 33 24.5 35.5 29 C40 28.5 44 31.5 43.5 35.5 C43.5 37.8 41.2 39 38.5 39 Z"
            fill="#fffdf8"
            stroke="rgba(125, 138, 154, 0.68)"
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
          <line x1="25" y1="39" x2="25" y2="54" stroke="rgba(217, 130, 43, 0.55)" strokeWidth="1" />
          <circle cx="25" cy="56" r="2.2" fill="rgba(245, 176, 65, 0.9)" />
          <line x1="35" y1="39" x2="35" y2="49" stroke="rgba(125, 138, 154, 0.5)" strokeWidth="1" />
          <circle cx="35" cy="51" r="1.8" fill="rgba(148, 163, 184, 0.85)" />
        </svg>
      )}

      {variant === 'cloudy' && (
        <svg className="weather-charm-svg" width="56" height="72" viewBox="0 0 56 72" aria-hidden="true">
          <line x1="28" y1="0" x2="28" y2="19" stroke="rgba(130, 142, 158, 0.65)" strokeWidth="1.1" />
          {/* 折纸千纸鹤 */}
          <polygon points="28,28 9,15 21,34" fill="rgba(241, 245, 249, 0.92)" stroke="rgba(100, 116, 139, 0.58)" strokeWidth="1.1" strokeLinejoin="round" />
          <polygon points="28,28 47,16 35,34" fill="rgba(226, 232, 240, 0.92)" stroke="rgba(100, 116, 139, 0.58)" strokeWidth="1.1" strokeLinejoin="round" />
          <polygon points="21,34 28,28 35,34 28,43" fill="#fffdf9" stroke="rgba(100, 116, 139, 0.65)" strokeWidth="1.1" strokeLinejoin="round" />
          <polygon points="21,34 11,42 15,36" fill="rgba(241, 245, 249, 0.95)" stroke="rgba(100, 116, 139, 0.6)" strokeWidth="1.1" strokeLinejoin="round" />
          <polygon points="35,34 45,26 42,32" fill="rgba(226, 232, 240, 0.95)" stroke="rgba(100, 116, 139, 0.6)" strokeWidth="1.1" strokeLinejoin="round" />
        </svg>
      )}

      {variant === 'fog' && (
        <svg className="weather-charm-svg" width="46" height="84" viewBox="0 0 46 84" aria-hidden="true">
          <line x1="23" y1="0" x2="23" y2="12" stroke="rgba(130, 145, 160, 0.6)" strokeWidth="1.1" />
          <rect x="11" y="12" width="24" height="54" rx="4" fill="#faf8f3" stroke="rgba(120, 136, 152, 0.55)" strokeWidth="1.2" />
          <circle cx="23" cy="17.5" r="1.7" fill="rgba(120, 136, 152, 0.5)" />
          <path d="M12 48 L19 36 L26 44 L31 38 L34 48 Z" fill="rgba(148, 163, 184, 0.42)" />
          <line x1="14" y1="53" x2="32" y2="53" stroke="rgba(148, 163, 184, 0.55)" strokeWidth="1.3" strokeLinecap="round" />
          <line x1="16" y1="58" x2="30" y2="58" stroke="rgba(148, 163, 184, 0.4)" strokeWidth="1.2" strokeLinecap="round" />
          <line x1="23" y1="66" x2="23" y2="79" stroke="rgba(148, 163, 184, 0.55)" strokeWidth="1.2" />
        </svg>
      )}

      {variant === 'rain' && (
        <svg className="weather-charm-svg" width="54" height="86" viewBox="0 0 54 86" aria-hidden="true">
          <line x1="27" y1="0" x2="27" y2="12" stroke="rgba(110, 132, 162, 0.68)" strokeWidth="1.2" />
          {/* 晴天娃娃（てるてる坊主） */}
          <path
            d="M21 35 L13 60 Q18 65 22.5 61.5 Q27 65.5 31.5 61.5 Q36 65 41 60 L33 35 Z"
            fill="#fffdf8"
            stroke="rgba(100, 116, 139, 0.58)"
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
          <circle cx="27" cy="23.5" r="11.5" fill="#fffdf8" stroke="rgba(100, 116, 139, 0.62)" strokeWidth="1.3" />
          {/* 朱红蝴蝶结领带 */}
          <rect x="20.5" y="33.5" width="13" height="3.2" rx="1.6" fill="#d94f36" />
          <path d="M27 35.5 L22 41.5 M27 35.5 L32 41.5" stroke="#d94f36" strokeWidth="1.6" strokeLinecap="round" />
          {/* 温和笑眼 */}
          <path d="M22.5 23.5 Q23.6 22.2 24.7 23.5" fill="none" stroke="rgba(71, 85, 105, 0.8)" strokeWidth="1.2" strokeLinecap="round" />
          <path d="M29.3 23.5 Q30.4 22.2 31.5 23.5" fill="none" stroke="rgba(71, 85, 105, 0.8)" strokeWidth="1.2" strokeLinecap="round" />
        </svg>
      )}

      {variant === 'snow' && (
        <svg className="weather-charm-svg" width="52" height="76" viewBox="0 0 52 76" aria-hidden="true">
          <line x1="26" y1="0" x2="26" y2="16" stroke="rgba(120, 162, 204, 0.65)" strokeWidth="1.2" />
          <g stroke="rgba(96, 150, 206, 0.78)" strokeWidth="1.5" strokeLinecap="round" fill="none">
            <line x1="26" y1="18" x2="26" y2="54" />
            <line x1="10.4" y1="27" x2="41.6" y2="45" />
            <line x1="41.6" y1="27" x2="10.4" y2="45" />
            <path d="M22 22 L26 26 L30 22" />
            <path d="M22 50 L26 46 L30 50" />
            <path d="M12.5 32.5 L17.5 31 L16 26" />
            <path d="M39.5 39.5 L34.5 41 L36 46" />
            <path d="M36 26 L34.5 31 L39.5 32.5" />
            <path d="M16 46 L17.5 41 L12.5 39.5" />
            <circle cx="26" cy="36" r="4" fill="rgba(224, 242, 254, 0.8)" />
          </g>
        </svg>
      )}

      {variant === 'thunder' && (
        <svg className="weather-charm-svg" width="56" height="90" viewBox="0 0 56 90" aria-hidden="true">
          <line x1="28" y1="0" x2="28" y2="10" stroke="rgba(100, 116, 139, 0.65)" strokeWidth="1.2" />
          {/* 顶部小乌云徽章 */}
          <path
            d="M17 24 C14 24 12.5 21.5 14.5 19 C15.2 15.8 19.5 15 22.5 17 C24.5 14 30 14.2 31.8 17.5 C35 17.2 37.8 19.4 37.5 22 C37.4 23.4 36 24 34 24 Z"
            fill="#5b6b82"
          />
          <path d="M28.5 22 L25 27.5 H28.5 L26.8 32 L31.2 26.2 H28 Z" fill="#f5b041" />
          {/* 小型晴天娃娃祈晴 */}
          <path
            d="M23 48 L16.5 68 Q20.5 72 24.2 69 Q28 72.5 31.8 69 Q35.5 72 39.5 68 L33 48 Z"
            fill="#fffdf8"
            stroke="rgba(100, 116, 139, 0.6)"
            strokeWidth="1.2"
          />
          <circle cx="28" cy="39.5" r="9" fill="#fffdf8" stroke="rgba(100, 116, 139, 0.62)" strokeWidth="1.2" />
          <rect x="22.8" y="47.2" width="10.4" height="2.6" rx="1.3" fill="#d94f36" />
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

  if (variant === 'partly' || variant === 'cloudy') {
    return (
      <div className={`weather-ambient weather-ambient--${variant}`}>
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
  const variant: WeatherVariant =
    weather.kind === 'clear' && !weather.isDay ? 'clear-night' : weather.kind;

  return (
    <div className="weather-decor" data-weather={variant} aria-hidden="true">
      <AmbientLayer variant={variant} />
      <HangCharm variant={variant} />
    </div>
  );
}
