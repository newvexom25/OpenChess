import { useCallback, useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, kvGet, kvSet } from '../../db/db'
import { useSettings } from '../../settings'
import { chesscomArchives, chesscomMonth, importRemote } from '../import/sources'
import { parseGame, chessAnalyst, analyzeGame } from '../review/analyze'
import { sharedEngine } from '../../engine/engine'
import { SectionTitle } from '../../ui/kit'
import { Panel } from '../../ui/kit'
import { ProfileAccountPanel } from './ProfileAccountPanel'
import { RatingChart } from './RatingChart'

const API_REFRESH_FLOOR_MS = 12 * 60 * 60 * 1000
const TRACKER_KEY = (user: string) => 'chesscom-tracker:' + user.toLowerCase()

type TrackerStamp = { lastCheckAt: number; lastApiAt: number }
type PublicRating = { last?: { rating?: number }; best?: { rating?: number } }
type PublicStats = {
  chess_rapid?: PublicRating
  chess_blitz?: PublicRating
  chess_bullet?: PublicRating
  chess_daily?: PublicRating
  fide?: number
  tactics?: PublicRating
}

export function ChessComTracker() {
  const username = useSettings((s) => s.chessComUsername.trim())
  const intervalHours = useSettings((s) => s.profileCheckIntervalHours)
  const reviewDepth = useSettings((s) => s.reviewDepth)
  const lang = useSettings((s) => s.lang)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState({ done: 0, total: 0 })
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [publicStats, setPublicStats] = useState<PublicStats | null>(null)
  const [publicStatsError, setPublicStatsError] = useState('')
  const active = useRef<AbortController | null>(null)
  const busyRef = useRef(false)

  useEffect(() => {
    if (!username) { setPublicStats(null); return }
    const controller = new AbortController()
    setPublicStats(null)
    setPublicStatsError('')
    void fetch('https://api.chess.com/pub/player/' + encodeURIComponent(username.toLowerCase()) + '/stats', { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(response.status === 404 ? 'Chess.com profile not found.' : 'Public Chess.com ratings could not be loaded.')
        return await response.json() as PublicStats
      })
      .then(setPublicStats)
      .catch((e: unknown) => { if ((e as Error)?.name !== 'AbortError') setPublicStatsError((e as Error)?.message || 'Public ratings unavailable.') })
    return () => controller.abort()
  }, [username])

  const stats = useLiveQuery(async () => {
    if (!username) return null
    const rows = await db.games.where('source').equals('chesscom').filter((g) => !g.deleted && !!g.userColor).toArray()
    const recent = rows.filter((g) => g.white.toLowerCase() === username.toLowerCase() || g.black.toLowerCase() === username.toLowerCase())
      .sort((a, b) => b.date - a.date).slice(0, 100)
    const reviewed = recent.filter((g) => !!g.review)
    const errors = { blunder: 0, mistake: 0, inaccuracy: 0 }
    let ownMoves = 0
    let accuracy = 0
    for (const game of reviewed) {
      if (!game.review || !game.userColor) continue
      accuracy += game.review.accuracy[game.userColor === 'w' ? 'white' : 'black']
      for (const move of game.review.moves) {
        if (move.color !== game.userColor || move.quality === 'book' || move.quality === 'forced') continue
        ownMoves++
        if (move.quality === 'blunder') errors.blunder++
        else if (move.quality === 'mistake' || move.quality === 'miss') errors.mistake++
        else if (move.quality === 'inaccuracy') errors.inaccuracy++
      }
    }
    return {
      total: recent.length,
      reviewed: reviewed.length,
      ownMoves,
      accuracy: reviewed.length ? accuracy / reviewed.length : null,
      errors,
      latest: reviewed[0]?.date,
      history: reviewed.slice().reverse().flatMap((game) => game.review && game.userColor ? [{ date: game.date, rating: Math.round(game.review.accuracy[game.userColor === 'w' ? 'white' : 'black']) }] : []),
    }
  }, [username])

  const sync = useCallback(async (deep: boolean, automatic = false) => {
    if (!username || busyRef.current) return
    busyRef.current = true
    const controller = new AbortController()
    active.current?.abort()
    active.current = controller
    setBusy(true)
    setError('')
    setStatus(automatic ? 'Checking whether a public-data refresh is due…' : 'Fetching your public Chess.com games…')
    setProgress({ done: 0, total: deep ? 100 : 20 })
    try {
      const now = Date.now()
      const stamp = await kvGet<TrackerStamp>(TRACKER_KEY(username), { lastCheckAt: 0, lastApiAt: 0 })
      if (automatic && now - stamp.lastCheckAt < intervalHours * 60 * 60 * 1000) return
      if (automatic && stamp.lastApiAt && now - stamp.lastApiAt < API_REFRESH_FLOOR_MS) {
        await kvSet(TRACKER_KEY(username), { ...stamp, lastCheckAt: now })
        setStatus('Your next check is scheduled. Chess.com has not refreshed its public archive cache yet.')
        return
      }

      const target = deep ? 100 : 20
      const archiveUrls = await chesscomArchives(username, controller.signal)
      const downloaded: Awaited<ReturnType<typeof chesscomMonth>> = []
      for (const url of archiveUrls) {
        if (controller.signal.aborted) throw new DOMException('Cancelled', 'AbortError')
        const month = await chesscomMonth(url, controller.signal)
        downloaded.push(...month)
        if (downloaded.length >= target) break
      }
      downloaded.sort((a, b) => b.date - a.date)
      const selected = downloaded.slice(0, target)
      await kvSet(TRACKER_KEY(username), { lastCheckAt: now, lastApiAt: now })

      let reviewedCount = 0
      let skippedCount = 0
      const depth = deep ? Math.min(16, Math.max(10, reviewDepth)) : Math.min(12, Math.max(10, reviewDepth))
      const movetime = deep ? 260 : 150

      for (let i = 0; i < selected.length; i++) {
        if (controller.signal.aborted) throw new DOMException('Cancelled', 'AbortError')
        const remote = selected[i]
        const row = await importRemote(remote, username)
        if (row.review) {
          skippedCount++
          setProgress({ done: i + 1, total: selected.length })
          continue
        }
        const parsed = parseGame(row.pgn)
        if (!row.userColor) { skippedCount++; setProgress({ done: i + 1, total: selected.length }); continue }
        const analyst = await chessAnalyst(parsed, depth, movetime)
        const signal = { cancelled: false }
        const abortReview = () => {
          signal.cancelled = true
          sharedEngine().stop()
        }
        controller.signal.addEventListener('abort', abortReview, { once: true })
        try {
          const result = await analyzeGame(row, parsed, depth, analyst, () => {}, signal)
          if (result) reviewedCount++
        } finally {
          controller.signal.removeEventListener('abort', abortReview)
        }
        setProgress({ done: i + 1, total: selected.length })
        setStatus('Reviewed ' + reviewedCount + ' new game(s); skipped ' + skippedCount + ' already-reviewed game(s).')
      }
      setProgress({ done: selected.length, total: selected.length })
      setStatus('Finished: ' + reviewedCount + ' newly reviewed, ' + skippedCount + ' already reviewed. Your existing game reviews were kept.')
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') setStatus('Review cancelled. Completed game reviews have been saved.')
      else setError((e as Error)?.message || 'Could not read the public Chess.com archive.')
    } finally {
      if (active.current === controller) active.current = null
      busyRef.current = false
      setBusy(false)
    }
  }, [username, intervalHours, reviewDepth])

  useEffect(() => {
    if (!username) return
    const check = () => { void sync(false, true) }
    check()
    const timer = window.setInterval(check, 60_000)
    window.addEventListener('focus', check)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', check)
      active.current?.abort()
    }
  }, [username, sync])

  if (!username) {
    return (
      <>
      <ProfileAccountPanel />
      <Panel className="p-4">
        <SectionTitle>Chess.com progress</SectionTitle>
        <p className="mt-2 text-sm text-fg-2">Add your public Chess.com username in Settings to track your recent games, review your decisions, and identify recurring mistakes.</p>
      </Panel>
      </>
    )
  }

  return (
    <>
    <ProfileAccountPanel />
    <Panel className="grid gap-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <SectionTitle>Chess.com progress</SectionTitle>
          <p className="mt-1 text-sm text-fg-3">Public games for <strong>{username}</strong></p>
        </div>
        <a className="text-sm font-semibold text-accent underline" href={'https://www.chess.com/member/' + encodeURIComponent(username)} target="_blank" rel="noreferrer">Open profile</a>
      </div>
      {publicStats && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label="Rapid" value={publicStats.chess_rapid?.last?.rating?.toString() ?? '—'} sub={publicStats.chess_rapid?.best?.rating ? 'Peak ' + publicStats.chess_rapid.best.rating : undefined} />
          <Stat label="Blitz" value={publicStats.chess_blitz?.last?.rating?.toString() ?? '—'} sub={publicStats.chess_blitz?.best?.rating ? 'Peak ' + publicStats.chess_blitz.best.rating : undefined} />
          <Stat label="Bullet" value={publicStats.chess_bullet?.last?.rating?.toString() ?? '—'} sub={publicStats.chess_bullet?.best?.rating ? 'Peak ' + publicStats.chess_bullet.best.rating : undefined} />
          <Stat label="Daily" value={publicStats.chess_daily?.last?.rating?.toString() ?? '—'} sub={publicStats.chess_daily?.best?.rating ? 'Peak ' + publicStats.chess_daily.best.rating : undefined} />
        </div>
      )}
      {publicStatsError && <p className="text-xs text-fg-3">{publicStatsError}</p>}
      {stats ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label="Games reviewed" value={String(stats.reviewed)} sub={'of ' + stats.total + ' recent games'} />
          <Stat label="Average accuracy" value={stats.accuracy == null ? '—' : stats.accuracy.toFixed(1) + '%'} />
          <Stat label="Your moves" value={String(stats.ownMoves)} />
          <Stat label="Blunders" value={String(stats.errors.blunder)} sub={stats.errors.mistake + ' mistakes · ' + stats.errors.inaccuracy + ' inaccuracies'} />
        </div>
      ) : <p className="text-sm text-fg-3">Loading your local review statistics…</p>}
      {stats && stats.history.length > 1 && (
        <div className="rounded-2xl border border-line bg-panel-2/70 p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <strong className="text-sm">Game accuracy progression</strong>
            <span className="text-xs text-fg-3">Reviewed games · oldest to newest</span>
          </div>
          <RatingChart points={stats.history} lang={lang} label="Game accuracy (%)" height={210} />
        </div>
      )}
      {busy && (
        <div className="grid gap-1">
          <div className="flex justify-between text-xs text-fg-3"><span>{status || 'Reviewing games…'}</span><span>{progress.done}/{progress.total}</span></div>
          <div className="h-2 overflow-hidden rounded-full bg-raise-2"><div className="h-full rounded-full bg-accent-mark transition-all" style={{ width: (progress.total ? progress.done / progress.total * 100 : 0) + '%' }} /></div>
        </div>
      )}
      {!busy && status && <p className="text-sm text-fg-2" role="status">{status}</p>}
      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-primary" disabled={busy} onClick={() => void sync(false)}>Review latest 20 games</button>
        <button className="btn" disabled={busy} onClick={() => void sync(true)}>Deep understanding · up to 100 games</button>
        {busy && <button className="btn" onClick={() => active.current?.abort()}>Cancel</button>}
      </div>
      <p className="text-xs text-fg-3">Only public games are read. Already-reviewed game IDs are skipped, so refreshes do not repeat their analysis. Automatic checks run while the app is open; server-side archive caching can delay fresh games.</p>
    </Panel>
    </>
  )
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return <div className="rounded-lg bg-panel-2 p-3"><div className="text-xs font-semibold text-fg-3">{label}</div><div className="mt-1 text-xl font-extrabold tabular">{value}</div>{sub && <div className="mt-0.5 text-[11px] text-fg-3">{sub}</div>}</div>
}
