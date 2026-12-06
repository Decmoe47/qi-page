import { loadConfig, saveConfig, searchUrl, type SearchConfig } from './config'
import { t } from './i18n'
import { engineList, HISTORY_KEY, searchStyle } from './search-style'

function directUrl(query: string) {
  const explicit = /^https?:\/\//i.test(query)
  if (
    !explicit &&
    !/^(?:localhost(?=[:/]|$)|[\p{L}\d-]+(?:\.[\p{L}\d-]+)+)(?::\d+)?(?:[/?#].*)?$/u.test(
      query,
    )
  )
    return
  if (/\s/.test(query)) return
  try {
    const url = new URL(explicit ? query : 'https://' + query)
    if (
      ['http:', 'https:'].includes(url.protocol) &&
      !url.username &&
      !url.password
    )
      return url.href
  } catch {
    /* Treat incomplete URLs as a search. */
  }
}

function historyItems(): string[] {
  try {
    return (JSON.parse(localStorage.getItem(HISTORY_KEY) ?? '[]') as string[])
      .filter((item) => typeof item === 'string')
      .slice(0, 24)
  } catch {
    return []
  }
}

export async function submitQuery(
  query: string,
  options: SearchConfig,
  openNew = options.newTab,
) {
  const text = query.trim()
  if (!text) return
  let target = options.openUrl ? directUrl(text) : undefined
  if (!target && options.history) {
    const recent = [
      text.slice(0, 300),
      ...historyItems().filter((item) => item !== text),
    ].slice(0, 24)
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(recent))
    } catch {
      /* Search still works. */
    }
  }
  if (!target && options.engine !== 'default') {
    const engine = engineList(options).find(
      (item) => item.id === options.engine,
    )
    if (engine) target = searchUrl(engine.url, text)
  }
  if (target) {
    if (!openNew) location.assign(target)
    else if (globalThis.chrome?.tabs) await chrome.tabs.create({ url: target })
    else window.open(target, '_blank', 'noopener,noreferrer')
    return
  }
  if (!globalThis.chrome?.search) throw new Error(t('searchError'))
  await chrome.search.query({
    text,
    disposition: openNew ? 'NEW_TAB' : 'CURRENT_TAB',
  })
}

export function search(
  root: HTMLElement,
  onError: (error: string) => void,
  onEngineChange: () => void,
) {
  const form = root.querySelector('form')!
  const input = root.querySelector('input')!
  const list = root.querySelector('datalist')!
  const switcher = root.querySelector<HTMLButtonElement>('.engine-icon')!
  const menu = root.querySelector<HTMLElement>('.engine-menu')!
  const controller = new AbortController()
  const signal = controller.signal
  let options: SearchConfig
  let alternate = false
  let submitting = false

  const closeMenu = () => {
    menu.hidden = true
    switcher.setAttribute('aria-expanded', 'false')
  }
  const fillHistory = () => {
    if (!options.history) return
    list.replaceChildren(
      ...historyItems().map((item) =>
        Object.assign(document.createElement('option'), { value: item }),
      ),
    )
  }
  input.addEventListener('focus', fillHistory, { signal })
  form.addEventListener(
    'submit',
    async (event) => {
      event.preventDefault()
      if (submitting) return
      submitting = true
      try {
        await submitQuery(input.value, options, options.newTab || alternate)
        fillHistory()
      } catch {
        onError(t('searchError'))
      } finally {
        submitting = false
        alternate = false
      }
    },
    { signal },
  )

  switcher.addEventListener(
    'click',
    () => {
      if (!menu.hidden) {
        closeMenu()
        return
      }
      const choices = [
        { id: 'default', name: t('defaultEngine') },
        ...engineList(options),
      ]
      menu.replaceChildren(
        ...choices.map(({ id, name }) => {
          const button = document.createElement('button')
          button.type = 'button'
          button.textContent = name
          button.setAttribute('aria-pressed', String(options.engine === id))
          button.onclick = () => {
            const config = loadConfig()
            config.search.engine = id
            try {
              saveConfig(config)
              onEngineChange()
            } catch {
              onError(t('saveError'))
            }
            input.focus()
          }
          return button
        }),
      )
      menu.hidden = false
      switcher.setAttribute('aria-expanded', 'true')
      menu.querySelector('button')?.focus()
    },
    { signal },
  )
  document.addEventListener(
    'pointerdown',
    (event) => {
      if (!root.contains(event.target as Node)) closeMenu()
    },
    { signal },
  )
  root.addEventListener(
    'focusout',
    (event) => {
      if (!root.contains(event.relatedTarget as Node | null)) closeMenu()
    },
    { signal },
  )
  root.addEventListener(
    'keydown',
    (event) => {
      const e = event as KeyboardEvent
      if (e.key === 'Enter' && e.target === input)
        alternate = e.altKey || e.ctrlKey || e.metaKey
      if (e.key === 'Escape' && !menu.hidden) {
        closeMenu()
        switcher.focus()
      }
    },
    { signal },
  )

  return {
    update(settings: SearchConfig) {
      options = settings
      closeMenu()
      searchStyle(root, settings)
      settings.history
        ? input.setAttribute('list', list.id)
        : input.removeAttribute('list')
      if (settings.history) fillHistory()
      else list.replaceChildren()
    },
    focus() {
      input.focus()
      input.select()
    },
    destroy() {
      controller.abort()
      closeMenu()
      root.hidden = true
    },
  }
}
