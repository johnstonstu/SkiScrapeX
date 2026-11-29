/**
 * The in-game feedback form (pause menu "Send feedback", N, or the title
 * menu). Shows the build's asks and the questions for the area you are in
 * (app/feedbackFocus.ts), a note, an optional screenshot, and sends the
 * report (app/feedback.ts). If sending fails it shows the report as text to
 * copy or save, which also works inside sandboxed frames.
 */
import { AREAS, CURRENT_ASKS, focusFor, questionsFor, type FocusPlace } from '../app/feedbackFocus'
import { newReport, rememberName, rememberedName, reportText, sendReport, TEXT_MAX, type FeedbackContext, type FeedbackReport } from '../app/feedback'
import { escapeHtml } from '../app/format'

export interface FeedbackSnapshot {
  context: FeedbackContext
  place: FocusPlace
  /** JPEG data URL of the view, or null when it could not be read. */
  screenshot: string | null
}

export interface FeedbackPanel {
  /** Fill the form for where the tester is now. */
  open(snapshot: FeedbackSnapshot): void
}

export function createFeedbackPanel(panel: HTMLElement, endpoint: string, onClose: () => void): FeedbackPanel {
  let snapshot: FeedbackSnapshot | null = null
  let answers: Record<string, string> = {}
  let areaId = ''
  let note = ''
  let keepShot = true
  let sending = false

  const close = () => {
    panel.hidden = true
    onClose()
  }

  const header = (lead: string) =>
    `<header><div><h2>Send feedback</h2><p class="menu-lead">${lead}</p></div>` +
    '<button type="button" class="close" aria-label="Close"><kbd class="for-keys">Esc</kbd><kbd class="for-pad" data-btn="b"></kbd><span>Back</span></button></header>'

  const chips = (id: string, options: readonly string[]) =>
    `<div class="chips" role="group">${options
      .map((option) => `<button type="button" data-q="${escapeHtml(id)}" data-a="${escapeHtml(option)}" aria-pressed="${answers[id] === option}">${escapeHtml(option)}</button>`)
      .join('')}</div>`

  const renderForm = () => {
    if (!snapshot) return
    const place = { ...snapshot.place }
    const area = AREAS.find((a) => a.id === areaId) ?? focusFor(place)
    const questions = questionsFor(place, area)
    const where = snapshot.context.place || snapshot.context.title || 'On the mountain'
    panel.innerHTML =
      header('Goes straight to Stu. No account needed, every field is optional.') +
      '<section class="fb-asks" aria-label="What this build needs"><h3 class="settings-section">This build, we most want to hear about</h3>' +
      `<ul>${CURRENT_ASKS.map((ask) => `<li>${escapeHtml(ask)}</li>`).join('')}</ul></section>` +
      '<h3 class="settings-section">Where you are</h3>' +
      `<div class="fb-where"><strong>${escapeHtml(where)}</strong><span>${escapeHtml(area.label)}</span><p>${escapeHtml(area.lookFor)}</p></div>` +
      `<div class="fb-areas chips" role="group" aria-label="About another part of the mountain">${AREAS.map(
        (a) => `<button type="button" data-area="${a.id}" aria-pressed="${a.id === area.id}">${escapeHtml(a.label.split(' (')[0])}</button>`,
      ).join('')}</div>` +
      questions.map((q) => `<div class="style-row settings-row fb-question"><span>${escapeHtml(q.ask)}</span>${chips(q.id, q.options)}</div>`).join('') +
      '<h3 class="settings-section">Tell us more</h3>' +
      `<textarea class="fb-note" rows="4" maxlength="${TEXT_MAX}" placeholder="What happened, where, and what you expected. Bugs, ideas and anything that felt off are all welcome."></textarea>` +
      '<div class="fb-extras">' +
      (snapshot.screenshot
        ? `<label class="fb-shot"><img alt="Screenshot of your view" src="${snapshot.screenshot}"><span><input type="checkbox" class="fb-keep"${keepShot ? ' checked' : ''}> Include this screenshot</span></label>`
        : '') +
      `<label class="fb-name"><span>Your name (optional)</span><input type="text" maxlength="60" autocomplete="nickname" value="${escapeHtml(rememberedName())}"></label>` +
      '</div>' +
      '<div class="fb-send"><button type="button" class="primary fb-go">Send feedback</button><p class="fb-status" role="status"></p></div>'
    const textarea = panel.querySelector<HTMLTextAreaElement>('.fb-note')!
    textarea.value = note
    textarea.addEventListener('input', () => (note = textarea.value))
    panel.querySelector('.close')!.addEventListener('click', close)
    panel.querySelector('.fb-keep')?.addEventListener('change', (event) => (keepShot = (event.target as HTMLInputElement).checked))
    for (const button of panel.querySelectorAll<HTMLButtonElement>('[data-q]')) {
      button.addEventListener('click', () => {
        const id = button.dataset.q!
        const answer = button.dataset.a!
        if (answers[id] === answer) delete answers[id]
        else answers[id] = answer
        for (const other of panel.querySelectorAll<HTMLButtonElement>(`[data-q="${CSS.escape(id)}"]`)) other.setAttribute('aria-pressed', String(answers[id] === other.dataset.a))
      })
    }
    for (const button of panel.querySelectorAll<HTMLButtonElement>('[data-area]')) {
      button.addEventListener('click', () => {
        if (button.dataset.area === area.id) return
        areaId = button.dataset.area!
        renderForm()
        panel.querySelector<HTMLElement>(`[data-area="${areaId}"]`)?.focus()
      })
    }
    panel.querySelector('.fb-go')!.addEventListener('click', () => void send(area.id))
    // Open on the first answer, not the Send button (menu navigation starts on `.primary` otherwise).
    panel.querySelector('.fb-question [data-q]')?.setAttribute('data-nav-start', '')
  }

  const send = async (area: string) => {
    if (!snapshot || sending) return
    const name = panel.querySelector<HTMLInputElement>('.fb-name input')?.value ?? ''
    rememberName(name)
    if (!note.trim() && !Object.keys(answers).length) {
      panel.querySelector('.fb-status')!.textContent = 'Pick an answer or write a note first.'
      return
    }
    sending = true
    const go = panel.querySelector<HTMLButtonElement>('.fb-go')!
    go.disabled = true
    panel.querySelector('.fb-status')!.textContent = 'Sending…'
    const context = { ...snapshot.context, area }
    const report = newReport(context, answers, note, name, keepShot ? snapshot.screenshot : null)
    const sent = await sendReport(endpoint, report)
    sending = false
    if (sent) renderThanks()
    else renderCopy(report)
  }

  const renderThanks = () => {
    panel.innerHTML =
      header('Thanks, that helps a lot.') +
      '<div class="fb-done"><p>Your report is on its way to Stu. Send as many as you like: one per spot or problem is perfect.</p>' +
      '<div class="fb-send"><button type="button" class="primary fb-back">Back to skiing</button><button type="button" class="fb-again">Send another</button></div></div>'
    panel.querySelector('.close')!.addEventListener('click', close)
    panel.querySelector('.fb-back')!.addEventListener('click', close)
    panel.querySelector('.fb-again')!.addEventListener('click', () => {
      reset()
      renderForm()
    })
    reset()
    panel.querySelector<HTMLElement>('.fb-back')!.focus()
  }

  const renderCopy = (report: FeedbackReport) => {
    const text = reportText(report)
    panel.innerHTML =
      header(endpoint ? 'Could not reach the feedback sheet from here.' : 'This build has no feedback sheet set up yet.') +
      '<div class="fb-done"><p>Your report is kept on this device and will go out with the next one that sends. ' +
      'You can also copy it and text or email it to Stu.</p>' +
      `<textarea class="fb-copy" rows="10" readonly>${escapeHtml(text)}</textarea>` +
      '<div class="fb-send"><button type="button" class="primary fb-copy-go">Copy report</button><button type="button" class="fb-save">Save as a file</button><button type="button" class="fb-back">Back to skiing</button></div>' +
      '<p class="fb-status" role="status"></p></div>'
    const box = panel.querySelector<HTMLTextAreaElement>('.fb-copy')!
    const status = panel.querySelector('.fb-status')!
    panel.querySelector('.close')!.addEventListener('click', close)
    panel.querySelector('.fb-back')!.addEventListener('click', close)
    panel.querySelector('.fb-copy-go')!.addEventListener('click', async () => {
      box.focus()
      box.select()
      try {
        await navigator.clipboard.writeText(text)
        status.textContent = 'Copied. Paste it into a message to Stu.'
      } catch {
        // Clipboard can be blocked (sandboxed frames, older browsers): the text is selected for Ctrl+C / long-press.
        status.textContent = 'Copy is blocked here. The text is selected: press Ctrl+C (or long-press and Copy).'
      }
    })
    panel.querySelector('.fb-save')!.addEventListener('click', () => {
      try {
        const link = document.createElement('a')
        link.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
        link.download = `skiscrapex-feedback-${report.id}.txt`
        document.body.append(link)
        link.click()
        link.remove()
        status.textContent = 'Saved (check your downloads).'
      } catch {
        status.textContent = 'Saving is blocked here. Use Copy instead.'
      }
    })
    reset()
    panel.querySelector<HTMLElement>('.fb-copy-go')!.focus()
  }

  const reset = () => {
    answers = {}
    note = ''
    keepShot = true
  }

  return {
    open(next) {
      snapshot = next
      areaId = ''
      renderForm()
      panel.hidden = false
      panel.scrollTop = 0
    },
  }
}
