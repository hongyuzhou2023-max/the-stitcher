import { useMemo } from 'react'
import { freeCanvas } from '../core/freeform'
import { useT } from '../i18n/useT'
import { useAppStore } from '../store/appStore'
import type { ModeG, Slot } from '../types'

export function CanvasDimensions({ mode }: { mode: ModeG }) {
  const t = useT()
  const updateMode = useAppStore(s => s.updateMode)
  const input = (key: 'width' | 'height') => (
    <input key={key + mode[key]} type="number" min={1} step={1} inputMode="numeric"
      defaultValue={mode[key]} aria-label={t(key) + ' (px)'}
      onFocus={e => e.target.select()}
      onKeyDown={e => {
        if (e.key === 'Escape') e.currentTarget.value = String(mode[key])
        if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur()
      }}
      onBlur={e => {
        const value = Math.round(e.target.valueAsNumber)
        if (!Number.isSafeInteger(value) || value < 1 || value > 2147483647) {
          e.target.value = String(mode[key])
          useAppStore.getState().showToast(t('invalidDimension'))
        } else if (value !== mode[key]) updateMode({ ...mode, [key]: value })
        else e.target.value = String(value)
      }} />
  )
  return (
    <div className="field free-size">
      <label>{t('canvasSize')}</label>
      {input('width')}
      <button type="button" aria-label={t('swapSize')} title={t('swapSize')}
        onClick={() => updateMode({ type: 'G', width: mode.height, height: mode.width })}>
        <svg viewBox="0 0 20 20" aria-hidden><path d="M3 7h14l-4-4M17 13H3l4 4" /></svg>
      </button>
      {input('height')}
      <span>px</span>
    </div>
  )
}

export function FreePresets({ mode }: { mode: ModeG }) {
  const updateMode = useAppStore(s => s.updateMode)
  return (
    <div className="seg seg-compact free-presets">
      {[[3,4], [1,1], [4,5], [9,16], [16,9]].map(([w, h]) => {
        const preset = freeCanvas(w / h)
        return <button type="button" key={w} title={preset.width + ' × ' + preset.height + ' px'}
          className={mode.width === preset.width && mode.height === preset.height ? 'active' : ''}
          onClick={() => updateMode(preset)}>{w}:{h}</button>
      })}
    </div>
  )
}

export function LayerControls({ slots }: { slots: Slot[] }) {
  const t = useT()
  const assets = useAppStore(s => s.assets)
  const index = useAppStore(s => s.selectedSlotIndex)
  const select = useAppStore(s => s.setSelectedSlot)
  const move = useAppStore(s => s.moveLayer)
  const arrange = useAppStore(s => s.arrangePage)
  // 在拖动时避免为每一帧重建图层选项。
  const names = useMemo(() => new Map(assets.map(a => [a.id, a.name])), [assets])
  const ratio = slots[index]?.free?.cropRatio
  const ids = slots.map(s => s.assetId).join('\n')
  const options = useMemo(() => ids.split('\n').map((id, i) =>
    <option key={i} value={i}>{i + 1} · {names.get(id)}</option>
  ).reverse(), [ids, names])
  return (
    <div className="free-layers">
      {slots.length > 0 && <>
        <div className="field field-inline">
          <label title={ratio?.join(':')}>
            {t('layers')} · {slots.length}{ratio && <span className="field-hint">{ratio.join(':')}</span>}
          </label>
          <select value={index} aria-label={t('layers')} onChange={e => select(Number(e.target.value))}>
            {index < 0 && <option value={-1} disabled>{t('pickLayer')}</option>}
            {options}
          </select>
        </div>
        <div className="seg seg-compact">
          <button type="button" disabled={index < 0} className="crop-layer"
            onClick={() => useAppStore.getState().setCropping(true)}>{t('crop')}</button>
          <button type="button" disabled={index < 0 || index === slots.length - 1}
            onClick={() => move(index + 1)}>↑ {t('layerUp')}</button>
          <button type="button" disabled={index <= 0}
            onClick={() => move(index - 1)}>↓ {t('layerDown')}</button>
          <button type="button" onClick={arrange} title={t('arrangeHint')}>{t('arrange')}</button>
        </div>
      </>}
    </div>
  )
}
