/**
 * Puts the requests of the website into this Google Sheet. It lives in the Sheet: Extensions > Apps Script.
 * Deploy > New deployment > Web app, "Execute as: Me", "Who has access: Anyone". The address that Google then shows
 * is LEAD_WEBHOOK_URL. Keep it secret: whoever has it can add rows.
 */
function doPost(e) {
  var d = JSON.parse(e.postData.contents);
  // The apostrophe keeps a text a text: no formula from a stranger, and no phone number turned into a sum.
  var t = function (v) { return v ? "'" + String(v).slice(0, 2000) : ''; };
  var lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    SpreadsheetApp.getActiveSpreadsheet().getSheets()[0].appendRow([
      new Date(), t(d.kind), t(d.topic), t(d.name), t(d.organization), t(d.phone), t(d.buses), t(d.email), t(d.scope), t(d.message), 'New',
    ]);
  } finally {
    lock.releaseLock();
  }
  return ContentService.createTextOutput('ok');
}
