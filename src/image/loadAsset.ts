import type { Asset } from '../types'
import { uid } from '../utils/formatName'
import { closeBitmap, decodeQueue, revokeUrl } from './memory'
import { decodeFile, fitBitmap, readDimensions, resizeBitmap } from './decodeFull'

const THUMB_MAX = 160
const MINI_MAX = 72

async function makeThumbBlob(thumb: ImageBitmap): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = thumb.width
  canvas.height = thumb.height
  try {
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas unavailable')
    ctx.drawImage(thumb, 0, 0)
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'))
    if (!blob) throw new Error('Thumbnail failed')
    return blob
  } finally {
    canvas.width = canvas.height = 0
  }
}

type SavedThumb = { width: number; height: number; thumbBlob: Blob }
export type LoadAssetResult =
  | { ok: true; asset: Asset }
  | { ok: false; fileName: string; message: string }

export function loadAssetFromFile(file: File, saved?: SavedThumb): Promise<LoadAssetResult> {
  return decodeQueue.run(async (): Promise<LoadAssetResult> => {
    let full: ImageBitmap | undefined
    let small: ImageBitmap | undefined
    try {
      let size = saved ?? await readDimensions(file)
      if (saved && size) {
        small = await createImageBitmap(saved.thumbBlob)
      } else if (size) {
        small = await decodeFile(file, size, THUMB_MAX)
      } else {
        full = await decodeFile(file)
        size = { width: full.width, height: full.height }
        small = await resizeBitmap(full, fitBitmap(size, THUMB_MAX))
        closeBitmap(full)
        full = undefined
      }
      const thumbBlob = saved?.thumbBlob ?? await makeThumbBlob(small)
      const thumb = await resizeBitmap(small, fitBitmap(small, MINI_MAX))
      return {
        ok: true,
        asset: {
          id: uid('asset'), name: file.name, file, width: size.width, height: size.height,
          thumb, thumbBlob, thumbUrl: URL.createObjectURL(thumbBlob),
        },
      }
    } catch {
      return { ok: false, fileName: file.name, message: file.name }
    } finally {
      closeBitmap(full)
      closeBitmap(small)
    }
  })
}

export function disposeAsset(asset: Asset) {
  closeBitmap(asset.thumb)
  revokeUrl(asset.thumbUrl)
}
