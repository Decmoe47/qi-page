export const locale = 'zh-CN'

const messages = {
  builtin: '雾湖',
  noWallpaper: '纯色背景',
  uploads: '本地图片',
  directory: '本地文件夹',
  search: '搜索',
  defaultEngine: '浏览器默认',
  commands: '命令面板',
  settings: '设置',
  next: '下一张壁纸',
  previous: '上一张壁纸',
  saved: '已保存',
  saveError: '保存失败，请重试。',
  searchError: '搜索未能打开，请检查所选搜索引擎。',
  folderPermission: '需要重新授权文件夹',
  folderPermissionLongTerm:
    '浏览器重启后需要点一次「重新授权」才能继续读取；选过「每次访问时允许」时这一次不会弹窗',
  folderPermissionAgain:
    '浏览器没有授予访问权限。想看到「每次访问时允许」：先点「允许」，关闭所有栖页标签页后重新打开，再点「重新授权」。',
  cachedFolderWallpaper: '正在显示缓存壁纸',
  emptyFolder: '文件夹里暂无可用图片',
  imageUnavailable: '图片无法读取',
  cancel: '取消',
} as const

export function t(key: keyof typeof messages) {
  return messages[key]
}

export function calendarDay(format: Intl.DateTimeFormat, date: Date) {
  return format
    .formatToParts(date)
    .map(({ type, value }) => (type === 'weekday' ? ' · ' + value : value))
    .join('')
}
