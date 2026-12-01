import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PORT = 9275;
const BASE = process.env.BASE || 'http://127.0.0.1:8098/';
const API = process.env.API || 'http://127.0.0.1:8095/api';
const OUT = 'E:/QPTapp/mobile/shots/production';
const suffix = Date.now().toString().slice(-6);
const USERNAME = 'prod' + suffix;
const NAME = '生产验收' + suffix.slice(-4);
const PASSWORD = 'Test@2026';
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let checks = 0;
let fails = 0;
const check = (label, value, detail = '') => { checks += 1; if (value) console.log('PASS ' + label + (detail ? ' | ' + detail : '')); else { fails += 1; console.log('FAIL ' + label + (detail ? ' | ' + detail : '')); } };

async function targets() {
  for (let i = 0; i < 100; i++) {
    try { const r = await fetch('http://127.0.0.1:' + PORT + '/json/list'); if (r.ok) return await r.json(); } catch {}
    await sleep(200);
  }
  throw new Error('CDP not ready');
}
let ws;
let id = 1; const pending = new Map(); const errors = [];
function send(method, params = {}) { const n = id++; ws.send(JSON.stringify({ id: n, method, params })); return new Promise((res, rej) => pending.set(n, { resolve: res, reject: rej })); }
async function ev(expression) { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.text); return r.result.value; }
async function bodyText() { return (await ev('document.body.innerText')).replace(/\s+/g, ' ').trim(); }
async function waitText(needle, timeout = 15000) {
  const started = Date.now();
  while (Date.now() - started < timeout) { const t = await bodyText(); if (t.includes(needle)) return t; await sleep(350); }
  return await bodyText();
}
async function shot(name) { const s = await send('Page.captureScreenshot', { format: 'png', fromSurface: true }); writeFileSync(OUT + '/' + name + '.png', Buffer.from(s.data, 'base64')); }
async function clickText(label) {
  return await ev(`(() => { const nodes=[...document.querySelectorAll('div,button,a,span')]; const el=nodes.find(n=>n.innerText && n.innerText.trim()=== ${JSON.stringify(label)} && n.getBoundingClientRect().width>0); if(!el) return false; el.click(); return true; })()`);
}
async function setByPlaceholder(placeholder, value) {
  return await ev(`(() => { const el=[...document.querySelectorAll('input,textarea')].find(i=>i.placeholder===${JSON.stringify(placeholder)}); if(!el) return false; const setter=Object.getOwnPropertyDescriptor(el.constructor.prototype,'value')?.set||Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; setter.call(el,${JSON.stringify(value)}); el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true})); return true; })()`);
}
async function api(path, options = {}, token) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (token) headers.Authorization = 'Bearer ' + token;
  const res = await fetch(API + path, { ...options, headers, body: options.body === undefined ? undefined : JSON.stringify(options.body) });
  return { status: res.status, body: await res.json().catch(() => null) };
}

// Production E2E must create its own fixtures on a fresh package database.
const OWNER_ACCOUNT = process.env.OWNER_ACCOUNT || 'owner@qingrun.club';
const OWNER_PASSWORD = process.env.OWNER_PASSWORD || 'Owner@2026';
const ADMIN_ACCOUNT = process.env.ADMIN_ACCOUNT || 'admin@qingrun.club';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Admin@2026';
const owner = await api('/auth/login', { method: 'POST', body: { account: OWNER_ACCOUNT, password: OWNER_PASSWORD, admin: true } });
if (!owner.body?.token) throw new Error('OWNER_LOGIN_FAILED ' + owner.status + ' ' + JSON.stringify(owner.body));
const ownerToken = owner.body.token;
const membership = (owner.body.memberships || []).find((item) => item.status === 'active');
const clubs = await api('/clubs');
const club = (clubs.body || []).find((item) => item.id === membership?.clubId) || (clubs.body || [])[0];
if (!club) throw new Error('NO_CLUB: platform must create or bootstrap a club first');
const CLUB_NAME = club.name;
const pad = (n) => String(n).padStart(2, '0');
const day = (offset) => { const d = new Date(Date.now() + offset * 86400000); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const existingActs = await api('/activities', {}, ownerToken);
if (!(existingActs.body || []).some((item) => item.title === '测试晨跑')) {
  const created = await api('/activities', { method: 'POST', body: { title: '测试晨跑', tag: '轻松跑', date: day(1), startTime: '07:00', meetingArea: '东门', meetingDetail: '树下', distanceKm: 5, durationMin: 40, capacity: 20, coach: '教练', intensity: '轻松', description: '测试活动', preparation: '带水', notes: '安全第一' } }, ownerToken);
  if (created.status !== 201) throw new Error('ACTIVITY_CREATE_FAILED ' + created.status + ' ' + JSON.stringify(created.body));
  const published = await api('/activities/' + created.body.id + '/publish', { method: 'POST', body: {} }, ownerToken);
  if (published.status !== 200) throw new Error('ACTIVITY_PUBLISH_FAILED ' + published.status);
  console.log('FIXTURE activity 测试晨跑 created');
}
const existingChallenges = await api('/challenges', {}, ownerToken);
if (!(existingChallenges.body || []).some((item) => item.status === 'active')) {
  const created = await api('/challenges', { method: 'POST', body: { title: '测试挑战', description: '生产验收挑战', targetKm: 10, startAt: day(0), endAt: day(7) } }, ownerToken);
  if (created.status !== 201) throw new Error('CHALLENGE_CREATE_FAILED ' + created.status + ' ' + JSON.stringify(created.body));
  console.log('FIXTURE active challenge 测试挑战 created');
}
const existingAnnouncements = await api('/announcements', {}, ownerToken);
if (!(existingAnnouncements.body || []).some((item) => item.title === '测试公告')) {
  const created = await api('/announcements', { method: 'POST', body: { title: '测试公告', content: '这是生产验收使用的测试公告正文，用于验证成员端公告列表和详情。', category: 'notice', pinned: true } }, ownerToken);
  if (created.status !== 201) throw new Error('ANNOUNCEMENT_CREATE_FAILED ' + created.status + ' ' + JSON.stringify(created.body));
  console.log('FIXTURE announcement 测试公告 created');
}
console.log('FIXTURE club=' + CLUB_NAME);

const browser = spawn(EDGE, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  '--remote-debugging-port=' + PORT, '--user-data-dir=E:/QPTapp/.edge-cdp-mobile-prod-' + suffix, 'about:blank',
], { stdio: 'ignore' });

const page = (await targets()).find((t) => t.type === 'page');
ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { const h = pending.get(m.id); pending.delete(m.id); m.error ? h.reject(new Error(JSON.stringify(m.error))) : h.resolve(m.result); return; }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value ?? a.description ?? a.type).join(' '));
});
await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Page.navigate', { url: BASE }); await sleep(3500);
let t = await bodyText();
check('登录页加载', t.includes('登录') && t.includes('注册'), t.slice(0, 120));
check('无演示账号入口', !t.includes('演示账号') && !t.includes('填入演示账号'), t.slice(0, 160));
await shot('01-login');

check('切到注册表单', await clickText('注册'), '');
await sleep(800);
t = await bodyText();
check('注册表单加载', t.includes('创建跑者档案'), t.slice(0, 150));
const inputCount = await ev('document.querySelectorAll("input").length');
check('注册字段齐全', inputCount >= 4, 'inputs=' + inputCount);
const setInput = async (index, value) => ev(`(() => { const el=document.querySelectorAll('input')[${index}]; if(!el) return false; const setter=Object.getOwnPropertyDescriptor(el.constructor.prototype,'value')?.set||Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; setter.call(el,${JSON.stringify(value)}); el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true})); return true; })()`);
await setInput(0, NAME);
await setInput(1, USERNAME);
await setInput(2, PASSWORD);
await setInput(3, PASSWORD);
await shot('02-register-filled');
check('提交注册', await clickText('注册并进入'), USERNAME);
t = await waitText('你好，' + NAME, 30000);
check('注册后进入首页', t.includes('你好，' + NAME) && t.includes('我的跑团'), t.slice(0, 180));
await shot('03-home-no-club');

check('打开跑团页', await clickText('跑团'), '');
t = await waitText(CLUB_NAME, 15000);
check('跑团页列出真实社团', t.includes(CLUB_NAME) && t.includes('全部跑团'), t.slice(0, 200));
t = await waitText('申请加入', 15000);
check('可以申请加入', t.includes('申请加入'), '');
check('点击申请加入', await clickText('申请加入'), '');
t = await waitText('入团申请已提交', 15000);
check('进入待审核页', t.includes('入团申请已提交') && t.includes(NAME), t.slice(0, 180));
await shot('04-pending');

const members = await api('/members', {}, ownerToken);
const me = (members.body || []).find((m) => m.username === USERNAME);
check('后台能看到新申请', Boolean(me && me.status === 'pending'), me ? me.status : 'missing');
if (me) {
  const approved = await api('/members/' + me.id, { method: 'PATCH', body: { status: 'active', reviewNote: '生产验收通过' } }, ownerToken);
  check('负责人审批通过', approved.status === 200 && approved.body.status === 'active', String(approved.status));
}
t = await waitText('你好，' + NAME, 20000);
check('审批后自动进入首页', t.includes('你好，' + NAME) && t.includes(CLUB_NAME), t.slice(0, 200));
await shot('05-home-active');
check('首页显示真实跑团', t.includes(CLUB_NAME) && !t.includes('康福外国语'), '');

check('打开记录跑步', await clickText('记录跑步'), '');
t = await waitText('保存记录', 10000);
check('开跑页加载', t.includes('手动补记') || t.includes('保存记录'), t.slice(0, 160));
await setByPlaceholder('距离 km', '1.5');
await setByPlaceholder('时长 分钟', '12');
check('保存跑步记录', await clickText('保存记录'), '');
t = await waitText('已记录 1.5 km', 15000);
check('跑步记录写入成功', t.includes('已记录 1.5 km'), t.slice(0, 160));
await shot('06-run-saved');

check('回到首页', await clickText('首页'), '');
t = await waitText('1.5 本月 km', 10000);
check('首页同步本月跑量', t.includes('1.5 本月 km'), t.slice(0, 160));

check('打开活动列表', await clickText('看活动'), '');
t = await waitText('测试晨跑', 15000);
check('活动列表加载真实活动', t.includes('测试晨跑'), t.slice(0, 180));
check('打开活动详情', await clickText('测试晨跑'), '');
t = await waitText('报名与出勤', 10000);
check('活动详情加载', t.includes('报名与出勤') && t.includes('测试晨跑'), t.slice(0, 180));
check('提交活动报名', await clickText('报名参加'), '');
t = await waitText('报名已提交', 10000);
check('报名进入待确认', t.includes('报名已提交') && t.includes('待确认'), t.slice(0, 180));
await shot('07-activity-pending');

const acts = await api('/activities', {}, ownerToken);
const act = (acts.body || []).find((item) => item.title === '测试晨跑');
const signups = act ? await api('/activities/' + act.id + '/signups', {}, ownerToken) : { body: [] };
const signup = (signups.body || []).find((item) => item.memberName === NAME && item.status === 'pending');
check('后台能看到活动报名', Boolean(signup), signup ? signup.status : 'missing');
if (signup) {
  const reviewed = await api('/signups/' + signup.id + '/review', { method: 'POST', body: { decision: 'approved' } }, ownerToken);
  const consented = await api('/signups/' + signup.id + '/consent', { method: 'POST', body: {} }, ownerToken);
  check('后台确认报名与监护人', reviewed.body?.status === 'approved' && consented.body?.guardianConsent === true, String(reviewed.status));
}
await send('Page.reload'); await sleep(3500);
t = await waitText('已确认', 12000);
check('成员看到报名已确认', t.includes('已确认') && t.includes('测试晨跑'), t.slice(0, 180));
await shot('08-activity-approved');

await send('Page.navigate', { url: BASE }); await sleep(3000);
t = await waitText('你好，' + NAME, 15000);
check('回到首页', t.includes('你好，' + NAME), '');
check('打开成长页', await clickText('成长'), '');
t = await waitText('跑团挑战', 15000);
check('成长页加载挑战入口', t.includes('跑团挑战'), t.slice(0, 160));
check('打开全部挑战', await clickText('全部挑战'), '');
t = await waitText('挑战只累计社团可见', 10000);
check('挑战页显示真实进度', t.includes('挑战只累计社团可见') && /1\.5 \/ [0-9.]+ km/.test(t), t.slice(0, 180));
await shot('09-challenge');

await send('Page.navigate', { url: BASE }); await sleep(3000);
await waitText('你好，' + NAME, 15000);
check('打开跑团页看公告', await clickText('跑团'), '');
t = await waitText('测试公告', 15000);
check('跑团页显示公告', t.includes('测试公告'), t.slice(0, 160));
check('进入全部公告', await clickText('全部公告'), '');
t = await waitText('跑团公告', 12000);
check('公告列表加载', t.includes('跑团公告') && t.includes('测试公告'), t.slice(0, 160));
check('打开公告详情', await clickText('测试公告'), '');
t = await waitText('发布于', 10000);
check('公告详情加载', t.includes('发布于') && t.includes('测试公告'), t.slice(0, 160));
await shot('10-announcement');

await send('Page.navigate', { url: BASE }); await sleep(3000);
await waitText('你好，' + NAME, 15000);
check('打开我的页面', await clickText('我的'), '');
t = await waitText('消息中心', 12000);
check('我的页面显示真实跑团', t.includes(CLUB_NAME), t.slice(0, 160));
check('打开消息中心', await clickText('消息中心'), '');
t = await waitText('报名已确认', 12000);
check('消息中心收到报名结果', t.includes('报名已确认'), t.slice(0, 200));
check('全部标记已读', await clickText('全部已读'), '');
t = await waitText('已全部读完', 10000);
check('消息已读状态更新', t.includes('已全部读完'), t.slice(0, 120));
await shot('11-notifications');

// Public club application: any logged-in member can apply, platform approval promotes the same account.
const applyClubName = '入驻跑团' + suffix;
await send('Page.navigate', { url: BASE }); await sleep(3000);
await waitText('你好，' + NAME, 15000);
await clickText('跑团');
await waitText('全部跑团', 12000);
await shot('12-school-apply-entry');
check('跑团页显示自助入驻入口', (await bodyText()).includes('全国跑团入驻') && (await bodyText()).includes('申请入驻'), (await bodyText()).slice(0, 260));
check('打开入驻申请', await clickText('申请入驻'), '');
t = await waitText('提交入驻申请', 12000);
check('入驻申请表单加载', t.includes('申请入驻') && t.includes('用 @' + USERNAME + ' 这个账号申请'), t.slice(0, 220));
await setByPlaceholder('例如：康福外国语学校长跑社', applyClubName);
await setByPlaceholder('例如：康福外国语学校', '验收中学');
await setByPlaceholder('手机号或微信号，方便平台联系你', '138' + suffix);
await setByPlaceholder('日常怎么跑、大概多少人、一般在哪里活动（选填）', '移动端生产验收提交的入驻申请。');
await shot('13-club-apply-filled');
check('提交入驻申请', await clickText('提交入驻申请'), '');
t = await waitText('入驻申请审核中', 12000);
check('入驻申请进入审核中', t.includes('审核中') && t.includes(applyClubName), t.slice(0, 240));

const platform = await api('/auth/login', { method: 'POST', body: { account: ADMIN_ACCOUNT, password: ADMIN_PASSWORD, admin: true } });
if (!platform.body?.token) throw new Error('PLATFORM_LOGIN_FAILED ' + platform.status);
const platformToken = platform.body.token;
const pendingApps = await api('/platform/club-applications?status=pending', {}, platformToken);
const applyRow = (pendingApps.body || []).find((item) => item.clubName === applyClubName);
check('后台能看到入驻申请', Boolean(applyRow), applyRow ? applyRow.status : 'missing');
const review = applyRow ? await api('/platform/club-applications/' + applyRow.id + '/review', { method: 'POST', body: { decision: 'approve' } }, platformToken) : { status: 0 };
check('平台审核通过入驻申请', review.status === 200 && review.body?.club?.name === applyClubName, JSON.stringify(review.body).slice(0, 200));

await send('Page.navigate', { url: BASE + 'club-apply' }); await sleep(3000);
t = await waitText('入驻申请已通过', 12000);
check('移动端显示入驻已通过', t.includes('入驻申请已通过') && t.includes(applyClubName), t.slice(0, 240));
await shot('14-club-apply-approved');
check('刷新账号状态', await clickText('刷新账号状态'), '');
await waitText('账号状态已刷新', 12000);
await send('Page.navigate', { url: BASE }); await sleep(3000);
t = await waitText('你好，' + NAME, 15000);
check('申请人原账号进入负责人跑团', t.includes(applyClubName) && !t.includes('还没有加入跑团'), t.slice(0, 220));
const ownerLogin = await api('/auth/login', { method: 'POST', body: { account: USERNAME, password: PASSWORD, admin: true } });
check('申请人可用原密码登录负责人后台', ownerLogin.status === 200 && ownerLogin.body?.user?.role === 'owner' && ownerLogin.body?.user?.clubName === applyClubName, JSON.stringify(ownerLogin.body?.user || {}).slice(0, 240));

console.log('USERNAME::' + USERNAME);
console.log('ERRORS::' + JSON.stringify(errors.slice(0, 6)));
console.log('RESULT ' + (checks - fails) + '/' + checks + (fails ? ' FAILED' : ''));
try { await send('Browser.close'); } catch {}
browser.kill();
if (fails) process.exitCode = 1;
