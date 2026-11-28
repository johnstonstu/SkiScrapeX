/**
 * Where a recording goes. Chunks are kept in memory for the Download button,
 * and when the page runs as a claude.ai artifact with the `db` capability
 * they are also saved to the artifact's database as they are made, so a
 * session comes back with no work from the player:
 *
 *   tele/<session id>                 the header and a running count
 *   tele/<session id>/chunks/<0000>   one chunk: { i, t0, t1, enc, data }
 *
 * `data` is the chunk's JSON, gzipped and base64 encoded (`enc: 'gz64'`) where
 * the browser can compress, plain JSON text (`enc: 'json'`) otherwise.
 * Outside an artifact (local dev) nothing leaves the page.
 *
 * Every chunk is also kept in the browser's IndexedDB until it has been saved,
 * so closing the tab does not lose a recording: the next visit sends what was
 * left (or adds it to the download).
 */
import type { ChunkPayload, SessionMeta } from './analyze'

export interface StoredChunk {
  i: number
  t0: number
  t1: number
  enc: 'gz64' | 'json'
  data: string
}

/** The file the Download button saves, and what `window.__telemetry.export()` returns. */
export interface SessionFile {
  meta: SessionMeta
  chunks: StoredChunk[]
  /** Recordings from earlier visits that had not been saved anywhere (only the chunks that were still waiting). */
  earlier?: SessionFile[]
}

interface DocRef {
  set(data: Record<string, unknown>): Promise<void>
  update(data: Record<string, unknown>): Promise<void>
}
interface Db {
  doc(path: string): DocRef
}
interface Downloads {
  save(request: { filename: string; data: string | Blob }): Promise<unknown>
}
type ClaudeHost = { use(name: string): Promise<unknown> }

export interface SinkStatus {
  /** `db`: saving to the artifact database; `memory`: only in this page (use Download). */
  mode: 'starting' | 'db' | 'memory'
  chunks: number
  saved: number
  /** Wall clock of the last successful save. */
  savedAt: number
  bytes: number
  error: string
  /** Recordings from earlier visits still waiting in this browser, and how many of them have now been sent. */
  earlier: number
  recovered: number
}

/**
 * The artifact runtime. The preview runs the game in a frame inside the
 * artifact's page, so the runtime may be on the page around it (same origin).
 */
function host(): ClaudeHost | null {
  type Holder = { claude?: ClaudeHost }
  for (const read of [() => window, () => window.parent, () => window.top]) {
    try {
      const found = (read() as unknown as Holder | null)?.claude
      if (found && typeof found.use === 'function') return found
    } catch {
      /* a frame from another origin: not ours to read */
    }
  }
  return null
}

async function encode(text: string): Promise<{ enc: StoredChunk['enc']; data: string }> {
  try {
    if (typeof CompressionStream === 'undefined') throw new Error('no CompressionStream')
    const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))
    const bytes = new Uint8Array(await new Response(stream).arrayBuffer())
    let binary = ''
    for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000))
    return { enc: 'gz64', data: btoa(binary) }
  } catch {
    return { enc: 'json', data: text }
  }
}

/**
 * A copy of every chunk in the browser's own storage (IndexedDB), so a
 * recording survives the tab closing before it reached the database or a
 * download. The next visit finds it and sends it along. Storage can be
 * unavailable (private window): then every call quietly does nothing.
 */
function createKeep() {
  const open: Promise<IDBDatabase | null> = new Promise((resolve) => {
    try {
      const request = indexedDB.open('skiscrapex-telemetry', 1)
      request.onupgradeneeded = () => {
        request.result.createObjectStore('sessions', { keyPath: 'id' })
        request.result.createObjectStore('chunks', { keyPath: ['id', 'i'] })
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => resolve(null)
      request.onblocked = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
  const run = <T>(mode: IDBTransactionMode, work: (tx: IDBTransaction) => IDBRequest<T> | null): Promise<T | null> =>
    open.then(
      (idb) =>
        new Promise<T | null>((resolve) => {
          if (!idb) return resolve(null)
          try {
            const tx = idb.transaction(['sessions', 'chunks'], mode)
            const request = work(tx)
            tx.oncomplete = () => resolve(request ? request.result : null)
            tx.onerror = tx.onabort = () => resolve(null)
          } catch {
            resolve(null)
          }
        }),
    )
  return {
    session: (meta: SessionMeta) => run('readwrite', (tx) => tx.objectStore('sessions').put(meta)),
    chunk: (id: string, chunk: StoredChunk) => run('readwrite', (tx) => tx.objectStore('chunks').put({ id, ...chunk })),
    saved: (id: string, i: number) => run('readwrite', (tx) => tx.objectStore('chunks').delete([id, i])),
    forget: (id: string) => run('readwrite', (tx) => tx.objectStore('sessions').delete(id)),
    /** Sessions with chunks still waiting, oldest first. */
    async waiting(except: string): Promise<SessionFile[]> {
      const sessions = ((await run('readonly', (tx) => tx.objectStore('sessions').getAll())) ?? []) as SessionMeta[]
      const chunks = ((await run('readonly', (tx) => tx.objectStore('chunks').getAll())) ?? []) as (StoredChunk & { id: string })[]
      // A recording nobody collected in two weeks is not wanted.
      const stale = Date.now() - 14 * 86400e3
      for (const session of sessions) {
        if (session.id === except || Date.parse(session.started) > stale) continue
        for (const chunk of chunks) if (chunk.id === session.id) void run('readwrite', (tx) => tx.objectStore('chunks').delete([chunk.id, chunk.i]))
        void run('readwrite', (tx) => tx.objectStore('sessions').delete(session.id))
      }
      return sessions
        .filter((session) => session.id !== except && Date.parse(session.started) > stale)
        .map((session) => ({ meta: session, chunks: chunks.filter((chunk) => chunk.id === session.id).map(({ id: _id, ...chunk }) => chunk).sort((a, b) => a.i - b.i) }))
        .sort((a, b) => String(a.meta.started).localeCompare(String(b.meta.started)))
    },
  }
}

export function createSink(meta: SessionMeta) {
  const keep = createKeep()
  void keep.session(meta)
  /** Recordings from earlier visits that never got out of the browser. */
  let earlier: SessionFile[] = []
  const chunks: StoredChunk[] = []
  const status: SinkStatus = { mode: 'starting', chunks: 0, saved: 0, savedAt: 0, bytes: 0, error: '', earlier: 0, recovered: 0 }
  let db: Db | null = null
  let headerWritten = false
  let summary: Record<string, unknown> = {}
  /** One write at a time, in order. */
  let queue: Promise<void> = Promise.resolve()
  const pending: StoredChunk[] = []

  const claude = host()
  const ready: Promise<void> = claude
    ? claude.use('db').then(
        (found) => {
          db = (found as Db | null) ?? null
          status.mode = db ? 'db' : 'memory'
        },
        () => {
          status.mode = 'memory'
        },
      )
    : Promise.resolve().then(() => {
        status.mode = 'memory'
      })

  const fail = (error: unknown) => {
    const code = (error as { code?: string } | null)?.code ?? ''
    status.error = code || String((error as Error)?.message ?? error)
    // Not a passing condition: stop trying and keep the recording in the page.
    if (code && code !== 'unavailable' && code !== 'resource_exhausted') {
      db = null
      status.mode = 'memory'
    }
  }

  async function drain() {
    await ready
    if (!db) return
    const base = `tele/${meta.id}`
    try {
      if (!headerWritten) {
        await db.doc(base).set({ ...meta, chunks: 0, t1: 0, savedAt: new Date().toISOString() })
        headerWritten = true
      }
      while (pending.length && db) {
        const chunk = pending[0]
        const ref = db.doc(`${base}/chunks/${String(chunk.i).padStart(4, '0')}`)
        try {
          await ref.set({ ...chunk })
        } catch (error) {
          // One retry for a passing fault, after a short random wait.
          if ((error as { code?: string } | null)?.code !== 'unavailable') throw error
          await new Promise((done) => setTimeout(done, 400 + Math.random() * 800))
          await ref.set({ ...chunk })
        }
        pending.shift()
        void keep.saved(meta.id, chunk.i)
        status.saved++
        status.savedAt = Date.now()
        status.error = ''
      }
      if (db) await db.doc(base).update({ chunks: status.saved, t1: chunks[chunks.length - 1]?.t1 ?? 0, savedAt: new Date().toISOString(), summary })
    } catch (error) {
      fail(error)
    }
  }

  /** Send recordings left over from earlier visits, then drop the local copies. */
  async function sendEarlier() {
    await ready
    earlier = await keep.waiting(meta.id)
    status.earlier = earlier.filter((session) => session.chunks.length).length
    for (const session of earlier) {
      if (!session.chunks.length) {
        void keep.forget(session.meta.id)
        continue
      }
      if (!db) continue
      try {
        const base = `tele/${session.meta.id}`
        // The header may be there already (some chunks saved before the tab closed): merge, do not replace.
        await db.doc(base).update({ recovered: new Date().toISOString() }).catch(() => db?.doc(base).set({ ...session.meta, recovered: new Date().toISOString() }))
        for (const chunk of session.chunks) {
          await db.doc(`${base}/chunks/${String(chunk.i).padStart(4, '0')}`).set({ ...chunk })
          void keep.saved(session.meta.id, chunk.i)
        }
        void keep.forget(session.meta.id)
        status.earlier--
        status.recovered++
      } catch (error) {
        fail(error)
        return
      }
    }
  }
  queue = queue.then(sendEarlier).catch(fail)

  return {
    status,
    /** Add a chunk: kept in memory, and saved to the artifact database when there is one. */
    push(payload: ChunkPayload, t0: number, t1: number, running: Record<string, unknown>) {
      const i = status.chunks++
      summary = running
      queue = queue
        .then(() => encode(JSON.stringify(payload)))
        .then((encoded) => {
          const chunk: StoredChunk = { i, t0, t1, ...encoded }
          chunks.push(chunk)
          pending.push(chunk)
          void keep.chunk(meta.id, chunk)
          status.bytes += chunk.data.length
          return drain()
        })
        .catch(fail)
      return queue
    },
    /** Everything recorded so far, as one file. */
    async export(): Promise<SessionFile> {
      await queue
      return { meta: { ...meta, summary }, chunks: [...chunks], earlier: earlier.filter((session) => session.chunks.length) }
    },
    /** Offer the recording as a file. Call from a click. */
    async download(): Promise<boolean> {
      await queue
      const text = JSON.stringify({ meta: { ...meta, summary }, chunks, earlier: earlier.filter((session) => session.chunks.length) })
      const filename = `skiscrapex-playtest-${meta.id}.json`
      // Once the file is out, the local copies have done their job.
      const handedOver = () => {
        for (const chunk of chunks) void keep.saved(meta.id, chunk.i)
        for (const session of earlier) {
          for (const chunk of session.chunks) void keep.saved(session.meta.id, chunk.i)
          void keep.forget(session.meta.id)
        }
        earlier = []
        status.earlier = 0
      }
      const downloads = (await host()?.use('downloads').catch(() => null)) as Downloads | null | undefined
      if (downloads) {
        try {
          await downloads.save({ filename, data: new Blob([text], { type: 'application/json' }) })
          handedOver()
          return true
        } catch {
          return false
        }
      }
      const link = document.createElement('a')
      link.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
      link.download = filename
      link.click()
      handedOver()
      setTimeout(() => URL.revokeObjectURL(link.href), 10000)
      return true
    },
  }
}

export type Sink = ReturnType<typeof createSink>
