/**
 * Playtest telemetry bridge for a claude.ai preview that shows the game in an
 * <iframe> (see docs/telemetry.md). Inline this script in the wrapper page,
 * after the iframe. The artifact runtime (`window.claude`) lives on the
 * wrapper, not in the game's frame, so the recorder sends its saves here by
 * postMessage and this passes them to the artifact's database and downloads.
 * The artifact must be published with capabilities { db: {}, downloads: true }.
 */
;(() => {
  const frame = document.querySelector('iframe')
  const found = {}
  const use = (name) => (found[name] ??= Promise.resolve(window.claude ? window.claude.use(name) : null).catch(() => null))
  window.addEventListener('message', async (event) => {
    const message = event.data
    if (!message || message.skiTele !== 1 || !frame || event.source !== frame.contentWindow) return
    const reply = (body) => event.source.postMessage({ skiTeleReply: message.id, ...body }, '*')
    try {
      if (message.op === 'hello') return reply({ ok: true, db: Boolean(await use('db')), downloads: Boolean(await use('downloads')) })
      if (message.op === 'set' || message.op === 'update') {
        const db = await use('db')
        if (!db) throw { code: 'no_db' }
        await db.doc(message.path)[message.op](message.data)
        return reply({ ok: true })
      }
      if (message.op === 'save') {
        const downloads = await use('downloads')
        if (!downloads) throw { code: 'no_downloads' }
        await downloads.save({ filename: message.filename, data: message.text })
        return reply({ ok: true })
      }
      reply({ ok: false, code: 'bad_op' })
    } catch (error) {
      reply({ ok: false, code: (error && error.code) || 'error', message: String((error && error.message) || error) })
    }
  })
})()
