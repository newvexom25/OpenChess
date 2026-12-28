import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Camera, Horse, Sparkle, PencilSimple, Trash, Plus, UsersThree } from '@phosphor-icons/react'
import { db, type CloneRow } from '../../db/db'
import { uid } from '../../chess/util'
import { PageHeader, Panel, Segmented, EmptyState, ConfirmSheet } from '../../ui/kit'
import { BotAvatar } from './BotAvatar'
import { cloneBot } from '../clone/clone'
import { botGameUrl } from './resume'

function imageData(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

export default function CreateBot() {
  const nav = useNavigate()
  const bots = useLiveQuery(async () => (await db.clones.toArray()).filter((bot) => bot.username === 'custom').sort((a, b) => b.createdAt - a.createdAt), [])
  const [tab, setTab] = useState<'create' | 'manage'>('create')
  const [name, setName] = useState('')
  const [elo, setElo] = useState(1200)
  const [avatar, setAvatar] = useState('')
  const [saving, setSaving] = useState(false)
  const [editing, setEditing] = useState<CloneRow | null>(null)
  const [editName, setEditName] = useState('')
  const [editElo, setEditElo] = useState(1200)
  const [editAvatar, setEditAvatar] = useState('')
  const [removing, setRemoving] = useState<CloneRow | null>(null)

  const save = async () => {
    if (!name.trim() || saving) return
    setSaving(true)
    const id = uid()
    const row: CloneRow = {
      id, name: name.trim(), displayName: name.trim(), avatarDataUrl: avatar || undefined,
      source: 'local', username: 'custom', period: 'all', createdAt: Date.now(),
      games: 0, elo, book: {},
    }
    try {
      await db.clones.put(row)
      setName('')
      setElo(1200)
      setAvatar('')
      setTab('manage')
    } finally {
      setSaving(false)
    }
  }

  const beginEdit = (bot: CloneRow) => {
    setEditing(bot)
    setEditName(bot.displayName || bot.name)
    setEditElo(bot.elo)
    setEditAvatar(bot.avatarDataUrl || '')
  }
  const saveEdit = async () => {
    if (!editing || !editName.trim()) return
    await db.clones.update(editing.id, {
      name: editName.trim(), displayName: editName.trim(), elo: editElo,
      avatarDataUrl: editAvatar || undefined,
    })
    setEditing(null)
  }

  return (
    <div className="mx-auto grid max-w-3xl gap-4 px-4 pb-8 lg:px-6">
      <PageHeader title="My bots" back="/play" />
      <Segmented
        className="w-full"
        label="Bot library"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'create', label: 'Create bot' },
          { value: 'manage', label: 'Manage bots' },
        ]}
      />
      {tab === 'create' ? (
        <Panel className="overflow-hidden">
          <div className="relative grid justify-items-center gap-3 bg-gradient-to-br from-accent/15 via-panel to-raise-2 px-5 py-7 text-center">
            <div className="grid h-28 w-28 place-items-center overflow-hidden rounded-3xl border border-accent/40 bg-panel shadow-lg">
              {avatar ? <img src={avatar} alt="Bot portrait preview" className="h-full w-full object-cover" /> : <Horse size={60} weight="duotone" className="text-accent" />}
            </div>
            <div>
              <div className="text-xl font-extrabold">{name.trim() || 'Your new bot'}</div>
              <div className="mt-1 text-sm font-semibold text-fg-3 tabular">{elo} Elo</div>
            </div>
            <label className="btn cursor-pointer">
              <Camera size={18} weight="bold" /> Choose photo
              <input className="sr-only" type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void imageData(f).then(setAvatar)
              }} />
            </label>
          </div>
          <div className="grid gap-5 p-4">
            <label className="grid gap-1.5 text-sm font-bold">
              Bot name
              <input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="Enter a name" />
            </label>
            <section className="grid gap-3">
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="bot-elo" className="text-sm font-bold">Playing strength</label>
                <span className="rounded-xl bg-raise-2 px-3 py-1.5 text-lg font-extrabold tabular text-accent">{elo}</span>
              </div>
              <input id="bot-elo" type="range" min="100" max="3200" step="50" value={elo} onChange={(e) => setElo(Number(e.target.value))} className="w-full accent-[var(--accent)]" />
              <div className="flex justify-between text-xs text-fg-3"><span>Beginner · 100</span><span>Master · 3200</span></div>
              <p className="text-xs text-fg-3">The selected Elo controls the strength of the built-in chess engine.</p>
            </section>
            <button className="btn btn-primary min-h-12 justify-center" disabled={!name.trim() || saving} onClick={() => void save()}>
              <Sparkle size={19} weight="bold" /> {saving ? 'Creating…' : 'Create bot'}
            </button>
          </div>
        </Panel>
      ) : (
        <section className="grid gap-3">
          <div className="flex items-center justify-between gap-2">
            <div><h2 className="text-lg font-extrabold">Your custom bots</h2><p className="text-sm text-fg-3">Edit profiles, change strength, play or remove bots.</p></div>
            <button className="btn" onClick={() => setTab('create')}><Plus size={18} weight="bold" /> Create</button>
          </div>
          {!bots?.length ? <Panel><EmptyState text="No custom bots yet. Create your first bot to see it here." /></Panel> : bots.map((bot) => (
            <Panel key={bot.id} className="flex flex-wrap items-center gap-3 p-4">
              <BotAvatar bot={cloneBot(bot, '')} size={52} />
              <div className="min-w-0 flex-1">
                <div className="truncate font-extrabold">{bot.displayName || bot.name}</div>
                <div className="text-sm text-fg-3 tabular">{bot.elo} Elo · Custom bot</div>
              </div>
              <button className="btn" onClick={() => nav(botGameUrl('clone-' + bot.id))}>Play</button>
              <button className="btn" onClick={() => beginEdit(bot)} aria-label={'Edit ' + bot.name}><PencilSimple size={18} weight="bold" /> Edit</button>
              <button className="btn btn-ghost" onClick={() => setRemoving(bot)} aria-label={'Delete ' + bot.name}><Trash size={18} weight="bold" /></button>
            </Panel>
          ))}
        </section>
      )}
      <Panel className="flex items-center gap-3 p-3">
        <UsersThree size={22} className="text-fg-3" />
        <p className="min-w-0 flex-1 text-sm text-fg-3">Imported player clones remain separate in the Clone section. This page only manages bots you create here.</p>
        <button className="btn" onClick={() => nav('/clones')}>Clones</button>
      </Panel>
      <ConfirmSheet
        open={!!removing}
        title="Delete custom bot?"
        body={'Delete ' + (removing?.displayName || removing?.name || 'this bot') + '? This cannot be undone.'}
        confirmLabel="Delete"
        onCancel={() => setRemoving(null)}
        onConfirm={() => { if (removing) void db.clones.delete(removing.id); setRemoving(null) }}
      />
      {editing && (
        <Panel className="grid gap-4 border-2 border-accent/30 p-4">
          <h2 className="text-lg font-extrabold">Edit bot</h2>
          <div className="flex items-center gap-3">
            <div className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-2xl bg-raise-2">
              {editAvatar ? <img src={editAvatar} alt="Bot portrait" className="h-full w-full object-cover" /> : <Horse size={42} className="text-accent" />}
            </div>
            <label className="btn cursor-pointer"><Camera size={18} /> Change photo<input className="sr-only" type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => { const f = e.target.files?.[0]; if (f) void imageData(f).then(setEditAvatar) }} /></label>
          </div>
          <label className="grid gap-1 text-sm font-semibold">Bot name<input className="field" value={editName} onChange={(e) => setEditName(e.target.value)} maxLength={40} /></label>
          <div className="flex items-center justify-between"><label htmlFor="edit-bot-elo" className="text-sm font-semibold">Strength</label><strong className="tabular text-accent">{editElo} Elo</strong></div>
          <input id="edit-bot-elo" type="range" min="100" max="3200" step="50" value={editElo} onChange={(e) => setEditElo(Number(e.target.value))} className="w-full accent-[var(--accent)]" />
          <div className="flex gap-2"><button className="btn btn-primary flex-1" disabled={!editName.trim()} onClick={() => void saveEdit()}>Save changes</button><button className="btn" onClick={() => setEditing(null)}>Cancel</button></div>
        </Panel>
      )}
    </div>
  )
}
