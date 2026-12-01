import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PORT = 9274;
const ADMIN = process.env.ADMIN_BASE || 'http://127.0.0.1:5174';
const API = process.env.API_BASE || 'http://127.0.0.1:8095/api';
const OWNER_PASSWORD = process.env.OWNER_PASSWORD || 'Owner@2026';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Admin@2026';
const OUT = 'E:/QPTapp/admin/shots/production';
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const checks = [];
const consoleErrors = [];
function check(name, pass, detail = '') {
  checks.push({ name, pass: Boolean(pass), detail });
  console.log((pass ? 'PASS ' : 'FAIL ') + name + (detail ? ' | ' + detail : ''));
}
async function api(path, options = {}) {
  const response = await fetch(API + path, options);
  const text = await response.text();
  let body = null;
  try { body = JSON.parse(text); } catch { body = text; }
  return { status: response.status, body };
}
async function apiLogin(account, password) {
  const result = await api('/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ account, password, admin: true }) });
  if (result.status !== 200) throw new Error('API login failed ' + account + ': ' + JSON.stringify(result.body));
  return result.body.token;
}
function auth(token) { return { Authorization: 'Bearer ' + token }; }

const ownerLogin = await api('/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ account: 'owner@qingrun.club', password: OWNER_PASSWORD, admin: true }) });
check('owner API 登录', ownerLogin.status === 200, JSON.stringify(ownerLogin.body).slice(0, 160));
const ownerToken = ownerLogin.body.token;
const ownerMe = await api('/auth/me', { headers: auth(ownerToken) });
const ownerClub = ownerMe.body?.user?.clubName || '青跑团';
let membersBefore = await api('/members', { headers: auth(ownerToken) });
let pending = (membersBefore.body || []).filter((member) => member.status === 'pending');
if (pending.length === 0) {
  const clubs = await api('/clubs');
  const club = (clubs.body || [])[0];
  const uniq = 'e2e' + Date.now().toString().slice(-7);
  const reg = await api('/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: '待审批同学', username: uniq, password: 'Test@2026', grade: '高一' }) });
  check('公开注册新账号', reg.status === 201 || reg.status === 200, JSON.stringify(reg.body).slice(0, 180));
  const join = await api('/clubs/' + club.id + '/join', { method: 'POST', headers: { ...auth(reg.body.token), 'Content-Type': 'application/json' }, body: JSON.stringify({ note: '想加入一起跑步' }) });
  check('申请加入社团', join.status === 200, JSON.stringify(join.body).slice(0, 180));
  membersBefore = await api('/members', { headers: auth(ownerToken) });
  pending = (membersBefore.body || []).filter((member) => member.status === 'pending');
}
const health = await api('/health');
check('测试库有 1 个待审批成员', pending.length === 1, 'pending=' + pending.map((m) => m.name).join(','));
const pendingName = pending[0]?.name || '';
const stamp = Date.now().toString().slice(-6);

async function createApplicant(label, suffix) {
  const username = 'ap' + stamp + suffix;
  const reg = await api('/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: '入驻申请人' + suffix, username, password: 'Test@2026', grade: '高一' }) });
  if (!reg.body?.user?.id) throw new Error('applicant register failed: ' + JSON.stringify(reg.body));
  const club = ((await api('/clubs')).body || [])[0];
  await api('/clubs/' + club.id + '/join', { method: 'POST', headers: { ...auth(reg.body.token), 'Content-Type': 'application/json' }, body: JSON.stringify({ note: '申请入驻验收' }) });
  const approvedMember = await api('/members/' + reg.body.user.id, { method: 'PATCH', headers: { ...auth(ownerToken), 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'active' }) });
  const clubName = '入驻' + label + stamp;
  const application = await api('/club-applications', { method: 'POST', headers: { ...auth(reg.body.token), 'Content-Type': 'application/json' }, body: JSON.stringify({ clubName, school: '验收中学', province: '北京', city: '北京', kind: 'school', description: '浏览器验收入驻申请', contact: '138' + stamp }) });
  return { token: reg.body.token, userId: reg.body.user.id, username, clubName, applicationId: application.body?.application?.id, memberStatus: approvedMember.status, applicationStatus: application.status, applicationBody: application.body };
}

const applicantA = await createApplicant('A', '1');
const applicantB = await createApplicant('B', '2');
check('创建入驻申请 A', applicantA.applicationStatus === 201, applicantA.applicationBody?.application?.clubName || '');
check('创建入驻申请 B', applicantB.applicationStatus === 201, applicantB.applicationBody?.application?.clubName || '');

const browser = spawn(EDGE, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  '--remote-debugging-port=' + PORT,
  '--user-data-dir=E:/QPTapp/.edge-cdp-prod-admin',
  'about:blank',
], { stdio: 'ignore' });
async function getTargets() {
  for (let i = 0; i < 80; i++) {
    try {
      const response = await fetch('http://127.0.0.1:' + PORT + '/json/list');
      if (response.ok) return await response.json();
    } catch {}
    await sleep(200);
  }
  throw new Error('CDP not ready');
}
const targets = await getTargets();
const page = targets.find((target) => target.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve);
  ws.addEventListener('error', reject);
});
let nextId = 1;
const pendingCalls = new Map();
ws.addEventListener('message', (event) => {
  const message = JSON.parse(event.data);
  if (message.id && pendingCalls.has(message.id)) {
    const handler = pendingCalls.get(message.id);
    pendingCalls.delete(message.id);
    message.error ? handler.reject(new Error(JSON.stringify(message.error))) : handler.resolve(message.result);
    return;
  }
  if (message.method === 'Runtime.exceptionThrown') {
    consoleErrors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
  }
  if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
    consoleErrors.push(message.params.args.map((arg) => arg.value ?? arg.description ?? arg.type).join(' '));
  }
});
function send(method, params = {}) {
  const id = nextId++;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => pendingCalls.set(id, { resolve, reject }));
}
async function evaluate(expression) {
  const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text + ' ' + (result.exceptionDetails.exception?.description || ''));
  return result.result.value;
}
const bodyText = async () => (await evaluate('document.body.innerText')).replace(/\s+/g, ' ').trim();
async function waitForText(text, timeout = 12000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if ((await bodyText()).includes(text)) return true;
    await sleep(250);
  }
  return false;
}
async function navigate(url) {
  await send('Page.navigate', { url });
  await sleep(1000);
}
async function screenshot(name) {
  const shot = await send('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false });
  writeFileSync(OUT + '/' + name + '.png', Buffer.from(shot.data, 'base64'));
}
const setInput = (selector, value) => evaluate('(() => { const el=document.querySelector(' + JSON.stringify(selector) + '); if(!el) return {ok:false}; const setter=Object.getOwnPropertyDescriptor(el.constructor.prototype,"value")?.set||Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,"value").set; setter.call(el,' + JSON.stringify(value) + '); el.dispatchEvent(new Event("input",{bubbles:true})); el.dispatchEvent(new Event("change",{bubbles:true})); return {ok:true,value:el.value}; })()');
const clickButton = (text) => evaluate('(() => { const el=[...document.querySelectorAll("button")].find((node)=>node.innerText.trim()===' + JSON.stringify(text) + '); if(!el) return false; el.click(); return true; })()');
const clickTab = (text) => evaluate('(() => { const el=[...document.querySelectorAll("button")].find((node)=>node.innerText.trim().startsWith(' + JSON.stringify(text) + ')); if(!el) return false; el.click(); return true; })()');
const clickRowButton = (rowText, buttonText) => evaluate('(() => { const row=[...document.querySelectorAll("tr")].find((node)=>node.innerText.includes(' + JSON.stringify(rowText) + ')); if(!row) return false; const button=[...row.querySelectorAll("button")].find((node)=>node.innerText.trim()===' + JSON.stringify(buttonText) + '); if(!button) return false; button.click(); return true; })()');
const clearSession = () => evaluate("localStorage.removeItem('qingrun.admin.token.v1'); localStorage.removeItem('qingrun.admin.session.v1');");

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });

async function login(account, password, expected) {
  await navigate(ADMIN + '/login');
  await clearSession();
  await navigate(ADMIN + '/login');
  const loaded = await waitForText('登录管理后台', 12000);
  check('登录页加载 ' + account, loaded, (await bodyText()).slice(0, 80));
  await setInput('#login-email', account);
  await setInput('#login-password', password);
  await evaluate('document.querySelector(".login-form button[type=submit]").click()');
  const ok = await waitForText(expected, 15000);
  if (!ok) console.log('LOGIN BODY ' + (await bodyText()).slice(0, 600));
  return ok;
}

const loginBodyBefore = await (async () => { await navigate(ADMIN + '/login'); await clearSession(); await navigate(ADMIN + '/login'); await waitForText('登录管理后台', 12000); return bodyText(); })();
check('登录页无演示账号卡片', !/demo|演示账号|Qingrun-Dev|admin@qingrun\.local|ops@qingrun\.local/i.test(loginBodyBefore), loginBodyBefore.slice(0, 160));

check('owner 后台登录', await login('owner@qingrun.club', OWNER_PASSWORD, '今天，社团还好吗？'), (await bodyText()).slice(0, 140));
const dash = await bodyText();
check('社团后台无演示标识', !dash.includes('示例数据') && !dash.includes('重置演示数据') && !dash.includes('空白数据'), dash.slice(0, 200));
check('社团后台显示真实社团名', dash.includes(ownerClub), dash.slice(0, 220));
check('概览显示待审批成员', pendingName.length > 0 && dash.includes(pendingName), 'pending=' + pendingName + ' | ' + dash.slice(0, 220));
check('概览统计为真实待审批 1 人', /待审批成员|待审批[\s\S]{0,40}1 人/.test(dash), dash.slice(0, 300));
await screenshot('01-owner-dashboard-pending');

const approvedByUi = await clickButton('通过');
check('点击通过按钮', approvedByUi);
check('审批后待审批清空', await waitForText('没有待审批的申请', 10000), (await bodyText()).slice(0, 240));
const membersAfter = await api('/members', { headers: auth(ownerToken) });
const approved = (membersAfter.body || []).find((member) => member.name === pendingName);
check('API 确认成员已通过', approved?.status === 'active', 'status=' + approved?.status);
await screenshot('02-owner-dashboard-approved');

await navigate(ADMIN + '/members');
await sleep(1300);
const membersBody = await bodyText();
check('成员页加载真实成员', membersBody.includes('演示同学') === false && membersBody.includes('在团'), membersBody.slice(0, 260));
check('成员页包含已通过成员', pendingName.length > 0 && membersBody.includes(pendingName), pendingName);

await navigate(ADMIN + '/invites');
await sleep(1200);
const inviteBefore = await bodyText();
const opened = await clickButton('生成邀请码');
await sleep(500);
check('邀请码弹窗打开', opened && (await bodyText()).includes('生成邀请码'), (await bodyText()).slice(-200));
const generated = await clickButton('生成');
await sleep(1500);
const inviteAfter = await bodyText();
check('生成邀请码成功', generated && /QR-[0-9A-F]{6}/.test(inviteAfter), inviteAfter.slice(-300));
await screenshot('03-owner-invites');

for (const [name, path, expected] of [
  ['公告', '/announcements', '公告'],
  ['活动', '/activities', '活动'],
  ['挑战', '/challenges', '挑战'],
  ['记录与导出', '/records', '记录'],
]) {
  await navigate(ADMIN + path);
  await sleep(1400);
  const text = await bodyText();
  check(name + '页正常加载真实数据', text.includes(expected) && text.length > 120 && !/示例数据|空白数据/.test(text), text.slice(0, 160));
}
await screenshot('04-owner-records');

check('平台后台登录', await login('admin@qingrun.club', ADMIN_PASSWORD, '全国社团，今天在发生什么？'), (await bodyText()).slice(0, 140));
const platformBody = await bodyText();
check('平台总览显示真实社团数', platformBody.includes(ownerClub) || /入驻社团[\s\S]{0,80}[1-9]/.test(platformBody), platformBody.slice(0, 320));
check('平台总览不再自称空状态', !platformBody.includes('当前为空状态'), platformBody.slice(0, 320));
check('平台总览显示待审核入驻', platformBody.includes('待审核入驻') && (platformBody.includes(applicantA.clubName) || platformBody.includes(applicantB.clubName)), platformBody.slice(0, 500));
await screenshot('05-platform-overview');

await navigate(ADMIN + '/platform/applications');
await sleep(1400);
const applicationPageBody = await bodyText();
check('入驻申请页加载', applicationPageBody.includes('入驻申请') && applicationPageBody.includes('份申请待审核'), applicationPageBody.slice(0, 200));
check('平台能看到待审核入驻申请', applicationPageBody.includes(applicantA.clubName) && applicationPageBody.includes(applicantB.clubName), applicationPageBody.slice(0, 400));
await screenshot('05b-platform-applications');

check('通过申请弹窗打开', (await clickRowButton(applicantA.clubName, '通过')) && await waitForText('通过这份入驻申请', 6000), (await bodyText()).slice(-260));
check('通过弹窗显示申请人', (await bodyText()).includes('入驻申请人1'), (await bodyText()).slice(-300));
await clickButton('通过并开通社团');
check('入驻申请开通成功并显示结果', await waitForText('社团已开通', 10000), (await bodyText()).slice(-400));
await screenshot('05c-platform-application-approved');
await clickButton('知道了');
await sleep(1300);
check('已通过申请移出待审核', !(await bodyText()).includes(applicantA.clubName), (await bodyText()).slice(0, 300));
const applicantAMe = await api('/auth/me', { headers: auth(applicantA.token) });
check('申请人原账号升级为负责人', applicantAMe.body?.user?.role === 'owner' && applicantAMe.body?.user?.clubName === applicantA.clubName, JSON.stringify(applicantAMe.body?.user || {}).slice(0, 260));

check('退回申请弹窗打开', (await clickRowButton(applicantB.clubName, '退回')) && await waitForText('退回入驻申请', 6000), (await bodyText()).slice(-240));
await setInput('#review-note', '请补充指导老师和场地说明。');
await clickButton('确认退回');
check('退回申请成功提示', await waitForText('已退回申请', 8000), (await bodyText()).slice(-260));
await sleep(1200);
check('已退回申请移出待审核', !(await bodyText()).includes(applicantB.clubName), (await bodyText()).slice(0, 300));
await clickTab('已退回');
await sleep(1200);
const rejectedBody = await bodyText();
check('已退回筛选显示申请与原因', rejectedBody.includes(applicantB.clubName) && rejectedBody.includes('请补充指导老师'), rejectedBody.slice(0, 400));
await screenshot('05d-platform-application-rejected');

await navigate(ADMIN + '/platform/clubs');
await sleep(1200);
const clubsBody = await bodyText();
check('平台社团列表含真实社团', clubsBody.includes(ownerClub), clubsBody.slice(0, 300));
await screenshot('06-platform-clubs');

const newClubName = '验收社团' + stamp;
const newOwnerEmail = 'owner' + stamp + '@example.com';
check('新增社团弹窗打开', (await clickButton('新增社团')) && await waitForText('负责人邮箱', 6000), (await bodyText()).slice(-260));
await setInput('#club-name', newClubName);
await setInput('#club-school', '验收中学');
await setInput('#club-owner', '验收负责人');
await setInput('#club-email', newOwnerEmail);
await setInput('#club-description', '多社团开通验收');
await clickButton('开通社团');
check('社团开通成功并显示一次性密码', await waitForText('社团已开通', 10000), (await bodyText()).slice(-420));
const createdBody = await bodyText();
const ownerPassword = (createdBody.match(/Qr-[0-9a-f]{12}/) || [])[0] || '';
check('一次性密码已生成', Boolean(ownerPassword), ownerPassword);
await screenshot('06b-platform-club-created');
await clickButton('我已保存');
await sleep(1200);
check('新社团出现在平台列表', (await bodyText()).includes(newClubName), (await bodyText()).slice(0, 320));
const newOwnerLogin = await api('/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ account: newOwnerEmail, password: ownerPassword, admin: true }) });
check('新社团负责人可登录后台', newOwnerLogin.status === 200 && newOwnerLogin.body?.user?.role === 'owner' && newOwnerLogin.body?.user?.clubName === newClubName, JSON.stringify(newOwnerLogin.body).slice(0, 260));

await navigate(ADMIN + '/platform/users');
await sleep(1200);
const usersBody = await bodyText();
check('平台用户列表含注册用户', usersBody.includes(pendingName), usersBody.slice(0, 300));
await screenshot('07-platform-users');

await navigate(ADMIN + '/platform/records');
await sleep(1200);
const recordsBody = await bodyText();
check('平台记录页加载', recordsBody.length > 100 && !recordsBody.includes('示例数据'), recordsBody.slice(0, 240));
await screenshot('08-platform-records');

await navigate(ADMIN + '/platform/system');
await sleep(1200);
const systemBody = await bodyText();
check('平台系统页加载审计日志', /审计|操作|日志/.test(systemBody) && systemBody.length > 100, systemBody.slice(0, 260));
await screenshot('09-platform-system');

check('无前端异常', consoleErrors.length === 0, consoleErrors.join(' | ').slice(0, 400));
const errorsBeforePassword = consoleErrors.length;

const newAdminPassword = 'Changed@' + stamp;
check('修改密码弹窗打开', (await clickButton('修改密码')) && await waitForText('保存新密码', 6000), (await bodyText()).slice(-240));
await setInput('#password-current', ADMIN_PASSWORD);
await setInput('#password-new', newAdminPassword);
await setInput('#password-confirm', newAdminPassword);
await clickButton('保存新密码');
check('修改密码成功提示', await waitForText('密码已更新', 8000), (await bodyText()).slice(-260));
await screenshot('10-password-changed');
const changedLogin = await api('/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ account: 'admin@qingrun.club', password: newAdminPassword, admin: true }) });
check('新密码可登录平台后台', changedLogin.status === 200 && changedLogin.body?.user?.role === 'platform', JSON.stringify(changedLogin.body).slice(0, 200));
const revert = await api('/auth/password', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + changedLogin.body.token }, body: JSON.stringify({ currentPassword: newAdminPassword, newPassword: ADMIN_PASSWORD }) });
check('平台密码已恢复测试默认值', revert.status === 200, JSON.stringify(revert.body).slice(0, 160));

const passwordErrors = consoleErrors.slice(errorsBeforePassword);
check('修改密码后仅出现预期的登录失效提示', passwordErrors.every((item) => item.includes('ApiError: 请先登录。')), passwordErrors.join(' | ').slice(0, 400));

const passed = checks.filter((item) => item.pass).length;
console.log('\nRESULT ' + passed + '/' + checks.length);
writeFileSync(OUT + '/result.json', JSON.stringify({ checks, consoleErrors, health: health.body }, null, 2));
browser.kill();
ws.close();
process.exit(passed === checks.length ? 0 : 1);
