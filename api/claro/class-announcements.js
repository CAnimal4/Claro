const { CLASSES, actor, body, db, json } = require('../_lib/claro');

module.exports = async function handler(req, res) {
  try {
    if (req.method === 'GET') {
      const classId = String(req.query?.classId || '').trim();
      if (!CLASSES.includes(classId)) return json(res, 400, { error: 'Choose a valid class.' });
      const rows = await db(`claro_class_announcements?class_id=eq.${encodeURIComponent(classId)}&select=id,class_id,title,body,created_at&order=created_at.desc&limit=50`);
      return json(res, 200, { announcements: rows });
    }
    if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed.' });
    const user = await actor(req);
    if (!user) return json(res, 401, { error: 'Sign in to post a class announcement.' });
    const data = body(req);
    const classId = String(data.classId || '').trim();
    if (!CLASSES.includes(classId)) return json(res, 400, { error: 'Choose a valid class.' });
    if (user.role === 'teacher' && !user.classes.includes(classId)) return json(res, 403, { error: 'You can only post to your assigned classes.' });
    const title = String(data.title || '').trim().slice(0, 120);
    const message = String(data.body || '').trim().slice(0, 1200);
    if (title.length < 3 || message.length < 3) return json(res, 400, { error: 'Add a short title and message.' });
    const rows = await db('claro_class_announcements', { method: 'POST', body: JSON.stringify({ class_id: classId, title, body: message, author_id: user.id }) });
    return json(res, 201, { announcement: rows[0] });
  } catch (error) {
    return json(res, 500, { error: error.message || 'Could not load or publish the class announcement.' });
  }
};
