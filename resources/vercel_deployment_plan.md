# `slack-ei-tools` 部署到 Vercel 完整准备方案（预发布 / 全流程联调版）

本方案基于已确认的架构选型定制：
- **部署环境与域名**：Vercel 默认 `*.vercel.app` 生产分支域名（预发布联调）
- **云端数据库**：Vercel Marketplace 集成 **Neon Postgres**（自带连接池与免费额度）
- **支付链路**：**Stripe Test 模式**（从零注册并通过脚本一键初始化 5 个价格）
- **邮件与登录**：仅启用邮箱 **OTP / Magic Link**，使用 **Resend** 测试发件人 `onboarding@resend.dev`
- **许可证签名与桌面端联调**：生成一套**测试专用 Ed25519 密钥对**，桌面端通过环境变量覆盖公钥联调

---

## 一、整体准备与部署依赖顺序

由于 Vercel 域名、Stripe Webhook 地址与环境变量之间存在先后依赖，建议严格按以下 6 步推进：

```mermaid
flowchart TD
    S1["1. 生成测试 Ed25519 密钥对\n& 推送最新代码到 GitHub"] --> S2["2. 注册 Resend 获取 API Key\n确认注册邮箱地址"]
    S2 --> S3["3. 注册 Stripe 开启 Test 模式\n一键创建 5 个测试 Price ID"]
    S3 --> S4["4. Vercel 导入 GitHub 仓库\n并在 Storage 绑定 Neon Postgres"]
    S4 --> S5["5. 填入 Vercel 环境变量完成首次部署\n配置 Stripe Webhook 并回填 whsec_"]
    S5 --> S6["6. 初始化云端数据库表结构与 Seed\n桌面端 slack-ei-electron 端到端联调"]
```

---

## 二、已提前完成的代码预加固

为确保项目在 Vercel Serverless + Neon + Resend 组合下稳定运行，已在仓库中完成以下 4 项适配（部署前记得提交并 `git push` 到 `origin/main`）：

1. **Serverless 数据库连接池限流**（[index.ts](file:///Users/nauhil/Documents/work/code/slack/slack-ei-tools/src/db/index.ts#L9-L24)）：检测到 `process.env.VERCEL` 时自动将单实例 `pg.Pool` 上限从 `10` 收敛为 `2` 并缩短空闲回收时间，防止高并发冷启动耗尽 Neon 免费版连接数。
2. **Resend 发信错误显式抛出**（[email.ts](file:///Users/nauhil/Documents/work/code/slack/slack-ei-tools/src/lib/email.ts#L86-L96)）：检查 Resend SDK 返回的 `{ error }`，避免测试收件邮箱写错时接口静默返回 `200 OK` 却收不到验证码。
3. **支持读取 `.env.local`**（[drizzle.config.ts](file:///Users/nauhil/Documents/work/code/slack/slack-ei-tools/drizzle.config.ts#L1-L4)、[seed.ts](file:///Users/nauhil/Documents/work/code/slack/slack-ei-tools/src/db/seed.ts#L1-L4)）：兼容 `vercel env pull .env.local`，本地执行 `npm run db:push` / `npm run db:seed` 可直接连上云端 Neon 数据库。
4. **Stripe 5 个测试价格一键初始化脚本**（[setup-stripe-test.ts](file:///Users/nauhil/Documents/work/code/slack/slack-ei-tools/scripts/setup-stripe-test.ts)、[package.json](file:///Users/nauhil/Documents/work/code/slack/slack-ei-tools/package.json#L17)）：新增 `npm run stripe:setup-test`，幂等创建全部 5 个商品与一次性美元价格并输出环境变量。

---

## 三、部署前分步准备清单

### 第 1 步：生成测试专用 Ed25519 密钥对

在本地终端执行：

```bash
npm run keys:generate
```

终端会输出两部分内容，请妥善保存：
1. **`LICENSE_ED25519_PRIVATE_KEY_PEM="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----"`**：稍后粘贴到 Vercel 环境变量（单行带 `\n` 转义）。
2. **`-----BEGIN PUBLIC KEY----- ... -----END PUBLIC KEY-----`**：稍后本地启动 `slack-ei-electron` 联调时传给 `SLACK_EI_LICENSE_PUBLIC_KEY`。

---

### 第 2 步：注册 Resend（免域名测试发信）

1. 前往 https://resend.com 使用**你自己的常用邮箱**（假设为 `you@example.com`）注册账号。
2. 进入 **API Keys → Create API Key**，权限选 `Sending access`，复制生成的 `re_...` 密钥作为 `RESEND_API_KEY`。
3. 预发布阶段无需添加域名，直接将发件人环境变量设为：
   ```ini
   EMAIL_FROM="Slack EI <onboarding@resend.dev>"
   ```

> [!IMPORTANT]
> Resend 的免验证发件人 `onboarding@resend.dev` **只能把邮件发给你注册 Resend 账号时使用的那个邮箱**（`you@example.com`）。因此预发布测试期间：
> - Stripe 结账页填写的付款邮箱必须是 `you@example.com`
> - Customer Portal 登录输入的邮箱必须是 `you@example.com`
> - `ADMIN_EMAILS` 环境变量也填 `you@example.com`

---

### 第 3 步：从零初始化 Stripe Test 模式与 5 个 Price ID

1. 前往 https://dashboard.stripe.com/register 注册 Stripe 账号。
   - **无需激活商户资质或绑定银行卡**，注册后默认即处于 **Test mode（测试模式 / Sandbox）**（确认右上角显示 `Test mode` 或 `Sandbox`）。
2. 进入 **Developers → API keys**，复制 **Secret key**（以 `sk_test_` 开头）。
3. 将 `STRIPE_SECRET_KEY="sk_test_..."` 填入本地 [.env.local](file:///Users/nauhil/Documents/work/code/slack/slack-ei-tools/.env.local)，在本地终端运行一键初始化脚本：
   ```bash
   npm run stripe:setup-test
   ```
4. 脚本会自动在你的 Stripe Test 模式下创建以下 5 个一次性（One-time）商品价格，并打印出对应的环境变量供复制：

| 环境变量名 | 用途 | 测试金额（USD） |
| :--- | :--- | :--- |
| `STRIPE_PRICE_BASIC` | 新购 Basic 永久授权 | \$29.00 |
| `STRIPE_PRICE_PRO` | 新购 Pro 永久授权 | \$79.00 |
| `STRIPE_PRICE_UPGRADE_BASIC_TO_PRO` | Basic 原地升级 Pro（含 +1 年更新） | \$50.00 |
| `STRIPE_PRICE_RENEW_BASIC_1Y` | Basic 续购 +1 年免费更新 | \$15.00 |
| `STRIPE_PRICE_RENEW_PRO_1Y` | Pro 续购 +1 年免费更新 | \$39.00 |

> [!TIP]
> 预发布阶段请保持 `STRIPE_AUTOMATIC_TAX="false"`。若设为 `"true"` 但未在 Stripe 后台配置税务注册地地址，`stripe.checkout.sessions.create` 会直接报错。

---

### 第 4 步：在 Vercel 导入项目并绑定 Neon Postgres

1. 确保本地最新修改已推送到 GitHub（`https://github.com/slackei/slack-ei-tools.git` 的 `main` 分支）。
2. 登录 https://vercel.com → **Add New... → Project** → 导入 `slackei/slack-ei-tools`（Framework Preset 保持 `Next.js` 默认即可，先可跳过环境变量或直接部署/稍后绑定）。
3. 进入该 Vercel 项目的 **Storage** 标签页 → **Connect Store / Create Database** → 选择 **Neon（Serverless Postgres）**：
   - 选择免费套餐（Free Tier），Region 建议与 Vercel Function 默认区域一致（通常为 `iad1` / US East，或离你较近的 `sin1` Singapore）。
   - 连接后，Vercel 会自动向项目的 `Production` / `Preview` / `Development` 环境注入 `DATABASE_URL`（默认即为带 `-pooler` 的连接池地址并含 `?sslmode=require`）。

---

### 第 5 步：配置 Vercel 环境变量与 Stripe 线上 Webhook

确认你的 Vercel **Production 域名**（在项目 **Settings → Domains** 查看，例如 `https://slack-ei-tools.vercel.app`，注意结尾不要带 `/`）。

> [!WARNING]
> **务必使用 Vercel 的 Production 主域名（如 `https://slack-ei-tools.vercel.app`）**，不要使用每次提交生成的带随机后缀的 Preview 预览域名！Vercel 默认对 Preview 域名开启了 Deployment Protection（401 鉴权拦截），会导致 Stripe Webhook 和桌面客户端激活 API 请求被拦截。同时在 **Settings → Deployment Protection** 中确认 Production 环境未开启 Vercel Authentication / Password Protection。

#### 5.1 在 Stripe Test 后台添加线上 Webhook
1. 打开 Stripe Dashboard（Test mode）→ **Developers → Webhooks → Add destination / Add endpoint**。
2. **Endpoint URL** 填写：
   ```text
   https://<你的项目名>.vercel.app/api/webhooks/stripe
   ```
3. **Select events to listen to** 勾选以下 **3 个事件**（与 [route.ts](file:///Users/nauhil/Documents/work/code/slack/slack-ei-tools/src/app/api/webhooks/stripe/route.ts#L32-L77) 一一对应）：
   - `checkout.session.completed`
   - `charge.refunded`
   - `charge.dispute.created`
4. 创建后点击 **Reveal** 复制 **Signing secret**（以 `whsec_` 开头），作为 `STRIPE_WEBHOOK_SECRET`。

#### 5.2 Vercel 环境变量完整核对表（Settings → Environment Variables）

将以下变量添加到 Vercel（勾选 `Production` 和 `Preview`）：

| 变量名 | 是否必填 | 预发布阶段填写值说明 |
| :--- | :---: | :--- |
| `DATABASE_URL` | 必填 | 由 Vercel Neon 集成自动注入（确认主机名含 `-pooler` 且带 `sslmode=require`） |
| `NEXT_PUBLIC_APP_URL` | 必填 | `https://<你的项目名>.vercel.app`（无末尾斜杠） |
| `LICENSE_ED25519_PRIVATE_KEY_PEM` | 必填 | 第 1 步生成的单行私钥（保留 `\n`） |
| `STRIPE_SECRET_KEY` | 必填 | `sk_test_...` |
| `STRIPE_WEBHOOK_SECRET` | 必填 | `whsec_...`（第 5.1 步获取） |
| `STRIPE_AUTOMATIC_TAX` | 必填 | `false` |
| `STRIPE_PRICE_BASIC` | 必填 | `price_...`（第 3 步脚本输出） |
| `STRIPE_PRICE_PRO` | 必填 | `price_...` |
| `STRIPE_PRICE_UPGRADE_BASIC_TO_PRO` | 必填 | `price_...` |
| `STRIPE_PRICE_RENEW_BASIC_1Y` | 必填 | `price_...` |
| `STRIPE_PRICE_RENEW_PRO_1Y` | 必填 | `price_...` |
| `RESEND_API_KEY` | 必填 | `re_...`（第 2 步获取） |
| `EMAIL_FROM` | 必填 | `Slack EI <onboarding@resend.dev>` |
| `ADMIN_EMAILS` | 必填 | 你注册 Resend 的邮箱（全小写，如 `you@example.com`） |
| `PORTAL_MAX_ANNUAL_UNBINDS` | 可选 | `3` |
| `NEXT_PUBLIC_PRICE_*_DISPLAY` | 可选 | 留空即可使用代码默认值（`$29` / `$79` / `$50` / `$15` / `$39`） |
| `GOOGLE_CLIENT_*` / `GITHUB_CLIENT_*` | 暂不填 | 留空即可自动隐藏登录页 OAuth 按钮 |
| `ADMIN_RELEASE_CI_TOKEN` | 暂不填 | 预发布暂不接 CI，可在 `/admin/releases` 手动管理版本 |

填完环境变量后，在 Vercel **Deployments** 页面对最新一次提交点击 **Redeploy**（确保构建期注入 `NEXT_PUBLIC_APP_URL`）。

---

### 第 6 步：初始化 Neon 云端数据库表结构与初始版本数据

在本地仓库中借助 Vercel CLI 拉取云端环境变量（或临时把 Neon 的 `DATABASE_URL` 填到本地），推送表结构并写入初始 `1.0.0` 版本记录：

```bash
# 方式 A：使用 Vercel CLI 拉取环境变量到 .env.local 后执行
npx vercel link
npx vercel env pull .env.local
npm run db:push
npm run db:seed

# 方式 B：不装 Vercel CLI，直接指定 Neon 的 DATABASE_URL 执行
DATABASE_URL="postgresql://...@...-pooler.../neondb?sslmode=require" npm run db:push
DATABASE_URL="postgresql://...@...-pooler.../neondb?sslmode=require" npm run db:seed
```

> [!NOTE]
> `npm run db:seed` 必须执行！桌面端激活接口 `POST /api/v1/license/activate` 会校验客户端 `appVersion` 的发布日期是否在 `updates_until` 有效期内（[service.ts](file:///Users/nauhil/Documents/work/code/slack/slack-ei-tools/src/lib/license/service.ts#L50-L77)），预置 `1.0.0` 版本记录后联调更加准确。

---

## 四、部署后全链路验收清单（Smoke Test）

1. **健康检查**：浏览器访问 `https://<你的项目名>.vercel.app/api/health`，确认返回正常状态。
2. **模拟购买与发码**：
   - 打开 `https://<你的项目名>.vercel.app/pricing`，点击购买 Basic 或 Pro。
   - 在 Stripe 测试收银台填写**你的 Resend 注册邮箱**，卡号填测试卡 `4242 4242 4242 4242`（任意未来有效期、任意 3 位 CVC）。
   - 支付后确认跳回 `/checkout/success` 显示 `SEI-BASIC-...` 或 `SEI-PRO-...` 激活码，且邮箱收到激活邮件，Stripe Webhook 后台显示 `200 OK`。
3. **Portal 与 Admin 登录**：
   - 访问 `/portal/login`，输入你的 Resend 注册邮箱，接收 6 位 OTP 验证码或点击 Magic Link 登录。
   - 测试查看订单发票（`/portal/billing`）、生成离线激活码（`SLACKEI1....`）、以及访问后台 `/admin`、`/admin/licenses`、`/admin/releases`（因为你的邮箱已在 `ADMIN_EMAILS` 中，首次登录会自动提权为 `admin`）。
4. **桌面端 `slack-ei-electron` 本地联调**：
   在 `slack-ei-electron` 项目目录下指向 Vercel 预发布地址启动：
   ```bash
   export SLACK_EI_WEB_URL="https://<你的项目名>.vercel.app"
   export SLACK_EI_LICENSE_API_URL="https://<你的项目名>.vercel.app/api/v1/license"
   export SLACK_EI_LICENSE_PUBLIC_KEY="-----BEGIN PUBLIC KEY-----\n<第1步生成的测试公钥内容>\n-----END PUBLIC KEY-----"
   npm run dev
   ```
   在桌面端输入刚才购买生成的 License Key 测试在线激活、解绑以及离线 Token 激活。

---

## 五、后续从预发布切换到正式生产（Live）时的差异备忘

当预发布全流程跑通、准备正式对外售卖时，只需补齐以下 5 项切换：
1. **绑定正式域名**：在 Vercel 绑定自定义域名（如 `slackei.com`），注意将 Stripe Webhook 直接指向**不发生 307/308 重定向的最终主域名**（例如若 `slackei.com` 重定向到 `www.slackei.com`，则 `NEXT_PUBLIC_APP_URL` 和 Webhook 都填 `https://www.slackei.com`）。
2. **Resend 正式域名验证**：在 Resend 添加你的域名并配置 SPF / DKIM DNS 记录，把 `EMAIL_FROM` 改回 `Slack EI <licenses@你的域名>`，即可向全球任意客户邮箱发信。
3. **生成并固化正式版 Ed25519 密钥对**：重新运行 `npm run keys:generate` 生成正式密钥对，把正式公钥写死进 `slack-ei-electron` 发布包，私钥存入 Vercel Production 环境变量并离线备份（正式发版后切勿随意更换）。
4. **切换 Stripe Live 模式**：完成 Stripe 商户资料审核，切到 Live 模式获取 `sk_live_...`，重新创建 5 个 Live Price ID 与 Live Webhook（`whsec_...`）。
5. **分布式限流（按需升级）**：当前 [rate-limit.ts](file:///Users/nauhil/Documents/work/code/slack/slack-ei-tools/src/lib/rate-limit.ts) 为内存级限流（Serverless 下按单热实例生效），正式上线流量增大后可替换为 Vercel Marketplace 中的 **Upstash Redis**。
