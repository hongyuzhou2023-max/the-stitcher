import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useAppStore } from '../store/appStore'
import { useT } from '../i18n/useT'
import { getPageDisplayName } from '../utils/pageName'
import { computeLayout } from '../core/layouts'
import { renderPreview } from '../core/renderCollage'
import type { Asset, Page } from '../types'

const PageThumb = memo(function PageThumb({ page, assets }: { page: Page; assets: Map<string, Asset> }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const layout = useMemo(() => computeLayout(page.mode, page.backgroundColor), [page.mode, page.backgroundColor])
  const aspect = layout.aspectW / layout.aspectH
  const width = Math.max(1, Math.round(46 * Math.min(1, aspect)))
  const height = Math.max(1, Math.round(46 / Math.max(1, aspect)))
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (ref.current) renderPreview(ref.current, page, layout, assets, width * 2, height * 2)
    }, 80)
    return () => window.clearTimeout(timer)
  }, [assets, page, layout, width, height])
  return <canvas aria-hidden ref={ref} style={{ width, height, background: layout.background }} />
})

export function PageTabs() {
  const pages = useAppStore(s => s.pages)
  const activePageId = useAppStore(s => s.activePageId)
  const assets = useAppStore(s => s.assets)
  const assetMap = useMemo(() => new Map(assets.map(a => [a.id, a])), [assets])
  const locale = useAppStore(s => s.locale)
  const setActivePage = useAppStore(s => s.setActivePage)
  const addPage = useAppStore(s => s.addPage)
  const closePage = useAppStore(s => s.closePage)
  const renamePage = useAppStore(s => s.renamePage)
  const t = useT()
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const strip = useRef<HTMLDivElement>(null)
  const activePage = pages.find(p => p.id === activePageId)!

  useLayoutEffect(() => {
    const rail = strip.current
    const current = rail?.querySelector<HTMLElement>('.active, .page-rename-input')
    if (!rail || !current) return
    const reveal = () => {
      const bounds = rail.getBoundingClientRect()
      const tab = current.getBoundingClientRect()
      // 仅调整缩略图栏，避免竖屏旋转、切语言或改名时带动整个工作区。
      if (tab.left < bounds.left) rail.scrollLeft -= bounds.left - tab.left + 2
      else if (tab.right > bounds.right) rail.scrollLeft += tab.right - bounds.right + 2
    }
    reveal()
    const observer = new ResizeObserver(reveal)
    observer.observe(rail)
    observer.observe(current)
    return () => observer.disconnect()
  }, [activePageId, editingId, pages.length, locale])

  const startRename = (page: Page) => {
    setEditingId(page.id)
    setDraft(page.customName ?? '')
  }

  const commitRename = () => {
    if (editingId && draft.trim() !== (pages.find(p => p.id === editingId)?.customName ?? '')) {
      renamePage(editingId, draft)
    }
    setEditingId(null)
  }

  return (
    <div className="page-tabs">
      <div className="page-strip" ref={strip}>
        {pages.map((page, index) => {
          const label = getPageDisplayName(page, index, locale)
          return editingId === page.id ? (
            <input key={page.id} className="page-rename-input" value={draft}
              autoFocus placeholder={label} aria-label={t('renamePage')}
              onFocus={e => e.target.select()}
              onChange={e => setDraft(e.target.value)}
              onBlur={commitRename}
              onKeyDown={e => {
                if (e.nativeEvent.isComposing) return
                if (e.key === 'Enter') e.currentTarget.blur()
                if (e.key === 'Escape') setEditingId(null)
              }} />
          ) : (
            <button key={page.id} type="button"
              className={'page-tab' + (page.id === activePageId ? ' active' : '')}
              aria-label={label} aria-pressed={page.id === activePageId}
              title={label + ' · ' + t('renamePageHint')}
              onClick={() => { if (page.id !== activePageId) setActivePage(page.id) }}
              onDoubleClick={() => startRename(page)}>
              <PageThumb page={page} assets={assetMap} />
            </button>
          )
        })}
      </div>
      <div className="page-tools">
        <button type="button" onClick={addPage} title={t('newPage')} aria-label={t('newPage')}>
          <svg viewBox="0 0 20 20" aria-hidden><path d="M4 10h12M10 4v12" /></svg>
        </button>
        <button type="button" onClick={() => startRename(activePage)}
          aria-label={t('renamePage')} title={t('renamePage')}>
          <svg viewBox="0 0 20 20" aria-hidden>
            <path d="M13 4l3 3M3 17l1-4L14 3a2 2 0 0 1 3 3L7 16zM11 17h6" />
          </svg>
        </button>
        {pages.length > 1 && (
          <button type="button" className="close" aria-label={t('closePage')}
            title={t('closePage')} onClick={() => closePage(activePageId)}>
            <svg viewBox="0 0 20 20" aria-hidden><path d="M5 5l10 10M5 15 15 5" /></svg>
          </button>
        )}
      </div>
    </div>
  )
}
