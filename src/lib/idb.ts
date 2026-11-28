// 아주 작은 IndexedDB 키-값 저장소. 업로드한 원본 파일과 페이지 이미지는 이 브라우저 안에만 저장된다.

const DB = "exam-filter";
const STORE = "kv";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    t.oncomplete = () => resolve(req.result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

export const idbGet = <T = unknown>(key: string) => tx<T>("readonly", (s) => s.get(key) as IDBRequest<T>);
export const idbSet = (key: string, value: unknown) => tx("readwrite", (s) => s.put(value, key));
export const idbDel = (key: string) => tx("readwrite", (s) => s.delete(key));
export const idbKeys = () => tx<IDBValidKey[]>("readonly", (s) => s.getAllKeys());

export async function idbDelPrefix(prefix: string) {
  const keys = await idbKeys();
  for (const k of keys) if (typeof k === "string" && k.startsWith(prefix)) await idbDel(k);
}
