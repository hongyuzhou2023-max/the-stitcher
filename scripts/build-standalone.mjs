/**
 * 打包为单个可双击打开的 index.html（IIFE，无 ES module，兼容 file://）
 */
import { execFileSync } from 'node:child_process'
import { parseArgs } from 'node:util'
import { releaseTools } from './release-core.mjs'
import { embeddedHanCss } from './inline-han.mjs'
import * as esbuild from 'esbuild'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
const outHtml = path.join(root, 'index.html')
const bookPath = path.join(root, 'releases.json')
const release = releaseTools()
const working = release.validate(JSON.parse(fs.readFileSync(bookPath, 'utf8')))
const registering = process.argv[2] === '--release'
const { values, positionals } = parseArgs({
  args: registering ? process.argv.slice(3) : [],
  allowPositionals: true,
  options: {'note-en': {type:'string'}, 'ui-note': {type:'string'}, 'ui-note-en': {type:'string'}},
})
const note = positionals.join(' ').trim()
const uiNote = values['ui-note']?.trim()
let previous = working
if (registering) {
  if (!note) throw Error('请写明本次发布内容。')
  // Rebuilding a pending release must not consume another version number.
  const git = (...args) => execFileSync('git', args, {cwd:root,encoding:'utf8'})
  if (git('ls-tree','HEAD','releases.json').trim()) {
    previous = release.validate(JSON.parse(git('show','HEAD:releases.json')))
  } else {
    // The first release seeds the ledger from the last deployed program.
    const current = git('rev-parse','HEAD:index.html').trim()
    const pos = working.app.findIndex(item => item.blob === current)
    if (pos < 0) throw Error('请先登记现有程序版本。')
    previous = {...working, app:working.app.slice(pos)}
  }
  const uiBlob = await release.blobId(fs.readFileSync(path.join(root,'ui.json'),'utf8'))
  if (uiBlob !== previous.ui[0].blob) {
    if (!uiNote || git('rev-parse','HEAD:ui.json').trim() !== previous.ui[0].blob) {
      throw Error('界面设置与已发布记录不同，请先同步设计室。')
    }
    previous = release.append(previous, 'ui', uiBlob, uiNote, {noteEn:values['ui-note-en']?.trim()})
    console.log('登记界面版本 V' + previous.ui[0].version + ' · ' + uiNote)
  }
}
const version = registering ? release.next(previous.app[0].version) : working.app[0].version

const cssInjectPlugin = {
  name: 'css-inject',
  setup(build) {
    build.onLoad({ filter: /\.css$/ }, async (args) => {
      const css = (await fs.promises.readFile(args.path, 'utf8'))
        .replace(/font-size:\s*([\d.]+)px/g, 'font-size: calc($1px * var(--ui-scale, 1))')
      return {
        contents: `
          (() => {
            const style = document.createElement('style');
            style.textContent = ${JSON.stringify(css)};
            document.head.appendChild(style);
          })();
        `,
        loader: 'js',
      }
    })
  },
}

const result = await esbuild.build({
  absWorkingDir: root,
  entryPoints: [path.join(root, 'src/main.tsx')],
  bundle: true,
  write: false,
  format: 'iife',
  platform: 'browser',
  target: ['es2018'],
  jsx: 'automatic',
  minify: true,
  legalComments: 'none',
  define: {
    'process.env.NODE_ENV': '"production"',
  },
  loader: {
    '.png': 'dataurl',
    '.jpg': 'dataurl',
    '.jpeg': 'dataurl',
    '.gif': 'dataurl',
    '.svg': 'dataurl',
    '.webp': 'dataurl',
  },
  plugins: [cssInjectPlugin],
  logLevel: 'info',
})

const js = result.outputFiles[0]?.text
if (!js) {
  console.error('打包失败：未生成 JS')
  process.exit(1)
}

const html = `<!doctype html>
<html lang="zh-CN" data-app-version="${version}">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />
<title>拼图圣手 The Stitcher</title>
<style>
  ${embeddedHanCss}
  html,body,#root{margin:0;height:100%;background:#0e0f12;color:#e8eaed}
  html[data-theme="light"],html[data-theme="light"] body,html[data-theme="light"] #root{background:#edf3f5;color:#1f2f38}
</style>
<script>
try{var __t=localStorage.getItem('stitcher_theme_v1');if(__t==='light'||__t==='dark')document.documentElement.setAttribute('data-theme',__t)}catch(e){}
</script>
</head>
<body>
<div id="root"></div>
<script>
${js}
</script>
</body>
</html>
`

await fs.promises.writeFile(outHtml, html, 'utf8')
if (registering) {
  const updated = release.append(previous,'app',await release.blobId(html),note,{noteEn:values['note-en']?.trim()})
  await fs.promises.writeFile(bookPath, release.serialise(updated), 'utf8')
  console.log('登记功能版本 V' + version + ' · ' + note)
}
const sizeMb = (Buffer.byteLength(html, 'utf8') / (1024 * 1024)).toFixed(2)
console.log(`已生成可双击打开的文件: ${outHtml} (${sizeMb} MB)`)
