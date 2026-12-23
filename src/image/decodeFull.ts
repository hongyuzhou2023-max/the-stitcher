import UTIF from 'utif'
import { closeBitmap } from './memory'

export type Dimensions = { width: number; height: number }

export function isTiff(file: File): boolean {
  return /\.tiff?$/i.test(file.name) || /^image\/tiff?$/i.test(file.type)
}

// 读取常见扫描件头部，避免为了一个小预览先在 JS 里持有整张底片。
// 含方向标记的照片由浏览器处理，使用其方向修正后的实际宽高。
export async function readDimensions(file: File): Promise<Dimensions | undefined> {
  const b = new DataView(await file.slice(0, 128 * 1024).arrayBuffer())
  if (b.byteLength < 24) return
  if (b.getUint32(0) === 0x89504e47 && b.getUint32(4) === 0x0d0a1a0a) {
    let i = 8
    while (i + 8 <= b.byteLength) {
      if (b.getUint32(i + 4) === 0x65584966) return
      if (b.getUint32(i + 4) === 0x49444154) {
        return { width: b.getUint32(16), height: b.getUint32(20) }
      }
      i += b.getUint32(i) + 12
    }
  }
  if (b.getUint16(0) !== 0xffd8) return
  let pos = 2
  let swap = false
  while (pos + 9 <= b.byteLength && b.getUint8(pos) === 255) {
    const marker = b.getUint8(pos + 1)
    if (marker === 255) { pos++; continue }
    const length = b.getUint16(pos + 2)
    if (length < 2 || marker === 0xda) return
    if (marker === 0xe1 && b.getUint32(pos + 4) === 0x45786966) {
      const start = pos + 10
      if (start + 8 > b.byteLength) return
      const le = b.getUint16(start) === 0x4949
      const dir = start + b.getUint32(start + 4, le)
      if (dir + 2 > b.byteLength) return
      const count = b.getUint16(dir, le)
      for (let i = dir + 2; i < dir + 2 + count * 12; i += 12) {
        if (i + 12 > b.byteLength) return
        if (b.getUint16(i, le) === 0x0112) {
          swap = b.getUint16(i + 8, le) >= 5
          break
        }
      }
    }
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      const width = b.getUint16(pos + 7)
      const height = b.getUint16(pos + 5)
      if (!width || !height) return
      return swap ? { width: height, height: width } : { width, height }
    }
    pos += length + 2
  }
}

export function fitBitmap(source: Dimensions, edge: number): Dimensions {
  const k = Math.min(1, edge / Math.max(source.width, source.height))
  return {
    width: Math.max(1, Math.round(source.width * k)),
    height: Math.max(1, Math.round(source.height * k)),
  }
}

export async function resizeBitmap(source: ImageBitmap, target: Dimensions) {
  const canvas = document.createElement('canvas')
  canvas.width = target.width
  canvas.height = target.height
  try {
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas unavailable')
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(source, 0, 0, target.width, target.height)
    return await createImageBitmap(canvas)
  } finally {
    canvas.width = canvas.height = 0
  }
}

async function decodeOriginal(file: File): Promise<ImageBitmap> {
  if (isTiff(file)) {
    const buf = await file.arrayBuffer()
    const [frame] = UTIF.decode(buf)
    UTIF.decodeImage(buf, frame)
    const rgba = UTIF.toRGBA8(frame)
    const pixels = new Uint8ClampedArray(rgba.buffer as ArrayBuffer, rgba.byteOffset, rgba.byteLength)
    return createImageBitmap(new ImageData(pixels, frame.width, frame.height))
  }
  try {
    return await createImageBitmap(file)
  } catch {
    const img = new Image()
    img.src = URL.createObjectURL(file)
    try {
      await img.decode()
      return await createImageBitmap(img)
    } finally {
      URL.revokeObjectURL(img.src)
      img.removeAttribute('src')
    }
  }
}

// 调用者在 decodeQueue 内执行，并在使用后 close。旧 Safari 可能忽略 resize 选项。
export async function decodeFile(file: File, size?: Dimensions, maxEdge = Infinity) {
  const target = size && fitBitmap(size, maxEdge)
  if (size && target && (target.width < size.width || target.height < size.height) && !isTiff(file)) {
    let bitmap: ImageBitmap | undefined
    try {
      bitmap = await createImageBitmap(file, {
        resizeWidth: target.width, resizeHeight: target.height, resizeQuality: 'high',
      })
      if (bitmap.width === target.width && bitmap.height === target.height) return bitmap
      closeBitmap(bitmap)
    } catch {
      closeBitmap(bitmap)
    }
  }
  const full = await decodeOriginal(file)
  if (Math.max(full.width, full.height) <= maxEdge) return full
  try {
    return await resizeBitmap(full, fitBitmap(full, maxEdge))
  } finally {
    closeBitmap(full)
  }
}
