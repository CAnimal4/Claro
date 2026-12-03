const { actor, body, db, json } = require('../_lib/claro');
const { sendClaroTestEmail } = require('../_lib/email');

module.exports = async function handler(req, res) {
  try {
    const user = await actor(req);
    if (!user) return json(res, 401, { error: 'Sign in to manage preferences.' });
    if (req.method === 'GET') {
      const rows = await db(`claro_profiles?user_id=eq.${encodeURIComponent(user.id)}&select=email_requests,email_announcements,email_status_changes,email_new_modules,display_name,email`);
      return json(res, 200, { preferences: rows[0] || {}, emailConfigured: !!(process.env.CLARO_APPS_SCRIPT_URL && process.env.CLARO_APPS_SCRIPT_SECRET) });
    }
    if (req.method === 'POST') {
      if (body(req).action !== 'test_email') return json(res, 400, { error: 'Unknown preference action.' });
      const result = await sendClaroTestEmail(user.email);
      if (!result.configured) return json(res, 503, { error: 'Claro email delivery is not configured yet.' });
      if (result.error || result.sent !== 1) return json(res, 502, { error: result.error || 'The test email was not sent.' });
      return json(res, 200, { ok: true, email: user.email });
    }
    if (req.method !== 'PATCH') return json(res, 405, { error: 'Method not allowed.' });
    const data = body(req);
    const patch = {};
    for (const key of ['email_requests','email_announcements','email_status_changes','email_new_modules']) if (typeof data[key] === 'boolean') patch[key] = data[key];
    if (!Object.keys(patch).length) return json(res, 400, { error: 'No notification preferences supplied.' });
    const rows = await db(`claro_profiles?user_id=eq.${encodeURIComponent(user.id)}`, { method: 'PATCH', body: JSON.stringify(patch) });
    return json(res, 200, { preferences: rows[0] || patch, emailConfigured: !!(process.env.CLARO_APPS_SCRIPT_URL && process.env.CLARO_APPS_SCRIPT_SECRET) });
  } catch (error) { return json(res, 500, { error: error.message || 'Could not save preferences.' }); }
};
