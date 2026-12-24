import { useEffect, useRef, useState } from 'react'
import { useT } from '../i18n/useT'
import { useAppStore } from '../store/appStore'
import { closeBitmap, decodeQueue } from '../image/memory'
import { decodeFile } from '../image/decodeFull'
import { dragCrop, fitCropRatio, initialCrop, WHOLE } from '../core/crop'
import type { Asset, Rect, Slot } from '../types'

const RATIOS = ['1:1', '3:4', '4:3', '4:5', '5:4', '2:3', '3:2', '9:16', '16:9',
  '9:19.5', '19.5:9', '1:3', '3:1', '1:4', '4:1']
const freeChoice = { preset: 'free', w: '', h: '' }

function choiceFor(w: string, h: string, asset: Asset) {
  const key = w + ':' + h
  const preset = RATIOS.includes(key) ? key
    : Number(w) === asset.width && Number(h) === asset.height ? 'original' : 'custom'
  return { preset, w, h }
}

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
  const [choice, setChoice] = useState(() => {
    const ratio = slot.free?.cropRatio
    return ratio ? choiceFor(String(ratio[0]), String(ratio[1]), asset) : freeChoice
  })
  const locked = choice.preset !== 'free'
  const invalid = locked && !fitCropRatio(box, asset, Number(choice.w), Number(choice.h))
  const updateRatio = (next: typeof choice) => {
    setChoice(next)
    if (next.preset === 'free') return
    const fitted = fitCropRatio(box, asset, Number(next.w), Number(next.h))
    if (fitted) setBox(fitted)
  }
  const selectRatio = (preset: string) => {
    if (preset === 'free') return updateRatio(freeChoice)
    if (preset === 'original') return updateRatio({ preset, w: String(asset.width), h: String(asset.height) })
    if (preset === 'custom') return updateRatio({ preset, w: choice.w || '3', h: choice.h || '4' })
    const [w, h] = preset.split(':')
    updateRatio({ preset, w, h })
  }
  const [frame, setFrame] = useState({ width: 1, height: 1 })
  const close = () => useAppStore.getState().setCropping(false)

  const apply = () => {
    if (invalid) return
    if (box === initial && locked === Boolean(slot.free?.cropRatio)) return close()
    useAppStore.getState().applyCrop(box, locked ? [Number(choice.w), Number(choice.h)] : undefined)
  }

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
          <strong>{t('cropPhoto')}</strong>
          <span>{Math.round(box.w * asset.width)} × {Math.round(box.h * asset.height)} px</span>
        </div>
        <div ref={area} className="crop-area">
          <div className="crop-image" style={frame}
            onPointerDown={e => {
              if (drag.current || e.button !== 0 || invalid) return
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
              // 锁定时以长边保留可拖动空间，避免细长裁框被短边的触控下限卡住。
              const longEdge = Math.max(d.rect.w * width, d.rect.h * height)
              const minW = Math.min(0.12, locked ? 36 * d.rect.w / longEdge : 36 / width)
              const minH = Math.min(0.12, locked ? 36 * d.rect.h / longEdge : 36 / height)
              setBox(dragCrop(d.rect, d.handle, (e.clientX - d.x) / width, (e.clientY - d.y) / height,
                Math.max(1 / asset.width, minW), Math.max(1 / asset.height, minH),
                locked ? width / height : undefined))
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
        <div className="crop-ratio" role="group" aria-label={t('photoRatio')}>
          <label htmlFor="photo-ratio">{t('photoRatio')}</label>
          <select id="photo-ratio" value={choice.preset} onChange={e => selectRatio(e.target.value)}>
            <option value="free">{t('freeCrop')}</option>
            <option value="original">{t('originalRatio')}</option>
            {RATIOS.map(value => <option key={value} value={value}>{value}</option>)}
            <option value="custom">{t('custom')}</option>
          </select>
          <input type="number" inputMode="decimal" min="0" step="any" aria-label={t('width')}
            placeholder={t('width')} value={choice.w} aria-invalid={invalid}
            onChange={e => updateRatio({ ...choice, preset: 'custom', w: e.target.value })} />
          <span>:</span>
          <input type="number" inputMode="decimal" min="0" step="any" aria-label={t('height')}
            placeholder={t('height')} value={choice.h} aria-invalid={invalid}
            onChange={e => updateRatio({ ...choice, preset: 'custom', h: e.target.value })} />
          <button type="button" className="btn" aria-label={t('swapSize')} title={t('swapSize')}
            disabled={invalid || !locked || choice.w === choice.h}
            onClick={() => updateRatio(choiceFor(choice.h, choice.w, asset))}>
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
              <path d="M3 7h14l-4-4M17 13H3l4 4" />
            </svg>
          </button>
        </div>
        <p role="status" className={invalid ? 'crop-error' : undefined}>{t(invalid ? 'ratioError' : 'cropHelp')}</p>
        <div className="crop-actions">
          <button className="btn" onClick={() => { setChoice(freeChoice); setBox({ ...WHOLE }) }}>{t('wholePhoto')}</button>
          <button className="btn" onClick={close}>{t('cancel')}</button>
          <button className="btn btn-primary" disabled={invalid} onClick={apply}>{t('applyCrop')}</button>
        </div>
      </div>
    </dialog>
  )
}
