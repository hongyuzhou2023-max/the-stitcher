import type { Asset, ModeG, Page, Rect, Slot, Transform } from '../types'
import { DEFAULT_TRANSFORM } from '../types'
import { rotatedAabb } from './coverDraw'

export const MIN_FREE_SCALE = 0.005
export const MAX_FREE_SCALE = 20
export const clampScale = (scale: number) =>
  Math.max(MIN_FREE_SCALE, Math.min(MAX_FREE_SCALE, scale))

export function freeCanvas(aspect: number): ModeG {
  return {
    type: 'G',
    width: Math.max(1, Math.round(4096 * Math.min(1, aspect))),
    height: Math.max(1, Math.round(4096 / Math.max(1, aspect))),
  }
}

// 1× 完整容纳照片。改变画布比例只改变相对尺寸，不拉伸照片。
export function freeRect(mode: ModeG, slot: Slot): Rect {
  const relative = (slot.free?.aspect ?? 1) * mode.height / mode.width
  const { scale, offsetX, offsetY } = slot.transform
  const w = scale * Math.min(1, relative)
  const h = scale / Math.max(1, relative)
  return { x: offsetX - w / 2, y: offsetY - h / 2, w, h }
}

export function detachSlots(page: Page, rects: Rect[], mode: ModeG): Slot[] {
  return page.slots.flatMap((slot, i) => {
    const rect = rects[i]
    if (!slot.assetId || !rect) return []
    return [{
      assetId: slot.assetId,
      shadow: slot.shadow,
      free: { aspect: (rect.w * mode.width) / (rect.h * mode.height), crop: slot.transform },
      transform: {
        scale: Math.max(rect.w, rect.h),
        offsetX: rect.x + rect.w / 2,
        offsetY: rect.y + rect.h / 2,
        rotation: 0,
      },
    }]
  })
}

export type Point = { x: number; y: number }

export function newLayer(asset: Asset): Slot {
  return {
    assetId: asset.id,
    free: { aspect: asset.width / asset.height },
    transform: { ...DEFAULT_TRANSFORM, scale: 0.66 },
  }
}

// 同批照片先各占一格，之后可单独拖出。追加时不改动已有图层。
export function arrangeLayers(mode: ModeG, layers: Slot[], at?: Point): Slot[] {
  const count = layers.length
  if (!count) return []
  const cols = Math.min(count, Math.max(1, Math.round(Math.sqrt(count * mode.width / mode.height))))
  const rows = Math.ceil(count / cols)
  const span = at && count > 1 ? 0.75 : 1
  const cellW = span / cols
  const cellH = span / rows
  return layers.map((layer, i) => {
    const row = Math.floor(i / cols)
    const rowLength = Math.min(cols, count - row * cols)
    const dimensions = freeRect(mode, { ...layer, transform: DEFAULT_TRANSFORM })
    const scale = count === 1 ? 0.66 :
      0.94 * Math.min(cellW / dimensions.w, cellH / dimensions.h)
    return {
      ...layer,
      transform: {
        scale, rotation: 0,
        offsetX: (at?.x ?? 0.5) + (i % cols + 0.5 - rowLength / 2) * cellW,
        offsetY: (at?.y ?? 0.5) + (row + 0.5 - rows / 2) * cellH,
      },
    }
  })
}

export function layerBounds(slot: Slot, rect: Rect, width: number, height: number): Rect {
  const { w, h } = rotatedAabb(rect.w * width, rect.h * height, slot.transform.rotation)
  return {
    x: slot.transform.offsetX - w / width / 2,
    y: slot.transform.offsetY - h / height / 2,
    w: w / width, h: h / height,
  }
}

// 在照片局部坐标下命中测试，透明的包围盒四角可选中下层照片。
export function pickLayer(page: Page, point: Point): number {
  const mode = page.mode
  if (mode.type !== 'G') return -1
  for (let i = page.slots.length - 1; i >= 0; i--) {
    const slot = page.slots[i]
    const { offsetX, offsetY, rotation } = slot.transform
    const dx = (point.x - offsetX) * mode.width
    const dy = (point.y - offsetY) * mode.height
    const r = rotation * Math.PI / 180
    const rect = freeRect(mode, slot)
    if (Math.abs(dx * Math.cos(r) + dy * Math.sin(r)) <= rect.w * mode.width / 2 &&
        Math.abs(dy * Math.cos(r) - dx * Math.sin(r)) <= rect.h * mode.height / 2) {
      return i
    }
  }
  return -1
}

// 保持双指中点（或滚轮指针）下的照片位置，坐标单位为屏幕像素。
export function transformAround(
  start: Transform, from: Point, to: Point, ratio: number, angle: number,
  width: number, height: number,
): Transform {
  const scale = clampScale(start.scale * ratio)
  const factor = scale / start.scale
  const x = start.offsetX * width - from.x
  const y = start.offsetY * height - from.y
  return {
    scale,
    rotation: start.rotation + angle * 180 / Math.PI,
    offsetX: (to.x + (x * Math.cos(angle) - y * Math.sin(angle)) * factor) / width,
    offsetY: (to.y + (y * Math.cos(angle) + x * Math.sin(angle)) * factor) / height,
  }
}
