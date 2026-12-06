import { type SourceConfig } from '../config'
import { t } from '../i18n'
import { imageSize, type wallpaperView } from './image'
import {
  album,
  type Album,
  cachedFolderWallpaper,
  derivative,
  type Entry,
  requestFolderAccess,
  select,
  state,
  watchFolder,
} from './library'

export function localTab(
  host: HTMLElement,
  view: ReturnType<typeof wallpaperView>,
  label: (
    text: string,
    count: number,
    issue?: string,
    canReconnect?: boolean,
  ) => void,
) {
  let settings: SourceConfig
  let generation = 0
  let rotation = 0
  let resize = 0
  let folderScope: string | undefined
  let stopWatching: (() => void) | undefined
  let current: Entry | undefined
  let recoveryFolder: Album['folder']
  let listSize = 0

  function stop() {
    ++generation
    clearTimeout(rotation)
    clearTimeout(resize)
    stopWatching?.()
    stopWatching = undefined
    folderScope = undefined
    current = undefined
    recoveryFolder = undefined
    listSize = 0
  }

  function schedule(scope: string) {
    clearTimeout(rotation)
    if (document.hidden || settings.rotation !== 'timer' || listSize < 2) return
    const remaining = state(scope).at + settings.minutes * 60000 - Date.now()
    rotation = window.setTimeout(
      () => {
        void refresh('tick')
      },
      Math.max(50, remaining),
    )
  }

  async function refresh(action = 'sync', freshness = 15000) {
    const request = ++generation
    clearTimeout(rotation)
    const options = settings
    if (!options || !['uploads', 'directory'].includes(options.source)) return
    try {
      const list = await album(options.source, freshness)
      if (request !== generation) return
      if (
        folderScope !== list.scope ||
        document.hidden ||
        list.issue === t('folderPermission')
      ) {
        stopWatching?.()
        stopWatching = undefined
        folderScope = undefined
      }
      if (
        list.folder &&
        !document.hidden &&
        !stopWatching &&
        list.issue !== t('folderPermission')
      ) {
        folderScope = list.scope
        stopWatching = watchFolder(list.folder, () => {
          void refresh('tick', 0)
        })
      }

      listSize = list.entries.length
      recoveryFolder =
        list.issue === t('folderPermission') ? list.folder : undefined
      const selected = await select(list, options, action)
      if (request !== generation) return
      if (!selected) {
        current = undefined
        if (recoveryFolder && list.permission === 'prompt') {
          const cached = await cachedFolderWallpaper(list).catch(
            () => undefined,
          )
          if (request !== generation) {
            if (cached) URL.revokeObjectURL(cached.asset.url)
            return
          }
          if (cached) {
            try {
              await view.show(cached.asset, cached.entry.cropId)
              if (request !== generation) return
              current = cached.entry
              view.update(settings, current.cropId)
              label(current.name, 0, t('cachedFolderWallpaper'), true)
              return
            } catch {
              if (request !== generation) return
            }
          }
        }
        await view.show()
        label(
          list.folder?.handle.name ??
            (options.source === 'uploads' ? t('uploads') : t('directory')),
          listSize,
          list.issue,
          !!recoveryFolder,
        )
        return
      }

      const index = list.entries.indexOf(selected)
      const step = action === 'previous' ? -1 : 1
      for (let offset = 0; offset < list.entries.length; offset++) {
        const entry =
          list.entries[
            (index + offset * step + list.entries.length) % list.entries.length
          ]
        try {
          const asset = await derivative(
            list,
            entry,
            imageSize(host, options, entry.cropId),
            'display',
            view.key(),
          )
          if (request !== generation) {
            if (asset) URL.revokeObjectURL(asset.url)
            return
          }
          if (asset) await view.show(asset, entry.cropId)
          if (request !== generation) return
          if (offset) await select(list, options, 'id:' + entry.id, selected.id)
          if (request !== generation) return
          current = entry
          view.update(settings, entry.cropId)
          label(entry.name, listSize)
          schedule(list.scope)
          return
        } catch {
          if (request !== generation) return
        }
      }

      current = undefined
      await view.show()
      label(t('imageUnavailable'), listSize, t('imageUnavailable'))
    } catch {
      if (request !== generation) return
      current = undefined
      recoveryFolder = undefined
      await view.show()
      label(t('imageUnavailable'), 0, t('imageUnavailable'))
    }
  }

  return {
    refresh,
    async reconnect() {
      if (!recoveryFolder) return false
      const permission = await requestFolderAccess(recoveryFolder)
      await refresh('sync', 0)
      return permission === 'granted'
    },
    update(options: SourceConfig, action: string) {
      if (settings?.source !== options.source) {
        stop()
        void view.show()
      }
      settings = options
      view.update(settings, current?.cropId)
      void refresh(action)
    },
    resize() {
      if (!current || recoveryFolder || document.hidden) return
      clearTimeout(resize)
      resize = window.setTimeout(() => {
        void refresh('sync')
      }, 220)
    },
    visibility() {
      if (document.hidden) {
        clearTimeout(rotation)
        clearTimeout(resize)
        stopWatching?.()
        stopWatching = undefined
        folderScope = undefined
      } else if (settings) void refresh('tick', 0)
    },
    stop,
    canSwitch: () => listSize > 1,
  }
}
