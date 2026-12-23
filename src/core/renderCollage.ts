import type { Asset, LayoutResult, Page, Rect, Slot } from '../types'
import { drawCoverImage, drawSlotShadow, rotatedAabb } from './coverDraw'
import { resolveDrawSlots } from './layouts'
import { layerBounds } from './freeform'
import { decodeFile } from '../image/decodeFull'
import { closeBitmap, decodeQueue } from '../image/memory'

export function prepareCanvas(
  canvas: HTMLCanvasElement, width: number, height: number, forExport = false,
): CanvasRenderingContext2D {
  if (canvas.width !== width) canvas.width = width
  if (canvas.height !== height) canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: forExport })
  if (!ctx) throw new Error('Canvas unavailable')
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  return ctx
}

type Task = { slot: Slot; rect: Rect; asset: Asset }
type View = { x: number; y: number; width: number; height: number }

export function visibleTasks(
  page: Page, layout: LayoutResult, assets: Map<string, Asset>,
  w: number, h: number, view: View = { x: 0, y: 0, width: w, height: h },
): Task[] {
  const rects = resolveDrawSlots(page, layout)
  const tasks: Task[] = []
  page.slots.forEach((slot, i) => {
    const rect = rects[i]
    if (!slot.assetId || !rect) return
    const asset = assets.get(slot.assetId)
    if (!asset) return
    const b = slot.free ? layerBounds(slot, rect, w, h) : rect
    const pad = slot.shadow ? 0.55 * Math.min(rect.w * w, rect.h * h) : 1
    if (b.x * w - pad >= view.x + view.width || (b.x + b.w) * w + pad <= view.x ||
        b.y * h - pad >= view.y + view.height || (b.y + b.h) * h + pad <= view.y) return
    tasks.push({ slot, rect, asset })
  })
  return tasks
}

// 按实际绘制尺寸申请位图，保留裁切、旋转及放大的取景所需像素。
export function requiredEdge({ slot, rect, asset }: Task, w: number, h: number) {
  const crop = slot.free ? slot.free.crop : slot.transform
  const src = slot.free?.sourceRect
  if (src) return Math.max(rect.w * w / src.w, rect.h * h / src.h)
  if (!crop) return Math.max(rect.w * w, rect.h * h)
  const box = rotatedAabb(asset.width, asset.height, crop.rotation)
  return Math.max(asset.width, asset.height) * Math.max(rect.w * w / box.w, rect.h * h / box.h) * crop.scale
}

function start(
  ctx: CanvasRenderingContext2D, layout: LayoutResult, tasks: Task[],
  w: number, h: number, x: number, y: number,
) {
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.fillStyle = layout.background
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height)
  ctx.setTransform(1, 0, 0, 1, -x, -y)
  // 固定模板共用一层阴影。自由模式则按层绘制，让上层在下层照片上投影。
  for (const { slot, rect } of tasks) {
    if (!slot.free && slot.shadow) drawSlotShadow(ctx, rect, slot.shadow, w, h)
  }
}

function paintLayer(
  ctx: CanvasRenderingContext2D, { slot, rect, asset }: Task,
  bitmap: ImageBitmap, w: number, h: number,
) {
  const crop = slot.free ? slot.free.crop : slot.transform
  ctx.save()
  if (slot.free) {
    const { offsetX, offsetY, rotation } = slot.transform
    ctx.translate(offsetX * w, offsetY * h)
    ctx.rotate(rotation * Math.PI / 180)
    ctx.translate(-offsetX * w, -offsetY * h)
    if (slot.shadow) drawSlotShadow(ctx, rect, slot.shadow, w, h)
  }
  const src = slot.free?.sourceRect
  if (src) {
    ctx.drawImage(bitmap, src.x * bitmap.width, src.y * bitmap.height,
      src.w * bitmap.width, src.h * bitmap.height, rect.x * w, rect.y * h, rect.w * w, rect.h * h)
  } else if (crop) {
    // 始终使用原图比例做取景计算，避免缩略图取整造成位置漂移。
    drawCoverImage(ctx, {
      width: asset.width, height: asset.height,
      drawFull: c => c.drawImage(bitmap, 0, 0, asset.width, asset.height),
    }, rect, crop, w, h)
  } else {
    ctx.drawImage(bitmap, rect.x * w, rect.y * h, rect.w * w, rect.h * h)
  }
  ctx.restore()
}

export function renderPreview(
  canvas: HTMLCanvasElement, page: Page, layout: LayoutResult, assets: Map<string, Asset>,
  width: number, height: number, previews?: Map<Asset, ImageBitmap>,
) {
  const ctx = prepareCanvas(canvas, width, height)
  const tasks = visibleTasks(page, layout, assets, width, height)
  start(ctx, layout, tasks, width, height, 0, 0)
  for (const task of tasks) {
    paintLayer(ctx, task, previews?.get(task.asset) ?? task.asset.thumb, width, height)
  }
}

// 导出只读原始文件，每张绘制完成即释放。分块时跳过与当前块无交集的图层。
export async function renderExport(
  ctx: CanvasRenderingContext2D, page: Page, layout: LayoutResult, assets: Map<string, Asset>,
  w: number, h: number, x = 0, y = 0,
) {
  if (page.slots.some(s => s.assetId && !assets.has(s.assetId))) throw new Error('Missing photo')
  const tasks = visibleTasks(page, layout, assets, w, h, {
    x, y, width: ctx.canvas.width, height: ctx.canvas.height,
  })
  start(ctx, layout, tasks, w, h, x, y)
  for (const task of tasks) {
    const { asset } = task
    await decodeQueue.run(async () => {
      const edge = Math.max(1, Math.ceil(requiredEdge(task, w, h) * 1.1))
      const bitmap = await decodeFile(asset.file, asset, edge)
      try {
        paintLayer(ctx, task, bitmap, w, h)
      } finally {
        closeBitmap(bitmap)
      }
    })
  }
  if (ctx.isContextLost?.() || !ctx.getImageData(0, 0, 1, 1).data[3]) {
    throw new Error('Canvas unavailable')
  }
}
