import { getActivePage, useAppStore } from '../store/appStore'
import { t } from '../i18n/messages'
import type { Asset } from '../types'
import type { Point } from '../core/freeform'
import { disposeAsset, loadAssetFromFile } from './loadAsset'

export async function importPhotos(files: FileList | File[], at?: Point) {
  const state = useAppStore.getState()
  if (state.exportDialog) return
  const list = [...files].filter(f => f.size > 0)
  if (!list.length) return state.showToast(t(state.locale, 'noFiles'))
  const loaded: Asset[] = []
  const failures: string[] = []
  let cancelled = false
  try {
    for (const [i, file] of list.entries()) {
      state.setExportDialog({
        type: 'importing',
        message: t(state.locale, 'importProgress', { n: i + 1, total: list.length }),
        onCancel: () => { cancelled = true },
      })
      const result = await loadAssetFromFile(file)
      if (result.ok) loaded.push(result.asset)
      else failures.push(result.fileName)
      if (cancelled) {
        loaded.forEach(disposeAsset)
        return
      }
    }
    const free = getActivePage()?.mode.type === 'G'
    if (loaded.length) {
      state.addAssets(loaded)
      state.placeAssets(loaded.map(a => a.id), at)
      if (free) state.setMobileSheet('none')
    }
    state.showToast(failures.length
      ? t(state.locale, 'importFailures', { n: loaded.length, failed: failures.length, name: failures[0] })
      : t(state.locale, free ? 'freeImported' : 'imported', { n: loaded.length }))
  } finally {
    state.setExportDialog(null)
  }
}
