# WavCalandar 录音间预约系统

WavCalandar 是一套面向播客工作室、共享录音棚的预约与运营管理系统，包含 **管理控制台网页**、**微信小程序（支持 H5 预览）** 与 **统一后端 API 服务**。

## 架构概览

```text
WavCalandar/
├── packages/
│   └── shared/      # @wavcalandar/shared：枚举、Zod 校验、排班时段切分、差异化计价与阶梯退费纯函数引擎
└── apps/
    ├── api/         # @wavcalandar/api：Hono + Prisma (SQLite/PostgreSQL) 后端 API、防超卖锁与支付适配器
    ├── admin/       # @wavcalandar/admin：React 18 + Vite + Ant Design 5 运营控制台
    └── miniapp/     # @wavcalandar/miniapp：Taro 4 + React 18 微信小程序与 H5 端
```

## 核心功能

### 控制台网页（运营端）
- **录音间上下架与排班配置**：支持免费开放 / 按时段计费、免押金 / 固定押金 / 租金比例押金自由组合；配置时间片粒度（30/60 分钟）、最短/最长预约时长、提前预约窗口与换场缓冲时间。
- **工作日与周末/节假日差异化定价**：分别为工作日和周末/节假日配置多段营业时段与小时单价，支持临时维护屏蔽时段。
- **节假日日历覆写**：内置法定节假日配置，可在月历上按天覆写为「工作日（调休补班）」「周末/假日」或「闭馆停业」。
- **阶梯退费规则模板**：按距开录剩余小时数配置租金退款比例与押金退还策略，下单时自动快照固化。
- **先付后审与押金结算**：审核通过/驳回（驳回自动触发全额原路退款并释放时段）；录制完成后标记录制完成或爽约，手动确认全额退押金或部分扣款并退还余款。

### 小程序（用户端）
- **浏览录音间与可用时段**：查看已上架录音间价格/押金/人数标签，按日期查看工作日/假日差异化报价并连选可用时段，实时试算租金与押金。
- **个人节目与主播档案**：维护个人节目库与主播库，预约时直接复用或弹窗快捷新建。
- **录制预约与支付取消**：选择节目、多选主播、填报录制人数与备注，支持微信支付（本地默认模拟支付）及取消前退费试算。

---

## 本地快速启动

### 1. 安装依赖与初始化数据库

```bash
pnpm install
cp apps/api/.env.example apps/api/.env
pnpm db:migrate
pnpm db:seed
```

### 2. 启动三端服务

```bash
# 终端 1：启动后端 API（默认 http://localhost:3001）
pnpm dev:api

# 终端 2：启动控制台网页（默认 http://localhost:5173）
pnpm dev:admin

# 终端 3：启动小程序 H5 预览（默认 http://localhost:10086）
pnpm dev:miniapp:h5
```

> 若本地 `3001` 端口已被占用，可通过 `PORT=3101 pnpm dev:api` 指定端口，并在启动前端时传入 `API_PROXY_TARGET=http://localhost:3101` 与 `TARO_APP_API_URL=http://localhost:3101`。

### 3. 默认测试账号
- **控制台管理员**：账号 `admin` / 密码 `admin123`
- **小程序演示用户**：内置「播客制作人小声」「独立主播阿宁」，可在「我的」Tab 中一键切换验证多用户隔离与并发抢订。

---

## 微信小程序开发者工具预览

```bash
pnpm --filter @wavcalandar/miniapp build:weapp
```

使用微信开发者工具导入项目根目录 `apps/miniapp`（`project.config.json` 已指向 `dist/weapp/`），关闭「不校验合法域名」即可本地联调。

---

## 自动化测试与构建

```bash
# 类型检查
pnpm typecheck

# 运行领域引擎单测 + API 全流程与并发防超卖集成测试
pnpm test

# 全仓生产构建（shared + api + admin + miniapp weapp/h5）
pnpm build
```

---

## 生产环境说明

- **切换 PostgreSQL**：仓库根目录提供 `docker-compose.yml`（PostgreSQL 16）。修改 `apps/api/prisma/schema.prisma` 中 `provider = "postgresql"` 并配置 `DATABASE_URL` 后执行 `prisma db push` 即可。
- **接入真实微信支付 v3**：将 `apps/api/.env` 中的 `PAYMENT_PROVIDER` 设为 `WECHAT_V3`，并配置 `WECHAT_APP_ID`、`WECHAT_MCH_ID`、`WECHAT_CERT_SERIAL_NO`、`WECHAT_PRIVATE_KEY`、`WECHAT_API_V3_KEY` 与 `WECHAT_NOTIFY_URL`。
