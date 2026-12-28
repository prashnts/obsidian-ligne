// The page's drawing in the browser's database: pictures and long drawings outgrow localStorage's 5 MB.
const KEY = 'ligne-scene'

const run = <T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) => new Promise<T>((ok, no) => {
  const open = indexedDB.open('ligne', 1)
  open.onupgradeneeded = () => open.result.createObjectStore('drawings')
  open.onerror = () => no(open.error)
  open.onsuccess = () => {
    const db = open.result, t = db.transaction('drawings', mode), r = f(t.objectStore('drawings'))
    t.oncomplete = () => { db.close(); ok(r.result) }
    t.onerror = t.onabort = () => { db.close(); no(t.error) }
  }
})

/** The drawing as it was left; earlier versions of the page kept it in localStorage. */
export const load = async (): Promise<any> => await run('readonly', s => s.get(KEY)).catch(() => null) ?? JSON.parse(localStorage.getItem(KEY) ?? 'null')
export const save = (d: any) => run('readwrite', s => s.put(d, KEY)).then(() => localStorage.removeItem(KEY)).catch(e => console.error('not saved', e))
