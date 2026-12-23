import type { Asset, CanvasLimits, LayoutResult, Page } from '../types'
import { prepareCanvas, renderExport } from './renderCollage'

const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  let crc = n
  for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
  return crc
})

function chunk(name: string, data: Uint8Array) {
  const block = new Uint8Array(12 + data.length)
  const view = new DataView(block.buffer)
  view.setUint32(0, data.length)
  block.set(new TextEncoder().encode(name), 4)
  block.set(data, 8)
  let crc = 0xffffffff
  for (let i = 4; i < block.length - 4; i++) crc = crcTable[(crc ^ block[i]) & 255] ^ (crc >>> 8)
  view.setUint32(block.length - 4, ~crc)
  return block
}

// 一条连续的 zlib 流分多个 IDAT 写入。只保留当前横带和压缩后的字节。
export async function renderPngBands(
  page: Page, layout: LayoutResult, assets: Map<string, Asset>,
  width: number, height: number, limits: CanvasLimits,
): Promise<Blob> {
  const header = new Uint8Array(13)
  const view = new DataView(header.buffer)
  view.setUint32(0, width)
  view.setUint32(4, height)
  header.set([8, 6], 8)
  const parts: BlobPart[] = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header),
  ]
  const stream = new CompressionStream('deflate')
  const writer = stream.writable.getWriter()
  const drain = stream.readable.pipeTo(new WritableStream({
    write(bytes) { parts.push(chunk('IDAT', bytes)) },
  }))
  const canvas = document.createElement('canvas')
  const tileWidth = Math.min(limits.maxSide, width, 4096, limits.maxArea)
  const bandHeight = Math.max(1, Math.min(1024, limits.maxSide,
    Math.floor(limits.maxArea / tileWidth), Math.floor(2_097_152 / width)))
  const stride = 1 + width * 4
  try {
    for (let y = 0; y < height; y += bandHeight) {
      const rows = Math.min(bandHeight, height - y)
      const band = new Uint8Array(stride * rows)
      for (let x = 0; x < width; x += tileWidth) {
        const cols = Math.min(tileWidth, width - x)
        const ctx = prepareCanvas(canvas, cols, rows, true)
        await renderExport(ctx, page, layout, assets, width, height, x, y)
        const pixels = ctx.getImageData(0, 0, cols, rows).data
        for (let i = 0; i < rows; i++) {
          band.set(pixels.subarray(i * cols * 4, (i + 1) * cols * 4), i * stride + 1 + x * 4)
        }
      }
      // PNG Sub 过滤：逆序以免覆盖左边像素。
      for (let line = 0; line < band.length; line += stride) {
        band[line] = 1
        for (let i = line + stride - 1; i >= line + 5; i--) band[i] -= band[i - 4]
      }
      await writer.write(band)
    }
    await writer.close()
    await drain
    parts.push(chunk('IEND', new Uint8Array()))
    return new Blob(parts, { type: 'image/png' })
  } catch (error) {
    await writer.abort(error).catch(() => {})
    await drain.catch(() => {})
    throw error
  } finally {
    canvas.width = canvas.height = 0
  }
}
