/**
 * Where in-game feedback goes: the URL of the Google Apps Script web app
 * that writes reports into Stu's feedback sheet (setup: docs/feedback.md,
 * script: tools/feedback/Code.gs). The URL is public by design; the script
 * only appends rows, caps sizes and rate-limits.
 *
 * Empty means no sheet yet: the form still works and offers the report as
 * text to copy or save. A build can also set it with VITE_FEEDBACK_URL.
 */
export const FEEDBACK_ENDPOINT: string = (import.meta.env.VITE_FEEDBACK_URL as string | undefined) || ''
