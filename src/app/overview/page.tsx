'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Clock,
  Layers,
  Box,
  ShoppingBag,
  Cpu,
  Building2,
  Sparkles,
  ArrowUpRight,
  ChevronRight,
  Lock,
  BarChart3,
  Target,
  AlertCircle,
  Database,
  GitCompare,
  Users,
  Wrench,
  CalendarClock,
  Palette,
} from '@/components/icons/MinimalIcons';

type StepStatus = 'completed' | 'in_progress' | 'upcoming';

interface PhaseStep {
  code: string;
  title: string;
  description: string;
  status: StepStatus;
  deliverable: string;
}

interface ProjectPhase {
  id: string;
  phaseNumber: string;
  title: string;
  subtitle: string;
  timeline: string;
  progressPercent: number;
  status: 'completed' | 'active' | 'upcoming';
  statusLabel: string;
  businessValue: string;
  steps: PhaseStep[];
}

const PROJECT_PHASES: ProjectPhase[] = [
  {
    id: 'phase-1',
    phaseNumber: 'Phase 01',
    title: 'Chuẩn Hóa Nhận Diện Thương Hiệu LAYMOR, Giao Diện Phẳng Hover-Reveal & Tối Ưu UI/UX AI Studio',
    subtitle: 'Triển khai đầy đủ 8 trang Guideline UI/UX, Logo LAYMOR chính thức, UI phẳng không viền hiện khi hover, gom ô chọn màu nhựa dropdown, tooltip rê chuột và bộ điều khiển Scale 10%–500%',
    timeline: 'Giai đoạn 1 • Đã hoàn tất 8 trang Guideline & Đợt tối ưu UI/UX 09/12/2026',
    progressPercent: 98,
    status: 'active',
    statusLabel: 'Đạt 98% (Đã hoàn tất UI phẳng, Dropdown màu, Tooltip & Scale mới)',
    businessValue:
      'Đồng bộ hoàn toàn diện mạo thương hiệu LAYMOR (From layers to form), tinh gọn bảng thông số AI Studio & 3DSim bằng ô chọn màu dropdown, giải thích thông số khi rê chuột (Portal Hover Tooltip) và phong cách nút phẳng hiện đại.',
    steps: [
      {
        code: 'Bước 1.1',
        title: 'Phác thảo luồng ý tưởng & cấu trúc trang sơ bộ',
        description:
          'Xây dựng kịch bản mẫu từ lúc người dùng xem mô hình 3D, thử nghiệm mô phỏng cho đến bước đặt hàng dự kiến.',
        status: 'completed',
        deliverable: 'Sơ đồ luồng nghiệp vụ bản nháp',
      },
      {
        code: 'Bước 1.2',
        title: 'Tích hợp bộ Logo LAYMOR chính thức & hệ thống Icon Minimalist CAD độc quyền',
        description:
          'Tự động cắt chuẩn và điều chỉnh kích thước bộ Logo LAYMOR (Wordmark cuộn nhựa 3D, Emblem 3 lớp & Full Logo) kết hợp hệ thống Icon Minimalist CAD 16x16 tự thiết kế riêng.',
        status: 'completed',
        deliverable: 'Bộ Logo LAYMOR & Icon Minimalist CAD riêng',
      },
      {
        code: 'Bước 1.3',
        title: 'Triển khai Header 5 mục, Cây thư mục Mega-Menu & Trang chủ 5 Banner dịch vụ theo PDF khách gửi',
        description:
          'Xây dựng thanh điều hướng HOME / SHOP / AI STUDIO (New) / MAKERS CLUB / ABOUT kèm Mega-Menu chọn hãng nền xanh + dấu ">", 5 Banner dịch vụ kèm nút MUA NGAY, khối Về LAYMOR 4 trụ cột và giao diện 2 AI Tool (2D→3D & Mô phỏng in 3D).',
        status: 'completed',
        deliverable: 'Header Mega-Menu & Trang chủ chuẩn Guideline PDF',
      },
      {
        code: 'Bước 1.4',
        title: 'Chuẩn hóa Cửa hàng kiểu Bambu Store, trang Makers Club, About & Footer Halocom E-commerce',
        description:
          'Bổ sung danh mục Máy in 3D (Bambu Lab A1/A2L/H2D/X2D/P2S, Creator 5 Pro, Snapmaker U1, Creality i8/i7/K3, Elegoo Carbon 2 Combo), Nhựa in 3D, Linh kiện và Footer Công ty TNHH Halocom E-commerce (Showroom Urban Green Thủ Đức).',
        status: 'completed',
        deliverable: 'Giao diện Shop, Makers Club, About & Footer chính thức',
      },
    ],
  },
  {
    id: 'phase-2',
    phaseNumber: 'Phase 02',
    title: 'Khung Không Gian 3D, Xoay Đồng Tâm, Di Chuyển 3 Trục, Tua Nhanh 1000x & Vỏ Cây Tree Support 3D Lofted',
    subtitle: 'WebGL2 Volumetric Bead Shader, xoay đồng tâm quanh tâm hình học (0,0,0), di chuyển tự do X/Y/Z, tua 200x–1000x, sửa treo 18%, chống OOM và vỏ cây chống 3D Lofted Manifold',
    timeline: 'Giai đoạn 2 • Đã hoàn tất Xoay đồng tâm 3D, Di chuyển 3 trục, Tua 1000x & Chống OOM (12/2026)',
    progressPercent: 99,
    status: 'active',
    statusLabel: 'Đạt 99% (Đã hoàn tất Xoay đồng tâm, Di chuyển 3 trục, Tua 1000x & Sửa OOM/18%)',
    businessValue:
      'Đảm bảo nạp mượt mà tệp .3MF/.STL nặng (>1M tam giác) không tràn RAM OOM, không treo Tree Support 18%, xoay đồng tâm và di chuyển tự do 3 trục X/Y/Z, tua nhanh tới 1000x và bám khít bàn in 0.000mm.',
    steps: [
      {
        code: 'Bước 2.1',
        title: 'Khung quan sát 3D đa chi tiết / đa khay in (Multi-Part & Multi-Plate), Chống OOM & Đồng bộ /studio ↔ /3dsim',
        description:
          'Hỗ trợ đọc tệp .3MF/.STL/.GCode dung lượng lớn với trình đọc streaming chống tràn RAM (giới hạn 8 luồng WASM pthreads), tách cụm chi tiết Multi-Plate và đồng bộ hai chiều giữa AI Studio và Buồng giả lập.',
        status: 'completed',
        deliverable: 'Khung 3D Chống OOM, Multi-Plate & Cầu nối (/studio ↔ /3dsim)',
      },
      {
        code: 'Bước 2.2',
        title: 'Bộ cắt lớp 2D-SDF Web Worker, Volumetric Bead Shader & Tốc độ tua mô phỏng 1x – 1000x',
        description:
          'Cắt lớp đa luồng 2D-SDF kết hợp O(S) Zero-Drop, tái tạo sợi nhựa khối 3D theo từng lớp và mở rộng dải tốc độ tua mô phỏng lên tới 200x, 500x, 1000x mượt mà nhờ giới hạn bước thời gian an toàn.',
        status: 'completed',
        deliverable: '2D-SDF Slicer, Volumetric Shader & Tua nhanh 1000x',
      },
      {
        code: 'Bước 2.3',
        title: 'Xoay đồng tâm 3D quanh tâm hình học, Di chuyển tự do 3 trục X/Y/Z & Tỷ lệ Scale 10%–500%',
        description:
          'Chuẩn hóa tâm xoay về đúng tâm hình học (0,0,0), hỗ trợ kéo Gizmo 3 trục X/Y/Z hoặc Shift + kéo chuột, nhập trực tiếp % & mm cho Scale (10%–500%, 0 sai số làm tròn) và căn đáy bàn in 0.000mm.',
        status: 'completed',
        deliverable: 'Xoay đồng tâm, Di chuyển 3 trục & Scale 10%–500%',
      },
      {
        code: 'Bước 2.4',
        title: 'Tree Support 3D Multi-Layer Contour Lofting, Sửa dứt điểm treo 18% & Phân loại Interface role===6',
        description:
          'Nối lưới vỏ cây 3D liền khối chuẩn Bambu Organic (gốc 5.8–10mm), tách chuẩn xác đệm tiếp xúc role===6 không lem màu và xử lý triệt để lỗi treo thanh tiến trình ở 18% trên các mô hình phức tạp.',
        status: 'completed',
        deliverable: 'Vỏ Cây 3D Lofted Manifold ổn định 100% không treo',
      },
    ],
  },
  {
    id: 'phase-3',
    phaseNumber: 'Phase 03',
    title: 'Xuất .3MF Bambu Studio v2 Lưới Kín 2-Manifold, Khớp Định Lượng Nhựa/Giờ In, Cloud Slicer & AI Tự Học',
    subtitle: 'Xuất tệp .3MF hàn đỉnh 2-manifold (0 cạnh hở, <60k tam giác) cắt lớp trực tiếp trên Bambu Studio không lỗi, khớp khối lượng nhựa g/m & thời gian in X1C/P1S, kèm Cloud OrcaSlicer Fly.io',
    timeline: 'Giai đoạn 3 • Đã chuẩn hóa .3MF 2-Manifold & Khớp định lượng Bambu Studio (12/2026)',
    progressPercent: 97,
    status: 'active',
    statusLabel: 'Đạt 97% (Chuẩn hóa .3MF v2 2-Manifold & Khớp gram nhựa Bambu Lab)',
    businessValue:
      'Tệp .3MF xuất từ Web (kèm hoặc tách Tree Support) đạt cấu trúc lưới kín 2-manifold chuẩn Bambu Studio v2, nạp vào máy cắt lớp in ngay không còn báo lỗi xung đột đường chạy dao hay lệch số gram nhựa.',
    steps: [
      {
        code: 'Bước 3.1',
        title: 'Hoàn thiện bộ thông số chuẩn Bambu Studio kèm Hover Tooltip & Dropdown màu nhựa tinh gọn',
        description:
          'Đồng bộ đầy đủ nhóm thông số Bambu Lab X1C/P1S, gom chọn màu nhựa vào 1 ô dropdown và chuyển toàn bộ mô tả kỹ thuật sang tooltip khi rê chuột giúp giao diện sạch thoáng.',
        status: 'completed',
        deliverable: 'Bộ thông số Bambu Studio & Hover Tooltip UI',
      },
      {
        code: 'Bước 3.2',
        title: 'Xuất tệp .3MF Lưới Kín 2-Manifold Multi-Part & Vận hành Cloud Slicer Worker (Fly.io Singapore)',
        description:
          'Hàn đỉnh lưới .3MF (0.0005mm), trục Z-up det=+1, đóng gói Multi-Part <components> cho Tree Support kín nước (<60k tam giác, 0 cạnh hở, 0 lớp rỗng) kết hợp Headless OrcaSlicer v2.2.0 C++ trên Fly.io.',
        status: 'completed',
        deliverable: 'Xuất .3MF v2 2-Manifold & Fly.io Cloud Slicer',
      },
      {
        code: 'Bước 3.3',
        title: 'Đặc trưng hình học 12 chiều (Geometry Fingerprint), AI Tự học RAG & Đồng bộ Cloud',
        description:
          'Trích xuất thể tích tứ diện có dấu chuẩn xác, diện tích bám bàn, trọng tâm và điểm thắt cổ chai; kết hợp AI Tư vấn đối chiếu độ tương đồng Cosine với các ca in lịch sử, đồng bộ lên Supabase Cloud và Google Drive/Sheets.',
        status: 'completed',
        deliverable: 'Geometry Fingerprint 12D, AI RAG & Cloud Sync',
      },
      {
        code: 'Bước 3.4',
        title: 'Khớp chuẩn khối lượng nhựa (Model/Support g & m) và thời gian in động học với Bambu Studio',
        description:
          'Đã đồng bộ hồ sơ 0.20mm Standard @BBL X1C + Bambu PLA Basic (1.26 g/cm³, 2 vòng tường, 5 lớp nóc), tách chuẩn gram Model/Support theo G-code E và ước lượng thời gian in động học sát thực tế.',
        status: 'completed',
        deliverable: 'Chuẩn định lượng nhựa (g/m) & Thời gian in Bambu Lab',
      },
    ],
  },
  {
    id: 'phase-4',
    phaseNumber: 'Phase 04',
    title: 'Xây Dựng Tính Năng Đối Chiếu Thông Số Đa Phiên & Kiểm Định Nghiệm Thu QC',
    subtitle: 'So sánh song song 2–4 cấu hình lịch sử, tô sáng biến động Churn, khóa mốc chuẩn QC và xuất biên bản nghiệm thu .JSON',
    timeline: 'Giai đoạn 4 • Đã hoàn tất Đối chiếu song song 2–4 phiên, Khóa QC & Xuất Biên bản JSON',
    progressPercent: 88,
    status: 'active',
    statusLabel: 'Đạt 88% (Đã có So sánh 2–4 phiên, Khóa QC & Xuất JSON)',
    businessValue:
      'Giúp kỹ sư và khách hàng đặt 2–4 phiên cấu hình lên bàn cân song song, phát hiện tức thì sự chênh lệch thời gian in, khối lượng nhựa, số nhánh Tree Support và xuất biên bản nghiệm thu QC chuẩn xác.',
    steps: [
      {
        code: 'Bước 4.1',
        title: 'Phát triển công cụ đối chiếu song song đa phiên (2–4 Session Side-by-Side Matrix)',
        description:
          'Cho phép chọn trực tiếp từ 2 đến 4 phiên chạy trong Simulation Run Logs để đối chiếu song song thời gian in, gram nhựa, độ dài sợi, số cây chống, tỷ lệ lỗi và toàn bộ thông số cắt lớp kèm nút khôi phục 1 chạm.',
        status: 'completed',
        deliverable: 'Ma trận đối chiếu song song 2–4 cấu hình',
      },
      {
        code: 'Bước 4.2',
        title: 'Kiểm định vật lý FDM & Đối chiếu ngưỡng chuẩn Bambu Studio',
        description:
          'Tự động kiểm tra giới hạn lưu lượng đùn Hotend (Volumetric Flow), nhiệt độ chuyển thủy tinh, độ mảnh lật mẫu và đối chiếu với hồ sơ chuẩn qua API /api/v1/physics/sanity-check.',
        status: 'completed',
        deliverable: 'Bộ kiểm định vật lý FDM & Cảnh báo sai lệch',
      },
      {
        code: 'Bước 4.3',
        title: 'Theo dõi lịch sử biến động thông số (Parameter Churn) & Khóa mốc chuẩn (Khóa QC)',
        description:
          'Tự động phát hiện và tô sáng các thông số bị thay đổi giữa các phiên chạy, hỗ trợ đánh dấu khóa phiên chuẩn (QC Baseline Lock) và đồng bộ nhật ký lên Cloud & Google Sheets.',
        status: 'completed',
        deliverable: 'Tính năng Khóa QC & Tô sáng biến động Churn',
      },
      {
        code: 'Bước 4.4',
        title: 'Xuất biên bản đối chiếu nghiệm thu chất lượng (.JSON QC Audit Report)',
        description:
          'Tự động tổng hợp và tải xuống tệp Biên bản nghiệm thu QC (.JSON) chứa đầy đủ mốc chuẩn Baseline, bảng chênh lệch thông số và chỉ số dự toán giữa các phiên chạy.',
        status: 'completed',
        deliverable: 'Trình xuất Biên bản Nghiệm thu QC (.JSON)',
      },
    ],
  },
  {
    id: 'phase-5',
    phaseNumber: 'Phase 05',
    title: 'Hệ Thống Đăng Nhập Cô Lập Đa Phiên HMAC SSO, Băm Mật Khẩu scrypt & Phân Quyền Chi Tiết',
    subtitle: 'Cô lập hoàn toàn phiên làm việc từng người dùng qua cookie HMAC-SHA256, băm mật khẩu scrypt, phân quyền từng vùng chức năng và lưu trữ Neon Postgres',
    timeline: 'Giai đoạn 5 • Đã hoàn tất Cô lập phiên đa người dùng HMAC SSO, scrypt & Neon Store',
    progressPercent: 88,
    status: 'active',
    statusLabel: 'Đạt 88% (Đã cô lập phiên HMAC SSO & Mã hóa scrypt)',
    businessValue:
      'Đảm bảo hàng trăm tài khoản khách hàng, Seller và Admin đăng nhập song song không bao giờ bị ghi đè phiên của nhau; mật khẩu được băm scrypt an toàn và lưu trữ bền vững trên Neon Postgres.',
    steps: [
      {
        code: 'Bước 5.1',
        title: 'Cô lập phiên đa người dùng bằng HMAC SSO Cookie & Băm mật khẩu scrypt trên Neon Postgres',
        description:
          'Xác thực độc lập từng request qua resolveRequestActiveUser(req) từ token ký HMAC-SHA256, băm mật khẩu bằng crypto.scryptSync + timingSafeEqual, ẩn hoàn toàn trường mật khẩu và đồng bộ bảng laymor_users_store.',
        status: 'completed',
        deliverable: 'Cô lập phiên đa người dùng HMAC SSO & scrypt',
      },
      {
        code: 'Bước 5.2',
        title: 'Công cụ tạo tài khoản trải nghiệm & Tắt/Mở từng vùng hiển thị, từng chức năng theo người dùng',
        description:
          'Cho phép Admin tạo tài khoản người dùng mới và cấu hình chi tiết từng vùng giao diện tài khoản đó được phép nhìn thấy cũng như từng chức năng cụ thể được phép sử dụng.',
        status: 'completed',
        deliverable: 'Bảng kiểm soát vùng hiển thị & quyền chức năng',
      },
      {
        code: 'Bước 5.3',
        title: 'Quyền Admin truy cập, kiểm duyệt & chỉnh sửa kho tri thức của bộ giả lập',
        description:
          'Admin có toàn quyền xem, chỉnh sửa nội dung giải thích, phê duyệt kích hoạt hoặc xóa các quy tắc lỗi do người dùng gửi về cơ sở dữ liệu tri thức.',
        status: 'completed',
        deliverable: 'Trình quản trị Tri thức Giả lập (Admin)',
      },
      {
        code: 'Bước 5.4',
        title: 'Hoàn thiện phân hệ điều phối ca làm việc cho Nhân viên xưởng & Đối tác',
        description:
          'Tiếp tục mở rộng các màn hình nghiệp vụ chuyên sâu cho nhân viên vận hành dàn máy in tại xưởng và đối tác kiểm duyệt mẫu.',
        status: 'in_progress',
        deliverable: 'Phân hệ Nghiệp vụ Nhân viên & Đối tác',
      },
    ],
  },
  {
    id: 'phase-6',
    phaseNumber: 'Phase 06',
    title: 'Thương Mại Điện Tử Thực Tế, Webhook Ngân Hàng VietQR & Quản Trị Kho Vật Tư Neon Postgres',
    subtitle: 'Đối soát tự động giao dịch nạp ví qua Webhook SePay/Casso/PayOS, khóa chống giả mạo số dư và tự động trừ/hoàn tồn kho cuộn nhựa thực tế trên Neon Postgres',
    timeline: 'Giai đoạn 6 • Đã vận hành Webhook VietQR 24/7 & Khấu trừ tồn kho thực tế trên Neon',
    progressPercent: 78,
    status: 'active',
    statusLabel: 'Đạt 78% (Đã có Webhook VietQR & Kho vật tư Neon)',
    businessValue:
      'Vận hành khép kín dòng tiền và kho hàng thực tế: tự động cộng ví khi ngân hàng báo có qua VietQR Webhook, chặn đặt quá số lượng tồn kho và tự động hoàn kho + hoàn ví khi khách hủy đơn.',
    steps: [
      {
        code: 'Bước 6.1',
        title: 'Cổng Webhook đối soát ngân hàng tự động (SePay / Casso / PayOS) & Khóa an toàn giao dịch',
        description:
          'Triển khai /api/payment/webhook xác thực chữ ký HMAC/API-Key, chống nhân đôi mã tham chiếu, tự động cộng ví theo nội dung 3DHUB NAP, khóa sửa số tiền từ client và tự động polling 4 giây trên TopUpModal.',
        status: 'completed',
        deliverable: 'Webhook Ngân hàng VietQR 24/7 & Khóa chống giả mạo',
      },
      {
        code: 'Bước 6.2',
        title: 'Đồng bộ Kho vật liệu & Phụ kiện lên Neon Postgres (shop_catalog_store) kèm Trừ/Hoàn tồn kho tự động',
        description:
          'Lưu trữ bền vững danh mục cuộn nhựa, phụ kiện, tài sản 3D và lệnh rút tiền Seller trên Neon Postgres; tự động chặn đơn vượt tồn, trừ stockCount khi thanh toán và hoàn lại tồn kho khi hủy đơn.',
        status: 'completed',
        deliverable: 'Kho vật tư Neon Postgres & Khấu trừ tồn kho thực tế',
      },
      {
        code: 'Bước 6.3',
        title: 'Hoàn thiện luồng thanh toán giỏ hàng, ký quỹ Seller Escrow (92%/8%) & lưu trữ đơn hàng Neon',
        description:
          'Cô lập ví điện tử theo từng tài khoản, tự động chia doanh thu ký quỹ Seller sau phí sàn 8% và lưu đồng thời đơn hàng vào bảng laymor_orders_store & orders trên Neon Postgres.',
        status: 'completed',
        deliverable: 'Luồng Đặt hàng, Ký quỹ Seller & Lưu đơn Neon',
      },
      {
        code: 'Bước 6.4',
        title: 'Hệ thống thông báo đẩy đa kênh (Email / Zalo OA) theo tiến độ đơn hàng',
        description:
          'Gửi thông báo tự động qua Email/Zalo khi đơn hàng chuyển qua từng công đoạn: Đã duyệt file → Đang in → Đang xử lý hậu kỳ → Đã bàn giao vận chuyển.',
        status: 'upcoming',
        deliverable: 'Hệ thống thông báo tiến độ tự động đa kênh',
      },
    ],
  },
  {
    id: 'phase-7',
    phaseNumber: 'Phase 07',
    title: 'Thử Nghiệm Vận Hành Thực Tế Tại Xưởng (Pilot & Stress-Test)',
    subtitle: 'Đã hoàn tất Stress-Test OOM trên mô hình >1M tam giác và đối chiếu thực tế tệp .3MF xuất từ Web qua Bambu Studio',
    timeline: 'Giai đoạn 7 • Đang triển khai Stress-Test & Pilot cắt lớp thực tế (12/2026)',
    progressPercent: 45,
    status: 'active',
    statusLabel: 'Đạt 45% (Đã hoàn tất Stress-Test OOM & Đối chiếu in Bambu Studio)',
    businessValue:
      'Đảm bảo tệp .3MF xuất từ Web chịu tải tốt với mô hình phức tạp hàng triệu đa giác, nạp thẳng vào Bambu Studio tại xưởng không lỗi lưới và khớp sát khối lượng vật tư thực tế.',
    steps: [
      {
        code: 'Bước 7.1',
        title: 'Chạy thử nghiệm thực tế (Pilot Run) xuất .3MF sang máy cắt lớp Bambu Studio & chuỗi đơn hàng mẫu',
        description:
          'Đã kiểm thử xuất .3MF kèm Tree Support trên các mẫu phức tạp (như Skarr - Tiny Terror) đưa trực tiếp vào Bambu Studio cắt lớp thành công 100%, khớp khối lượng nhựa (~247g); đang tiếp tục vận hành chuỗi đơn mẫu tại xưởng.',
        status: 'in_progress',
        deliverable: 'Báo cáo nghiệm thu vận hành Pilot & Đối chiếu Bambu Studio',
      },
      {
        code: 'Bước 7.2',
        title: 'Kiểm thử chịu tải bộ nhớ & hiệu năng cắt lớp (OOM & Heavy Mesh Stress Testing)',
        description:
          'Đã hoàn tất kiểm thử chịu tải với tệp 3D dung lượng lớn: tối ưu giới hạn 8 WASM pthreads, streaming G-code parser chống tràn RAM (OOM) và xử lý triệt để lỗi treo Tree Support ở 18%.',
        status: 'completed',
        deliverable: 'Chứng nhận chịu tải mẫu nặng & Chống tràn bộ nhớ OOM',
      },
      {
        code: 'Bước 7.3',
        title: 'Chuẩn hóa quy trình xử lý sự cố & đơn hàng lỗi tại xưởng',
        description:
          'Xây dựng quy trình bù đắp vật tư, in lại và phân bổ lại máy in khi xảy ra sự cố kỹ thuật trong quá trình sản xuất.',
        status: 'upcoming',
        deliverable: 'Quy trình quản trị rủi ro sản xuất',
      },
      {
        code: 'Bước 7.4',
        title: 'Đào tạo nhân sự vận hành & hoàn thiện tài liệu hướng dẫn',
        description:
          'Tập huấn cho đội ngũ nhân viên xưởng, bộ phận chăm sóc khách hàng và quản trị viên sử dụng thành thạo từng phân hệ.',
        status: 'upcoming',
        deliverable: 'Bộ quy chuẩn vận hành nội bộ (SOP)',
      },
    ],
  },
  {
    id: 'phase-8',
    phaseNumber: 'Phase 08',
    title: 'Nghiệm Thu Toàn Diện & Thương Mại Hóa Quy Mô Lớn',
    subtitle: 'Hoàn tất kiểm toán bảo mật, kết nối đối tác giao vận toàn quốc và ra mắt chính thức (Official Launch)',
    timeline: 'Giai đoạn 8 • Lộ trình dài hạn',
    progressPercent: 0,
    status: 'upcoming',
    statusLabel: 'Lộ trình dài hạn (0%)',
    businessValue:
      'Đưa nền tảng vào khai thác thương mại chính thức trên toàn quốc sau khi đã hoàn thiện toàn bộ dữ liệu, tính năng và giao diện.',
    steps: [
      {
        code: 'Bước 8.1',
        title: 'Kiểm toán bảo mật dữ liệu & an toàn giao dịch toàn diện',
        description:
          'Rà soát toàn bộ lỗ hổng bảo mật, cơ chế phân quyền tài khoản và an toàn dữ liệu bản quyền trước khi mở rộng công khai.',
        status: 'upcoming',
        deliverable: 'Chứng nhận nghiệm thu an toàn hệ thống',
      },
      {
        code: 'Bước 8.2',
        title: 'Tích hợp tự động với các đơn vị giao vận toàn quốc',
        description:
          'Kết nối tự động tạo vận đơn, tính cước phí vận chuyển thực tế và đồng bộ hành trình giao hàng về tài khoản khách hàng.',
        status: 'upcoming',
        deliverable: 'Hệ thống điều phối giao vận tự động',
      },
      {
        code: 'Bước 8.3',
        title: 'Mở rộng mạng lưới đối tác thiết kế & xưởng vệ tinh',
        description:
          'Thu hút cộng đồng nhà thiết kế 3D đóng góp mẫu bản quyền và kết nối thêm năng lực máy in từ các xưởng đối tác.',
        status: 'upcoming',
        deliverable: 'Mạng lưới đối tác thương mại mở rộng',
      },
      {
        code: 'Bước 8.4',
        title: 'Ra mắt chính thức (Official Commercial Launch)',
        description:
          'Chuyển đổi hoàn toàn từ giai đoạn thử nghiệm sang vận hành thương mại chính thức kèm các chiến dịch phát triển thị trường.',
        status: 'upcoming',
        deliverable: 'Hệ sinh thái thương mại chính thức',
      },
    ],
  },
];

const CURRENT_FOCUS_AREAS = [
  {
    title: '1. Chuẩn Hóa UI/UX LAYMOR, UI Phẳng Hover-Reveal, Dropdown Màu Nhựa & Hover Tooltip',
    status: 'Đạt 98% (Đã cập nhật 09/12)',
    desc: 'Đã hoàn tất 8 trang Guideline UI/UX, phong cách nút phẳng không viền hiện khi hover, gom chọn màu nhựa thành 1 ô dropdown, chuyển mô tả thông số sang Portal Hover Tooltip và nâng cấp mục Scale 10%–500% không trôi sai số.',
    icon: Palette,
    badgeColor: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  {
    title: '2. Xoay Đồng Tâm 3D, Di Chuyển 3 Trục, Tua 1000x, Sửa Treo 18% & Chống OOM Mẫu Nặng',
    status: 'Đạt 99% (Ổn định mẫu >1M tris)',
    desc: 'Đã chuẩn hóa tâm xoay về đúng tâm hình học (0,0,0), di chuyển tự do X/Y/Z, tua nhanh 200x/500x/1000x, giới hạn 8 WASM pthreads + streaming parser chống tràn RAM OOM và sửa dứt điểm lỗi treo Tree Support 18%.',
    icon: Cpu,
    badgeColor: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  {
    title: '3. Xuất .3MF v2 Lưới Kín 2-Manifold & Khớp Tuyệt Đối Định Lượng Nhựa / Giờ In Bambu Studio',
    status: 'Đạt 97% (Khớp Bambu Studio)',
    desc: 'Tệp .3MF xuất kèm Tree Support đạt chuẩn 2-manifold (0 cạnh hở, <60k tam giác, Multi-Part <components>), nạp thẳng vào Bambu Studio cắt lớp không lỗi và khớp sát gram nhựa (Model/Support) với 0.20mm Standard @BBL X1C.',
    icon: Database,
    badgeColor: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  {
    title: '4. Đối Chiếu Đa Cấu Hình (2–4 Phiên), Khóa QC .JSON & Cô Lập Phiên HMAC SSO + scrypt',
    status: 'Đạt 88% (Bảo mật & QC)',
    desc: 'So sánh song song 2–4 phiên chạy lịch sử, tô sáng thông số lệch (Churn), xuất biên bản QC (.JSON), đồng thời cô lập hoàn toàn phiên làm việc bằng cookie HMAC-SHA256 và băm mật khẩu scrypt trên Neon Postgres.',
    icon: GitCompare,
    badgeColor: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  {
    title: '5. Cổng Webhook VietQR 24/7, Kho Vật Tư Neon Postgres & Pilot Thực Tế Tại Xưởng',
    status: 'Phase 06: 78% • Phase 07: 45%',
    desc: 'Đã vận hành đối soát nạp ví tự động SePay/Casso/PayOS, khấu trừ/hoàn tồn kho thực tế trên Neon Postgres và khởi động Pilot đối chiếu các mẫu phức tạp xuất từ Web sang dàn máy in Bambu Lab.',
    icon: Wrench,
    badgeColor: 'bg-cyan-50 text-cyan-800 border-cyan-200',
  },
];

const BUSINESS_MODULES = [
  {
    name: 'Giao Diện Thương Hiệu LAYMOR, UI Phẳng, Dropdown Màu & Hover Tooltip',
    role: 'Đã hoàn tất 8 trang Guideline UI/UX, UI nút phẳng hover-reveal, gom chọn màu nhựa thành 1 ô dropdown và chuyển giải thích thông số sang rê chuột (Portal Tooltip)',
    progress: 98,
    status: 'Đã cập nhật 09/12',
    statusStyle: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    href: '/',
    icon: Palette,
  },
  {
    name: 'Không Gian AI Studio, Scale 10%–500% Không Trôi Sai Số & Lofted Support (/studio)',
    role: 'Đồng bộ hai chiều với /3dsim, Scale 10%–500% đồng bộ 2 chiều (% ↔ X/Y/Z mm, 0 sai số làm tròn), dropdown màu nhựa, hover tooltip & đặc trưng 12D',
    progress: 96,
    status: 'Hoạt động ổn định',
    statusStyle: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    href: '/studio',
    icon: Sparkles,
  },
  {
    name: 'Buồng Giả Lập 3DSim, Xuất .3MF 2-Manifold, Xoay Đồng Tâm & Chống OOM (/3dsim)',
    role: 'Xoay đồng tâm 3D, di chuyển tự do X/Y/Z, tua 200x–1000x, chống OOM & treo 18%, xuất .3MF v2 2-manifold khớp chuẩn gram nhựa & giờ in Bambu Studio X1C/P1S',
    progress: 98,
    status: 'Hoạt động ổn định',
    statusStyle: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    href: '/3dsim',
    icon: Cpu,
    isExternalSpa: true,
  },
  {
    name: 'Ma Trận Đối Chiếu Đa Cấu Hình (2–4 Phiên) & Biên Bản QC (.JSON)',
    role: 'So sánh song song 2–4 phiên lịch sử, tô sáng biến động thông số Churn, khóa mốc chuẩn QC, kiểm định vật lý FDM & xuất biên bản .JSON',
    progress: 88,
    status: 'Hoạt động ổn định',
    statusStyle: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    href: '/3dsim',
    icon: GitCompare,
    isExternalSpa: true,
  },
  {
    name: 'Hệ Thống Đăng Nhập Cô Lập Đa Phiên HMAC SSO, scrypt & Quản Trị (/admin)',
    role: 'Cô lập phiên từng người dùng bằng HMAC SSO cookie, băm mật khẩu scrypt, lưu trữ Neon Postgres, phân quyền từng vùng hiển thị & duyệt kho tri thức',
    progress: 88,
    status: 'Hoạt động ổn định',
    statusStyle: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    href: '/admin',
    icon: Users,
  },
  {
    name: 'Cửa Hàng Kho Vật Tư Neon, Ví Cô Lập & Webhook VietQR 24/7 (/shop)',
    role: 'Đã đồng bộ Shop Catalog & Đơn hàng lên Neon Postgres, tự động trừ/hoàn tồn kho vật tư khi đặt/hủy đơn và đối soát nạp ví qua Webhook SePay/Casso/PayOS',
    progress: 78,
    status: 'Đã nối DB & Webhook',
    statusStyle: 'bg-cyan-50 text-cyan-800 border-cyan-200',
    href: '/shop',
    icon: ShoppingBag,
  },
  {
    name: 'Pilot Cắt Lớp Thực Tế Tại Xưởng (Phase 07) & Giao Vận Toàn Quốc',
    role: 'Đã hoàn tất Stress-Test mẫu >1M tam giác và đối chiếu tệp .3MF trên Bambu Studio thực tế; bước kế tiếp là hoàn thiện SOP xưởng & kết nối API GHN/Viettel Post',
    progress: 45,
    status: 'Đang chạy Pilot',
    statusStyle: 'bg-amber-50 text-amber-800 border-amber-200',
    href: '/admin',
    icon: Building2,
  },
];

export default function InvestorOverviewPage() {
  const [selectedPhaseId, setSelectedPhaseId] = useState<string>('all');

  const filteredPhases =
    selectedPhaseId === 'all'
      ? PROJECT_PHASES
      : PROJECT_PHASES.filter((p) => p.id === selectedPhaseId);

  return (
    <div className="space-y-8 pb-12">
      {/* 1. EXECUTIVE HERO BANNER */}
      <section className="rounded-[32px] vision-glass-panel border border-slate-200/90 bg-white/90 p-6 sm:p-10 shadow-[0_20px_50px_rgba(15,23,42,0.06)] relative overflow-hidden">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-8">
          <div className="max-w-3xl space-y-4">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold tracking-wide uppercase">
              <CalendarClock className="w-4 h-4 text-amber-600" />
              <span>Báo Cáo Tiến Độ Dự Án • Cập Nhật 14/12/2026 (Beta v2.8)</span>
            </div>

            <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-slate-900 leading-tight">
              Tổng Quan Lộ Trình 8 Giai Đoạn &amp; Tiến Độ Thực Tế{' '}
              <span className="bg-gradient-to-r from-cyan-600 to-sky-600 bg-clip-text text-transparent">
                Dự Án LAYMOR 3D
              </span>
            </h1>

            <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
              Dự án hiện đang ở <strong>Giai đoạn Thử nghiệm Hoàn thiện &amp; Pilot Thực Tế (Beta v2.8 ~81% toàn lộ trình 8 Phase)</strong>. Đợt nâng cấp tháng 12/2026 (v2.8.0) đã hoàn tất{' '}
              <strong>xuất tệp .3MF Bambu Studio v2 lưới kín 2-manifold (0 cạnh hở, &lt;60k tam giác) khớp chuẩn khối lượng nhựa (g/m) &amp; thời gian in thực tế với Bambu Lab X1C/P1S</strong>,{' '}
              <strong>triệt tiêu hoàn toàn lỗi tràn bộ nhớ OOM &amp; lỗi treo Tree Support 18% trên mô hình &gt;1 triệu tam giác</strong>,{' '}
              <strong>bổ sung xoay đồng tâm 3D quanh tâm hình học, di chuyển tự do 3 trục X/Y/Z, tua nhanh 200x–1000x</strong>, cùng{' '}
              <strong>đợt tinh gọn UI/UX mới nhất (nút phẳng hover-reveal, gom chọn màu nhựa thành 1 ô dropdown, giải thích thông số khi rê chuột và nâng cấp Scale 10%–500% không trôi sai số)</strong>. Hệ thống đang tiếp tục{' '}
              <strong>vận hành Pilot tại xưởng (Phase 07 đạt 45%)</strong> hướng tới kết nối giao vận toàn quốc (Phase 08).
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href="/"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-gradient-to-r from-cyan-600 to-sky-600 text-white text-xs font-bold shadow-sm hover:opacity-95 transition-all"
              >
                <Box className="w-4 h-4" />
                <span>Xem Bản Nháp Trang Chủ</span>
              </Link>
              <a
                href="/3dsim"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-cyan-50 hover:bg-cyan-100 text-cyan-900 border border-cyan-200 text-xs font-bold transition-all"
              >
                <Cpu className="w-4 h-4 text-cyan-600" />
                <span>Mở Buồng Giả Lập Thử Nghiệm (/3dsim)</span>
                <ArrowUpRight className="w-3.5 h-3.5 text-cyan-600" />
              </a>
              <Link
                href="/studio"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 text-xs font-semibold transition-all"
              >
                <Sparkles className="w-4 h-4 text-slate-600" />
                <span>Không Gian 3D Studio</span>
              </Link>
            </div>
          </div>

          {/* Executive KPI Summary Grid */}
          <div className="grid grid-cols-2 gap-3 sm:gap-4 shrink-0 lg:w-[370px]">
            <div className="p-4 rounded-2xl bg-emerald-50/80 border border-emerald-200/80 text-center">
              <div className="text-2xl sm:text-3xl font-extrabold text-emerald-700">~81%</div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-900/70 mt-1">
                Tiến Độ Toàn Lộ Trình
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-slate-50/90 border border-slate-200/80 text-center">
              <div className="text-2xl sm:text-3xl font-extrabold text-slate-900">7 / 8</div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mt-1">
                Phases Đang Vận Hành
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-cyan-50/80 border border-cyan-200/80 text-center">
              <div className="text-2xl sm:text-3xl font-extrabold text-cyan-700">13 Bảng</div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-cyan-900/70 mt-1">
                Neon Serverless DB
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-slate-50/90 border border-slate-200/80 text-center">
              <div className="text-2xl sm:text-3xl font-extrabold text-slate-800">Beta v2.8</div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mt-1">
                Trạng Thái Hiện Tại
              </div>
            </div>
          </div>
        </div>

        {/* Overall Progress Bar */}
        <div className="mt-8 pt-6 border-t border-slate-200/80">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs font-bold text-slate-700 mb-2">
            <span>TIẾN ĐỘ TỔNG THỂ TRÊN TOÀN BỘ 8 GIAI ĐOẠN PHÁT TRIỂN (PHASE 01 – PHASE 08)</span>
            <span className="text-emerald-700 font-mono">
              Đạt ~81% • Đã chuẩn hóa .3MF 2-Manifold Bambu Studio, Chống OOM/Treo 18%, Xoay đồng tâm 3D, UI phẳng &amp; Pilot thực tế
            </span>
          </div>
          <div className="w-full h-3 rounded-full bg-slate-100 border border-slate-200/80 overflow-hidden p-0.5">
            <div
              className="h-full rounded-full bg-gradient-to-r from-cyan-600 via-sky-500 to-emerald-500 transition-all duration-500"
              style={{ width: '81%' }}
            />
          </div>
        </div>
      </section>

      {/* 2. CURRENT R&D BOTTLENECKS & ACTIVE WORKSTREAMS */}
      <section className="rounded-[28px] vision-glass-panel border border-slate-200/90 bg-white/90 p-6 sm:p-8 shadow-sm space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 text-amber-700 text-xs font-bold uppercase tracking-wider">
              <AlertCircle className="w-4 h-4" />
              <span>Các Hạng Mục Trọng Tâm &amp; Tiến Trình Hoàn Thiện</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 mt-1">
              5 Công Việc Trọng Tâm Đang Triển Khai &amp; Kế Tiếp
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-1">
              Tổng hợp các mũi công việc kỹ thuật vừa nâng cấp và các hạng mục nghiệp vụ đang tiếp tục hoàn thiện:
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-xs font-bold shrink-0">
            <Clock className="w-3.5 h-3.5 text-amber-600" />
            <span>Đang triển khai &amp; hiệu chỉnh</span>
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {CURRENT_FOCUS_AREAS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="p-5 rounded-2xl bg-slate-50/90 border border-slate-200/80 flex flex-col justify-between gap-3 hover:border-cyan-300 transition-all"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="w-9 h-9 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-cyan-700 shadow-2xs shrink-0">
                      <Icon className="w-4.5 h-4.5" />
                    </div>
                    <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${item.badgeColor}`}>
                      {item.status}
                    </span>
                  </div>
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900">{item.title}</h3>
                  <p className="text-xs text-slate-600 leading-relaxed">{item.desc}</p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. DETAILED 8-PHASE PROJECT ROADMAP */}
      <section className="rounded-[28px] vision-glass-panel border border-slate-200/90 bg-white/90 p-6 sm:p-8 shadow-sm space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-cyan-700 text-xs font-bold uppercase tracking-wider">
              <Target className="w-4 h-4" />
              <span>Lộ Trình Chi Tiết 8 Giai Đoạn</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 mt-1">
              Kế Hoạch Triển Khai Từng Bước Từ Thử Nghiệm Đến Vận Hành Thực Tế
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-1">
              Chọn từng giai đoạn bên dưới để theo dõi tiến độ cụ thể của từng bước công việc:
            </p>
          </div>

          {/* Phase Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-2xl bg-slate-100 border border-slate-200/80">
            <button
              onClick={() => setSelectedPhaseId('all')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                selectedPhaseId === 'all'
                  ? 'bg-cyan-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
              }`}
            >
              Tất Cả (8 Phases)
            </button>
            {PROJECT_PHASES.map((phase) => (
              <button
                key={phase.id}
                onClick={() => setSelectedPhaseId(phase.id)}
                className={`px-2.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  selectedPhaseId === phase.id
                    ? 'bg-cyan-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
                }`}
              >
                {phase.phaseNumber}
              </button>
            ))}
          </div>
        </div>

        {/* Phase Cards List */}
        <div className="space-y-6">
          {filteredPhases.map((phase) => (
            <div
              key={phase.id}
              className="rounded-3xl border border-slate-200/90 bg-slate-50/70 p-5 sm:p-7 space-y-5 hover:border-cyan-300/80 transition-all"
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-200/80">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span
                      className={`px-3 py-1 rounded-full text-xs font-extrabold uppercase tracking-wider ${
                        phase.status === 'completed'
                          ? 'bg-emerald-600 text-white'
                          : phase.status === 'active'
                          ? 'bg-cyan-600 text-white'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {phase.phaseNumber}
                    </span>
                    <span className="text-xs font-semibold text-slate-500">{phase.timeline}</span>
                    <span
                      className={`inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-xs font-bold border ${
                        phase.status === 'completed'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : phase.status === 'active'
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-slate-100 text-slate-600 border-slate-200'
                      }`}
                    >
                      {phase.status === 'completed' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Clock className="w-3.5 h-3.5 text-amber-600" />
                      )}
                      <span>{phase.statusLabel}</span>
                    </span>
                  </div>
                  <h3 className="text-lg sm:text-xl font-extrabold text-slate-900">{phase.title}</h3>
                  <p className="text-xs sm:text-sm text-slate-600">{phase.subtitle}</p>
                </div>

                {/* Phase Progress Bar */}
                <div className="lg:w-64 shrink-0 bg-white p-3.5 rounded-2xl border border-slate-200/80">
                  <div className="flex items-center justify-between text-xs font-bold mb-1.5">
                    <span className="text-slate-600">Tiến độ giai đoạn</span>
                    <span className="text-cyan-700 font-mono">{phase.progressPercent}%</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        phase.status === 'completed'
                          ? 'bg-emerald-500'
                          : phase.status === 'active'
                          ? 'bg-gradient-to-r from-cyan-600 to-amber-500'
                          : 'bg-slate-300'
                      }`}
                      style={{ width: `${phase.progressPercent}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Business Value Callout */}
              <div className="p-3.5 rounded-2xl bg-cyan-50/70 border border-cyan-200/70 text-xs sm:text-sm text-slate-800 flex items-start gap-2.5">
                <BarChart3 className="w-4 h-4 text-cyan-700 shrink-0 mt-0.5" />
                <div>
                  <strong className="text-cyan-900">Mục tiêu trọng tâm: </strong>
                  <span>{phase.businessValue}</span>
                </div>
              </div>

              {/* 4 Steps Grid inside each Phase */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {phase.steps.map((step) => (
                  <div
                    key={step.code}
                    className="p-4 rounded-2xl bg-white border border-slate-200/80 flex flex-col justify-between space-y-3 shadow-2xs"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-mono font-bold px-2.5 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                          {step.code}
                        </span>
                        {step.status === 'completed' ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            <span>Đã hoàn thành</span>
                          </span>
                        ) : step.status === 'in_progress' ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700">
                            <Clock className="w-3.5 h-3.5 text-amber-600" />
                            <span>Đang thực hiện</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                            <Clock className="w-3.5 h-3.5 text-slate-400" />
                            <span>Chưa hoàn thiện</span>
                          </span>
                        )}
                      </div>
                      <h4 className="text-sm font-bold text-slate-900">{step.title}</h4>
                      <p className="text-xs text-slate-600 leading-relaxed">{step.description}</p>
                    </div>

                    <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px]">
                      <span className="text-slate-500 font-medium">Hạng mục:</span>
                      <span className="font-bold text-cyan-800">{step.deliverable}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 4. BUSINESS MODULES STATUS MATRIX */}
      <section className="rounded-[28px] vision-glass-panel border border-slate-200/90 bg-white/90 p-6 sm:p-8 shadow-sm space-y-6">
        <div>
          <div className="flex items-center gap-2 text-cyan-700 text-xs font-bold uppercase tracking-wider">
            <Layers className="w-4 h-4" />
            <span>Trạng Thái Thực Tế Từng Phân Hệ</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 mt-1">
            Bảng Tổng Hợp Mức Độ Hoàn Thiện Các Phân Hệ Hiện Tại
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Cập nhật mức độ hoàn thiện mới nhất (Beta v2.8.0 - 14/12/2026) sau chuỗi nâng cấp xuất .3MF 2-manifold khớp Bambu Studio, chống OOM/treo 18%, điều khiển 3D đồng tâm và tinh gọn UI/UX:
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-extrabold uppercase tracking-wider text-slate-500 bg-slate-50/80">
                <th className="py-3.5 px-4 rounded-tl-xl">Phân Hệ / Hạng Mục</th>
                <th className="py-3.5 px-4">Tình Trạng Thực Tế &amp; Việc Cần Làm</th>
                <th className="py-3.5 px-4">Tiến Độ</th>
                <th className="py-3.5 px-4">Trạng Thái</th>
                <th className="py-3.5 px-4 text-right rounded-tr-xl">Bản Nháp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 text-xs sm:text-sm">
              {BUSINESS_MODULES.map((mod) => {
                const Icon = mod.icon;
                return (
                  <tr key={mod.name} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-4 px-4 font-bold text-slate-900">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-xl bg-cyan-50 border border-cyan-200 flex items-center justify-center text-cyan-700 shrink-0">
                          <Icon className="w-4 h-4" />
                        </div>
                        <span>{mod.name}</span>
                      </div>
                    </td>
                    <td className="py-4 px-4 text-slate-600 max-w-md">{mod.role}</td>
                    <td className="py-4 px-4">
                      <div className="flex items-center gap-2">
                        <div className="w-24 h-2 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              mod.progress >= 75
                                ? 'bg-emerald-500'
                                : mod.progress >= 60
                                ? 'bg-cyan-600'
                                : mod.progress >= 30
                                ? 'bg-amber-500'
                                : 'bg-slate-400'
                            }`}
                            style={{ width: `${mod.progress}%` }}
                          />
                        </div>
                        <span className="font-mono font-bold text-slate-800 text-xs">{mod.progress}%</span>
                      </div>
                    </td>
                    <td className="py-4 px-4">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-bold whitespace-nowrap ${mod.statusStyle}`}
                      >
                        <span>{mod.status}</span>
                      </span>
                    </td>
                    <td className="py-4 px-4 text-right whitespace-nowrap">
                      {mod.isExternalSpa ? (
                        <a
                          href={mod.href}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-cyan-50 hover:bg-cyan-100 text-cyan-800 border border-cyan-200 text-xs font-bold transition-all"
                        >
                          <span>Xem Bản Thử</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </a>
                      ) : (
                        <Link
                          href={mod.href}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 text-xs font-bold transition-all"
                        >
                          <span>Xem Bản Nháp</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </Link>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* 5. CONFIDENTIALITY & GOVERNANCE NOTICE */}
      <section className="rounded-[28px] border border-slate-200/90 bg-slate-50/90 p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="flex items-start gap-4 max-w-3xl">
          <div className="w-11 h-11 rounded-2xl bg-cyan-600 text-white flex items-center justify-center shrink-0 shadow-xs">
            <Lock className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-extrabold text-slate-900">
              Lưu Ý Về Giai Đoạn Thử Nghiệm &amp; Bảo Mật Thông Tin Dự Án
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Website hiện đang trong <strong>Giai đoạn Thử nghiệm Hoàn thiện &amp; Pilot Thực Tế (Beta v2.8)</strong>. Toàn bộ lõi mô phỏng 3D Lofted
              Tree Support, xuất tệp .3MF v2 lưới kín 2-manifold khớp chuẩn Bambu Studio, chống OOM trên mô hình lớn, ma trận đối chiếu QC đa phiên,
              hệ thống xác thực đa người dùng HMAC SSO + scrypt, kho vật tư Neon Postgres và cổng Webhook đối soát ngân hàng VietQR đang vận hành
              thử nghiệm Pilot tại xưởng (Phase 07). Mọi khóa kết nối cơ sở dữ liệu và API hệ thống được bảo mật nghiêm ngặt ở tầng máy chủ.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <a
            href="/3dsim"
            className="px-4 py-2.5 rounded-full bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-bold shadow-xs transition-all"
          >
            Xem Buồng Giả Lập →
          </a>
        </div>
      </section>
    </div>
  );
}
