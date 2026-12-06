const API_URL =
  'https://api.github.com/repos/Decmoe47/qi-page/releases/latest'
const FALLBACK_URL =
  'https://data.jsdelivr.com/v1/packages/gh/Decmoe47/qi-page'
const RELEASES_URL = 'https://github.com/Decmoe47/qi-page/releases/latest'
const CACHE_KEY = 'qi.update-check.v1'
const ATTEMPT_KEY = 'qi.update-check.attempt'
const CHECK_INTERVAL = 7 * 24 * 60 * 60 * 1000
const RETRY_INTERVAL = 6 * 60 * 60 * 1000

export type UpdateInfo = {
  current: string
  latest: string
  url: string
  checkedAt: number
  available: boolean
  notified: boolean
}

export type UpdateCheck =
  | { ok: true; info: UpdateInfo }
  | { ok: false; reason: 'rate-limit' | 'network' }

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

function validVersion(value: unknown) {
  return typeof value === 'string' && /^\d+(\.\d+)*$/.test(value.trim())
    ? value.trim()
    : ''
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

function recentAttempt() {
  const value = Number(localStorage.getItem(ATTEMPT_KEY))
  return Number.isFinite(value) && Date.now() - value < RETRY_INTERVAL
}

function markAttempt() {
  try {
    localStorage.setItem(ATTEMPT_KEY, String(Date.now()))
  } catch {
    /* An extra request is harmless. */
  }
}

export function cachedUpdate() {
  return readCache()
}

async function fromGitHub() {
  const response = await fetch(API_URL, {
    headers: { Accept: 'application/vnd.github+json' },
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  })
  if (response.status === 403 || response.status === 429)
    throw new Error('rate-limit')
  if (!response.ok) throw new Error('network')
  const data = (await response.json()) as {
    tag_name?: unknown
    html_url?: unknown
  }
  const latest = validVersion(data.tag_name)
  if (!latest) throw new Error('network')
  return {
    latest,
    url:
      typeof data.html_url === 'string' &&
      data.html_url.startsWith('https://github.com/Decmoe47/qi-page/')
        ? data.html_url
        : RELEASES_URL,
  }
}

async function fromJsDelivr() {
  const response = await fetch(FALLBACK_URL, {
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  })
  if (!response.ok) return null
  const data = (await response.json()) as {
    versions?: { version?: unknown }[]
  }
  for (const entry of data.versions ?? []) {
    const version = validVersion(entry?.version)
    if (version) return { latest: version, url: RELEASES_URL }
  }
  return null
}

export async function checkForUpdate(force = false): Promise<UpdateCheck> {
  const cached = readCache()
  if (!force && cached && Date.now() - cached.checkedAt < CHECK_INTERVAL)
    return { ok: true, info: cached }
  if (!force && recentAttempt())
    return cached
      ? { ok: true, info: cached }
      : { ok: false, reason: 'network' }

  markAttempt()
  let release: { latest: string; url: string } | null = null
  let reason: 'rate-limit' | 'network' = 'network'
  try {
    release = await fromGitHub()
  } catch (error) {
    reason =
      error instanceof Error && error.message === 'rate-limit'
        ? 'rate-limit'
        : 'network'
    try {
      release = await fromJsDelivr()
    } catch {
      release = null
    }
  }
  if (!release) return { ok: false, reason }

  const info: UpdateInfo = {
    current: currentVersion(),
    latest: release.latest,
    url: release.url,
    checkedAt: Date.now(),
    available: isNewer(release.latest, currentVersion()),
    notified: false,
  }
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(info))
  } catch {
    /* The result is still usable for this session. */
  }
  return { ok: true, info }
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
