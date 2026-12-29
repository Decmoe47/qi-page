import { type SourceConfig, STATE_KEY } from '../config'
import { t } from '../i18n'
import { cacheImage, exclusive, newestCached, read, write } from './db'
import { blobDisplay, type Asset } from './image'
import { optimize } from './encode'
import { draw, remember, startShuffle, type Shuffle } from './shuffle'

export const LIBRARY_KEY = 'qi.library.v1'
const imageName = /\.(apng|avif|bmp|gif|ico|jpe?g|jfif|png|webp)$/i
const collator = new Intl.Collator('zh-CN', { numeric: true })
const folderCheckInterval = 60_000

type ReadOptions = { mode: 'read' }
export interface LocalFolder extends FileSystemDirectoryHandle {
  requestPermission(options: ReadOptions): Promise<PermissionState>
  queryPermission(options: ReadOptions): Promise<PermissionState>
}
type Folder = { id: string; handle: LocalFolder; absolutePath?: string }
type FolderIndex = { at: number; names: string[] }
type SavedFolderIndex = FolderIndex | { at: number; entries: Entry[] }
export type Entry = { id: string; name: string; cropId: string }
export type Album = {
  scope: string
  entries: Entry[]
  folder?: Folder
  includeSubfolders?: boolean
  indexedAt?: number
  permission?: PermissionState
  issue?: string
}
type RotationState = {
  scope: string
  id: string
  at: number
  previous?: string
  shuffled?: boolean
}

const uploadEntry = (id: string, name: string) => ({ id, name, cropId: id })
const folderEntry = (folderId: string, name: string) => ({
  id: name,
  name,
  cropId: 'folder:' + folderId + ':' + name,
})
const signal = () => localStorage.setItem(LIBRARY_KEY, crypto.randomUUID())

export function readFolder() {
  return read<Folder>('folder', 'active')
}

export async function requestFolderAccess(folder: Folder) {
  // Chromium keeps one pending request per origin: a request whose prompt was
  // ignored never settles, and the next click on the same button then does
  // nothing. Time-box each attempt and reject concurrent ones instead of
  // queueing behind a stuck request.
  const permission = await withPermissionSlot(() =>
    Promise.race([folder.handle.requestPermission({ mode: 'read' }), later()]),
  )
  if (permission === 'granted') signal()
  return permission
}

function later() {
  return new Promise<PermissionState>((resolve) => {
    setTimeout(() => resolve('prompt'), 60_000)
  })
}

async function withPermissionSlot(run: () => Promise<PermissionState>) {
  if (!navigator.locks) return run()
  return navigator.locks.request(
    'qi:folder-permission',
    { ifAvailable: true },
    (lock) => (lock ? run() : 'prompt'),
  )
}

export async function pickFolder() {
  const picker = (
    window as Window & {
      showDirectoryPicker?: (options: ReadOptions) => Promise<LocalFolder>
    }
  ).showDirectoryPicker
  if (!picker) throw new Error('当前浏览器未提供文件夹读取功能。')
  const handle = await picker.call(window, { mode: 'read' })
  return exclusive('active-folder', async () => {
    const old = await readFolder()
    const same = old && (await handle.isSameEntry(old.handle).catch(() => false))
    const folder: Folder = same
      ? { ...old, handle }
      : { id: crypto.randomUUID(), handle }
    await write(['folder'], (tx) => {
      const store = tx.objectStore('folder')
      if (!same) store.clear()
      store.put(folder, 'active')
    })
    signal()
    return folder
  })
}

export function saveFolderPath(folderId: string, absolutePath?: string) {
  return exclusive('active-folder', async () => {
    const folder = await readFolder()
    if (folder?.id !== folderId) return false
    await write(['folder'], (tx) =>
      tx.objectStore('folder').put({ ...folder, absolutePath }, 'active'),
    )
    signal()
    return true
  })
}

export async function removeFolder() {
  await exclusive('active-folder', async () => {
    await write(['folder'], (tx) => tx.objectStore('folder').clear())
    signal()
  })
}

export async function addUpload(file: File) {
  if (!imageName.test(file.name) && !file.type.startsWith('image/'))
    throw new Error(t('imageUnavailable'))
  const asset = await optimize(file, 256, 65_536, 0.78)
  const id = 'upload:' + crypto.randomUUID()
  const entry = uploadEntry(id, file.name)
  await write(['metadata', 'originals'], (tx) => {
    tx.objectStore('metadata').add(entry, id)
    tx.objectStore('originals').add(file, id)
  })
  await cacheImage('thumb:uploads:' + id, asset, 'thumb').catch(() => undefined)
  signal()
  return entry
}

export async function removeUpload(id: string) {
  await write(['metadata', 'originals'], (tx) => {
    tx.objectStore('metadata').delete(id)
    tx.objectStore('originals').delete(id)
  })
  signal()
}

async function readFolderIndex(key: string): Promise<FolderIndex | undefined> {
  const saved = await read<SavedFolderIndex>('folder', key)
  if (!saved || 'names' in saved) return saved
  return { at: saved.at, names: saved.entries.map((entry) => entry.name) }
}

async function scanFolder(
  folder: Folder,
  key: string,
  includeSubfolders: boolean,
  after?: number,
) {
  return exclusive('index:' + key, async () => {
    const existing = await readFolderIndex(key)
    if (existing && (after === undefined || existing.at >= after))
      return existing

    // Use the start time so a change reported during this scan can trigger another.
    const at = Date.now()
    const names: string[] = []
    const missing = new Set(existing?.names)
    async function visit(directory: FileSystemDirectoryHandle, prefix: string) {
      for await (const entry of directory.values()) {
        if (entry.kind === 'file' && imageName.test(entry.name)) {
          const path = prefix + entry.name
          names.push(path)
          missing.delete(path)
        } else if (entry.kind === 'directory' && includeSubfolders) {
          try {
            await visit(
              entry as FileSystemDirectoryHandle,
              prefix + entry.name + '/',
            )
          } catch (error) {
            // A nested directory can disappear or become unreadable during a scan.
            if (
              !(error instanceof DOMException) ||
              (error.name !== 'NotFoundError' && error.name !== 'NotAllowedError')
            )
              throw error
          }
        }
      }
    }
    await visit(folder.handle, '')
    const changed =
      !existing || names.length !== existing.names.length || missing.size > 0
    const index = {
      at,
      names: changed ? names.sort(collator.compare) : existing.names,
    }
    let saved = false
    await write(['folder'], (tx) => {
      const store = tx.objectStore('folder')
      const active = store.get('active')
      active.onsuccess = () => {
        // A folder switch or disconnect can finish while the enumeration runs.
        if ((active.result as Folder | undefined)?.id !== folder.id) return
        store.put(index, key)
        saved = true
      }
    })
    if (saved && existing && changed) signal()
    return saved ? index : undefined
  })
}

export async function album(
  { source, includeSubfolders }: Pick<SourceConfig, 'source' | 'includeSubfolders'>,
  force = false,
): Promise<Album> {
  if (source === 'uploads') {
    const entries = (await read<Entry[]>('metadata')) ?? []
    entries.sort(
      (a, b) => collator.compare(a.name, b.name) || a.id.localeCompare(b.id),
    )
    return {
      scope: source,
      entries,
      issue: entries.length ? undefined : '尚未添加本地图片',
    }
  }
  if (source !== 'directory') return { scope: source, entries: [] }
  const after = force ? Date.now() : undefined
  const folder = await readFolder()
  if (!folder) return { scope: source, entries: [], issue: '尚未关联文件夹' }
  return folderAlbum(folder, includeSubfolders, after)
}

async function folderAlbum(
  folder: Folder,
  includeSubfolders: boolean,
  after?: number,
): Promise<Album> {
  const scope = 'directory:' + folder.id
  const key = includeSubfolders ? scope + ':subfolders' : scope
  const details = { folder, scope, includeSubfolders }
  try {
    const permission = await folder.handle.queryPermission({ mode: 'read' })
    if (permission !== 'granted') {
      return {
        ...details,
        entries: [],
        permission,
        issue: t('folderPermission'),
      }
    }
    let index = await readFolderIndex(key)
    if (!index || (after !== undefined && index.at < after))
      index = await scanFolder(
        folder,
        key,
        includeSubfolders,
        index ? after : undefined,
      )
    if (!index) return { scope, entries: [] }
    const entries = index.names.map((name) => folderEntry(folder.id, name))
    return {
      ...details,
      entries,
      indexedAt: index.at,
      issue: entries.length ? undefined : t('emptyFolder'),
    }
  } catch {
    return { ...details, entries: [], issue: t('folderPermission') }
  }
}

export async function cachedFolderWallpaper(list: Album) {
  if (list.permission !== 'prompt' || !list.folder) return
  const selected = state(list.scope).id
  if (!selected || (!list.includeSubfolders && selected.includes('/'))) return
  const prefix = 'display:' + list.scope + ':' + selected + ':'
  const cached = await newestCached<Asset>(prefix, (suffix) =>
    /^\d+:-?\d+:\d+$/.test(suffix),
  )
  if (!cached) return
  return {
    entry: folderEntry(list.folder.id, selected),
    asset: blobDisplay(cached.asset, cached.key),
  }
}

export function state(scope: string): RotationState {
  try {
    const data = JSON.parse(localStorage.getItem(STATE_KEY) ?? '{}') as Record<
      string,
      RotationState
    >
    const value = data[scope]
    if (
      value?.scope === scope &&
      typeof value.id === 'string' &&
      Number.isFinite(value.at)
    )
      return value
  } catch {
    /* The current selection is regenerated below. */
  }
  return { scope, id: '', at: 0 }
}

function saveSelection(current: RotationState) {
  const all = ['uploads', current.scope]
  const saved = Object.fromEntries(
    all.map((scope) => [
      scope,
      scope === current.scope ? current : state(scope),
    ]),
  )
  // Preserve the last connected album while a different source is in use.
  if (current.scope === 'uploads') {
    try {
      const old = JSON.parse(localStorage.getItem(STATE_KEY) ?? '{}') as Record<
        string,
        RotationState
      >
      const key = Object.keys(old).find((item) => item.startsWith('directory:'))
      if (key) saved[key] = state(key)
    } catch {
      /* No earlier folder selection. */
    }
  }
  localStorage.setItem(STATE_KEY, JSON.stringify(saved))
}

export async function select(
  list: Album,
  options: SourceConfig,
  action: string,
  expectedId?: string,
) {
  if (!list.entries.length) return undefined
  return exclusive('rotation', async () => {
    const current = state(list.scope)
    const entries = list.entries
    const index = entries.findIndex((item) => item.id === current.id)
    if (expectedId !== undefined && current.id !== expectedId)
      return entries[index]
    const reverse = action === 'previous'
    const manual = reverse || action === 'next'
    const due =
      options.rotation === 'timer' &&
      Date.now() >= current.at + options.minutes * 60000
    const advance =
      manual ||
      (action === 'startup' && options.rotation === 'newtab') ||
      ((action === 'startup' || action === 'tick') && due)
    const explicit = action.startsWith('id:')
      ? entries.find((item) => item.id === action.slice(3))
      : undefined
    if (!explicit && index >= 0 && (!advance || entries.length === 1))
      return entries[index]

    // Keep large rounds out of localStorage and cross-tab storage events.
    const store = list.folder ? 'folder' : 'originals'
    let shuffle: Shuffle | undefined
    if (options.order === 'random') {
      if (current.shuffled) shuffle = await read<Shuffle>(store, 'shuffle')
      shuffle ??= startShuffle(current.id, current.previous)
    }
    let entry = explicit ?? entries[Math.max(index, 0)]
    if (!explicit && shuffle) {
      const previous = reverse
        ? entries.find((item) => item.id === current.previous)
        : undefined
      entry = previous ?? draw(entries, shuffle)
    } else if (!explicit && index >= 0) {
      entry = entries[(index + (reverse ? -1 : 1) + entries.length) % entries.length]
    }
    if (entry.id !== current.id || explicit) {
      if (shuffle) {
        remember(shuffle, entry.id)
        await write([store], (tx) => tx.objectStore(store).put(shuffle, 'shuffle'))
      }
      saveSelection({
        scope: list.scope,
        id: entry.id,
        shuffled: !!shuffle,
        previous: current.id,
        at: Date.now(),
      })
    }
    return entry
  })
}

async function fileFor(list: Album, entry: Entry) {
  if (!list.folder) return read<File>('originals', entry.id)
  let directory: FileSystemDirectoryHandle = list.folder.handle
  const parts = entry.id.split('/')
  const name = parts.pop()!
  for (const part of parts) directory = await directory.getDirectoryHandle(part)
  const handle = await directory.getFileHandle(name)
  return handle.getFile()
}

export async function displayKey(
  list: Album,
  entry: Entry,
  size: number,
  group: 'thumb' | 'display',
) {
  const prefix = group + ':' + list.scope + ':' + entry.id
  const dimension = group === 'display' ? ':' + size : ''
  if (!list.folder) return { key: prefix + dimension }
  const file = await fileFor(list, entry)
  if (!file) throw new Error(t('imageUnavailable'))
  return {
    key: prefix + ':' + file.size + ':' + file.lastModified + dimension,
    file,
  }
}

export async function derivative(
  list: Album,
  entry: Entry,
  size: number,
  group: 'thumb' | 'display',
  currentKey?: string,
) {
  const { key, file } = await displayKey(list, entry, size, group)
  if (key === currentKey) return
  const asset =
    (await read<Asset>('cache', key)) ??
    (await exclusive('image:' + key, async () => {
      const cached = await read<Asset>('cache', key)
      if (cached) return cached
      const original = file ?? (await fileFor(list, entry))
      if (!original) throw new Error(t('imageUnavailable'))
      const result = await optimize(
        original,
        size,
        group === 'thumb' ? 65_536 : 8_300_000,
        group === 'thumb' ? 0.78 : 0.88,
      )
      await cacheImage(key, result, group).catch(() => undefined)
      return result
    }))
  return blobDisplay(asset, key)
}

interface FolderObserver {
  observe(
    handle: FileSystemHandle,
    options: { recursive: boolean },
  ): Promise<void>
  disconnect(): void
}
type ObserverConstructor = new (updated: () => void) => FolderObserver

export function watchFolder(
  folder: Folder,
  indexedAt: number,
  includeSubfolders: boolean,
  updated: (list: Album) => void,
) {
  const Observer = (
    globalThis as typeof globalThis & {
      FileSystemObserver?: ObserverConstructor
    }
  ).FileSystemObserver
  let observed: FolderObserver | undefined
  let debounce = 0
  let revision = 0
  let closed = false
  const check = async (after: number) => {
    if (closed || document.hidden) return
    const request = ++revision
    const list = await folderAlbum(folder, includeSubfolders, after)
    if (!closed && !document.hidden && request === revision) updated(list)
  }
  const notify = () => {
    if (document.hidden) return
    const after = Date.now()
    clearTimeout(debounce)
    debounce = window.setTimeout(() => void check(after), 350)
  }
  if (Observer) {
    observed = new Observer(notify)
    void observed
      .observe(folder.handle, { recursive: includeSubfolders })
      .catch(() => observed?.disconnect())
  }
  const staleBefore = () => Date.now() - folderCheckInterval
  // Give the cached wallpaper and gallery time to load before checking an old index.
  const initial =
    indexedAt <= staleBefore()
      ? window.setTimeout(() => void check(staleBefore()), 500)
      : 0
  // The periodic check also covers browsers without an observer and writes
  // through another NTFS hard-link path.
  const timer = window.setInterval(
    () => void check(staleBefore()),
    folderCheckInterval,
  )
  return () => {
    closed = true
    observed?.disconnect()
    clearInterval(timer)
    clearTimeout(initial)
    clearTimeout(debounce)
  }
}
