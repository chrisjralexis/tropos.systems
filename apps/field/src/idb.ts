// IndexedDB implementation of the offline key-value store (one object store, structured-clone values, Blobs included).
import type { KV } from './offline';

export function idbKV(name = 'tropos-field'): KV {
  let dbp: Promise<IDBDatabase> | null = null;
  const open = () => (dbp ??= new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open(name, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('kv'); };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error ?? new Error('offline storage unavailable'));
  }));
  const run = async <T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
    const db = await open();
    return new Promise<T>((resolve, reject) => {
      const tx = db.transaction('kv', mode);
      const req = f(tx.objectStore('kv'));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error ?? new Error('offline storage error'));
      tx.onabort = () => reject(tx.error ?? new Error('offline storage aborted'));
    });
  };
  return {
    get: <T,>(k: string) => run('readonly', (s) => s.get(k)) as Promise<T | undefined>,
    set: async (k, v) => { await run('readwrite', (s) => s.put(v, k)); },
    del: async (k) => { await run('readwrite', (s) => s.delete(k)); },
    keys: async (prefix) => ((await run('readonly', (s) => s.getAllKeys(IDBKeyRange.bound(prefix, `${prefix}\uffff`)))) as string[]).sort(),
  };
}
