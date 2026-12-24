import type { Asset, ModeG, Rect, Slot } from '../types'
import { clampScale, freeRect, layerBounds } from './freeform'
import { rotatedAabb } from './coverDraw'

export const WHOLE: Rect = { x: 0, y: 0, w: 1, h: 1 }

export function initialCrop(slot: Slot, source: Pick<Asset, 'width' | 'height'>): Rect {
  if (slot.free?.sourceRect) return slot.free.sourceRect
  const crop = slot.free?.crop
  if (!crop || !slot.free || crop.rotation % 360) return WHOLE
  // 将模板相框中的取景还原为原片坐标，方便双向微调。
  const aspect = slot.free.aspect * source.height / source.width
  const w = Math.min(aspect, 1) / crop.scale
  const h = Math.min(1 / aspect, 1) / crop.scale
  return { x: (1 - w) * crop.offsetX, y: (1 - h) * crop.offsetY, w, h }
}

export function cropLayer(
  mode: ModeG, slot: Slot, source: Pick<Asset, 'width' | 'height'>,
  next: Rect, cropRatio?: [number, number],
): Slot {
  const prev = initialCrop(slot, source)
  const old = freeRect(mode, slot)
  const innerAngle = slot.free?.crop?.rotation ?? 0
  const rotation = slot.transform.rotation + innerAngle
  const rad = rotation * Math.PI / 180
  // 以原片可见部分的中心为基准，裁掉一边时另一边应保持不动。
  const imageWidth = old.w * mode.width / (prev.w * source.width)
  const imageHeight = old.h * mode.height / (prev.h * source.height)
  let unit = Math.min(imageWidth, imageHeight)
  let panX = 0
  let panY = 0
  const template = slot.free?.crop
  if (template && innerAngle % 360) {
    // 旋转过的模板在原片上形成斜框。重新取景时保留原来像素的倍率和位移。
    const rotated = rotatedAabb(source.width, source.height, innerAngle)
    const dw = old.w * mode.width
    const dh = old.h * mode.height
    unit = Math.max(dw / rotated.w, dh / rotated.h) * template.scale
    panX = (0.5 - template.offsetX) * Math.max(0, source.width * unit - dw)
    panY = (0.5 - template.offsetY) * Math.max(0, source.height * unit - dh)
  }
  const dx = (next.x - prev.x + (next.w - prev.w) / 2) * source.width * unit + panX
  const dy = (next.y - prev.y + (next.h - prev.h) / 2) * source.height * unit + panY
  const w = next.w * source.width * unit / mode.width
  const h = next.h * source.height * unit / mode.height
  const updated: Slot = {
    ...slot,
    free: { aspect: source.width * next.w / (source.height * next.h), sourceRect: next, cropRatio },
    transform: {
      rotation, scale: clampScale(Math.max(w, h)),
      offsetX: slot.transform.offsetX + (dx * Math.cos(rad) - dy * Math.sin(rad)) / mode.width,
      offsetY: slot.transform.offsetY + (dy * Math.cos(rad) + dx * Math.sin(rad)) / mode.height,
    },
  }
  // 已放大到画布外的照片可能只保留了画布外的部分，避免裁完后找不到图层。
  const bounds = layerBounds(updated, freeRect(mode, updated), mode.width, mode.height)
  if (bounds.x >= 1 || bounds.x + bounds.w <= 0 || bounds.y >= 1 || bounds.y + bounds.h <= 0) {
    updated.transform.offsetX = updated.transform.offsetY = 0.5
  }
  return updated
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))

// 在原图坐标内换比例。保存当前取景中心和相对放大倍率，避免来回换比例越裁越小。
export function fitCropRatio(rect: Rect, source: Pick<Asset, 'width' | 'height'>, width: number, height: number) {
  const aspect = width / height
  if (!(width > 0 && height > 0 && aspect >= 1 / source.height && aspect <= source.width)) return null
  const relative = aspect * source.height / source.width
  const fitW = Math.min(1, relative)
  const fitH = Math.min(1, 1 / relative)
  const extent = Math.min(1, Math.max(rect.w, rect.h, 1 / (source.width * fitW), 1 / (source.height * fitH)))
  const w = fitW * extent
  const h = fitH * extent
  return {
    x: clamp(rect.x + (rect.w - w) / 2, 0, 1 - w),
    y: clamp(rect.y + (rect.h - h) / 2, 0, 1 - h),
    w, h,
  }
}

// 根据拖动的边或角确定对面锚点，按屏幕上的移动距离等比缩放。
function dragLocked(rect: Rect, handle: string, dx: number, dy: number, minW: number, minH: number, frameAspect: number) {
  const sx = handle.includes('e') ? 1 : handle.includes('w') ? -1 : 0
  const sy = handle.includes('s') ? 1 : handle.includes('n') ? -1 : 0
  const x = rect.x + (1 - sx) * rect.w / 2
  const y = rect.y + (1 - sy) * rect.h / 2
  const a = sx * rect.w * frameAspect
  const b = sy * rect.h
  const factor = 1 + (dx * frameAspect * a + dy * b) / (a * a + b * b)
  const available = (pos: number, sign: number) =>
    sign > 0 ? 1 - pos : sign < 0 ? pos : 2 * Math.min(pos, 1 - pos)
  const limit = Math.min(available(x, sx) / rect.w, available(y, sy) / rect.h)
  const k = clamp(factor, Math.min(1, Math.max(minW / rect.w, minH / rect.h)), limit)
  const w = rect.w * k
  const h = rect.h * k
  return { x: x - (1 - sx) * w / 2, y: y - (1 - sy) * h / 2, w, h }
}

export function dragCrop(
  rect: Rect, handle: string, dx: number, dy: number, minW: number, minH: number,
  lockedFrameAspect?: number,
): Rect {
  if (handle === 'move') return {
    ...rect, x: clamp(rect.x + dx, 0, 1 - rect.w), y: clamp(rect.y + dy, 0, 1 - rect.h),
  }
  if (lockedFrameAspect) return dragLocked(rect, handle, dx, dy, minW, minH, lockedFrameAspect)
  const right = rect.x + rect.w
  const bottom = rect.y + rect.h
  const x = handle.includes('w') ? clamp(rect.x + dx, 0, right - Math.min(rect.w, minW)) : rect.x
  const y = handle.includes('n') ? clamp(rect.y + dy, 0, bottom - Math.min(rect.h, minH)) : rect.y
  const r = handle.includes('e') ? clamp(right + dx, x + Math.min(rect.w, minW), 1) : right
  const b = handle.includes('s') ? clamp(bottom + dy, y + Math.min(rect.h, minH), 1) : bottom
  return { x, y, w: r - x, h: b - y }
}
