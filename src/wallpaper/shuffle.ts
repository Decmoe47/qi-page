type Item = { id: string }
export type Shuffle = { seen: Set<string>; recent: string[] }

const historyLimit = 50

export function startShuffle(current: string, previous?: string): Shuffle {
  return {
    seen: new Set(current ? [current] : []),
    recent: [current, previous ?? ''].filter(Boolean),
  }
}

export function remember(shuffle: Shuffle, id: string) {
  shuffle.seen.add(id)
  shuffle.recent = [id, ...shuffle.recent.filter((item) => item !== id)].slice(
    0,
    historyLimit,
  )
}

export function draw<T extends Item>(entries: T[], shuffle: Shuffle): T {
  const { seen, recent } = shuffle
  // Keep some choice at round boundaries, even in small albums.
  const cooling = new Set(recent.slice(0, Math.floor(entries.length / 2)))
  let pool = entries.filter((item) => !seen.has(item.id) && !cooling.has(item.id))
  if (!pool.length) {
    // After deletions, keep the cooldown even if the round must end early.
    seen.clear()
    pool = entries.filter((item) => !cooling.has(item.id))
  }
  return pool[Math.floor(Math.random() * pool.length)]
}
