import { useLayoutEffect, useRef } from 'react'

// 保留每项的自然高度。桌面可用高度不足时，只收紧行间空白，手机抽屉使用设定值。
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
      for (const row of rows) {
        const height = row.getBoundingClientRect().height
        if (!height) continue
        spare -= height
        count++
      }
      const gap = Math.max(0, Math.floor(spare / Math.max(1, count - 1)))
      panel.style.setProperty('--fit-gap', gap + 'px')
    }

    // 桌面端组容器使用 display:contents，实际排列的是组内每一行。
    const sizes = new ResizeObserver(measure)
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
    }
  }, [])
  return ref
}
