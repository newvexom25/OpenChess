import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, Camera, ChessKnight, Sparkle } from '@phosphor-icons/react'
import { db, type CloneRow } from '../../db/db'
import { uid } from '../../chess/util'
import { PageHeader, Panel } from '../../ui/kit'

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
  const [name, setName] = useState('')
  const [elo, setElo] = useState(1200)
  const [avatar, setAvatar] = useState('')
  const [saving, setSaving] = useState(false)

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
      nav('/play?tab=clones&bot=' + encodeURIComponent('clone-' + id))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mx-auto grid max-w-2xl gap-4 px-4 pb-8 lg:px-6">
      <PageHeader title="Create a bot" back="/play" />
      <Panel className="overflow-hidden">
        <div className="relative grid justify-items-center gap-3 bg-gradient-to-br from-accent/20 via-panel to-raise-2 px-5 py-8 text-center">
          <div className="grid h-28 w-28 place-items-center overflow-hidden rounded-3xl border-2 border-accent/50 bg-panel shadow-lg">
            {avatar ? <img src={avatar} alt="Bot portrait preview" className="h-full w-full object-cover" /> : <ChessKnight size={64} weight="duotone" className="text-accent" />}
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
    </div>
  )
}
