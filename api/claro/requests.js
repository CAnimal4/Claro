const { randomBytes, createHash } = require('crypto');
const { CLASSES, STATUSES, actor, body, db, json } = require('../_lib/claro');
const { sendClaroEmail } = require('../_lib/email');

module.exports = async function handler(req, res) {
  try {
    const user = await actor(req);
    if (req.method === 'POST') {
      const data = body(req);
      if (!CLASSES.includes(data.classId) || String(data.title || '').trim().length < 3 || String(data.description || '').trim().length < 8) return json(res, 400, { error: 'Choose a class and enter a clear module title and description.' });
      const source = user ? user.role : 'student';
      const receiptToken = source === 'student' ? randomBytes(32).toString('hex') : null;
      if (user?.role === 'teacher' && !user.classes.includes(data.classId)) return json(res, 403, { error: 'You are not assigned to that class.' });
      const rows = await db('claro_module_requests', { method: 'POST', body: JSON.stringify({ class_id: data.classId, title: String(data.title).trim().slice(0,160), description: String(data.description).trim().slice(0,4000), source, requester_id: user?.id || null, request_type: data.requestType === 'curriculum' ? 'curriculum' : 'module', student_name: !user && data.name ? String(data.name).trim().slice(0,100) : null, receipt_token_hash: receiptToken ? createHash('sha256').update(receiptToken).digest('hex') : null, status: 'requested' }) });
      const row = rows[0];
      await db('claro_request_events', { method: 'POST', body: JSON.stringify({ request_id: row.id, actor_id: user?.id || null, event_type: source === 'student' ? 'student_submitted' : 'request_submitted', status: 'requested' }) });
      if (source === 'student' || source === 'teacher') {
        const assigned = source === 'student' ? await db(`claro_teacher_classes?class_id=eq.${encodeURIComponent(data.classId)}&select=user_id`) : [];
        const teachersIds = assigned.map(x => x.user_id);
        const adminProfiles = await db('claro_profiles?role=eq.admin&select=user_id,display_name');
        const adminIds = adminProfiles.map(x => x.user_id);
        const targetIds = [...new Set([...teachersIds, ...adminIds])];
        if (targetIds.length) await db('claro_notifications', { method: 'POST', body: JSON.stringify(targetIds.map(user_id => ({ user_id, class_id: data.classId, kind: 'request', title: source === 'student' ? 'Student module request' : 'Teacher module request', body: `${row.title}${row.student_name ? ` · ${row.student_name}` : ''}`, href: `${source === 'student' ? '/teacher' : '/admin'}?request=${row.id}` }))) });
        await sendClaroEmail('request', data.classId, source === 'student' ? 'New student module request' : 'New teacher module request', row.title + '\n' + row.description);
        if (source === 'teacher') await sendClaroEmail('request', null, 'New teacher module request', row.title + '\n' + row.description);
      }
      return json(res, 201, { request: { id: row.id, classId: row.class_id, title: row.title, status: row.status, source: row.source, createdAt: row.created_at }, receiptToken });
    }
    if (req.method === 'GET') {
      if (req.query?.receipt) { const hash=createHash('sha256').update(String(req.query.receipt)).digest('hex'); const rows=await db(`claro_module_requests?receipt_token_hash=eq.${encodeURIComponent(hash)}&select=id,class_id,title,status,teacher_approved_at,teacher_declined_at,created_at,updated_at`); return rows[0] ? json(res,200,{request:rows[0]}) : json(res,404,{error:'Request receipt not found.'}); }
      if (!user) return json(res, 401, { error: 'Sign in to view requests.' });
      const scope = user.role === 'admin' ? '' : `&class_id=in.(${user.classes.join(',') || 'none'})`;
      const rows = await db(`claro_module_requests?select=*&order=created_at.desc${scope}`);
      const visible = user.role === 'teacher' ? rows.filter(r => user.classes.includes(r.class_id)) : rows;
      return json(res, 200, { requests: visible });
    }
    if (req.method === 'PATCH') {
      if (!user) return json(res, 401, { error: 'Sign in to update a request.' });
      const data = body(req);
      const matches = await db(`claro_module_requests?id=eq.${encodeURIComponent(data.id)}&select=*`);
      const row = matches[0];
      if (!row) return json(res, 404, { error: 'Request not found.' });
      if (user.role === 'teacher') {
        if (!user.classes.includes(row.class_id) || row.source !== 'student' || (row.teacher_approved_at||row.teacher_declined_at)) return json(res, 403, { error: 'This request is not awaiting your approval.' });
        if (data.action !== 'approve' && data.action !== 'decline') return json(res, 400, { error: 'Choose approve or decline.' });
        if (data.action === 'decline') {
          const updated = await db(`claro_module_requests?id=eq.${encodeURIComponent(row.id)}`, { method: 'PATCH', body: JSON.stringify({ status: 'requested', teacher_declined_at:new Date().toISOString(), updated_at: new Date().toISOString() }) });
          await db('claro_request_events', { method: 'POST', body: JSON.stringify({ request_id: row.id, actor_id: user.id, event_type: 'teacher_declined', status: 'requested', note: String(data.note || '').slice(0,1000) }) });
          const admins=await db('claro_profiles?role=eq.admin&select=user_id');if(admins.length)await db('claro_notifications',{method:'POST',body:JSON.stringify(admins.map(a=>({user_id:a.user_id,class_id:row.class_id,kind:'request',title:'Teacher declined a student request',body:row.title,href:`/admin?request=${row.id}`})))});
          await sendClaroEmail('admin_status', null, 'A teacher declined a student request', row.title);
          return json(res, 200, { request: updated[0], declined: true });
        }
        const updated = await db(`claro_module_requests?id=eq.${encodeURIComponent(row.id)}`, { method: 'PATCH', body: JSON.stringify({ teacher_approved_at: new Date().toISOString(), updated_at: new Date().toISOString() }) });
        await db('claro_request_events', { method: 'POST', body: JSON.stringify({ request_id: row.id, actor_id: user.id, event_type: 'teacher_approved', status: 'requested' }) });
        const admins=await db('claro_profiles?role=eq.admin&select=user_id'); if(admins.length) await db('claro_notifications',{method:'POST',body:JSON.stringify(admins.map(a=>({user_id:a.user_id,class_id:row.class_id,kind:'request',title:'Teacher approved a student request',body:row.title,href:`/admin?request=${row.id}`})))});
        await sendClaroEmail('admin_status', null, 'A teacher approved a student request', row.title);
        return json(res, 200, { request: updated[0] });
      }
      if (user.role !== 'admin') return json(res, 403, { error: 'Admin access required.' });
      if (row.source === 'student' && (!row.teacher_approved_at || row.teacher_declined_at)) return json(res, 409, { error: 'The assigned teacher must approve this student request first.' });
      if (!STATUSES.includes(data.status)) return json(res, 400, { error: 'Invalid workflow stage.' });
      if(data.status!==row.status && STATUSES.indexOf(data.status)!==STATUSES.indexOf(row.status)+1)return json(res,409,{error:'Move requests one stage at a time.'});
      const updated = await db(`claro_module_requests?id=eq.${encodeURIComponent(row.id)}`, { method: 'PATCH', body: JSON.stringify({ status: data.status, updated_at: new Date().toISOString() }) });
      await db('claro_request_events', { method: 'POST', body: JSON.stringify({ request_id: row.id, actor_id: user.id, event_type: 'status_changed', status: data.status, note: String(data.note || '').slice(0,1000) }) });
      const assigned=await db(`claro_teacher_classes?class_id=eq.${encodeURIComponent(row.class_id)}&select=user_id`);
      const adminIds=row.source==='student'?(await db('claro_profiles?role=eq.admin&select=user_id')).map(x=>x.user_id):[];
      const recipientIds=[...new Set([...assigned.map(x=>x.user_id),...adminIds])];
      if(recipientIds.length)await db('claro_notifications',{method:'POST',body:JSON.stringify(recipientIds.map(user_id=>({user_id,class_id:row.class_id,kind:'status',title:'Module request updated',body:`${row.title} · ${data.status.replace('_',' ')}`,href:`/${user.role==='teacher'?'teacher':'admin'}?request=${row.id}`})))});
      await sendClaroEmail('status', row.class_id, 'Claro module request update: ' + data.status.replace('_',' '), row.title);
      return json(res, 200, { request: updated[0] });
    }
    return json(res, 405, { error: 'Method not allowed.' });
  } catch (error) { return json(res, error.message === 'Supabase is not configured.' ? 503 : 500, { error: error.message || 'Could not process request.' }); }
};
