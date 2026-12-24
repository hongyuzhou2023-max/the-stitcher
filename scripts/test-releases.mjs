import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { releaseTools } from './release-core.mjs'

const { serialise, blobId, append, publish, next } = releaseTools()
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
