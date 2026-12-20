import { Capacitor, registerPlugin } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import { identity, stamp, type Datum } from './catalog.ts'
type Reminder = { key: string; id: number; when: number; text: string; native: boolean }
export function reminders(): Reminder[] {
  try {
    return JSON.parse(localStorage.getItem('observatory.reminders') || '[]')
  } catch {
    return []
  }
}
export async function toggleReminder(r: Datum) {
  const key = identity(r),
    items = reminders(),
    prior = items.find((x) => x.key === key)
  if (prior) {
    if (prior.native) await LocalNotifications.cancel({ notifications: [{ id: prior.id }] })
    localStorage.setItem('observatory.reminders', JSON.stringify(items.filter((x) => x !== prior)))
    return 'Reminder removed'
  }
  const at = Date.parse(r.at!),
    when = at - 600000 > Date.now() ? at - 600000 : at
  const id = Math.floor(1 + Math.random() * 2e9)
  const text = r.name + ' · ' + stamp(r.at)
  const native = Capacitor.isNativePlatform()
  if (native) {
    if ((await LocalNotifications.requestPermissions()).display !== 'granted')
      throw Error('Notification permission denied')
    await LocalNotifications.schedule({
      notifications: [
        {
          id,
          title: 'OrbitScope',
          body: text,
          isExactNotification: false,
          schedule: { at: new Date(when) },
        },
      ],
    })
  } else if ('Notification' in window && Notification.permission === 'default')
    await Notification.requestPermission()
  localStorage.setItem(
    'observatory.reminders',
    JSON.stringify([...items, { id, key, when, text, native }]),
  )
  return (
    'Reminder set for ' +
    stamp(new Date(when).toISOString()) +
    (native ? '' : ' · keep OrbitScope open')
  )
}
export function monitor(onDue: (s: string) => void) {
  function poll() {
    const items = reminders(),
      now = Date.now()
    const due = items.filter((x) => x.when <= now)
    if (!due.length) return
    localStorage.setItem('observatory.reminders', JSON.stringify(items.filter((x) => x.when > now)))
    for (const r of due)
      if (!r.native && now - r.when < 600000) {
        onDue(r.text)
        try {
          if ('Notification' in window && Notification.permission === 'granted')
            new Notification('OrbitScope', { body: r.text })
        } catch {}
      }
  }
  const id = setInterval(poll, 10000)
  return () => clearInterval(id)
}

export const activityLabels = {
  gcn: 'New GCN reports',
  flares: 'Solar flares',
  kp: 'Storm levels (Kp ≥ 5)',
}
export type Activity = keyof typeof activityLabels
export function subscriptions(): Activity[] {
  try {
    return JSON.parse(localStorage.getItem('observatory.alerts') || '[]').filter((k: Activity) =>
      Object.hasOwn(activityLabels, k),
    )
  } catch {
    return []
  }
}
export function activityMonitor(onReport: (s: string) => void) {
  // Android can discard jobs after a force-stop. Restore an existing opt-in on the next launch.
  if (isAndroid && localStorage.getItem('observatory.background') === 'true') {
    jobs
      .status()
      .then(({ enabled, allowed }) => {
        if (
          active &&
          allowed &&
          !enabled &&
          localStorage.getItem('observatory.background') === 'true'
        ) {
          const keys = subscriptions()
          if (keys.length) return jobs.configure(jobSettings(keys))
        }
      })
      .catch(() => {
        if (active) onReport('Check Android background alerts in Watchlist.')
      })
  }
  const seen = new Map<Activity, string>()
  let active = true
  async function refresh() {
    if (document.hidden) return
    const keys = subscriptions()
    for (const key of seen.keys()) if (!keys.includes(key)) seen.delete(key)
    if (!keys.length) return
    const { requestBatch } = await import('./feeds')
    const { rows, fallback } = await requestBatch('activity')
    if (!active) return
    const updates: string[] = []
    for (const key of keys) {
      if (fallback.some((k) => k.startsWith(key)) || !subscriptions().includes(key)) continue
      const row = rows.find((r) => r.source === key)
      if (!row) continue
      const current = key === 'kp' ? row.at : row.id
      const previous = seen.get(key)
      if (!current) continue
      seen.set(key, current)
      if (!previous || previous === current) continue
      if (key === 'kp' && parseFloat(row.name) < 5) continue
      if (row.at && Date.now() - Date.parse(row.at) > 6 * 3600000) continue
      updates.push(row.name + (key === 'gcn' ? ' · ' + row.info : ''))
    }
    if (updates.length) onReport(updates.join(' / '))
  }
  const id = setInterval(refresh, 300000)
  refresh()
  window.addEventListener('observatory-alerts', refresh)
  return () => {
    active = false
    clearInterval(id)
    window.removeEventListener('observatory-alerts', refresh)
  }
}

export const isAndroid = Capacitor.getPlatform() === 'android'
export const jobs = registerPlugin<{
  configure: (options: Record<Activity, boolean>) => Promise<void>
  status: () => Promise<{ enabled: boolean; allowed: boolean; checked: number; failures: string }>
  testAlert: () => Promise<void>
}>('ObservatoryAlerts')
export async function backgroundAlerts(keys: Activity[]) {
  if (!isAndroid) return
  if (keys.length && (await LocalNotifications.requestPermissions()).display !== 'granted')
    throw Error('Enable notifications in Android settings to receive background alerts.')
  await jobs.configure(jobSettings(keys))
  localStorage.setItem('observatory.background', String(keys.length > 0))
}
function jobSettings(keys: Activity[]) {
  return {
    kp: keys.includes('kp'),
    gcn: keys.includes('gcn'),
    flares: keys.includes('flares'),
  }
}
