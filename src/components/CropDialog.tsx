import { useEffect, useRef, useState } from 'react'
import { useT } from '../i18n/useT'
import { useAppStore } from '../store/appStore'
import { closeBitmap, decodeQueue } from '../image/memory'
import { decodeFile } from '../image/decodeFull'
import { dragCrop, initialCrop, WHOLE } from '../core/crop'
import type { Asset, Rect, Slot } from '../types'

export function CropDialog() {
  const open = useAppStore(s => s.cropping)
  const slot = useAppStore(s => open && s.pages.find(p => p.id === s.activePageId)?.slots[s.selectedSlotIndex])
  const asset = useAppStore(s => slot && s.assets.find(a => a.id === slot.assetId))
  if (!slot || !asset) return null
  return <CropPhoto slot={slot} asset={asset} />
}

function CropPhoto({ slot, asset }: { slot: Slot; asset: Asset }) {
  const t = useT()
  const dialog = useRef<HTMLDialogElement>(null)
  const area = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const drag = useRef<{ id: number; rect: Rect; handle: string; x: number; y: number } | null>(null)
  const [initial] = useState(() => initialCrop(slot, asset))
  const [box, setBox] = useState(initial)
  const [frame, setFrame] = useState({ width: 1, height: 1 })
  const close = () => useAppStore.getState().setCropping(false)

  useEffect(() => {
    const el = dialog.current!
    const view = area.current!
    const image = canvas.current!
    el.showModal()
    const measure = () => {
      const scale = Math.min((view.clientWidth - 44) / asset.width, (view.clientHeight - 44) / asset.height)
      setFrame({ width: Math.max(1, Math.round(asset.width * scale)), height: Math.max(1, Math.round(asset.height * scale)) })
    }
    const observer = new ResizeObserver(measure)
    observer.observe(view)
    measure()
    let stopped = false
    const draw = (bm: ImageBitmap) => {
      image.width = bm.width
      image.height = bm.height
      image.getContext('2d')!.drawImage(bm, 0, 0)
    }
    draw(asset.thumb)
    void decodeQueue.run(async () => {
      if (stopped) return
      const large = await decodeFile(asset.file, asset, 1800)
      try { if (!stopped) draw(large) } finally { closeBitmap(large) }
    }).catch(() => { /* 小图仍可裁切，导出会重新读取源文件 */ })
    return () => {
      stopped = true
      image.width = image.height = 0
      observer.disconnect()
      el.close()
    }
  }, [asset])

  return (
    <dialog className="crop-dialog" ref={dialog} aria-label={t('crop')} onCancel={close}>
      <div className="crop-inner">
        <div className="crop-heading">
          <strong>{t('crop')}</strong>
          <span>{Math.round(box.w * asset.width)} × {Math.round(box.h * asset.height)} px</span>
        </div>
        <div ref={area} className="crop-area">
          <div className="crop-image" style={frame}
            onPointerDown={e => {
              if (drag.current || e.button !== 0) return
              let handle = (e.target as HTMLElement).closest<HTMLElement>('[data-crop]')?.dataset.crop
              if (!handle) return
              // 小选区的四角触摸区域会相交，保留中间一块供拖动。
              const bounds = e.currentTarget.querySelector('.crop-box')!.getBoundingClientRect()
              if (Math.abs(e.clientX - bounds.left - bounds.width / 2) < Math.min(16, bounds.width / 3) &&
                  Math.abs(e.clientY - bounds.top - bounds.height / 2) < Math.min(16, bounds.height / 3)) handle = 'move'
              e.currentTarget.setPointerCapture(e.pointerId)
              drag.current = { id: e.pointerId, rect: box, handle, x: e.clientX, y: e.clientY }
            }}
            onPointerMove={e => {
              const d = drag.current
              if (!d || d.id !== e.pointerId) return
              const { width, height } = frame
              setBox(dragCrop(d.rect, d.handle, (e.clientX - d.x) / width, (e.clientY - d.y) / height,
                Math.max(1 / asset.width, Math.min(0.12, 36 / width)),
                Math.max(1 / asset.height, Math.min(0.12, 36 / height))))
            }}
            onLostPointerCapture={e => { if (e.pointerId === drag.current?.id) drag.current = null }}>
            <canvas ref={canvas} />
            <div className="crop-mask" style={{ clipPath: 'inset(0)' }}>
              <div style={{ left: box.x * 100 + '%', top: box.y * 100 + '%',
                width: box.w * 100 + '%', height: box.h * 100 + '%' }} />
            </div>
            <div className="crop-box" data-crop="move" style={{
              left: box.x * 100 + '%', top: box.y * 100 + '%',
              width: box.w * 100 + '%', height: box.h * 100 + '%',
            }}>
              {['nw', 'ne', 'se', 'sw', 'n', 's', 'w', 'e'].map(h => (
                <span key={h} data-crop={h} hidden={h.length === 1 &&
                  (h === 'n' || h === 's' ? box.w * frame.width : box.h * frame.height) < 94}
                  style={{ left: h.includes('w') ? 0 : h.includes('e') ? '100%' : '50%',
                    top: h.includes('n') ? 0 : h.includes('s') ? '100%' : '50%' }} />
              ))}
            </div>
          </div>
        </div>
        <p>{t('cropHelp')}</p>
        <div className="crop-actions">
          <button className="btn" onClick={() => setBox({ ...WHOLE })}>{t('wholePhoto')}</button>
          <button className="btn" onClick={close}>{t('cancel')}</button>
          <button className="btn btn-primary"
            onClick={() => box === initial ? close() : useAppStore.getState().applyCrop(box)}>{t('applyCrop')}</button>
        </div>
      </div>
    </dialog>
  )
}
