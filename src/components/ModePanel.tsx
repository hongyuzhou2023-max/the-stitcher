import { useMemo, useRef } from 'react'
import { useAppStore } from '../store/appStore'
import { usePanelSpacing } from './usePanelSpacing'
import { useT } from '../i18n/useT'
import {
  defaultBackgroundForMode,
  defaultModeA,
  defaultModeB,
  defaultModeC,
  clampModeFCount,
  defaultModeD,
  defaultModeE,
  defaultModeF,
  defaultModeH,
  INSTAGRAM_HEIGHTS,
  type ModeH,
  FRAME_SCALE_DEFAULT,
  FRAME_SCALE_MAX,
  FRAME_SCALE_MIN,
  maxCountForModeF,
  SHADOW_DEFAULT,
  type ModeA,
  type ModeB,
  type ModeC,
  type ModeD,
  type ModeE,
  type ModeF,
  type TemplateA,
  WALLPAPER_GAP_MAX_PCT,
} from '../types'
import { runExportActivePage, runExportAllPages } from '../core/exportService'
import { CanvasDimensions, FreePresets, LayerControls } from './FreeControls'
import { freeCanvas, MIN_FREE_SCALE } from '../core/freeform'
import { computeLayout } from '../core/layouts'
import { pageHasImages, resolveExportSize } from '../core/exportSize'
import {
  estimateProjectBytes,
  formatBytes,
  importProjectZip,
} from '../core/projectIO'

const MAX_SCALE = 20

type ActionIconKind =
  | 'exportPage'
  | 'exportAll'
  | 'remove'
  | 'reset'
  | 'projectOut'
  | 'projectIn'
  | 'undo'
  | 'clear'

function ActionIcon({ kind }: { kind: ActionIconKind }) {
  const common = {
    className: 'action-icon',
    viewBox: '0 0 16 16',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.5,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  }
  switch (kind) {
    case 'exportPage':
      // 下载：箭头落入托盘
      return (
        <svg {...common}>
          <path d="M8 2.5v7M5.2 7l2.8 2.8L10.8 7" />
          <path d="M2.5 11v1.5a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1V11" />
        </svg>
      )
    case 'exportAll':
      // 批量：叠层 + 下载箭头
      return (
        <svg {...common}>
          <rect x="4.5" y="2" width="9" height="9" rx="1.2" />
          <path d="M2.5 5v7.5a1.5 1.5 0 0 0 1.5 1.5H11" />
          <path d="M9 4.8v3.4M7.6 7l1.4 1.4L10.4 7" />
        </svg>
      )
    case 'remove':
      // 照片 + 删除斜线
      return (
        <svg {...common}>
          <rect x="2.5" y="3" width="11" height="10" rx="1.2" />
          <circle cx="6" cy="6.5" r="1" fill="currentColor" stroke="none" />
          <path d="M2.5 11l3-2.6 2.4 2M12.8 3.8L3.2 12.6" />
        </svg>
      )
    case 'reset':
      // 环形箭头
      return (
        <svg {...common}>
          <path d="M13 8a5 5 0 1 1-1.7-3.75" />
          <path d="M13 2.6v2.6h-2.6" />
        </svg>
      )
    case 'projectOut':
      // 项目盒子 + 向上箭头
      return (
        <svg {...common}>
          <path d="M2.5 6.5h11v6a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-6z" />
          <path d="M4.2 6.5L5.5 4h5l1.3 2.5" />
          <path d="M8 12v-3.4M6.6 10l1.4-1.4L9.4 10" />
        </svg>
      )
    case 'projectIn':
      // 项目盒子 + 向下箭头
      return (
        <svg {...common}>
          <path d="M2.5 6.5h11v6a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-6z" />
          <path d="M4.2 6.5L5.5 4h5l1.3 2.5" />
          <path d="M8 8.6V12M6.6 10.6L8 12l1.4-1.4" />
        </svg>
      )
    case 'undo':
      return (
        <svg {...common}>
          <path d="M4.5 7.5H11a3 3 0 1 1 0 6H9" />
          <path d="M6.5 5L4 7.5 6.5 10" />
        </svg>
      )
    case 'clear':
      return (
        <svg {...common}>
          <path d="M3.5 4.5h9" />
          <path d="M6 4.5V3.2h4V4.5" />
          <path d="M5 4.5l.6 8.2a1 1 0 0 0 1 .9h2.8a1 1 0 0 0 1-.9L11 4.5" />
        </svg>
      )
  }
}

type TemplateKind = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'H'

function ModeIcon({ kind }: { kind: TemplateKind }) {
  if (kind === 'H') {
    return (
      <svg className="mode-icon" viewBox="0 0 24 30" aria-hidden fill="none" stroke="currentColor" strokeWidth="2">
        <rect x="2" y="5" width="20" height="20" rx="6" />
        <circle cx="12" cy="15" r="4.5" />
        <circle cx="18" cy="9.5" r="1.2" fill="currentColor" stroke="none" />
      </svg>
    )
  }
  if (kind === 'A') {
    return (
      <svg className="mode-icon" viewBox="0 0 24 30" aria-hidden>
        <rect x="1" y="1" width="22" height="28" rx="2" fill="#fff" />
        <rect x="4" y="4" width="16" height="10" rx="1" fill="#8fa8b8" />
        <rect x="4" y="16" width="16" height="10" rx="1" fill="#6e8899" />
      </svg>
    )
  }
  if (kind === 'B') {
    return (
      <svg className="mode-icon" viewBox="0 0 24 30" aria-hidden>
        <rect x="1" y="1" width="22" height="28" rx="2" fill="#000" stroke="#3a3a3a" strokeWidth="0.5" />
        <rect x="1" y="6" width="22" height="8" fill="#8fa8b8" />
        <rect x="1" y="16" width="22" height="8" fill="#6e8899" />
      </svg>
    )
  }
  if (kind === 'C') {
    return (
      <svg className="mode-icon" viewBox="0 0 24 30" aria-hidden>
        <rect x="6" y="1" width="12" height="28" rx="2" fill="#8fa8b8" />
        <rect x="6" y="1" width="12" height="28" rx="2" fill="none" stroke="#3a3a3a" strokeWidth="0.5" />
      </svg>
    )
  }
  if (kind === 'E') {
    return (
      <svg className="mode-icon" viewBox="0 0 24 30" aria-hidden>
        <rect x="1" y="1" width="22" height="28" rx="2" fill="#111" stroke="#3a3a3a" strokeWidth="0.5" />
        <rect x="5" y="4" width="14" height="22" rx="1.5" fill="#8fa8b8" />
      </svg>
    )
  }
  if (kind === 'F') {
    return (
      <svg className="mode-icon" viewBox="0 0 24 30" aria-hidden>
        <rect x="1" y="1" width="22" height="28" rx="2" fill="#000" stroke="#3a3a3a" strokeWidth="0.5" />
        <rect x="4" y="3" width="7" height="24" rx="0.8" fill="#8fa8b8" />
        <rect x="13" y="3" width="7" height="24" rx="0.8" fill="#6e8899" />
      </svg>
    )
  }
  return (
    <svg className="mode-icon" viewBox="0 0 24 30" aria-hidden>
      <rect x="1" y="1" width="22" height="28" rx="2" fill="#000" stroke="#3a3a3a" strokeWidth="0.5" />
      <rect x="1" y="8" width="22" height="5" fill="#8fa8b8" />
      <rect x="1" y="17" width="22" height="5" fill="#6e8899" />
    </svg>
  )
}

export function ModePanel() {
  const panelRef = usePanelSpacing()
  const t = useT()
  const pages = useAppStore((s) => s.pages)
  const activePageId = useAppStore((s) => s.activePageId)
  const updateMode = useAppStore((s) => s.updateMode)
  const selectedSlotIndex = useAppStore((s) => s.selectedSlotIndex)
  const updateSlotTransform = useAppStore((s) => s.updateSlotTransform)
  const updateSlotFrameScale = useAppStore((s) => s.updateSlotFrameScale)
  const updateSlotShadow = useAppStore((s) => s.updateSlotShadow)
  const setPageBackground = useAppStore((s) => s.setPageBackground)
  const pushHistory = useAppStore((s) => s.pushHistory)
  const undo = useAppStore((s) => s.undo)
  const historyLen = useAppStore((s) => s.history.length)
  const assignAssetToSlot = useAppStore((s) => s.assignAssetToSlot)
  const exportFormat = useAppStore((s) => s.exportFormat)
  const setExportFormat = useAppStore((s) => s.setExportFormat)
  const exportSize = useAppStore((s) => s.exportSize)
  const setExportSize = useAppStore((s) => s.setExportSize)
  const exporting = useAppStore((s) => s.exporting)
  const canvasLimits = useAppStore((s) => s.canvasLimits)
  const assets = useAppStore((s) => s.assets)
  const setExportDialog = useAppStore((s) => s.setExportDialog)
  const replaceProject = useAppStore((s) => s.replaceProject)
  const showToast = useAppStore((s) => s.showToast)
  const setShowAbout = useAppStore((s) => s.setShowAbout)
  const importRef = useRef<HTMLInputElement>(null)

  const page = pages.find((p) => p.id === activePageId)!
  const mode = page.mode
  const free = mode.type === 'G'
  const enterFree = () => {
    if (free) return
    const layout = computeLayout(mode)
    updateMode(mode.type === 'H'
      ? { type: 'G', width: layout.aspectW, height: layout.aspectH }
      : freeCanvas(layout.aspectW / layout.aspectH))
  }
  const slot = page.slots[selectedSlotIndex]
  const rotation = slot?.transform.rotation ?? 0

  // 当前档位下本页的实际导出像素（帮助用户理解尺寸档位的效果）
  const exportEstimate = useMemo(() => {
    if (!pageHasImages(page.slots)) return null
    const map = new Map(assets.map((a) => [a.id, a]))
    return resolveExportSize(
      page,
      computeLayout(page.mode, page.backgroundColor),
      map,
      exportSize,
    )
  }, [page, assets, exportSize])

  const setType = (type: TemplateKind) => {
    if (type === mode.type) return
    if (free && page.slots.length && !window.confirm(t('leaveFree'))) return
    if (type === 'A') updateMode(defaultModeA())
    else if (type === 'B') updateMode(defaultModeB())
    else if (type === 'C') updateMode(defaultModeC())
    else if (type === 'D') updateMode(defaultModeD())
    else if (type === 'E') updateMode(defaultModeE())
    else if (type === 'H') {
      const count = Math.max(1, Math.min(4, page.slots.filter(s => s.assetId).length)) as ModeH['count']
      const keepLayout = mode.type === 'A' && page.slots.every(s => s.assetId)
      updateMode(keepLayout
        ? { ...mode, type: 'H', ratio: '4:5' }
        : { ...defaultModeH(), count })
    } else updateMode(defaultModeF())
  }

  const onUndo = () => {
    void (
      window as unknown as { __stitcherEnsureMotion?: () => Promise<boolean> }
    ).__stitcherEnsureMotion?.()
    if (historyLen === 0) {
      showToast(t('nothingToUndo'))
      return
    }
    if (undo()) showToast(t('undone'))
  }

  const askClear = () => {
    setExportDialog({
      type: 'clear_confirm',
      message: t('clearConfirmBody'),
    })
  }

  const askExportProject = () => {
    const bytes = estimateProjectBytes(assets)
    setExportDialog({
      type: 'project_export_confirm',
      message: t('projectExportWarn'),
      estimateLabel: formatBytes(bytes),
    })
  }

  const onImportProject = async (file: File) => {
    setExportDialog({ type: 'busy', message: t('projectImporting') })
    try {
      const data = await importProjectZip(file)
      replaceProject(data)
      showToast(t('projectImported'))
    } catch {
      showToast(t('projectImportFail'))
    } finally {
      setExportDialog(null)
    }
  }

  return (
    <div ref={panelRef} className="mode-panel panel-inner">
      <div className="action-grid">
        <button
          type="button"
          className="btn btn-action btn-primary"
          disabled={exporting}
          onClick={() => void runExportActivePage()}
        >
          <ActionIcon kind="exportPage" />
          <span>{t('exportPage')}</span>
        </button>
        <button
          type="button"
          className="btn btn-action"
          disabled={exporting}
          onClick={() => void runExportAllPages()}
        >
          <ActionIcon kind="exportAll" />
          <span>{t('exportAll')}</span>
        </button>
        <button
          type="button"
          className="btn btn-action btn-danger"
          disabled={!slot?.assetId}
          onClick={() => assignAssetToSlot(selectedSlotIndex, null)}
        >
          <ActionIcon kind="remove" />
          <span>{t('removePhoto')}</span>
        </button>
        <button
          type="button"
          className="btn btn-action"
          disabled={!slot?.assetId}
          onClick={() => {
            if (free) return useAppStore.getState().restoreLayer()
            pushHistory()
            updateSlotTransform(selectedSlotIndex, {
              scale: 1,
              offsetX: 0.5,
              offsetY: 0.5,
              rotation: 0,
            })
          }}
        >
          <ActionIcon kind="reset" />
          <span>{t(free ? 'restorePhoto' : 'resetView')}</span>
        </button>
        <button
          type="button"
          className="btn btn-action"
          disabled={exporting}
          onClick={askExportProject}
        >
          <ActionIcon kind="projectOut" />
          <span>{t('exportProject')}</span>
        </button>
        <button
          type="button"
          className="btn btn-action"
          disabled={exporting}
          onClick={() => importRef.current?.click()}
        >
          <ActionIcon kind="projectIn" />
          <span>{t('importProject')}</span>
        </button>
        <button
          type="button"
          className="btn btn-action"
          disabled={historyLen === 0}
          onClick={onUndo}
          title="Ctrl+Z"
        >
          <ActionIcon kind="undo" />
          <span>{t('undo')}</span>
        </button>
        <button
          type="button"
          className="btn btn-action btn-danger"
          onClick={askClear}
        >
          <ActionIcon kind="clear" />
          <span>{t('clearAll')}</span>
        </button>
        <input
          ref={importRef}
          type="file"
          accept=".zip,application/zip"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void onImportProject(f)
            e.target.value = ''
          }}
        />
      </div>

      <div className="seg seg-compact format-row">
        <button
          type="button"
          className={exportFormat === 'jpeg' ? 'active' : ''}
          onClick={() => setExportFormat('jpeg')}
        >
          {t('jpegHq')}
        </button>
        <button
          type="button"
          className={exportFormat === 'jpeg100' ? 'active' : ''}
          onClick={() => setExportFormat('jpeg100')}
        >
          {t('jpeg100')}
        </button>
        <button
          type="button"
          className={exportFormat === 'png' ? 'active' : ''}
          onClick={() => setExportFormat('png')}
        >
          {t('pngLossless')}
        </button>
      </div>

      {free ? <CanvasDimensions mode={mode} key={page.id} /> : mode.type === 'H' ? (
        <div className="seg seg-compact ig-presets" aria-label="Instagram">
          {(Object.keys(INSTAGRAM_HEIGHTS) as ModeH['ratio'][]).map(ratio => (
            <button type="button" key={ratio} className={mode.ratio === ratio ? 'active' : ''}
              onClick={() => updateMode({ ...mode, ratio })}>{ratio}</button>
          ))}
        </div>
      ) : (
        <div className="seg seg-compact format-row">
          <button
            type="button"
            className={exportSize === '4k' ? 'active' : ''}
            onClick={() => setExportSize('4k')}
          >
            {t('size4k')}
          </button>
          <button
            type="button"
            className={exportSize === '2k' ? 'active' : ''}
            onClick={() => setExportSize('2k')}
          >
            {t('size2k')}
          </button>
          <button
            type="button"
            className={exportSize === 'original' ? 'active' : ''}
            onClick={() => setExportSize('original')}
          >
            {t('sizeOriginal')}
          </button>
        </div>
      )}
      {mode.type === 'H' && (
        <p className="muted export-estimate ig-size">Instagram · 1080 × {INSTAGRAM_HEIGHTS[mode.ratio]} px</p>
      )}
      {!free && mode.type !== 'H' && exportEstimate && (
        <p
          className="muted export-estimate"
          title={t('exportEstimateTip')}
        >
          {t('exportEstimate', {
            w: exportEstimate.width,
            h: exportEstimate.height,
          })}
        </p>
      )}

      <div className="mode-heading">
        <p className="section-title">{t('modeTitle')}</p>
        <button type="button" className={'free-mode-btn' + (free ? ' active' : '')}
          aria-pressed={free} onClick={enterFree} title={t('modeGHint')}>
          <svg viewBox="0 0 24 22" aria-hidden>
            <rect x="3" y="3" width="13" height="14" rx="1.5" transform="rotate(-12 9 10)" fill="currentColor" opacity=".55" />
            <rect x="10" y="6" width="11" height="13" rx="1.5" transform="rotate(14 15 12)" fill="currentColor" />
          </svg>
          {t('modeG')}
        </button>
      </div>
      <div className="mode-switch mode-switch-7">
        {(
          [
            ['A', 'modeA'],
            ['B', 'modeB'],
            ['C', 'modeC'],
            ['D', 'modeD'],
            ['E', 'modeE'],
            ['F', 'modeF'],
            ['H', 'modeH'],
          ] as const
        ).map(([type, key]) => (
          <button
            key={type}
            type="button"
            className={mode.type === type ? 'active' : ''}
            onClick={() => setType(type)}
            title={
              type === 'H' ? 'Instagram' : type === 'C' ? t('xhsFullscreen') :
              type === 'D'
                ? t('modeDHint')
                : type === 'E'
                  ? t('modeEHint')
                  : type === 'F'
                    ? t('modeFHint')
                    : undefined
            }
          >
            <ModeIcon kind={type} />
            <span>{t(key)}</span>
          </button>
        ))}
      </div>

      {(mode.type === 'A' || mode.type === 'H') && <ModeAControls mode={mode} onChange={updateMode} />}
      {mode.type === 'B' && (
        <ModeBControls mode={mode} onChange={updateMode} wallpaper={false} />
      )}
      {mode.type === 'D' && (
        <ModeBControls mode={mode} onChange={updateMode} wallpaper />
      )}
      {mode.type === 'C' && <ModeCControls mode={mode} onChange={updateMode} />}
      {mode.type === 'E' && <ModeEControls mode={mode} onChange={updateMode} />}
      {mode.type === 'F' && <ModeFControls mode={mode} onChange={updateMode} />}

      {free && <FreePresets mode={mode} />}
      <BackgroundColorRow
        color={page.backgroundColor}
        modeDefault={defaultBackgroundForMode(mode)}
        onChange={setPageBackground}
      />

      {free ? <LayerControls slots={page.slots} /> : (
        <p className="section-title">
          {t('currentSlot')} #{selectedSlotIndex + 1}
        </p>
      )}
      {(mode.type === 'A' || mode.type === 'H') && slot && (
        <div className="field">
          <label>
            {t('frameSize')}{' '}
            {Math.round((slot.frameScale ?? FRAME_SCALE_DEFAULT) * 100)}%
          </label>
          <input
            type="range"
            min={FRAME_SCALE_MIN}
            max={FRAME_SCALE_MAX}
            step={0.01}
            value={slot.frameScale ?? FRAME_SCALE_DEFAULT}
            onPointerDown={() => pushHistory()}
            onChange={(e) =>
              updateSlotFrameScale(selectedSlotIndex, Number(e.target.value))
            }
          />
        </div>
      )}
      {slot?.assetId ? (
        <>
          <div className="field">
            <label>
              {t('photoShadow')}{' '}
              {Math.round((slot.shadow ?? SHADOW_DEFAULT) * 100)}%
            </label>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={slot.shadow ?? SHADOW_DEFAULT}
              onPointerDown={() => pushHistory()}
              onChange={(e) =>
                updateSlotShadow(selectedSlotIndex, Number(e.target.value))
              }
            />
          </div>
          <div className="field">
            <label>
              {t('scale')} {slot.transform.scale.toFixed(2)}×
            </label>
            <input
              type="range"
              aria-label={t('scale')}
              min={free ? Math.log(MIN_FREE_SCALE) : 1}
              max={free ? Math.log(MAX_SCALE) : MAX_SCALE}
              step={free ? 0.001 : 0.01}
              value={free ? Math.log(slot.transform.scale) : Math.min(MAX_SCALE, slot.transform.scale)}
              onPointerDown={() => pushHistory()}
              onChange={(e) =>
                updateSlotTransform(selectedSlotIndex, {
                  scale: free ? Math.exp(Number(e.target.value)) : Number(e.target.value),
                })
              }
            />
          </div>
          <div className="field">
            <label>
              {t('rotation')} {Math.round(rotation)}°
            </label>
            <div className="seg seg-compact">
              <button
                type="button"
                onClick={() => {
                  pushHistory()
                  updateSlotTransform(selectedSlotIndex, {
                    rotation: rotation - 90,
                  })
                }}
              >
                {t('rotLeft')}
              </button>
              <button
                type="button"
                onClick={() => {
                  pushHistory()
                  updateSlotTransform(selectedSlotIndex, {
                    rotation: rotation + 90,
                  })
                }}
              >
                {t('rotRight')}
              </button>
              <button
                type="button"
                onClick={() => {
                  pushHistory()
                  updateSlotTransform(selectedSlotIndex, {
                    rotation: rotation + 180,
                  })
                }}
              >
                {t('rot180')}
              </button>
              <button
                type="button"
                onClick={() => {
                  pushHistory()
                  updateSlotTransform(selectedSlotIndex, { rotation: 0 })
                }}
              >
                {t('rotReset')}
              </button>
            </div>
            <input
              type="range"
              aria-label={t('rotation')}
              min={-180}
              max={180}
              step={1}
              value={rotation === 180 ? 180 : ((((rotation + 180) % 360) + 360) % 360) - 180}
              onPointerDown={() => pushHistory()}
              onChange={(e) =>
                updateSlotTransform(selectedSlotIndex, {
                  rotation: Number(e.target.value),
                })
              }
            />
          </div>
        </>
      ) : (
        <p className="muted">{t(free ? 'freeHint' : 'slotHintEmpty')}</p>
      )}

      {free && slot?.assetId && (
        <p className="muted free-tip">{t(slot.free?.crop || slot.free?.sourceRect ? 'cropHint' : 'freeHint')}</p>
      )}

      <div className="panel-footer">
        {canvasLimits && (
          <p className="muted">{t('canvasLimit', { n: canvasLimits.maxSide })}</p>
        )}
        <p className="app-credit">{t('credit')}</p>
        <button
          type="button"
          className="about-me-link"
          onClick={() => setShowAbout(true)}
        >
          {t('aboutMe')}
        </button>
      </div>
    </div>
  )
}

function ModeAControls({
  mode,
  onChange,
}: {
  mode: ModeA | ModeH
  onChange: (m: ModeA | ModeH) => void
}) {
  const t = useT()
  return (
    <div className="mode-controls">
      <div className="field field-inline">
        <label>{t('photoCount')}</label>
        <div className="seg seg-compact">
          {([1, 2, 3, 4] as const).map((n) => (
            <button
              key={n}
              type="button"
              className={mode.count === n ? 'active' : ''}
              onClick={() =>
                onChange({
                  ...mode,
                  count: n,
                  template: n === 4 ? 'grid2' : mode.template,
                })
              }
            >
              {n}
            </button>
          ))}
        </div>
      </div>
      <div className="field field-inline">
        <label>{t('layoutTemplate')}</label>
        <div className="seg seg-compact">
          {(
            [
              ['v', 'tplV'],
              ['h', 'tplH'],
              ['grid2', 'tplGrid'],
            ] as [TemplateA, 'tplV' | 'tplH' | 'tplGrid'][]
          ).map(([tpl, key]) => (
            <button
              key={tpl}
              type="button"
              className={mode.template === tpl ? 'active' : ''}
              disabled={tpl === 'grid2' && mode.count < 3}
              onClick={() => onChange({ ...mode, template: tpl })}
            >
              {t(key)}
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <label>
          {t('whiteMargin')} {(mode.tight ? 0 : mode.margin * 100).toFixed(0)}%
        </label>
        <input
          type="range"
          min={0}
          max={15}
          step={1}
          disabled={mode.tight}
          value={mode.margin * 100}
          onChange={(e) =>
            onChange({ ...mode, margin: Number(e.target.value) / 100 })
          }
        />
      </div>
      <label className="toggle">
        <input
          type="checkbox"
          checked={mode.tight}
          onChange={(e) => onChange({ ...mode, tight: e.target.checked })}
        />
        {t('tightJoin')}
      </label>
    </div>
  )
}

function ModeBControls({
  mode,
  onChange,
  wallpaper,
}: {
  mode: ModeB | ModeD
  onChange: (m: ModeB | ModeD) => void
  wallpaper: boolean
}) {
  const t = useT()
  return (
    <div className="mode-controls">
      <div className="field field-inline">
        <label>{wallpaper ? t('stripCountWp') : t('stripCount16')}</label>
        <div className="seg seg-compact">
          {([1, 2, 3] as const).map((n) => (
            <button
              key={n}
              type="button"
              className={mode.count === n ? 'active' : ''}
              onClick={() => onChange({ ...mode, count: n })}
            >
              {n}
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <label>
          {t('stripGap')} {(mode.tight ? 0 : mode.gap * 100).toFixed(0)}%
          {wallpaper && (
            <span className="field-hint">{t('wallpaperGapHint')}</span>
          )}
        </label>
        <input
          type="range"
          min={0}
          max={wallpaper ? WALLPAPER_GAP_MAX_PCT : 10}
          step={0.5}
          disabled={mode.tight}
          value={mode.gap * 100}
          onChange={(e) =>
            onChange({ ...mode, gap: Number(e.target.value) / 100 })
          }
        />
      </div>
      <label className="toggle">
        <input
          type="checkbox"
          checked={mode.tight}
          onChange={(e) => onChange({ ...mode, tight: e.target.checked })}
        />
        {t('tightJoin')}
      </label>
    </div>
  )
}

function ModeEControls({
  mode,
  onChange,
}: {
  mode: ModeE
  onChange: (m: ModeE) => void
}) {
  const t = useT()
  return (
    <div className="mode-controls">
      <div className="field field-inline">
        <label>{t('canvasRatio')}</label>
        <div className="seg seg-compact">
          {(
            [
              ['3:4', '3:4'],
              ['9:16', '9:16'],
              ['9:19.5', '9:19.5'],
            ] as const
          ).map(([ratio, label]) => (
            <button
              key={ratio}
              type="button"
              className={mode.ratio === ratio ? 'active' : ''}
              onClick={() => onChange({ ...mode, ratio })}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <label>
          {t('frameMargin')} {(mode.tight ? 0 : mode.margin * 100).toFixed(0)}%
        </label>
        <input
          type="range"
          min={0}
          max={20}
          step={1}
          disabled={mode.tight}
          value={mode.margin * 100}
          onChange={(e) =>
            onChange({ ...mode, margin: Number(e.target.value) / 100 })
          }
        />
      </div>
      <label className="toggle">
        <input
          type="checkbox"
          checked={mode.tight}
          onChange={(e) => onChange({ ...mode, tight: e.target.checked })}
        />
        {t('tightJoin')}
      </label>
    </div>
  )
}

function ModeFControls({
  mode,
  onChange,
}: {
  mode: ModeF
  onChange: (m: ModeF) => void
}) {
  const t = useT()
  const maxCount = maxCountForModeF(mode.stripRatio)
  const counts = ([1, 2, 3] as const).filter((n) => n <= maxCount)

  return (
    <div className="mode-controls">
      <div className="field field-inline">
        <label>{t('stripRatioV')}</label>
        <div className="seg seg-compact">
          {(['1:3', '1:4'] as const).map((ratio) => (
            <button
              key={ratio}
              type="button"
              className={mode.stripRatio === ratio ? 'active' : ''}
              onClick={() =>
                onChange({
                  ...mode,
                  stripRatio: ratio,
                  count: clampModeFCount(ratio, mode.count),
                })
              }
            >
              {ratio}
            </button>
          ))}
        </div>
      </div>
      <div className="field field-inline">
        <label>{t('stripCountV')}</label>
        <div className="seg seg-compact">
          {counts.map((n) => (
            <button
              key={n}
              type="button"
              className={mode.count === n ? 'active' : ''}
              onClick={() =>
                onChange({
                  ...mode,
                  count: clampModeFCount(mode.stripRatio, n),
                })
              }
            >
              {n}
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <label>
          {t('stripGap')} {(mode.tight ? 0 : mode.gap * 100).toFixed(0)}%
          <span className="field-hint">{t('wallpaperGapHint')}</span>
        </label>
        <input
          type="range"
          min={0}
          max={WALLPAPER_GAP_MAX_PCT}
          step={0.5}
          disabled={mode.tight}
          value={mode.gap * 100}
          onChange={(e) =>
            onChange({ ...mode, gap: Number(e.target.value) / 100 })
          }
        />
      </div>
      <label className="toggle">
        <input
          type="checkbox"
          checked={mode.tight}
          onChange={(e) => onChange({ ...mode, tight: e.target.checked })}
        />
        {t('tightJoin')}
      </label>
    </div>
  )
}

function BackgroundColorRow({
  color,
  modeDefault,
  onChange,
}: {
  color: string | undefined
  modeDefault: string
  onChange: (c: string | undefined) => void
}) {
  const t = useT()
  const effective = (color?.trim() || modeDefault).toLowerCase()
  const isWhite = effective === '#ffffff' || effective === '#fff'
  const isBlack = effective === '#000000' || effective === '#000'
  const pickerValue = /^#[0-9a-fA-F]{6}$/.test(color ?? '')
    ? (color as string)
    : isWhite
      ? '#ffffff'
      : isBlack
        ? '#000000'
        : color && /^#[0-9a-fA-F]{3,8}$/.test(color)
          ? color
          : modeDefault

  return (
    <div className="field field-inline bg-color-row">
      <label>{t('bgColor')}</label>
      <div className="seg seg-compact bg-color-seg">
        <button
          type="button"
          className={isWhite ? 'active' : ''}
          onClick={() => onChange('#FFFFFF')}
        >
          {t('bgWhite')}
        </button>
        <button
          type="button"
          className={isBlack ? 'active' : ''}
          onClick={() => onChange('#000000')}
        >
          {t('bgBlack')}
        </button>
        <label className="bg-color-picker-wrap" title={t('bgCustom')}>
          <input
            type="color"
            value={pickerValue.length === 7 ? pickerValue : '#808080'}
            onChange={(e) => onChange(e.target.value)}
            aria-label={t('bgCustom')}
          />
        </label>
      </div>
    </div>
  )
}

function ModeCControls({
  mode,
  onChange,
}: {
  mode: ModeC
  onChange: (m: ModeC) => void
}) {
  const t = useT()
  return (
    <div className="mode-controls">
      <div className="field">
        <label>
          {t('canvasRatio')}
          <span className="field-hint">{t('xhsFullscreen')}</span>
          {mode.ratio === '9:19.5' && <span className="field-hint">{t('fullscreenRatioHint')}</span>}
        </label>
        <div className="seg seg-compact">
          <button
            type="button"
            className={mode.ratio === '9:16' ? 'active' : ''}
            onClick={() => onChange({ ...mode, ratio: '9:16' })}
            title={t('ratioXhsFullscreen')}
          >
            9:16
          </button>
          <button
            type="button"
            className={mode.ratio === '9:19.5' ? 'active' : ''}
            onClick={() => onChange({ ...mode, ratio: '9:19.5' })}
            title={t('ratioPhoneWallpaper')}
          >
            9:19.5
          </button>
          <button
            type="button"
            className={mode.ratio === 'custom' ? 'active' : ''}
            onClick={() => onChange({ ...mode, ratio: 'custom' })}
          >
            {t('custom')}
          </button>
        </div>
      </div>
      {mode.ratio === 'custom' && (
        <div className="row">
          <div className="field" style={{ flex: 1 }}>
            <label>{t('width')}</label>
            <input
              type="number"
              min={1}
              step={0.1}
              value={mode.customW}
              onChange={(e) =>
                onChange({ ...mode, customW: Number(e.target.value) || 1 })
              }
            />
          </div>
          <span>:</span>
          <div className="field" style={{ flex: 1 }}>
            <label>{t('height')}</label>
            <input
              type="number"
              min={1}
              step={0.1}
              value={mode.customH}
              onChange={(e) =>
                onChange({ ...mode, customH: Number(e.target.value) || 1 })
              }
            />
          </div>
        </div>
      )}
    </div>
  )
}
