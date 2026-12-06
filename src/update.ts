const API_URL =
  'https://api.github.com/repos/Decmoe47/qi-page/releases/latest'
const RELEASES_URL = 'https://github.com/Decmoe47/qi-page/releases/latest'
const CACHE_KEY = 'qi.update-check.v1'
const CHECK_INTERVAL = 7 * 24 * 60 * 60 * 1000

export type UpdateInfo = {
  current: string
  latest: string
  url: string
  checkedAt: number
  available: boolean
  notified: boolean
}

export function currentVersion() {
  return globalThis.chrome?.runtime?.getManifest?.().version ?? '0.2.0'
}

function versionParts(version: string) {
  return version
    .trim()
    .replace(/^v/i, '')
    .split(/[-+]/, 1)[0]
    .split('.')
    .map((part) => Number.parseInt(part, 10) || 0)
}

function isNewer(latest: string, current: string) {
  const next = versionParts(latest)
  const now = versionParts(current)
  for (let index = 0; index < Math.max(next.length, now.length); index++) {
    const difference = (next[index] ?? 0) - (now[index] ?? 0)
    if (difference) return difference > 0
  }
  return false
}

function readCache(): UpdateInfo | null {
  try {
    const value = JSON.parse(
      localStorage.getItem(CACHE_KEY) ?? 'null',
    ) as Partial<UpdateInfo> | null
    if (
      !value ||
      typeof value.latest !== 'string' ||
      typeof value.checkedAt !== 'number' ||
      !Number.isFinite(value.checkedAt)
    )
      return null
    return {
      current: currentVersion(),
      latest: value.latest,
      url:
        typeof value.url === 'string' &&
        value.url.startsWith('https://github.com/Decmoe47/qi-page/')
          ? value.url
          : RELEASES_URL,
      checkedAt: value.checkedAt,
      available: isNewer(value.latest, currentVersion()),
      notified: value.notified === true,
    }
  } catch {
    return null
  }
}

export function cachedUpdate() {
  return readCache()
}

export async function checkForUpdate(
  force = false,
): Promise<UpdateInfo | null> {
  const cached = readCache()
  if (!force && cached && Date.now() - cached.checkedAt < CHECK_INTERVAL)
    return cached
  try {
    const response = await fetch(API_URL, {
      headers: { Accept: 'application/vnd.github+json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    })
    if (!response.ok) return null
    const data = (await response.json()) as {
      tag_name?: unknown
      html_url?: unknown
    }
    const latest =
      typeof data.tag_name === 'string'
        ? data.tag_name.trim().replace(/^v/i, '')
        : ''
    if (!/^\d+(\.\d+)*$/.test(latest)) return null
    const info: UpdateInfo = {
      current: currentVersion(),
      latest,
      url:
        typeof data.html_url === 'string' &&
        data.html_url.startsWith('https://github.com/Decmoe47/qi-page/')
          ? data.html_url
          : RELEASES_URL,
      checkedAt: Date.now(),
      available: isNewer(latest, currentVersion()),
      notified: false,
    }
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(info))
    } catch {
      /* The result is still usable for this session. */
    }
    return info
  } catch {
    return null
  }
}

export function markNotified(latest: string) {
  const cached = readCache()
  if (!cached || cached.latest !== latest) return
  try {
    localStorage.setItem(
      CACHE_KEY,
      JSON.stringify({ ...cached, notified: true }),
    )
  } catch {
    /* Repeating the notice is harmless. */
  }
}
