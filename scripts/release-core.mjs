// Shared by the standalone build and the sealed studio. No credentials here.
export function releaseTools() {
  const serialise = data => JSON.stringify(data, null, 2) + '\n'
  const id = /^[a-f0-9]{40}$/
  const conflict = '线上版本已变化。请存草稿后刷新，避免覆盖其他修改。'
  const next = version => {
    const [major, minor] = version.split('.')
    return major + '.' + (Number(minor) + 1)
  }
  // Identify the exact file Git stores, including the UTF-8 byte count.
  async function blobId(text) {
    const encoder = new TextEncoder()
    const length = encoder.encode(text).length
    const bytes = encoder.encode('blob ' + length + '\0' + text)
    const hash = await globalThis.crypto.subtle.digest('SHA-1', bytes)
    return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('')
  }
  function validate(book) {
    if (book?.schema !== 1) throw Error('无法识别版本记录。')
    for (const kind of ['ui','app']) {
      const list = book[kind]
      if (!Array.isArray(list) || !list.length) throw Error('版本记录缺失。')
      const seen = new Set()
      for (const item of list) {
        if (!id.test(item.blob) || !/^\d+\.\d+$/.test(item.version) || seen.has(item.version) ||
            !Number.isFinite(Date.parse(item.date)) || typeof item.note !== 'string' ||
            (item.noteEn !== undefined && typeof item.noteEn !== 'string')) {
          throw Error('版本记录不完整。')
        }
        seen.add(item.version)
      }
    }
    return book
  }
  function append(book, kind, blob, note, {from, noteEn} = {}) {
    const version = next(book[kind][0].version)
    if (blob === book[kind][0].blob) throw Error('该版本与当前内容相同。')
    const entry = {version, date:new Date().toISOString(), note, blob}
    if (noteEn) entry.noteEn = noteEn
    if (from) entry.from = from.version
    return validate({...book, [kind]: [entry, ...book[kind]]})
  }
  // Use the latest tree as the base and move main only after both files are ready.
  async function publish(call, book, {kind, source, text, note, noteEn}) {
    validate(book)
    if (!['app','ui'].includes(kind)) throw Error('未知发布类型。')
    const isApp = kind === 'app'
    const from = book[kind].find(row => row.version === source)
    if ((isApp || source) && !from) throw Error('没有找到要恢复的版本。')
    if (!isApp && !text) throw Error('缺少界面设置。')
    const blob = isApp ? from.blob : await blobId(text)
    const updated = append(book,kind,blob,note,{from,noteEn})
    const version = updated[kind][0].version
    const [head] = await call('/commits?sha=main&per_page=1')
    const base = head.commit.tree.sha
    const root = await call('/git/trees/' + base)
    const file = path => root.tree.find(item => item.type === 'blob' && item.path === path)?.sha
    if (root.truncated || file('releases.json') !== await blobId(serialise(book)) ||
        file('index.html') !== book.app[0].blob || file('ui.json') !== book.ui[0].blob) {
      throw Error(conflict)
    }
    const entry = {type:'blob', mode:'100644'}
    const manifest = serialise(updated)
    const result = await call('/git/trees', 'POST', {base_tree:base, tree:[
      isApp ? {...entry,path:'index.html',sha:blob} : {...entry,path:'ui.json',content:text},
      {...entry,path:'releases.json',content:manifest},
    ]})
    const path = isApp ? 'index.html' : 'ui.json'
    if (!result.tree.some(row => row.path === path && row.sha === blob) ||
        result.tree.find(row => row.path === 'releases.json')?.sha !== await blobId(manifest)) {
      throw Error('文件核对失败，已停止发布。')
    }
    const subject = (isApp?'App':'UI')+' V'+version+(from?' · Restore V'+from.version:'')
    const commit = await call('/git/commits', 'POST', {
      message:[subject,note,noteEn].filter(Boolean).join('\n\n'), tree:result.sha, parents:[head.sha],
    })
    await call('/git/refs/heads/main','PATCH',{sha:commit.sha, force:false})
    return {book:updated, commit:commit.sha}
  }
  return {serialise, blobId, validate, append, next, publish}
}
