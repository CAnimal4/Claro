function doPost(e) {
  try {
    var payload = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var expected = PropertiesService.getScriptProperties().getProperty('CLARO_EMAIL_SECRET');
    if (!expected || !payload.secret || !constantTimeEquals_(expected, String(payload.secret))) {
      return json_({ ok: false, error: 'Unauthorized.' });
    }
    var messages = Array.isArray(payload.messages) ? payload.messages : [];
    if (!messages.length || messages.length > 25) return json_({ ok: false, error: 'Invalid email batch.' });
    if (MailApp.getRemainingDailyQuota() < messages.length) return json_({ ok: false, error: 'Daily email quota reached.' });
    var sent = 0;
    messages.forEach(function(message) {
      var to = String(message.to || '').trim();
      var subject = String(message.subject || '').replace(/[\r\n]/g, ' ').slice(0, 180);
      var body = String(message.body || '').slice(0, 5000);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) || !subject || !body) throw new Error('Invalid email message.');
      MailApp.sendEmail({ to: to, subject: subject, body: body, htmlBody: String(message.htmlBody || body).slice(0, 10000), name: 'Claro Spanish' });
      sent += 1;
    });
    return json_({ ok: true, sent: sent });
  } catch (error) {
    return json_({ ok: false, error: String(error && error.message || 'Email delivery failed.').slice(0, 240) });
  }
}

function constantTimeEquals_(a, b) {
  if (a.length !== b.length) return false;
  var difference = 0;
  for (var i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}

function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}
