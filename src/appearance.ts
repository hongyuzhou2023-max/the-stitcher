import { studioPreview } from './utils/platform'
import builtIn from '../ui.json'
import { useAppStore } from './store/appStore'

const fonts: Record<string, string> = {
  studio: 'var(--studio-font)',
  system: '',
  sans: 'system-ui, "PingFang SC", "Microsoft YaHei", sans-serif',
  yahei: '"Microsoft YaHei", "PingFang SC", sans-serif',
  song: '"Songti SC", "STSong", SimSun, Georgia, serif',
  kai: '"Kaiti SC", KaiTi, STKaiti, serif',
  round: 'ui-rounded, "Hiragino Maru Gothic ProN", "YouYuan", sans-serif',
  mono: '"SFMono-Regular", Consolas, monospace',
}

const clamp = (v: number, low: number, high: number, fallback: number) =>
  Number.isFinite(v) ? Math.max(low, Math.min(high, v)) : fallback
const style = document.createElement('style')
style.id = 'published-appearance'

function paint(settings: typeof builtIn) {
  const sheets = (['desktop', 'phone'] as const).map(device => {
    const base = builtIn[device]
    const cfg = settings[device] ?? base
    const desktop = device === 'desktop'
    const font = Object.hasOwn(fonts, cfg.font) ? fonts[cfg.font] : ''
    const radius = clamp(cfg.radius, 0, 24, base.radius)
    const size = clamp(cfg.size, desktop ? 12 : 11, desktop ? 18 : 16, desktop ? 15 : 13)
    return `@media (${desktop ? 'min-width:1024px' : 'max-width:1023px'}) {
      :root {
        ${font ? '--font:' + font + ';' : ''}
        --ui-scale:${size / (desktop ? 15 : 13)};
        --tracking:${clamp(cfg.tracking, -0.03, 0.15, base.tracking)}em;
        --ui-weight:${clamp(cfg.weight, 300, 700, base.weight)};
        --ui-leading:${clamp(cfg.lineHeight, 1.2, 2, base.lineHeight)};
        --title-weight:${clamp(cfg.titleWeight, 300, 800, base.titleWeight)};
        --library-gap:${clamp(cfg.libraryGap, 4, 32, base.libraryGap)}px;
        --panel-gap:${clamp(cfg.panelGap, 2, 24, base.panelGap)}px;
        --action-pad:${clamp(cfg.actionPadding, 2, 16, base.actionPadding)}px;
        --mode-pad:${clamp(cfg.modePadding, 2, 16, base.modePadding)}px;
        --radius:${Math.round(radius * .77)}px;
        --radius-md:${radius}px; --radius-lg:${Math.round(radius * 1.7)}px;
      }
      .app-header .brand-block h1 { font-size:${clamp(cfg.title, 14, desktop ? 38 : 24, base.title)}px; }
      .app-header .brand-block :lang(zh) {
        letter-spacing:${clamp(cfg.titleSpacing, 0, .45, base.titleSpacing)}em;
        margin-right:-${clamp(cfg.titleSpacing, 0, .45, base.titleSpacing)}em;
      }
    }`
  })
  for (const theme of ['dark', 'light'] as const) {
    const base = builtIn[theme]
    const cfg = settings[theme] ?? base
    const hex = (key: keyof typeof base) =>
      typeof cfg[key] === 'string' && /^#[0-9a-f]{6}$/i.test(cfg[key]) ? cfg[key] : base[key]
    const panel = hex('panel')
    const accent = hex('accent')
    const dark = theme === 'dark'
    const stage = hex('stage')
    const defaults = stage === (dark ? '#0d1017' : '#e2ecef')
    const baseAccent = accent === (dark ? '#6e9bb0' : '#5b93a8')
    sheets.push(`html[data-theme="${theme}"] {
      --bg-app:${hex('background')}; --text:${hex('text')}; --text-muted:${hex('muted')};
      --stage-bg:${stage}; --accent:${accent}; --accent-soft:${accent}24;
      --accent-soft-strong:${accent}47; --focus-ring:${accent}38;
      ${baseAccent ? '' : '--accent-hover:' + accent + ';'}
      ${defaults ? '' : '--stage-bg0:' + stage + ';--stage-bg1:' + stage + ';'}
      ${dark && panel === '#181c2a' ? '' :
        '--bg-panel:' + panel + (dark ? 'dc' : 'b8') + ';--bg-panel-solid:' + panel + ';--bg-panel-strong:' + panel + 'f5;'}
    }`)
  }
  style.textContent = sheets.join('\n')
}

export function installAppearance() {
  document.head.appendChild(style)
  paint(builtIn)
  if (studioPreview) {
    let scheduled = false
    const report = () => {
      if (scheduled) return
      scheduled = true
      // 等待参数栏根据实际内容高度算完间距，再把预览值反馈给设计室。
      requestAnimationFrame(() => requestAnimationFrame(() => {
        scheduled = false
        const { theme, locale } = useAppStore.getState()
        const panel = document.querySelector('.panel-right')
        const overflow = Boolean(panel?.clientHeight && panel.scrollHeight > panel.clientHeight + 1) ||
          document.documentElement.scrollWidth > innerWidth + 1 ||
          Array.from(document.querySelectorAll('.mode-switch button,.action-grid button,.header-actions button'))
            .some(b => b.clientWidth && b.scrollWidth > b.clientWidth + 2)
        const rows = document.querySelector(innerWidth >= 1024 ? '.panel-right .mode-panel' : '.mobile-sheet .mode-panel')
        const gap = rows?.clientHeight ? parseFloat(getComputedStyle(rows).rowGap) : null
        const height = (selector: string) => rows?.querySelector<HTMLElement>(selector)?.offsetHeight
        window.parent.postMessage({
          type: 'stitcher-layout', locale, theme, overflow, gap,
          actionHeight: height('.btn-action'), modeHeight: height('.mode-switch button'),
        }, '*')
      }))
    }
    useAppStore.subscribe((s, prev) => {
      if (s.theme !== prev.theme || s.locale !== prev.locale || s.mobileSheet !== prev.mobileSheet ||
          s.activePageId !== prev.activePageId || s.pages !== prev.pages) report()
    })
    window.addEventListener('message', e => {
      if (e.source !== window.parent || e.data?.type !== 'stitcher-preview') return
      const { settings, theme, locale, panel } = e.data
      paint(settings)
      const state = useAppStore.getState()
      if (theme === 'dark' || theme === 'light') state.setTheme(theme)
      if (locale === 'zh' || locale === 'en') state.setLocale(locale)
      if (panel === 'params' || panel === 'none' || panel === 'library') state.setMobileSheet(panel)
      report()
    })
    return
  }
  // 单文件离线运行使用打包值。线上仅请求同站的公开样式配置，不发送图片或项目信息。
  if (location.protocol !== 'https:' || location.hostname !== 'hongyuzhou2023-max.github.io') return
  let previous = ''
  const refresh = async () => {
    if (document.hidden) return
    try {
      const res = await fetch('./ui.json?v=' + Math.floor(Date.now() / 30000), { cache: 'no-cache', credentials: 'omit', referrerPolicy: 'no-referrer' })
      if (!res.ok) return
      const json = await res.text()
      if (json !== previous) {
        paint(JSON.parse(json))
        previous = json
      }
    } catch { /* 断网时保留当前界面 */ }
  }
  void refresh()
  document.addEventListener('visibilitychange', refresh)
  window.setInterval(refresh, 60000)
}
