import { Capacitor, registerPlugin } from '@capacitor/core'
import { useUpdate } from './ui/UpdateBanner'

type UpdateCheck = {
  available: boolean
  version?: string
  bundleUrl?: string
  sha256?: string
}

type UpdateManagerPlugin = {
  checkForUpdate(options: { currentVersion: string }): Promise<UpdateCheck>
  downloadAndApply(options: { version: string; bundleUrl: string; sha256: string }): Promise<void>
  confirmStartup(): Promise<void>
}

const UpdateManager = registerPlugin<UpdateManagerPlugin>('UpdateManager')

declare const __APP_VERSION__: string

/**
 * Native Android builds use a GitHub-release web bundle channel. The PWA keeps using
 * Workbox's existing service-worker update flow; native code changes still need an APK.
 */
export function startAndroidUpdateChecks(): () => void {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') return () => {}

  let stopped = false
  const check = async () => {
    if (stopped || !navigator.onLine) return
    try {
      const result = await UpdateManager.checkForUpdate({ currentVersion: __APP_VERSION__ })
      if (!result.available || !result.version || !result.bundleUrl || !result.sha256 || stopped) return
      const update = {
        version: result.version,
        bundleUrl: result.bundleUrl,
        sha256: result.sha256,
      }
      useUpdate.setState({
        apply: () => {
          void UpdateManager.downloadAndApply(update).catch((error) => {
            console.error('OpenChess update failed; current version remains active.', error)
          })
        },
      })
    } catch {
      // Offline, no published release, or a temporary GitHub error: keep the current app usable.
    }
  }

  // A successful React mount confirms that a newly activated bundle can start.
  void UpdateManager.confirmStartup().catch(() => {})
  void check()
  const interval = window.setInterval(() => void check(), 6 * 60 * 60 * 1000)
  const onVisible = () => {
    if (document.visibilityState === 'visible') void check()
  }
  document.addEventListener('visibilitychange', onVisible)
  window.addEventListener('online', onVisible)
  return () => {
    stopped = true
    window.clearInterval(interval)
    document.removeEventListener('visibilitychange', onVisible)
    window.removeEventListener('online', onVisible)
  }
}
