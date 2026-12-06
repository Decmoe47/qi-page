import { calendarDay, locale } from './i18n'
import { byId } from './ui'
import type { Config } from './config'

export function clock(root: HTMLElement, options: Config['appearance']) {
  const time = byId('time')
  const date = byId('date')
  const format = new Intl.DateTimeFormat(
    options.timeFormat === '24' ? locale : 'en-US',
    {
      hour: '2-digit',
      minute: '2-digit',
      second: options.seconds ? '2-digit' : undefined,
      hourCycle: options.timeFormat === '24' ? 'h23' : 'h12',
    },
  )
  const calendar = options.date
    ? new Intl.DateTimeFormat(locale, {
        month: 'long',
        day: 'numeric',
        weekday: 'long',
      })
    : undefined
  const interval = options.seconds ? 1000 : 60000
  date.hidden = !options.date
  root.style.setProperty('--clock-x', options.clockX + '%')
  root.style.setProperty('--clock-y', options.clockY + '%')
  root.style.setProperty('--clock-size', options.clockSize / 100 + '')
  let timer = 0
  let lastDay = ''
  const update = () => {
    clearTimeout(timer)
    if (document.hidden) return
    const now = new Date()
    time.textContent = format.format(now)
    if (calendar && lastDay !== now.toDateString()) {
      lastDay = now.toDateString()
      date.textContent = calendarDay(calendar, now)
    }
    timer = window.setTimeout(update, interval - (Date.now() % interval) + 15)
  }
  document.addEventListener('visibilitychange', update)
  update()
  return () => {
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', update)
  }
}
