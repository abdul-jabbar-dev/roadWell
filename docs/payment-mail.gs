// Sends the owner an email for each payment receipt of a customer. Set up once, with the owner's Google account:
// 1. script.google.com > New project, paste this file.
// 2. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone. Allow it to send email.
// 3. Put the address it shows into PAYMENT_WEBHOOK_URL of the server (Render > Environment). Keep that address private.
function doPost(e) {
  var d = JSON.parse(e.postData.contents);
  var ext = d.type === 'application/pdf' ? 'pdf' : d.type === 'image/png' ? 'png' : 'jpg';
  MailApp.sendEmail({
    to: Session.getEffectiveUser().getEmail(),
    subject: 'Bahonix payment: ' + String(d.organization).slice(0, 80) + ', ' + String(d.transactionId).slice(0, 80),
    body: 'Organization: ' + d.organization + '\nTransaction ID: ' + d.transactionId + '\n\nCheck it in bKash, then record the payment under Customers.',
    attachments: [Utilities.newBlob(Utilities.base64Decode(d.file), d.type, 'receipt.' + ext)],
  });
  return ContentService.createTextOutput('ok');
}
