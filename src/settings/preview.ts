import type { Config } from '../config'
import { calendarDay, locale, t } from '../i18n'
import { searchStyle } from '../search-style'
import { byId, visible } from '../ui'
import {
  builtInSize,
  builtInUrl,
  imageSize,
  wallpaperView,
} from '../wallpaper/image'
import { derivative, type Album, type Entry } from '../wallpaper/library'

export function preview(getConfig: () => Config) {
  const screen = byId('preview-screen')
  const wall = screen.querySelector<HTMLElement>('.wallpaper')!
  const view = wallpaperView(wall)
  const dialog = byId<HTMLDialogElement>('preview-dialog')
  const name = byId('preview-name')
  const credit = screen.querySelector<HTMLElement>('.preview-credit')!
  const clock = screen.querySelector<HTMLElement>('.preview-clock')!
  const search = screen.querySelector<HTMLElement>('.search-position')!
  let currentAlbum: Album | undefined
  let currentEntry: Entry | undefined
  let generation = 0

  function update() {
    const config = getConfig()
    const app = config.appearance
    view.update(config.wallpaper, currentEntry?.cropId ?? 'builtin')
    searchStyle(search, config.search, true)
    visible(screen.querySelector<HTMLElement>('.preview-brand')!, app.brand)
    visible(
      screen.querySelector<HTMLElement>('.preview-palette')!,
      app.paletteButton,
    )
    visible(
      screen.querySelector<HTMLElement>('.preview-settings')!,
      app.settingsButton,
    )
    visible(
      screen.querySelector<HTMLElement>('.preview-wall')!,
      app.wallpaperButton,
    )
    visible(clock, app.clock)
    visible(credit, app.credit)
    const keys = screen.querySelector<HTMLElement>('.preview-keys')!
    visible(keys, app.hints && config.shortcuts.enabled)
    const keysList = keys.querySelectorAll('kbd')
    keysList[0].textContent = config.shortcuts.search
    keysList[0].hidden =
      !config.shortcuts.search || config.search.mode === 'hidden'
    keysList[1].textContent = config.shortcuts.palette
    keysList[1].hidden = !config.shortcuts.palette
    clock.style.setProperty('--clock-x', app.clockX + '%')
    clock.style.setProperty('--clock-y', app.clockY + '%')
    clock.style.setProperty('--clock-size', String(app.clockSize / 100))
    const now = new Date()
    clock.querySelector('time')!.textContent = new Intl.DateTimeFormat(
      app.timeFormat === '12' ? 'en-US' : locale,
      {
        hour: '2-digit',
        minute: '2-digit',
        second: app.seconds ? '2-digit' : undefined,
        hourCycle: app.timeFormat === '12' ? 'h12' : 'h23',
      },
    ).format(now)
    const day = clock.querySelector('p')!
    day.hidden = !app.date
    day.textContent = calendarDay(
      new Intl.DateTimeFormat(locale, {
        month: 'long',
        day: 'numeric',
        weekday: 'long',
      }),
      now,
    )
  }

  const resize = new ResizeObserver(() => {
    search.style.setProperty(
      '--search-scale',
      String(Math.max(0.22, screen.clientWidth / 1280)),
    )
  })
  resize.observe(screen)

  function caption(message: string) {
    name.textContent = message
    credit.lastElementChild!.textContent = message
  }

  async function load(list?: Album, entry?: Entry) {
    const request = ++generation
    currentAlbum = list
    currentEntry = entry
    const options = getConfig().wallpaper
    update()
    try {
      if (options.source === 'builtin') {
        caption(t('builtin'))
        await view.show({
          ...builtInSize,
          url: dialog.open ? builtInUrl : './wallpapers/mist-preview.webp',
          key: dialog.open ? 'full' : 'small',
        })
      } else if (options.source === 'none') {
        caption(t('noWallpaper'))
        await view.show()
      } else if (list && entry) {
        const size = dialog.open ? imageSize(wall, options, entry.cropId) : 768
        caption(entry.name)
        const asset = await derivative(list, entry, size, 'display', view.key())
        if (request !== generation) {
          if (asset) URL.revokeObjectURL(asset.url)
          return
        }
        if (asset) await view.show(asset, entry.cropId)
      } else {
        caption(list?.issue ?? '等待选择图片')
        await view.show()
      }
    } catch {
      if (request !== generation) return
      caption(t('imageUnavailable'))
      await view.show()
    }
  }

  byId('expand-preview').onclick = () => {
    byId('preview-expanded').append(screen)
    dialog.showModal()
    void load(currentAlbum, currentEntry)
  }
  dialog.onclose = () => {
    byId('preview-slot').append(screen)
    void load(currentAlbum, currentEntry)
    byId('expand-preview').focus()
  }
  return { load, update }
}
