import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'

// Exercise the actual TypeScript geometry without a browser or a second test build on disk.
const { outputFiles } = await build({
  stdin: {
    resolveDir: process.cwd(),
    contents: [
      './src/types', './src/core/layouts', './src/core/freeform',
      './src/core/exportSize', './src/image/preview', './src/core/crop', './src/core/renderCollage',
    ].map(path => 'export * from "' + path + '"').join('\n'),
  },
  bundle: true, write: false, format: 'esm',
})
const app = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'))
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, a + ' ≠ ' + b)
const asset = id => ({ id: String(id), width: 6000, height: 4000, thumb: { width: 72, height: 48 } })

test('all templates detach with the original frame, crop and shadow', () => {
  for (const key of 'ABCDEFH') {
    const mode = app['defaultMode' + key]()
    const layout = app.computeLayout(mode)
    const slots = layout.slots.map((_, i) => ({
      assetId: String(i), shadow: 0.4, frameScale: 0.7,
      transform: { scale: 1.7, offsetX: 0.25, offsetY: 0.6, rotation: 33 },
    }))
    const page = { mode, slots }
    const free = app.freeCanvas(layout.aspectW / layout.aspectH)
    const before = app.resolveDrawSlots(page, layout)
    const layers = app.detachSlots(page, before, free)
    assert.equal(slots.length, layers.length)
    layers.forEach((layer, i) => {
      const rect = app.freeRect(free, layer)
      for (const axis of ['x', 'y', 'w', 'h']) near(rect[axis], before[i][axis])
      assert.deepEqual(layer.free.crop, slots[i].transform)
      assert.equal(layer.shadow, slots[i].shadow)
    })
  }
})

test('Instagram presets have fixed output dimensions and matching preview ratios', () => {
  for (const [ratio, height] of [['4:5', 1350], ['3:4', 1440], ['1:1', 1080], ['1.91:1', 566]]) {
    const mode = { ...app.defaultModeH(), ratio }
    const layout = app.computeLayout(mode)
    near(layout.aspectW / layout.aspectH, 1080 / height)
    assert.deepEqual(layout.slots, [app.WHOLE])
    for (const preset of ['original', '2k', '4k']) {
      const page = { mode, slots: [{ assetId: '1', transform: app.DEFAULT_TRANSFORM }] }
      const out = app.resolveExportSize(page, layout, new Map([['1', asset(1)]]), preset)
      assert.deepEqual(out, { width: 1080, height })
    }
  }
  const xhs = app.computeLayout(app.defaultModeC())
  near(xhs.aspectW / xhs.aspectH, 9 / 16)
  const bars = app.computeLayout(app.defaultModeD())
  near(bars.aspectW / bars.aspectH, 3 / 4)
})

test('a crop keeps the remaining pixels fixed, rotates with its layer and can be reversed', () => {
  const mode = app.freeCanvas(0.75)
  const photo = asset(1)
  const layer = app.newLayer(photo)
  layer.shadow = 0.3
  layer.transform.rotation = 90
  const original = app.freeRect(mode, layer)
  const crop = { x: 0, y: 0, w: 0.5, h: 1 }
  const result = app.cropLayer(mode, layer, photo, crop)
  const rect = app.freeRect(mode, result)
  near(rect.h, original.h)
  near(rect.w, original.w / 2)
  near(result.transform.offsetX, 0.5)
  near(result.transform.offsetY, 0.5 - original.w * 0.25 * 0.75)
  assert.equal(result.shadow, layer.shadow)
  assert.deepEqual(app.initialCrop(result, photo), crop)
  near(app.requiredEdge({ slot: result, rect, asset: photo }, mode.width, mode.height), original.w * mode.width)
  const restored = app.cropLayer(mode, result, photo, app.WHOLE)
  for (const key of Object.keys(layer.transform)) near(restored.transform[key], layer.transform[key])
  assert.equal(layer.free.sourceRect, undefined)
})

test('rotated template pixels keep their magnification when cropped again', () => {
  const photo = asset(1)
  const mode = app.freeCanvas(1)
  const layer = app.newLayer(photo)
  layer.free = { aspect: 2 / 3, crop: { ...app.DEFAULT_TRANSFORM, scale: 2, rotation: 90 } }
  const crop = { x: 0.25, y: 0.25, w: 0.5, h: 0.5 }
  const updated = app.cropLayer(mode, layer, photo, crop)
  const rect = app.freeRect(mode, updated)
  near(updated.transform.rotation, 90)
  near(updated.transform.offsetX, 0.5)
  near(updated.transform.offsetY, 0.5)
  near(rect.w, 0.66)
  near(rect.h, 0.44)
})

test('crop handles stay in the image and preserve a template framing', () => {
  const photo = asset(1)
  const layer = app.newLayer(photo)
  layer.free = { aspect: 0.75, crop: { ...app.DEFAULT_TRANSFORM, scale: 2, offsetX: 1 } }
  const rect = app.initialCrop(layer, photo)
  assert.deepEqual(rect, { x: 0.75, y: 0.25, w: 0.25, h: 0.5 })
  const moved = app.dragCrop(rect, 'move', -1, 1, 0.1, 0.1)
  assert.deepEqual(moved, { x: 0, y: 0.5, w: 0.25, h: 0.5 })
  const resized = app.dragCrop(moved, 'ne', -2, -2, 0.1, 0.1)
  assert.deepEqual(resized, { x: 0, y: 0, w: 0.1, h: 1 })
})

test('large batches keep all photos, preserve aspect, and use the selected output size', () => {
  const mode = { type: 'G', width: 2300, height: 1400 }
  const photos = Array.from({ length: 500 }, (_, i) => asset(i))
  const slots = app.arrangeLayers(mode, photos.map(app.newLayer))
  assert.equal(slots.length, photos.length)
  for (const layer of slots) {
    const r = app.freeRect(mode, layer)
    near(r.w * mode.width / (r.h * mode.height), 1.5)
    assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= 1 && r.y + r.h <= 1)
  }
  const layout = app.computeLayout(mode, '#395868')
  assert.equal(layout.background, '#395868')
  slots[0].transform.scale = 0.005
  for (const preset of ['original', '4k', '2k']) {
    assert.deepEqual(app.resolveExportSize({ mode, slots }, layout, new Map(), preset),
      { width: mode.width, height: mode.height })
  }
})

test('rotated layers pick in stacking order, without blocking the corners', () => {
  const mode = app.freeCanvas(1)
  const bottom = app.newLayer(asset(1))
  const top = app.newLayer(asset(2))
  top.transform.rotation = 90
  const page = { mode, slots: [bottom, top] }
  assert.equal(app.pickLayer(page, { x: 0.5, y: 0.5 }), 1)
  assert.equal(app.pickLayer(page, { x: 0.78, y: 0.5 }), 0)
  assert.equal(app.pickLayer(page, { x: 0.9, y: 0.9 }), -1)
})

test('pinch, rotation and zoom preserve the focal point in canvas pixels', () => {
  const start = { ...app.DEFAULT_TRANSFORM }
  const moved = app.transformAround(start, { x: 300, y: 100 }, { x: 500, y: 400 },
    2, Math.PI / 2, 800, 600)
  near(moved.offsetX, 100 / 800)
  near(moved.offsetY, 600 / 600)
  near(moved.rotation, 90)
  near(moved.scale, 2)
})

test('hundreds of high-resolution layers share a fixed preview budget; hidden layers do not decode', () => {
  const mode = app.freeCanvas(0.75)
  const photos = Array.from({ length: 250 }, (_, i) => asset(i))
  const assets = new Map(photos.map(a => [a.id, a]))
  const slots = photos.map(app.newLayer)
  slots[0].transform.offsetX = -3
  const plan = app.planPreviews({ mode, slots }, app.computeLayout(mode), assets, 1536, 2048, 1)
  assert.equal(plan.size, 249)
  assert.equal(plan.has(photos[0]), false)
  let pixels = 0
  for (const [photo, edge] of plan) pixels += edge * Math.round(edge * photo.height / photo.width)
  assert.ok(pixels <= 18 * 1024 * 1024)
})
