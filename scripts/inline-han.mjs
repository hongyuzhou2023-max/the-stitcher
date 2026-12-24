import { readFile } from 'node:fs/promises'

// The app, private studio and bookmark must also work without a font server.
const css = await readFile(new URL('../src/styles/han.css', import.meta.url), 'utf8')
const data = await readFile(new URL('../src/fonts/stitcher-han.woff2', import.meta.url))
export const embeddedHanCss = css.replace('../fonts/stitcher-han.woff2',
  'data:font/woff2;base64,' + data.toString('base64'))
