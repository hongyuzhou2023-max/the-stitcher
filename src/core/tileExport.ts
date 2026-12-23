import type { Asset, CanvasLimits, ExportFormat, LayoutResult, Page } from '../types'
import { JPEG_HQ_QUALITY } from '../types'
import { clampToLimits, fitsCanvasLimits } from './canvasProbe'
import { prepareCanvas, renderExport } from './renderCollage'
import { renderPngBands } from './pngBands'
import { isMobileLike } from '../utils/platform'
import { t, type Locale } from '../i18n/messages'

export type TileExportResult =
  | { ok: true; blob: Blob; width: number; height: number; tiled: boolean }
  | { ok: false; reason: 'memory'; message: string }
  | {
      ok: false
      reason: 'needs_confirm'
      message: string
      maxSide: number
      suggestedWidth: number
      suggestedHeight: number
    }

export async function exportCollageBlob(
  page: Page, layout: LayoutResult, assets: Map<string, Asset>,
  width: number, height: number, limits: CanvasLimits, format: ExportFormat,
  allowDownscale: boolean, locale: Locale = 'zh',
): Promise<TileExportResult> {
  const mime = format === 'png' ? 'image/png' : 'image/jpeg'
  const quality = format === 'jpeg' ? JPEG_HQ_QUALITY : 1
  const fits = fitsCanvasLimits(width, height, limits)
  if (fits) {
    const canvas = document.createElement('canvas')
    try {
      const ctx = prepareCanvas(canvas, width, height, true)
      await renderExport(ctx, page, layout, assets, width, height)
      const blob = await new Promise<Blob | null>(res => canvas.toBlob(res, mime, quality))
      if (blob?.size && blob.type === mime) return { ok: true, blob, width, height, tiled: false }
    } catch (error) {
      console.warn('Canvas export failed', error)
    } finally {
      canvas.width = canvas.height = 0
    }
  }

  // 分块时仍要存放压缩后的整个文件。超大任务先征求确认，避免在低内存设备上强行分配。
  const pixelBudget = (isMobileLike() ? 64 : 256) * 1024 * 1024
  if (format === 'png' && typeof CompressionStream !== 'undefined' &&
      width * height <= pixelBudget && Math.max(width, height) <= 131072) {
    try {
      const blob = await renderPngBands(page, layout, assets, width, height, limits)
      return { ok: true, blob, width, height, tiled: true }
    } catch (error) {
      console.warn('PNG band export failed', error)
    }
  }

  if (allowDownscale || (fits && width * height <= 2048 ** 2)) {
    return { ok: false, reason: 'memory', message: t(locale, 'exportFailed') }
  }
  const safe = fits ? { maxSide: 2048, maxArea: 2048 ** 2 } : limits
  const size = clampToLimits(width, height, safe)
  return {
    ok: false, reason: 'needs_confirm',
    message: t(locale, 'sizeTooLarge', { w: width, h: height }) +
      (format !== 'png' && width * height <= pixelBudget && typeof CompressionStream !== 'undefined'
        ? ' ' + t(locale, 'tryPng') : ''),
    maxSide: Math.max(size.width, size.height),
    suggestedWidth: size.width, suggestedHeight: size.height,
  }
}
