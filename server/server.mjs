import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { db, bootstrap, nowIso, newId, today, weekStart, hashPassword, verifyPassword, createSession, userByToken, publicUser, membershipFor, clubsForUser, activeClubForUser, ownedClub, addNotification, activeMemberIds, audit, json } from './db.mjs';
import { listMembers, memberView, clubView, clubApplicationView, activityBase, activitySummary, listActivities, signupView, listRuns, runView, paceLabel, announcementView, challengeView, challengeStatus, notificationView, overview } from './views.mjs';

const PORT = Number(process.env.PORT || 8090);
const HOST = process.env.HOST || '127.0.0.1';
const ORIGIN = process.env.CORS_ORIGIN || '*';

class HttpError extends Error {
  constructor(status, message, code = 'bad_request') { super(message); this.status = status; this.code = code; }
}

function send(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': ORIGIN,
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Club-Id',
  });
  res.end(body);
}
function fail(res, status, message, code) { send(res, status, { error: message, code: code || 'bad_request' }); }

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 2_000_000) { reject(new HttpError(413, '请求内容过大。')); req.destroy(); }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch { reject(new HttpError(400, '请求格式不正确。')); }
    });
    req.on('error', reject);
  });
}

function bearer(req) {
  const value = String(req.headers.authorization || '');
  return value.toLowerCase().startsWith('bearer ') ? value.slice(7).trim() : '';
}
function currentUser(req) { return userByToken(bearer(req)); }
function requireUser(req) {
  const user = currentUser(req);
  if (!user) throw new HttpError(401, '请先登录。', 'unauthorized');
  return user;
}
function selectedClub(req, user) {
  const requested = String(req.headers['x-club-id'] || '').trim() || null;
  return activeClubForUser(user.id, requested) || ownedClub(user.id);
}
function requireOwner(req) {
  const user = requireUser(req);
  const club = ownedClub(user.id);
  if (!club || (user.role !== 'owner' && user.role !== 'platform')) throw new HttpError(403, '只有社团负责人可以操作。', 'forbidden');
  return { user, club };
}
function requirePlatform(req) {
  const user = requireUser(req);
  if (user.role !== 'platform') throw new HttpError(403, '只有平台管理员可以操作。', 'forbidden');
  return user;
}
function normalizeUsername(value) { return String(value || '').trim().toLowerCase(); }
function normalizeCode(value) { return String(value || '').trim().toUpperCase(); }
function int(value, fallback = 0) { const n = Number(value); return Number.isFinite(n) ? n : fallback; }
function clampText(value, max) { return String(value || '').trim().slice(0, max); }
function isoDay(value) { return String(value || '').slice(0, 10); }

const rateBuckets = new Map();
function rateLimit(key, max, windowMs) {
  const now = Date.now();
  let bucket = rateBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + windowMs };
    rateBuckets.set(key, bucket);
  }
  bucket.count += 1;
  if (bucket.count > max) {
    const minutes = Math.max(1, Math.ceil((bucket.resetAt - now) / 60000));
    throw new HttpError(429, '操作太频繁，请 ' + minutes + ' 分钟后再试。', 'rate_limited');
  }
  if (rateBuckets.size > 5000) {
    for (const [name, item] of rateBuckets) if (item.resetAt <= now) rateBuckets.delete(name);
  }
}

const CLUB_APPLICATION_SELECT = `SELECT a.*, u.name AS applicant_name, u.username AS applicant_username, u.email AS applicant_email, u.grade AS applicant_grade
  FROM club_applications a JOIN users u ON u.id = a.user_id`;
function findClubApplication(where, ...params) {
  return db.prepare(CLUB_APPLICATION_SELECT + ' WHERE ' + where).get(...params);
}

function clubMembershipView(row, club) {
  return {
    clubId: club.id, clubName: club.name, status: row.status, role: row.role,
    joinedAt: row.joined_at, reviewNote: row.review_note || '',
  };
}

function authPayload(user) {
  const clubs = clubsForUser(user.id);
  const memberships = clubs.map((row) => {
    const summary = clubView(row);
    return {
      clubId: row.id, clubName: row.name, status: row.membership_status,
      role: row.membership_role, joinedAt: row.created_at,
      memberCount: summary.memberCount, weeklyKm: summary.weeklyKm, reviewNote: row.review_note || '',
    };
  });
  return { token: '', user: { ...publicUser(user), clubId: clubs.find((c) => c.membership_status === 'active')?.id || '', clubName: clubs.find((c) => c.membership_status === 'active')?.name || '' }, memberships };
}

async function handle(req, res) {
  const url = new URL(req.url || '/', 'http://localhost');
  const path = url.pathname.replace(/^\/api/, '') || '/';
  const parts = path.split('/').filter(Boolean);
  const method = req.method || 'GET';

  if (method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Club-Id' }); return res.end(); }

  if (method === 'GET' && path === '/health') {
    const count = (table) => db.prepare('SELECT COUNT(*) AS n FROM ' + table).get().n;
    return send(res, 200, { ok: true, users: count('users'), clubs: count('clubs'), members: count('club_members'), activities: count('activities'), signups: count('activity_signups'), notifications: count('notifications'), announcements: count('announcements'), invites: count('invites'), runs: count('runs'), challenges: count('challenges'), applications: count('club_applications'), serves: 'production-api' });
  }

  if (method === 'POST' && path === '/auth/register') {
    const body = await readBody(req);
    const name = clampText(body.name || body.nickname, 20);
    const username = normalizeUsername(body.username);
    const password = String(body.password || '');
    const grade = clampText(body.grade, 20);
    const email = String(body.email || '').trim().toLowerCase();
    if (name.length < 2) throw new HttpError(400, '昵称至少 2 个字。');
    if (!/^[a-z0-9_]{3,20}$/.test(username)) throw new HttpError(400, '用户名需要 3 到 20 位小写字母、数字或下划线。');
    if (password.length < 8) throw new HttpError(400, '密码至少 8 位。');
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(400, '邮箱格式不正确。');
    if (db.prepare('SELECT id FROM users WHERE username = ?').get(username)) throw new HttpError(409, '这个用户名已经被使用了。', 'username_taken');
    if (email && db.prepare('SELECT id FROM users WHERE email = ?').get(email)) throw new HttpError(409, '这个邮箱已经注册过了。', 'email_taken');
    const id = newId('usr');
    db.prepare(`INSERT INTO users (id,email,username,password_hash,name,grade,gender,role,status,created_at,last_active_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(id, email || null, username, hashPassword(password), name, grade, '未填写', 'member', 'active', nowIso(), nowIso());
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    const session = createSession(id);
    return send(res, 201, { token: session.token, user: { ...publicUser(user), clubId: '', clubName: '' }, memberships: [] });
  }

  if (method === 'POST' && path === '/auth/login') {
    const body = await readBody(req);
    const account = String(body.account || body.username || body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    rateLimit('login:' + (req.socket.remoteAddress || 'local') + ':' + account, 20, 600000);
    const user = db.prepare('SELECT * FROM users WHERE lower(username) = ? OR lower(email) = ? LIMIT 1').get(account, account);
    if (!user || !verifyPassword(password, user.password_hash)) throw new HttpError(401, '账号或密码不对。', 'invalid_credentials');
    if (user.status !== 'active') throw new HttpError(403, '这个账号已被暂停，请联系管理员。', 'account_suspended');
    if (body.admin && user.role !== 'owner' && user.role !== 'platform') throw new HttpError(403, '这个账号没有后台权限。', 'forbidden');
    const session = createSession(user.id);
    return send(res, 200, { token: session.token, expiresAt: session.expiresAt, ...authPayload(user), token: session.token });
  }

  if (method === 'GET' && path === '/auth/me') {
    const user = requireUser(req);
    return send(res, 200, authPayload(user));
  }
  if (method === 'POST' && path === '/auth/logout') {
    const token = bearer(req);
    if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run((await import('./db.mjs')).tokenHash(token));
    return send(res, 200, { ok: true });
  }
  if (method === 'POST' && path === '/auth/password') {
    const user = requireUser(req);
    const body = await readBody(req);
    const currentPassword = String(body.currentPassword || '');
    const newPassword = String(body.newPassword || '');
    if (!verifyPassword(currentPassword, user.password_hash)) throw new HttpError(400, '当前密码不正确。', 'invalid_password');
    if (newPassword.length < 8) throw new HttpError(400, '新密码至少 8 位。');
    if (newPassword === currentPassword) throw new HttpError(400, '新密码不能与当前密码相同。');
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(newPassword), user.id);
    const token = bearer(req);
    const { tokenHash } = await import('./db.mjs');
    db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?').run(user.id, token ? tokenHash(token) : '');
    audit({ actor: user.id, action: 'auth.password.change', target: user.username, detail: '修改密码并注销其他会话', ip: req.socket.remoteAddress });
    return send(res, 200, { ok: true });
  }

  if (method === 'GET' && path === '/clubs') {
    const rows = db.prepare("SELECT * FROM clubs WHERE status = 'active' ORDER BY created_at ASC").all();
    return send(res, 200, rows.map((row) => clubView(row)));
  }
  if (method === 'GET' && parts[0] === 'clubs' && parts.length === 2) {
    const club = db.prepare('SELECT * FROM clubs WHERE id = ?').get(parts[1]);
    if (!club) throw new HttpError(404, '社团不存在。', 'not_found');
    return send(res, 200, clubView(club));
  }
  if (method === 'POST' && parts[0] === 'clubs' && parts.length === 3 && parts[2] === 'join') {
    const user = requireUser(req);
    const club = db.prepare('SELECT * FROM clubs WHERE id = ?').get(parts[1]);
    if (!club) throw new HttpError(404, '社团不存在。', 'not_found');
    if (club.status !== 'active') throw new HttpError(400, '这个社团还没有开放加入。');
    let row = membershipFor(user.id, club.id);
    if (row && row.status === 'active') throw new HttpError(409, '你已经是这个社团的成员了。', 'already_member');
    if (row && row.status === 'pending') throw new HttpError(409, '你的入团申请正在等待审批。', 'already_pending');
    const body = await readBody(req);
    const note = clampText(body.note, 120);
    if (row) {
      db.prepare("UPDATE club_members SET status='pending', note=?, joined_at=?, reviewed_at=NULL, review_note='' WHERE id = ?").run(note, nowIso(), row.id);
    } else {
      db.prepare('INSERT INTO club_members (id,club_id,user_id,status,role,note,joined_at,last_active_at) VALUES (?,?,?,?,?,?,?,?)')
        .run(newId('mem'), club.id, user.id, 'pending', 'member', note, nowIso(), nowIso());
    }
    if (club.owner_user_id) addNotification({ clubId: club.id, userId: club.owner_user_id, type: 'member', title: '新的入团申请：' + user.name, body: (user.grade || '年级未填写') + ' · 等待审批。' });
    return send(res, 200, { ok: true, membership: { clubId: club.id, status: 'pending', clubName: club.name } });
  }

  if (method === 'GET' && path === '/club-applications/mine') {
    const user = requireUser(req);
    const row = findClubApplication('a.user_id = ? ORDER BY a.created_at DESC LIMIT 1', user.id);
    return send(res, 200, { application: row ? clubApplicationView(row) : null });
  }
  if (method === 'POST' && path === '/club-applications') {
    const user = requireUser(req);
    rateLimit('club-apply:' + user.id, 5, 3600000);
    if (user.role === 'platform') throw new HttpError(403, '平台管理员不能申请入驻跑团。', 'forbidden');
    if (ownedClub(user.id)) throw new HttpError(409, '你的账号已经负责一个跑团了。', 'already_owner');
    const pending = findClubApplication("a.user_id = ? AND a.status = 'pending'", user.id);
    if (pending) throw new HttpError(409, '你已有一份入驻申请正在审核。', 'application_pending');
    const body = await readBody(req);
    const clubName = clampText(body.clubName || body.name, 60);
    const school = clampText(body.school, 80);
    const province = clampText(body.province, 20);
    const city = clampText(body.city, 20);
    const contact = clampText(body.contact, 60);
    const description = clampText(body.description, 500);
    const kind = body.kind === 'community' ? 'community' : 'school';
    if (clubName.length < 2) throw new HttpError(400, '跑团名称至少 2 个字。');
    if (school.length < 2) throw new HttpError(400, '请填写学校或单位名称。');
    if (!province || !city) throw new HttpError(400, '请填写省份和城市。');
    if (contact.length < 5) throw new HttpError(400, '请填写可联系的手机号或微信号。');
    const duplicateClub = db.prepare('SELECT id FROM clubs WHERE lower(name) = lower(?) AND lower(school) = lower(?)').get(clubName, school);
    const duplicateApplication = findClubApplication("a.status = 'pending' AND lower(a.club_name) = lower(?) AND lower(a.school) = lower(?)", clubName, school);
    if (duplicateClub || duplicateApplication) throw new HttpError(409, '这个学校已经有同名跑团在运行或审核中。', 'duplicate_club');
    const id = newId('app');
    db.prepare(`INSERT INTO club_applications (id,user_id,club_name,school,province,city,kind,description,contact,status,created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(id, user.id, clubName, school, province, city, kind, description, contact, 'pending', nowIso());
    audit({ actor: user, action: 'club_application.create', target: clubName, detail: school + ' · ' + contact, ip: req.socket.remoteAddress });
    return send(res, 201, { application: clubApplicationView(findClubApplication('a.id = ?', id)) });
  }

  if (method === 'GET' && path === '/me/memberships') {
    const user = requireUser(req);
    return send(res, 200, clubsForUser(user.id).map((row) => clubMembershipView({ ...row, status: row.membership_status, role: row.membership_role, joined_at: row.created_at }, row)));
  }

  if (method === 'GET' && path === '/overview') {
    const { club } = requireOwner(req);
    return send(res, 200, overview(club.id));
  }

  if (method === 'GET' && path === '/members') {
    const { club } = requireOwner(req);
    return send(res, 200, listMembers(club.id));
  }
  if (method === 'PATCH' && parts[0] === 'members' && parts.length === 2) {
    const { club, user: actor } = requireOwner(req);
    const body = await readBody(req);
    const status = String(body.status || '');
    if (!['pending', 'active', 'rejected', 'removed'].includes(status)) throw new HttpError(400, '成员状态不正确。');
    const row = db.prepare('SELECT * FROM club_members WHERE club_id = ? AND user_id = ?').get(club.id, parts[1]);
    if (!row) throw new HttpError(404, '成员不存在。', 'not_found');
    db.prepare('UPDATE club_members SET status=?, reviewed_at=?, review_note=? WHERE id=?').run(status, nowIso(), clampText(body.reviewNote, 200), row.id);
    const target = db.prepare('SELECT * FROM users WHERE id = ?').get(parts[1]);
    if (status === 'active') addNotification({ clubId: club.id, userId: target.id, type: 'member', title: '入团申请已通过', body: '欢迎加入 ' + club.name + '，现在可以报名活动、记录跑步了。' });
    if (status === 'rejected') addNotification({ clubId: club.id, userId: target.id, type: 'member', title: '入团申请未通过', body: clampText(body.reviewNote, 200) || '资料还不完整，请补充后重新申请。' });
    audit({ clubId: club.id, actor, action: 'member.' + status, target: target.name, detail: clampText(body.reviewNote, 200), ip: req.socket.remoteAddress });
    return send(res, 200, memberView({ ...row, status, reviewed_at: nowIso(), review_note: clampText(body.reviewNote, 200), name: target.name, username: target.username, grade: target.grade, gender: target.gender }, club.id));
  }
  if (method === 'POST' && parts[0] === 'members' && parts[2] === 'reset-password') {
    const { club, user: actor } = requireOwner(req);
    const target = db.prepare('SELECT * FROM users WHERE id = ?').get(parts[1]);
    if (!target) throw new HttpError(404, '成员不存在。', 'not_found');
    if (!db.prepare('SELECT id FROM club_members WHERE club_id = ? AND user_id = ?').get(club.id, target.id)) throw new HttpError(404, '成员不在这个社团。', 'not_found');
    const password = 'Qr-' + randomBytes(4).toString('hex');
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(password), target.id);
    audit({ clubId: club.id, actor, action: 'member.reset_password', target: target.name, ip: req.socket.remoteAddress });
    return send(res, 200, { password });
  }

  if (method === 'GET' && path === '/invites') {
    const { club } = requireOwner(req);
    const rows = db.prepare('SELECT * FROM invites WHERE club_id = ? ORDER BY created_at DESC').all(club.id);
    return send(res, 200, rows.map((row) => {
      const status = row.disabled ? 'disabled' : new Date(row.expires_at).getTime() < Date.now() ? 'expired' : row.used_count >= row.max_uses ? 'used' : 'active';
      return { id: row.id, code: row.code, note: row.note, createdAt: row.created_at, expiresAt: row.expires_at, maxUses: row.max_uses, usedCount: row.used_count, status, remaining: Math.max(0, row.max_uses - row.used_count) };
    }));
  }
  if (method === 'POST' && path === '/invites') {
    const { club, user: actor } = requireOwner(req);
    const body = await readBody(req);
    const maxUses = int(body.maxUses, 10);
    const days = int(body.expiresInDays, 30);
    if (maxUses < 1 || maxUses > 100) throw new HttpError(400, '使用次数需要在 1 到 100 之间。');
    if (days < 1 || days > 365) throw new HttpError(400, '有效期需要在 1 到 365 天之间。');
    let code = '';
    do { code = 'QR-' + randomBytes(3).toString('hex').toUpperCase(); } while (db.prepare('SELECT id FROM invites WHERE code = ?').get(code));
    const id = newId('inv');
    const expires = new Date(Date.now() + days * 86400000).toISOString();
    db.prepare('INSERT INTO invites (id,club_id,code,note,max_uses,used_count,expires_at,disabled,created_at) VALUES (?,?,?,?,?,0,?,0,?)').run(id, club.id, code, clampText(body.note, 40) || '成员邀请', maxUses, expires, nowIso());
    audit({ clubId: club.id, actor, action: 'invite.create', target: code, ip: req.socket.remoteAddress });
    return send(res, 201, { id, code, note: clampText(body.note, 40) || '成员邀请', createdAt: nowIso(), expiresAt: expires, maxUses, usedCount: 0, status: 'active', remaining: maxUses });
  }
  if (method === 'PATCH' && parts[0] === 'invites' && parts.length === 2) {
    const { club } = requireOwner(req);
    const body = await readBody(req);
    const row = db.prepare('SELECT * FROM invites WHERE id = ? AND club_id = ?').get(parts[1], club.id);
    if (!row) throw new HttpError(404, '邀请码不存在。', 'not_found');
    if (String(body.status) === 'disabled') db.prepare('UPDATE invites SET disabled = 1 WHERE id = ?').run(row.id);
    return send(res, 200, { id: row.id, code: row.code, note: row.note, createdAt: row.created_at, expiresAt: row.expires_at, maxUses: row.max_uses, usedCount: row.used_count, status: 'disabled', remaining: Math.max(0, row.max_uses - row.used_count) });
  }
  if (method === 'POST' && path === '/invites/validate') {
    const body = await readBody(req);
    const code = normalizeCode(body.code);
    const row = db.prepare('SELECT * FROM invites WHERE upper(code) = ?').get(code);
    if (!row) throw new HttpError(404, '没有找到这个邀请码。', 'invite_not_found');
    const status = row.disabled ? 'disabled' : new Date(row.expires_at).getTime() < Date.now() ? 'expired' : row.used_count >= row.max_uses ? 'used' : 'active';
    if (status !== 'active') throw new HttpError(400, '这个邀请码已经不能用了，请向社长要一个新的。', 'invite_' + status);
    const club = db.prepare('SELECT * FROM clubs WHERE id = ?').get(row.club_id);
    return send(res, 200, { ok: true, invite: { code: row.code, note: row.note, status: 'active', maxUses: row.max_uses, usedCount: row.used_count, remaining: row.max_uses - row.used_count, expiresAt: row.expires_at, clubId: club?.id, clubName: club?.name } });
  }

  if (method === 'GET' && path === '/announcements') {
    const { club } = requireOwner(req);
    const rows = db.prepare('SELECT * FROM announcements WHERE club_id = ? ORDER BY created_at DESC').all(club.id);
    return send(res, 200, rows.map((row) => announcementView(row, false)));
  }
  if (method === 'POST' && path === '/announcements') {
    const { club, user: actor } = requireOwner(req);
    const body = await readBody(req);
    const title = clampText(body.title, 60);
    const content = String(body.content || '').trim();
    if (title.length < 2) throw new HttpError(400, '公告标题至少 2 个字。');
    if (content.length < 10) throw new HttpError(400, '公告正文至少 10 个字。');
    const id = newId('ann');
    const category = ['notice', 'training', 'safety'].includes(body.category) ? body.category : 'notice';
    const status = body.status === 'draft' ? 'draft' : 'published';
    db.prepare('INSERT INTO announcements (id,club_id,title,content,category,pinned,author,status,created_at,published_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(id, club.id, title, clampText(content, 2000), category, body.pinned ? 1 : 0, actor.name, status, nowIso(), status === 'published' ? nowIso() : null);
    if (status === 'published') {
      const flat = content.replace(/\s+/g, ' ').slice(0, 80);
      activeMemberIds(club.id).forEach((userId) => addNotification({ clubId: club.id, userId, type: 'announcement', title: '跑团公告：' + title, body: flat, announcementId: id }));
    }
    return send(res, 201, announcementView(db.prepare('SELECT * FROM announcements WHERE id = ?').get(id), false));
  }
  if (method === 'PATCH' && parts[0] === 'announcements' && parts.length === 2) {
    const { club } = requireOwner(req);
    const body = await readBody(req);
    const row = db.prepare('SELECT * FROM announcements WHERE id = ? AND club_id = ?').get(parts[1], club.id);
    if (!row) throw new HttpError(404, '公告不存在。', 'not_found');
    if (body.status === 'published' || body.status === 'draft') db.prepare('UPDATE announcements SET status = ?, published_at = COALESCE(published_at, ?) WHERE id = ?').run(body.status, body.status === 'published' ? nowIso() : null, row.id);
    if (typeof body.pinned === 'boolean') db.prepare('UPDATE announcements SET pinned = ? WHERE id = ?').run(body.pinned ? 1 : 0, row.id);
    if (body.title !== undefined) db.prepare('UPDATE announcements SET title = ? WHERE id = ?').run(clampText(body.title, 60), row.id);
    if (body.content !== undefined) db.prepare('UPDATE announcements SET content = ? WHERE id = ?').run(clampText(body.content, 2000), row.id);
    return send(res, 200, announcementView(db.prepare('SELECT * FROM announcements WHERE id = ?').get(row.id), false));
  }
  if (method === 'DELETE' && parts[0] === 'announcements' && parts.length === 2) {
    const { club } = requireOwner(req);
    const result = db.prepare('DELETE FROM announcements WHERE id = ? AND club_id = ?').run(parts[1], club.id);
    if (!result.changes) throw new HttpError(404, '公告不存在。', 'not_found');
    db.prepare('DELETE FROM notifications WHERE announcement_id = ?').run(parts[1]);
    return send(res, 200, { ok: true });
  }

  if (method === 'GET' && path === '/activities') {
    const { club } = requireOwner(req);
    return send(res, 200, listActivities(club.id, null));
  }
  if (method === 'POST' && path === '/activities') {
    const { club, user: actor } = requireOwner(req);
    const body = await readBody(req);
    const title = clampText(body.title, 60);
    const date = isoDay(body.date);
    if (title.length < 2) throw new HttpError(400, '活动名称至少 2 个字。');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new HttpError(400, '请选择活动日期。');
    const id = newId('act');
    db.prepare(`INSERT INTO activities (id,club_id,title,tag,date,start_time,meeting_area,meeting_detail,distance_km,duration_min,capacity,coach,intensity,description,preparation,notes,status,created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, club.id, title, body.tag || '轻松跑', date, body.startTime || '07:00', clampText(body.meetingArea, 80), clampText(body.meetingDetail, 120), Math.max(0, int(body.distanceKm)), Math.max(0, int(body.durationMin)), Math.max(1, int(body.capacity, 20)), clampText(body.coach, 40), clampText(body.intensity, 80), clampText(body.description, 1000), JSON.stringify(Array.isArray(body.preparation) ? body.preparation : String(body.preparation || '').split(/\n|；|;/).filter(Boolean)), clampText(body.notes, 500), 'draft', nowIso());
    audit({ clubId: club.id, actor, action: 'activity.create', target: title, ip: req.socket.remoteAddress });
    return send(res, 201, activityBase(db.prepare('SELECT * FROM activities WHERE id = ?').get(id)));
  }
  if (parts[0] === 'activities' && parts.length === 2) {
    const { club } = requireOwner(req);
    const row = db.prepare('SELECT * FROM activities WHERE id = ? AND club_id = ?').get(parts[1], club.id);
    if (!row) throw new HttpError(404, '活动不存在。', 'not_found');
    if (method === 'GET') return send(res, 200, activityBase(row));
    if (method === 'PATCH') {
      const body = await readBody(req);
      const fields = { title: ['title', 60], tag: ['tag', 20], date: ['date', 10], startTime: ['start_time', 10], meetingArea: ['meeting_area', 80], meetingDetail: ['meeting_detail', 120], coach: ['coach', 40], intensity: ['intensity', 80], description: ['description', 1000], notes: ['notes', 500] };
      for (const [key, [column, max]] of Object.entries(fields)) if (body[key] !== undefined) db.prepare('UPDATE activities SET ' + column + ' = ? WHERE id = ?').run(clampText(body[key], max), row.id);
      for (const key of ['distanceKm', 'durationMin', 'capacity']) if (body[key] !== undefined) db.prepare('UPDATE activities SET ' + (key === 'distanceKm' ? 'distance_km' : key === 'durationMin' ? 'duration_min' : 'capacity') + ' = ? WHERE id = ?').run(Math.max(0, int(body[key])), row.id);
      if (body.preparation !== undefined) db.prepare('UPDATE activities SET preparation = ? WHERE id = ?').run(JSON.stringify(Array.isArray(body.preparation) ? body.preparation : String(body.preparation).split(/\n|；|;/).filter(Boolean)), row.id);
      return send(res, 200, activityBase(db.prepare('SELECT * FROM activities WHERE id = ?').get(row.id)));
    }
  }
  if (method === 'POST' && parts[0] === 'activities' && parts[2] === 'publish') {
    const { club } = requireOwner(req);
    const row = db.prepare('SELECT * FROM activities WHERE id = ? AND club_id = ?').get(parts[1], club.id);
    if (!row) throw new HttpError(404, '活动不存在。', 'not_found');
    db.prepare("UPDATE activities SET status='published' WHERE id=?").run(row.id);
    activeMemberIds(club.id).forEach((userId) => addNotification({ clubId: club.id, userId, type: 'activity_reminder', activityId: row.id, title: '新活动：' + row.title, body: row.date + ' ' + row.start_time + ' 在' + row.meeting_area + '集合，报名已开放。' }));
    return send(res, 200, activityBase(db.prepare('SELECT * FROM activities WHERE id = ?').get(row.id)));
  }
  if (method === 'POST' && parts[0] === 'activities' && parts[2] === 'end') {
    const { club } = requireOwner(req);
    const row = db.prepare('SELECT * FROM activities WHERE id = ? AND club_id = ?').get(parts[1], club.id);
    if (!row) throw new HttpError(404, '活动不存在。', 'not_found');
    db.prepare("UPDATE activities SET status='ended' WHERE id=?").run(row.id);
    const signups = db.prepare("SELECT * FROM activity_signups WHERE activity_id = ? AND status IN ('pending','approved')").all(row.id);
    signups.forEach((s) => addNotification({ clubId: club.id, userId: s.user_id, type: 'activity_ended', activityId: row.id, title: '活动已结束：' + row.title, body: '等待团长核对出勤，结果会在这里通知你。' }));
    return send(res, 200, activityBase(db.prepare('SELECT * FROM activities WHERE id = ?').get(row.id)));
  }
  if (method === 'GET' && parts[0] === 'activities' && parts[2] === 'signups') {
    const { club } = requireOwner(req);
    const row = db.prepare('SELECT * FROM activities WHERE id = ? AND club_id = ?').get(parts[1], club.id);
    if (!row) throw new HttpError(404, '活动不存在。', 'not_found');
    return send(res, 200, db.prepare('SELECT * FROM activity_signups WHERE activity_id = ? ORDER BY created_at ASC').all(row.id).map(signupView));
  }
  if (method === 'POST' && parts[0] === 'signups' && parts.length === 3) {
    const { club } = requireOwner(req);
    const signup = db.prepare('SELECT * FROM activity_signups WHERE id = ?').get(parts[1]);
    if (!signup) throw new HttpError(404, '报名不存在。', 'not_found');
    const activity = db.prepare('SELECT * FROM activities WHERE id = ? AND club_id = ?').get(signup.activity_id, club.id);
    if (!activity) throw new HttpError(404, '活动不存在。', 'not_found');
    const action = parts[2];
    if (action === 'review') {
      const body = await readBody(req);
      const decision = body.decision === 'declined' ? 'declined' : 'approved';
      db.prepare('UPDATE activity_signups SET status=?, reviewed_at=?, review_note=? WHERE id=?').run(decision, nowIso(), clampText(body.note, 200), signup.id);
      addNotification({ clubId: club.id, userId: signup.user_id, type: decision === 'approved' ? 'activity_confirmed' : 'activity_declined', activityId: activity.id, title: (decision === 'approved' ? '报名已确认：' : '报名未通过：') + activity.title, body: decision === 'approved' ? activity.date + ' ' + activity.start_time + ' 在' + activity.meeting_area + '集合。' : (clampText(body.note, 200) || '团长已取消这次报名。') });
    } else if (action === 'consent') {
      db.prepare('UPDATE activity_signups SET guardian_consent = 1 WHERE id = ?').run(signup.id);
    } else if (action === 'checkin') {
      const body = await readBody(req);
      const result = body.result === 'absent' ? 'absent' : 'attended';
      db.prepare('UPDATE activity_signups SET status=?, checkin_at=?, checkin_note=? WHERE id=?').run(result, nowIso(), result === 'attended' ? '赛后签到：已到场。' : '赛后签到：未到场。', signup.id);
      addNotification({ clubId: club.id, userId: signup.user_id, type: 'attendance', activityId: activity.id, title: '出勤已记录：' + (result === 'attended' ? '已参加' : '未到'), body: activity.title + ' 的出勤已由团长核对。活动里程单独统计，不会和跑步记录重复计算。' });
    } else if (action === 'reset-checkin') {
      db.prepare("UPDATE activity_signups SET status='approved', checkin_at=NULL, checkin_note='' WHERE id=?").run(signup.id);
    } else throw new HttpError(404, '操作不存在。');
    return send(res, 200, signupView(db.prepare('SELECT * FROM activity_signups WHERE id = ?').get(signup.id)));
  }

  if (method === 'GET' && path === '/challenges') {
    const user = requireUser(req);
    const memberId = url.searchParams.get('memberId');
    const club = selectedClub(req, user) || ownedClub(user.id);
    if (!club) return send(res, 200, []);
    if (memberId && memberId !== user.id && user.role !== 'owner' && user.role !== 'platform') throw new HttpError(403, '不能查看其他成员的挑战。', 'forbidden');
    const rows = db.prepare('SELECT * FROM challenges WHERE club_id = ? ORDER BY start_date DESC').all(club.id);
    const viewId = memberId || (user.role === 'member' ? user.id : null);
    return send(res, 200, rows.map((row) => challengeView(row, viewId)).sort((a, b) => ({ active: 0, upcoming: 1, ended: 2 }[a.status] - { active: 0, upcoming: 1, ended: 2 }[b.status])));
  }
  if (method === 'POST' && path === '/challenges') {
    const { club, user: actor } = requireOwner(req);
    const body = await readBody(req);
    const title = clampText(body.title, 60);
    const description = clampText(body.description, 300);
    const targetKm = int(body.targetKm);
    const startDate = isoDay(body.startAt || body.startDate);
    const endDate = isoDay(body.endAt || body.endDate);
    if (title.length < 2) throw new HttpError(400, '挑战名称至少 2 个字。');
    if (targetKm < 1 || targetKm > 1000) throw new HttpError(400, '个人目标需要在 1 到 1000 公里之间。');
    if (!startDate || !endDate || endDate < startDate) throw new HttpError(400, '请选择正确的起止日期。');
    const id = newId('chl');
    db.prepare('INSERT INTO challenges (id,club_id,title,description,target_km,start_date,end_date,created_at) VALUES (?,?,?,?,?,?,?,?)').run(id, club.id, title, description, targetKm, startDate, endDate, nowIso());
    activeMemberIds(club.id).forEach((userId) => addNotification({ clubId: club.id, userId, type: 'challenge', challengeId: id, title: '跑团挑战：' + title, body: startDate + ' 至 ' + endDate + '，个人目标 ' + targetKm + ' 公里。只累计社团可见的跑步记录，不做排名。' }));
    audit({ clubId: club.id, actor, action: 'challenge.create', target: title, ip: req.socket.remoteAddress });
    return send(res, 201, challengeView(db.prepare('SELECT * FROM challenges WHERE id = ?').get(id), null));
  }
  if (method === 'PATCH' && parts[0] === 'challenges' && parts.length === 2) {
    const { club } = requireOwner(req);
    const row = db.prepare('SELECT * FROM challenges WHERE id = ? AND club_id = ?').get(parts[1], club.id);
    if (!row) throw new HttpError(404, '挑战不存在。', 'not_found');
    const body = await readBody(req);
    if (body.status === 'ended') db.prepare('UPDATE challenges SET ended_at = ? WHERE id = ?').run(nowIso(), row.id);
    return send(res, 200, challengeView(db.prepare('SELECT * FROM challenges WHERE id = ?').get(row.id), null));
  }

  if (method === 'GET' && path === '/runs') {
    const user = requireUser(req);
    const memberId = url.searchParams.get('memberId');
    const club = selectedClub(req, user) || ownedClub(user.id);
    if (!club) return send(res, 200, []);
    if (memberId && memberId !== user.id && user.role !== 'owner' && user.role !== 'platform') throw new HttpError(403, '不能查看其他成员的记录。', 'forbidden');
    const targetMember = memberId || (user.role === 'member' ? user.id : null);
    return send(res, 200, listRuns(club.id, targetMember, user.role === 'member' && targetMember === user.id));
  }
  if (method === 'POST' && path === '/runs') {
    const user = requireUser(req);
    const club = selectedClub(req, user);
    if (!club) throw new HttpError(400, '请先加入一个社团。', 'no_club');
    const body = await readBody(req);
    const distanceKm = Number(body.distanceKm);
    const durationMin = Number(body.durationMin);
    if (!Number.isFinite(distanceKm) || distanceKm <= 0 || distanceKm > 200) throw new HttpError(400, '距离需要在 0 到 200 公里之间。');
    if (!Number.isFinite(durationMin) || durationMin <= 0 || durationMin > 1440) throw new HttpError(400, '时长需要在 1 到 1440 分钟之间。');
    const date = isoDay(body.date) || today();
    const id = newId('run');
    db.prepare('INSERT INTO runs (id,club_id,user_id,date,title,distance_km,duration_min,note,source,visibility,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
      .run(id, club.id, user.id, date, clampText(body.title, 40) || '跑步记录', distanceKm, durationMin, clampText(body.note, 200), ['manual', 'gps', 'import', 'file', 'screenshot', 'activity'].includes(body.source) ? body.source : 'manual', body.visibility === 'private' ? 'private' : 'club', nowIso());
    return send(res, 201, runView({ ...db.prepare('SELECT * FROM runs WHERE id = ?').get(id), member_name: user.name }));
  }

  if (method === 'GET' && path === '/member/activities') {
    const user = requireUser(req);
    const club = selectedClub(req, user);
    if (!club) return send(res, 200, []);
    const rows = db.prepare("SELECT * FROM activities WHERE club_id = ? AND status = 'published' ORDER BY date ASC, start_time ASC").all(club.id);
    return send(res, 200, rows.map((row) => activitySummary(row, user.id)));
  }
  if (method === 'POST' && parts[0] === 'activities' && parts[2] === 'signup') {
    const user = requireUser(req);
    const club = selectedClub(req, user);
    if (!club) throw new HttpError(400, '请先加入一个社团。', 'no_club');
    const activity = db.prepare('SELECT * FROM activities WHERE id = ? AND club_id = ?').get(parts[1], club.id);
    if (!activity || activity.status !== 'published') throw new HttpError(404, '活动不存在或还没有开放报名。', 'not_found');
    let signup = db.prepare('SELECT * FROM activity_signups WHERE activity_id = ? AND user_id = ?').get(activity.id, user.id);
    if (signup && !['declined'].includes(signup.status)) throw new HttpError(409, signup.status === 'pending' ? '报名正在等待团长确认。' : '你已经报名了。', 'already_signed');
    const activeCount = db.prepare("SELECT COUNT(*) AS n FROM activity_signups WHERE activity_id = ? AND status IN ('pending','approved','attended')").get(activity.id).n;
    if (activeCount >= activity.capacity) throw new HttpError(409, '这场活动已经满员了。', 'activity_full');
    if (signup) db.prepare("UPDATE activity_signups SET status='pending', created_at=?, reviewed_at=NULL, review_note='' WHERE id=?").run(nowIso(), signup.id);
    else {
      const id = newId('sg');
      db.prepare('INSERT INTO activity_signups (id,activity_id,user_id,member_name,grade,gender,guardian_name,guardian_phone,guardian_consent,note,status,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(id, activity.id, user.id, user.name, user.grade || '', user.gender || '未填写', '', '', 0, '', 'pending', nowIso());
      signup = db.prepare('SELECT * FROM activity_signups WHERE id = ?').get(id);
    }
    if (club.owner_user_id) addNotification({ clubId: club.id, userId: club.owner_user_id, type: 'activity_reminder', activityId: activity.id, title: '新的报名：' + activity.title, body: user.name + ' · ' + (user.grade || '年级未填写') + ' · 等待确认。' });
    return send(res, 200, { signup: signupView(signup), activity: activitySummary(activity, user.id) });
  }
  if (method === 'POST' && parts[0] === 'signups' && parts[2] === 'cancel') {
    const user = requireUser(req);
    const signup = db.prepare('SELECT * FROM activity_signups WHERE id = ? AND user_id = ?').get(parts[1], user.id);
    if (!signup) throw new HttpError(404, '报名不存在。', 'not_found');
    const activity = db.prepare('SELECT * FROM activities WHERE id = ?').get(signup.activity_id);
    if (!activity) throw new HttpError(404, '活动不存在。', 'not_found');
    if (['attended', 'absent'].includes(signup.status)) throw new HttpError(400, '出勤已经记录，不能取消。');
    db.prepare("UPDATE activity_signups SET status='declined', reviewed_at=?, review_note='成员主动取消' WHERE id=?").run(nowIso(), signup.id);
    return send(res, 200, { signup: signupView(db.prepare('SELECT * FROM activity_signups WHERE id = ?').get(signup.id)), activity: activitySummary(activity, user.id) });
  }

  if (method === 'GET' && path === '/member/notifications') {
    const user = requireUser(req);
    const rows = db.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC').all(user.id);
    const items = rows.map(notificationView);
    return send(res, 200, { items, unread: items.filter((item) => !item.readAt).length });
  }
  if (method === 'POST' && parts[0] === 'notifications' && parts[2] === 'read') {
    const user = requireUser(req);
    const row = db.prepare('SELECT * FROM notifications WHERE id = ? AND user_id = ?').get(parts[1], user.id);
    if (!row) throw new HttpError(404, '消息不存在。', 'not_found');
    if (!row.read_at) db.prepare('UPDATE notifications SET read_at = ? WHERE id = ?').run(nowIso(), row.id);
    return send(res, 200, notificationView(db.prepare('SELECT * FROM notifications WHERE id = ?').get(row.id)));
  }
  if (method === 'POST' && path === '/member/notifications/read-all') {
    const user = requireUser(req);
    const result = db.prepare('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL').run(nowIso(), user.id);
    return send(res, 200, { ok: true, changed: result.changes });
  }
  if (method === 'GET' && path === '/member/announcements') {
    const user = requireUser(req);
    const club = selectedClub(req, user);
    if (!club) return send(res, 200, []);
    const rows = db.prepare("SELECT * FROM announcements WHERE club_id = ? AND status = 'published' ORDER BY pinned DESC, published_at DESC").all(club.id);
    return send(res, 200, rows.map((row) => ({ id: row.id, title: row.title, content: row.content, category: row.category, pinned: Boolean(row.pinned), author: row.author, publishedAt: row.published_at || row.created_at, read: Boolean(db.prepare('SELECT 1 FROM announcement_reads WHERE announcement_id = ? AND user_id = ?').get(row.id, user.id)) })));
  }
  if (method === 'POST' && parts[0] === 'announcements' && parts[2] === 'read') {
    const user = requireUser(req);
    const row = db.prepare('SELECT * FROM announcements WHERE id = ?').get(parts[1]);
    if (!row) throw new HttpError(404, '公告不存在。', 'not_found');
    db.prepare('INSERT OR REPLACE INTO announcement_reads (announcement_id,user_id,read_at) VALUES (?,?,?)').run(row.id, user.id, nowIso());
    return send(res, 200, { id: row.id, read: true });
  }

  if (method === 'GET' && path === '/platform/overview') {
    requirePlatform(req);
    const clubs = db.prepare('SELECT * FROM clubs').all();
    const users = db.prepare("SELECT COUNT(*) AS n FROM users WHERE role != 'platform'").get().n;
    const weeklyKm = db.prepare("SELECT COALESCE(SUM(distance_km),0) AS km FROM runs WHERE date >= ? AND visibility != 'private'").get(weekStart()).km;
    const pendingClubs = clubs.filter((club) => club.status === 'pending');
    const pendingUsers = db.prepare("SELECT COUNT(*) AS n FROM club_members WHERE status='pending'").get().n;
    const pendingApplicationRows = db.prepare(CLUB_APPLICATION_SELECT + " WHERE a.status = 'pending' ORDER BY a.created_at ASC LIMIT 5").all();
    const pendingApplications = db.prepare("SELECT COUNT(*) AS n FROM club_applications WHERE status = 'pending'").get().n;
    const cities = {};
    clubs.forEach((club) => {
      const city = club.city || '未填写';
      cities[city] = cities[city] || { city, clubs: 0, users: 0 };
      cities[city].clubs += 1;
      cities[city].users += db.prepare("SELECT COUNT(*) AS n FROM club_members WHERE club_id = ? AND status = 'active'").get(club.id).n;
    });
    const days = [];
    for (let offset = 6; offset >= 0; offset -= 1) {
      const day = new Date();
      day.setHours(12, 0, 0, 0);
      day.setDate(day.getDate() - offset);
      const key = day.getFullYear() + '-' + String(day.getMonth() + 1).padStart(2, '0') + '-' + String(day.getDate()).padStart(2, '0');
      days.push({ key, label: (day.getMonth() + 1) + '/' + day.getDate(), km: 0 });
    }
    db.prepare("SELECT date, SUM(distance_km) AS km FROM runs WHERE date >= ? AND visibility != 'private' GROUP BY date").all(days[0].key).forEach((row) => {
      const point = days.find((day) => day.key === row.date);
      if (point) point.km = Math.round(Number(row.km) * 10) / 10;
    });
    const logRows = db.prepare("SELECT l.*, c.name AS club_name FROM audit_logs l LEFT JOIN clubs c ON c.id = l.club_id ORDER BY l.created_at DESC LIMIT 6").all();
    const activityMeta = (action, target, clubName) => {
      if (action === 'member.active') return { type: 'user', title: '通过成员：' + target, detail: clubName || '社团成员变动' };
      if (action === 'member.rejected') return { type: 'user', title: '拒绝成员：' + target, detail: clubName || '社团成员变动' };
      if (action === 'member.removed') return { type: 'user', title: '移出成员：' + target, detail: clubName || '社团成员变动' };
      if (action === 'member.reset_password') return { type: 'user', title: '重置成员密码：' + target, detail: clubName || '账号安全' };
      if (action === 'invite.create') return { type: 'user', title: '生成邀请码：' + target, detail: clubName || '成员邀请' };
      if (action.startsWith('activity.')) return { type: 'content', title: '活动变更：' + target, detail: clubName || '社团内容' };
      if (action.startsWith('challenge.')) return { type: 'content', title: '挑战变更：' + target, detail: clubName || '社团内容' };
      if (action.startsWith('platform.club.')) return { type: 'club', title: '社团变更：' + target, detail: '平台治理' };
      if (action === 'club_application.create') return { type: 'club', title: '新的入驻申请：' + target, detail: clubName || '待平台审核' };
      if (action === 'platform.club_application.approve') return { type: 'club', title: '通过入驻申请：' + target, detail: '已开通社团' };
      if (action === 'platform.club_application.reject') return { type: 'club', title: '退回入驻申请：' + target, detail: '平台审核' };
      return { type: 'system', title: action, detail: target || clubName || '系统操作' };
    };
    const activities = logRows.map((row) => {
      const meta = activityMeta(row.action, row.target, row.club_name);
      return { id: row.id, type: meta.type, title: meta.title, detail: meta.detail, time: row.created_at };
    });
    return send(res, 200, {
      clubs: clubs.length, activeClubs: clubs.filter((club) => club.status === 'active').length, users,
      weeklyKm: Math.round(Number(weeklyKm) * 10) / 10, pendingClubs: pendingClubs.length,
      pendingReports: 0, pendingUsers, highRiskReports: 0, pendingApplications,
      pendingClubList: pendingClubs.map((club) => clubView(club)),
      pendingApplicationList: pendingApplicationRows.map(clubApplicationView),
      pendingReportList: [], weeklyTrend: days.map(({ label, km }) => ({ label, km })), cities: Object.values(cities).sort((a, b) => b.users - a.users || b.clubs - a.clubs), activities,
    });
  }
  if (method === 'GET' && path === '/platform/club-applications') {
    requirePlatform(req);
    const status = url.searchParams.get('status') || 'all';
    const rows = ['pending', 'approved', 'rejected'].includes(status)
      ? db.prepare(CLUB_APPLICATION_SELECT + ' WHERE a.status = ? ORDER BY a.created_at DESC').all(status)
      : db.prepare(CLUB_APPLICATION_SELECT + " ORDER BY CASE a.status WHEN 'pending' THEN 0 ELSE 1 END, a.created_at DESC").all();
    return send(res, 200, rows.map(clubApplicationView));
  }
  if (method === 'POST' && parts[0] === 'platform' && parts[1] === 'club-applications' && parts.length === 4 && parts[3] === 'review') {
    const actor = requirePlatform(req);
    const row = findClubApplication('a.id = ?', parts[2]);
    if (!row) throw new HttpError(404, '入驻申请不存在。', 'not_found');
    if (row.status !== 'pending') throw new HttpError(409, '这份申请已经处理过了。', 'already_reviewed');
    const body = await readBody(req);
    const decision = String(body.decision || '');
    const reviewNote = clampText(body.reviewNote, 300);

    if (decision === 'reject') {
      const note = reviewNote || '资料还不完整，请补充后重新提交。';
      db.prepare("UPDATE club_applications SET status='rejected', review_note=?, reviewed_by=?, reviewed_at=? WHERE id=?").run(note, actor.id, nowIso(), row.id);
      const membership = db.prepare("SELECT club_id FROM club_members WHERE user_id = ? AND status = 'active' ORDER BY joined_at ASC LIMIT 1").get(row.user_id);
      if (membership) addNotification({ clubId: membership.club_id, userId: row.user_id, type: 'member', title: '跑团入驻申请未通过', body: note });
      audit({ actor, action: 'platform.club_application.reject', target: row.club_name, detail: note, ip: req.socket.remoteAddress });
      return send(res, 200, { application: clubApplicationView(findClubApplication('a.id = ?', row.id)) });
    }

    if (decision !== 'approve') throw new HttpError(400, '审核结果不正确。');
    const applicant = db.prepare('SELECT * FROM users WHERE id = ?').get(row.user_id);
    if (!applicant || applicant.status !== 'active') throw new HttpError(400, '申请人的账号当前不可用。', 'applicant_unavailable');
    if (ownedClub(applicant.id)) throw new HttpError(409, '申请人已经负责一个跑团了。', 'already_owner');
    const duplicate = db.prepare('SELECT id FROM clubs WHERE lower(name) = lower(?) AND lower(school) = lower(?)').get(row.club_name, row.school);
    if (duplicate) throw new HttpError(409, '已经有同名跑团在运行。', 'duplicate_club');
    const clubId = newId('club');
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('INSERT INTO clubs (id,name,school,province,city,kind,description,status,owner_user_id,verified,guardian_consent,grade_options,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(clubId, row.club_name, row.school, row.province, row.city, row.kind, row.description, 'active', applicant.id, 1, 1, JSON.stringify(['初三', '高一', '高二', '高三', '大学/其他']), nowIso());
      const existing = membershipFor(applicant.id, clubId);
      if (existing) {
        db.prepare("UPDATE club_members SET status='active', role='owner', reviewed_at=?, review_note='' WHERE id=?").run(nowIso(), existing.id);
      } else {
        db.prepare(`INSERT INTO club_members (id,club_id,user_id,status,role,note,joined_at,reviewed_at,review_note,last_active_at)
          VALUES (?,?,?,?,?,?,?,?,?,?)`).run(newId('mem'), clubId, applicant.id, 'active', 'owner', '', nowIso(), nowIso(), '', nowIso());
      }
      db.prepare("UPDATE club_members SET status='removed', reviewed_at=?, review_note='已转为新跑团负责人' WHERE user_id=? AND status='active' AND club_id<>?").run(nowIso(), applicant.id, clubId);
      db.prepare("UPDATE users SET role='owner', last_active_at=? WHERE id=?").run(nowIso(), applicant.id);
      db.prepare("UPDATE club_applications SET status='approved', review_note=?, reviewed_by=?, reviewed_at=?, created_club_id=? WHERE id=?").run(reviewNote, actor.id, nowIso(), clubId, row.id);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    addNotification({ clubId, userId: applicant.id, type: 'member', title: '跑团入驻申请已通过', body: '你现在是「' + row.club_name + '」的负责人，可以登录管理后台审批成员、发布活动。' });
    audit({ clubId, actor, action: 'platform.club_application.approve', target: row.club_name, detail: '申请人 ' + applicant.name + ' 已转为负责人', ip: req.socket.remoteAddress });
    return send(res, 200, { application: clubApplicationView(findClubApplication('a.id = ?', row.id)), club: clubView(db.prepare('SELECT * FROM clubs WHERE id = ?').get(clubId)) });
  }
  if (method === 'GET' && path === '/platform/clubs') {
    requirePlatform(req);
    return send(res, 200, db.prepare('SELECT * FROM clubs ORDER BY created_at DESC').all().map((club) => clubView(club)));
  }
  if (method === 'POST' && path === '/platform/clubs') {
    const actor = requirePlatform(req);
    const body = await readBody(req);
    const name = clampText(body.name, 60);
    if (name.length < 2) throw new HttpError(400, '社团名称至少 2 个字。');
    const ownerName = clampText(body.ownerName, 40);
    const ownerEmail = String(body.ownerEmail || '').trim().toLowerCase();
    if (ownerName.length < 2) throw new HttpError(400, '负责人姓名至少 2 个字。');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail)) throw new HttpError(400, '负责人邮箱格式不正确。');
    if (db.prepare('SELECT id FROM users WHERE email = ?').get(ownerEmail)) throw new HttpError(409, '这个邮箱已经注册过了。', 'email_taken');
    const password = 'Qr-' + randomBytes(6).toString('hex');
    const ownerId = newId('usr');
    const username = 'owner_' + randomBytes(4).toString('hex');
    db.prepare(`INSERT INTO users (id,email,username,password_hash,name,grade,gender,role,status,created_at,last_active_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(ownerId, ownerEmail, username, hashPassword(password), ownerName, '', '未填写', 'owner', 'active', nowIso(), nowIso());
    const id = newId('club');
    db.prepare('INSERT INTO clubs (id,name,school,province,city,kind,description,status,owner_user_id,verified,guardian_consent,grade_options,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(id, name, clampText(body.school, 80), clampText(body.province, 20), clampText(body.city, 20), body.kind === 'community' ? 'community' : 'school', clampText(body.description, 300), 'active', ownerId, 1, 1, JSON.stringify(['初三', '高一', '高二', '高三', '大学/其他']), nowIso());
    db.prepare(`INSERT INTO club_members (id,club_id,user_id,status,role,note,joined_at,reviewed_at,review_note,last_active_at)
      VALUES (?,?,?,?,?,?,?,?,?,?)`).run(newId('mem'), id, ownerId, 'active', 'owner', '', nowIso(), nowIso(), '', nowIso());
    audit({ clubId: id, actor, action: 'platform.club.create', target: name, detail: ownerEmail, ip: req.socket.remoteAddress });
    const created = db.prepare('SELECT * FROM clubs WHERE id = ?').get(id);
    const owner = db.prepare('SELECT * FROM users WHERE id = ?').get(ownerId);
    return send(res, 201, { club: clubView(created), owner: publicUser(owner), initialPassword: password });
  }
  if (parts[0] === 'platform' && parts[1] === 'clubs' && parts.length === 3) {
    requirePlatform(req);
    const club = db.prepare('SELECT * FROM clubs WHERE id = ?').get(parts[2]);
    if (!club) throw new HttpError(404, '社团不存在。', 'not_found');
    if (method === 'GET') return send(res, 200, clubView(club));
    if (method === 'PATCH') {
      const body = await readBody(req);
      if (['active', 'pending', 'paused', 'rejected'].includes(body.status)) db.prepare('UPDATE clubs SET status = ?, verified = ? WHERE id = ?').run(body.status, body.status === 'active' ? 1 : 0, club.id);
      if (body.guardianConsent !== undefined) db.prepare('UPDATE clubs SET guardian_consent = ? WHERE id = ?').run(body.guardianConsent ? 1 : 0, club.id);
      if (Array.isArray(body.gradeOptions)) db.prepare('UPDATE clubs SET grade_options = ? WHERE id = ?').run(JSON.stringify(body.gradeOptions), club.id);
      return send(res, 200, clubView(db.prepare('SELECT * FROM clubs WHERE id = ?').get(club.id)));
    }
  }
  if (method === 'GET' && path === '/platform/users') {
    requirePlatform(req);
    const rows = db.prepare("SELECT * FROM users WHERE role != 'platform' ORDER BY created_at DESC").all();
    const membershipStmt = db.prepare(`SELECT m.club_id, m.status, m.role, m.joined_at, c.name AS club_name, c.guardian_consent AS club_guardian_consent
      FROM club_members m LEFT JOIN clubs c ON c.id = m.club_id WHERE m.user_id = ?
      ORDER BY CASE m.status WHEN 'active' THEN 0 WHEN 'pending' THEN 1 ELSE 2 END, m.joined_at DESC`);
    return send(res, 200, rows.map((row) => {
      const memberships = membershipStmt.all(row.id);
      const primary = memberships.find((item) => item.status === 'active') || memberships[0];
      const clubId = primary?.club_id || '';
      return {
        id: row.id, name: row.name, username: row.username, clubId, clubName: primary?.club_name || '',
        grade: row.grade, ageGroup: '未填写', gender: row.gender || '未填写', role: primary?.role || 'member',
        status: row.status === 'active' ? 'active' : 'suspended', joinedAt: row.created_at, lastActiveAt: row.last_active_at,
        weeklyKm: clubId ? kmForHelper(row.id, clubId, weekStart()) : 0, totalKm: clubId ? kmForHelper(row.id, clubId) : 0, guardianConsent: Boolean(primary?.club_guardian_consent), riskFlags: [],
      };
    }));
  }
  if (method === 'GET' && path === '/platform/records') {
    requirePlatform(req);
    return send(res, 200, db.prepare("SELECT r.*, u.name AS member_name, c.name AS club_name FROM runs r JOIN users u ON u.id = r.user_id JOIN clubs c ON c.id = r.club_id WHERE r.visibility != 'private' ORDER BY r.date DESC").all().map((row) => ({ ...runView(row), clubName: row.club_name })));
  }
  if (method === 'PATCH' && parts[0] === 'platform' && parts[1] === 'records' && parts.length === 3) {
    requirePlatform(req);
    const body = await readBody(req);
    const row = db.prepare('SELECT * FROM runs WHERE id = ?').get(parts[2]);
    if (!row) throw new HttpError(404, '记录不存在。', 'not_found');
    db.prepare('UPDATE runs SET date = ?, distance_km = ?, duration_min = ?, note = ?, visibility = ? WHERE id = ?').run(isoDay(body.date) || row.date, Number(body.distanceKm) || row.distance_km, Number(body.durationMin) || row.duration_min, clampText(body.note, 200), ['club', 'private', 'public'].includes(body.visibility) ? body.visibility : row.visibility, row.id);
    return send(res, 200, runView({ ...db.prepare('SELECT * FROM runs WHERE id = ?').get(row.id), member_name: '' }));
  }
  if (method === 'GET' && path === '/platform/logs') {
    requirePlatform(req);
    return send(res, 200, db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 200').all().map((row) => ({ id: row.id, actor: row.actor_name, action: row.action, target: row.target, detail: row.detail, createdAt: row.created_at, ip: row.ip })));
  }
  if (method === 'GET' && path === '/platform/accounts') {
    requirePlatform(req);
    const rows = db.prepare("SELECT * FROM users WHERE role = 'platform' ORDER BY created_at ASC").all();
    return send(res, 200, rows.map(platformAccountView));
  }
  if (method === 'POST' && path === '/platform/accounts') {
    const actor = requirePlatform(req);
    const body = await readBody(req);
    const name = clampText(body.name, 20);
    const email = String(body.email || '').trim().toLowerCase();
    const role = body.role === 'ops' ? 'super' : 'super';
    if (name.length < 2) throw new HttpError(400, '姓名至少 2 个字。');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(400, '邮箱格式不正确。');
    if (db.prepare('SELECT id FROM users WHERE lower(email) = ?').get(email)) throw new HttpError(409, '这个邮箱已经注册过了。', 'email_taken');
    const password = String(body.password || '') || 'Qr-' + randomBytes(6).toString('hex');
    if (password.length < 8) throw new HttpError(400, '密码至少 8 位。');
    const id = newId('usr');
    let username = 'platform_' + randomBytes(3).toString('hex');
    while (db.prepare('SELECT id FROM users WHERE username = ?').get(username)) username = 'platform_' + randomBytes(3).toString('hex');
    db.prepare(`INSERT INTO users (id,email,username,password_hash,name,grade,gender,role,status,created_at,last_active_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(id, email, username, hashPassword(password), name, '', '未填写', 'platform', 'active', nowIso(), nowIso());
    audit({ actor, action: 'platform.account.create', target: email, detail: role, ip: req.socket.remoteAddress });
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    return send(res, 201, { ...platformAccountView(user), initialPassword: password });
  }
  if (method === 'PATCH' && parts[0] === 'platform' && parts[1] === 'accounts' && parts.length === 3) {
    const actor = requirePlatform(req);
    const target = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'platform'").get(parts[2]);
    if (!target) throw new HttpError(404, '管理员不存在。', 'not_found');
    const body = await readBody(req);
    const next = body.status === 'disabled' ? 'disabled' : body.status === 'active' ? 'active' : (target.status === 'active' ? 'disabled' : 'active');
    if (next === 'disabled') {
      if (target.id === actor.id) throw new HttpError(400, '不能停用当前登录的账号。');
      const active = db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'platform' AND status = 'active'").get().n;
      if (active <= 1) throw new HttpError(400, '至少要保留一个启用中的平台管理员。');
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(target.id);
    }
    db.prepare('UPDATE users SET status = ? WHERE id = ?').run(next, target.id);
    audit({ actor, action: 'platform.account.' + next, target: target.email, ip: req.socket.remoteAddress });
    return send(res, 200, platformAccountView(db.prepare('SELECT * FROM users WHERE id = ?').get(target.id)));
  }
  if (method === 'GET' && (path === '/platform/reports' || path === '/platform/content')) {
    requirePlatform(req);
    return send(res, 200, []);
  }

  throw new HttpError(404, '接口不存在。', 'not_found');
}

function platformAccountView(row) {
  return { id: row.id, name: row.name, email: row.email || '', role: 'super', status: row.status === 'active' ? 'active' : 'disabled', lastLoginAt: row.last_active_at || '', createdAt: row.created_at };
}

function kmForHelper(userId, clubId, since) {
  const sql = "SELECT distance_km FROM runs WHERE user_id = ? AND club_id = ? AND visibility != 'private'" + (since ? ' AND date >= ?' : '');
  const rows = since ? db.prepare(sql).all(userId, clubId, since) : db.prepare(sql).all(userId, clubId);
  return Math.round(rows.reduce((sum, row) => sum + Number(row.distance_km), 0) * 10) / 10;
}

bootstrap();
const server = createServer(async (req, res) => {
  try { await handle(req, res); }
  catch (error) {
    if (res.headersSent) return;
    if (error instanceof HttpError) return fail(res, error.status, error.message, error.code);
    console.error('[error]', error);
    return fail(res, 500, '服务器内部错误，请稍后再试。', 'internal_error');
  }
});
server.listen(PORT, HOST, () => {
  console.log('[qingrun] production API http://' + HOST + ':' + PORT + '/api');
  console.log('[qingrun] database ' + (process.env.DB_PATH || 'server/data/qingrun.db'));
});
