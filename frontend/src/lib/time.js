const MINUTE = 60
const HOUR = MINUTE * 60
const DAY = HOUR * 24

/** Compact relative time: 34s, 12m, 5h, 3d, then a date. */
export function timeAgo(iso) {
  const then = new Date(iso)
  const seconds = Math.max(0, Math.floor((Date.now() - then.getTime()) / 1000))

  if (seconds < MINUTE) return `${seconds}s`
  if (seconds < HOUR) return `${Math.floor(seconds / MINUTE)}m`
  if (seconds < DAY) return `${Math.floor(seconds / HOUR)}h`
  if (seconds < DAY * 7) return `${Math.floor(seconds / DAY)}d`

  const sameYear = then.getFullYear() === new Date().getFullYear()
  return then.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  })
}

export function fullTimestamp(iso) {
  return new Date(iso).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}
