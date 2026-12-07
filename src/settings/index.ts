import '../base.css'
import '../newtab.css'
import './settings.css'
import {
  applyTheme,
  CONFIG_KEY,
  defaults,
  loadConfig,
  normalizeConfig,
  normalizeShortcut,
  saveConfig,
  searchUrl,
  STATE_KEY,
  type Config,
  type Engine,
} from '../config'
import { t } from '../i18n'
import { engineList, HISTORY_KEY } from '../search-style'
import {
  cachedUpdate,
  checkForUpdate,
  currentVersion,
  type UpdateInfo,
} from '../update'
import { byId, icon, icons, notice } from '../ui'
import { LIBRARY_KEY } from '../wallpaper/library'
import { choose, fields, slider, toggle, type Field } from './fields'
import { preview } from './preview'
import { wallpapers } from './wallpapers'

icons()
const version = currentVersion()
byId('version').textContent = version
byId('current-version').textContent = version
let config = loadConfig()
const toast = notice(byId('toast'))
const live = preview(() => config)
const status = byId('save-status')
let statusTimer = 0
let animation = 0

function paint() {
  if (animation) return
  animation = requestAnimationFrame(() => {
    animation = 0
    applyTheme(config.appearance.theme)
    live.update()
  })
}

function set(change: (value: Config) => void, commit = true) {
  const updated = structuredClone(config)
  change(updated)
  if (commit) {
    try {
      const clean = normalizeConfig(updated)
      saveConfig(clean)
      config = clean
      status.lastChild!.textContent = '已保存'
      clearTimeout(statusTimer)
      statusTimer = window.setTimeout(() => {
        status.lastChild!.textContent = '设置自动保存'
      }, 1800)
    } catch {
      config = loadConfig()
      paint()
      toast(t('saveError'))
      return false
    }
  } else config = updated
  paint()
  return true
}

const confirmed = byId<HTMLDialogElement>('confirm-dialog')
function confirm(title: string, message: string, action: string) {
  byId('confirm-title').textContent = title
  byId('confirm-message').textContent = message
  byId('confirm-action').textContent = action
  confirmed.returnValue = 'cancel'
  confirmed.showModal()
  return new Promise<boolean>((resolve) =>
    confirmed.addEventListener(
      'close',
      () => resolve(confirmed.returnValue === 'accept'),
      { once: true },
    ),
  )
}

const wall = wallpapers({
  get: () => config,
  set,
  show: live.load,
  toast,
  confirm,
})
function group(
  id: string,
  target: 'search' | 'appearance' | 'shortcuts',
  controls: Field[],
) {
  return fields(id, controls, (key, value, commit, control) => {
    if (target === 'shortcuts' && typeof value === 'string') {
      const shortcut = normalizeShortcut(value)
      if (
        shortcut === undefined ||
        (shortcut &&
          Object.entries(config.shortcuts).some(
            ([name, assigned]) => name !== key && assigned === shortcut,
          ))
      ) {
        toast(
          shortcut === undefined
            ? '请输入有效的快捷键组合。'
            : '这个组合已用于另一项操作。',
        )
        control.value = String(
          (config.shortcuts as Record<string, unknown>)[key],
        )
        return
      }
    }
    if (
      set((updated) => {
        Object.assign(updated[target], { [key]: value })
      }, commit) &&
      commit
    )
      updateControls()
  })
}

const engineControl = group('engine-fields', 'search', [
  choose('engine', '默认搜索引擎', []),
])
const searchBackground = group('search-background-fields', 'search', [
  toggle('followTheme', '颜色跟随主题'),
  { key: 'background', label: '背景颜色', type: 'color' },
  slider('opacity', '背景不透明度', 0, 100),
  toggle('frosted', '毛玻璃'),
  { ...slider('frostBlur', '毛玻璃模糊强度', 1, 32, ' px'), secondary: true },
])
const searchBorder = group('search-border-fields', 'search', [
  slider('radius', '圆角', 0, 50, ' px'),
  slider('borderWidth', '边框宽度', 0, 6, ' px'),
  { key: 'border', label: '边框颜色', type: 'color' },
  slider('shadow', '阴影强度', 0, 100),
])
const searchText = group('search-text-fields', 'search', [
  choose('font', '字体', [
    ['system', '系统无衬线'],
    ['serif', '衬线'],
    ['mono', '等宽'],
  ]),
  slider('fontSize', '字号', 11, 32, ' px'),
  { key: 'text', label: '文字颜色', type: 'color' },
  {
    key: 'placeholder',
    label: '占位文字',
    type: 'text',
    maxLength: 60,
  },
  choose('icon', '搜索图标', [
    ['engine', '引擎图标'],
    ['none', '隐藏'],
  ]),
  toggle('submit', '显示搜索按钮'),
])
const searchFields = [
  group('search-layout-fields', 'search', [
    choose('mode', '显示方式', [
      ['always', '始终显示'],
      ['hover', '鼠标经过或聚焦时显示'],
      ['hidden', '隐藏'],
    ]),
    slider('width', '宽度', 220, 1100, ' px'),
    slider('height', '高度', 36, 100, ' px'),
    slider('x', '水平位置', 0, 100),
    slider('y', '垂直位置', 0, 100),
  ]),
  searchBackground,
  searchBorder,
  searchText,
  group('search-behavior-fields', 'search', [
    toggle('openUrl', '识别网址并直接打开'),
    toggle('newTab', '在新标签页打开结果'),
    toggle('autofocus', '打开页面时聚焦搜索框（地址栏会显示扩展地址）'),
    toggle('clickFocus', '点击页面空白处聚焦搜索框'),
    toggle('history', '记录本地搜索历史'),
  ]),
]
const appearanceFields = [
  group('theme-fields', 'appearance', [
    choose('theme', '主题模式', [
      ['system', '跟随系统'],
      ['light', '浅色'],
      ['dark', '深色'],
    ]),
  ]),
  group('component-fields', 'appearance', [
    toggle('brand', '页面标识'),
    toggle('paletteButton', '命令面板按钮'),
    toggle('settingsButton', '设置按钮'),
    toggle('wallpaperButton', '切换壁纸按钮'),
    toggle('credit', '壁纸信息'),
    toggle('hints', '快捷键提示'),
  ]),
  group('clock-fields', 'appearance', [
    toggle('clock', '显示时钟'),
    toggle('date', '显示日期'),
    choose('timeFormat', '时间格式', [
      ['24', '24 小时制'],
      ['12', '12 小时制'],
    ]),
    toggle('seconds', '显示秒数'),
    slider('clockX', '水平位置', 0, 100),
    slider('clockY', '垂直位置', 0, 100),
    slider('clockSize', '时钟大小', 55, 140),
  ]),
]
const shortcutLabels = {
  palette: '命令面板',
  search: '聚焦搜索框',
  previous: '上一张壁纸',
  next: '下一张壁纸',
  settings: '打开设置',
  theme: '切换深浅主题',
}
const keyToggle = group('key-toggle', 'shortcuts', [
  toggle('enabled', '启用快捷键'),
])
const keyFields = group(
  'key-fields',
  'shortcuts',
  Object.entries(shortcutLabels).map(([key, label]) => ({
    key,
    label,
    type: 'text',
    maxLength: 36,
  })),
)

const engineDialog = byId<HTMLDialogElement>('engine-dialog')
const engineForm = byId<HTMLFormElement>('engine-form')
const engineName = byId<HTMLInputElement>('engine-name')
const engineUrl = byId<HTMLInputElement>('engine-url')
const engineIconPreview = byId('engine-icon-preview')
const engineIconFile = byId<HTMLInputElement>('engine-icon-file')
const engineIconClear = byId('engine-icon-clear')
let editEngine: string | undefined
let editIcon = ''
let engineOptionsKey = ''

function paintEngineIcon() {
  engineIconPreview.replaceChildren()
  engineIconClear.hidden = !editIcon
  if (!editIcon) {
    engineIconPreview.innerHTML = icon('image')
    return
  }
  const image = document.createElement('img')
  image.src = editIcon
  image.alt = ''
  engineIconPreview.append(image)
}
paintEngineIcon()

async function iconData(file: File) {
  if (!file.type.startsWith('image/') || file.size > 4 * 1024 * 1024)
    throw new Error('unsupported')
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    if (!image.naturalWidth) throw new Error('empty')
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 64
    const context = canvas.getContext('2d')!
    const scale = Math.min(64 / image.naturalWidth, 64 / image.naturalHeight)
    const width = image.naturalWidth * scale
    const height = image.naturalHeight * scale
    context.drawImage(image, (64 - width) / 2, (64 - height) / 2, width, height)
    return canvas.toDataURL('image/png')
  } finally {
    URL.revokeObjectURL(url)
  }
}

function showEngine(engine?: Engine) {
  if (!engine && config.search.engines.length >= 30) {
    toast('最多可保存 30 个自定义引擎。')
    return
  }
  editEngine = engine?.id
  editIcon = engine?.icon ?? ''
  paintEngineIcon()
  byId('engine-title').textContent = editEngine
    ? '编辑搜索引擎'
    : '添加搜索引擎'
  engineName.value = engine?.name ?? ''
  engineUrl.value = engine?.url ?? ''
  engineUrl.setCustomValidity('')
  engineName.setCustomValidity('')
  engineDialog.showModal()
  engineName.focus()
}

function engineControls() {
  const select = engineControl.control('engine') as HTMLSelectElement
  const key = JSON.stringify(config.search.engines)
  if (key !== engineOptionsKey) {
    engineOptionsKey = key
    select.replaceChildren(
      new Option(t('defaultEngine'), 'default'),
      ...engineList(config.search).map(
        (engine) => new Option(engine.name, engine.id),
      ),
    )
    const records = byId('custom-engines')
    records.replaceChildren(
      ...config.search.engines.map((engine) => {
        const row = document.createElement('div')
        row.className = 'record'
        const name = document.createElement('span')
        name.textContent = engine.name
        name.title = engine.url
        const actions = document.createElement('div')
        actions.className = 'action-row'
        const edit = document.createElement('button')
        edit.className = 'text-button'
        edit.type = 'button'
        edit.textContent = '编辑'
        edit.onclick = () => showEngine(engine)
        const remove = document.createElement('button')
        remove.type = 'button'
        remove.className = 'icon-button'
        remove.setAttribute('aria-label', '删除 ' + engine.name)
        remove.innerHTML = icon('trash')
        remove.onclick = async () => {
          if (
            !(await confirm(
              '删除自定义引擎',
              '删除「' + engine.name + '」？',
              '删除引擎',
            ))
          )
            return
          if (
            set((value) => {
              value.search.engines = value.search.engines.filter(
                (item) => item.id !== engine.id,
              )
            })
          )
            engineControls()
        }
        actions.append(edit, remove)
        row.append(name, actions)
        return row
      }),
    )
  }
  engineControl.update(config.search)
}

function updateControls() {
  engineControls()
  for (const controls of searchFields) controls.update(config.search)
  searchBackground.disabled('background', config.search.followTheme)
  searchBackground.disabled('frostBlur', !config.search.frosted)
  searchBorder.disabled('border', config.search.followTheme)
  searchText.disabled('text', config.search.followTheme)
  for (const controls of appearanceFields) controls.update(config.appearance)
  keyToggle.update(config.shortcuts)
  keyFields.update(config.shortcuts)
  for (const key of Object.keys(shortcutLabels))
    keyFields.disabled(key, !config.shortcuts.enabled)
  wall.update()
  paint()
}

byId('add-engine').onclick = () => showEngine()
byId('engine-icon-pick').onclick = () => engineIconFile.click()
engineIconClear.onclick = () => {
  editIcon = ''
  paintEngineIcon()
}
engineIconFile.onchange = async () => {
  const file = engineIconFile.files?.[0]
  engineIconFile.value = ''
  if (!file) return
  try {
    editIcon = await iconData(file)
    paintEngineIcon()
  } catch {
    toast('图片无法读取，请换一张试试。')
  }
}
engineName.oninput = () => engineName.setCustomValidity('')
engineUrl.oninput = () => engineUrl.setCustomValidity('')
engineForm.onsubmit = (event) => {
  event.preventDefault()
  const url = engineUrl.value.trim()
  const name = engineName.value.trim()
  if (!name) {
    engineName.setCustomValidity('请填写引擎名称。')
    engineName.reportValidity()
    return
  }
  if (!searchUrl(url, '示例')) {
    engineUrl.setCustomValidity('请输入包含 {query} 的 HTTP 或 HTTPS 网址。')
    engineUrl.reportValidity()
    return
  }
  const engine: Engine = {
    id: editEngine ?? 'custom-' + crypto.randomUUID(),
    name,
    url,
  }
  if (editIcon) engine.icon = editIcon
  if (
    set((value) => {
      const index = value.search.engines.findIndex(
        (item) => item.id === engine.id,
      )
      if (index === -1) {
        value.search.engines.push(engine)
        value.search.engine = engine.id
      } else value.search.engines[index] = engine
    })
  ) {
    engineControls()
    engineDialog.close()
  }
}
byId('clear-history').onclick = async () => {
  if (
    !(await confirm(
      '清除本地搜索记录',
      '删除栖页在当前浏览器内保存的搜索记录？',
      '清除记录',
    ))
  )
    return
  try {
    localStorage.removeItem(HISTORY_KEY)
    toast('本地搜索记录已清除。')
  } catch {
    toast(t('saveError'))
  }
}
for (const button of document.querySelectorAll<HTMLButtonElement>(
  '[data-close]',
)) {
  button.onclick = () => button.closest('dialog')?.close()
}

const importInput = byId<HTMLInputElement>('import-input')
byId('import-config').onclick = () => importInput.click()
importInput.onchange = async () => {
  const file = importInput.files?.[0]
  if (!file) return
  try {
    if (file.size > 2_000_000) throw new Error()
    const raw = JSON.parse(await file.text())
    if (
      raw?.app !== 'qi-page' ||
      raw?.version !== 1 ||
      !raw.config ||
      typeof raw.config !== 'object' ||
      !['wallpaper', 'search', 'appearance', 'shortcuts'].every(
        (key) =>
          raw.config[key] &&
          typeof raw.config[key] === 'object' &&
          !Array.isArray(raw.config[key]),
      )
    )
      throw new Error()
    if (!(await confirm('导入配置', '用这个备份替换当前设置？', '导入配置')))
      return
    if (set((value) => Object.assign(value, normalizeConfig(raw.config)))) {
      updateControls()
      wall.refresh(true)
      toast('配置已导入。')
    }
  } catch {
    toast('无法读取配置，请选择栖页导出的 JSON 文件。')
  } finally {
    importInput.value = ''
  }
}
byId('export-config').onclick = () => {
  const data = new Blob(
    [
      JSON.stringify(
        { app: 'qi-page', version: 1, config: loadConfig() },
        null,
        2,
      ),
    ],
    { type: 'application/json' },
  )
  const url = URL.createObjectURL(data)
  const link = document.createElement('a')
  link.href = url
  link.download = '栖页-配置.json'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
byId('reset-config').onclick = async () => {
  if (
    !(await confirm(
      '恢复默认设置',
      '将壁纸、搜索、外观和快捷键的配置恢复为初始值？',
      '恢复默认',
    ))
  )
    return
  if (set((value) => Object.assign(value, structuredClone(defaults)))) {
    localStorage.removeItem(STATE_KEY)
    updateControls()
    wall.refresh()
    toast('已恢复默认设置。')
  }
}

const updateLink = byId<HTMLAnchorElement>('update-link')
const updateStatus = byId('update-status')
const checkUpdateButton = byId<HTMLButtonElement>('check-update')

function showUpdate(info: UpdateInfo) {
  updateStatus.hidden = false
  updateLink.textContent = '打开 Release 页面'
  if (info.available) {
    updateLink.href = info.url
    updateLink.textContent = '前往下载 v' + info.latest
    updateStatus.textContent =
      '发现新版本 v' + info.latest + '（当前 v' + info.current + '）。'
  } else
    updateStatus.textContent = '当前已是最新版本（v' + info.current + '）。'
}

const knownUpdate = cachedUpdate()
if (knownUpdate?.available) showUpdate(knownUpdate)

checkUpdateButton.onclick = async () => {
  checkUpdateButton.disabled = true
  checkUpdateButton.textContent = '检查中…'
  updateStatus.hidden = false
  updateStatus.textContent = '正在检查更新…'
  try {
    const result = await checkForUpdate(true)
    if (result.ok) showUpdate(result.info)
    else {
      updateStatus.textContent =
        result.reason === 'rate-limit'
          ? 'GitHub 接口暂时拒绝了这次请求（未登录访问有频率限制），可以稍后再试，或直接打开 Release 页面查看。'
          : '暂时无法连接更新服务，可以稍后再试，或直接打开 Release 页面查看。'
    }
  } finally {
    checkUpdateButton.disabled = false
    checkUpdateButton.textContent = '检查更新'
  }
}

function route() {
  const links = Array.from(
    document.querySelectorAll<HTMLElement>('[data-section]'),
  )
  const hash = location.hash.slice(1)
  const active = links.find((link) => link.dataset.section === hash) ?? links[0]
  for (const link of links) {
    const selected = link === active
    byId('section-' + link.dataset.section).hidden = !selected
    if (selected) link.setAttribute('aria-current', 'page')
    else link.removeAttribute('aria-current')
  }
}

window.addEventListener('hashchange', () => {
  route()
  window.scrollTo(0, 0)
})
window.addEventListener('storage', (event) => {
  if (event.key === CONFIG_KEY || event.key === null) {
    const previous = config.wallpaper
    config = loadConfig()
    updateControls()
    if (
      previous.source !== config.wallpaper.source ||
      (config.wallpaper.source === 'directory' &&
        previous.includeSubfolders !== config.wallpaper.includeSubfolders)
    )
      wall.refresh()
  }
  if (
    !document.hidden &&
    (event.key === LIBRARY_KEY || event.key === STATE_KEY)
  )
    wall.refresh()
})
applyTheme(config.appearance.theme)
route()
updateControls()
wall.refresh()
