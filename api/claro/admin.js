const { CLASSES, actor, body, db, json } = require('../_lib/claro');

function teacherRedirectTo() {
  const fallback = 'https://clarospanish.vercel.app';
  let base = fallback;
  try {
    const configured = new URL(process.env.CLARO_PUBLIC_URL || fallback);
    if (configured.protocol === 'https:' && !['localhost', '127.0.0.1', '::1'].includes(configured.hostname)) base = configured.origin;
  } catch (_) {}
  return new URL('/teacher', base).toString();
}

function withTeacherRedirect(actionLink, redirectTo) {
  const link = new URL(actionLink);
  link.searchParams.set('redirect_to', redirectTo);
  return link.toString();
}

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
    const inviteHeaders = { apikey: c.service, 'Content-Type': 'application/json' };
    if (!c.modernSecret) inviteHeaders.Authorization = `Bearer ${c.service}`;
    if (data.action === 'invite') {
      const email = String(data.email || '').trim().toLowerCase();
      const displayName = String(data.displayName || '').trim().slice(0,100);
      const classes = [...new Set((data.classes || []).filter(x => CLASSES.includes(x)))];
      if (!email.includes('@') || !displayName || !classes.length) return json(res, 400, { error: 'Enter a name, valid email, and at least one class.' });
      const redirectTo = teacherRedirectTo();
      const invited = await fetch(`${c.url}/auth/v1/admin/generate_link`, { method: 'POST', headers: inviteHeaders, body: JSON.stringify({ type: 'invite', email, data: { display_name: displayName }, redirect_to: redirectTo }) });
      const invitedText = await invited.text();
      if (!invited.ok) return json(res, invited.status, { error: 'Could not create a teacher setup link. Check whether the email already has a Claro account and whether the teacher redirect URL is allowed in Supabase Auth.' });
      const inviteData = JSON.parse(invitedText);
      const authUser = inviteData.user || inviteData;
      const rawActionLink = inviteData.properties?.action_link || inviteData.action_link;
      if (!authUser?.id || !rawActionLink) return json(res, 502, { error: 'Supabase did not return a complete teacher setup link.' });
      const actionLink = withTeacherRedirect(rawActionLink, redirectTo);
      await db('claro_profiles', { method: 'POST', body: JSON.stringify({ user_id: authUser.id, role: 'teacher', display_name: displayName, email }) });
      await db('claro_teacher_classes', { method: 'POST', body: JSON.stringify(classes.map(class_id => ({ user_id: authUser.id, class_id }))) });
      return json(res, 201, { teacher: { id: authUser.id, displayName, email, classes }, actionLink });
    }
    if (data.action === 'resend') {
      const teacherId = String(data.teacherId || '');
      const profiles = await db(`claro_profiles?user_id=eq.${encodeURIComponent(teacherId)}&select=user_id,email,role`);
      if (profiles[0]?.role !== 'teacher' || !profiles[0]?.email) return json(res, 404, { error: 'Teacher account not found.' });
      const redirectTo = teacherRedirectTo();
      const invited = await fetch(`${c.url}/auth/v1/admin/generate_link`, { method: 'POST', headers: inviteHeaders, body: JSON.stringify({ type: 'recovery', email: profiles[0].email, redirect_to: redirectTo }) });
      const invitedText = await invited.text();
      if (!invited.ok) return json(res, invited.status, { error: 'Could not create a new teacher setup link. Check the email address and Supabase Auth redirect settings.' });
      const inviteData = JSON.parse(invitedText);
      const rawActionLink = inviteData.properties?.action_link || inviteData.action_link;
      if (!rawActionLink) return json(res, 502, { error: 'Supabase did not return a complete teacher setup link.' });
      return json(res, 201, { teacher: { id: profiles[0].user_id, email: profiles[0].email }, actionLink: withTeacherRedirect(rawActionLink, redirectTo) });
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
