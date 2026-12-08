import {
  emptyCrop,
  type Config,
  type Crop,
  type Source,
  type SourceConfig,
} from '../config'
import { t } from '../i18n'
import { byId, icon, visible } from '../ui'
import {
  addUpload,
  album,
  derivative,
  pickFolder,
  removeFolder,
  removeUpload,
  requestFolderAccess,
  saveFolderPath,
  select,
  state,
  watchFolder,
  type Album,
  type Entry,
} from '../wallpaper/library'
import { normalizeFolderPath } from '../wallpaper/path'
import { choose, fields, slider, toggle } from './fields'

type Options = {
  get: () => Config
  set: (change: (config: Config) => void, commit?: boolean) => boolean
  show: (list?: Album, entry?: Entry) => Promise<void>
  toast: (message: string) => void
  confirm: (title: string, message: string, action: string) => Promise<boolean>
}
const PAGE_SIZE = 12

export function wallpapers({ get, set, show, toast, confirm }: Options) {
  const grid = byId('library-grid')
  const upload = byId<HTMLInputElement>('uploads')
  const libraryTools = byId('library-tools')
  const directoryFields = byId('directory-fields')
  const pathForm = byId<HTMLFormElement>('folder-path-form')
  const pathInput = byId<HTMLInputElement>('folder-path')
  const sources = byId('sources')
  const refreshButton = byId<HTMLButtonElement>('refresh-library')
  const permissionButton = byId<HTMLButtonElement>('reauthorize')
  const chooseButton = byId<HTMLButtonElement>('choose-directory')
  const addButton = byId<HTMLButtonElement>('add-images')
  let current: Album | undefined
  let selected: Entry | undefined
  let activeCrop: string | undefined
  let watcher: (() => void) | undefined
  let watched: string | undefined
  let revision = 0
  let galleryRevision = 0
  let itemsOnPage = ''
  let galleryUrls: string[] = []
  let page = 0
  let uploading = false
  let shownSource: Source | undefined
  let pathFolderId: string | undefined

  const common = (key: string, value: unknown, commit: boolean) => {
    if (
      set((config) => {
        Object.assign(config.wallpaper, { [key]: value })
      }, commit) &&
      commit
    )
      updateControls()
  }
  const directoryOptions = fields(
    'directory-fields',
    [toggle('includeSubfolders', '扫描子文件夹')],
    (_, value) => {
      if (
        set((config) => {
          config.wallpaper.includeSubfolders = value === true
        })
      )
        refreshSafely(true)
      else updateControls()
    },
  )
  const rotation = fields(
    'rotation-fields',
    [
      choose('rotation', '切换方式', [
        ['off', '仅手动切换'],
        ['timer', '按时间轮换'],
        ['newtab', '打开新标签页时'],
      ]),
      {
        key: 'minutes',
        label: '轮换间隔（分钟）',
        type: 'number',
        min: 1,
        max: 1440,
        secondary: true,
      },
      choose('order', '播放顺序', [
        ['sequence', '按名称顺序'],
        ['random', '随机'],
      ]),
    ],
    common,
  )
  const placement = fields(
    'placement-fields',
    [
      choose('fit', '填充模式', [
        ['cover', '填满屏幕'],
        ['contain', '完整显示'],
        ['fill', '拉伸填充'],
        ['center', '原尺寸居中'],
      ]),
      slider('zoom', '缩放', 50, 250),
      slider('x', '水平位置', 0, 100),
      slider('y', '垂直位置', 0, 100),
    ],
    common,
  )
  const effects = fields(
    'effect-fields',
    [
      slider('brightness', '亮度', 25, 160),
      slider('blur', '模糊', 0, 28, ' px'),
    ],
    common,
  )
  const overlay = fields(
    'overlay-fields',
    [
      slider('overlay', '遮罩不透明度', 0, 90),
      { key: 'overlayColor', label: '遮罩颜色', type: 'color' },
      { key: 'canvas', label: '背景底色', type: 'color' },
    ],
    common,
  )
  const directions: [keyof Crop, string][] = [
    ['top', '裁掉上边'],
    ['right', '裁掉右边'],
    ['bottom', '裁掉下边'],
    ['left', '裁掉左边'],
  ]
  const crop = fields(
    'crop-fields',
    directions.map(([key, label]) => slider(key, label, 0, 45)),
    (key, value, commit) => {
      const id = activeCrop
      if (id)
        set((config) => {
          config.wallpaper.crops[id] = {
            ...(config.wallpaper.crops[id] ?? emptyCrop),
            [key]: value,
          }
        }, commit)
    },
  )

  function updateControls() {
    const options = get().wallpaper
    for (const button of sources.querySelectorAll<HTMLButtonElement>('button'))
      button.setAttribute(
        'aria-pressed',
        String(button.dataset.source === options.source),
      )
    directoryOptions.update(options)
    rotation.update(options)
    rotation.disabled('minutes', options.rotation !== 'timer')
    placement.update(options)
    effects.update(options)
    overlay.update(options)
    crop.update(
      activeCrop ? (options.crops[activeCrop] ?? emptyCrop) : emptyCrop,
    )
    visible(
      byId('rotation-card'),
      ['uploads', 'directory'].includes(options.source),
    )
    visible(byId('composition-card'), options.source !== 'none')
    visible(byId('crop-details'), !!activeCrop)
    for (const field of ['brightness', 'blur'])
      effects.disabled(field, options.source === 'none')
    for (const field of ['overlay', 'overlayColor'])
      overlay.disabled(field, options.source === 'none')
  }

  function releaseGallery() {
    galleryRevision++
    for (const url of galleryUrls) URL.revokeObjectURL(url)
    galleryUrls = []
    itemsOnPage = ''
    grid.replaceChildren()
  }

  async function gallery(list: Album, fresh: boolean) {
    const pageCount = Math.ceil(list.entries.length / PAGE_SIZE)
    page = Math.max(0, Math.min(page, pageCount - 1))
    visible(grid, list.entries.length > 0)
    visible(byId('library-pagination'), pageCount > 1)
    byId('page-number').textContent = page + 1 + ' / ' + pageCount
    byId<HTMLButtonElement>('page-prev').disabled = page === 0
    byId<HTMLButtonElement>('page-next').disabled = page + 1 >= pageCount
    const entries = list.entries.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)
    const keys = JSON.stringify([
      list.scope,
      ...entries.map((entry) => entry.id),
    ])
    if (itemsOnPage !== keys) {
      releaseGallery()
      itemsOnPage = keys
      for (const entry of entries) {
        const card = document.createElement('div')
        card.className = 'library-item'
        const button = document.createElement('button')
        button.type = 'button'
        button.className = 'library-select'
        button.dataset.id = entry.id
        button.title = entry.name
        button.innerHTML =
          '<span class="thumb">' +
          icon('image') +
          '</span><span class="file-name"></span>'
        button.querySelector('.file-name')!.textContent = entry.name
        button.onclick = () => {
          void chooseEntry(entry)
        }
        card.append(button)
        if (!list.folder) {
          const remove = document.createElement('button')
          remove.type = 'button'
          remove.className = 'library-delete'
          remove.setAttribute('aria-label', '删除 ' + entry.name)
          remove.title = '删除图片'
          remove.innerHTML = icon('trash')
          remove.onclick = async () => {
            if (
              !(await confirm(
                '删除图片',
                '从栖页移除「' + entry.name + '」？',
                '删除图片',
              ))
            )
              return
            try {
              await removeUpload(entry.id)
              set((config) => {
                delete config.wallpaper.crops[entry.cropId]
              })
              void refresh(true)
            } catch {
              toast(t('saveError'))
            }
          }
          card.append(remove)
        }
        grid.append(card)
      }
      fresh = true
    }
    const buttons = Array.from(
      grid.querySelectorAll<HTMLButtonElement>('.library-select'),
    )
    for (const button of buttons)
      button.setAttribute(
        'aria-pressed',
        String(button.dataset.id === selected?.id),
      )
    if (!fresh) return
    const ticket = ++galleryRevision
    // Renders one thumbnail at a time and keeps only the current page of object URLs.
    for (const [index, entry] of entries.entries()) {
      if (ticket !== galleryRevision || document.hidden) break
      const thumb = buttons[index].querySelector('.thumb')!
      const previous = thumb.querySelector('img')
      try {
        const asset = await derivative(
          list,
          entry,
          256,
          'thumb',
          previous?.dataset.key,
        )
        if (!asset) continue
        if (ticket !== galleryRevision) {
          URL.revokeObjectURL(asset.url)
          break
        }
        if (previous) {
          URL.revokeObjectURL(previous.src)
          galleryUrls = galleryUrls.filter((url) => url !== previous.src)
          previous.remove()
        }
        const image = new Image()
        image.alt = ''
        image.dataset.key = asset.key
        image.decoding = 'async'
        image.src = asset.url
        thumb.append(image)
        galleryUrls.push(asset.url)
      } catch {
        /* Keep the placeholder for unavailable images. */
      }
    }
  }

  async function chooseEntry(entry: Entry) {
    const list = current
    if (!list) return
    try {
      const options = get().wallpaper
      await select(list, options, 'id:' + entry.id)
      if (list !== current || get().wallpaper.source !== options.source) return
      selected = entry
      activeCrop = entry.cropId
      updateControls()
      void gallery(list, false)
      await show(list, entry)
    } catch {
      toast(t('imageUnavailable'))
    }
  }

  function pause() {
    watcher?.()
    watcher = undefined
    watched = undefined
  }

  async function refresh(force = false, scanned?: Album) {
    const request = ++revision
    const options = get().wallpaper
    const source = options.source
    const local = source === 'uploads' || source === 'directory'
    const directory = source === 'directory'
    const modeChanged =
      directory &&
      current?.folder &&
      current.includeSubfolders !== options.includeSubfolders
    visible(libraryTools, local)
    visible(directoryFields, directory)
    if (shownSource !== source || modeChanged) {
      visible(grid, false)
      visible(byId('library-pagination'), false)
      shownSource = source
    }
    if (modeChanged) releaseGallery()
    visible(addButton, source === 'uploads')
    visible(chooseButton, directory)
    visible(refreshButton, directory)
    if (!directory) {
      visible(pathForm, false)
      visible(byId('forget-directory'), false)
      visible(permissionButton, false)
    }
    if (!directory || current?.includeSubfolders !== options.includeSubfolders)
      pause()
    if (!local) {
      current = selected = undefined
      activeCrop = source === 'builtin' ? 'builtin' : undefined
      releaseGallery()
      updateControls()
      await show()
      return
    }

    if (directory && force)
      byId('library-status').textContent = '正在扫描文件夹…'
    const list = scanned ?? (await album(options, force))
    if (request !== revision) return
    if (!scanned || pathFolderId !== list.folder?.id) {
      const savedPath = list.folder?.absolutePath ?? ''
      if (
        pathFolderId !== list.folder?.id ||
        pathInput.value === pathInput.defaultValue
      ) {
        pathInput.value = savedPath
        pathInput.setCustomValidity('')
      }
      pathFolderId = list.folder?.id
      pathInput.defaultValue = savedPath
      visible(pathForm, !!list.folder)
    }
    if (
      current?.scope !== list.scope ||
      current.includeSubfolders !== list.includeSubfolders
    )
      page = 0
    current = list
    if (watched !== list.scope || list.issue === t('folderPermission')) pause()
    if (
      list.folder &&
      list.indexedAt !== undefined &&
      !watcher &&
      !document.hidden
    ) {
      watcher = watchFolder(
        list.folder,
        list.indexedAt,
        options.includeSubfolders,
        (updated) => {
          void refresh(false, updated).catch(() => toast(t('imageUnavailable')))
        },
      )
      watched = list.scope
    }
    const selectedId = state(list.scope).id
    selected =
      list.entries.find((entry) => entry.id === selectedId) ?? list.entries[0]
    if (selected && selected.id !== selectedId)
      await select(list, get().wallpaper, 'sync')
    if (request !== revision) return
    activeCrop = selected?.cropId
    byId('library-title').textContent =
      list.folder?.handle.name ?? (directory ? '本地文件夹' : '本地图片')
    byId('library-status').textContent =
      list.folder && list.issue === t('folderPermission')
        ? t('folderPermissionLongTerm')
        : list.issue ?? list.entries.length + ' 张图片'
    refreshButton.disabled = !list.folder
    visible(byId('forget-directory'), !!list.folder)
    visible(
      permissionButton,
      !!list.folder && list.issue === t('folderPermission'),
    )
    updateControls()
    void gallery(list, force || !!scanned)
    await show(list, selected)
  }

  function refreshSafely(force = false) {
    void refresh(force).catch(() => toast(t('imageUnavailable')))
  }

  sources.addEventListener('click', (event) => {
    const source = (event.target as HTMLElement).closest<HTMLButtonElement>(
      'button',
    )?.dataset.source as Source | undefined
    if (!source || source === get().wallpaper.source) return
    if (
      set((config) => {
        config.wallpaper.source = source
      })
    )
      refreshSafely()
  })
  byId('reset-placement').onclick = () => {
    const id = activeCrop
    set((config) => {
      Object.assign(config.wallpaper, {
        fit: 'cover',
        zoom: 100,
        x: 50,
        y: 50,
      } satisfies Partial<SourceConfig>)
      if (id) delete config.wallpaper.crops[id]
    })
    updateControls()
  }
  addButton.onclick = () => upload.click()
  upload.onchange = async () => {
    const files = Array.from(upload.files ?? [])
    if (!files.length || uploading) return
    uploading = true
    addButton.disabled = true
    let accepted = 0
    let first: Entry | undefined
    try {
      for (const [index, file] of files.entries()) {
        byId('library-status').textContent =
          '正在添加 ' + (index + 1) + ' / ' + files.length
        try {
          const entry = await addUpload(file)
          accepted++
          first ??= entry
        } catch {
          /* Continue the batch. */
        }
      }
      const options = get().wallpaper
      if (first && options.source === 'uploads') {
        const list = await album(options)
        if (get().wallpaper.source === 'uploads')
          await select(list, get().wallpaper, 'id:' + first.id)
      }
      toast(
        '已添加 ' +
          accepted +
          ' 张图片' +
          (accepted < files.length
            ? '，' + (files.length - accepted) + ' 张无法添加。'
            : '。'),
      )
      refreshSafely()
    } catch {
      toast(t('saveError'))
    } finally {
      addButton.disabled = false
      uploading = false
      upload.value = ''
    }
  }
  chooseButton.onclick = async () => {
    try {
      await pickFolder()
      refreshSafely(true)
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
      toast(
        error instanceof Error && error.message.startsWith('当前浏览器')
          ? error.message
          : '无法打开文件夹。请尝试选择其他目录。',
      )
    }
  }
  pathInput.oninput = () => pathInput.setCustomValidity('')
  pathForm.onsubmit = async (event) => {
    event.preventDefault()
    const folderId = pathFolderId
    if (!folderId) return
    const input = pathInput.value.trim()
    const path = normalizeFolderPath(input)
    if (input && !path) {
      pathInput.setCustomValidity('请输入文件夹的绝对路径。')
      pathInput.reportValidity()
      return
    }
    try {
      if (!(await saveFolderPath(folderId, path))) {
        toast('壁纸文件夹已更换，请重新填写路径。')
        refreshSafely()
        return
      }
      if (pathFolderId === folderId) {
        if (pathInput.value.trim() === input) pathInput.value = path ?? ''
        pathInput.defaultValue = path ?? ''
      }
      toast(t('saved'))
    } catch {
      toast(t('saveError'))
    }
  }
  permissionButton.onclick = async () => {
    const folder = current?.folder
    if (!folder) return
    try {
      const permission = await requestFolderAccess(folder)
      if (permission !== 'granted') toast(t('folderPermissionAgain'))
      refreshSafely(true)
    } catch {
      toast(t('folderPermission'))
    }
  }
  byId('forget-directory').onclick = async () => {
    if (
      !(await confirm('断开文件夹', '移除栖页保存的文件夹关联？', '断开连接'))
    )
      return
    try {
      await removeFolder()
      refreshSafely(true)
    } catch {
      toast(t('saveError'))
    }
  }
  refreshButton.onclick = () => refreshSafely(true)
  byId('page-prev').onclick = () => {
    if (current) {
      page--
      void gallery(current, true)
    }
  }
  byId('page-next').onclick = () => {
    if (current) {
      page++
      void gallery(current, true)
    }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause()
    else if (
      get().wallpaper.source === 'directory' ||
      get().wallpaper.source === 'uploads'
    )
      refreshSafely()
  })
  window.addEventListener('focus', () => {
    if (watched && get().wallpaper.source === 'directory') refreshSafely()
  })
  window.addEventListener('pagehide', (event) => {
    if (!event.persisted) {
      pause()
      releaseGallery()
    }
  })
  return { refresh: refreshSafely, update: updateControls }
}
