export function normalizeFolderPath(value: string) {
  const input = value.trim()
  const path =
    input.startsWith('"') && input.endsWith('"') ? input.slice(1, -1) : input
  if (/[\0\r\n]/.test(path)) return
  if (/^(?:[a-z]:[\\/]|[\\/]{2}[^\\/]+[\\/][^\\/]+)/i.test(path))
    return path.replaceAll('/', '\\')
  if (path.startsWith('/') && !path.startsWith('//')) return path
}

export function formatWallpaperPath(folderPath: string, relativePath: string) {
  const separator = folderPath.startsWith('/') ? '/' : '\\'
  const folder = folderPath.endsWith(separator)
    ? folderPath
    : folderPath + separator
  const path = folder + relativePath.replaceAll('/', separator)
  return path.includes(' ') ? '"' + path + '"' : path
}
