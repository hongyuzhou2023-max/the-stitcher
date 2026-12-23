import type { Asset, Page, ExportFormat, ExportSizePreset } from '../types'
import { loadAssetFromFile, disposeAsset } from '../image/loadAsset'
import type { Locale } from '../i18n/messages'

const STORE = 'kv'
const mediaKey = (id: string) => 'media/' + id

type AssetRow = {
  id: string
  name: string
  type: string
  buffer?: ArrayBuffer // 老版本快照
  file?: File
  width?: number
  height?: number
  thumbBlob?: Blob
}

export type PersistedSnapshot = {
  version: 1
  locale: Locale
  exportFormat: ExportFormat
  exportSize?: ExportSizePreset
  activePageId: string
  selectedSlotIndex: number
  onboardingDone?: boolean
  pages: Page[]
  assets: AssetRow[]
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('xhs_collage_db', 1)
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE)
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

export function serializeProject(
  input: Omit<PersistedSnapshot, 'version' | 'assets'> & { assets: Asset[] },
): PersistedSnapshot {
  return {
    ...input,
    version: 1,
    assets: input.assets.map(({ id, name, file, width, height, thumbBlob }) =>
      ({ id, name, type: file.type, file, width, height, thumbBlob })),
  }
}

export async function deserializeAssets(rows: AssetRow[]): Promise<Asset[]> {
  const out: Asset[] = []
  try {
    for (const row of rows) {
      const file = row.file ?? (row.buffer && new File([row.buffer], row.name, { type: row.type }))
      if (!file) throw new Error('Missing photo: ' + row.name)
      const { width, height, thumbBlob } = row
      const saved = width && height && thumbBlob ? { width, height, thumbBlob } : undefined
      let result = await loadAssetFromFile(file, saved)
      if (!result.ok && saved) result = await loadAssetFromFile(file)
      if (!result.ok) throw new Error('Cannot load photo: ' + row.name)
      out.push({ ...result.asset, id: row.id })
    }
    return out
  } catch (error) {
    disposeAllAssets(out)
    throw error
  }
}

// 素材与排版分开存储。一次事务内对比上个版本，防止多个窗口切换写入时丢失引用。
const savedFiles = new WeakSet<File>()
export async function saveSnapshot(snapshot: PersistedSnapshot): Promise<void> {
  const db = await openDb()
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite')
      const store = tx.objectStore(STORE)
      const req = store.get('project')
      const next = new Set(snapshot.assets.map(a => a.id))
      req.onsuccess = () => {
        const prev = req.result as PersistedSnapshot | undefined
        const known = new Set<string>()
        for (const row of prev?.assets ?? []) {
          if (row.buffer) continue
          if (!next.has(row.id)) store.delete(mediaKey(row.id))
          else known.add(row.id)
        }
        const assets = snapshot.assets.map(row => {
          if (!known.has(row.id) || !row.file || !savedFiles.has(row.file)) {
            store.put(row, mediaKey(row.id))
          }
          return { id: row.id, name: row.name, type: row.type }
        })
        store.put({ ...snapshot, assets }, 'project')
      }
      tx.oncomplete = () => {
        for (const row of snapshot.assets) {
          if (row.file) savedFiles.add(row.file)
        }
        resolve()
      }
      tx.onabort = () => reject(tx.error ?? new Error('Save failed'))
    })
  } finally {
    db.close()
  }
}

export async function loadSnapshot(): Promise<PersistedSnapshot | null> {
  const db = await openDb()
  try {
    return await new Promise<PersistedSnapshot | null>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly')
      const store = tx.objectStore(STORE)
      const req = store.get('project')
      tx.onabort = () => reject(tx.error)
      req.onsuccess = () => {
        const data = req.result as PersistedSnapshot | undefined
        if (data?.version !== 1) return resolve(null)
        data.assets.forEach((row, i) => {
          if (row.buffer) return
          const media = store.get(mediaKey(row.id))
          media.onsuccess = () => {
            const saved = media.result as AssetRow | undefined
            if (!saved) return reject(new Error('Missing asset'))
            data.assets[i] = saved
            if (saved.file) savedFiles.add(saved.file)
          }
        })
        tx.oncomplete = () => resolve(data)
      }
    })
  } finally {
    db.close()
  }
}

let timer: number | undefined
let pending: (() => void) | undefined
let saving = false
let warned = false

function flush() {
  if (saving || !pending) return
  const run = pending
  pending = undefined
  run()
}

export function schedulePersist(build: () => Promise<PersistedSnapshot>, onError: () => void) {
  window.clearTimeout(timer)
  pending = () => {
    saving = true
    void build().then(saveSnapshot).then(() => { warned = false })
      .catch((error) => {
        console.warn('Autosave failed', error)
        if (!warned) onError()
        warned = true
      })
      .finally(() => {
        saving = false
        if (pending) flush()
      })
  }
  timer = window.setTimeout(flush, 500)
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flush)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) flush()
  })
}

export function disposeAllAssets(assets: Asset[]) {
  for (const a of assets) disposeAsset(a)
}
