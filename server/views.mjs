import { db, json, today, weekStart, activeMemberIds } from './db.mjs';

export function paceLabel(distanceKm, durationMin) {
  if (!distanceKm || !durationMin) return '--';
  const seconds = Math.round((Number(durationMin) * 60) / Number(distanceKm));
  return Math.floor(seconds / 60) + "'" + String(seconds % 60).padStart(2, '0') + '"';
}

export function kmFor(userId, clubId, since) {
  const row = since
    ? db.prepare("SELECT COALESCE(SUM(distance_km),0) AS km FROM runs WHERE user_id = ? AND club_id = ? AND date >= ? AND visibility != 'private'").get(userId, clubId, since)
    : db.prepare("SELECT COALESCE(SUM(distance_km),0) AS km FROM runs WHERE user_id = ? AND club_id = ? AND visibility != 'private'").get(userId, clubId);
  return Math.round(Number(row?.km || 0) * 10) / 10;
}

export function memberView(row, clubId) {
  if (!row) return null;
  return {
    id: row.user_id || row.id,
    name: row.name,
    username: row.username,
    grade: row.grade || '',
    gender: row.gender || '未填写',
    status: row.status,
    role: row.role,
    joinedAt: row.joined_at,
    lastActiveAt: row.last_active_at,
    weeklyKm: kmFor(row.user_id || row.id, clubId, weekStart()),
    totalKm: kmFor(row.user_id || row.id, clubId),
    note: row.note || '',
    reviewedAt: row.reviewed_at || undefined,
    reviewNote: row.review_note || '',
  };
}

export function listMembers(clubId) {
  const rows = db.prepare(`
    SELECT m.*, u.name, u.username, u.grade, u.gender
    FROM club_members m JOIN users u ON u.id = m.user_id
    WHERE m.club_id = ? ORDER BY CASE m.status WHEN 'pending' THEN 0 WHEN 'active' THEN 1 WHEN 'rejected' THEN 2 ELSE 3 END, m.joined_at ASC`).all(clubId);
  return rows.map((row) => memberView(row, clubId));
}

export function clubView(club, options = {}) {
  const members = db.prepare("SELECT COUNT(*) AS n FROM club_members WHERE club_id = ? AND status = 'active'").get(club.id)?.n || 0;
  const pending = db.prepare("SELECT COUNT(*) AS n FROM club_members WHERE club_id = ? AND status = 'pending'").get(club.id)?.n || 0;
  const owner = club.owner_user_id ? db.prepare('SELECT name, username, email FROM users WHERE id = ?').get(club.owner_user_id) : null;
  const weekly = db.prepare(`SELECT COALESCE(SUM(r.distance_km),0) AS km FROM runs r WHERE r.club_id = ? AND r.date >= ?`).get(club.id, weekStart())?.km || 0;
  const total = db.prepare('SELECT COALESCE(SUM(distance_km),0) AS km FROM runs WHERE club_id = ?').get(club.id)?.km || 0;
  return {
    id: club.id, name: club.name, school: club.school, province: club.province, city: club.city,
    kind: club.kind, description: club.description, status: club.status,
    ownerName: owner?.name || '', ownerTitle: '社团负责人', ownerPhone: '',
    memberCount: members, pendingCount: pending, weeklyKm: Math.round(Number(weekly) * 10) / 10,
    totalKm: Math.round(Number(total) * 10) / 10, createdAt: club.created_at,
    verified: Boolean(club.verified), riskLevel: 'low', intro: club.description,
    gradeOptions: json(club.grade_options, []), guardianConsent: Boolean(club.guardian_consent),
    ...options,
  };
}

export function clubApplicationView(row) {
  return {
    id: row.id,
    status: row.status,
    clubName: row.club_name,
    school: row.school || '',
    province: row.province || '',
    city: row.city || '',
    kind: row.kind === 'community' ? 'community' : 'school',
    description: row.description || '',
    contact: row.contact || '',
    applicant: {
      id: row.user_id,
      name: row.applicant_name || '',
      username: row.applicant_username || '',
      email: row.applicant_email || '',
      grade: row.applicant_grade || '',
    },
    reviewNote: row.review_note || '',
    reviewedAt: row.reviewed_at || '',
    createdAt: row.created_at,
    clubId: row.created_club_id || '',
  };
}

export function activityBase(row) {
  return {
    id: row.id, title: row.title, tag: row.tag, date: row.date, startTime: row.start_time,
    meetingArea: row.meeting_area, meetingDetail: row.meeting_detail, distanceKm: row.distance_km,
    durationMin: row.duration_min, capacity: row.capacity, coach: row.coach, intensity: row.intensity,
    description: row.description, preparation: json(row.preparation, []), notes: row.notes,
    status: row.status, createdAt: row.created_at,
  };
}

export function signupView(row) {
  return {
    id: row.id, activityId: row.activity_id, memberId: row.user_id, memberName: row.member_name,
    grade: row.grade, gender: row.gender, guardianName: row.guardian_name,
    guardianPhone: row.guardian_phone, guardianConsent: Boolean(row.guardian_consent),
    note: row.note, status: row.status, createdAt: row.created_at,
    reviewedAt: row.reviewed_at || undefined, reviewNote: row.review_note || '',
    checkinAt: row.checkin_at || undefined, checkinNote: row.checkin_note || '',
  };
}

export function activitySummary(row, viewerId) {
  const rows = db.prepare('SELECT * FROM activity_signups WHERE activity_id = ?').all(row.id);
  const active = rows.filter((s) => s.status !== 'declined');
  const mine = viewerId ? rows.find((s) => s.user_id === viewerId) : null;
  return {
    ...activityBase(row),
    signupCount: active.length,
    pendingCount: rows.filter((s) => s.status === 'pending').length,
    confirmedCount: rows.filter((s) => ['approved', 'attended', 'absent'].includes(s.status)).length,
    pendingCheckinCount: rows.filter((s) => s.status === 'approved').length,
    attendedCount: rows.filter((s) => s.status === 'attended').length,
    absentCount: rows.filter((s) => s.status === 'absent').length,
    mySignup: mine ? signupView(mine) : null,
  };
}

export function listActivities(clubId, viewerId) {
  const rows = db.prepare(`SELECT * FROM activities WHERE club_id = ?
    ORDER BY CASE status WHEN 'published' THEN 0 WHEN 'draft' THEN 1 ELSE 2 END, date ASC, start_time ASC`).all(clubId);
  return rows.map((row) => activitySummary(row, viewerId));
}

export function runView(row) {
  return {
    id: row.id, memberId: row.user_id, memberName: row.member_name || '',
    date: row.date, title: row.title, distanceKm: row.distance_km, durationMin: row.duration_min,
    pace: paceLabel(row.distance_km, row.duration_min), note: row.note,
    visibility: row.visibility, createdAt: row.created_at, clubId: row.club_id,
    source: row.source,
  };
}

export function listRuns(clubId, memberId, includePrivate = false) {
  const sql = memberId
    ? `SELECT r.*, u.name AS member_name FROM runs r JOIN users u ON u.id = r.user_id WHERE r.club_id = ? AND r.user_id = ? ${includePrivate ? '' : "AND r.visibility != 'private'"} ORDER BY r.date DESC, r.created_at DESC`
    : `SELECT r.*, u.name AS member_name FROM runs r JOIN users u ON u.id = r.user_id WHERE r.club_id = ? AND r.visibility != 'private' ORDER BY r.date DESC, r.created_at DESC`;
  return (memberId ? db.prepare(sql).all(clubId, memberId) : db.prepare(sql).all(clubId)).map(runView);
}

export function announcementView(row, read) {
  return {
    id: row.id, title: row.title, content: row.content, category: row.category,
    pinned: Boolean(row.pinned), author: row.author, status: row.status,
    createdAt: row.created_at, publishedAt: row.published_at || row.created_at,
    readCount: db.prepare('SELECT COUNT(*) AS n FROM announcement_reads WHERE announcement_id = ?').get(row.id)?.n || 0,
    read: Boolean(read),
  };
}

export function challengeStatus(row) {
  if (row.ended_at) return 'ended';
  const day = today();
  if (day < row.start_date) return 'upcoming';
  if (day > row.end_date) return 'ended';
  return 'active';
}

export function challengeKm(row, userId) {
  return db.prepare(`SELECT COALESCE(SUM(distance_km),0) AS km FROM runs
    WHERE user_id = ? AND club_id = ? AND date >= ? AND date <= ? AND visibility != 'private'
    AND (? IS NULL OR created_at <= ?)`).get(userId, row.club_id, row.start_date, row.end_date, row.ended_at, row.ended_at)?.km || 0;
}

export function challengeView(row, viewerId) {
  const status = challengeStatus(row);
  const members = activeMemberIds(row.club_id);
  const kms = members.map((id) => challengeKm(row, id));
  const total = kms.reduce((a, b) => a + b, 0);
  const result = {
    id: row.id, title: row.title, description: row.description, targetKm: row.target_km,
    startDate: row.start_date, endDate: row.end_date,
    startAt: row.start_date + 'T00:00:00+08:00', endAt: row.end_date + 'T23:59:59+08:00',
    status, participantCount: members.length,
    completedCount: kms.filter((km) => km >= row.target_km).length,
    clubProgressKm: members.length ? Math.round((total / members.length) * 10) / 10 : 0,
  };
  if (viewerId) {
    const km = challengeKm(row, viewerId);
    result.myKm = Math.round(km * 10) / 10;
    result.myPercent = Math.min(100, Math.round((km / row.target_km) * 100));
    result.myCompleted = km >= row.target_km;
    const left = Math.ceil((new Date(row.end_date + 'T23:59:59+08:00').getTime() - Date.now()) / 86400000);
    result.daysLeft = status === 'active' ? Math.max(0, left) : 0;
  }
  return result;
}

export function notificationView(row) {
  return {
    id: row.id, memberId: row.user_id, type: row.type, title: row.title, body: row.body,
    activityId: row.activity_id || undefined, announcementId: row.announcement_id || undefined,
    challengeId: row.challenge_id || undefined, createdAt: row.created_at, readAt: row.read_at || null,
  };
}

export function overview(clubId) {
  const members = listMembers(clubId);
  const pending = members.filter((m) => m.status === 'pending');
  const active = members.filter((m) => m.status === 'active');
  const weekRows = db.prepare("SELECT user_id, SUM(distance_km) AS km FROM runs WHERE club_id = ? AND date >= ? AND visibility != 'private' GROUP BY user_id").all(clubId, weekStart());
  const weeklyKm = Math.round(weekRows.reduce((sum, row) => sum + Number(row.km), 0) * 10) / 10;
  const month = today().slice(0, 7);
  const monthly = db.prepare("SELECT COALESCE(SUM(distance_km),0) AS km FROM runs WHERE club_id = ? AND date LIKE ? AND visibility != 'private'").get(clubId, month + '%')?.km || 0;
  const activeChallenges = db.prepare('SELECT COUNT(*) AS n FROM challenges WHERE club_id = ? AND ended_at IS NULL').get(clubId)?.n || 0;
  const activities = [];
  pending.slice(0, 3).forEach((m) => activities.push({ id: m.id, type: 'member', title: m.name + ' 申请加入', detail: m.grade + ' · 待审批', time: m.joinedAt }));
  db.prepare("SELECT r.*, u.name AS member_name FROM runs r JOIN users u ON u.id = r.user_id WHERE r.club_id = ? AND r.visibility != 'private' ORDER BY r.created_at DESC LIMIT 3").all(clubId).forEach((r) => {
    activities.push({ id: r.id, type: 'run', title: r.member_name + ' 记录 ' + Number(r.distance_km).toFixed(1) + ' km', detail: r.title || '跑步记录', time: r.created_at });
  });
  db.prepare('SELECT * FROM announcements WHERE club_id = ? ORDER BY created_at DESC LIMIT 2').all(clubId).forEach((a) => {
    activities.push({ id: a.id, type: 'announcement', title: '发布公告：' + a.title, detail: a.author, time: a.created_at });
  });
  activities.sort((a, b) => String(b.time).localeCompare(String(a.time)));
  return {
    stats: {
      pendingMembers: pending.length, activeMembers: active.length, weeklyActive: weekRows.length,
      weeklyKm, monthlyKm: Math.round(Number(monthly) * 10) / 10, activeChallenges,
    },
    pending,
    activities: activities.slice(0, 6),
  };
}
