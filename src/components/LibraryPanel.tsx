import { useRef, useState } from 'react'
import { useAppStore } from '../store/appStore'
import { useT } from '../i18n/useT'
import { importPhotos } from '../image/importPhotos'

function filesFromDataTransfer(dt: DataTransfer): File[] {
  const out: File[] = []
  if (dt.items && dt.items.length > 0) {
    for (let i = 0; i < dt.items.length; i++) {
      const item = dt.items[i]
      if (item.kind === 'file') {
        const file = item.getAsFile()
        if (file) out.push(file)
      }
    }
    if (out.length) return out
  }
  if (dt.files?.length) return [...dt.files]
  return out
}

function isFileDrag(dt: DataTransfer | null): boolean {
  if (!dt) return false
  if (dt.types) {
    for (let i = 0; i < dt.types.length; i++) {
      const type = dt.types[i]
      if (type === 'Files' || type === 'application/x-moz-file') return true
    }
  }
  return (dt.files?.length ?? 0) > 0
}

export function LibraryPanel() {
  const t = useT()
  const assets = useAppStore((s) => s.assets)
  const free = useAppStore(s => s.pages.find(p => p.id === s.activePageId)?.mode.type === 'G')
  const removeAsset = useAppStore((s) => s.removeAsset)
  const reorderAssets = useAppStore((s) => s.reorderAssets)
  const placeAsset = useAppStore((s) => s.placeAsset)
  const setMobileSheet = useAppStore(s => s.setMobileSheet)
  const fillSlotsFromLibrary = useAppStore((s) => s.fillSlotsFromLibrary)
  const inputRef = useRef<HTMLInputElement>(null)
  const dragDepth = useRef(0)
  const [dragOver, setDragOver] = useState(false)
  const [dragFrom, setDragFrom] = useState<number | null>(null)

  const onPanelDragEnter = (e: React.DragEvent) => {
    if (!isFileDrag(e.dataTransfer)) return
    e.preventDefault()
    e.stopPropagation()
    dragDepth.current += 1
    setDragOver(true)
  }

  const onPanelDragOver = (e: React.DragEvent) => {
    if (!isFileDrag(e.dataTransfer)) return
    e.preventDefault()
    e.stopPropagation()
    e.dataTransfer.dropEffect = 'copy'
    setDragOver(true)
  }

  const onPanelDragLeave = (e: React.DragEvent) => {
    if (!isFileDrag(e.dataTransfer)) return
    e.preventDefault()
    e.stopPropagation()
    dragDepth.current = Math.max(0, dragDepth.current - 1)
    if (dragDepth.current === 0) setDragOver(false)
  }

  const onPanelDrop = (e: React.DragEvent) => {
    if (!isFileDrag(e.dataTransfer)) return
    e.preventDefault()
    e.stopPropagation()
    dragDepth.current = 0
    setDragOver(false)
    void importPhotos(filesFromDataTransfer(e.dataTransfer))
  }

  return (
    <div
      className={`library panel-inner ${dragOver ? 'library-dragover' : ''}`}
      onDragEnter={onPanelDragEnter}
      onDragOver={onPanelDragOver}
      onDragLeave={onPanelDragLeave}
      onDrop={onPanelDrop}
    >
      <p className="section-title">{t('library')}</p>
      <div className={`dropzone ${dragOver ? 'dragover' : ''}`}>
        <span className="hint-desktop">{t(free ? 'freeDropHint' : 'dropHintDesktop')}</span>
        <span className="hint-mobile">{t('dropHintMobile')}</span>
        <div style={{ marginTop: 10 }}>
          <button
            type="button"
            className="btn btn-primary btn-block"
            onClick={() => inputRef.current?.click()}
          >
            {t('pickImages')}
          </button>
        </div>
        <input
          ref={inputRef}
          type="file"
          accept="image/*,.tif,.tiff,image/jpeg,image/png,image/tiff"
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files) void importPhotos(e.target.files)
            e.target.value = ''
          }}
        />
        <p className="muted" style={{ marginTop: 8 }}>
          {t('formatsHint')}
        </p>
      </div>

      {assets.length > 0 && (
        <button
          type="button"
          className="btn btn-block"
          style={{ marginTop: 10 }}
          onClick={fillSlotsFromLibrary}
        >
          {t(free ? 'addRemaining' : 'fillSlots')}
        </button>
      )}

      <div className="thumb-grid" style={{ marginTop: 12 }}>
        {assets.map((asset, index) => (
          <div
            key={asset.id}
            className="thumb-item"
            draggable
            onDragStart={(e) => {
              setDragFrom(index)
              e.dataTransfer.setData('application/x-xhs-asset', asset.id)
              e.dataTransfer.setData('text/plain', asset.id)
              e.dataTransfer.effectAllowed = 'copyMove'
            }}
            onDragOver={(e) => {
              if (isFileDrag(e.dataTransfer)) return
              e.preventDefault()
              e.dataTransfer.dropEffect = 'move'
            }}
            onDrop={(e) => {
              if (isFileDrag(e.dataTransfer)) return
              e.preventDefault()
              e.stopPropagation()
              if (dragFrom != null) reorderAssets(dragFrom, index)
              setDragFrom(null)
            }}
            onClick={() => {
              placeAsset(asset.id)
              if (free) setMobileSheet('none')
            }}
            title={t(free ? 'addLayer' : 'clickToFill')}
          >
            <img loading="lazy" decoding="async" src={asset.thumbUrl} alt={asset.name} draggable={false} />
            <button
              type="button"
              className="del"
              aria-label={t('delete')}
              onClick={(e) => {
                e.stopPropagation()
                removeAsset(asset.id)
              }}
            >
              ×
            </button>
          </div>
        ))}
      </div>
      {!assets.length && (
        <p className="muted" style={{ marginTop: 12 }}>
          {t('noImages')}
        </p>
      )}
    </div>
  )
}
