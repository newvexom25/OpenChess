import { Component, type ErrorInfo, type ReactNode, useEffect } from 'react'
import { useTranslation } from 'react-i18next'

const RECOVERY_KEY = 'oc-auto-recovery'
const WINDOW_MS = 90_000
const MAX_RELOADS = 3

/** Reloads after chunk or render failures, with a bounded retry window to avoid crash loops. */
export function reloadOnce(): boolean {
  try {
    if (!navigator.onLine) return false
    const now = Date.now()
    const raw = sessionStorage.getItem(RECOVERY_KEY)
    const saved = raw ? JSON.parse(raw) as { started: number; count: number } : null
    const state = saved && now - saved.started < WINDOW_MS ? saved : { started: now, count: 0 }
    if (state.count >= MAX_RELOADS) return false
    sessionStorage.setItem(RECOVERY_KEY, JSON.stringify({ started: state.started, count: state.count + 1 }))
  } catch {
    return false
  }
  location.reload()
  return true
}

type Props = { children: ReactNode; resetKey: string }

/** Keeps an isolated screen crash from blanking the app and attempts recovery automatically. */
export class ErrorBoundary extends Component<Props, { error: unknown; key: string }> {
  state = { error: null as unknown, key: this.props.resetKey }
  static getDerivedStateFromError(error: unknown) { return { error } }
  static getDerivedStateFromProps(props: Props, state: { key: string }) {
    return props.resetKey === state.key ? null : { error: null, key: props.resetKey }
  }
  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error(error, info.componentStack)
    reloadOnce()
  }
  render() { return this.state.error ? <RecoveryScreen /> : this.props.children }
}

function RecoveryScreen() {
  const { t } = useTranslation()
  useEffect(() => {
    const timer = window.setTimeout(() => reloadOnce(), 12_000)
    const online = () => reloadOnce()
    window.addEventListener('online', online)
    return () => { window.clearTimeout(timer); window.removeEventListener('online', online) }
  }, [])
  return (
    <div className="mx-auto grid min-h-[40vh] max-w-md place-items-center px-6" role="status">
      <div className="grid justify-items-center gap-3">
        <span className="skeleton h-2 w-24 rounded-full" />
        <button className="btn btn-primary" onClick={() => { sessionStorage.removeItem(RECOVERY_KEY); location.reload() }}>{t('common.retry')}</button>
      </div>
    </div>
  )
}
