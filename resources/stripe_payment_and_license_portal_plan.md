# Slack EI — Stripe 支付购买流程与 License 管理后台架构设计方案

> 本文档基于已落地的三版本单一代码库（[product_editions_and_licensing_plan.md](file:///Users/nauhil/Documents/work/code/slack/slack-ei-electron/resources/artifacts/product_editions_and_licensing_plan.md) 与桌面端 [licenseVerifier.ts](file:///Users/nauhil/Documents/work/code/slack/slack-ei-electron/src/main/license/licenseVerifier.ts) 协议），设计完整的 **官网 Stripe 支付闭环 + 授权签发 API + 客户自助后台（`/portal`）+ 内部运营管理台（`/admin`）** 架构方案（当前阶段仅输出设计方案，不修改现有代码）。

---

## 1. 核心商业与授权规则定稿

| 决策维度 | 选定策略 | 工程落地规则 |
| :--- | :--- | :--- |
| **收费与有效期模型** | **买断 + 1 年免费更新维护期**<br>*(Perpetual + 1-Year Updates)* | 一次付费永久拥有购买日及未来 365 天内发布的客户端版本；本地签发的 Ed25519 证书 `expiresAt = null`（已激活版本离线永久可用）。超过 `updates_until` 后发布的新版本激活时提示续购「+1 年更新包」。 |
| **购买与建号方式** | **免注册 Stripe Checkout 极速购买** | 全部采用 Stripe `mode: 'payment'` 单次支付；付款成功后以 Stripe 账单邮箱自动创建/关联客户账号并发码；客户随时通过 **邮箱 OTP / Magic Link** 或 **Google / GitHub OAuth（同邮箱合并）** 登录 `/portal`。 |
| **设备绑定席位** | **严格单码 1 台设备（`max_seats = 1`）** | 同一时刻仅允许绑定 1 个 `machineId`。客户端在线点击 `Deactivate` 立即无损释放席位；网页端 `/portal` 提供**强制解绑**（带防共享频控：如每自然年最多 **3 次**）。 |
| **企业内网离线激活** | **网页自助签发 `SLACKEI1.` 离线凭证** | 客户在 `/portal` 提交桌面端 64 位 `Device ID (machineId)` 与目标版本号，服务端校验维护期并**同步占用这唯一 1 个设备席位**后，用 Ed25519 私钥签发 `SLACKEI1.<payload>.<sig>` 凭证（杜绝“在线绑 1 台 + 离线无限签发”漏洞）。 |
| **升级与续期路径** | **原码平滑补差价升 Pro & 按需续期** | 在 `/portal` 对已有 Key 发起「Basic → Pro 补差价」或「+1 年更新包」单次支付；Webhook 到账后**原地更新原 License Key** 档位与 `updates_until`，无需更换新码。 |
| **桌面端联动回跳** | **Deep Link (`slackei://`) 一键唤醒激活** | 桌面端注册 `slackei://` 协议；支付成功页除展示激活码可复制外，提供 **「Open Slack EI & Activate」** 按钮直接拉起客户端完成在线激活。 |

---

## 2. 系统总体架构与技术栈（独立仓库 `slack-ei-tools` · Next.js 全栈单体）

新建独立仓库 **`slack-ei-tools`**（方便独立绑定 Vercel/Docker 部署与 Stripe Webhook 运维），与现有 Electron 桌面端保持 **100% TypeScript + Drizzle ORM + shadcn/ui 同构**，一套 Web 代码库承载四大模块：

```mermaid
flowchart TB
    subgraph Desktop["Slack EI 桌面客户端 (Electron)"]
        D_UI["LicenseUpgradeDialog / Configuration"]
        D_Proto["slackei://activate Deep Link Handler"]
        D_Guard["Main Process: licenseVerifier (Ed25519 公钥)"]
    end

    subgraph WebApp["Next.js 全栈单体应用 (App Router + TypeScript)"]
        Mkt["官网营销与定价页 (/, /pricing)"]
        Portal["客户自助后台 (/portal/*)"]
        Admin["内部运营管理台 (/admin/*)"]
        API_Checkout["POST /api/checkout/* (创建 Stripe 会话)"]
        API_Webhook["POST /api/webhooks/stripe (幂等发码/升级/吊销)"]
        API_License["POST /api/v1/license/activate & /deactivate<br/>(Ed25519 私钥签发服务)"]
    end

    subgraph Infra["外部基础设施"]
        Stripe["Stripe Checkout + Stripe Tax + Invoices"]
        DB[("PostgreSQL (Supabase / Neon)<br/>Drizzle ORM")]
        Auth["BetterAuth / Auth.js<br/>(Email OTP/Magic Link + Google/GitHub)"]
        Mail["Resend 事务邮件服务"]
    end

    D_UI -->|"1. 打开浏览器购买 (?plan=pro&machine=...)"| Mkt
    Mkt --> API_Checkout --> Stripe
    Stripe -->|"2. checkout.session.completed / charge.refunded"| API_Webhook
    API_Webhook --> DB
    API_Webhook -->|"3. 发送激活码与发票邮件"| Mail
    Stripe -->|"4. 回跳 /checkout/success?session_id=..."| WebApp
    WebApp -->|"5. slackei://activate?key=SEI-..."| D_Proto
    D_Proto --> D_Guard
    D_Guard -->|"6. POST /activate { licenseKey, machineId, appVersion }"| API_License
    API_License --> DB
    Portal --> Auth
    Portal --> DB
    Admin --> DB
```

### 推荐技术栈清单
- **Web 框架**：Next.js 15+ (App Router, Route Handlers, Server Actions) + TypeScript
- **UI 组件库**：Tailwind CSS v4 + `shadcn/ui`（与桌面端视觉语言统一）
- **数据库与 ORM**：PostgreSQL（Supabase 或 Neon Serverless）+ **Drizzle ORM**
- **认证系统**：**BetterAuth**（或 Auth.js v5），启用 Email OTP / Magic Link（免密码）+ Google / GitHub OAuth（开启 Verified Email 自动账号关联）+ Admin Role 守卫
- **支付与税务**：`stripe` 官方 Node SDK（Stripe Checkout `mode: 'payment'` + `automatic_tax` + `invoice_creation`）
- **邮件投递**：**Resend** + React Email（发送购买成功含 Key 邮件、登录验证码邮件、升级/续期确认邮件）
- **密钥安全**：服务端环境变量 `LICENSE_ED25519_PRIVATE_KEY_PEM`（仅存放在 Vercel Encrypted Secrets / Docker Secret，客户端仅内置对应公钥）

---

## 3. 核心业务时序流程

### 3.1 免注册新购 → 自动发码 → 桌面端一键激活闭环

```mermaid
sequenceDiagram
    actor User as 客户
    participant App as Slack EI 客户端
    participant Web as 官网 / Next.js API
    participant Stripe as Stripe Checkout
    participant DB as PostgreSQL

    User->>App: 点击「Upgrade to Basic / Pro」
    App->>Web: 系统浏览器打开 /pricing?edition=pro&mid=<machineIdShort>
    User->>Web: 点击 Buy Pro → POST /api/checkout/create
    Web->>Stripe: stripe.checkout.sessions.create({<br/>mode: 'payment', invoice_creation: { enabled: true },<br/>metadata: { action: 'new_license', edition: 'pro' } })
    Web-->>User: 303 重定向至 Stripe 托管收银台
    User->>Stripe: 输入邮箱、银行卡/Apple Pay/支付宝完成付款

    par Webhook 异步权威履约
        Stripe->>Web: POST /api/webhooks/stripe (checkout.session.completed)
        Web->>DB: 事务：记录 stripe_event_id 防重 → Upsert User(email)<br/>→ 生成唯一 Key (SEI-PRO-XXXX-XXXX-XXXX, updates_until=+1y)<br/>→ 写入 Order 明细
        Web->>User: Resend 发送欢迎邮件（含 License Key + 一键激活链接 + /portal 登录链接）
    and 浏览器同步回跳成功页
        Stripe-->>Web: 跳回 /checkout/success?session_id=cs_live_xxx
        Web->>DB: 按 session_id 查询已生成的 License（若 Webhook 延迟则短轮询/即时兜底履约）
        Web-->>User: 展示激活码 + [一键打开 Slack EI 激活] + [进入客户后台]
    end

    User->>App: 点击「Open Slack EI & Activate」(slackei://activate?key=SEI-PRO-...)
    App->>Web: POST /api/v1/license/activate { licenseKey, machineId, appVersion }
    Web->>DB: 校验 Key 状态=active、版本发布日<=updates_until、占用 1/1 设备席位
    Web-->>App: 返回 Ed25519 签名的 LicenseCertificate (expiresAt: null)
    App->>App: 本地公钥验签 → safeStorage 落盘 → 全局秒级解锁 Pro
```

### 3.2 原码补差价升 Pro & 续购 +1 年更新包流程

1. 客户登录 `/portal`，在已有 License 卡片上点击 **「Upgrade to Pro（补差价 \$X）」** 或 **「Renew +1 Year Updates（\$Y）」**。
2. 服务端校验该 License 归属当前登录用户且未被吊销，调用 `stripe.checkout.sessions.create`：
   - **升 Pro**：使用专门的 `PRICE_UPGRADE_BASIC_TO_PRO`，写入 `metadata: { action: 'upgrade_pro', license_id: lic.id, user_id: user.id }`，锁定 `customer_email`。
   - **续更新期**：使用 `PRICE_RENEW_BASIC_1Y` 或 `PRICE_RENEW_PRO_1Y`，写入 `metadata: { action: 'renew_updates', license_id: lic.id, user_id: user.id }`。
3. Stripe Webhook 收到 `checkout.session.completed` 后在同一数据库事务内更新原 `licenses` 记录：
   - **`upgrade_pro`**：将 `edition` 从 `'basic'` 更新为 `'pro'`，并将 `updates_until` 重置为 `GREATEST(NOW(), updates_until) + INTERVAL '1 year'`（升级同时赠送完整 1 年新维护期）。
   - **`renew_updates`**：将 `updates_until` 更新为 `GREATEST(NOW(), updates_until) + INTERVAL '1 year'`（未到期提前续费自动顺延，已过期续费从购买日起算 1 年）。
4. **客户端生效方式**：客户在桌面端 `Configuration -> Plan & License` 点击一次「重新激活 / 刷新授权」（用原 License Key 重新请求 `/api/v1/license/activate`），服务端即返回 `edition: 'pro'` 的最新 Ed25519 证书覆盖本地缓存。

### 3.3 「买断 + 1 年更新维护期」的版本准入判定逻辑（关键设计）

> [!IMPORTANT]
> **为什么本地证书 `expiresAt` 必须设为 `null`？**
> 客户买断的是永久使用权。一旦某个客户端版本（例如 `v1.2.0`）在他的维护期内成功激活并落盘 `.entitlement.bin`，即使 3 年后他断网、且不再续费更新包，他电脑上的 `v1.2.0` 也**必须永久正常离线验签运行**。

**维护期拦截发生在「服务端签发证书时（`/activate` 与网页生成离线凭证）」**：
1. 后台维护一张轻量 `app_releases` 版本发布表（如 `v1.0.0 -> 2026-12-20`、`v2.0.0 -> 2028-02-01`，可在 CI 发版时调接口自动登记或在 `/admin` 维护）。
2. 当客户端请求 `POST /api/v1/license/activate { licenseKey, machineId, appVersion }` 时：
   - 服务端查询 `app_releases` 获取该 `appVersion` 的 `published_at`（若未登记未知开发版则默认取 `NOW()`）。
   - **判定公式**：
     - 若 `release.published_at <= license.updates_until` → **允许激活**！即使客户是在 3 年后重装系统安装旧版 `v1.2.0`，只要 `v1.2.0` 的发布日早于他的 `updates_until`，依然允许正常激活换机！
     - 若 `release.published_at > license.updates_until` → **拒绝签发**，返回清晰提示：`Your 1-year updates window ended on YYYY-MM-DD. Renew updates in Customer Portal to unlock vX.Y.Z, or continue using vA.B.C perpetually.`

---

## 4. PostgreSQL 数据库表结构设计（Drizzle ORM）

```mermaid
erDiagram
    users ||--o{ licenses : owns
    users ||--o{ orders : places
    licenses ||--o{ license_activations : binds_max_1
    licenses ||--o{ orders : upgraded_or_renewed_by
    licenses ||--o{ license_audit_logs : logs

    users {
        uuid id PK
        text email UK "小写归一化邮箱"
        text name
        text stripe_customer_id UK
        text role "customer | admin"
        timestamptz created_at
    }

    licenses {
        uuid id PK
        uuid user_id FK
        text license_key UK "如 SEI-PRO-8F3K-92MA-7Q1X"
        text key_hash UK "SHA256 索引加速与防时序侧信道"
        text edition "basic | pro"
        text status "active | revoked | suspended"
        int max_seats "固定为 1"
        timestamptz updates_until "免费更新截止时间"
        int manual_unbinds_year "当前自然年网页强制解绑次数"
        int manual_unbinds_reset_year "计数所属年份 如 2026"
        text notes "内部备注/赠品说明"
        timestamptz created_at
        timestamptz updated_at
    }

    license_activations {
        uuid id PK
        uuid license_id FK
        text machine_id "64位 SHA-256 设备指纹"
        text machine_id_short "如 A1B2C3D4-9F8E7D"
        text device_label "客户自定义备注 如 Work MacBook"
        text platform "darwin | win32 | linux"
        text app_version "最近激活版本号"
        text activation_mode "online | offline_token"
        boolean is_active "部分唯一索引确保每个 license 最多 1 条 true"
        timestamptz activated_at
        timestamptz last_seen_at
        timestamptz deactivated_at
        text deactivated_source "client | portal_force | admin"
    }

    orders {
        uuid id PK
        uuid user_id FK
        uuid license_id FK
        text stripe_checkout_session_id UK
        text stripe_payment_intent_id UK
        text stripe_event_id UK "Webhook 幂等防重键"
        text order_type "new_basic | new_pro | upgrade_pro | renew_updates"
        int amount_cents
        text currency
        text status "paid | refunded | disputed"
        text invoice_pdf_url "Stripe Hosted Invoice URL"
        timestamptz created_at
    }

    app_releases {
        text version PK "SemVer 如 1.0.0"
        timestamptz published_at "版本正式发布日期(维护期比对基准)"
        text min_required_edition
        text release_notes
    }

    license_audit_logs {
        uuid id PK
        uuid license_id FK
        text actor_type "system_webhook | client_api | customer_portal | admin"
        text actor_id
        text action "issued | activated | deactivated | force_unbound | offline_signed | upgraded | renewed | revoked"
        jsonb metadata "IP、UA、machineId、旧值->新值"
        timestamptz created_at
    }
```

> [!TIP]
> **单码 1 席位的数据库级强约束**：
> 在 PostgreSQL 中对 `license_activations` 建立**部分唯一索引（Partial Unique Index）**：
> `CREATE UNIQUE INDEX uniq_active_seat_per_license ON license_activations (license_id) WHERE is_active = true;`
> 即使两个并发请求同时携带同一个 License Key 尝试激活两台不同电脑，数据库底层也会原子级拒绝第 2 个请求，彻底杜绝并发超卖席位。

---

## 5. 客户自助查询与管理后台设计（`/portal`）

客户通过邮箱验证码（6 位 OTP / Magic Link）或同邮箱 Google/GitHub 登录后进入简洁专业的自助工作台：

### 5.1 页面信息架构
1. **My Licenses（核心主页 `/portal`）**：
   - 每张 License 卡片清晰展示：
     - **版本徽章**（`BASIC` / `PRO`）与状态（`Active` / `Updates Expired` / `Revoked`）
     - **License Key**（默认掩码 `SEI-PRO-••••-••••-7Q1X`，支持一键显示与复制、以及一键 `Open in Slack EI` Deep Link）
     - **免费更新维护期**：如 `Free Updates until Dec 17, 2027`（到期前 30 天或到期后高亮显示 **「Renew +1Y Updates」** 按钮；若是 Basic 版则常驻 **「Upgrade to Pro」** 补差价按钮）
2. **绑定设备管理区（展开或子卡片）**：
   - **当前席位状态（`0 / 1 Device Bound` 或 `1 / 1 Device Bound`）**：
     - 若已绑定：展示平台图标（macOS / Windows / Linux）、短指纹 `A1B2C3D4-9F8E7D`、可编辑设备备注名（如 *"Office Mac Studio"*）、激活方式（在线 / 离线凭证）、客户端版本 `v1.0.0` 及激活时间。
     - **强制解绑按钮（`Unbind This Device`）**：
       - 弹窗提醒：*“正常换机建议先在旧电脑 Slack EI 的设置页点击 Deactivate（不消耗网页强制解绑次数）。若旧电脑已损坏或重装，可在此强制解绑（本年度剩余强制解绑次数：3 / 3）。”*
       - 确认后将该记录 `is_active = false, deactivated_source = 'portal_force'`，并递增 `manual_unbinds_year`；旧电脑本地已缓存证书仍可离线读旧归档，但重装或升级版本将无法再次通过该码校验。
3. **企业内网离线激活签发器（`Generate Air-Gapped Offline Token` 弹窗）**：
   - 引导步骤：
     1. 在内网电脑打开 `Slack EI -> Configuration -> Plan & License`，复制完整的 64 位 **Device Fingerprint**。
     2. 在网页弹窗粘贴 64 位 `machineId`，选择内网电脑安装的 `Slack EI 版本号`（下拉读取 `app_releases`），填写设备备注。
     3. 点击 **「Bind Seat & Generate Offline Token」**：
        - 若当前已有另一台不同 `machineId` 占用席位，提示先解绑旧设备；若就是当前已绑定的同一台 `machineId`，则允许免费重新生成新凭证（不扣解绑次数）。
        - 服务端占用席位并输出 `SLACKEI1.eyJ2ZXJzaW9uIjox...` 字符串，支持一键复制或下载 `.txt` 文件拷入内网粘贴激活。
4. **Orders & Invoices（订单与发票页 `/portal/billing`）**：
   - 展示历史全部购买、补差价升级、续期订单记录，提供 **「View Stripe Receipt / Download Invoice PDF」** 按钮（直接跳转或代理 Stripe 官方 Hosted Invoice URL，支持客户在付款时或通过 Stripe 补充公司抬头/税号 VAT）。

---

## 6. 内部运营管理后台设计（`/admin`）

通过中间件严格限制 `user.role === 'admin'`（初期可由环境变量 `ADMIN_EMAILS` 白名单双重锁定）：

1. **概览看板（`/admin`）**：总营收、Basic/Pro 销量占比、升级转化率、近 7 天在线/离线激活流水。
2. **客户与 License 检索（`/admin/licenses`）**：
   - 支持按客户邮箱、`License Key`、`machineId`、Stripe Order/PaymentIntent ID 秒级全局搜索。
   - **单码运维操作**：
     - **人工签发 License**：用于大客户对公转账采购、KOL 评测赠码、内测码（可自定义 `edition`、`updates_until` 天数、备注）。
     - **重置网页解绑次数**：客户频繁重装系统耗尽每年 3 次强制解绑额度发邮件求助时，管理员一键清零 `manual_unbinds_year`。
     - **手动冻结 / 吊销 / 恢复**（`suspended` / `revoked` -> `active`）及手动延长 `updates_until`。
3. **客户端版本发布登记（`/admin/releases`）**：
   - 维护 `app_releases`（版本号 `1.1.0` + 发布时间 `published_at`），并提供一个带 Bearer Token 的 CI 接口 `POST /api/admin/releases`，方便 GitHub Actions 打包发版时自动登记版本时间戳。
4. **退款与争议自动化处理（Webhook 联动）**：
   - 当 Stripe 推送 `charge.refunded`（全额退款）或 `charge.dispute.created`（拒付争议）时：
     - 若为新购订单：自动将该 `license.status` 置为 `'revoked'`，释放活跃席位，写入 `license_audit_logs`。
     - 若为「Basic 升 Pro」补差价订单退款：自动将该 License 回退为 `'basic'` 及原 `updates_until`。

---

## 7. 接口契约与桌面端无缝衔接说明

目前已落地的桌面端 [licenseVerifier.ts](file:///Users/nauhil/Documents/work/code/slack/slack-ei-electron/src/main/license/licenseVerifier.ts) 已经预留好了标准接口，服务端完全兼容现有契约：

| 接口路径 | 调用方 | 请求体 | 响应与安全要点 |
| :--- | :--- | :--- | :--- |
| `POST /api/v1/license/activate` | 桌面端主进程 | `{ licenseKey, machineId, appVersion, platform }` | 校验频控（IP + Key 限流防爆破）→ 校验 `status === 'active'` → 校验 `appVersion` 发布日 `<= updates_until` → 同 `machineId` 幂等续签或占用空闲 `1/1` 席位 → 使用 Ed25519 私钥按 `canonicalizeCertificatePayload` 顺序签名返回 `{ ok: true, certificate: { payload, signature } }`（其中 `expiresAt: null`）。 |
| `POST /api/v1/license/deactivate` | 桌面端主进程 | `{ licenseId, machineId }` | 匹配 `license_id` + 当前活跃 `machine_id`，将 `is_active = false, deactivated_source = 'client'`，即时释放席位（不扣减网页强制解绑配额）。 |
| `POST /api/webhooks/stripe` | Stripe 服务器 | Raw Body + `stripe-signature` Header | 强制 `stripe.webhooks.constructEvent` 验签；以 `stripe_event_id` 唯一键保证幂等；处理 `checkout.session.completed`、`charge.refunded`、`charge.dispute.created`。 |

### 未来桌面端仅需补充的 2 个微调点（约 30 行代码）
1. **生产公钥与 API 地址注入**：打包前生成一对正式的 Ed25519 密钥对，私钥存入 Next.js 服务端环境变量，公钥替换 [licenseVerifier.ts](file:///Users/nauhil/Documents/work/code/slack/slack-ei-electron/src/main/license/licenseVerifier.ts#L16-L19) 中的 `DEFAULT_LICENSE_PUBLIC_KEY_PEM`，并将 `SLACK_EI_LICENSE_API_URL` 指向 `https://your-domain.com/api/v1/license`。
2. **Deep Link 一键回跳激活与购买按钮外链**：
   - 在 `electron-builder.yml` 增加 `protocols: [{ name: "Slack EI", schemes: ["slackei"] }]`，在 `src/main/index.ts` 监听 macOS `open-url` 与 Windows/Linux `second-instance` 解析 `slackei://activate?key=SEI-...` 自动调用 `activateLicense(key)`；
   - 在 [license-upgrade-dialog.tsx](file:///Users/nauhil/Documents/work/code/slack/slack-ei-electron/src/renderer/src/components/license-upgrade-dialog.tsx) 的 Basic / Pro 卡片上增加 `Buy Basic` / `Buy Pro` 按钮调用 `shell.openExternal('https://your-domain.com/pricing?edition=pro')`。

---

## 8. 推荐分阶段落地路线图

1. **Phase 1 — 数据库、Ed25519 签发 API 与 Stripe 新购闭环（约 3~4 天）**
   - 初始化独立 Web 仓库（`slack-ei-tools`：Next.js + Drizzle + Postgres + Stripe + Resend）；
   - 打通 Stripe Checkout 新购 Basic/Pro → Webhook 自动建号生成 Key 发邮件 → `/api/v1/license/activate` & `/deactivate` 与现有 Electron 桌面端联调通过。
2. **Phase 2 — 客户自助后台 `/portal`（约 3 天）**
   - 接入 Email OTP / Magic Link + Google/GitHub 登录；
   - 实现 License 列表、1/1 设备展示与年度 3 次强制解绑、内网 `SLACKEI1.` 离线凭证签发器、原码补差价升 Pro、+1 年更新包续购及 Stripe 发票下载。
3. **Phase 3 — 内部运营台 `/admin` 与桌面端 `slackei://` 回跳（约 2 天）**
   - 实现 `/admin` 人工发码、解绑次数重置、`app_releases` 发版时间管理、退款自动吊销，以及桌面端 `slackei://activate` 一键唤醒激活。
