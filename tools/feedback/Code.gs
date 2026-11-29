/**
 * SkiScrapex feedback sheet: a Google Apps Script web app that receives
 * in-game feedback reports (game/src/app/feedback.ts) and appends one row
 * per report to the "Feedback" tab of the sheet it is bound to. Screenshots
 * are saved as JPEGs in a Drive folder and linked from the row.
 *
 * Setup (docs/feedback.md): in the sheet, Extensions > Apps Script, paste
 * this file, Deploy > New deployment > Web app, Execute as: Me, Who has
 * access: Anyone. Put the /exec URL in game/src/app/feedbackConfig.ts.
 *
 * The URL is public. The script only appends, caps every field, ignores
 * anything that is not a SkiScrapex report and stops after RATE_PER_HOUR
 * reports an hour, so the worst a stranger can do is add junk rows.
 */

var SHEET_NAME = 'Feedback'
var FOLDER_NAME = 'SkiScrapex feedback screenshots'
var RATE_PER_HOUR = 120
var MAX_SHOT_BYTES = 600 * 1024

var COLUMNS = [
  'Received', 'Build', 'Where', 'Area', 'Note', 'Answers', 'Name',
  'Mode', 'Ride', 'Input', 'Device', 'Graphics', 'Spot link', 'Screenshot', 'Page', 'Report id', 'Sent at',
]

function doPost(e) {
  var report
  try {
    report = JSON.parse(e.postData.contents)
  } catch (err) {
    return reply('bad json')
  }
  if (!report || report.schema !== 1 || typeof report.build !== 'string' || typeof report.id !== 'string') return reply('not a report')

  var lock = LockService.getScriptLock()
  if (!lock.tryLock(20000)) return reply('busy')
  try {
    if (!underRate()) return reply('rate limited')
    var sheet = feedbackSheet()
    // A report retried from a tester's outbox keeps its id: skip one already here.
    var ids = sheet.getRange(2, 16, Math.max(1, sheet.getLastRow() - 1), 1).getValues()
    for (var i = Math.max(0, ids.length - 300); i < ids.length; i++) if (ids[i][0] === report.id) return reply('duplicate')

    var shot = saveShot(report)
    var device = report.device || {}
    sheet.appendRow([
      new Date(),
      cap(report.build, 40),
      cap(report.place || report.title, 120),
      cap(report.area, 40),
      cap(report.text, 4000),
      cap(answersText(report.answers), 1500),
      cap(report.name, 60),
      cap(report.mode, 40),
      cap(report.ride, 20),
      cap(report.input, 20),
      cap((device.mobile ? 'phone ' : '') + (device.screen || '') + ' ' + (device.ua || ''), 220),
      cap(report.quality, 20),
      spotLink(report),
      shot,
      cap(report.url, 300),
      cap(report.id, 40),
      cap(report.at, 40),
    ])
    return reply('ok')
  } finally {
    lock.releaseLock()
  }
}

/** Opening the URL in a browser shows it is alive. */
function doGet() {
  return reply('SkiScrapex feedback endpoint is running')
}

function reply(text) {
  return ContentService.createTextOutput(text).setMimeType(ContentService.MimeType.TEXT)
}

function feedbackSheet() {
  var book = SpreadsheetApp.getActiveSpreadsheet()
  var sheet = book.getSheetByName(SHEET_NAME) || book.insertSheet(SHEET_NAME, 0)
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(COLUMNS)
    sheet.setFrozenRows(1)
    sheet.getRange(1, 1, 1, COLUMNS.length).setFontWeight('bold')
    sheet.setColumnWidth(5, 420)
  }
  return sheet
}

function underRate() {
  var cache = CacheService.getScriptCache()
  var key = 'n' + Math.floor(Date.now() / 3600000)
  var count = Number(cache.get(key) || 0)
  if (count >= RATE_PER_HOUR) return false
  cache.put(key, String(count + 1), 3700)
  return true
}

function saveShot(report) {
  var data = report.screenshot
  if (typeof data !== 'string' || data.indexOf('data:image/jpeg;base64,') !== 0) return ''
  var bytes = Utilities.base64Decode(data.slice('data:image/jpeg;base64,'.length))
  if (bytes.length > MAX_SHOT_BYTES) return ''
  var folders = DriveApp.getFoldersByName(FOLDER_NAME)
  var folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(FOLDER_NAME)
  var name = cap(report.build, 20) + ' ' + cap(report.place || 'mountain', 40) + ' ' + cap(report.id, 40) + '.jpg'
  return folder.createFile(Utilities.newBlob(bytes, 'image/jpeg', name)).getUrl()
}

function answersText(answers) {
  if (!answers || typeof answers !== 'object') return ''
  var parts = []
  for (var key in answers) if (Object.prototype.hasOwnProperty.call(answers, key)) parts.push(cap(key, 40) + ': ' + cap(answers[key], 60))
  return parts.join('\n')
}

function spotLink(report) {
  var at = report.at_xz
  if (!at || at.length !== 3) return ''
  for (var i = 0; i < 3; i++) if (typeof at[i] !== 'number' || !isFinite(at[i])) return ''
  return 'https://johnstonstu.github.io/SkiScrapeX/?at=' + Math.round(at[0]) + ',' + Math.round(at[1]) + ',' + Math.round(at[2])
}

/** Strings only, trimmed, and a leading = + - @ neutralised so a cell can never become a formula. */
function cap(value, max) {
  var text = value === undefined || value === null ? '' : String(value)
  text = text.slice(0, max)
  return /^[=+\-@]/.test(text) ? "'" + text : text
}
