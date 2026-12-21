// IndexedDB implementation of the offline key-value store (one object store, structured-clone values, Blobs included).
import type { KV } from './offline';

export function idbKV(name = 'tropos-field'): KV {
  let dbp: Promise<IDBDatabase> | null = null;
  const open = () => {
    dbp ??= new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open(name, 1);
      r.onupgradeneeded = () => { r.result.createObjectStore('kv'); };
      r.onsuccess = () => {
        // The browser may close the database (storage pressure, another version): the next use opens it again.
        r.result.onclose = () => { dbp = null; };
        r.result.onversionchange = () => { r.result.close(); dbp = null; };
        resolve(r.result);
      };
      r.onerror = () => reject(r.error ?? new Error('offline storage unavailable'));
    }).catch((e) => { dbp = null; throw e; }); // a failed attempt is not remembered
    return dbp;
  };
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
    // One read-write transaction: IndexedDB runs these one after another for all tabs of the application.
    update: async <T,>(keys: string[], f: (current: Record<string, unknown>) => { set?: Record<string, unknown>; result: T }): Promise<T> => {
      const db = await open();
      return new Promise<T>((resolve, reject) => {
        // strict: "saved on this device" is said only after the write has reached the disk.
        const tx = db.transaction('kv', 'readwrite', { durability: 'strict' });
        const store = tx.objectStore('kv');
        const current: Record<string, unknown> = {};
        let left = keys.length, failure: unknown = null, result: T;
        const apply = () => {
          try {
            const r = f(current);
            for (const [k, v] of Object.entries(r.set ?? {})) { if (v === undefined) store.delete(k); else store.put(v, k); }
            result = r.result;
          } catch (e) { failure = e; tx.abort(); }
        };
        for (const k of keys) { const g = store.get(k); g.onsuccess = () => { current[k] = g.result; if (--left === 0) apply(); }; }
        tx.oncomplete = () => resolve(result);
        tx.onerror = () => reject(failure ?? tx.error ?? new Error('offline storage error'));
        tx.onabort = () => reject(failure ?? tx.error ?? new Error('offline storage aborted'));
      });
    },
    set: async (k, v) => { await run('readwrite', (s) => s.put(v, k)); },
    del: async (k) => { await run('readwrite', (s) => s.delete(k)); },
    keys: async (prefix) => ((await run('readonly', (s) => s.getAllKeys(IDBKeyRange.bound(prefix, `${prefix}\uffff`)))) as string[]).sort(),
  };
}
