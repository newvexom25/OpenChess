import type { EngineAsset } from '../db/db'
import { UciWorker } from './uci'

export const SELECTED_ENGINE_KEY = 'oc-selected-engine'

export interface WorkerPackage {
  url: string
  nnueUrl?: string
  cleanup: () => void
}

/** Builds a classic worker bootstrap. UCI JS is the executable; WASM and NNUE are companion assets. */
export function createEngineWorker(script: Blob, assets: EngineAsset[] = []): WorkerPackage {
  const urls: string[] = []
  const assetMap: Record<string, string> = {}
  let nnueUrl: string | undefined
  for (const asset of assets) {
    const url = URL.createObjectURL(asset.blob)
    urls.push(url)
    const base = asset.name.split('/').pop() ?? asset.name
    assetMap[asset.name] = url
    assetMap[base] = url
    if (base.toLowerCase().endsWith('.nnue')) nnueUrl = url
  }
  const scriptUrl = URL.createObjectURL(script)
  urls.push(scriptUrl)
  const bootstrap = [
    'self.Module = self.Module || {};',
    'const __ocAssets = ' + JSON.stringify(assetMap) + ';',
    'const __ocLocate = self.Module.locateFile;',
    'self.Module.locateFile = function(path, prefix) {',
    '  const name = String(path).split(/[\\\\/]/).pop();',
    '  return __ocAssets[path] || __ocAssets[name] || (__ocLocate ? __ocLocate(path, prefix) : (prefix || "") + path);',
    '};',
    'importScripts(' + JSON.stringify(scriptUrl) + ');',
  ].join('\n')
  const url = URL.createObjectURL(new Blob([bootstrap], { type: 'text/javascript' }))
  urls.push(url)
  return {
    url,
    nnueUrl,
    cleanup: () => urls.forEach((x) => URL.revokeObjectURL(x)),
  }
}

export interface PackageFile {
  name: string
  blob: Blob
}

/** Small ZIP reader for normal, non-encrypted engine bundles (stored or deflate entries). */
export async function unzipEnginePackage(zip: Blob): Promise<PackageFile[]> {
  const bytes = new Uint8Array(await zip.arrayBuffer())
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const min = Math.max(0, bytes.length - 65_557)
  let end = -1
  for (let i = bytes.length - 22; i >= min; i--) {
    if (view.getUint32(i, true) === 0x06054b50) { end = i; break }
  }
  if (end < 0) throw new Error('The ZIP package is not valid.')
  const entries = view.getUint16(end + 10, true)
  let cursor = view.getUint32(end + 16, true)
  const decoder = new TextDecoder()
  const files: PackageFile[] = []
  let totalSize = 0
  for (let i = 0; i < entries; i++) {
    if (view.getUint32(cursor, true) !== 0x02014b50) throw new Error('The ZIP package directory is damaged.')
    const method = view.getUint16(cursor + 10, true)
    const compressedSize = view.getUint32(cursor + 20, true)
    const uncompressedSize = view.getUint32(cursor + 24, true)
    const nameLength = view.getUint16(cursor + 28, true)
    const extraLength = view.getUint16(cursor + 30, true)
    const commentLength = view.getUint16(cursor + 32, true)
    const localOffset = view.getUint32(cursor + 42, true)
    const archiveName = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLength))
    cursor += 46 + nameLength + extraLength + commentLength
    if (!archiveName || archiveName.endsWith('/') || archiveName.startsWith('__MACOSX/')) continue
    const name = archiveName.split('/').pop() ?? archiveName
    const extension = name.toLowerCase().split('.').pop()
    if (!['js', 'wasm', 'nnue', 'so'].includes(extension ?? '')) continue
    totalSize += uncompressedSize
    if (uncompressedSize > 200 * 1024 * 1024 || totalSize > 512 * 1024 * 1024) throw new Error('The engine package is too large to import.')
    if (view.getUint32(localOffset, true) !== 0x04034b50) continue
    const localNameLength = view.getUint16(localOffset + 26, true)
    const localExtraLength = view.getUint16(localOffset + 28, true)
    const start = localOffset + 30 + localNameLength + localExtraLength
    const compressed = bytes.subarray(start, start + compressedSize)
    let unpacked: ArrayBuffer
    if (method === 0) {
      unpacked = compressed.slice().buffer
    } else if (method === 8) {
      try {
        const stream = new Blob([compressed.slice().buffer]).stream().pipeThrough(new DecompressionStream('deflate-raw' as CompressionFormat))
        unpacked = await new Response(stream).arrayBuffer()
      } catch {
        throw new Error('This device cannot decompress the ZIP engine package. Try importing its JS launcher and companion files instead.')
      }
    } else {
      continue
    }
    files.push({ name, blob: new Blob([unpacked]) })
  }
  if (!files.some((f) => f.name.toLowerCase().endsWith('.js'))) {
    if (files.some((f) => f.name.toLowerCase().endsWith('.so'))) throw new Error('This ZIP contains an Android .so native library, not a JavaScript UCI worker. OpenChess currently cannot load arbitrary native engine libraries; they need a dedicated Android native adapter.');
    throw new Error('The ZIP must contain a JavaScript UCI engine launcher. Native .so files are detected but cannot be run by the WebView engine.');
  }
  return files
}



/** Reads a gzip-compressed TAR and extracts supported browser-engine files. */
export async function untarGzipEnginePackage(archive: Blob): Promise<PackageFile[]> {
  let bytes: Uint8Array
  try {
    const stream = archive.stream().pipeThrough(new DecompressionStream('gzip'))
    bytes = new Uint8Array(await new Response(stream).arrayBuffer())
  } catch {
    throw new Error('This .tar.gz archive could not be decompressed. Check that it is a valid gzip-compressed TAR file.')
  }

  const decoder = new TextDecoder()
  const files: PackageFile[] = []
  const nativeFiles: string[] = []
  let cursor = 0
  let totalSize = 0
  while (cursor + 512 <= bytes.length) {
    const header = bytes.subarray(cursor, cursor + 512)
    if (header.every((byte) => byte === 0)) break
    const nameEnd = header.indexOf(0)
    const name = decoder.decode(header.subarray(0, nameEnd < 0 ? 100 : nameEnd))
    const prefixEnd = header.subarray(345, 500).indexOf(0)
    const prefix = decoder.decode(header.subarray(345, prefixEnd < 0 ? 155 : prefixEnd))
    const fullName = prefix ? prefix + '/' + name : name
    const sizeText = decoder.decode(header.subarray(124, 136)).replace(/\0.*$/, '').trim()
    const size = Number.parseInt(sizeText || '0', 8)
    if (!Number.isFinite(size) || size < 0 || cursor + 512 + size > bytes.length) {
      throw new Error('The TAR archive has an invalid file entry.')
    }
    const base = fullName.split('/').pop() ?? fullName
    const extension = base.toLowerCase().split('.').pop()
    const fileBytes = bytes.subarray(cursor + 512, cursor + 512 + size)
    const isElf = fileBytes.length >= 4 && fileBytes[0] === 0x7f && fileBytes[1] === 0x45 && fileBytes[2] === 0x4c && fileBytes[3] === 0x46
    if (extension === 'so' || isElf) nativeFiles.push(base)
    if (['js', 'wasm', 'nnue'].includes(extension ?? '')) {
      totalSize += size
      if (size > 200 * 1024 * 1024 || totalSize > 512 * 1024 * 1024) {
        throw new Error('The engine package is too large to import.')
      }
      const blobBuffer = new ArrayBuffer(fileBytes.byteLength)
      new Uint8Array(blobBuffer).set(fileBytes)
      files.push({ name: base, blob: new Blob([blobBuffer]) })
    }
    cursor += 512 + Math.ceil(size / 512) * 512
  }

  if (!files.some((file) => file.name.toLowerCase().endsWith('.js'))) {
    if (nativeFiles.length) {
      throw new Error('This .tar.gz contains native Android engine file(s): ' + nativeFiles.join(', ') + '. They were recognized, but native ELF engines need an Android-side UCI process adapter; they cannot run as browser workers.')
    }
    throw new Error('The .tar.gz archive was read, but it does not contain a JavaScript UCI engine launcher. Native Android binaries need a separate native execution adapter.')
  }
  return files
}

/** Sends the UCI handshake and a shallow start-position search; a saved engine must actually answer. */
export async function testEnginePackage(script: Blob, assets: EngineAsset[]): Promise<string> {
  const pkg = createEngineWorker(script, assets)
  const worker = new UciWorker(pkg.url, 'Imported engine')
  try {
    worker.post('uci')
    await worker.waitFor((line) => line.trim() === 'uciok', 15_000, 'The engine did not answer its UCI handshake.')
    if (pkg.nnueUrl) worker.post('setoption name EvalFile value ' + pkg.nnueUrl)
    worker.post('isready')
    await worker.waitFor((line) => line.trim() === 'readyok', 15_000, 'The engine did not become ready.')
    worker.post('position startpos')
    worker.post('go depth 1')
    const best = await worker.waitFor((line) => line.startsWith('bestmove '), 30_000, 'The engine did not return a move.')
    const move = best.trim().split(/\s+/)[1]
    if (!move) throw new Error('The engine returned an empty move.')
    return move
  } finally {
    worker.terminate()
    pkg.cleanup()
  }
}
