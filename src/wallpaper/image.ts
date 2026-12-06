import { emptyCrop, type Crop, type SourceConfig } from '../config'
export type Asset = { data: Blob; width: number; height: number }
export type Display = {
  url: string
  key: string
  disposable?: boolean
  width?: number
  height?: number
}

export const builtInUrl = './wallpapers/mist.webp'
export const builtInSize = { width: 1672, height: 941 }

export function imageSize(view: HTMLElement, style: SourceConfig, id: string) {
  const crop = style.crops[id] ?? emptyCrop
  const remaining = Math.min(
    1 - (crop.left + crop.right) / 100,
    1 - (crop.top + crop.bottom) / 100,
  )
  const target =
    (Math.max(view.clientWidth, view.clientHeight) *
      Math.min(window.devicePixelRatio || 1, 3) *
      Math.max(1, style.zoom / 100)) /
    remaining
  return (
    [480, 768, 1080, 1440, 1920, 2560, 3200, 4096].find(
      (size) => size >= target,
    ) ?? 4096
  )
}

export function blobDisplay(asset: Asset, key: string): Display {
  return {
    key,
    url: URL.createObjectURL(asset.data),
    disposable: true,
    width: asset.width,
    height: asset.height,
  }
}

function release(asset?: Display) {
  if (asset?.disposable) URL.revokeObjectURL(asset.url)
}

function position(
  frame: HTMLElement,
  image: HTMLImageElement,
  host: HTMLElement,
  style: SourceConfig,
  crop: Crop,
  asset: Display,
) {
  const remainX = 1 - (crop.left + crop.right) / 100
  const remainY = 1 - (crop.top + crop.bottom) / 100
  const width = (asset.width ?? image.naturalWidth) * remainX
  const height = (asset.height ?? image.naturalHeight) * remainY
  const w = host.clientWidth,
    h = host.clientHeight,
    zoom = style.zoom / 100
  if (!width || !height || !w || !h) return
  const fit =
    style.fit === 'cover'
      ? Math.max(w / width, h / height)
      : style.fit === 'contain'
        ? Math.min(w / width, h / height)
        : 1 / (devicePixelRatio || 1)
  const fw = (style.fit === 'fill' ? w : width * fit) * zoom
  const fh = (style.fit === 'fill' ? h : height * fit) * zoom
  frame.style.width = fw + 'px'
  frame.style.height = fh + 'px'
  frame.style.left = ((w - fw) * style.x) / 100 + 'px'
  frame.style.top = ((h - fh) * style.y) / 100 + 'px'
  image.style.width = 100 / remainX + '%'
  image.style.height = 100 / remainY + '%'
  image.style.left = -crop.left / remainX + '%'
  image.style.top = -crop.top / remainY + '%'
}

export function wallpaperView(host: HTMLElement) {
  const frame = host.querySelector<HTMLElement>('.wall-frame')!
  let current: Display | undefined
  let image: HTMLImageElement | undefined
  let pending: { asset: Display; image: HTMLImageElement } | undefined
  let style: SourceConfig | undefined
  let id = 'builtin'

  const layout = () => {
    if (image && style && current)
      position(frame, image, host, style, style.crops[id] ?? emptyCrop, current)
  }
  const observer = new ResizeObserver(layout)
  const cancel = () => {
    if (!pending) return
    pending.image.removeAttribute('src')
    release(pending.asset)
    pending = undefined
  }

  const update = (settings: SourceConfig, cropId: string = id) => {
    style = settings
    id = cropId
    host.style.backgroundColor = style.canvas
    const brightness =
      style.brightness === 100 ? '' : 'brightness(' + style.brightness + '%)'
    const blur = style.blur ? 'blur(' + style.blur + 'px)' : ''
    host.style.setProperty(
      '--wall-filter',
      [brightness, blur].filter(Boolean).join(' ') || 'none',
    )
    host.style.setProperty('--wall-tint', style.overlayColor)
    host.style.setProperty('--wall-shade', (style.overlay / 100).toString())
    layout()
  }

  return {
    update,
    key: () => current?.key,
    async show(asset?: Display, cropId = 'builtin') {
      cancel()
      if (asset?.key && current?.key === asset.key) {
        release(asset)
        id = cropId
        layout()
        return
      }
      if (!asset) {
        observer.disconnect()
        frame.replaceChildren()
        host.classList.remove('has-wall')
        release(current)
        current = undefined
        image = undefined
        return
      }
      const incoming = new Image()
      incoming.alt = ''
      incoming.decoding = 'async'
      pending = { asset, image: incoming }
      incoming.src = asset.url
      try {
        await incoming.decode()
      } catch (error) {
        if (pending?.image !== incoming) return
        cancel()
        throw error
      }
      if (pending?.image !== incoming) return
      pending = undefined
      release(current)
      current = asset
      image = incoming
      id = cropId
      frame.replaceChildren(image)
      host.classList.add('has-wall')
      layout()
      observer.observe(host)
    },
    destroy() {
      cancel()
      observer.disconnect()
      release(current)
      current = undefined
      image = undefined
      frame.replaceChildren()
    },
  }
}
