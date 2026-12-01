# 青跑团 QingRun

面向 10–20 岁青少年长跑社团的多社团运营平台：手机端报名、记录与成长；社团后台审批与运营；平台后台开通社团与治理。

## 现在是什么

这已经是可部署的正式版，不再是纯演示原型。

- 手机端：Expo / React Native，一套代码可跑 Android、iOS 和网页（PWA）。
- 社团后台：React + Vite。负责人审批成员、发公告、建活动、看记录、管挑战。
- 平台后台：React + Vite。审核入驻申请、开通社团（可同时创建负责人账号）、查看全部用户与社团可见记录、审计日志。
- 服务端：Node.js 22 + 内置 `node:sqlite`，数据持久化在 SQLite；密码 scrypt 哈希，登录使用服务端会话令牌。
- HTTPS：正式包内置 Caddy，可自动申请 Let's Encrypt 证书。

公开注册和公开入驻都已开放：学生注册账号后浏览社团、提交加入申请，由社团负责人审批；想自己开团的人可以直接在手机端提交入驻申请，平台审核通过后自动开通社团，并把申请人现有账号升级为负责人。负责人可在 https://admin.rununion.club 外网登录。私密跑步记录只留在成员与社团一侧，不进入平台统计。

## 目录

```
mobile/     手机端（Expo / React Native / PWA）
admin/      社团后台 + 平台总后台（React + Vite）
server/     生产 API（Node.js + SQLite）
mock-api/   旧演示 API，仅保留作历史参考，不用于正式环境
docs/       功能手册、部署与验收文档
releases/   Windows 正式包（本地生成，不提交到仓库）
```

## 本地开发

需要 Node.js 22.5 或更高版本。

### 1. 启动 API

```bash
cd server
npm start
```

默认监听 `http://127.0.0.1:8090`，数据库在 `server/data/qingrun.db`。

首次启动会创建平台管理员、社团负责人和第一个社团，随机密码写入 `data/initial-accounts.txt`。测试时可显式指定密码：

```bash
BOOTSTRAP_ADMIN_PASSWORD=Admin@2026 \
BOOTSTRAP_OWNER_PASSWORD=Owner@2026 \
npm start
```

常用环境变量：`PORT`、`HOST`、`DB_PATH`、`INITIAL_CREDENTIALS_FILE`、`BOOTSTRAP_ADMIN_EMAIL`、`BOOTSTRAP_OWNER_EMAIL`、`BOOTSTRAP_CLUB_NAME`。

### 2. 启动管理后台

```bash
cd admin
npm install
VITE_ACTIVITY_API=http://127.0.0.1:8090/api npm run dev
```

打开终端输出的地址。社团负责人和平台管理员都从同一个登录页进入，按账号角色跳转。

### 3. 启动手机端

```bash
cd mobile
npm install
EXPO_PUBLIC_ACTIVITY_API=http://127.0.0.1:8090/api npm run web:deploy
```

`web:deploy` 生成 `mobile/dist` 的静态 PWA。也可以用 `npx expo start` 在模拟器或真机调试。

## 账号与权限

没有固定演示账号。账号来自三条路径：

- 平台管理员和第一个社团负责人：首次启动自动创建，密码见 `data/initial-accounts.txt`。
- 学生：手机端公开注册，提交加入社团申请。
- 新社团负责人：手机端「跑团 → 申请入驻」，平台审核通过后原账号升级为负责人，沿用原密码；平台也可以在后台直接新增社团并生成一次性初始密码。

后台右上角「修改密码」可修改当前账号密码；修改后其他设备上的登录会退出。

权限边界：

- 社团负责人只能看自己社团的成员、活动、公告、挑战和社团可见记录。
- 平台管理员能看社团、全部用户和社团可见记录；看不到私密记录。
- 成员只能看自己社团的内容；私密记录仅本人可见。

## 主要流程

- 注册 → 浏览社团 → 申请加入 → 负责人审批 → 进入社团。
- 负责人发布活动 → 成员报名（待确认）→ 负责人审核并确认监护人同意 → 成员看到集合点 → 活动结束签到。
- 成员记录跑步 → 首页、成长页和挑战进度同步；可选社团可见或私密。
- 负责人发公告 / 建挑战 → 成员收到站内消息。
- 公开入驻：用户提交申请 → 平台审核通过 → 自动开通社团并升级申请人账号 → 申请人用原密码登录后台运营。

## 测试

服务端冒烟测试（需要已启动的 API）：

```bash
SMOKE_BASE=http://127.0.0.1:8090/api node server/smoke.mjs
```

浏览器端到端脚本：

```bash
cd admin && ADMIN_BASE=http://127.0.0.1:5174 API_BASE=http://127.0.0.1:8090/api node verify-production.mjs
cd mobile && BASE=http://127.0.0.1:8098/ API=http://127.0.0.1:8090/api node verify-production.mjs
```

脚本会创建测试账号和测试社团，请在测试库运行，不要对正式库执行。

## 正式部署（Windows）

使用 `releases/qingrun-full-v0.4.0.zip`（首次安装）或 `releases/qingrun-update-v0.4.0.zip`（从 v0.3 升级）。包内包含手机端、后台、API、Caddy、启动停止脚本和备份脚本。

1. 解压到服务器目录，例如 `C:\Qingrun`。
2. 编辑 `config.env`：手机域名、后台域名、证书邮箱、初始平台管理员和社团信息。
3. 以管理员身份运行 `start.bat`。
4. 打开 `data/initial-accounts.txt` 保存初始密码。
5. 手机访问 `https://你的域名`；后台访问 `https://admin.你的域名`，本机备用 `http://127.0.0.1:8081`。
6. 运行 `install-backup-task.bat` 创建每天 02:30 的自动备份。

详细说明见包内 `README.txt` 和 `docs/22-正式版部署与运维.md`。

## 当前边界

- 手机端是 PWA，不是 APK，也不上应用商店。
- 暂不做短信/邮箱验证码、真实推送、地图轨迹、健康数据接入、支付。
- 平台端举报处理、内容下架、账号暂停仍是占位，界面会提示下一版开放。
- 公开运营前需要准备隐私政策、监护人知情同意，并按实际情况完成 ICP 备案。

## 文档

- `docs/23-青跑团正式版使用手册-v0.4.md`
- `docs/22-正式版部署与运维.md`
- `docs/21-青跑团功能手册-v0.1.md`（早期原型版，仅作历史参考）
- `docs/` 下的验收记录与历史版本说明
