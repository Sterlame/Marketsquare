/** Card facts rarely change, so they're kept in the browser between visits. */
export const store = {
  open: () => new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open('gg-market', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }),
  async run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest): Promise<T | null> { try { const d = await this.open(); return await new Promise((ok, no) => { const q = f(d.transaction('kv', mode).objectStore('kv')); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }); } catch { return null; } },
};
