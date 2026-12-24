import { useLayoutEffect, useRef } from 'react'
import { panelFit } from './panelFit'

// 桌面优先收紧行距，再按可用高度限制按钮留白。手机抽屉始终使用设定值。
export function usePanelSpacing() {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const panel = ref.current
    if (!panel?.closest('.panel-right')) return
    const groups = '.mode-controls, .free-layers'
    let rows: Element[] = []
    const measure = () => {
      if (!panel.clientHeight) return
      const css = getComputedStyle(panel)
      let spare = panel.clientHeight - parseFloat(css.paddingTop) - parseFloat(css.paddingBottom)
      let count = 0
      const buttons = []
      for (const row of rows) {
        const height = row.getBoundingClientRect().height
        if (!height) continue
        spare -= height
        count++
        // 还原按钮不含内边距的自然高度，避免上一次的上限影响下次测量。
        if (row.matches('.action-grid, .mode-switch') && row.firstElementChild) {
          const lines = getComputedStyle(row).gridTemplateRows.split(' ').length
          const pad = parseFloat(getComputedStyle(row.firstElementChild).paddingTop)
          spare += lines * 2 * pad
          const key = row.matches('.action-grid') ? '--action-pad' : '--mode-pad'
          buttons.push({ lines, padding: parseFloat(css.getPropertyValue(key)) || pad })
        }
      }
      const { limit, gap } = panelFit(spare, count - 1, buttons)
      panel.style.setProperty('--fit-pad', limit + 'px')
      panel.style.setProperty('--fit-gap', gap + 'px')
    }

    // 桌面端组容器使用 display:contents，实际排列的是组内每一行。
    let scheduled = 0
    const sizes = new ResizeObserver(() => {
      if (!scheduled) scheduled = requestAnimationFrame(() => {
        scheduled = 0
        measure()
      })
    })
    const observeRows = () => {
      rows = Array.from(panel.children).flatMap(child =>
        child.matches(groups) ? Array.from(child.children) : [child])
      sizes.disconnect()
      sizes.observe(panel)
      rows.forEach(row => sizes.observe(row))
      measure()
    }
    const changes = new MutationObserver(records => {
      if (records.some(({ target }) => target === panel ||
        (target instanceof Element && target.matches(groups)))) observeRows()
    })
    changes.observe(panel, { childList: true, subtree: true })
    observeRows()
    return () => {
      sizes.disconnect()
      changes.disconnect()
      cancelAnimationFrame(scheduled)
    }
  }, [])
  return ref
}
