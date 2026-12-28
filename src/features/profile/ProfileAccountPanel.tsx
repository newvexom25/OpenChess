import { useSettings, PROFILE_CHECK_INTERVALS } from '../../settings'
import { Panel, SectionTitle } from '../../ui/kit'

function intervalLabel(hours: number) {
  if (hours >= 720) return 'Monthly'
  if (hours >= 168) return 'Weekly'
  if (hours >= 24) return Math.round(hours / 24) + ' day(s)'
  return 'Every ' + hours + ' hour(s)'
}

/** Account identity and public-progress refresh controls live with the profile they affect. */
export function ProfileAccountPanel() {
  const s = useSettings()
  const index = Math.max(0, PROFILE_CHECK_INTERVALS.indexOf(s.profileCheckIntervalHours as (typeof PROFILE_CHECK_INTERVALS)[number]))
  return (
    <Panel className="grid gap-4 p-4">
      <div>
        <SectionTitle>Account & progress tracking</SectionTitle>
        <p className="mt-1 text-sm text-fg-3">Profile: <strong className="text-fg">{s.accountName.trim() || 'Player'}</strong> · Your local identity and public Chess.com progress settings.</p>
      </div>
      <label className="grid gap-1.5 text-sm font-semibold">
        Display name
        <input className="field" value={s.accountName} onChange={(e) => s.set({ accountName: e.target.value.slice(0, 48) })} maxLength={48} placeholder="Your name" autoComplete="nickname" />
      </label>
      <label className="grid gap-1.5 text-sm font-semibold">
        Chess.com username
        <input className="field" value={s.chessComUsername} onChange={(e) => s.set({ chessComUsername: e.target.value.trim() })} placeholder="Public Chess.com username" autoCapitalize="off" autoCorrect="off" spellCheck={false} />
        <span className="text-xs font-normal text-fg-3">The profile page checks this public account and loads its available ratings and games. Use the exact public username.</span>
      </label>
      <div className="grid gap-2">
        <label htmlFor="profile-refresh" className="flex items-center justify-between gap-3 text-sm font-semibold">
          Automatic progress check
          <span className="tabular text-accent">{intervalLabel(s.profileCheckIntervalHours)}</span>
        </label>
        <input id="profile-refresh" type="range" min={0} max={PROFILE_CHECK_INTERVALS.length - 1} step={1} value={index} onChange={(e) => s.set({ profileCheckIntervalHours: PROFILE_CHECK_INTERVALS[Number(e.target.value)] })} className="w-full accent-[var(--accent)]" />
        <div className="flex justify-between text-[11px] text-fg-3"><span>Hourly</span><span>Monthly</span></div>
        <p className="text-xs text-fg-3">Checks run while the app is open. Chess.com may cache public archive updates, so new games might not appear immediately.</p>
      </div>
    </Panel>
  )
}
