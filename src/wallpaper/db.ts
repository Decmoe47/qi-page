type StoreName = 'metadata' | 'originals' | 'folder' | 'cache'

let pending: Promise<IDBDatabase> | undefined

function database() {
  pending ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('qi.wallpapers', 1)
    request.onupgradeneeded = () => {
      const db = request.result
      for (const name of ['metadata', 'originals', 'folder'])
        db.createObjectStore(name)
      db.createObjectStore('cache').createIndex('age', 'time')
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = () => {
        db.close()
        pending = undefined
      }
      resolve(db)
    }
  }).catch((error: unknown) => {
    pending = undefined
    throw error
  })
  return pending
}

export async function read<T>(
  name: StoreName,
  key?: string,
): Promise<T | undefined> {
  const db = await database()
  return new Promise((resolve, reject) => {
    const store = db.transaction(name).objectStore(name)
    const req = key === undefined ? store.getAll() : store.get(key)
    req.onsuccess = () => resolve(req.result as T | undefined)
    req.onerror = () => reject(req.error)
  })
}

export async function newestCached<T>(
  prefix: string,
  matches: (suffix: string) => boolean,
) {
  const db = await database()
  return new Promise<{ key: string; asset: T } | undefined>(
    (resolve, reject) => {
      const range = IDBKeyRange.bound(prefix, prefix + '\uffff')
      const cursor = db
        .transaction('cache')
        .objectStore('cache')
        .openCursor(range)
      let latest: { key: string; asset: T; time: number } | undefined
      cursor.onerror = () => reject(cursor.error)
      cursor.onsuccess = () => {
        const item = cursor.result
        if (!item) {
          resolve(latest)
          return
        }
        const key = String(item.key)
        const asset = item.value as T & { time: [string, number] }
        if (
          matches(key.slice(prefix.length)) &&
          (!latest || asset.time[1] > latest.time)
        ) {
          latest = { key, asset, time: asset.time[1] }
        }
        item.continue()
      }
    },
  )
}

export async function write(
  names: StoreName[],
  action: (transaction: IDBTransaction) => void,
) {
  const db = await database()
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(names, 'readwrite')
    transaction.oncomplete = () => resolve()
    transaction.onabort = () =>
      reject(transaction.error ?? new Error('保存操作已中断'))
    try {
      action(transaction)
    } catch (error) {
      transaction.abort()
      reject(error)
    }
  })
}

export function put(name: StoreName, key: string, value: unknown) {
  return write([name], (tx) => {
    tx.objectStore(name).put(value, key)
  })
}

export function exclusive<T>(name: string, action: () => Promise<T>) {
  return navigator.locks.request('qi:' + name, action)
}

export async function cacheImage(
  key: string,
  value: object,
  group: 'thumb' | 'display',
) {
  const limit = group === 'thumb' ? 96 : 12
  await write(['cache'], (tx) => {
    const store = tx.objectStore('cache')
    const groupRange = IDBKeyRange.bound(
      [group, 0],
      [group, Number.MAX_SAFE_INTEGER],
    )
    const index = store.index('age')
    // Index timestamps carry a group prefix so each cache has its own limit.
    const record = { ...value, time: [group, Date.now()] }
    store.put(record, key)
    const count = index.count(groupRange)
    count.onsuccess = () => {
      let excess = count.result - limit
      if (excess <= 0) return
      const request = index.openCursor(groupRange)
      request.onsuccess = () => {
        const cursor = request.result
        if (!cursor || excess <= 0) return
        cursor.delete()
        excess--
        cursor.continue()
      }
    }
  })
}
