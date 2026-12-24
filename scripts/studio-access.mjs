// Bundled into the private editor. No network access, and no secrets in the build.
// Only an explicitly confirmed publication needs the token in plaintext.
export function studioAccess(repo, fragment, storage) {
  const lifetime = 7 * 24 * 60 * 60 * 1000
  const utf8 = new TextEncoder()
  const scope = utf8.encode('stitcher:publish:v1:' + repo)

  // Use a single transaction for compare-and-delete so another tab's newer
  // connection can't be removed by a late failure from this tab.
  function transact(visit) {
    return new Promise((resolve, reject) => {
      const open = indexedDB.open('stitcher-studio-access', 1)
      open.onupgradeneeded = () => open.result.createObjectStore('connections')
      let blocked = false
      open.onerror = open.onblocked = () => {
        blocked = true
        reject(Error('Storage unavailable'))
      }
      open.onsuccess = () => {
        const db = open.result
        if (blocked) return db.close()
        try {
          const tx = db.transaction('connections', 'readwrite')
          const table = tx.objectStore('connections')
          const request = table.get(repo)
          let result
          request.onsuccess = () => {
            try {
              result = visit(request.result, value => {
                if (value) table.put(value, repo)
                else table.delete(repo)
              })
            } catch {
              // Some browsers allow IndexedDB but cannot clone a CryptoKey.
              tx.abort()
            }
          }
          tx.oncomplete = () => resolve(result)
          tx.onabort = () => reject(Error('Storage unavailable'))
        } catch (err) { reject(err) }
        finally { db.close() }
      }
    })
  }
  const run = storage ?? transact
  function read() {
    return run((record, set) => {
      if (!record) return
      const left = record.expires - Date.now()
      if (left > 0 && left <= lifetime) return record
      set(null)
    })
  }
  function metadata({ id, expires }) { return { id, expires } }

  // Both the browser's non-exportable key and the existing random private
  // bookmark are required. Never persist the fragment or put it in a request.
  function keyFor(record) {
    if (!/^[A-Za-z0-9_-]{43}$/.test(fragment)) throw Error('Invalid bookmark')
    return crypto.subtle.deriveKey({
      name: 'HKDF', hash: 'SHA-256', salt: utf8.encode(fragment), info: scope,
    }, record.key, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
  }
  function params({ iv, id, expires }) {
    return { name: 'AES-GCM', iv, additionalData: utf8.encode(id + '/' + expires) }
  }
  async function remember(token) {
    const record = {
      id: crypto.randomUUID(),
      expires: Date.now() + lifetime,
      iv: crypto.getRandomValues(new Uint8Array(12)),
      key: await crypto.subtle.importKey('raw', crypto.getRandomValues(new Uint8Array(32)), 'HKDF', false, ['deriveKey']),
    }
    record.data = await crypto.subtle.encrypt(params(record), await keyFor(record), utf8.encode(token))
    await run((_, set) => set(record))
    return metadata(record)
  }
  async function current() {
    const record = await read()
    return record && metadata(record)
  }
  async function retrieve(expected) {
    const record = await read()
    if (!record || record.id !== expected.id || record.expires !== expected.expires) return
    const bytes = await crypto.subtle.decrypt(params(record), await keyFor(record), record.data)
    return new TextDecoder().decode(bytes)
  }
  async function forget(expected) {
    await run((record, set) => {
      if (record && record.id === expected.id) set(null)
    })
  }
  return { remember, current, retrieve, forget }
}
