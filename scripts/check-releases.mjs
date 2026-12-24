import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { releaseTools } from './release-core.mjs'

const { validate, blobId, serialise } = releaseTools()
const text = await readFile('releases.json','utf8')
const book = validate(JSON.parse(text))
assert.equal(text, serialise(book), '发布记录格式不一致')
for (const [kind, file] of [['ui','ui.json'],['app','index.html']]) {
  const [latest,...history] = book[kind]
  assert.equal(await blobId(await readFile(file,'utf8')),latest.blob, file+' 未登记，请检查发布版本')
  for (const item of history) {
    execFileSync('git',['cat-file','-e',item.blob+'^{blob}'])
  }
  console.log(kind+' V'+latest.version+' · '+(history.length+1)+' versions verified')
}
