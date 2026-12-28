import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type EngineAsset, type EngineRow } from '../../db/db'
import { uid } from '../../chess/util'
import { resetSharedEngine } from '../../engine/engine'
import { SELECTED_ENGINE_KEY, testEnginePackage, unzipEnginePackage, untarGzipEnginePackage } from '../../engine/enginePackage'
import { PageHeader, Panel, SectionTitle } from '../../ui/kit'

type PendingEngine = { scriptName: string; script: Blob; assets: EngineAsset[] }

function readImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

export default function EngineManager() {
  const records = useLiveQuery(() => db.engines.orderBy('createdAt').reverse().toArray(), [])
  const [name, setName] = useState('')
  const [avatar, setAvatar] = useState('')
  const [pending, setPending] = useState<PendingEngine | null>(null)
  const [tested, setTested] = useState(false)
  const [working, setWorking] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const selectedId = typeof localStorage === 'undefined' ? null : localStorage.getItem(SELECTED_ENGINE_KEY)
  const selectedName = useMemo(() => records?.find((r) => r.id === selectedId)?.name ?? 'Built-in Stockfish 19', [records, selectedId])

  const chooseFiles = async (list: FileList | null) => {
    if (!list?.length) return
    setError('')
    setMessage('')
    setPending(null)
    setTested(false)
    setWorking(true)
    try {
      const picked = Array.from(list)
      const expanded: { name: string; blob: Blob }[] = []
      for (const file of picked) {
        const lower = file.name.toLowerCase()
        if (lower.endsWith('.tar.gz') || lower.endsWith('.tgz')) expanded.push(...await untarGzipEnginePackage(file))
        else if (lower.endsWith('.zip')) expanded.push(...await unzipEnginePackage(file))
        else expanded.push({ name: file.name, blob: file })
      }
      const scriptFile = expanded.find((f) => /^(engine|stockfish)([-_.][^/]*)?\.js$/i.test(f.name.split('/').pop() ?? f.name)) ?? expanded.find((f) => f.name.toLowerCase().endsWith('.js'))
      if (!scriptFile) {
        if (expanded.some((f) => f.name.toLowerCase().endsWith('.so'))) throw new Error('Detected an Android .so native library. It is not a standalone Web Worker, so it cannot run in the current browser engine. Native engine support needs an Android-side UCI adapter.');
        throw new Error('No JavaScript UCI launcher was found. Select a .js engine, a .zip bundle, or a .tar.gz/.tgz archive containing a JS launcher. WASM and NNUE files are companion assets.');
      }
      const assets = expanded.filter((f) => /\.(wasm|nnue)$/i.test(f.name)).map((f) => ({ name: f.name, blob: f.blob }))
      setPending({ scriptName: scriptFile.name, script: scriptFile.blob, assets })
      setMessage('Loaded ' + scriptFile.name + (assets.length ? ' with ' + assets.length + ' companion asset(s).' : '.'))
    } catch (e) {
      setError((e as Error)?.message || 'Could not read that engine package.')
    } finally {
      setWorking(false)
    }
  }

  const test = async () => {
    if (!pending) return
    setWorking(true)
    setError('')
    setMessage('Testing UCI handshake and first move…')
    try {
      const best = await testEnginePackage(pending.script, pending.assets)
      setTested(true)
      setMessage('Engine test passed. It answered UCI and returned ' + best + ' from the starting position.')
    } catch (e) {
      setTested(false)
      setError((e as Error)?.message || 'This file did not behave as a UCI engine worker.')
    } finally {
      setWorking(false)
    }
  }

  const add = async () => {
    if (!pending || !tested || !name.trim()) return
    setWorking(true)
    try {
      const row: EngineRow = {
        id: uid(),
        name: name.trim(),
        avatarDataUrl: avatar || undefined,
        scriptName: pending.scriptName,
        script: pending.script,
        assets: pending.assets,
        createdAt: Date.now(),
        testedAt: Date.now(),
      }
      await db.engines.put(row)
      setName('')
      setAvatar('')
      setPending(null)
      setTested(false)
      setMessage('Engine saved to this device. Select it below to use it for reviews and compatible games.')
    } catch (e) {
      setError((e as Error)?.message || 'Could not save this engine.')
    } finally {
      setWorking(false)
    }
  }

  const select = (id?: string) => {
    if (id) localStorage.setItem(SELECTED_ENGINE_KEY, id)
    else localStorage.removeItem(SELECTED_ENGINE_KEY)
    resetSharedEngine()
    setMessage(id ? 'Selected ' + (records?.find((r) => r.id === id)?.name ?? 'custom engine') + '.' : 'Built-in Stockfish 19 selected.')
  }

  const remove = async (row: EngineRow) => {
    await db.engines.delete(row.id)
    if (localStorage.getItem(SELECTED_ENGINE_KEY) === row.id) select()
  }

  return (
    <div className="mx-auto grid max-w-3xl gap-4 px-4 pb-8 lg:px-6">
      <PageHeader title="Engine library" back="/settings" />
      <Panel className="grid gap-4 p-4">
      <div className="flex items-center gap-3 rounded-2xl bg-gradient-to-br from-accent/15 via-panel to-raise-2 p-4">
        <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-raise-2 text-3xl text-accent shadow-inner">♟</div>
        <div className="min-w-0">
          <SectionTitle>Engine library</SectionTitle>
          <p className="mt-1 text-sm text-fg-3">Import, test and choose the engine used for analysis.</p>
        </div>
      </div>
      <div className="grid gap-3 rounded-2xl border border-line bg-panel-2 p-4 shadow-sm">
        <label className="text-sm font-semibold">Engine name
          <input className="field mt-1" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. My Stockfish build" maxLength={48} />
        </label>
        <label className="text-sm font-semibold">Engine portrait
          <input className="field mt-1" type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void readImage(f).then(setAvatar).catch(() => setError('Could not read that image.'))
          }} />
        </label>
        {avatar && <div className="flex items-center gap-3 rounded-xl bg-raise/60 p-3"><img src={avatar} alt="Engine portrait preview" className="h-16 w-16 rounded-2xl object-cover ring-2 ring-accent/40" /><span className="text-sm font-semibold text-fg-2">Engine portrait preview</span></div>}
        <label className="text-sm font-semibold">Engine files
          <input className="field mt-1" type="file" multiple accept=".js,.wasm,.nnue,.zip,.tar.gz,.tgz,.so,application/zip,application/wasm,application/gzip,application/x-gzip,application/x-tar,application/octet-stream" onChange={(e) => void chooseFiles(e.target.files)} />
        </label>
        <p className="text-xs text-fg-3">Recognized inputs: .js UCI workers; .zip and .tar.gz/.tgz packages containing a JS launcher; .wasm/.nnue companion assets; and Android .so libraries (detected, but not executable by the WebView importer).</p>
        {pending && <p className="text-xs text-fg-2">{pending.scriptName} · {pending.assets.map((a) => a.name).join(', ') || 'No companion assets'}</p>}
        <div className="flex flex-wrap gap-2">
          <button className="btn" disabled={!pending || working} onClick={() => void test()}>{working ? 'Working…' : 'Test engine'}</button>
          <button className="btn btn-primary" disabled={!pending || !tested || !name.trim() || working} onClick={() => void add()}>Add engine</button>
        </div>
      </div>
      {message && <p className="text-sm text-fg-2" role="status">{message}</p>}
      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
      <div className="grid gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold">Active engine</span>
          <span className="text-xs text-fg-3">{selectedName}</span>
        </div>
        <button className="btn w-full justify-start" aria-pressed={!selectedId} onClick={() => select()}>Use built-in Stockfish 19</button>
        {(records ?? []).map((row) => (
          <div key={row.id} className="flex items-center gap-3 rounded-lg border border-line p-3">
            {row.avatarDataUrl ? <img src={row.avatarDataUrl} alt="" className="h-11 w-11 rounded-lg object-cover" /> : <div className="grid h-11 w-11 place-items-center rounded-lg bg-raise font-extrabold text-accent">♟</div>}
            <div className="min-w-0 flex-1">
              <div className="truncate font-bold">{row.name}</div>
              <div className="text-xs text-fg-3">{row.scriptName} · Tested</div>
            </div>
            <button className={selectedId === row.id ? 'btn btn-primary' : 'btn'} onClick={() => select(row.id)}>{selectedId === row.id ? 'Selected' : 'Select'}</button>
            <button className="btn btn-ghost" aria-label={'Delete ' + row.name} onClick={() => void remove(row)}>Delete</button>
          </div>
        ))}
        {!records?.length && <p className="text-sm text-fg-3">No custom engines added yet.</p>}
      </div>
      </Panel>
    </div>
  )
}
