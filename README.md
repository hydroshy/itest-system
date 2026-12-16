# ITEST Micro-kernel Core Backbone — `itest-system`

[![Node.js Version](https://img.shields.io/badge/node-%3E%3D20.0.0-brightgreen.svg)](https://nodejs.org/)
[![NestJS Framework](https://img.shields.io/badge/NestJS-10.x-red.svg)](https://nestjs.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-blue.svg)](https://www.postgresql.org/)
[![pnpm](https://img.shields.io/badge/pnpm-10.x-yellow.svg)](https://pnpm.io/)

Lõi ứng dụng trung tâm (**Micro-kernel Core Backbone**) của hệ sinh thái **ITEST Universal IoT & Industrial Communication Platform**. Repo này chứa **backend NestJS** (`src/`) + **host shell Vue 3** (`system-frontend/`) + **gói SDK FE** (`packages/frontend-sdk/`).

Theo nguyên tắc **Micro-kernel Tối Giản** và **Backbone Stability Rule**, lõi **không** chứa logic của bất kỳ giao thức hay nghiệp vụ phần cứng nào. Toàn bộ Modbus RTU/TCP, MQTT, LoRaWAN… nằm ở [`itest-plugins`](../itest-plugins/README.md).

---

## 1. Vai trò trong hệ sinh thái

```text
        ┌────────────────────────┐
        │      itest-system     │  ← repo này
        │  ┌──────────────────┐  │
        │  │  Backend NestJS  │  │  RBAC/JWT · Dynamic DB routing
        │  │  (src/)          │  │  Plugin lifecycle · Realtime WS
        │  └──────────────────┘  │
        │  ┌──────────────────┐  │
        │  │  system-frontend │  │  Host Shell Vue 3 (micro-frontend host)
        │  └──────────────────┘  │
        │  ┌──────────────────┐  │
        │  │ packages/        │  │  @platform/frontend-sdk
        │  │  frontend-sdk    │  │
        │  └──────────────────┘  │
        └──────┬─────────┬───────┘
               │         │
     ┌─────────▼───┐  ┌──▼──────────────┐
     │itest-plugins│  │  itest-database  │  PostgreSQL 17 · 10 schema
     │31 plugin    │  │  itest_system_  │
     └─────────────┘  │  user           │
                      └─────────────────┘
                            ▲
                      ┌─────┴──────┐
                      │ itest-ops- │
                      │ agent:3099 │
                      └────────────┘
```

| Quan hệ | Mô tả |
|---|---|
| → `itest-plugins` | Lõi **không** chứa protocol logic. Plugin được đăng ký qua API `POST /api/v1/plugins/register` / `install-url` / `upload`, lưu bundle trong `storage/plugins/` (runtime dir), metadata vào bảng `core_plugins`, audit vào `plugin_audit_logs`. |
| → `itest-database` | Core chỉ ghi/đọc `system_schema` bằng user `itest_system_user`. Bảng của plugin nằm ở schema khác và được truy cập qua lớp adapter trong `src/backend/plugins/*.adapter.controller.ts`. |
| → `itest-frontend` | `itest-frontend` là shell web độc lập; `system-frontend/` trong repo này là host shell **legacy/host** đi kèm core (Vue 3 + Element Plus + Vitest). |
| → `itest-ops-agent` | Core **chỉ redirect** `GET /ops` → `http://<host>:3099/manager`. Chưa có mã heartbeat/metrics trong `src/` (CON-05). |

---

## 2. Yêu cầu môi trường

| Thành phần | Yêu cầu | Nguồn |
|---|---|---|
| Node.js | ≥ 20 (đã verify trên v26.12.1) | `Dockerfile:4` dùng `node:20-alpine` |
| pnpm | 10.x | `pnpm-lock.yaml` (lockfile v9), `.npmrc` (`shamefully-hoist`, `only-built-dependencies`) |
| PostgreSQL | 17 | `itest-database`, schema `system_schema` |
| Docker + Compose | chỉ khi triển khai container | `docker-compose.yml` |

> **Lưu ý (BLD-14):** repo có **cả** `package-lock.json` **và** `pnpm-lock.yaml`, còn `Dockerfile` lại dùng `npm ci`. Tài liệu này chọn **pnpm** (đồng bộ `system-frontend/` và `packages/frontend-sdk/`); trạng thái lệch của Dockerfile ghi ở §9.

`package.json` không có trường `engines`.

---

## 3. Cấu trúc thư mục (đối chiếu bằng `ls`)

```text
itest-system/
├── config/
│   └── db-routing.config.json   # Dynamic Table-to-DB routing (1 connection, 29 table_routes)
├── src/
│   ├── main.ts                  # Bootstrap NestJS: env validation, CORS, Swagger, static
│   ├── app.module.ts            # Root module (FrontendModule + BackendModule)
│   ├── app.controller.ts        # Trang server-render: /, /login, /dashboard, /ops…
│   ├── backend/
│   │   ├── backend.module.ts     # Aggregator: Database/Identity/Realtime/PluginManagement
│   │   ├── backend-diagnostics.controller.ts
│   │   ├── core-models/         # 24 entity TypeScript (plugin, device, memmap, finalconfig…)
│   │   ├── database/            # DataSource + Dynamic Database Router + in-memory cache
│   │   ├── identity/            # IAM: auth, users, roles-permissions, menu, admin/user-panel
│   │   ├── plugins/             # Plugin Manager + Storage + adapter controllers + sandbox
│   │   ├── realtime/            # Socket.IO gateway + realtime controller/service
│   │   └── common/              # Subsystem logger, debug interceptor, subsystem types
│   ├── common/                  # Guards (jwt-auth, permissions) + decorators (@Roles, @Permissions)
│   ├── frontend/                # Controller + pages render server-side (login/dashboard/control-panel)
│   └── views/                   # Template engine + templates/control-panel
├── system-frontend/             # Host Shell Vue 3 (legacy host của core)
│   ├── src/
│   │   ├── __tests__/           # 3 file Vitest spec (11 test)
│   │   ├── components/shared/   # ExtensionSlot, PermissionGuard, StatusBadge, MetricCard…
│   │   ├── composables/         # useAuth, usePermissions, usePlugins, useTenant
│   │   ├── layouts/             # AppLayout, SidebarNav, TopNavbar, BreadcrumbBar
│   │   ├── plugins/             # 4 plugin mẫu (diagnostics-explorer, hello-world,
│   │   │                        #   serial-terminal, telemetry-monitor)
│   │   ├── router/ stores/ services/
│   │   └── views/               # Dashboard, DeviceList, Login, NotFound, PluginManager
│   ├── Dockerfile  nginx.conf  vite.config.ts  vitest.config.ts
│   └── package.json             # @itest/frontend-shell
├── packages/frontend-sdk/       # @platform/frontend-sdk — UI contract cho micro-frontend
├── public/                      # static assets (images, vendor)
├── test/                        # 30 file *.spec.ts (10 được nối vào script test)
├── .env.example  .env.docker
├── docker-compose.yml  Dockerfile  ecosystem.config.js
└── package.json                 # @itest/core-system
```

> `storage/` **không** có trong repo — đó là runtime directory do `plugin-storage.service.ts:11-12` tự tạo (`process.cwd()/storage/plugins`), được mount trong compose.

---

## 4. Trách nhiệm của lõi

1. **Identity & RBAC** (`src/backend/identity/`) — JWT (`src/backend/identity/modules/auth/jwt.strategy.ts`), user/role/permission/menu, guard `JwtAuthGuard` + `PermissionsGuard`, decorator `@Roles` / `@Permissions`.
2. **Dynamic Table-to-DB Routing** (`src/backend/database/`) — ánh xạ bảng → connection theo `config/db-routing.config.json`. **Hiện cấu hình 1 connection (`core_db`) và 29 `table_routes`, tất cả trỏ về `core_db`** — cơ chế đã có nhưng chưa tách DB (CON-10).
3. **Plugin lifecycle** (`src/backend/plugins/`) — validate manifest (`plugin-manifest.interface.ts`: `RemotePluginManifest`, `PluginSandboxPolicy`, `uiExtensions`), kiểm tra SRI sha256 (`plugin-manager.service.ts:211-213, 539-551`), các trạng thái `INSTALL / ENABLE / DISABLE / UNINSTALL / CONFIG_CHANGE` (`plugin-manager.service.ts:394-478`), ghi `plugin_audit_logs`, phát WebSocket event (`plugin:installed`, `plugin:enabled`, `plugin:disabled`, `plugin:uninstalled`, `plugin:updated`).
4. **Unified device model** — entity `unified-device`, `unified-telemetry` trong `src/backend/core-models/`.
5. **Realtime** (`src/backend/realtime/`) — Socket.IO gateway + REST `/api/realtime`.
6. **Host shell** (`system-frontend/`) — Vue 3 SPA nạp micro-frontend plugin động, `ExtensionSlot`, `PermissionGuard`.

**24 entity TypeScript** nằm ở `src/backend/core-models/` (plugin, plugin-audit-log, unified-device, unified-telemetry, device-packet, decoder-script, memmap-*, finalconfig-*, preconfig-*, traceability-*, gateway-test-session, so-test-batch, testing-device, rd-testing-device, device-autocheck-profile, chirpstack-network-server) + **3 entity IAM** trong `src/backend/identity/modules/` (user, role, permission).

---

## 5. API chính

| Nhóm | Route |
|---|---|
| Plugin manager | `GET /api/v1/plugins`, `GET /api/v1/plugins/audit/logs`, `GET /api/v1/plugins/:id`, `POST /api/v1/plugins/register`, `POST /api/v1/plugins/install-url`, `POST /api/v1/plugins/upload`, `POST /api/v1/plugins/:id/enable`, `POST /api/v1/plugins/:id/disable`, `PATCH /api/v1/plugins/:id/config`, `DELETE /api/v1/plugins/:id`, `GET /api/v1/plugins/:id/bundle/*` |
| Auth | `POST /auth/login`, `/api/auth/*`, `/api/v1/auth/*` (`auth.controller.ts:14`) |
| User | `/users`, `/api/v1/users` (`users.controller.ts:13`) |
| Role / Permission | `/roles`, `/api/roles`, `/api/v1/roles` (`roles.controller.ts:19`); `/permissions`, `/api/permissions`, `/api/v1/permissions` (`permissions.controller.ts:11`) |
| Menu | `/api/menu`, `/menu`, `/api/v1/menu` (`menu.controller.ts:16`) |
| Admin / User panel | `/admin-panel`, `/user-panel` |
| Realtime | `/api/realtime` (`realtime.controller.ts:7`) + WebSocket `/socket.io` |
| Diagnostics | `/backend` (`backend-diagnostics.controller.ts:14`) |
| Trang server-render | `/`, `/login`, `/dashboard`, `/control-panel`, `/manager`, `/ops`, `/reset-session`, `/auth/clear-session` |

---

## 6. Cài đặt & chạy local

### 6.1 Backend Core

```bash
# 1. cài dependency (workspace gồm cả system-frontend)
CI=true pnpm install

# 2. cấu hình biến môi trường
cp .env.example .env
```

`.env` bắt buộc có (app **dừng khởi động** nếu thiếu — `src/main.ts:19-37`): `JWT_SECRET`, `DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, `DB_NAME`, `DB_SCHEMA`.

```bash
# 3. chạy dev (watch) — http://localhost:3000
pnpm run start:dev

# 4. build production
pnpm run build          # nest build
pnpm run build:all      # nest build + build system-frontend
pnpm run start:prod     # node dist/main.js
```

Các script khác trong `package.json`: `start`, `start:debug`, `check-db` (`ts-node src/check-db.ts` — **file này không tồn tại** trong `src/`, lệnh sẽ fail), `lint`, `format`.

### 6.2 Host Shell `system-frontend/`

```bash
cd system-frontend
CI=true pnpm install --ignore-workspace   # shell là package riêng, không thuộc workspace gốc
pnpm run dev        # http://localhost:5173, proxy /api và /socket.io → localhost:3000
pnpm run preview    # http://localhost:4173 (vite mặc định)
pnpm run build      # vue-tsc && vite build → dist/
```

> Host shell phụ thuộc `@platform/frontend-sdk` (`file:../packages/frontend-sdk`). Phải build SDK **trước** khi build/test shell:
> ```bash
> cd packages/frontend-sdk && CI=true pnpm install --ignore-workspace && pnpm run build
> ```

---

## 7. Kiểm thử

```bash
pnpm test           # 9 spec nối tiếp trong script "test"
pnpm run test:entities   # 1 spec: entity-metadata-verification
pnpm run build
```

Output thực tế (Node v26.12.1, pnpm v10.34.10, PostgreSQL 17 chạy ở `localhost:5432`):

```
$ pnpm run build
> nest build
BUILD_EXIT=0

$ pnpm run test:entities
[Check 3] Core Relationship integrity
  -> PASS: Role-Permission many-to-many relation verified
  -> PASS: MemmapProfile-MemmapRegister 1:N relation verified
[Check 4] db-routing.config.json routes all Core tables
  -> PASS: Core tables mapped in db-routing.config.json
=== ALL CORE ENTITY METADATA CHECKS PASSED SUCCESSFULLY ===
ENT_EXIT=0
```

**Kết quả từng spec trong `pnpm test`** (chạy lần lượt, đo exit code):

| Spec | Exit |
|---|---|
| `plugin-management-api.spec.ts` | 0 |
| `control-panel-render.spec.ts` | 0 |
| `memmap-manager-adapter.spec.ts` | 0 |
| `final-config-adapter.spec.ts` | 0 |
| `traceability-adapter.spec.ts` | 0 |
| `device-test-batch-running.spec.ts` | 0 |
| `so-test-batch-adapter.spec.ts` | 0 |
| `preconfig-adapter.spec.ts` | 0 |
| **`testing-adapter.spec.ts`** | **0 — PASS** (sau khi sửa mock theo TST-05, branch `fix/testing-mock`) |

> **Lịch sử lỗi TST-05 (đã sửa):** trước đây `pnpm test` **fail** ở `test/testing-adapter.spec.ts` với `BadRequestException: Thiết bị đang chạy test batch: undefined (đang chạy ở batch undefined)` — mock `query()` trả chung một row `{ id }` cho mọi SQL chứa `device_test_batch_sessions`, nên guard `startTestBatch` (`src/backend/plugins/testing.adapter.controller.ts:7656`) đọc `r.batch_code` → `undefined`. Đã tách mock theo từng câu SQL (busy-batch JOIN, INSERT/SELECT/UPDATE session) trên branch `fix/testing-mock`; **PR docs này không sửa mã nguồn**.

### 7.1 Test của Host Shell

```bash
cd system-frontend && pnpm test
```

```
 Test Files  3 passed (3)
      Tests  11 passed (11)
   Duration  1.56s
```

### 7.2 Spec chưa nằm trong script (TST-01)

`test/` có **30 file** `*.spec.ts`, nhưng script `test` + `test:entities` chỉ nối **10**. 20 file sau **không** được chạy bởi `pnpm test`:

```
autocheck-dut-threshold.spec.ts          autocheck-profile-upgrade.spec.ts
autocheck-live-status-regression.spec.ts batch-status-stale-session-regression.spec.ts
chirpstack-bootstrap.spec.ts            chirpstack-connection-test.spec.ts
chirpstack-profile-resolution.spec.ts   chirpstack-registration-result.spec.ts
chirpstack-webhook.spec.ts              database-env-validation.spec.ts
decoder-adapter.spec.ts                 device-adapter.spec.ts
e2e-rd-device-and-decode.spec.ts        flow-simulation-decoupling.spec.ts
gateway-testing.spec.ts                 measurement-window-average-calibration.spec.ts
menu-rbac.spec.ts                       role-wizard-api.spec.ts
simulation-flow-crud.spec.ts            simulation-flow-session.spec.ts
```

Chạy tay một spec: `pnpm exec ts-node -r tsconfig-paths/register test/menu-rbac.spec.ts`

---

## 8. Biến môi trường

| Biến | Mặc định / bắt buộc | Mô tả |
|---|---|---|
| `PORT` | `3000` | Cổng HTTP |
| `NODE_ENV` | `development` | — |
| `PAYLOAD_LIMIT` / `BODY_LIMIT` | `50mb` | Giới hạn body Express |
| `JWT_SECRET` | **bắt buộc** | Khóa ký JWT |
| `DB_HOST` / `DB_PORT` | `localhost` / `5432` | **bắt buộc** |
| `DB_USERNAME` / `DB_PASSWORD` | `itest_system_user` / — | **bắt buộc** |
| `DB_NAME` / `DB_SCHEMA` | `itest_platform` / `system_schema` | `DB_SCHEMA` **bắt buộc** |
| `DB_SYNCHRONIZE` / `DB_LOGGING` | `false` / `false` | TypeORM flags |
| `DB_SSL` / `DB_POOL_SIZE` | `false` / — | Kết nối DB |
| `DB_ROUTING_CONFIG_PATH` | `./config/db-routing.config.json` | File routing |
| `PLUGIN_STORAGE_PATH` | `./storage/plugins` | Nơi lưu bundle plugin (runtime dir, tự tạo) |
| `PLUGINS_DIR` | — | Thư mục plugin nguồn |
| `OPS_AGENT_URL` / `OPS_AGENT_PORT` | `http://localhost:3099` / `3099` | **Khai trong `.env`/compose nhưng `src/` không đọc** (CON-05) |
| `DIS_API_BASE_URL`, `DIS_API_TOKEN`, `DIS_MOCK_MODE`, `DIS_SO_API_URL`, `DIS_SO_TOKEN`, `DIS_SO_MOCK_ENABLED` | — | Tích hợp DIS (Sales Order) |
| `TESTING_CHIRPSTACK_WEBHOOK_URL` / `TESTING_CHIRPSTACK_WEBHOOK_TOKEN` | — | Webhook ChirpStack cho device payload / testing |

---

## 9. Docker, known issues

```bash
# network phải tạo trước (compose khai external: true)
docker network create itest-network

docker compose --env-file .env.docker up -d --build
docker compose logs -f backend       # container: itest_core_backend
```

| Mã | Vấn đề (theo sổ `/opt/data/projects/itest/COORDINATION-issues.md`) |
|---|---|
| BLD-04 | `system-frontend/nginx.conf:17,30` proxy `http://app:3000` — không có service/container tên `app` trong bất kỳ compose nào (core dùng `backend` / `itest_core_backend`) |
| BLD-05 | Healthcheck compose gọi `curl -f http://localhost:3000/api/plugins` — route thật là `/api/v1/plugins`; `Dockerfile` healthcheck gọi `/login` |
| BLD-06 | `docker-compose.yml:3` còn `version: '3.8'` (obsolete); network `itest-network` là `external: true` → phải `docker network create` trước |
| BLD-14 | Repo dùng pnpm nhưng `Dockerfile` chạy `npm ci` (có cả `package-lock.json` lẫn `pnpm-lock.yaml`) |
| CON-01 | Repo **không có file `LICENSE`** dù `package.json` ghi MIT → đã bỏ badge giấy phép, chờ user chốt |
| CON-05 | `OPS_AGENT_URL` khai trong compose nhưng `grep -rn OPS_AGENT src` = 0 hit. Core **chỉ** redirect `GET /ops` → `:3099/manager` (`src/app.controller.ts:115-119`), không có heartbeat/metrics |
| CON-10 | README cũ liệt kê 5 entity (thực tế 24 + 3 IAM); `db-routing.config.json` chỉ có 1 connection |
| SEC-04 | `ecosystem.config.js` hardcode `JWT_SECRET` → cần chuyển sang `process.env` |
| TST-01 | 20/30 spec chưa nối vào script `test` |
| — | Script `check-db` trỏ `src/check-db.ts` — file này **không tồn tại** |
| TST-05 | *(đã sửa ở branch `fix/testing-mock`)* `pnpm test` fail ở `testing-adapter.spec.ts` do mock SQL thiếu `batch_code` — xem §7 |

---

## 10. Repo khác trong hệ sinh thái

- [`itest-plugins`](../itest-plugins/README.md) — 8 package + 31 plugin (protocol & nghiệp vụ).
- [`itest-database`](../itest-database/README.md) — PostgreSQL 17, 10 schema, migration engine.
- [`itest-frontend`](../itest-frontend/README.md) — host shell Vue 3 độc lập (Tailwind + daisyUI) + micro-frontend loader.
- [`itest-ops-agent`](../itest-ops-agent/README.md) — sidecar giám sát vận hành (cổng 3099).

## 11. Bản quyền

`package.json` khai MIT. **Chưa có file `LICENSE`** trong repo (CON-01) — sẽ bổ sung khi user chốt.
