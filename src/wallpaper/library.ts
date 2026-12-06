import { type Source, type SourceConfig, STATE_KEY } from '../config'
import { t } from '../i18n'
import { cacheImage, exclusive, newestCached, put, read, write } from './db'
import { blobDisplay, type Asset } from './image'
import { optimize } from './encode'

export const LIBRARY_KEY = 'qi.library.v1'
const imageName = /\.(apng|avif|bmp|gif|ico|jpe?g|jfif|png|webp)$/i
const collator = new Intl.Collator('zh-CN', { numeric: true })

type ReadOptions = { mode: 'read' }
export interface LocalFolder extends FileSystemDirectoryHandle {
  requestPermission(options: ReadOptions): Promise<PermissionState>
  queryPermission(options: ReadOptions): Promise<PermissionState>
}
type Folder = { id: string; handle: LocalFolder }
export type Entry = { id: string; name: string; cropId: string }
export type Album = {
  scope: string
  entries: Entry[]
  folder?: Folder
  permission?: PermissionState
  issue?: string
}
type RotationState = {
  scope: string
  id: string
  at: number
  previous?: string
}
type Pick = 'sync' | 'startup' | 'tick' | 'next' | 'previous' | string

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
  const old = await readFolder()
  const same = old && (await handle.isSameEntry(old.handle).catch(() => false))
  const folder = { id: same ? old.id : crypto.randomUUID(), handle }
  await write(['folder'], (tx) => {
    const store = tx.objectStore('folder')
    if (!same) store.clear()
    store.put(folder, 'active')
  })
  signal()
  return folder
}

export async function removeFolder() {
  await write(['folder'], (tx) => tx.objectStore('folder').clear())
  signal()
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

export async function album(source: Source, freshness = 15000): Promise<Album> {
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
  const folder = await readFolder()
  if (!folder) return { scope: source, entries: [], issue: '尚未关联文件夹' }
  const scope = 'directory:' + folder.id
  try {
    const permission = await folder.handle.queryPermission({ mode: 'read' })
    if (permission !== 'granted') {
      return {
        folder,
        scope,
        entries: [],
        permission,
        issue: t('folderPermission'),
      }
    }
    const entries = await exclusive('index:' + folder.id, async () => {
      const existing = freshness
        ? await read<{ at: number; entries: Entry[] }>('folder', scope)
        : undefined
      if (existing && Date.now() - existing.at < freshness)
        return existing.entries
      const entries: Entry[] = []
      for await (const file of folder.handle.values()) {
        if (file.kind === 'file' && imageName.test(file.name))
          entries.push(folderEntry(folder.id, file.name))
      }
      entries.sort((a, b) => collator.compare(a.name, b.name))
      // Replace the previous directory index to avoid retaining disconnected libraries.
      if ((await readFolder())?.id === folder.id)
        await put('folder', scope, { at: Date.now(), entries })
      return entries
    })
    return {
      folder,
      scope,
      entries,
      issue: entries.length ? undefined : t('emptyFolder'),
    }
  } catch {
    return { folder, scope, entries: [], issue: t('folderPermission') }
  }
}

export async function cachedFolderWallpaper(list: Album) {
  if (list.permission !== 'prompt' || !list.folder) return
  const selected = state(list.scope).id
  if (!selected) return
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
  action: Pick,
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
    const explicit =
      typeof action === 'string' && action.startsWith('id:')
        ? entries.find((item) => item.id === action.slice(3))
        : undefined
    let entry = explicit ?? entries[Math.max(index, 0)]
    if (!explicit && index >= 0 && advance && entries.length > 1) {
      if (options.order === 'sequence')
        entry =
          entries[
            (index + (reverse ? -1 : 1) + entries.length) % entries.length
          ]
      else {
        const previous = reverse
          ? entries.find((item) => item.id === current.previous)
          : undefined
        const offset = 1 + Math.floor(Math.random() * (entries.length - 1))
        entry = previous ?? entries[(index + offset) % entries.length]
      }
    }
    if (entry.id !== current.id || explicit)
      saveSelection({
        scope: list.scope,
        id: entry.id,
        previous: current.id,
        at: Date.now(),
      })
    return entry
  })
}

async function fileFor(list: Album, entry: Entry) {
  if (!list.folder) return read<File>('originals', entry.id)
  const handle = await list.folder.handle.getFileHandle(entry.name)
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

export function watchFolder(folder: Folder, updated: () => void) {
  const Observer = (
    globalThis as typeof globalThis & {
      FileSystemObserver?: ObserverConstructor
    }
  ).FileSystemObserver
  let observed: FolderObserver | undefined
  let debounce = 0
  const notify = () => {
    if (document.hidden) return
    clearTimeout(debounce)
    debounce = window.setTimeout(updated, 350)
  }
  if (Observer) {
    observed = new Observer(notify)
    void observed
      .observe(folder.handle, { recursive: false })
      .catch(() => observed?.disconnect())
  }
  // A metadata check also covers writes made through another NTFS hard-link path.
  const timer = window.setInterval(notify, 60000)
  return () => {
    observed?.disconnect()
    clearInterval(timer)
    clearTimeout(debounce)
  }
}
