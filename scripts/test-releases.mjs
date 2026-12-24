import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { releaseTools } from './release-core.mjs'
import { releaseNotes } from './release-notes.mjs'
import { readFileSync } from 'node:fs'

const { serialise, blobId, append, publish, next } = releaseTools()
test('release summaries describe every changed field in the correct device and language',()=>{
  const edits=[
    ['size','界面字号',15,14,'px'],['tracking','文字间距',0.04,0.05,'em'],
    ['title','标题字号',26,28,'px'],['titleSpacing','中文标题字距',0.12,0.14,'em'],
    ['libraryGap','素材库行距',16,14,'px'],['panelGap','参数栏行距',12,13,'px'],
    ['actionPadding','操作按钮上下留白',8,5.5,'px'],['modePadding','模式按钮上下留白',9,7,'px'],
    ['lineHeight','多行文字行高',1.55,1.6,'倍'],
  ].map(([key,title,from,to,unit])=>({area:'desktop',key,title,from,to,unit}))
  const {note,noteEn}=releaseNotes(edits)
  for(const {title} of edits) assert.ok(note.includes(title.replace('上下留白','')))
  assert.match(note,/操作按钮和模式按钮的上下留白分别减至 5.5 px 和 7 px/)
  assert.match(note,/参数栏行距增至 13 px/)
  assert.match(noteEn,/increased settings panel row spacing to 13 px/i)
  assert.match(noteEn,/5.5 px on action buttons and 7 px on mode buttons/)
  assert.match(noteEn,/line height to 1.6×/)
  assert.doesNotMatch(noteEn,/Mobile|theme|undefined|[\u3400-\u9fff]/i)
  assert.doesNotMatch(note,/手机|主题|undefined/)
})
test('all interface settings have localized descriptions, including fonts and colors',()=>{
  const config=JSON.parse(readFileSync(new URL('../ui.json',import.meta.url),'utf8'))
  const areas={desktop:'Desktop',phone:'Mobile',dark:'Dark theme',light:'Light theme'}
  for(const [area,data] of Object.entries(config)){
    for(const [key,to] of Object.entries(data)){
      const {note,noteEn}=releaseNotes([{area,key,title:'选项',fontName:'设计室字体',from:0,to}])
      assert.ok(note.includes('选项')&&noteEn.startsWith(areas[area]+'\n'),key)
      assert.ok(noteEn.includes(key==='font'?'Stitcher Han':String(to)),key)
      assert.doesNotMatch(noteEn,/undefined|[\u3400-\u9fff]/)
    }
  }
  const restore=releaseNotes([],'app','1.3')
  for(const value of Object.values(restore))assert.match(value,/V1\.3/)
})

const sha = text => createHash('sha1').update('blob ' + Buffer.byteLength(text) + '\0' + text).digest('hex')
const initial = {
  schema:1, ...Object.fromEntries(['app','ui'].map(kind=>[kind,['1.0','0.9'].map(version=>({
    version, date:'2026-01-01', note:'登记', blob:sha(kind+version),
  }))])),
}
function server(options={}) {
  const writes = []
  const call = async (path, method, body) => {
    if (method) writes.push({path,method,body})
    switch(path) {
      case '/commits?sha=main&per_page=1':
        return [{sha:'parent', commit:{tree:{sha:'root'}}}]
      case '/git/trees/root':
        return {tree:['index.html','ui.json','releases.json'].map((path,i)=>({
          path, type:'blob', sha:options.changed===path?'new':[initial.app[0].blob,initial.ui[0].blob,sha(serialise(initial))][i],
        }))}
      case '/git/trees':
        return {sha:'new-tree', tree:body.tree.map(row=>({
          path:row.path, sha:options.corrupt?'corrupt':row.sha||sha(row.content),
        }))}
      case '/git/commits':
        assert.deepEqual(body.parents,['parent'])
        assert.equal(body.tree,'new-tree')
        return {sha:'release'}
      case '/git/refs/heads/main':
        assert.deepEqual(body,{sha:'release', force:false})
        if(options.race) throw Error('conflict')
        return {object:{sha:'release'}}
      default: throw Error(path)
    }
  }
  return {call,writes}
}
const edit={kind:'ui', text:'{"title":"拼图圣手"}\n', note:'中文名称'}
test('release IDs advance independently and hashes match Git UTF-8 byte lengths',async()=>{
  assert.equal(next('1.9'),'1.10')
  assert.equal(await blobId(edit.text),sha(edit.text))
  assert.throws(()=>append(initial,'ui',initial.ui[0].blob,'重复'))
  const {call,writes}=server()
  const {book}=await publish(call,initial,edit)
  assert.equal(book.ui[0].version,'1.1')
  assert.deepEqual(book.ui.slice(1),initial.ui)
  assert.equal(book.ui[0].blob,sha(edit.text))
  assert.deepEqual(book.app,initial.app)
  assert.deepEqual(writes.map(x=>x.method),['POST','POST','PATCH'])
  const {tree,base_tree}=writes[0].body
  assert.equal(base_tree,'root')
  assert.deepEqual(tree.map(e=>e.path),['ui.json','releases.json'])
  assert.deepEqual(JSON.parse(tree[1].content),book)
})
test('edited Chinese and English notes are stored and committed together without changing old records',async()=>{
  const {call,writes}=server()
  const note='电脑端\n调整标题字号。',noteEn='Desktop\nAdjusted the title size.'
  const {book}=await publish(call,initial,{...edit,note,noteEn})
  assert.equal(book.ui[0].note,note)
  assert.equal(book.ui[0].noteEn,noteEn)
  assert.equal(book.ui[1].noteEn,undefined)
  assert.deepEqual(JSON.parse(writes[0].body.tree[1].content),book)
  assert.ok(writes[1].body.message.includes(note+'\n\n'+noteEn))
  assert.equal(writes[0].body.tree[0].content,edit.text)
})
test('restoring either stream adds a record without rewriting existing versions',async()=>{
  for(const kind of ['ui','app']){
    const {call,writes}=server()
    const {book}=await publish(call,initial,{kind,source:'0.9',note:'恢复',text:'ui0.9'})
    assert.deepEqual(book[kind].slice(1),initial[kind])
    assert.equal(book[kind][0].from,'0.9')
    assert.equal(book[kind][0].blob,initial[kind][1].blob)
    const file=writes[0].body.tree[0]
    if(kind==='app'){
      assert.equal(file.sha,initial.app[1].blob)
      assert.equal(file.path,'index.html')
      assert.equal(file.content,undefined)
      assert.deepEqual(book.ui,initial.ui)
    } else assert.deepEqual(book.app,initial.app)
  }
  const {call,writes}=server()
  await assert.rejects(publish(call,initial,{kind:'app',source:'8.8'}))
  assert.equal(writes.length,0)
})
test('stale files, mismatched trees and concurrent updates cannot overwrite main',async()=>{
  for(const changed of ['index.html','ui.json','releases.json']){
    const {call,writes}=server({changed})
    await assert.rejects(publish(call,initial,edit),/线上版本已变化/)
    assert.equal(writes.length,0)
  }
  const broken=server({corrupt:true})
  await assert.rejects(publish(broken.call,initial,edit),/核对失败/)
  assert.equal(broken.writes.length,1)
  const race=server({race:true})
  await assert.rejects(publish(race.call,initial,edit),/conflict/)
  assert.equal(race.writes.length,3)
})
