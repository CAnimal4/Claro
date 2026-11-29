const { CLASSES, actor, body, db, json } = require('../_lib/claro');

module.exports = async function handler(req, res) {
  try {
    const user = await actor(req);
    if (!user || user.role !== 'admin') return json(res, 403, { error: 'Admin access required.' });
    const c = require('../_lib/claro').config();
    if (req.method === 'GET') {
      const profiles = await db('claro_profiles?select=user_id,display_name,email,role,email_requests,email_announcements,email_status_changes,email_new_modules&order=display_name.asc');
      const assignments = await db('claro_teacher_classes?select=user_id,class_id');
      return json(res, 200, { teachers: profiles.filter(p => p.role === 'teacher').map(p => ({ ...p, classes: assignments.filter(a => a.user_id === p.user_id).map(a => a.class_id) })), classes: CLASSES });
    }
    if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed.' });
    const data = body(req);
    if (data.action === 'invite') {
      const email = String(data.email || '').trim().toLowerCase();
      const displayName = String(data.displayName || '').trim().slice(0,100);
      const classes = [...new Set((data.classes || []).filter(x => CLASSES.includes(x)))];
      if (!email.includes('@') || !displayName || !classes.length) return json(res, 400, { error: 'Enter a name, valid email, and at least one class.' });
      const inviteHeaders = { apikey: c.service, 'Content-Type': 'application/json' };
      if (!c.modernSecret) inviteHeaders.Authorization = `Bearer ${c.service}`;
      const invited = await fetch(`${c.url}/auth/v1/admin/generate_link`, { method: 'POST', headers: inviteHeaders, body: JSON.stringify({ type: 'invite', email, data: { display_name: displayName }, redirect_to: `${process.env.CLARO_PUBLIC_URL || 'https://clarospanish.vercel.app'}/teacher` }) });
      const invitedText = await invited.text();
      if (!invited.ok) return json(res, invited.status, { error: 'Could not create a teacher setup link. Check whether the email already has a Claro account and whether the teacher redirect URL is allowed in Supabase Auth.' });
      const inviteData = JSON.parse(invitedText);
      const authUser = inviteData.user || inviteData;
      const actionLink = inviteData.properties?.action_link || inviteData.action_link;
      if (!authUser?.id || !actionLink) return json(res, 502, { error: 'Supabase did not return a complete teacher setup link.' });
      await db('claro_profiles', { method: 'POST', body: JSON.stringify({ user_id: authUser.id, role: 'teacher', display_name: displayName, email }) });
      await db('claro_teacher_classes', { method: 'POST', body: JSON.stringify(classes.map(class_id => ({ user_id: authUser.id, class_id }))) });
      return json(res, 201, { teacher: { id: authUser.id, displayName, email, classes }, actionLink });
    }
    if (data.action === 'assign') {
      const teacherId = String(data.teacherId || '');
      const classes = [...new Set((data.classes || []).filter(x => CLASSES.includes(x)))];
      const profiles = await db(`claro_profiles?user_id=eq.${encodeURIComponent(teacherId)}&select=role`);
      if (profiles[0]?.role !== 'teacher') return json(res, 404, { error: 'Teacher account not found.' });
      await db(`claro_teacher_classes?user_id=eq.${encodeURIComponent(teacherId)}`, { method: 'DELETE' });
      if (classes.length) await db('claro_teacher_classes', { method: 'POST', body: JSON.stringify(classes.map(class_id => ({ user_id: teacherId, class_id }))) });
      return json(res, 200, { ok: true, classes });
    }
    return json(res, 400, { error: 'Unknown admin action.' });
  } catch (error) { return json(res, 500, { error: error.message || 'Could not manage Claro accounts.' }); }
};
