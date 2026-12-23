import { isMobileLike } from '../utils/platform'
import type { CanvasLimits } from '../types'

let cached: CanvasLimits | null = null
let probing: Promise<CanvasLimits> | null = null

function canDraw(width: number, height: number) {
  const canvas = document.createElement('canvas')
  try {
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return false
    ctx.fillStyle = '#010101'
    ctx.fillRect(width - 1, height - 1, 1, 1)
    return ctx.getImageData(width - 1, height - 1, 1, 1).data[0] === 1
  } catch {
    return false
  } finally {
    canvas.width = canvas.height = 0
  }
}

// 长边用窄条探测，面积另设工作预算，避免启动时申请 16384² 的 RGBA 画布。
function probe(max: number, test: (side: number) => boolean) {
  if (test(max)) return max
  let low = 1
  let high = max
  while (high - low > 1) {
    const mid = Math.floor((low + high) / 2)
    if (test(mid)) low = mid
    else high = mid
  }
  return low
}

export async function probeCanvasLimits(): Promise<CanvasLimits> {
  if (cached) return cached
  if (probing) return probing

  probing = (async () => {
    // Yield so UI can paint first
    await new Promise((r) => setTimeout(r, 0))
    const mobile = isMobileLike()
    const maxSide = probe(mobile ? 8192 : 16384, n => canDraw(n, 1) && canDraw(1, n))
    const maxArea = probe(Math.min(maxSide, mobile ? 4096 : 7168), n => canDraw(n, n)) ** 2
    cached = { maxSide, maxArea }
    probing = null
    return cached
  })()

  return probing
}

export function getCachedCanvasLimits(): CanvasLimits | null {
  return cached
}

export function fitsCanvasLimits(
  width: number,
  height: number,
  limits: CanvasLimits,
): boolean {
  return (
    width <= limits.maxSide &&
    height <= limits.maxSide &&
    width * height <= limits.maxArea
  )
}

export function clampToLimits(
  width: number,
  height: number,
  limits: CanvasLimits,
): { width: number; height: number } {
  const aspect = width / height
  let w = width
  let h = height

  if (w > limits.maxSide) {
    w = limits.maxSide
    h = Math.floor(w / aspect)
  }
  if (h > limits.maxSide) {
    h = limits.maxSide
    w = Math.floor(h * aspect)
  }
  if (w * h > limits.maxArea) {
    const scale = Math.sqrt(limits.maxArea / (w * h))
    w = Math.floor(w * scale)
    h = Math.floor(h * scale)
  }
  return { width: Math.max(1, w), height: Math.max(1, h) }
}
