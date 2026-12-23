import { useEffect, type RefObject } from 'react'
import { getActivePage, useAppStore } from '../store/appStore'
import { clampScale, pickLayer, transformAround, type Point } from '../core/freeform'
import type { Transform } from '../types'

function line(a: Point, b: Point) {
  return {
    distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
    angle: Math.atan2(b.y - a.y, b.x - a.x),
    center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
  }
}

export function useFreeGestures(ref: RefObject<HTMLDivElement | null>, pageId?: string) {
  useEffect(() => {
    const frame = ref.current
    if (!frame || !pageId) return
    const pointers = new Map<number, Point>()
    const state = useAppStore.getState
    let index = -1
    let initial: Transform | undefined
    let origin: Point[] = []
    let handle: string | undefined
    let changed = false
    let wheelUntil = 0
    let wheelIndex = -1

    const point = (e: MouseEvent) => {
      const bounds = frame.getBoundingClientRect()
      return { x: e.clientX - bounds.left, y: e.clientY - bounds.top }
    }
    const hit = (p: Point) => {
      const page = getActivePage()
      return page ? pickLayer(page, { x: p.x / frame.clientWidth, y: p.y / frame.clientHeight }) : -1
    }
    const begin = () => {
      origin = [...pointers.values()]
      initial = getActivePage()?.slots[index]?.transform
    }
    const down = (e: PointerEvent) => {
      if (e.button !== 0 || pointers.size >= 2 || (e.target as HTMLElement).closest('button')) return
      const p = point(e)
      if (!pointers.size) {
        handle = (e.target as HTMLElement).closest<HTMLElement>('[data-handle]')?.dataset.handle
        index = handle ? state().selectedSlotIndex : hit(p)
        state().setSelectedSlot(index)
        changed = false
      }
      pointers.set(e.pointerId, p)
      frame.setPointerCapture(e.pointerId)
      if (pointers.size === 2) {
        handle = undefined
        const [a, b] = [...pointers.values()]
        if (index < 0) {
          index = hit(line(a, b).center)
          state().setSelectedSlot(index)
        }
      }
      begin()
    }
    const move = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId)) return
      pointers.set(e.pointerId, point(e))
      if (!initial || index < 0) return
      const [a, b] = [...pointers.values()]
      const w = frame.clientWidth
      const h = frame.clientHeight
      let next: Partial<Transform>
      if (b) {
        const from = line(origin[0], origin[1])
        const to = line(a, b)
        next = transformAround(initial, from.center, to.center,
          to.distance / from.distance, to.angle - from.angle, w, h)
      } else if (handle) {
        const center = { x: initial.offsetX * w, y: initial.offsetY * h }
        const start = line(center, origin[0])
        const dest = line(center, a)
        next = handle === 'scale'
          ? { scale: clampScale(initial.scale * dest.distance / start.distance) }
          : { rotation: initial.rotation + (dest.angle - start.angle) * 180 / Math.PI }
      } else {
        next = {
          offsetX: initial.offsetX + (a.x - origin[0].x) / w,
          offsetY: initial.offsetY + (a.y - origin[0].y) / h,
        }
      }
      if (!changed) {
        state().pushHistory()
        changed = true
      }
      state().updateSlotTransform(index, next)
    }
    const up = (e: PointerEvent) => {
      if (!pointers.delete(e.pointerId)) return
      if (frame.hasPointerCapture(e.pointerId)) frame.releasePointerCapture(e.pointerId)
      if (pointers.size) begin()
      else initial = undefined
    }
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      const p = point(e)
      const target = hit(p)
      const start = getActivePage()?.slots[target]?.transform
      if (!start) return
      state().setSelectedSlot(target)
      if (target !== wheelIndex || Date.now() > wheelUntil) state().pushHistory()
      wheelIndex = target
      wheelUntil = Date.now() + 350
      const dy = e.deltaY * (e.deltaMode === 1 ? 16 : 1)
      state().updateSlotTransform(target, transformAround(start, p, p,
        Math.exp(-Math.max(-150, Math.min(150, dy)) / 600), 0,
        frame.clientWidth, frame.clientHeight))
    }
    frame.addEventListener('pointerdown', down)
    frame.addEventListener('pointermove', move)
    frame.addEventListener('pointerup', up)
    frame.addEventListener('pointercancel', up)
    frame.addEventListener('lostpointercapture', up)
    frame.addEventListener('wheel', wheel, { passive: false })
    return () => {
      frame.removeEventListener('pointerdown', down)
      frame.removeEventListener('pointermove', move)
      frame.removeEventListener('pointerup', up)
      frame.removeEventListener('pointercancel', up)
      frame.removeEventListener('lostpointercapture', up)
      frame.removeEventListener('wheel', wheel)
    }
  }, [ref, pageId])
}
