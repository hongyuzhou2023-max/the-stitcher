// The developer UI is shipped as a sealed, self-contained document.
// Never include GitHub credentials in the source, the link or the build.
import { releaseTools } from './release-core.mjs'
import { releaseNotes } from './release-notes.mjs'
import { studioAccess } from './studio-access.mjs'
import { embeddedHanCss } from './inline-han.mjs'
import { randomBytes, webcrypto } from 'node:crypto'
import fs from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('../', import.meta.url)))
const keyfile = '.local-studio/preview-key.local'
const file = 'studio/index.html'
const read = name => fs.readFile(name,'utf8')
const exists = name => fs.access(name).then(()=>true,()=>false)
const first = !await exists(file)
if (first && !await exists(keyfile)) {
  await fs.writeFile(keyfile, randomBytes(32).toString('base64url'), { flag:'wx', mode:0o600 })
}
const raw = (await read(keyfile)).trim()
const key = await webcrypto.subtle.importKey('raw', Buffer.from(raw,'base64url'), 'AES-GCM', false, ['encrypt','decrypt'])
const link = 'https://hongyuzhou2023-max.github.io/the-stitcher/studio/#' + raw
if (!first) {
  const sealed = (await read(file)).match(/const payload='([A-Za-z0-9+/=]+)'/)[1]
  const buf = Buffer.from(sealed,'base64')
  const restored = await webcrypto.subtle.decrypt({ name:'AES-GCM', iv:buf.subarray(0,12) }, key, buf.subarray(12))
  if (process.argv.includes('--recover')) {
    await fs.writeFile('.local-studio/recovered.html', Buffer.from(restored), {flag:'wx'})
    process.exit(0)
  }
}
const template = await read('.local-studio/editor.html')
const defaultTheme = await read('.local-studio/default.json')
const js = (await read('.local-studio/editor.js')).replace('__FACTORY__',()=>JSON.stringify(JSON.parse(defaultTheme)))
  .replace('__RELEASE_TOOLS__',()=>releaseTools.toString())
  .replace('__RELEASE_NOTES__',()=>releaseNotes.toString())
  .replace('__STUDIO_ACCESS__',()=>studioAccess.toString())

const editor = template.replace('__EDITOR_JS__',()=>js)
const iv = randomBytes(12)
const sealed = await webcrypto.subtle.encrypt({ name:'AES-GCM', iv }, key, Buffer.from(editor))
const data = Buffer.concat([iv,Buffer.from(sealed)]).toString('base64')
await fs.mkdir('studio', {recursive:true})
await fs.writeFile(file, `<!doctype html>
<html lang="zh-CN"><head>
<meta charset="utf-8"><meta name="referrer" content="no-referrer">
<meta name="robots" content="noindex,nofollow,noarchive">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; connect-src 'self' https://api.github.com; style-src 'unsafe-inline'; font-src data:; script-src 'unsafe-inline'; img-src 'self' blob: data:; frame-src 'self' about:; base-uri 'none'; form-action 'none'">
<title>The Stitcher</title>
<style id="han-font">${embeddedHanCss}</style>
<style>body.locked{background:#10141c;color:#cee0ed;font:15px var(--studio-font);display:grid;place-items:center;height:100dvh;margin:0}a{color:#acd9ee}</style>
</head><body class="locked"><main><p id="msg">正在检查设计室入口…</p><a href="../">打开拼图圣手 ↗</a></main>
<script>
window.addEventListener("load",async()=>{
  const payload='${data}'
  const text=document.querySelector('#msg')
  const fragment=location.hash.slice(1)
  if(window.top!==window||fragment.length!==43){text.textContent='设计室需要完整的私人网址。';return}
  try{
    const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))
    const key=await crypto.subtle.importKey('raw',bytes(fragment.replaceAll('-','+').replaceAll('_','/')), 'AES-GCM',false,['decrypt'])
    const buf=bytes(payload)
    const editor=await crypto.subtle.decrypt({name:'AES-GCM',iv:buf.slice(0,12)},key,buf.slice(12))
    const font=document.getElementById('han-font').outerHTML
    document.open()
    document.write(new TextDecoder().decode(editor).replace('</head>',()=>font+'</head>'))
    document.close()
  } catch {text.textContent='无法打开此入口，请检查完整网址并使用 HTTPS。'}
},{once:true})
</script></body></html>`)
await fs.writeFile('设计室私人入口.html', `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>拼图圣手 · 设计室私人网址</title>
<style>${embeddedHanCss}</style>
<style>body{margin:0;background:#10141c;color:#e4edfa;display:grid;place-items:center;min-height:100vh;font:16px/1.7 var(--studio-font)}main{width:min(540px,85vw)}input{box-sizing:border-box;width:100%;padding:14px;color:#d8e3eb;border:1px solid #414758;background:#19202d;border-radius:10px;margin-bottom:20px}a,button{display:inline-block;font:inherit;text-decoration:none;padding:10px 18px;background:#a6d5ec;color:#14202d;border-radius:10px;border:0;cursor:pointer}button{background:#2d3544;color:white}</style></head>
<body><main><h1>拼图圣手 · 设计室</h1><p>这是你的私人在线网址。在任意电脑打开并收藏完整地址即可。请勿公开转发。</p>
<input readonly value="${link}" onclick="this.select()">
<a href="${link}" rel="noreferrer">打开设计室 ↗</a> <button onclick="copyLink(this)">复制私人网址</button>
<script>async function copyLink(button){const address=document.querySelector('input');address.select();try{await navigator.clipboard.writeText(address.value);button.textContent='已复制'}catch{button.textContent='按 Ctrl+C 复制'}}</script></main></body></html>`)
console.log('Studio page built. Private bookmark saved outside version control.')
