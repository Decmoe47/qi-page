import './base.css'
import './newtab.css'
import {
  applyTheme,
  CONFIG_KEY,
  loadConfig,
  normalizeShortcut,
  saveConfig,
  STATE_KEY,
  type ShortcutAction,
} from './config'
import { t } from './i18n'
import { checkForUpdate, markNotified } from './update'
import { byId, icons, notice, visible } from './ui'
import { builtInSize, builtInUrl, wallpaperView } from './wallpaper/image'
import type { localTab } from './wallpaper/local-tab'
import type { search } from './search'
import type { Command } from './palette'

const host = byId('wallpaper')
const view = wallpaperView(host)
const toast = notice(byId('toast'))
const searchRoot = byId('search')
const reconnectButton = byId<HTMLButtonElement>('folder-reconnect')
const initialNavigation = performance.getEntriesByType('navigation')[0] as
  PerformanceNavigationTiming | undefined
let config = loadConfig()
let searchUI: ReturnType<typeof search> | undefined
let local: ReturnType<typeof localTab> | undefined
let cleanupClock: (() => void) | undefined
let paletteOpening = false
let revisions = 0
let activeSource: typeof config.wallpaper.source | undefined
let clockKey = ''
let clockRevision = 0

function label(
  text: string,
  count: number,
  issue?: string,
  canReconnect = false,
) {
  byId('wall-name').textContent = text
  byId('wall-kind').textContent =
    issue ??
    (activeSource === 'builtin'
      ? '内置壁纸'
      : activeSource === 'none'
        ? '壁纸已关闭'
        : activeSource === 'directory'
          ? t('directory')
          : t('uploads'))
  visible(
    byId('wall-switch'),
    config.appearance.wallpaperButton && count > 1,
  )
  visible(reconnectButton, canReconnect)
}

function invoke(action: ShortcutAction) {
  switch (action) {
    case 'search':
      searchUI?.focus()
      break
    case 'palette':
      void palette()
      break
    case 'settings':
      location.assign('./settings.html')
      break
    case 'next':
    case 'previous':
      if (local?.canSwitch()) void local.refresh(action)
      break
    case 'theme': {
      const updated = loadConfig()
      const dark =
        updated.appearance.theme === 'dark' ||
        (updated.appearance.theme === 'system' &&
          matchMedia('(prefers-color-scheme: dark)').matches)
      updated.appearance.theme = dark ? 'light' : 'dark'
      try {
        saveConfig(updated)
        void render()
      } catch {
        toast(t('saveError'))
      }
      break
    }
  }
}

async function copyWallpaperPath() {
  try {
    const image = await local?.currentPath()
    if (!image) {
      toast(t('noWallpaperPath'))
      return
    }
    if (!image.path) {
      toast(t('wallpaperPathMissing'))
      return
    }
    await navigator.clipboard.writeText(image.path)
    toast(t('wallpaperPathCopied'))
  } catch {
    toast(t('copyWallpaperPathError'))
  }
}

globalThis.chrome?.runtime?.onMessage.addListener((message) => {
  switch (message?.newTabMenu) {
    case 'copy-wallpaper-path':
      void copyWallpaperPath()
      break
    case 'settings':
      invoke('settings')
      break
    case 'previous':
    case 'next':
      if (local?.canSwitch()) invoke(message.newTabMenu)
      else toast(t('noOtherWallpaper'))
      break
  }
})

async function palette() {
  if (paletteOpening) return
  paletteOpening = true
  try {
    const { openPalette } = await import('./palette')
    const cmd = (
      label: string,
      action: ShortcutAction,
      icon: Command['icon'],
      match: string,
    ): Command => ({
      label,
      icon,
      match,
      shortcut: config.shortcuts.enabled ? config.shortcuts[action] : undefined,
      run: () => invoke(action),
    })
    const commands = [
      cmd('打开设置', 'settings', 'sliders', 'preferences'),
      cmd('切换深浅主题', 'theme', 'grid', 'theme'),
    ]
    if (config.search.mode !== 'hidden')
      commands.unshift(cmd('聚焦搜索框', 'search', 'search', 'search'))
    if (local?.canSwitch())
      commands.push(
        cmd(t('previous'), 'previous', 'left', 'wallpaper'),
        cmd(t('next'), 'next', 'right', 'wallpaper'),
      )
    commands.push({
      label: '管理壁纸',
      match: 'wallpaper',
      icon: 'image',
      run: () => location.assign('./settings.html#wallpaper'),
    })
    openPalette(
      commands,
      config.search.mode === 'hidden'
        ? undefined
        : async (text) => {
            try {
              await (await import('./search')).submitQuery(text, config.search)
            } catch {
              toast(t('searchError'))
            }
          },
    )
  } catch {
    toast('命令面板打开失败。')
  } finally {
    paletteOpening = false
  }
}

async function render(first = false) {
  const revision = ++revisions
  config = loadConfig()
  const current = config
  applyTheme(current.appearance.theme)
  if (current.shortcuts.enabled)
    document.addEventListener('keydown', shortcutKey)
  else document.removeEventListener('keydown', shortcutKey)
  visible(byId('brand'), current.appearance.brand)
  visible(
    byId('top-controls'),
    current.appearance.paletteButton || current.appearance.settingsButton,
  )
  visible(byId('open-palette'), current.appearance.paletteButton)
  visible(byId('open-settings'), current.appearance.settingsButton)
  visible(byId('wall-credit'), current.appearance.credit)
  const showSearchHint =
    current.shortcuts.enabled &&
    !!current.shortcuts.search &&
    current.search.mode !== 'hidden'
  const showPaletteHint =
    current.shortcuts.enabled && !!current.shortcuts.palette
  visible(
    byId('key-hints'),
    current.appearance.hints && (showSearchHint || showPaletteHint),
  )
  visible(byId('hint-search'), showSearchHint)
  visible(byId('hint-palette'), showPaletteHint)
  byId('hint-search').querySelector('kbd')!.textContent =
    current.shortcuts.search === 'Space'
      ? '空格'
      : current.shortcuts.search
  byId('hint-palette').querySelector('kbd')!.textContent =
    current.shortcuts.palette

  const clockSettings = JSON.stringify(current.appearance)
  if (clockSettings !== clockKey) {
    const clockRequest = ++clockRevision
    clockKey = clockSettings
    cleanupClock?.()
    visible(byId('clock'), current.appearance.clock)
    if (current.appearance.clock)
      void import('./clock')
        .then((module) => {
          if (clockRequest === clockRevision)
            cleanupClock = module.clock(byId('clock'), current.appearance)
        })
        .catch(() => toast('时钟加载失败。'))
  }

  if (current.search.mode === 'hidden') {
    searchUI?.destroy()
    searchUI = undefined
  } else
    void import('./search')
      .then((module) => {
        if (revision !== revisions) return
        searchUI ??= module.search(searchRoot, toast, () => {
          void render()
        })
        searchUI.update(current.search)
        if (
          first &&
          current.search.autofocus &&
          initialNavigation?.type !== 'back_forward' &&
          document.activeElement === document.body
        )
          searchUI.focus()
      })
      .catch(() => toast('搜索框加载失败。'))

  const source = current.wallpaper.source
  view.update(current.wallpaper)
  if (source !== activeSource) {
    visible(byId('wall-switch'), false)
    visible(reconnectButton, false)
  }
  activeSource = source
  if (source === 'builtin' || source === 'none') {
    local?.stop()
    local = undefined
    view.update(current.wallpaper, 'builtin')
    try {
      await view.show(
        source === 'builtin'
          ? { key: 'builtin', url: builtInUrl, ...builtInSize }
          : undefined,
      )
    } catch {
      if (revision === revisions) toast(t('imageUnavailable'))
    }
    if (revision === revisions)
      label(source === 'builtin' ? t('builtin') : t('noWallpaper'), 0)
    return
  }
  try {
    const { localTab } = await import('./wallpaper/local-tab')
    if (revision !== revisions) return
    local ??= localTab(host, view, label)
    local.update(
      current.wallpaper,
      first && initialNavigation?.type !== 'back_forward' ? 'startup' : 'tick',
    )
  } catch {
    if (revision === revisions)
      label(t('imageUnavailable'), 0, t('imageUnavailable'))
  }
}

byId('open-palette').onclick = byId('hint-palette').onclick = () =>
  invoke('palette')
byId('hint-search').onclick = () => invoke('search')
const inert =
  'a, button, input, label, select, summary, textarea, [contenteditable], [role="button"]'
document.addEventListener('click', (event) => {
  if (event.button !== 0 || !searchUI || !config.search.clickFocus) return
  if (document.querySelector('dialog[open]')) return
  const target = event.target as Element | null
  if (!target || target.closest(inert)) return
  searchUI.focus()
})
byId('wall-next').onclick = () => invoke('next')
byId('wall-prev').onclick = () => invoke('previous')
reconnectButton.onclick = async () => {
  if (!local) return
  reconnectButton.disabled = true
  try {
    if (!(await local.reconnect())) toast(t('folderPermissionAgain'))
  } catch {
    toast(t('folderPermissionAgain'))
  } finally {
    reconnectButton.disabled = false
  }
}

function shortcutKey(event: KeyboardEvent) {
  if (
    event.defaultPrevented ||
    event.isComposing ||
    event.repeat ||
    document.querySelector('dialog[open]')
  )
    return
  const key = ['Control', 'Alt', 'Meta', 'Shift'].includes(event.key)
    ? ''
    : event.code === 'Space'
      ? 'Space'
      : event.key
  const shortcut = normalizeShortcut(
    [
      event.ctrlKey && 'Ctrl',
      event.altKey && 'Alt',
      event.shiftKey && 'Shift',
      event.metaKey && 'Meta',
      key,
    ]
      .filter(Boolean)
      .join('+'),
  )
  if (!shortcut) return
  const action = (
    Object.keys(config.shortcuts) as (keyof typeof config.shortcuts)[]
  ).find(
    (item) => item !== 'enabled' && config.shortcuts[item] === shortcut,
  ) as ShortcutAction | undefined
  if (!action || (action === 'search' && !searchUI)) return
  if ((action === 'next' || action === 'previous') && !local?.canSwitch())
    return
  if (
    !event.ctrlKey &&
    !event.altKey &&
    !event.metaKey &&
    (event.target as HTMLElement).closest(
      'input, textarea, select, button, a, [contenteditable], [role="button"]',
    )
  )
    return
  event.preventDefault()
  invoke(action)
}

window.addEventListener('storage', (event) => {
  if (event.key === CONFIG_KEY || event.key === null) void render()
  if (local && (event.key === STATE_KEY || event.key === 'qi.library.v1')) {
    if (!document.hidden)
      void local.refresh()
  }
})
document.addEventListener('visibilitychange', () => local?.visibility())
window.addEventListener('focus', () => {
  if (activeSource === 'directory') void local?.refresh('tick')
})
window.addEventListener('resize', () => local?.resize(), { passive: true })
window.addEventListener('pagehide', (event) => {
  if (!event.persisted) {
    local?.stop()
    view.destroy()
    cleanupClock?.()
  }
})
window.addEventListener('pageshow', (event) => {
  if (event.persisted) local?.visibility()
})

async function notifyUpdate() {
  const result = await checkForUpdate()
  if (!result.ok || !result.info.available || result.info.notified) return
  markNotified(result.info.latest)
  toast('栖页 v' + result.info.latest + ' 已发布，可在设置中查看更新。')
}

const pageUrl = new URL(location.href)
const wantsFocus =
  pageUrl.protocol === 'chrome-extension:' &&
  config.search.autofocus &&
  config.search.mode !== 'hidden' &&
  initialNavigation?.type === 'navigate' &&
  !document.hidden
if (wantsFocus && !pageUrl.searchParams.has('search-focus')) {
  // Chromium keeps keyboard focus in the omnibox until the document commits a
  // navigation, so typing straight into the search box needs a navigation of
  // its own. The address bar then shows this extension URL; keeping it empty
  // and taking the keystrokes are mutually exclusive.
  pageUrl.searchParams.set('search-focus', '1')
  location.replace(pageUrl.href)
} else {
  icons()
  void render(true)
  window.setTimeout(() => void notifyUpdate(), 4000)
}
