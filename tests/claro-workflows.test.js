const test = require('node:test');
const assert = require('node:assert/strict');

const requests = require('../api/claro/requests');
const modules = require('../api/claro/modules');
const notifications = require('../api/claro/notifications');
const admin = require('../api/claro/admin');
const preferences = require('../api/claro/preferences');
const classAnnouncements = require('../api/claro/class-announcements');

const ids = { admin: 'admin-id', teacher: 'teacher-id', otherTeacher: 'other-teacher-id' };
let tables;
let nextId;
let oldFetch;
let oldEnv;
let outboundEmails;

function resetDatabase() {
  nextId = 1;
  outboundEmails = [];
  tables = {
    claro_profiles: [
      { user_id: ids.admin, role: 'admin', display_name: 'Admin', email: 'admin@example.test' },
      { user_id: ids.teacher, role: 'teacher', display_name: 'Teacher', email: 'teacher@example.test' },
      { user_id: ids.otherTeacher, role: 'teacher', display_name: 'Other', email: 'other@example.test' }
    ],
    claro_teacher_classes: [
      { user_id: ids.teacher, class_id: 'spanish1a' },
      { user_id: ids.otherTeacher, class_id: 'spanish1b' }
    ],
    claro_module_requests: [], claro_request_events: [], claro_notifications: [], claro_modules: [], claro_class_announcements: []
  };
}
function matches(row, params) {
  for (const [key, raw] of params) {
    if (key === 'select' || key === 'order' || key === 'limit') continue;
    const eq = raw.match(/^eq\.(.*)$/);
    const inside = raw.match(/^in\.\((.*)\)$/);
    if (eq && String(row[key]) !== decodeURIComponent(eq[1])) return false;
    if (inside && !inside[1].split(',').map(decodeURIComponent).includes(String(row[key]))) return false;
  }
  return true;
}
function response(status, value) {
  const body = value === undefined ? '' : JSON.stringify(value);
  return { ok: status >= 200 && status < 300, status, headers: { get: () => 'application/json' }, text: async () => body, json: async () => value };
}
function installFakeSupabase() {
  oldFetch = global.fetch;
  oldEnv = { ...process.env };
  process.env.SUPABASE_URL = 'https://supabase.test';
  process.env.SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test';
  process.env.SUPABASE_SECRET_KEY = 'sb_secret_test';
  delete process.env.RESEND_API_KEY;
  delete process.env.CLARO_FROM_EMAIL;
  delete process.env.CLARO_APPS_SCRIPT_URL;
  delete process.env.CLARO_APPS_SCRIPT_SECRET;
  resetDatabase();
  global.fetch = async (input, options = {}) => {
    const url = new URL(String(input));
    if (url.hostname === 'script.google.com') {
      const payload = JSON.parse(options.body || '{}');
      outboundEmails.push(payload);
      return response(200, { ok: true, sent: payload.messages?.length || 0 });
    }
    if (url.pathname === '/auth/v1/user') {
      const token = options.headers?.Authorization?.replace('Bearer ', '');
      const userId = token === 'admin-token' ? ids.admin : token === 'teacher-token' ? ids.teacher : token === 'other-token' ? ids.otherTeacher : null;
      return userId ? response(200, { id: userId, email: `${userId}@example.test` }) : response(401, {});
    }
    if (url.pathname === '/auth/v1/admin/generate_link') {
      const input = JSON.parse(options.body || '{}');
      const user = { id: `invited-${nextId++}`, email: input.email, user_metadata: input.data || {} };
      return response(200, { ...user, action_link: `https://supabase.test/verify?token=one-time&redirect_to=${encodeURIComponent(input.redirect_to || '')}` });
    }
    if (!url.pathname.startsWith('/rest/v1/')) throw new Error(`Unexpected external request ${url}`);
    const table = url.pathname.slice('/rest/v1/'.length);
    const rows = tables[table];
    if (!rows) return response(404, { message: `Unknown table ${table}` });
    const params = [...url.searchParams.entries()];
    if (!options.method || options.method === 'GET') return response(200, rows.filter(row => matches(row, params)));
    const inputRows = JSON.parse(options.body || 'null');
    if (options.method === 'POST') {
      const inserted = (Array.isArray(inputRows) ? inputRows : [inputRows]).map(row => ({ id: `${table}-${nextId++}`, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), ...row }));
      rows.push(...inserted);
      return response(201, inserted);
    }
    if (options.method === 'PATCH') {
      const changed = rows.filter(row => matches(row, params));
      changed.forEach(row => Object.assign(row, inputRows));
      return response(200, changed);
    }
    throw new Error(`Unexpected REST method ${options.method}`);
  };
}
function restoreFakeSupabase() {
  global.fetch = oldFetch;
  for (const key of Object.keys(process.env)) if (!(key in oldEnv)) delete process.env[key];
  for (const [key, value] of Object.entries(oldEnv)) process.env[key] = value;
}
function call(handler, method, path, body, token) {
  const [pathname, search] = path.split('?');
  const req = { method, query: Object.fromEntries(new URLSearchParams(search || '')), headers: token ? { authorization: `Bearer ${token}` } : {}, body };
  const res = { statusCode: 200, headers: {}, setHeader(key, value) { this.headers[key] = value; }, end(value) { this.body = value; } };
  return Promise.resolve(handler(req, res)).then(() => ({ status: res.statusCode, body: res.body ? JSON.parse(res.body) : null }));
}

test.beforeEach(installFakeSupabase);
test.afterEach(restoreFakeSupabase);

test('student request stays class-bound, requires teacher approval, moves one stage at a time, then publishes', async () => {
  const submitted = await call(requests, 'POST', '/api/claro/requests', { classId: 'spanish1a', title: 'Café conversations', description: 'Practice ordering drinks and asking for prices.' });
  assert.equal(submitted.status, 201);
  assert.ok(submitted.body.receiptToken);
  const requestId = submitted.body.request.id;
  assert.equal(tables.claro_notifications.some(n => n.user_id === ids.teacher && n.class_id === 'spanish1a'), true);
  assert.equal(tables.claro_notifications.some(n => n.user_id === ids.otherTeacher), false);

  const studentReceipt = await call(requests, 'GET', `/api/claro/requests?receipt=${submitted.body.receiptToken}`);
  assert.equal(studentReceipt.status, 200);
  assert.equal(studentReceipt.body.request.status, 'requested');

  const forbiddenTeacherClass = await call(modules, 'GET', '/api/claro/modules?classId=spanish1b', undefined, 'teacher-token');
  assert.equal(forbiddenTeacherClass.status, 403);
  const forbiddenApproval = await call(requests, 'PATCH', '/api/claro/requests', { id: requestId, action: 'approve' }, 'other-token');
  assert.equal(forbiddenApproval.status, 403);
  const skippedStage = await call(requests, 'PATCH', '/api/claro/requests', { id: requestId, status: 'in_review' }, 'admin-token');
  assert.equal(skippedStage.status, 409);

  const teacherApproval = await call(requests, 'PATCH', '/api/claro/requests', { id: requestId, action: 'approve' }, 'teacher-token');
  assert.equal(teacherApproval.status, 200);
  for (const status of ['in_review', 'approved', 'created']) {
    const moved = await call(requests, 'PATCH', '/api/claro/requests', { id: requestId, status }, 'admin-token');
    assert.equal(moved.status, 200, `expected transition to ${status}`);
  }
  const draft = await call(modules, 'POST', '/api/claro/modules', { classId: 'spanish1a', requestId, title: 'At the café', slug: 'at-the-cafe', items: [{ id: 'cafe-1', prompt: 'How do you ask for water?', answer: 'Quisiera agua', acceptedAnswers: ['Quiero agua'] }] }, 'admin-token');
  assert.equal(draft.status, 201);
  assert.equal(tables.claro_modules[0].content.schemaVersion, 2);
  const prematurePublish = await call(modules, 'POST', '/api/claro/modules', { action: 'publish', id: draft.body.module.id }, 'admin-token');
  assert.equal(prematurePublish.status, 409);
  const tested = await call(requests, 'PATCH', '/api/claro/requests', { id: requestId, status: 'tested' }, 'admin-token');
  assert.equal(tested.status, 200);
  const published = await call(modules, 'POST', '/api/claro/modules', { action: 'publish', id: draft.body.module.id }, 'admin-token');
  assert.equal(published.status, 200);
  assert.equal(published.body.module.status, 'published');
  const finalReceipt = await call(requests, 'GET', `/api/claro/requests?receipt=${submitted.body.receiptToken}`);
  assert.equal(finalReceipt.body.request.status, 'published');
  const classCatalog = await call(modules, 'GET', '/api/claro/modules?classId=spanish1a');
  assert.equal(classCatalog.body.modules.length, 1);
  assert.equal(classCatalog.body.modules[0].items[0].acceptedAnswers[0], 'Quiero agua');
  const teacherNotices = await call(notifications, 'GET', '/api/claro/notifications', undefined, 'teacher-token');
  assert.equal(teacherNotices.body.notifications.some(n => n.kind === 'request'), true);
  assert.equal(teacherNotices.body.notifications.some(n => n.kind === 'module'), true);
});

test('teacher requests enter admin review directly, but teachers cannot submit outside assigned classes', async () => {
  const denied = await call(requests, 'POST', '/api/claro/requests', { classId: 'spanish1b', title: 'Past tense review', description: 'Practice regular and irregular past forms.' }, 'teacher-token');
  assert.equal(denied.status, 403);
  const submitted = await call(requests, 'POST', '/api/claro/requests', { classId: 'spanish1a', title: 'Present tense review', description: 'Practice the regular present-tense forms.' }, 'teacher-token');
  assert.equal(submitted.status, 201);
  assert.equal(submitted.body.request.source, 'teacher');
  const moved = await call(requests, 'PATCH', '/api/claro/requests', { id: submitted.body.request.id, status: 'in_review' }, 'admin-token');
  assert.equal(moved.status, 200);
  const adminList = await call(requests, 'GET', '/api/claro/requests', undefined, 'admin-token');
  assert.equal(adminList.body.requests.length, 1);
});

test('teacher notification APIs hide and block updates to notifications outside assigned classes', async () => {
  tables.claro_notifications.push(
    { id: 'assigned-note', user_id: ids.teacher, class_id: 'spanish1a', kind: 'request', title: 'Assigned', body: 'Visible' },
    { id: 'stale-note', user_id: ids.teacher, class_id: 'spanish1b', kind: 'request', title: 'Unassigned', body: 'Hidden' },
    { id: 'global-note', user_id: ids.teacher, class_id: null, kind: 'announcement', title: 'All teachers', body: 'Visible' }
  );
  const visible = await call(notifications, 'GET', '/api/claro/notifications', undefined, 'teacher-token');
  assert.deepEqual(visible.body.notifications.map(n => n.id).sort(), ['assigned-note', 'global-note']);
  const denied = await call(notifications, 'PATCH', '/api/claro/notifications', { id: 'stale-note', read: true }, 'teacher-token');
  assert.equal(denied.status, 403);
});

test('class announcements are public to students by class but teachers can only post to assigned classes', async () => {
  const denied = await call(classAnnouncements, 'POST', '/api/claro/class-announcements', { classId: 'spanish1b', title: 'Exam update', body: 'Review chapter two.' }, 'teacher-token');
  assert.equal(denied.status, 403);
  const posted = await call(classAnnouncements, 'POST', '/api/claro/class-announcements', { classId: 'spanish1a', title: 'Quiz Friday', body: 'Review the classroom vocabulary.' }, 'teacher-token');
  assert.equal(posted.status, 201);
  const visible = await call(classAnnouncements, 'GET', '/api/claro/class-announcements?classId=spanish1a');
  assert.equal(visible.body.announcements[0].title, 'Quiz Friday');
  const otherClass = await call(classAnnouncements, 'GET', '/api/claro/class-announcements?classId=spanish1b');
  assert.equal(otherClass.body.announcements.length, 0);
});

test('module builder rejects unstable item schemas before saving drafts', async () => {
  const duplicateIds = await call(modules, 'POST', '/api/claro/modules', { classId: 'spanish1a', title: 'Duplicates', slug: 'duplicates', items: [
    { id: 'same', prompt: 'Prompt one', answer: 'answer one' },
    { id: 'same', prompt: 'Prompt two', answer: 'answer two' }
  ] }, 'admin-token');
  assert.equal(duplicateIds.status, 400);
  const malformedChoices = await call(modules, 'POST', '/api/claro/modules', { classId: 'spanish1a', title: 'Bad choices', slug: 'bad-choices', items: [
    { id: 'unique', prompt: 'Prompt', answer: 'answer', choices: ['answer', ''] }
  ] }, 'admin-token');
  assert.equal(malformedChoices.status, 400);
  assert.equal(tables.claro_modules.length, 0);
});

test('admin teacher invite creates a class-scoped account and returns a setup link without sending email', async () => {
  process.env.CLARO_PUBLIC_URL = 'http://localhost:3000';
  const result = await call(admin, 'POST', '/api/claro/admin', { action: 'invite', displayName: 'Pilot Teacher', email: 'pilot@example.test', classes: ['spanish1a'] }, 'admin-token');
  assert.equal(result.status, 201, JSON.stringify(result));
  const actionLink = new URL(result.body.actionLink);
  assert.equal(actionLink.origin, 'https://supabase.test');
  assert.equal(actionLink.searchParams.get('redirect_to'), 'https://clarospanish.vercel.app/teacher');
  assert.deepEqual(result.body.teacher.classes, ['spanish1a']);
  assert.equal(tables.claro_profiles.some(profile => profile.user_id === result.body.teacher.id && profile.role === 'teacher'), true);
  assert.deepEqual(tables.claro_teacher_classes.filter(row => row.user_id === result.body.teacher.id).map(row => row.class_id), ['spanish1a']);
});

test('admin can create a fresh setup link for an existing teacher using the production redirect', async () => {
  process.env.CLARO_PUBLIC_URL = 'http://localhost:3000';
  const result = await call(admin, 'POST', '/api/claro/admin', { action: 'resend', teacherId: ids.teacher }, 'admin-token');
  assert.equal(result.status, 201, JSON.stringify(result));
  assert.equal(result.body.teacher.id, ids.teacher);
  assert.equal(new URL(result.body.actionLink).searchParams.get('redirect_to'), 'https://clarospanish.vercel.app/teacher');
  assert.equal(tables.claro_profiles.filter(profile => profile.role === 'teacher').length, 2);
});

test('teacher email test is sent only to the signed-in account email', async () => {
  process.env.CLARO_APPS_SCRIPT_URL = 'https://script.google.com/macros/s/test/exec';
  process.env.CLARO_APPS_SCRIPT_SECRET = 'test-secret';
  const sent = await call(preferences, 'POST', '/api/claro/preferences', { action: 'test_email', email: 'outside@example.test' }, 'teacher-token');
  assert.equal(sent.status, 200, JSON.stringify(sent));
  assert.equal(sent.body.email, 'teacher-id@example.test');
  assert.equal(outboundEmails.length, 1);
  assert.equal(outboundEmails[0].messages[0].to, 'teacher-id@example.test');
  const denied = await call(preferences, 'POST', '/api/claro/preferences', { action: 'test_email' });
  assert.equal(denied.status, 401);
});

test('teacher email test reports Google HTML failures instead of hiding them behind HTTP 200', async () => {
  process.env.CLARO_APPS_SCRIPT_URL = 'https://script.google.com/macros/s/test/exec';
  process.env.CLARO_APPS_SCRIPT_SECRET = 'test-secret';
  const restFetch = global.fetch;
  global.fetch = async (url, options) => String(url).includes('script.google.com')
    ? { ok: true, status: 200, headers: { get: () => 'text/html; charset=utf-8' }, text: async () => '<html><body>Script function not found: doPost</body></html>' }
    : restFetch(url, options);
  const result = await call(preferences, 'POST', '/api/claro/preferences', { action: 'test_email' }, 'teacher-token');
  assert.equal(result.status, 502);
  assert.match(result.body.error, /HTTP 200, text\/html/);
  assert.match(result.body.error, /Script function not found: doPost/);
});
