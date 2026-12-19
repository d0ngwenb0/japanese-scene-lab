import { useEffect, useRef, useState } from 'react';

interface SiteEntry {
  id: string;
  name: string;
  subtitle?: string;
  url: string;
  seal?: string;
  accent?: string;
}

interface SitesManifest {
  hubUrl: string;
  sites: SiteEntry[];
}

const MANIFEST_URL = 'https://d0ngwenb0.github.io/sites.json';
const FALLBACK_MANIFEST: SitesManifest = {
  hubUrl: 'https://d0ngwenb0.github.io/',
  sites: [
    {
      id: 'japanese-scene',
      name: '场景日语',
      subtitle: '听读与盲听听写',
      url: 'https://d0ngwenb0.github.io/japanese-scene/',
      seal: 'あ',
      accent: '#d94f36',
    },
    {
      id: 'chinese-philosophy',
      name: '道家典籍注疏',
      subtitle: '老庄列淮古籍精读',
      url: 'https://d0ngwenb0.github.io/chinese-philosophy/',
      seal: '道',
      accent: '#2c6e63',
    },
  ],
};

let cachedManifest: SitesManifest | null = null;

export function SiteSwitcher({ currentId }: { currentId: string }) {
  const [open, setOpen] = useState(false);
  const [manifest, setManifest] = useState<SitesManifest>(cachedManifest ?? FALLBACK_MANIFEST);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open || cachedManifest) return;
    let alive = true;
    fetch(MANIFEST_URL, { cache: 'no-cache' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: SitesManifest | null) => {
        if (!alive || !data || !Array.isArray(data.sites) || !data.sites.length) return;
        cachedManifest = data;
        setManifest(data);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="menu-wrap site-switcher" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="icon-btn"
        aria-label="切换站点"
        title="切换站点"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
      >
        <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
          <circle cx="6" cy="6" r="1.7" />
          <circle cx="12" cy="6" r="1.7" />
          <circle cx="18" cy="6" r="1.7" />
          <circle cx="6" cy="12" r="1.7" />
          <circle cx="12" cy="12" r="1.7" />
          <circle cx="18" cy="12" r="1.7" />
          <circle cx="6" cy="18" r="1.7" />
          <circle cx="12" cy="18" r="1.7" />
          <circle cx="18" cy="18" r="1.7" />
        </svg>
      </button>

      {open ? (
        <div className="menu-popover site-switcher-menu" role="menu" aria-label="站点列表">
          <a className="site-switcher-item" role="menuitem" href={manifest.hubUrl}>
            <span className="site-switcher-seal" aria-hidden="true">
              ⌂
            </span>
            <span className="site-switcher-meta">
              <strong>返回主页</strong>
              <small>d0ngwenb0.github.io</small>
            </span>
          </a>
          <div className="site-switcher-sep" role="separator" />
          {manifest.sites.map((site) => {
            const isCurrent = site.id === currentId;
            return (
              <a
                key={site.id}
                className={isCurrent ? 'site-switcher-item is-current' : 'site-switcher-item'}
                role="menuitem"
                aria-current={isCurrent ? 'true' : undefined}
                href={site.url}
              >
                <span
                  className="site-switcher-seal"
                  style={site.accent ? { color: site.accent, borderColor: site.accent } : undefined}
                  aria-hidden="true"
                >
                  {site.seal ?? '·'}
                </span>
                <span className="site-switcher-meta">
                  <strong>{site.name}</strong>
                  {site.subtitle ? <small>{site.subtitle}</small> : null}
                </span>
                {isCurrent ? <span className="site-switcher-mark">当前</span> : null}
              </a>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
