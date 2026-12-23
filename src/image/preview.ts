import type { Asset, LayoutResult, Page } from '../types'
import { requiredEdge, visibleTasks } from '../core/renderCollage'
import { isMobileLike } from '../utils/platform'
import { decodeFile, fitBitmap } from './decodeFull'
import { closeBitmap, decodeQueue } from './memory'

// 活动画布共享固定像素预算。先显示小图，停止拖动后按图层实际显示面积补足清晰度。
export function planPreviews(
  page: Page, layout: LayoutResult, assets: Map<string, Asset>,
  width: number, height: number, selected: number,
) {
  const mobile = isMobileLike()
  const maxPixels = (mobile ? 6 : 18) * 1024 * 1024
  const edges = new Map<Asset, number>()
  const tasks = visibleTasks(page, layout, assets, width, height)
  for (const task of tasks) {
    const { asset } = task
    const edge = Math.ceil(requiredEdge(task, width, height) * 1.3 / 128) * 128
    edges.set(asset, Math.max(edges.get(asset) ?? 0,
      Math.min(mobile ? 2048 : 2400, edge, Math.max(asset.width, asset.height))))
  }
  const pixels = (asset: Asset, edge: number) => {
    const size = fitBitmap(asset, edge)
    return size.width * size.height
  }
  let total = 0
  for (const [asset, edge] of edges) total += pixels(asset, edge)
  const factor = Math.min(1, Math.sqrt(maxPixels / total))
  const plan = new Map<Asset, number>()
  const activeId = page.slots[selected]?.assetId
  const ordered = [...edges].sort(([a], [b]) => Number(b.id === activeId) - Number(a.id === activeId))
  for (const [asset, target] of ordered) {
    const base = Math.max(asset.thumb.width, asset.thumb.height)
    let edge = Math.floor(target * factor)
    if (factor < 1) {
      // 缩放后短边取整可能使总像素超过限额，按每张图的预算再收紧。
      const budget = Math.floor(maxPixels * pixels(asset, target) / total)
      while (edge > base && pixels(asset, edge) > budget) edge--
    }
    if (edge > base) plan.set(asset, edge)
  }
  return plan
}

export async function refreshPreviews(
  cache: Map<Asset, ImageBitmap>, plan: Map<Asset, number>,
  cancelled: () => boolean, repaint: () => void,
) {
  for (const [asset, bitmap] of cache) {
    const edge = plan.get(asset)
    if (!edge || Math.max(bitmap.width, bitmap.height) > edge) {
      closeBitmap(bitmap)
      cache.delete(asset)
    }
  }
  for (const [asset, edge] of plan) {
    if (cancelled()) return
    const current = cache.get(asset)
    if (current && Math.max(current.width, current.height) >= edge * 0.95) continue
    try {
      await decodeQueue.run(async () => {
        if (cancelled()) return
        const bitmap = await decodeFile(asset.file, asset, edge)
        if (cancelled()) { closeBitmap(bitmap); return }
        closeBitmap(current)
        cache.set(asset, bitmap)
        repaint()
      })
    } catch (error) {
      console.warn('Preview unavailable', error)
    }
  }
}
