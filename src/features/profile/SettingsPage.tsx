import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { DownloadSimple, Eye, EyeSlash } from '@phosphor-icons/react'
import { LinkRow, PageHeader, Panel, Segmented, Toggle } from '../../ui/kit'
import { useSettings, APP_SKINS, BOARD_THEMES, PIECE_SETS, SOUND_SETS, LANGS, LANG_NAMES, PROFILE_CHECK_INTERVALS } from '../../settings'
import { play, preloadSounds } from '../../chess/sounds'
import { REPO_URL } from '../../ui/links'

const KNIGHTS = import.meta.glob('../../assets/pieces/*/wN.svg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>
const KINGS = import.meta.glob('../../assets/pieces/*/bK.svg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>
const pieceUrl = (all: Record<string, string>, set: string) => Object.entries(all).find(([k]) => k.includes(`/${set}/`))?.[1]

export default function SettingsPage() {
  const { t } = useTranslation()
  const s = useSettings()
  // the token is pasted from another page: showing it lets the player check what was pasted
  const [showToken, setShowToken] = useState(false)
  return (
    <div className="mx-auto max-w-2xl pb-8">
      <PageHeader title={t('settings.title')} />
      <div className="grid gap-4 px-4 lg:px-6">
        <Panel className="grid gap-4 p-4">
          <div>
            <div className="mb-1.5 text-sm font-bold text-fg-3">{t('settings.language')}</div>
            <div className="grid grid-cols-3 gap-1.5">
              {LANGS.map((l) => (
                <button
                  key={l}
                  lang={l}
                  onClick={() => s.set({ lang: l })}
                  aria-pressed={s.lang === l}
                  className={`min-h-11 rounded-md text-ui font-bold ${
                    s.lang === l ? 'bg-raise-2 text-fg ring-2 ring-accent' : 'bg-panel-2 text-fg-2 hover:bg-raise'
                  }`}
                >
                  {LANG_NAMES[l]}
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="mb-1.5 text-sm font-bold text-fg-3">{t('settings.theme')}</div>
            <Segmented
              value={s.theme}
              onChange={(theme) => s.set({ theme })}
              options={[
                { value: 'system', label: t('settings.system') },
                { value: 'dark', label: t('settings.dark') },
                { value: 'light', label: t('settings.light') },
              ]}
            />
          </div>
          <div>
            <div className="mb-1.5 text-sm font-bold text-fg-3">{t('settings.personalizedTheme')}</div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {APP_SKINS.map((skin) => (
                <button
                  key={skin}
                  onClick={() => s.set(skin === 'cream' ? { skin, theme: 'light', board: 'cream' } : { skin, theme: 'dark' })}
                  aria-pressed={s.skin === skin}
                  className={`flex min-h-14 items-center gap-2 rounded-lg border border-line p-2 text-sm font-bold transition-transform active:scale-[0.98] ${s.skin === skin ? 'ring-2 ring-accent' : 'bg-panel-2'}`}
                >
                  <span
                    className="h-7 w-7 shrink-0 rounded-full border border-black/15"
                    style={{ background: skin === 'gold' ? 'linear-gradient(135deg,#242321 50%,#c5a15b 50%)' : skin === 'blue' ? 'linear-gradient(135deg,#202936 50%,#5598dc 50%)' : skin === 'green' ? 'linear-gradient(135deg,#202820 50%,#70a85a 50%)' : 'linear-gradient(135deg,#f8f4eb 50%,#c5a77d 50%)' }}
                  />
                  {t(`settings.skins.${skin}`)}
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="mb-1.5 text-sm font-bold text-fg-3">{t('settings.board')}</div>
            <div className="grid grid-cols-5 gap-2 sm:grid-cols-6">
              {BOARD_THEMES.map((b) => (
                // data-board gives the swatch that theme's square colours, the same ones the board uses
                <button
                  key={b}
                  data-board={b}
                  onClick={() => s.set({ board: b })}
                  className={`grid aspect-square grid-cols-2 overflow-hidden rounded-md transition-transform duration-150 active:scale-[0.97] ${
                    s.board === b ? 'ring-3 ring-accent ring-offset-2 ring-offset-panel' : ''
                  }`}
                  aria-label={t(`settings.boardColors.${b}`)}
                  aria-pressed={s.board === b}
                >
                  <span style={{ background: 'var(--sq-light)' }} />
                  <span style={{ background: 'var(--sq-dark)' }} />
                  <span style={{ background: 'var(--sq-dark)' }} />
                  <span style={{ background: 'var(--sq-light)' }} />
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="mb-1.5 text-sm font-bold text-fg-3">{t('settings.pieces')}</div>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
              {PIECE_SETS.map((p) => (
                <button
                  key={p}
                  onClick={() => s.set({ pieces: p })}
                  aria-pressed={s.pieces === p}
                  className={`flex flex-col items-center gap-1 rounded-lg p-2 transition-[background-color,transform] duration-150 active:scale-[0.97] ${
                    s.pieces === p ? 'bg-raise-2 ring-2 ring-accent' : 'bg-panel-2 hover:bg-raise'
                  }`}
                >
                  <span className="flex">
                    <img src={pieceUrl(KNIGHTS, p)} width={38} height={38} alt="" />
                    <img src={pieceUrl(KINGS, p)} width={38} height={38} alt="" />
                  </span>
                  <span className="text-xs font-semibold capitalize text-fg-2">{p}</span>
                </button>
              ))}
            </div>
          </div>
        </Panel>

        <Panel className="divide-y divide-line px-4">
          <Toggle checked={s.sound} onChange={(v) => s.set({ sound: v })} label={t('settings.sound')} />
          {s.sound && (
            <div className="py-3">
              <div className="mb-1.5 text-sm font-bold text-fg-3">{t('settings.soundSet')}</div>
              <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
                {SOUND_SETS.map((set) => (
                  <button
                    key={set}
                    onClick={() => {
                      s.set({ soundSet: set })
                      preloadSounds(set)
                      // let the user hear it: a move, then a capture
                      play('move')
                      setTimeout(() => play('capture'), 380)
                    }}
                    aria-pressed={s.soundSet === set}
                    className={`min-h-11 rounded-md text-ui font-bold ${
                      s.soundSet === set ? 'bg-raise-2 text-fg ring-2 ring-accent' : 'bg-panel-2 text-fg-2 hover:bg-raise'
                    }`}
                  >
                    {t(`settings.soundSets.${set}`)}
                  </button>
                ))}
              </div>
            </div>
          )}
          <Toggle checked={s.haptics} onChange={(v) => s.set({ haptics: v })} label={t('settings.haptics')} />
          <Toggle checked={s.coords} onChange={(v) => s.set({ coords: v })} label={t('settings.coords')} />
          <Toggle checked={s.showDests} onChange={(v) => s.set({ showDests: v })} label={t('settings.showDests')} />
          <Toggle checked={s.animation} onChange={(v) => s.set({ animation: v })} label={t('settings.animation')} />
          <Toggle checked={s.highContrast} onChange={(v) => s.set({ highContrast: v })} label={t('settings.highContrast')} hint={t('settings.highContrastHint')} />
          <Toggle checked={s.autoQueen} onChange={(v) => s.set({ autoQueen: v })} label={t('settings.autoQueen')} />
        </Panel>

        <Panel className="grid gap-4 p-4">
          <div>
            <label htmlFor="depth" className="flex items-center justify-between font-semibold">
              {t('settings.reviewDepth')} <span className="tabular text-fg-2">{s.reviewDepth}</span>
            </label>
            <input
              id="depth"
              type="range"
              min={10}
              max={20}
              value={s.reviewDepth}
              onChange={(e) => s.set({ reviewDepth: Number(e.target.value) })}
              className="mt-2 w-full accent-[var(--accent)]"
            />
            <p className="text-sm text-fg-3">{t('settings.reviewDepthHelp')}</p>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="min-w-0 text-sm font-semibold">
              <span className="flex items-center justify-between">Engine line for review <span className="tabular text-fg-2">#{s.reviewLine}</span></span>
              <input aria-label="Engine line for review" type="range" min={1} max={3} step={1} value={s.reviewLine} onChange={(e) => s.set({ reviewLine: Number(e.target.value) as 1 | 2 | 3 })} className="mt-2 w-full accent-[var(--accent)]" />
              <span className="text-xs font-normal text-fg-3">1 = strongest line; 2 or 3 = alternative engine ideas.</span>
            </label>
            <label className="min-w-0 text-sm font-semibold">
              <span className="flex items-center justify-between">Move animation gap <span className="tabular text-fg-2">{s.reviewPlaybackSeconds.toFixed(1)} s</span></span>
              <input aria-label="Move animation gap" type="range" min={0.5} max={5} step={0.5} value={s.reviewPlaybackSeconds} onChange={(e) => s.set({ reviewPlaybackSeconds: Number(e.target.value) })} className="mt-2 w-full accent-[var(--accent)]" />
              <span className="text-xs font-normal text-fg-3">Pause between each move in the engine's explanation.</span>
            </label>
          </div>
          <div className="border-t border-line pt-4">
            <label htmlFor="chesscom-user" className="text-sm font-semibold">Chess.com public profile</label>
            <input id="chesscom-user" className="field mt-1" value={s.chessComUsername} onChange={(e) => s.set({ chessComUsername: e.target.value.trim() })} placeholder="Chess.com username" autoCapitalize="off" autoCorrect="off" spellCheck={false} />
            <label className="mt-3 block text-sm font-semibold" htmlFor="profile-refresh">Automatic progress check <span className="font-normal text-fg-3">({s.profileCheckIntervalHours >= 720 ? 'Monthly' : s.profileCheckIntervalHours >= 168 ? 'Weekly' : s.profileCheckIntervalHours >= 24 ? Math.round(s.profileCheckIntervalHours / 24) + ' day(s)' : 'Every ' + s.profileCheckIntervalHours + ' hour(s)'})</span></label>
            <input id="profile-refresh" type="range" min={0} max={PROFILE_CHECK_INTERVALS.length - 1} step={1} value={Math.max(0, PROFILE_CHECK_INTERVALS.indexOf(s.profileCheckIntervalHours as (typeof PROFILE_CHECK_INTERVALS)[number]))} onChange={(e) => s.set({ profileCheckIntervalHours: PROFILE_CHECK_INTERVALS[Number(e.target.value)] })} className="mt-2 w-full accent-[var(--accent)]" />
            <div className="flex justify-between text-[11px] text-fg-3"><span>Hourly</span><span>Monthly</span></div>
            <p className="mt-1 text-xs text-fg-3">Automatic checks run while Profile is open. Chess.com may cache public archive data for up to 12 hours.</p>
          </div>
          <div>
            <label htmlFor="lichess-token" className="font-semibold">
              {t('settings.lichessToken')}
            </label>
            <div className="mt-2 flex gap-2">
              <input
                id="lichess-token"
                type={showToken ? 'text' : 'password'}
                autoComplete="off"
                spellCheck={false}
                className="field min-w-0 flex-1 font-mono text-sm"
                value={s.lichessToken}
                onChange={(e) => s.set({ lichessToken: e.target.value })}
                placeholder="lip_…"
              />
              <button
                type="button"
                className="btn btn-icon"
                onClick={() => setShowToken((v) => !v)}
                aria-label={t(showToken ? 'settings.hideToken' : 'settings.showToken')}
                title={t(showToken ? 'settings.hideToken' : 'settings.showToken')}
                aria-controls="lichess-token"
              >
                {showToken ? <EyeSlash size={20} weight="bold" /> : <Eye size={20} weight="bold" />}
              </button>
            </div>
            <p className="mt-1 text-sm text-fg-3">
              {t('settings.lichessTokenHelp')}{' '}
              <a href="https://lichess.org/account/oauth/token" target="_blank" rel="noreferrer" className="font-semibold text-accent underline underline-offset-2">
                lichess.org/account/oauth/token
              </a>
            </p>
          </div>
        </Panel>

        <LinkRow to="/settings/engines" size="compact" icon={<span className="grid h-9 w-9 place-items-center rounded-xl bg-raise-2 text-accent">♟</span>} title="ADD ENGINE" sub="Import, test, select and manage your chess engines" />

        {/* the backup lives on the profile; this is the way to it from where people look for data tasks */}
        <LinkRow
          to="/profile#backup"
          size="compact"
          icon={<DownloadSimple size={20} weight="bold" className="shrink-0 text-fg-3" aria-hidden />}
          title={t('profile.backup')}
          sub={t('settings.backupSub')}
        />

        <p className="px-1 text-sm text-fg-3">
          {t('settings.about')}{' '}
          <a href={REPO_URL} target="_blank" rel="noreferrer" className="font-semibold text-accent underline underline-offset-2">
            {t('settings.source')}
          </a>
        </p>
      </div>
    </div>
  )
}
