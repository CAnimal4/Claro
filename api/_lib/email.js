const { db } = require('./claro');

const preferenceByEvent = { request: 'email_requests', announcement: 'email_announcements', status: 'email_status_changes', admin_status: 'email_status_changes', module: 'email_new_modules' };
const escapeHtml = value => String(value || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

async function readSenderResponse(response) {
  const contentType = response.headers.get('content-type') || 'unknown content type';
  const text = await response.text();
  let result;
  try {
    result = JSON.parse(text.replace(/^\uFEFF/, '').replace(/^\)\]\}',?\s*/, ''));
  } catch (_) {
    const summary = text.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 220);
    const detail = summary ? ' Google said: ' + summary : '';
    throw new Error('Google email sender returned an unreadable response (HTTP ' + response.status + ', ' + contentType + ').' + detail);
  }
  if (!response.ok || !result || result.ok !== true) {
    throw new Error((result && result.error) || ('Google email sender rejected the request (HTTP ' + response.status + ').'));
  }
  return result;
}

async function sendClaroEmailInternal(event, classId, subject, body) {
  const endpoint = process.env.CLARO_APPS_SCRIPT_URL;
  const secret = process.env.CLARO_APPS_SCRIPT_SECRET;
  if (!endpoint || !secret) return { configured: false, sent: 0 };
  const preference = preferenceByEvent[event];
  if (!preference) throw new Error('Unknown Claro email event.');
  const role = event === 'admin_status' || (event === 'request' && !classId) ? 'admin' : 'teacher';
  let profiles = await db('claro_profiles?role=eq.' + role + '&' + preference + '=eq.true&select=user_id,email');
  if (event === 'request' && !classId) {
    profiles = await db('claro_profiles?role=eq.admin&' + preference + '=eq.true&select=user_id,email');
  } else if (event === 'request' && classId) {
    const assigned = await db('claro_teacher_classes?class_id=eq.' + encodeURIComponent(classId) + '&select=user_id');
    const ids = new Set(assigned.map(row => row.user_id));
    const teachers = profiles.filter(profile => ids.has(profile.user_id));
    profiles = teachers;
  } else if (role === 'teacher' && event !== 'announcement' && classId) {
    const assigned = await db('claro_teacher_classes?class_id=eq.' + encodeURIComponent(classId) + '&select=user_id');
    const ids = new Set(assigned.map(row => row.user_id));
    profiles = profiles.filter(profile => ids.has(profile.user_id));
  }
  const recipients = [...new Set(profiles.map(profile => String(profile.email || '').trim().toLowerCase()).filter(email => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)))];
  if (!recipients.length) return { configured: true, sent: 0 };
  const safeSubject = String(subject).replace(/[\r\n]/g, ' ').slice(0, 180);
  const safeBody = String(body).slice(0, 5000);
  const target = role;
  const link = 'https://clarospanish.vercel.app/' + target;
  const messages = recipients.map(to => ({ to, subject: safeSubject, body: safeBody, htmlBody: '<div style="font-family:Arial,sans-serif;line-height:1.5"><h2>' + escapeHtml(safeSubject) + '</h2><p>' + escapeHtml(safeBody).replace(/\n/g, '<br>') + '</p><p><a href="' + link + '">Open Claro</a></p></div>' }));
  let sent = 0;
  try {
    for (let start = 0; start < messages.length; start += 25) {
      const batch = messages.slice(start, start + 25);
      const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ secret, messages: batch }), signal: AbortSignal.timeout(8000) });
      const result = await readSenderResponse(response);
      sent += result.sent || 0;
    }
    return { configured: true, sent };
  } catch (error) {
    console.warn('Claro email alert failed:', error.message);
    return { configured: true, sent, error: error.message };
  }
}

async function sendClaroEmail(event, classId, subject, body) {
  try {
    return await sendClaroEmailInternal(event, classId, subject, body);
  } catch (error) {
    console.warn('Claro email alert could not be prepared:', error.message);
    return { configured: !!(process.env.CLARO_APPS_SCRIPT_URL && process.env.CLARO_APPS_SCRIPT_SECRET), sent: 0, error: error.message };
  }
}

async function sendClaroTestEmail(recipient) {
  const endpoint = process.env.CLARO_APPS_SCRIPT_URL;
  const secret = process.env.CLARO_APPS_SCRIPT_SECRET;
  if (!endpoint || !secret) return { configured: false, sent: 0 };
  const to = String(recipient || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return { configured: true, sent: 0, error: 'No valid account email is available.' };
  const subject = 'Claro email delivery test';
  const body = 'This confirms that your Claro account can receive teacher dashboard email alerts.';
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret, messages: [{ to, subject, body, htmlBody: '<p>' + escapeHtml(body) + '</p><p><a href="https://clarospanish.vercel.app/teacher">Open Claro</a></p>' }] }),
      signal: AbortSignal.timeout(8000),
    });
    const result = await readSenderResponse(response);
    return { configured: true, sent: result.sent || 0 };
  } catch (error) {
    console.warn('Claro test email failed:', error.message);
    return { configured: true, sent: 0, error: error.message };
  }
}

module.exports = { sendClaroEmail, sendClaroTestEmail };
