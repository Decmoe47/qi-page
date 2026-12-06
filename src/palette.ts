import './palette.css'
import { icon, type Icon } from './ui'

export type Command = {
  label: string
  match?: string
  shortcut?: string
  icon: Icon
  run: () => void
}

export function openPalette(
  commands: Command[],
  onQuery?: (text: string) => void,
) {
  if (document.querySelector('.palette[open]')) return
  const dialog = document.createElement('dialog')
  dialog.className = 'palette'
  dialog.setAttribute('aria-label', '命令面板')
  dialog.innerHTML =
    '<div class="palette-input">' +
    icon('search') +
    '<input placeholder="搜索命令…" aria-label="搜索命令" autocomplete="off" spellcheck="false"><kbd>Esc</kbd></div>' +
    '<div class="palette-list" role="listbox" aria-label="可用命令"></div>' +
    '<footer><span><kbd>↑</kbd> <kbd>↓</kbd> 选择</span><span><kbd>↵</kbd> 执行</span></footer>'
  const input = dialog.querySelector('input')!
  input.setAttribute('role', 'combobox')
  input.setAttribute('aria-autocomplete', 'list')
  input.setAttribute('aria-expanded', 'true')
  input.setAttribute('aria-controls', 'palette-options')
  const list = dialog.querySelector<HTMLElement>('.palette-list')!
  list.id = 'palette-options'
  const focus = document.activeElement
  let selected = 0
  let matches: Command[] = []

  const highlight = () => {
    for (const [index, element] of Array.from(list.children).entries()) {
      element.setAttribute('aria-selected', String(index === selected))
    }
    if (matches.length)
      input.setAttribute('aria-activedescendant', 'palette-option-' + selected)
    else input.removeAttribute('aria-activedescendant')
  }
  const execute = (command?: Command) => {
    if (command) {
      dialog.close()
      command.run()
    }
  }
  const render = () => {
    const query = input.value.trim().toLowerCase()
    matches = commands.filter((action) =>
      (action.label + ' ' + (action.match ?? '')).toLowerCase().includes(query),
    )
    if (query && onQuery)
      matches.push({
        label: '搜索「' + input.value.trim() + '」',
        icon: 'search',
        run: () => onQuery(input.value.trim()),
      })
    selected = 0
    list.replaceChildren(
      ...matches.map((action, index) => {
        const button = document.createElement('button')
        button.type = 'button'
        button.tabIndex = -1
        button.id = 'palette-option-' + index
        button.setAttribute('role', 'option')
        button.innerHTML = icon(action.icon) + '<span></span>'
        button.querySelector('span')!.textContent = action.label
        if (action.shortcut) {
          const key = document.createElement('kbd')
          key.textContent = action.shortcut
          button.append(key)
        }
        button.onpointermove = () => {
          selected = index
          highlight()
        }
        button.onclick = () => execute(action)
        return button
      }),
    )
    if (!matches.length) {
      const empty = document.createElement('p')
      empty.textContent = '找不到匹配的命令'
      list.append(empty)
    }
    highlight()
  }
  input.oninput = render
  input.onkeydown = (event) => {
    if (event.isComposing || !matches.length) return
    if (event.key === 'Enter') {
      event.preventDefault()
      execute(matches[selected])
      return
    }
    if (!['ArrowUp', 'ArrowDown'].includes(event.key)) return
    event.preventDefault()
    selected =
      (selected + (event.key === 'ArrowDown' ? 1 : -1) + matches.length) %
      matches.length
    highlight()
    list.children[selected].scrollIntoView({ block: 'nearest' })
  }
  dialog.onclick = (event) => {
    if (event.target === dialog) dialog.close()
  }
  dialog.onclose = () => {
    dialog.remove()
    if (
      document.activeElement === document.body &&
      focus instanceof HTMLElement
    )
      focus.focus()
  }
  document.body.append(dialog)
  render()
  dialog.showModal()
  input.focus()
}
