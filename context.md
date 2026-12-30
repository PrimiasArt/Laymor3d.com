# 🧠 LAYMOR 3D (`Laymor3d.com`) — TÀI LIỆU BÀN GIAO NGỮ CẢNH TOÀN DIỆN (`context.md`)

> **Mục đích**: Tài liệu bàn giao đầy đủ kiến trúc, trạng thái hiện tại, quy tắc bất biến, sơ đồ tệp nguồn, lịch sử sửa lỗi cốt lõi, cơ chế bảo mật RBAC và lộ trình thương mại hóa tiếp theo để **chuyển sang hội thoại mới mà không mất bất kỳ ngữ cảnh kỹ thuật nào**.
> - **Cập nhật lần cuối**: `2026-12-16`
> - **Phiên bản hệ thống**: `Beta v2.8.1 (Commercial Security Hardened)`
> - **Commit mới nhất đã đồng bộ Production**: `352b25d` (`352b25d7956efcec1375d93c38b3611fe525632d`)
> - **Production URL (Vercel)**: `https://laymor3dcom.vercel.app`
> - **Cloud Slicer Worker (Fly.io Singapore `sin`)**: `https://laymor3d-slicer-worker.fly.dev`

---

## 1. Tổng Quan Dự Án & Hạ Tầng Triển Khai

### 1.1. Định vị sản phẩm & Pháp nhân thương mại
- **Thương hiệu**: **LAYMOR — From layers to form** (Hệ sinh thái Thương mại điện tử máy in/nhựa in 3D, Chợ file 3D bản quyền, AI Studio `2D → 3D`, Mô phỏng cắt lớp in 3D thời gian thực & Đặt in gia công xưởng Bambu Lab 24h).
- **Pháp nhân vận hành**: **Công ty TNHH Halocom E-commerce**
  - Địa chỉ Showroom: *Shophouse B1.15 - Tháp B - The Bliss, Dự án Urban Green, Thủ Đức, TP.HCM*
  - Hotline: `0775015612` • Giờ làm việc: `Thứ 2 - Thứ 6 | 9:00 AM - 18:00 PM`

### 1.2. Tech Stack & Phiên bản chính xác
| Tầng | Công nghệ & Phiên bản | Ghi chú quan trọng |
| :--- | :--- | :--- |
| **Main Web & API** | **Next.js `16.3.8`** (App Router, Turbopack) + **React `19.2.8`** + **TypeScript 5** + **Tailwind CSS v4** | **Next.js 16 dùng `src/proxy.ts`** thay cho `middleware.ts` cũ. Không xóa block `nextjs-agent-rules` trong `AGENTS.md`. |
| **3D Print Simulator (`/3dsim`)** | **Vite `8.3.0`** + **React `19.2.8`** + **Three.js `0.186.1`** + **`three-slicer 0.4.3`** (OrcaSlicer C++ Multi-threaded WASM) | Mã nguồn nằm tại `3dsim/`, build tĩnh trực tiếp ra `public/3dsim/` và được Next.js rewrite phục vụ tại `/3dsim`. |
| **Cloud Slicer Worker** | **Node.js 20** + **OrcaSlicer v2.2.0 AppImage** + **PrusaSlicer 2.9.2 CLI** + `xvfb` trên **Fly.io (`sin`)** | Mã nguồn tại `cloud-slicer-worker/`, Scale-to-Zero (`min_machines_running = 0`), trả G-code nén nhị phân. |
| **Cơ sở dữ liệu chính** | **Neon Serverless PostgreSQL** (`@neondatabase/serverless ^1.2.0`) | 13 bảng nghiệp vụ & JSONB Store, Scale-to-Zero, tự động fallback an toàn nếu thiếu `DATABASE_URL`. |
| **Đồng bộ phụ trợ** | **Supabase Cloud** (Fallback/Hub Admin) + **GitHub REST API** (Obsidian Knowledge Vault Sync) + **VietQR Webhook** (`SePay`/`Casso`/`PayOS`) | Cấu hình qua biến môi trường hoặc bảng quản trị Admin `/admin` (lưu trong Neon `system_config_store`). |

### 1.3. Git Remotes & Quy Tắc Push / Deploy Bắt Buộc
- **Workspace hiện hành trên máy này**: `d:\Project\Laymor3d.com`
  *(Lưu ý: Trong `GEMINI.md` và `.agents/rules/dual-drive-sync.md` có quy tắc đồng bộ `F:\Project\Laymor3d.com` ↔ `D:\PJ\Project\Laymor3d.com` cho máy trạm 2 ổ cứng; trên máy hiện tại chỉ có `d:\Project\Laymor3d.com` hoạt động trực tiếp. Nếu chạy trên máy có ổ `F:\`, bắt buộc thao tác I/O tuần tự từng lệnh một và `robocopy /E /XJ /XO /XD node_modules .next .vercel .turbo .git`).*
- **2 Git Remotes**:
  1. `origin`: `https://github.com/PrimiasArt/Laymor3d.com.git` *(Repo dự phòng/mirror)*
  2. `hlcai`: `https://github.com/hlcai/Laymor3d.com.git` *(**REPO CHÍNH KẾT NỐI AUTO-DEPLOY VERCEL** `laymor3dcom.vercel.app`)*
- **Quy trình Build & Push chuẩn trên Windows PowerShell 5.1**:
  - PowerShell 5.1 chặn `.ps1` (`npm.ps1`/`npx.ps1`) và **không hỗ trợ `&&`**. Luôn bọc lệnh npm trong `cmd /c "..."` và nối lệnh PowerShell bằng `;`.
  - **BẮT BUỘC chạy `cmd /c "npm run build:all"`** mỗi khi có sửa đổi trong `3dsim/` để biên dịch bundle Vite mới vào `public/3dsim/assets/*` + `public/3dsim/index.html` + `public/3dsim/orca-worker-manifest.json` rồi commit cả `public/3dsim/` lên Git! (Nếu chỉ sửa `3dsim/src/` mà không build & commit `public/3dsim/`, Vercel vẫn phục vụ bản `/3dsim` cũ).
  - Lệnh Push tuần tự bắt buộc:
    ```powershell
    $env:GCM_INTERACTIVE="never"; $env:GIT_TERMINAL_PROMPT="0"
    git -c safe.directory=* status --short
    git -c safe.directory=* add -A
    git -c safe.directory=* commit -m "..."
    git -c safe.directory=* push origin main
    git -c safe.directory=* push hlcai main
    git -c safe.directory=* ls-remote origin refs/heads/main
    git -c safe.directory=* ls-remote hlcai refs/heads/main
    ```

---

## 2. Kiến Trúc Cốt Lõi & Sơ Đồ Thư Mục Dự Án

### 2.1. Kiến trúc 2 ứng dụng hợp nhất (`Next.js Host` + `3DSim Embedded App`)
1. **Ứng dụng chính Next.js (`src/`)**:
   - Phục vụ toàn bộ Storefront (`/`, `/shop`, `/studio`, `/makers-club`, `/about`, `/trends`, `/profile`, `/seller`), cổng Quản trị (`/admin`), các trang vận hành nội bộ (`/overview`, `/crawler` — đã khóa sau `src/proxy.ts`), và toàn bộ hệ thống REST API (`/api/*`).
   - Tuân thủ **Clean Architecture 3 Lớp** trong từng module `src/modules/[module-name]/`:
     - `ui/` (Presentation — React 19 VisionOS Frosted Glass, không fetch API trực tiếp)
     - `hooks/` (Feature Hook — quản lý state & gọi service/API)
     - `backend/` (Domain & Services thuần túy — Three.js geometry, Slicing calculators, Repositories, Adapters)
2. **Ứng dụng mô phỏng cắt lớp 3D chuyên sâu (`3dsim/` → `public/3dsim/`)**:
   - Chạy độc lập tại `/3dsim` (rewrite sang `/3dsim/index.html`) hoặc nhúng/đồng bộ hai chiều với `/studio` qua `embedProtocol.ts` + query params + cookie SSO dùng chung trên cùng origin.
   - `next.config.ts` cấp header cô lập bộ nhớ chéo (`Cross-Origin-Opener-Policy: same-origin` & `Cross-Origin-Embedder-Policy: credentialless`) cho `/3dsim` và `/studio` để kích hoạt `SharedArrayBuffer` phục vụ đa luồng `pthreads` của nhân C++ OrcaSlicer WASM (`three-slicer`).

### 2.2. Sơ đồ cây thư mục chi tiết
```text
d:\Project\Laymor3d.com
├── AGENTS.md                         # Quy chuẩn Next.js 16 (GIỮ NGUYÊN block nextjs-agent-rules)
├── GEMINI.md                         # Quy tắc Dual-Drive & Git/Build cho Agent
├── overview.md                       # Tài liệu kiến trúc & Changelog tổng thể (v2.8.0)
├── context.md                        # Tài liệu bàn giao ngữ cảnh chi tiết này
├── next.config.ts                    # Cấu hình COOP/COEP cho WASM SharedArrayBuffer & rewrite /3dsim
├── vercel.json                       # Cấu hình multi-service rewrite về Next.js app
│
├── src/
│   ├── proxy.ts                      # [Next.js 16 Proxy] Chặn khách chưa có quyền Staff/Admin vào /overview & /crawler
│   ├── app/
│   │   ├── page.tsx                  # Trang chủ LAYMOR (5 Banner, 4 trụ cột, 2 AI Tools, Makers Club)
│   │   ├── shop/page.tsx             # Cửa hàng Máy in 3D, Nhựa in, Linh kiện, Chợ file 3D & Báo giá gia công
│   │   ├── studio/page.tsx           # AI Studio 2D->3D & Khung xem 3D cầu nối sang /3dsim
│   │   ├── makers-club/page.tsx      # Cộng đồng LAYMOR Makers Club
│   │   ├── about/page.tsx            # Trang giới thiệu thương hiệu & pháp nhân Halocom E-commerce
│   │   ├── trends/page.tsx           # Bảng xếp hạng xu hướng mẫu in 3D thế giới & phân tích Gemini
│   │   ├── profile/page.tsx          # Hồ sơ người dùng, Ví điểm VietQR & Theo dõi đơn in xưởng
│   │   ├── seller/page.tsx           # Cổng người bán file 3D bản quyền (Ký quỹ Escrow 92%/8%)
│   │   ├── admin/page.tsx            # Cổng quản trị Master Admin (Users, RBAC, Kho, Đơn, API Keys, Tri thức AI)
│   │   ├── overview/page.tsx         # [Nội bộ - Khóa Proxy] Dashboard tiến độ dự án 8 Phases
│   │   ├── crawler/page.tsx          # [Nội bộ - Khóa Proxy] Trạm cào dữ liệu 8+ nền tảng & Obsidian Vault
│   │   └── api/                      # Hệ thống Backend API Routes (chi tiết ở Mục 3)
│   │
│   ├── backend/
│   │   ├── domain/
│   │   │   ├── user.ts               # Định nghĩa UserRole, IUser, DEFAULT_USER_FEATURE_PERMISSIONS, Seed Accounts
│   │   │   └── config.ts             # Định nghĩa cấu hình hệ thống, giá vốn, biên lợi nhuận, modulePermissions
│   │   ├── repositories/             # Cầu nối UserRepository / ConfigRepository đồng bộ Neon Postgres
│   │   └── services/
│   │       └── auth/sessionGuard.ts  # Xác thực HMAC-SHA256 cookie `laymor_sso_token` & RBAC guards
│   │
│   └── modules/
│       ├── studio/                   # Module 1: 3D Viewer, Slicer Estimator, AI 3D Generator, Hover Tooltips
│       ├── crawler/                  # Module 2: Scrapers 8+ nguồn, YouTube AI Extractor, GitHub Vault Sync
│       ├── trends/                   # Module 3: Velocity Ranking, Tag Cloud, Gemini Market Advisor
│       ├── shop/                     # Module 4: ShopService đồng bộ Neon, Kiểm tra & Trừ/Hoàn tồn kho tự động
│       ├── wallet-orders/            # Module 5: Ví điểm cô lập theo User, Webhook VietQR, Pipeline xưởng Bambu
│       └── admin-core/               # Module 6: AdminPage, API Keys động trong Neon, Audit Logs, DB Health
│
├── 3dsim/                            # Ứng dụng Vite 3D Print Simulator chuyên sâu
│   ├── vite.config.ts                # Alias lucide-react -> MinimalIcons.tsx, giới hạn MAX_PTHREADS=8, build -> ../public/3dsim
│   └── src/
│       ├── App.tsx                   # Điều phối trung tâm 3DSim, chế độ Cơ Bản/Chuyên Gia, RBAC gating cho UI & Modals
│       ├── hooks/
│       │   ├── useLaymorAuth.ts      # Đồng bộ phiên SSO với /api/auth/me, cờ isStrictAdmin / isInternalStaff / isKnowledgeTrainer
│       │   └── useTelemetryLogger.ts # Ghi log phiên cắt lớp & kiểm định QC
│       ├── components/
│       │   ├── header/SimulatorHeader.tsx          # Thanh điều hướng 1 hàng, menu Công Cụ phân quyền động
│       │   ├── icons/MinimalIcons.tsx              # Bộ vector icon Minimalist CAD độc quyền (alias cho lucide-react!)
│       │   ├── viewport/PrintSimulatorViewport.tsx # Khung WebGL2 Three.js, xoay đồng tâm (0,0,0), di chuyển 3 trục, volumetric shader
│       │   ├── viewport/BuildPlateToolbar.tsx      # Thanh công cụ nổi: Xoay 360°, Xoay Mẫu, Di Chuyển X/Y/Z, Tỷ Lệ Scale 10%–500%
│       │   └── controls/
│       │       ├── ProfileSettingsPanel.tsx        # Bảng thông số Bambu Studio 4 tab (Chất lượng, Cây đỡ, Độ bền, Tốc & Nhiệt)
│       │       ├── FilamentColorDropdown.tsx       # Ô chọn màu nhựa thu gọn (Dropdown chấm màu + tên Việt + mã HEX)
│       │       ├── ParamHintTooltip.tsx            # Portal Hover Tooltip giải thích thông số khi rê chuột
│       │       ├── TimeScrubber.tsx                # Thanh tua mô phỏng từng lớp & tốc độ 1x -> 1000x
│       │       ├── PreflightReportModal.tsx        # Báo cáo kiểm định khả năng in 3D (đã tách bản sạch cho khách thương mại)
│       │       ├── ExportProfileModal.tsx          # Xuất tệp .3MF v2 kín nước 2-Manifold / .STL kèm hoặc không kèm Tree Support
│       │       ├── BambuSupportAIAssistantModal.tsx# Chuyên gia AI Copilot tư vấn thông số & chẩn đoán ảnh lỗi (Vision)
│       │       ├── AI3DGeneratorModal.tsx          # Tạo mô hình 3D bằng AI ngay trong 3DSim
│       │       ├── BambuTimelapseModal.tsx         # Quay video Smooth Timelapse quá trình in 3D
│       │       ├── LaymorAuthModal.tsx             # Đăng nhập / Đăng ký SSO ngay trong 3DSim
│       │       ├── SimulationRunLogPanel.tsx       # [Nội bộ Staff/Admin] Nhật ký QC, đối chiếu 2–4 cấu hình & Xuất JSON
│       │       ├── DefectKnowledgeModal.tsx        # [Nội bộ Trainer/Admin] Dạy AI lỗi thực tế & Nhập/Xuất Excel .xlsx
│       │       ├── LocalSlicerModal.tsx            # [Nội bộ Staff/Admin] Nhập .gcode.3mf & gọi Cloud/Local Bambu/Orca CLI
│       │       ├── GeminiApiKeyModal.tsx           # [Nội bộ Strict Admin] Cấu hình khóa Gemini API dùng chung toàn hệ thống
│       │       ├── SupabaseHubModal.tsx            # [Nội bộ Strict Admin] Quản trị kết nối & đồng bộ Supabase Cloud
│       │       └── LiveReportInspectorModal.tsx    # [Nội bộ Staff/Admin] Giám sát telemetry phiên chạy trực tiếp
│       └── services/
│           ├── orcaWasmSlicerService.ts            # Điều phối Web Worker C++ OrcaSlicer WASM & phục hồi vòng đời worker
│           ├── supportGenerator.ts                 # Lõi Tree Support 3D Contour Lofting + buildPrintableSupportExportGeometry 2-manifold
│           ├── slicerExporter.ts                   # Xuất .3MF v2 chuẩn Bambu Studio (hàn đỉnh 0.0005mm, Multi-Part <components>, X1C preset)
│           ├── presetProfiles.ts                   # Hồ sơ máy in chuẩn khớp `0.20mm Standard @BBL X1C` + `Bambu PLA Basic` (1.26 g/cm³)
│           ├── universalSlicerEngine.ts            # Parser G-code tuần tự không dùng regex (chống tràn RAM OOM), tách khối lượng Model/Support
│           ├── volumetricFilamentRenderer.ts       # WebGL2 Shader dựng sợi nhựa 3D theo từng lớp & loại nét (role)
│           ├── geometryFingerprintEngine.ts        # Trích xuất thể tích Signed Tetrahedron & vector đặc trưng hình học 12 chiều
│           └── selfImprovingAiAdvisor.ts           # Cố vấn AI RAG kết hợp luật lỗi đã duyệt
│
└── cloud-slicer-worker/              # Dịch vụ cắt lớp đám mây trên Fly.io (`laymor3d-slicer-worker.fly.dev`)
    ├── Dockerfile                    # Đóng gói OrcaSlicer v2.2.0 AppImage + PrusaSlicer + Xvfb + Node 20
    ├── fly.toml                      # Cấu hình vùng `sin`, RAM 2GB/4GB, Scale-to-Zero
    ├── server.mjs                    # HTTP Worker nhận STL/3MF + cấu hình, giải phẳng profile BBL & cắt lớp C++
    └── gcodeBinaryPacker.mjs         # Nén đường chạy dao G-code sang nhị phân siêu gọn truyền về trình duyệt
```

---

## 3. Hệ Thống Xác Thực SSO, Phân Quyền Thương Mại (RBAC) & Bảo Mật API

### 3.1. Cơ chế phiên đăng nhập SSO (`sessionGuard.ts`)
- Khi người dùng đăng nhập tại `/admin`, `/profile` hoặc trên `/3dsim`, `POST /api/auth/me` xác thực mật khẩu băm `crypto.scryptSync` (`timingSafeEqual`) từ bảng Neon `laymor_users_store` và gắn cookie `HttpOnly` **`laymor_sso_token`** ký **HMAC-SHA256** (hiệu lực 7 ngày).
- **Tuyệt đối không dùng biến RAM đơn lẻ (`userRepository.getActiveUser()`) trong API route**: Mọi route đều phải xác thực độc lập từng request thông qua `resolveRequestUser(req)` trong `src/backend/services/auth/sessionGuard.ts`.

### 3.2. Ma trận Vai trò & Cờ Quyền Hạn (`UserRole` & Guards)
Hệ thống định nghĩa 5 vai trò gốc (`admin`, `mod`, `staff`, `seller`, `user`) cùng nhóm tài khoản chuyên gia huấn luyện AI (`ai_trainer_1`, `ai_trainer_2`, `ai_trainer_3`), được kiểm soát qua 3 cấp Guard ở cả Server (`sessionGuard.ts`) lẫn Client (`3dsim/src/hooks/useLaymorAuth.ts`):

1. **`isStrictAdmin(user)`** (`role === 'admin'` hoặc `username === 'hlcai_admin'`):
   - Toàn quyền hệ thống: Cấu hình API Keys (Gemini, Fal, Meshy), Giá vốn & Biên lợi nhuận xưởng, Quản trị Users & Ví, Supabase Hub, DB Health/Migrate, GitHub Obsidian Sync, Nhật ký Kiểm toán.
2. **`isInternalStaff(user)`** (`admin`, `mod`, `staff`):
   - Vận hành kỹ thuật xưởng: Truy cập trang `/overview` & `/crawler` (qua `src/proxy.ts`), chạy Cloud/Local Slicer CLI (`/api/slicer/*`), xem `NHẬT KÝ QC` đối chiếu 2–4 phiên, `Report Live`, chuyển đổi `Core Engine` (`Orca C++ Wasm` / `G-Code Telemetry`), đọc/ghi Obsidian Vault.
3. **`isKnowledgeTrainer(user)`** (`admin`, `mod`, `staff`, `ai_trainer_1..3`, hoặc user được Admin bật tường minh `allowedFeatures.canSubmitDefectKnowledge === true` / `canManageKnowledgeBase === true`):
   - Huấn luyện AI lỗi in 3D: Mở modal `Dạy AI Lỗi Thực Tế & Tri Thức`, đọc/gửi quy tắc lỗi `/api/knowledge`, tải/nhập file Excel `.xlsx`/`.csv` tại `/api/knowledge/excel`, ghi nhận ca học `/api/v1/ai/*`.
4. **Khách hàng đăng nhập (`user` / `seller`)**:
   - Mặc định `canSubmitDefectKnowledge: false`, `canManageKnowledgeBase: false`.
   - Được sử dụng **AI Tư Vấn In 3D** (`/api/ai/gemini` — đã gắn guardrail chỉ trả lời chuyên ngành in 3D) và **Tạo Mô Hình 3D Bằng AI** (`/api/generate-3d`), đặt mua hàng, nạp ví VietQR, đặt in xưởng và bán file 3D (nếu là `seller`).
5. **Khách vãng lai chưa đăng nhập (`Guest`)**:
   - Trải nghiệm thương mại sạch 100%: Tải mẫu 3D lên, xoay/di chuyển/scale `10%–500%`, chọn nhựa & màu nhựa, chạy mô phỏng cắt lớp WASM ngay trên trình duyệt, xem `Báo Cáo Kiểm Định Bản In` (bản thương mại sạch), quay Timelapse và xuất `.3MF`/`.STL`. Khi bấm `Tư Vấn AI` hoặc `Tạo Mô Hình 3D Bằng AI` sẽ mở hộp thoại mời đăng nhập.

### 3.3. Bảng tổng hợp trạng thái khóa bảo mật các API (`Commit 352b25d` — Đã Live trên Vercel)
| Nhóm Endpoint | Quyền tối thiểu | Cơ chế bảo vệ đã áp dụng |
| :--- | :--- | :--- |
| `GET /api/slicer/model-file` | Công khai (Jailed) | Chỉ đọc `path.basename(reqPath)` nằm trong `public/3dsim/models` với đuôi `.stl/.3mf/.obj` (chặn 100% Path Traversal LFI → `400`). |
| `GET /api/slicer/user-models` | Công khai (Sanitized) | Chỉ trả tên file thuần `fileName`, xóa toàn bộ đường dẫn ổ đĩa máy chủ. |
| `GET /api/slicer/status`, `cloud-status`, `POST /api/slicer/slice` | `isInternalStaff` | Trả `401`/`403` với khách; loại bỏ `slicerPath` từ client, khóa `modelPath` trong thư mục mẫu hợp lệ. |
| `/api/v1/supabase/*`, `/api/v1/storage/status` | `isStrictAdmin` | Chặn hoàn toàn hành vi ghi đè URL Supabase hoặc hút dữ liệu Users/Orders trái phép (`401`/`403`). |
| `/api/knowledge`, `/api/knowledge/excel`, `/api/v1/ai/*` | `isKnowledgeTrainer` | Chặn đối thủ cào bộ luật dạy lỗi AI hoặc tải trộm file Excel `.xlsx` tri thức xưởng (`401`/`403`). |
| `/api/knowledge/vault`, `/api/crawl`, `/api/v1/nhat-ky/*` | `isInternalStaff` | Khóa đọc/ghi Obsidian Vault, trạm cào dữ liệu & log QC nội bộ (`401`/`403`). |
| `/api/knowledge/sync-github`, `/api/neon/health`, `/api/neon/migrate`, `/api/admin/audit` | `isStrictAdmin` | Khóa toàn bộ thao tác quản trị DB, đồng bộ GitHub & xem nhật ký kiểm toán (`401`/`403`). |
| `GET /api/admin/config`, `GET /api/system/environment` | Công khai có lọc (Redacted) | Nếu không phải `isStrictAdmin`: xóa sạch `materials` (giá vốn), `operations` (khấu hao/nhân công/biên lợi nhuận), `aiPricing`, `apiStatus`, `storageBackend`; chỉ trả thông tin thương hiệu & `modulePermissions`. |
| `POST /api/generate-3d`, `POST /api/ai/gemini` | Logged-in User (`!user` → `401`) | Chặn khách ẩn danh đốt quota API trả phí; ép tiền tố `systemInstruction` chuyên ngành in 3D trên server để chống lạm dụng làm proxy LLM tổng quát. |
| Trang `/overview`, `/crawler` | `src/proxy.ts` (`Staff/Mod/Admin`) | Khách chưa đăng nhập hoặc tài khoản thường truy cập bị redirect `307` về `/admin?redirect=...`. |

---

## 4. Các Quy Tắc Kỹ Thuật Bất Biến & Bài Học Sửa Lỗi Cốt Lõi (KHÔNG ĐƯỢC PHÁ VỠ)

Khi chỉnh sửa mã nguồn ở các phiên hội thoại tiếp theo, **bắt buộc bảo toàn 7 cơ chế kỹ thuật đã được tinh chỉnh công phu sau đây**:

1. **Alias Icon trong `3dsim/` (`lucide-react` → `MinimalIcons.tsx`)**:
   - Trong `3dsim/vite.config.ts`, `'lucide-react'` được trỏ thẳng sang `3dsim/src/components/icons/MinimalIcons.tsx`.
   - Nếu import bất kỳ icon mới nào từ `'lucide-react'` bên trong `3dsim/src/`, **phải khai báo component SVG tương ứng trong `3dsim/src/components/icons/MinimalIcons.tsx`**, nếu không lệnh `npm run build:3dsim` (`tsc -b`) sẽ báo lỗi thiếu export!
2. **Chống Tràn Bộ Nhớ (Out of Memory - OOM) & Chống Treo `18%` Trên Mẫu Nặng (>1 Triệu Tam Giác)**:
   - Plugin `capWasmPthreadPoolPlugin()` trong `3dsim/vite.config.ts` giới hạn tối đa **`MAX_PTHREADS = 8`** cho `slicer_core.mt`. Không tăng vượt 8 luồng vì mỗi pthread WebAssembly giữ vùng nhớ `SharedArrayBuffer` lớn khiến Chrome sập `Out of Memory` khi nạp mẫu nặng (như *Skarr - Tiny Terror*).
   - Bộ phân tích G-code trong `universalSlicerEngine.ts` dùng **vòng lặp quét dòng tuần tự không cấp phát mảng chuỗi/regex lớn**, và lưới support xuất file chỉ khởi tạo theo cơ chế **lazy** khi người dùng bấm xuất file.
   - Trong `orcaWasmSlicerService.ts` & `App.tsx`: Không để sự kiện reset vùng vẽ (`clear support painting`) hủy ngang Web Worker đang cắt lớp dở (nguyên nhân từng gây treo thanh tiến trình ở `18%`).
3. **Chuẩn Xuất File `.3MF` v2 Kín Nước 2-Manifold Cho Bambu Studio (`slicerExporter.ts` & `supportGenerator.ts`)**:
   - Lưới mô hình và lưới Tree Support (`buildPrintableSupportExportGeometry`) phải được hàn kín đỉnh (`0.0005 mm`), hệ trục Z-up thuận tay phải (`det = +1`), pháp tuyến hướng ra ngoài, `0` cạnh hở (non-manifold edges = 0), `0` lớp rỗng và giới hạn `< 60.000` tam giác cho phần support.
   - Đóng gói dưới dạng **Multi-Part Assembly (`<components>`)** trong cùng một object trên bàn in kèm metadata `version: "02.00.00.50"` để khi mở bằng **Bambu Studio v2** không bị lỗi `Conflicts of gcode paths` hay `Object can't be printed for empty layer`.
4. **Độ Chính Xác Khối Lượng Nhựa & Thời Gian In Khớp Bambu Studio X1C/P1S (`presetProfiles.ts`)**:
   - Hồ sơ mặc định `bambu-standard` đã hiệu chỉnh khớp `0.20mm Standard @BBL X1C` + `Bambu PLA Basic` (`wallLoops = 2`, `topShellLayers = 5`, `bottomShellLayers = 3`, `filament_density = 1.26 g/cm³`), bóc tách riêng khối lượng phôi (`Model`) và cây chống (`Support`) theo xung đùn `E` thực tế.
5. **Hệ Trục Xoay Đồng Tâm `(0, 0, 0)`, Di Chuyển 3 Trục & Tỷ Lệ Scale `10%–500%` Không Trôi Số**:
   - Tâm hình học (bounding-box center) của mẫu luôn được đưa về `(0, 0, 0)` trước khi áp ma trận xoay/scale để xoay đồng tâm trên cả 3 trục, sau đó mới dịch chuyển vị trí bàn in và hạ đáy (`Ground Z = 0.000mm` trừ khi người dùng chủ động nhấc Z).
   - Mục Tỷ lệ (`Scale`) lưu kích thước gốc `baseDimensionsMm` làm mốc tham chiếu duy nhất để khi nhập `%` hoặc `X/Y/Z (mm)` nhiều lần liên tiếp không bị tích lũy sai số làm tròn.
6. **Phân Loại Màu Sắc Tree Support Theo `ExtrusionRole` Gốc Của OrcaSlicer**:
   - Chỉ tô màu hồng tím Support Interface (`#d946ef`) cho đúng `role === 6` (`SupportInterface`), và màu xanh lá cho thân cây chống `role === 5` (`Support`) — không suy đoán theo độ cao Z để tránh lem màu dọc thân cành nghiêng.
7. **Quy Chuẩn Next.js 16.3.8 (`AGENTS.md` & `src/proxy.ts`)**:
   - Giữ nguyên file `AGENTS.md`.
   - Mọi logic chặn route ở tầng Edge/Request đặt tại `src/proxy.ts` với hàm `export function proxy(request: NextRequest)` (không tạo `src/middleware.ts` vì Next.js 16 đã chuyển sang quy ước `proxy.ts`).

---

## 5. Danh Mục Cơ Sở Dữ Liệu Neon Postgres & Biến Môi Trường

### 5.1. 13 Bảng dữ liệu trên Neon Serverless PostgreSQL
Khởi tạo/cập nhật tự động qua `POST /api/neon/migrate` (yêu cầu đăng nhập `Strict Admin`):
1. `laymor_users_store`: Lưu danh sách tài khoản, mật khẩu băm `scrypt`, số dư ví `walletBalanceVnd`, `role`, `allowedModules`, `allowedFeatures`.
2. `wallet_transactions`: Lịch sử nạp ví VietQR, thanh toán đơn hàng, hoàn tiền hủy đơn, mã tham chiếu ngân hàng chống cộng đúp (`referenceCode`).
3. `shop_catalog_store`: Danh mục máy in 3D, cuộn nhựa, linh kiện, sản phẩm số Seller và số lượng tồn kho thực tế (`stockCount`).
4. `laymor_orders_store` & `orders`: Đơn mua hàng vật lý, đơn mua file số (chia doanh thu Escrow `92%` Seller / `8%` Sàn) và pipeline đơn đặt in xưởng Bambu Lab.
5. `system_config_store`: Cấu hình toàn cục do Admin chỉnh trên `/admin` (API Keys mã hóa/lưu DB, giá vốn vật tư, khấu hao xưởng, biên lợi nhuận, bật/tắt module).
6. `system_audit_logs`: Nhật ký kiểm toán mọi thao tác nhạy cảm của Admin, Webhook ngân hàng và thay đổi quyền hạn.
7. `ai_knowledge_rules`: Bộ quy tắc chẩn đoán lỗi in 3D thực tế của xưởng (phục vụ RAG & Preflight).
8. `ai_learning_cases`: Các ca học thực tế từ phiên mô phỏng và phản hồi kỹ thuật viên.
9. `models_3d`: Thư viện mô hình 3D & lịch sử job tạo 3D bằng AI.
10. `trends_analytics`: Chỉ số tốc độ tăng trưởng (Velocity) mẫu in 3D toàn cầu.
11. `crawler_sources`: Trạng thái và dữ liệu cào từ 8+ nền tảng (MakerWorld, Printables, Thingiverse, YouTube...).
12. `obsidian_vault_notes`: Ghi chú tri thức Markdown `[[Wiki-Links]]` đồng bộ hai chiều với GitHub.

### 5.2. Các biến môi trường cần thiết (`.env.local` & Vercel Dashboard)
- `DATABASE_URL` (hoặc `NEON_DATABASE_URL`): Chuỗi kết nối Neon Serverless Postgres.
- `AUTH_SECRET` (hoặc `NEXTAUTH_SECRET`): Khóa bí mật ký HMAC-SHA256 cho `laymor_sso_token` *(Khuyến nghị đặt chuỗi ngẫu nhiên ≥ 32 ký tự trên Vercel Production)*.
- `GEMINI_API_KEY`, `FAL_KEY`, `MESHY_API_KEY`: Khóa AI (có thể cấu hình qua biến môi trường hoặc nhập trực tiếp trong bảng `/admin` → lưu vào Neon `system_config_store`).
- `CLOUD_SLICER_WORKER_URL`: Mặc định kết nối `https://laymor3d-slicer-worker.fly.dev` (kèm `CLOUD_SLICER_SECRET` nếu bật xác thực worker).
- `VIETQR_WEBHOOK_SECRET` / `SEPAY_API_KEY`: Khóa xác thực chữ ký cổng đối soát chuyển khoản ngân hàng tự động `/api/payment/webhook`.
- `GITHUB_VAULT_SYNC_TOKEN`, `GITHUB_REPOSITORY`, `GITHUB_VAULT_BRANCH`: Đồng bộ Obsidian Vault lên GitHub.

---

## 6. Lộ Trình Tiếp Theo Đang Chờ Triển Khai (Backlog Ưu Tiên Cho Hội Thoại Mới)

Giai đoạn 1 (**Khóa bảo mật khẩn cấp `P0 + P1` cho API, Next.js Proxy & Giao diện thương mại `/3dsim`**) đã **HOÀN THÀNH 100%** tại commit `352b25d` và đã kiểm chứng trực tiếp trên `https://laymor3dcom.vercel.app`.

Các hạng mục tiếp theo có thể triển khai ngay khi người dùng yêu cầu:

### 🎯 Ưu tiên 1 — Giai đoạn 2 Thương Mại Hóa: Đóng Gói "Hộp Đen Server-Side" & Cơ Chế Quota / Credits AI
1. **Đưa công thức khớp luật lỗi chuyên sâu & báo giá chuẩn hóa hoàn toàn về Server-side**:
   - Tạo/nâng cấp endpoint `/api/slicing/preflight` để đánh giá tập luật `ai_knowledge_rules` ngay trên Server và chỉ trả về điểm an toàn + khuyến nghị thân thiện cho khách hàng (trình duyệt khách không bao giờ cần tải tập luật thô về client).
   - Bổ sung kiểm tra `AUTH_SECRET` bắt buộc trên môi trường `NODE_ENV === 'production'` (cảnh báo hoặc từ chối fallback secret mặc định nếu quên cấu hình trên Vercel).
2. **Thương mại hóa Quota AI (`AI 2D → 3D` & `AI Copilot Vision`)**:
   - Cấp hạn mức dùng thử miễn phí (ví dụ: `2–3` lượt AI Copilot / tài khoản mới) và tích hợp trừ điểm/tiền từ **Ví LAYMOR (`walletBalanceVnd`)** theo bảng giá `aiPricing` trong `/admin` khi gọi `/api/generate-3d` hoặc chẩn đoán ảnh lỗi chuyên sâu, tự động hoàn tiền nếu job AI bên thứ ba (`Fal.ai`/`Meshy`) thất bại.
3. **Luồng Đặt In Xưởng 1-Chạm Từ `/3dsim` Sang Giỏ Hàng / Thanh Toán (`/shop`)**:
   - Cho phép khách sau khi chỉnh màu nhựa, tỷ lệ Scale và xem báo giá trên `/3dsim` bấm **`Đặt In`** để chuyển thẳng tệp `.3MF` đã cấu hình + thông số khối lượng/thời gian sang đơn đặt in gia công xưởng và thanh toán VietQR liền mạch.

### 🎯 Ưu tiên 2 — Giai đoạn 3 Mở Rộng Vận Hành Thương Mại (Phase 8/8 Hoàn Thiện 100%)
1. **Rate-Limiting bền vững trên Serverless**:
   - Chuyển bộ đếm giới hạn tốc độ đăng nhập & gọi AI từ bộ nhớ RAM sang bảng Neon / Upstash Redis để chống brute-force trên môi trường đa instance Vercel.
2. **Vận chuyển, Thông báo Đơn hàng & Hóa đơn**:
   - Tích hợp tính phí giao hàng tự động (GHN / Viettel Post) theo khối lượng cuộn nhựa / kiện máy in.
   - Gửi thông báo trạng thái đơn in xưởng (*Đã tiếp nhận → Đang cắt lớp → Đang in trên Bambu Lab → Đóng gói → Đang giao*) qua Email / Zalo OA và hỗ trợ thông tin xuất hóa đơn VAT.

---

## 7. Lệnh Khởi Động Nhanh Cho Hội Thoại Mới

Khi bắt đầu hội thoại mới, Agent chỉ cần đọc file `context.md` này (kèm `AGENTS.md` và `GEMINI.md`), sau đó chạy lệnh kiểm tra trạng thái kho mã:

```powershell
$env:GCM_INTERACTIVE="never"; $env:GIT_TERMINAL_PROMPT="0"
git -c safe.directory=* status --short
git -c safe.directory=* log -n 5 --oneline
```

- Chạy môi trường phát triển đầy đủ:
  - Web chính + API (`http://localhost:3000`): `cmd /c "npm run dev"`
  - Build trọn bộ `3dsim` + `Next.js` trước khi commit/deploy: `cmd /c "npm run build:all"`

---

## 8. Cập Nhật 2026-12-30 — Vá Bảo Mật & Chuyển Tầng Lưu Trữ Tiền/Tài Khoản Sang Bảng Quan Hệ

> Các mục dưới đây THAY THẾ mô tả cũ ở phần 3 & 5 nếu mâu thuẫn.

- **Lưu trữ**: users / ví / giao dịch / đơn hàng / lệnh rút tiền / profile đã mở khóa / rate limit nằm trong các bảng `lm_*` (định nghĩa + migration tự chạy tại `src/backend/db/schema.ts`). Không còn giữ trong RAM và không ghi đè snapshot JSONB (`laymor_users_store`, `laymor_orders_store` chỉ còn để nhập 1 lần, cờ `lm_meta.legacy_import_v1`). Tài khoản / đơn / giao dịch mẫu KHÔNG được nhập.
- **Quy tắc tiền**: mọi cộng/trừ ví là 1 câu SQL nguyên tử hoặc `db.transaction([...])`; số dư có `CHECK (>= 0)`; mã tham chiếu ngân hàng `external_ref` UNIQUE; giá giỏ hàng tính lại ở server (`src/modules/shop/backend/cartPricing.ts`), không tin `priceVnd` / `totalAmountVnd` từ client. Đơn chuyển khoản/COD tạo ở trạng thái `pending`, chỉ đơn trả bằng ví là `paid`.
- **Dev không có DATABASE_URL**: tự dùng PGlite (`.pglite-dev/`). Production thiếu DB ⇒ API trả 503.
- **Admin chính** (`usr-admin-1`) tạo từ env `ADMIN_USERNAME` + `ADMIN_PASSWORD_HASH` (`npm run admin:hash`). Mật khẩu `hlcai_admin` cũ đã vô hiệu. Phân quyền chỉ theo `role` (không theo username). Mod không được đổi role / tạo user / chỉnh Admin.
- **Phiên đăng nhập**: bắt buộc `AUTH_SECRET` ≥ 32 ký tự trên production; token chỉ dùng để nhận diện `id`, quyền đọc lại từ DB mỗi request. Khách chưa đăng nhập ⇒ `user = null` (không còn "khách hàng mặc định").
- **Thanh toán**: thông tin ngân hàng lấy từ `NEXT_PUBLIC_PAYMENT_BANK_*`; nạp thử chỉ khi `ALLOW_SANDBOX_TOPUP=true`.
- **Fly.io worker đã NGỪNG** (tài khoản bị khóa do thanh toán); cắt lớp dùng OrcaSlicer WASM trên trình duyệt. Server chỉ gọi worker khi đặt `CLOUD_SLICER_WORKER_URL` (không còn mặc định fly.dev). Thư mục `cloud-slicer-worker/` đã xóa khỏi repo (2026-12-30), lấy lại từ lịch sử git nếu cần. Thông tin Fly ở phần 1–2 đã lỗi thời.
- **Test**: `npm test` (PGlite, `tests/money-flows.test.ts`).
- **Còn tồn**: catalog / tồn kho / seller products / vault vẫn ở `ShopService` (RAM + snapshot JSONB); trang pháp lý; CI; Sentry; SEO.
