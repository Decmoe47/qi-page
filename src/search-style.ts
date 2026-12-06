import { engines, type SearchConfig } from './config'
import { t } from './i18n'
import { icon } from './ui'

export const HISTORY_KEY = 'qi.search-history.v1'

export function engineList(options: SearchConfig) {
  return [...engines, ...options.engines]
}

export function searchStyle(
  container: HTMLElement,
  options: SearchConfig,
  preview = false,
) {
  const form = container.querySelector('form')!
  const input = form.querySelector('input')!
  const badge = form.querySelector<HTMLButtonElement>('.engine-icon')!
  const go = form.querySelector<HTMLButtonElement>('.search-go')!
  const engine = engineList(options).find((item) => item.id === options.engine)
  const vars = {
    'search-x': options.x + '%',
    'search-y': options.y + '%',
    'search-width': options.width + 'px',
    'search-height': options.height + 'px',
    'search-radius': options.radius + 'px',
    'search-opacity': options.opacity + '%',
    'search-backdrop':
      options.frosted && options.opacity < 100
        ? 'blur(calc(' + options.frostBlur + 'px * var(--search-scale)))'
        : 'none',
    'search-bg': options.followTheme
      ? 'var(--auto-search-bg)'
      : options.background,
    'search-border': options.followTheme
      ? 'var(--auto-search-border)'
      : options.border,
    'search-border-width': options.borderWidth + 'px',
    'search-shadow': options.shadow * 0.009,
    'search-font-size': options.fontSize + 'px',
    'search-text': options.followTheme
      ? 'var(--auto-search-text)'
      : options.text,
    'search-font': {
      system: 'inherit',
      serif: '"Noto Serif SC", SimSun, serif',
      mono: 'Consolas, monospace',
    }[options.font],
  }
  for (const [key, value] of Object.entries(vars))
    container.style.setProperty('--' + key, String(value))
  input.placeholder = options.placeholder
  badge.hidden = options.icon === 'none'
  badge.disabled = preview
  badge.title = (engine?.name ?? t('defaultEngine')) + ' · 切换搜索引擎'
  badge.setAttribute('aria-label', badge.title)
  badge.replaceChildren()
  if (options.icon === 'engine' && engine) {
    badge.textContent = engine.name[0].toUpperCase()
    badge.classList.add('engine-letter')
  } else {
    badge.innerHTML = icon('search')
    badge.classList.remove('engine-letter')
  }
  go.hidden = !options.submit
  container.dataset.mode = options.mode
  container.hidden = options.mode === 'hidden'
}
