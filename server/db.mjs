import { DatabaseSync } from 'node:sqlite';
import { randomBytes, randomUUID, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

export const DB_PATH = resolve(process.env.DB_PATH || 'server/data/qingrun.db');
mkdirSync(dirname(DB_PATH), { recursive: true });
export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL');
db.exec('PRAGMA foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  grade TEXT NOT NULL DEFAULT '',
  gender TEXT NOT NULL DEFAULT '未填写',
  role TEXT NOT NULL DEFAULT 'member',
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL,
  last_active_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT UNIQUE NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS clubs (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  school TEXT NOT NULL DEFAULT '',
  province TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'school',
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  owner_user_id TEXT REFERENCES users(id),
  verified INTEGER NOT NULL DEFAULT 0,
  guardian_consent INTEGER NOT NULL DEFAULT 1,
  grade_options TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS club_members (
  id TEXT PRIMARY KEY,
  club_id TEXT NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending',
  role TEXT NOT NULL DEFAULT 'member',
  note TEXT NOT NULL DEFAULT '',
  joined_at TEXT NOT NULL,
  reviewed_at TEXT,
  review_note TEXT NOT NULL DEFAULT '',
  last_active_at TEXT NOT NULL,
  UNIQUE(club_id, user_id)
);
CREATE TABLE IF NOT EXISTS invites (
  id TEXT PRIMARY KEY,
  club_id TEXT NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  code TEXT UNIQUE NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  max_uses INTEGER NOT NULL DEFAULT 1,
  used_count INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL,
  disabled INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS activities (
  id TEXT PRIMARY KEY,
  club_id TEXT NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  tag TEXT NOT NULL DEFAULT '轻松跑',
  date TEXT NOT NULL,
  start_time TEXT NOT NULL,
  meeting_area TEXT NOT NULL DEFAULT '',
  meeting_detail TEXT NOT NULL DEFAULT '',
  distance_km REAL NOT NULL DEFAULT 0,
  duration_min INTEGER NOT NULL DEFAULT 0,
  capacity INTEGER NOT NULL DEFAULT 20,
  coach TEXT NOT NULL DEFAULT '',
  intensity TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  preparation TEXT NOT NULL DEFAULT '[]',
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS activity_signups (
  id TEXT PRIMARY KEY,
  activity_id TEXT NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  member_name TEXT NOT NULL,
  grade TEXT NOT NULL DEFAULT '',
  gender TEXT NOT NULL DEFAULT '未填写',
  guardian_name TEXT NOT NULL DEFAULT '',
  guardian_phone TEXT NOT NULL DEFAULT '',
  guardian_consent INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL,
  reviewed_at TEXT,
  review_note TEXT NOT NULL DEFAULT '',
  checkin_at TEXT,
  checkin_note TEXT NOT NULL DEFAULT '',
  UNIQUE(activity_id, user_id)
);
CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY,
  club_id TEXT NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  distance_km REAL NOT NULL,
  duration_min REAL NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'manual',
  visibility TEXT NOT NULL DEFAULT 'club',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  club_id TEXT NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  activity_id TEXT,
  announcement_id TEXT,
  challenge_id TEXT,
  created_at TEXT NOT NULL,
  read_at TEXT
);
CREATE TABLE IF NOT EXISTS announcements (
  id TEXT PRIMARY KEY,
  club_id TEXT NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'notice',
  pinned INTEGER NOT NULL DEFAULT 0,
  author TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft',
  created_at TEXT NOT NULL,
  published_at TEXT
);
CREATE TABLE IF NOT EXISTS announcement_reads (
  announcement_id TEXT NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  read_at TEXT NOT NULL,
  PRIMARY KEY (announcement_id, user_id)
);
CREATE TABLE IF NOT EXISTS challenges (
  id TEXT PRIMARY KEY,
  club_id TEXT NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  target_km REAL NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  created_at TEXT NOT NULL,
  ended_at TEXT
);
CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  club_id TEXT,
  actor_id TEXT,
  actor_name TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL,
  target TEXT NOT NULL DEFAULT '',
  detail TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  ip TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS club_applications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  club_name TEXT NOT NULL,
  school TEXT NOT NULL DEFAULT '',
  province TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'school',
  description TEXT NOT NULL DEFAULT '',
  contact TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  review_note TEXT NOT NULL DEFAULT '',
  reviewed_by TEXT,
  reviewed_at TEXT,
  created_club_id TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_members_club ON club_members(club_id, status);
CREATE INDEX IF NOT EXISTS idx_club_applications_user ON club_applications(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_club_applications_status ON club_applications(status, created_at);
CREATE INDEX IF NOT EXISTS idx_runs_club_date ON runs(club_id, date);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at);
`);

export function nowIso() { return new Date().toISOString(); }
export function newId(prefix) { return prefix + '-' + randomUUID(); }
export function pad(n) { return String(n).padStart(2, '0'); }
export function today() {
  const d = new Date();
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}
export function weekStart() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}
export function json(value, fallback) {
  try { return JSON.parse(value); } catch { return fallback; }
}

export function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(String(password), salt, 64).toString('hex');
  return 'scrypt$' + salt + '$' + hash;
}
export function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const salt = parts[1];
  const expected = Buffer.from(parts[2], 'hex');
  const actual = scryptSync(String(password), salt, 64);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
export function newToken() { return randomBytes(32).toString('hex'); }
export function tokenHash(token) { return createHash('sha256').update(String(token)).digest('hex'); }

export function createSession(userId) {
  const token = newToken();
  const expires = new Date(Date.now() + 30 * 86400000).toISOString();
  db.prepare('INSERT INTO sessions (id, token_hash, user_id, expires_at, created_at) VALUES (?,?,?,?,?)')
    .run(newId('ses'), tokenHash(token), userId, expires, nowIso());
  return { token, expiresAt: expires };
}

export function userByToken(token) {
  if (!token) return null;
  const row = db.prepare(`
    SELECT u.*, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ? AND s.expires_at > ?`).get(tokenHash(token), nowIso());
  if (!row) return null;
  db.prepare('UPDATE users SET last_active_at = ? WHERE id = ?').run(nowIso(), row.id);
  return row;
}

export function publicUser(user) {
  if (!user) return null;
  return {
    id: user.id, name: user.name, username: user.username, email: user.email || '',
    grade: user.grade, gender: user.gender, role: user.role, status: user.status,
    createdAt: user.created_at,
  };
}

export function membershipFor(userId, clubId) {
  return db.prepare('SELECT * FROM club_members WHERE user_id = ? AND club_id = ?').get(userId, clubId) || null;
}

export function clubsForUser(userId) {
  return db.prepare(`
    SELECT c.*, m.status AS membership_status, m.role AS membership_role
    FROM club_members m JOIN clubs c ON c.id = m.club_id
    WHERE m.user_id = ? ORDER BY m.joined_at ASC`).all(userId);
}

export function activeClubForUser(userId, requestedClubId) {
  if (requestedClubId) {
    const club = db.prepare('SELECT * FROM clubs WHERE id = ?').get(requestedClubId);
    if (!club) return null;
    if (club.owner_user_id === userId) return club;
    const m = membershipFor(userId, club.id);
    return m && m.status === 'active' ? club : null;
  }
  const row = db.prepare(`
    SELECT c.* FROM club_members m JOIN clubs c ON c.id = m.club_id
    WHERE m.user_id = ? AND m.status = 'active'
    ORDER BY CASE m.role WHEN 'owner' THEN 0 ELSE 1 END, m.joined_at ASC LIMIT 1`).get(userId);
  if (row) return row;
  return db.prepare('SELECT * FROM clubs WHERE owner_user_id = ? ORDER BY created_at ASC LIMIT 1').get(userId) || null;
}

export function ownedClub(userId) {
  return db.prepare('SELECT * FROM clubs WHERE owner_user_id = ? ORDER BY created_at ASC LIMIT 1').get(userId) || null;
}

export function addNotification({ clubId, userId, type, title, body, activityId, announcementId, challengeId }) {
  const id = newId('ntf');
  db.prepare(`INSERT INTO notifications (id, club_id, user_id, type, title, body, activity_id, announcement_id, challenge_id, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?)`).run(id, clubId, userId, type, title, body || '', activityId || null, announcementId || null, challengeId || null, nowIso());
  return id;
}

export function activeMemberIds(clubId) {
  return db.prepare(`SELECT user_id FROM club_members WHERE club_id = ? AND status = 'active'`).all(clubId).map((r) => r.user_id);
}

export function audit({ clubId, actor, action, target, detail, ip }) {
  db.prepare(`INSERT INTO audit_logs (id, club_id, actor_id, actor_name, action, target, detail, created_at, ip)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(newId('log'), clubId || null, actor?.id || null, actor?.name || 'system', action, target || '', detail || '', nowIso(), ip || '');
}

function generatedPassword() {
  return 'Qr-' + randomBytes(6).toString('hex');
}

function saveInitialCredentials(lines) {
  if (!lines.length) return;
  const file = resolve(process.env.INITIAL_CREDENTIALS_FILE || 'data/initial-accounts.txt');
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, lines.join('\n') + '\n', { encoding: 'utf8', flag: 'a' });
    console.log('[bootstrap] 初始账号已写入 ' + file + '，请立即保存并删除该文件。');
  } catch (error) {
    console.error('[bootstrap] 无法写入初始账号文件：' + error.message);
    console.error('[bootstrap] 本次生成的密码：\n' + lines.join('\n'));
  }
}

export function bootstrap() {
  const credentials = [];
  const platformEmail = process.env.BOOTSTRAP_ADMIN_EMAIL || 'admin@qingrun.club';
  const platformPassword = process.env.BOOTSTRAP_ADMIN_PASSWORD || generatedPassword();
  let platform = db.prepare("SELECT * FROM users WHERE role = 'platform' LIMIT 1").get();
  if (!platform) {
    platform = {
      id: newId('usr'), email: platformEmail, username: 'platform_admin',
      password_hash: hashPassword(platformPassword), name: process.env.BOOTSTRAP_ADMIN_NAME || '平台管理员',
      grade: '', gender: '未填写', role: 'platform', status: 'active',
      created_at: nowIso(), last_active_at: nowIso(),
    };
    db.prepare(`INSERT INTO users (id,email,username,password_hash,name,grade,gender,role,status,created_at,last_active_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(platform.id, platform.email, platform.username, platform.password_hash, platform.name, platform.grade, platform.gender, platform.role, platform.status, platform.created_at, platform.last_active_at);
    credentials.push('平台管理员：' + platform.email + ' / ' + platformPassword);
  }

  let club = db.prepare('SELECT * FROM clubs ORDER BY created_at ASC LIMIT 1').get();
  if (!club) {
    const ownerEmail = process.env.BOOTSTRAP_OWNER_EMAIL || 'owner@qingrun.club';
    const ownerPassword = process.env.BOOTSTRAP_OWNER_PASSWORD || generatedPassword();
    let owner = db.prepare('SELECT * FROM users WHERE email = ?').get(ownerEmail);
    if (!owner) {
      owner = {
        id: newId('usr'), email: ownerEmail, username: 'club_owner',
        password_hash: hashPassword(ownerPassword), name: process.env.BOOTSTRAP_OWNER_NAME || '社团负责人',
        grade: '', gender: '未填写', role: 'owner', status: 'active',
        created_at: nowIso(), last_active_at: nowIso(),
      };
      db.prepare(`INSERT INTO users (id,email,username,password_hash,name,grade,gender,role,status,created_at,last_active_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(owner.id, owner.email, owner.username, owner.password_hash, owner.name, owner.grade, owner.gender, owner.role, owner.status, owner.created_at, owner.last_active_at);
      credentials.push('社团负责人：' + owner.email + ' / ' + ownerPassword);
    }
    club = {
      id: newId('club'), name: process.env.BOOTSTRAP_CLUB_NAME || '青跑团',
      school: process.env.BOOTSTRAP_CLUB_SCHOOL || '', province: process.env.BOOTSTRAP_CLUB_PROVINCE || '北京', city: process.env.BOOTSTRAP_CLUB_CITY || '北京',
      kind: 'school', description: process.env.BOOTSTRAP_CLUB_DESCRIPTION || '学校长跑社团，面向本校学生开放。',
      status: 'active', owner_user_id: owner.id, verified: 1, guardian_consent: 1,
      grade_options: JSON.stringify(['初三', '高一', '高二', '高三', '大学/其他']),
      created_at: nowIso(),
    };
    db.prepare(`INSERT INTO clubs (id,name,school,province,city,kind,description,status,owner_user_id,verified,guardian_consent,grade_options,created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(club.id, club.name, club.school, club.province, club.city, club.kind, club.description, club.status, club.owner_user_id, club.verified, club.guardian_consent, club.grade_options, club.created_at);
    db.prepare(`INSERT INTO club_members (id,club_id,user_id,status,role,note,joined_at,reviewed_at,review_note,last_active_at)
      VALUES (?,?,?,?,?,?,?,?,?,?)`).run(newId('mem'), club.id, owner.id, 'active', 'owner', '', nowIso(), nowIso(), '', nowIso());
    console.log('[bootstrap] club: ' + club.name + ' (' + club.id + ')');
  }
  saveInitialCredentials(credentials);
  return { platform, club };
}
