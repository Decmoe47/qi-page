export type Source = 'builtin' | 'none' | 'uploads' | 'directory'
export type Fit = 'cover' | 'contain' | 'fill' | 'center'
export type Theme = 'system' | 'light' | 'dark'
export type Engine = {
  id: string
  name: string
  url: string
  icon?: string
}
export type Crop = { top: number; right: number; bottom: number; left: number }

export const CONFIG_KEY = 'qi.config.v1'
export const STATE_KEY = 'qi.wallpaper.v1'
export const emptyCrop: Crop = { top: 0, right: 0, bottom: 0, left: 0 }

export const engines: Engine[] = [
  {
    id: 'google',
    name: 'Google',
    url: 'https://www.google.com/search?q={query}',
  },
  { id: 'bing', name: 'Bing', url: 'https://www.bing.com/search?q={query}' },
  { id: 'baidu', name: '百度', url: 'https://www.baidu.com/s?wd={query}' },
]

export const defaults = {
  wallpaper: {
    source: 'builtin' as Source,
    includeSubfolders: false,
    order: 'sequence' as 'sequence' | 'random',
    rotation: 'timer' as 'off' | 'timer' | 'newtab',
    minutes: 30,
    fit: 'cover' as Fit,
    zoom: 100,
    x: 50,
    y: 50,
    brightness: 100,
    blur: 0,
    overlay: 27,
    overlayColor: '#102524',
    canvas: '#142c2b',
    crops: {} as Record<string, Crop>,
  },
  search: {
    mode: 'always' as 'always' | 'hover' | 'hidden',
    engine: 'default',
    engines: [] as Engine[],
    x: 50,
    y: 55,
    width: 610,
    height: 60,
    radius: 18,
    opacity: 93,
    frosted: false,
    frostBlur: 14,
    followTheme: true,
    background: '#f8faf7',
    border: '#ffffff',
    borderWidth: 1,
    shadow: 22,
    font: 'system' as 'system' | 'serif' | 'mono',
    fontSize: 15,
    text: '#1e3330',
    placeholder: '搜索或输入网址',
    icon: 'engine' as 'engine' | 'none',
    submit: true,
    newTab: false,
    openUrl: true,
    history: false,
    autofocus: false,
    clickFocus: false,
  },
  appearance: {
    theme: 'system' as Theme,
    brand: true,
    clock: true,
    date: true,
    seconds: false,
    timeFormat: '24' as '24' | '12',
    paletteButton: true,
    settingsButton: true,
    wallpaperButton: true,
    credit: true,
    hints: true,
    clockX: 50,
    clockY: 38,
    clockSize: 100,
  },
  shortcuts: {
    enabled: true,
    palette: 'Alt+K',
    search: 'Space',
    next: 'Alt+]',
    previous: 'Alt+[',
    settings: 'Alt+,',
    theme: 'Alt+T',
  },
}

export type Config = typeof defaults
export type SourceConfig = Config['wallpaper']
export type SearchConfig = Config['search']
export type ShortcutAction = Exclude<keyof Config['shortcuts'], 'enabled'>

type RecordValue = Record<string, unknown>
const record = (value: unknown): RecordValue =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as RecordValue)
    : {}

export function number(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
) {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback
}

function string(value: unknown, fallback: string, max = 120) {
  return typeof value === 'string' ? value.slice(0, max) : fallback
}

function color(value: unknown, fallback: string) {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
    ? value
    : fallback
}

function option<T extends string>(
  value: unknown,
  fallback: T,
  choices: readonly T[],
): T {
  return choices.includes(value as T) ? (value as T) : fallback
}

function boolean(value: unknown, fallback: boolean) {
  return typeof value === 'boolean' ? value : fallback
}

export function searchUrl(template: string, query: string) {
  if (!template.includes('{query}')) return
  try {
    const url = new URL(
      template.replaceAll('{query}', encodeURIComponent(query)),
    )
    if (
      ['http:', 'https:'].includes(url.protocol) &&
      !url.username &&
      !url.password
    )
      return url.href
  } catch {
    /* Invalid URL. */
  }
}

export function normalizeShortcut(value: string) {
  if (!value.trim()) return ''
  const parts = value.trim().split('+')
  const key = parts.pop()?.trim() ?? ''
  const mods = parts.map((part) => part.trim().toLowerCase())
  const known = ['ctrl', 'alt', 'shift', 'meta']
  if (
    new Set(mods).size !== mods.length ||
    mods.some((mod) => !known.includes(mod))
  )
    return
  const named = [
    'ArrowLeft',
    'ArrowRight',
    'ArrowUp',
    'ArrowDown',
    'Home',
    'End',
    'PageUp',
    'PageDown',
    'Space',
  ]
  const namedKey = named.find(
    (name) => name.toLowerCase() === key.toLowerCase(),
  )
  if (!namedKey && !/^[a-z\d/,.;\[\]'`\\=-]$/i.test(key)) return
  if (!mods.length && key !== '/' && namedKey !== 'Space') return
  return [
    ...known
      .filter((mod) => mods.includes(mod))
      .map((mod) => mod[0].toUpperCase() + mod.slice(1)),
    namedKey ?? key.toUpperCase(),
  ].join('+')
}

export function normalizeConfig(input: unknown): Config {
  const raw = record(input)
  const w = record(raw.wallpaper),
    s = record(raw.search),
    u = record(raw.appearance),
    k = record(raw.shortcuts)
  const d = defaults
  const custom = new Map<string, Engine>()
  if (Array.isArray(s.engines)) {
    for (const entry of s.engines.slice(0, 30)) {
      const item = record(entry)
      const id = string(item.id, ''),
        name = string(item.name, '', 40).trim(),
        url = string(item.url, '', 2048).trim(),
        icon = string(item.icon, '', 60000)
      if (/^custom-[\w-]+$/.test(id) && name && searchUrl(url, 'query')) {
        const safe = /^data:image\/[\w.+-]+;base64,[\w+/=]+$/.test(icon)
        custom.set(id, safe ? { id, name, url, icon } : { id, name, url })
      }
    }
  }
  const crops = Object.fromEntries(
    Object.entries(record(w.crops))
      .slice(0, 2000)
      .flatMap(([id, item]) => {
        if (
          id !== 'builtin' &&
          !/^upload:.{1,600}$/s.test(id) &&
          !/^folder:.{1,32768}$/s.test(id)
        )
          return []
        const crop = record(item)
        const safe = {
          top: number(crop.top, 0, 0, 45),
          right: number(crop.right, 0, 0, 45),
          bottom: number(crop.bottom, 0, 0, 45),
          left: number(crop.left, 0, 0, 45),
        }
        return Object.values(safe).some(Boolean) ? [[id, safe]] : []
      }),
  )
  const legacyControls = boolean(u.controls, true)
  return {
    wallpaper: {
      source: option(w.source, d.wallpaper.source, [
        'none',
        'builtin',
        'uploads',
        'directory',
      ]),
      includeSubfolders: boolean(
        w.includeSubfolders,
        d.wallpaper.includeSubfolders,
      ),
      order: option(w.order, d.wallpaper.order, ['sequence', 'random']),
      rotation: option(w.rotation, d.wallpaper.rotation, [
        'off',
        'timer',
        'newtab',
      ]),
      minutes: number(w.minutes, 30, 1, 1440),
      fit: option(w.fit, 'cover', ['cover', 'contain', 'fill', 'center']),
      zoom: number(w.zoom, 100, 50, 250),
      x: number(w.x, 50, 0, 100),
      y: number(w.y, 50, 0, 100),
      brightness: number(w.brightness, d.wallpaper.brightness, 25, 160),
      blur: number(w.blur, 0, 0, 28),
      overlay: number(w.overlay, d.wallpaper.overlay, 0, 90),
      overlayColor: color(w.overlayColor, d.wallpaper.overlayColor),
      canvas: color(w.canvas, d.wallpaper.canvas),
      crops,
    },
    search: {
      mode: option(s.mode, 'always', ['always', 'hover', 'hidden']),
      engine: option(s.engine, 'default', [
        'default',
        ...engines.map((item) => item.id),
        ...custom.keys(),
      ]),
      engines: [...custom.values()],
      x: number(s.x, 50, 0, 100),
      y: number(s.y, 55, 0, 100),
      width: number(s.width, 610, 220, 1100),
      height: number(s.height, 60, 36, 100),
      radius: number(s.radius, 18, 0, 50),
      opacity: number(s.opacity, 93, 0, 100),
      frosted: boolean(s.frosted, false),
      frostBlur: number(s.frostBlur, d.search.frostBlur, 1, 32),
      followTheme: boolean(s.followTheme, true),
      background: color(s.background, d.search.background),
      border: color(s.border, d.search.border),
      borderWidth: number(s.borderWidth, 1, 0, 6),
      shadow: number(s.shadow, 22, 0, 100),
      font: option(s.font, 'system', ['system', 'serif', 'mono']),
      fontSize: number(s.fontSize, 15, 11, 32),
      text: color(s.text, d.search.text),
      placeholder: string(s.placeholder, d.search.placeholder, 60),
      icon: option(s.icon, 'engine', ['engine', 'none']),
      submit: boolean(s.submit, true),
      newTab: boolean(s.newTab, false),
      openUrl: boolean(s.openUrl, true),
      history: boolean(s.history, false),
      autofocus: boolean(s.autofocus, false),
      clickFocus: boolean(s.clickFocus, false),
    },
    appearance: {
      theme: option(u.theme, 'system', ['system', 'light', 'dark']),
      brand: boolean(u.brand, true),
      clock: boolean(u.clock, true),
      date: boolean(u.date, true),
      seconds: boolean(u.seconds, false),
      timeFormat: option(u.timeFormat, '24', ['24', '12']),
      paletteButton: boolean(u.paletteButton, legacyControls),
      settingsButton: boolean(u.settingsButton, legacyControls),
      wallpaperButton: boolean(u.wallpaperButton, legacyControls),
      credit: boolean(u.credit, true),
      hints: boolean(u.hints, true),
      clockX: number(u.clockX, 50, 0, 100),
      clockY: number(u.clockY, 38, 0, 100),
      clockSize: number(u.clockSize, 100, 55, 140),
    },
    shortcuts: {
      enabled: boolean(k.enabled, true),
      palette:
        normalizeShortcut(string(k.palette, d.shortcuts.palette)) ??
        d.shortcuts.palette,
      search:
        normalizeShortcut(string(k.search, d.shortcuts.search)) ??
        d.shortcuts.search,
      previous:
        normalizeShortcut(string(k.previous, d.shortcuts.previous)) ??
        d.shortcuts.previous,
      next:
        normalizeShortcut(string(k.next, d.shortcuts.next)) ?? d.shortcuts.next,
      settings:
        normalizeShortcut(string(k.settings, d.shortcuts.settings)) ??
        d.shortcuts.settings,
      theme:
        normalizeShortcut(string(k.theme, d.shortcuts.theme)) ??
        d.shortcuts.theme,
    },
  }
}

export function loadConfig() {
  try {
    return normalizeConfig(
      JSON.parse(localStorage.getItem(CONFIG_KEY) || 'null'),
    )
  } catch {
    return normalizeConfig(null)
  }
}

export function saveConfig(config: Config) {
  localStorage.setItem(CONFIG_KEY, JSON.stringify(config))
}

export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme
}
