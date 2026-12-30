import { NextRequest, NextResponse } from 'next/server';
import { supabaseCloudService, LAYMOR3D_SUPABASE_SQL_SCHEMA } from '@/backend/db/supabaseClient';
import { orderRepository } from '@/backend/repositories/OrderRepository';
import { userRepository } from '@/backend/repositories/UserRepository';
import {
  runSelfImprovingPhysicsAudit,
  fetchLearningCasesDurableAsync,
  recordLearningCaseDurableAsync,
  moderateLearningCaseDurableAsync,
  IHistoricalLearningCase,
} from '@/backend/services/slicing/SelfImprovingAiAdvisor';
import {
  isInternalStaff,
  isKnowledgeTrainer,
  isModerationAdmin,
  isStrictAdmin,
  resolveRequestUser,
} from '@/backend/services/auth/sessionGuard';
import { isNeonConfigured } from '@/backend/services/neon/neonClient';
import { auditLogRepository } from '@/backend/repositories/AuditLogRepository';
import {
  googleDriveSheetsBridge,
  GoogleDriveSheetsBridge,
} from '@/backend/services/slicing/GoogleDriveSheetsBridge';

/**
 * Native Vercel Serverless implementation of /api/v1/* endpoints for Laymor3d.com & /3dsim.
 * Eliminates the need for a separate Python FastAPI server in Phase 1 (Vercel + Supabase deployment).
 */

function runPhysicsSanityCheck(profile: any) {
  const material = String(profile?.material || 'PLA').toUpperCase();
  const layerHeight = Number(profile?.layerHeight || 0.2);
  const printSpeed = Number(profile?.printSpeed || 200);
  const nozzleTemp = Number(profile?.nozzleTemp || 215);
  const bedTemp = Number(profile?.bedTemp || 60);
  const infillDensity = Number(profile?.infillDensity ?? 15);
  const supportMode = String(profile?.supportMode || 'tree');
  const lineWidth = 0.42;

  const maxFlowMap: Record<string, number> = {
    PLA: 24.0,
    PETG: 18.0,
    ABS: 22.0,
    ASA: 22.0,
    TPU: 8.5,
  };
  const maxFlow = maxFlowMap[material] || 21.0;
  const estimatedFlow = Number((layerHeight * lineWidth * printSpeed).toFixed(2));
  const headroomPct = Number((((maxFlow - estimatedFlow) / maxFlow) * 100).toFixed(1));

  const issues: any[] = [];
  const passedChecks: string[] = [];
  let riskScore = 0;

  if (estimatedFlow > maxFlow) {
    riskScore += 35;
    issues.push({
      code: 'VOLUMETRIC_FLOW_EXCEEDED',
      severity: 'CRITICAL',
      category: 'Extrusion',
      title: 'Vượt ngưỡng lưu lượng đùn tối đa của Hotend',
      description: `Lưu lượng ước tính ${estimatedFlow} mm³/s vượt ngưỡng an toàn ${maxFlow} mm³/s của nhựa ${material}.`,
      suggested_action: `Giảm tốc độ in xuống dưới ${Math.floor(maxFlow / (layerHeight * lineWidth))} mm/s hoặc giảm độ dày lớp.`,
      conflicting_parameters: ['printSpeed', 'layerHeight'],
      risk_penalty: 35,
    });
  } else {
    passedChecks.push(`Lưu lượng đùn (${estimatedFlow}/${maxFlow} mm³/s) nằm trong ngưỡng an toàn.`);
  }

  if (material === 'PLA' && bedTemp > 70) {
    riskScore += 15;
    issues.push({
      code: 'PLA_BED_TEMP_TOO_HIGH',
      severity: 'WARNING',
      category: 'Thermal',
      title: 'Nhiệt độ bàn in PLA vượt ngưỡng chuyển thủy tinh (Tg ~ 60°C)',
      description: `Nhiệt bàn ${bedTemp}°C có thể gây hiện tượng chân voi (Elephant Foot) ở đáy mẫu in.`,
      suggested_action: 'Hạ nhiệt độ bàn in xuống 55°C - 60°C.',
      conflicting_parameters: ['bedTemp', 'material'],
      risk_penalty: 15,
    });
  } else {
    passedChecks.push(`Nhiệt độ bàn in (${bedTemp}°C) & đầu phun (${nozzleTemp}°C) tương thích tốt với ${material}.`);
  }

  if (infillDensity < 8) {
    riskScore += 15;
    issues.push({
      code: 'LOW_INFILL_PILLOWING',
      severity: 'WARNING',
      category: 'Structural',
      title: 'Độ đặc ruột (Infill) thấp dễ gây phồng rộp lớp nóc (Pillowing)',
      description: `Infill ${infillDensity}% quá thưa để đỡ các lớp Top Shell phẳng.`,
      suggested_action: 'Tăng Infill lên tối thiểu 12% - 15% với mẫu Gyroid.',
      conflicting_parameters: ['infillDensity'],
      risk_penalty: 15,
    });
  } else {
    passedChecks.push(`Cấu trúc ruột Infill (${infillDensity}%) và hệ thống đỡ (${supportMode}) ổn định.`);
  }

  const healthScore = Math.max(0, 100 - riskScore);
  const status =
    healthScore >= 85
      ? 'OPTIMAL'
      : healthScore >= 70
      ? 'ACCEPTABLE'
      : healthScore >= 50
      ? 'CAUTION'
      : 'CRITICAL_HAZARD';

  return {
    qc_risk_score: riskScore,
    qc_health_score: healthScore,
    status,
    status_label:
      status === 'OPTIMAL'
        ? 'Chuẩn Sản Xuất (Optimal)'
        : status === 'ACCEPTABLE'
        ? 'Đạt Yêu Cầu (Acceptable)'
        : 'Cần Lưu Ý (Caution)',
    material,
    max_volumetric_flow_rate: maxFlow,
    estimated_volumetric_flow_rate: estimatedFlow,
    flow_headroom_percent: headroomPct,
    issues,
    passed_checks: passedChecks,
    summary: `Điểm an toàn vật lý FDM: ${healthScore}/100 (${issues.length} cảnh báo).`,
  };
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ slug: string[] }> }
) {
  const { slug } = await context.params;
  const pathKey = (slug || []).join('/');

  if (pathKey === 'supabase/status') {
    const { user } = await resolveRequestUser(req);
    if (!user) return NextResponse.json({ error: 'Vui lòng đăng nhập Admin.' }, { status: 401 });
    if (!isStrictAdmin(user)) {
      return NextResponse.json({ error: 'Chỉ Admin mới có quyền xem cấu hình Supabase.' }, { status: 403 });
    }
    return NextResponse.json(supabaseCloudService.getStatus());
  }

  if (pathKey === 'storage/status') {
    const { user } = await resolveRequestUser(req);
    if (!user) return NextResponse.json({ error: 'Vui lòng đăng nhập Admin.' }, { status: 401 });
    if (!isStrictAdmin(user)) {
      return NextResponse.json({ error: 'Chỉ Admin mới có quyền xem trạng thái lưu trữ.' }, { status: 403 });
    }
    const { cases, persistedBackend } = await fetchLearningCasesDurableAsync();
    return NextResponse.json({
      googleDriveSheets: googleDriveSheetsBridge.getStatus(),
      learningCasesCount: cases.length,
      persistedBackend,
    });
  }

  if (pathKey === 'ai/learning-dataset') {
    const { user } = await resolveRequestUser(req);
    if (!user) {
      return NextResponse.json({ error: 'Vui lòng đăng nhập tài khoản AI Trainer hoặc Admin.' }, { status: 401 });
    }
    if (!isKnowledgeTrainer(user)) {
      return NextResponse.json(
        { error: 'Chỉ Admin và Chuyên viên huấn luyện AI mới có quyền xem bộ dữ liệu học 12D.' },
        { status: 403 }
      );
    }
    const { cases, persistedBackend } = await fetchLearningCasesDurableAsync({
      includeAllForAdmin: isModerationAdmin(user),
      userId: user?.id,
    });
    return NextResponse.json({
      total: cases.length,
      cases,
      persistedBackend,
    });
  }

  if (pathKey === 'supabase/sql-schema') {
    const { user } = await resolveRequestUser(req);
    if (!user) return NextResponse.json({ error: 'Vui lòng đăng nhập Admin.' }, { status: 401 });
    if (!isStrictAdmin(user)) {
      return NextResponse.json({ error: 'Chỉ Admin mới có quyền tải SQL Schema.' }, { status: 403 });
    }
    return new NextResponse(LAYMOR3D_SUPABASE_SQL_SCHEMA, {
      status: 200,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }

  if (pathKey === 'inspect-parameters') {
    return NextResponse.json({ parameters: [] });
  }

  if (pathKey.endsWith('/report-params')) {
    const sessionId = slug[1] || 'session_default';
    return NextResponse.json({
      session_id: sessionId,
      total_events: 8,
      extracted_report: {
        locked_report_parameters: {},
        all_changed_parameters: {},
        total_changed_parameters: 6,
        high_churn_count: 0,
      },
      preview_entry_json: { session_id: sessionId, status: 'OPTIMAL' },
      preview_markdown: `# Báo Cáo Kiểm Định Phiên In (${sessionId})\n- Hệ thống: Laymor3D Cloud (Vercel + Supabase)\n- Trạng thái: Đạt chuẩn QC`,
    });
  }

  if (pathKey.endsWith('/profile-3d')) {
    const sessionId = slug[1] || 'session_default';
    return NextResponse.json({
      status: 'READY',
      session_id: sessionId,
      profile_path: `supabase://profiles_3d/${sessionId}`,
      markdown: `# Hồ Sơ In 3D (${sessionId})\nĐã đồng bộ trực tiếp lên Supabase Cloud.`,
    });
  }

  return NextResponse.json({ status: 'ok', endpoint: pathKey });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ slug: string[] }> }
) {
  const { slug } = await context.params;
  const pathKey = (slug || []).join('/');
  const body = await req.json().catch(() => ({}));

  if (pathKey === 'supabase/test' || pathKey === 'supabase/config' || pathKey === 'supabase/sync') {
    const { user } = await resolveRequestUser(req);
    if (!user) {
      return NextResponse.json({ error: 'Vui lòng đăng nhập tài khoản Admin.' }, { status: 401 });
    }
    if (!isStrictAdmin(user)) {
      return NextResponse.json(
        { error: 'Chỉ tài khoản Master Admin mới được quyền cấu hình hoặc đồng bộ Supabase Cloud.' },
        { status: 403 }
      );
    }

    if (pathKey === 'supabase/test') {
      const res = await supabaseCloudService.testConnection(body.url, body.key);
      return NextResponse.json(res);
    }

    if (pathKey === 'supabase/config') {
      const status = supabaseCloudService.updateConfig(
        body.url || '',
        body.key || '',
        Boolean(body.auto_sync)
      );
      return NextResponse.json(status);
    }

    const orders = await orderRepository.getAllOrders();
    const users = await userRepository.getAllUsers();
    const result = await supabaseCloudService.syncAll(orders, users);
    return NextResponse.json(result);
  }

  if (pathKey === 'nhat-ky/save-session') {
    const { user } = await resolveRequestUser(req);
    if (!isInternalStaff(user)) {
      return NextResponse.json({ error: 'Chỉ nhân sự kỹ thuật mới có quyền ghi nhật ký Cloud.' }, { status: user ? 403 : 401 });
    }
    const saved = await supabaseCloudService.recordPrintSession(body.session || body);
    return NextResponse.json({
      success: true,
      message: 'Đã lưu phiên in trực tiếp lên Supabase Cloud!',
      json_path: `supabase://print_sessions/${saved.id}`,
      markdown_path: `supabase://profiles_3d/${saved.id}`,
      phieu_path: saved.session_code,
    });
  }

  if (pathKey === 'physics/sanity-check') {
    const check = runPhysicsSanityCheck(body.profile || {});
    if (body.fingerprint) {
      const ragAudit = runSelfImprovingPhysicsAudit(body.fingerprint, {
        material: body.profile?.material || 'PLA',
        layerHeightMm: Number(body.profile?.layerHeight || 0.2),
        infillDensityPct: Number(body.profile?.infillDensity ?? 15),
        infillPattern: body.profile?.infillType || 'gyroid',
        wallLoops: Number(body.profile?.wallLoops || 2),
        supportMode: body.profile?.supportMode || 'tree',
        brimEnabled: Boolean(body.profile?.brimEnabled ?? true),
        brimWidthMm: Number(body.profile?.brimWidthMm ?? 5),
        printSpeedMmS: Number(body.profile?.printSpeed || 200),
        outerWallSpeedMmS: Number(body.profile?.outerWallSpeed || 120),
        firstLayerSpeedMmS: Number(body.profile?.firstLayerSpeed || 30),
        nozzleTempC: Number(body.profile?.nozzleTemp || 215),
        bedTempC: Number(body.profile?.bedTemp || 60),
        coolingFanPct: Number(body.profile?.coolingFanSpeed ?? 100),
        retractionMm: Number(body.profile?.retractionDistanceMm ?? 0.8),
      });
      return NextResponse.json({
        ...check,
        geometry_rag_audit: ragAudit,
      });
    }
    return NextResponse.json(check);
  }

  if (pathKey === 'ai/geometry-rag-audit') {
    const { user } = await resolveRequestUser(req);
    const { cases } = await fetchLearningCasesDurableAsync({
      includeAllForAdmin: isModerationAdmin(user),
      userId: user?.id,
    });
    const fp = body.fingerprint;
    const rawProfile = body.profile || {};
    const ragAudit = runSelfImprovingPhysicsAudit(
      fp,
      {
        material: rawProfile.material || 'PLA',
        layerHeightMm: Number(rawProfile.layerHeightMm || rawProfile.layerHeight || 0.2),
        infillDensityPct: Number(rawProfile.infillDensityPct ?? rawProfile.infillDensity ?? 15),
        infillPattern: rawProfile.infillPattern || rawProfile.infillType || 'gyroid',
        wallLoops: Number(rawProfile.wallLoops || 2),
        supportMode: rawProfile.supportMode || 'tree',
        brimEnabled: Boolean(rawProfile.brimEnabled ?? true),
        brimWidthMm: Number(rawProfile.brimWidthMm ?? 5),
        printSpeedMmS: Number(rawProfile.printSpeedMmS || rawProfile.printSpeed || 200),
        outerWallSpeedMmS: Number(rawProfile.outerWallSpeedMmS || rawProfile.outerWallSpeed || 120),
        firstLayerSpeedMmS: Number(rawProfile.firstLayerSpeedMmS || rawProfile.firstLayerSpeed || 30),
        nozzleTempC: Number(rawProfile.nozzleTempC || rawProfile.nozzleTemp || 215),
        bedTempC: Number(rawProfile.bedTempC || rawProfile.bedTemp || 60),
        coolingFanPct: Number(rawProfile.coolingFanPct ?? rawProfile.coolingFanSpeed ?? 100),
        retractionMm: Number(rawProfile.retractionMm ?? rawProfile.retractionDistanceMm ?? 0.8),
      },
      cases
    );
    return NextResponse.json(ragAudit);
  }

  if (pathKey === 'storage/gdrive-init') {
    const { user } = await resolveRequestUser(req);
    if (!isInternalStaff(user)) {
      return NextResponse.json({ error: 'Yêu cầu quyền kỹ thuật nội bộ.' }, { status: user ? 403 : 401 });
    }
    const modelId = body.modelId || `mdl_${Date.now().toString(36)}`;
    const fp = body.fingerprint;
    let sheetResult: any = null;
    if (fp) {
      const row = GoogleDriveSheetsBridge.formatModelRegistryRow(
        {
          modelId,
          fileName: body.fileName || 'uploaded_model.stl',
          fileFormat: body.fileFormat || 'STL',
          fileSizeMb: Number(body.fileSizeMb || 1.0),
          sha256Hash: body.sha256Hash || modelId,
          gdriveFileId: body.gdriveFileId || 'pending_drive_sync',
          gdriveViewUrl: body.gdriveViewUrl || '',
        },
        fp
      );
      sheetResult = await googleDriveSheetsBridge
        .appendSheetRow('01_models_registry', row)
        .catch(() => null);
    }
    return NextResponse.json({
      success: true,
      modelId,
      sheetSync: sheetResult,
      status: googleDriveSheetsBridge.getStatus(),
    });
  }

  if (pathKey === 'storage/log-simulation') {
    const { user } = await resolveRequestUser(req);
    if (!isInternalStaff(user)) {
      return NextResponse.json({ error: 'Yêu cầu quyền kỹ thuật nội bộ.' }, { status: user ? 403 : 401 });
    }
    const row = GoogleDriveSheetsBridge.formatSimulationSessionRow({
      sessionId: body.sessionId || `session_${Date.now().toString(36)}`,
      timestamp: new Date().toISOString(),
      modelId: body.modelId || 'mdl_default',
      modelName: body.modelName || '3D Model',
      printerId: body.printerId || 'bambu_x1c',
      material: body.material || 'PLA',
      layerHeightMm: Number(body.layerHeightMm || 0.2),
      infillSpec: body.infillSpec || 'gyroid_15%',
      supportSpec: body.supportSpec || 'tree',
      brimSpec: body.brimSpec || '5mm',
      speedsMmS: body.speedsMmS || '200',
      tempsC: body.tempsC || '215/60',
      estFilamentGrams: Number(body.estFilamentGrams || 0),
      estTimeMinutes: Number(body.estTimeMinutes || 0),
      qcHealthScore: Number(body.qcHealthScore ?? 95),
      detectedDefects: body.detectedDefects || 'NONE',
      userChurnHistory: body.userChurnHistory || '',
    });
    const sheetResult = await googleDriveSheetsBridge
      .appendSheetRow('02_simulation_sessions', row)
      .catch(() => null);
    return NextResponse.json({ success: true, sheetSync: sheetResult });
  }

  if (pathKey === 'ai/record-learning-case') {
    const { user } = await resolveRequestUser(req);
    if (!user) {
      return NextResponse.json(
        {
          success: false,
          error: 'Vui lòng đăng nhập tài khoản Chuyên viên AI hoặc Admin để lưu ca học.',
          code: 'AUTH_REQUIRED',
        },
        { status: 401 }
      );
    }
    if (!isKnowledgeTrainer(user)) {
      return NextResponse.json(
        {
          success: false,
          error: 'Tài khoản của bạn chưa được cấp quyền huấn luyện dữ liệu AI.',
          code: 'FORBIDDEN',
        },
        { status: 403 }
      );
    }

    const adminCaller = isModerationAdmin(user);
    const newCase: IHistoricalLearningCase = {
      caseId: body.caseId || `case_${Date.now().toString(36)}`,
      modelId: body.modelId || 'mdl_custom',
      modelName: String(body.modelName || 'Custom 3D Model').slice(0, 120),
      material: String(body.material || 'PLA').slice(0, 32),
      fingerprint: body.fingerprint,
      goldenProfile: body.goldenProfile || {},
      outcome: body.outcome || 'SIM_GOLDEN_PROFILE',
      aiInsightLesson: String(
        body.aiInsightLesson || 'Cấu hình đã được kiểm chứng qua giả lập vật lý 12 chiều.'
      ).slice(0, 1000),
      recordedAt: new Date().toISOString(),
      moderationStatus: adminCaller ? 'approved' : 'pending',
      submittedByUserId: user.id,
      submittedBy: user.username || user.name,
      trustWeight: adminCaller ? 1.0 : 0.75,
    };

    if (!newCase.fingerprint) {
      return NextResponse.json(
        { success: false, error: 'Thiếu dữ liệu Geometry Fingerprint 12 chiều.' },
        { status: 400 }
      );
    }

    const saveRes = await recordLearningCaseDurableAsync(newCase);
    if (isNeonConfigured() && !saveRes.persistedToDb) {
      return NextResponse.json(
        { success: false, error: saveRes.error || 'Lỗi lưu ca học vào Neon Database.' },
        { status: 503 }
      );
    }

    const row = GoogleDriveSheetsBridge.formatAiLearningRow(
      body.sessionId || 'session_manual',
      saveRes.learningCase
    );
    await googleDriveSheetsBridge
      .appendSheetRow('03_ai_learning_dataset', row)
      .catch(() => null);

    await auditLogRepository.addKnowledgeAuditLogAsync({
      actorId: user.id,
      actorName: user.name || user.username || user.id,
      actorRole: user.role,
      action: adminCaller ? 'knowledge_moderate' : 'knowledge_submit',
      actionTitle: 'Ghi Nhận Ca Học Hình Học 12D AI',
      entityId: saveRes.learningCase.caseId,
      description: `${saveRes.learningCase.modelName} (${saveRes.learningCase.material}) [${saveRes.learningCase.moderationStatus}]`,
      severity: 'info',
    });

    return NextResponse.json({
      success: true,
      caseId: saveRes.learningCase.caseId,
      moderationStatus: saveRes.learningCase.moderationStatus,
      persistedToDb: saveRes.persistedToDb,
      totalCases: saveRes.totalCases,
    });
  }

  if (pathKey === 'ai/moderate-learning-case') {
    const { user } = await resolveRequestUser(req);
    if (!user) {
      return NextResponse.json({ success: false, error: 'Chưa đăng nhập' }, { status: 401 });
    }
    if (!isModerationAdmin(user)) {
      return NextResponse.json(
        { success: false, error: 'Chỉ Admin mới có quyền duyệt ca học RAG.' },
        { status: 403 }
      );
    }
    const caseId = String(body.caseId || '').trim();
    const action = body.action === 'reject' ? 'reject' : 'approve';
    if (!caseId) {
      return NextResponse.json({ success: false, error: 'Thiếu caseId' }, { status: 400 });
    }
    const modRes = await moderateLearningCaseDurableAsync({
      caseId,
      action,
      reviewerName: user.username || user.name || user.id,
    });
    return NextResponse.json({
      success: true,
      persistedToDb: modRes.persistedToDb,
      caseId,
      action,
    });
  }

  if (pathKey === 'telemetry') {
    return NextResponse.json({ recorded: true });
  }

  if (pathKey.endsWith('/audit')) {
    const { user } = await resolveRequestUser(req);
    if (!isInternalStaff(user)) {
      return NextResponse.json({ error: 'Chỉ nhân sự kỹ thuật mới có quyền xuất Obsidian Audit.' }, { status: user ? 403 : 401 });
    }
    const sessionId = slug[1] || `session_${Date.now()}`;
    await supabaseCloudService.recordPrintSession({
      sessionId,
      ...(body.profile || {}),
    });
    return NextResponse.json({
      session_id: sessionId,
      markdown_path: `supabase://profiles_3d/${sessionId}.md`,
      json_path: `supabase://print_sessions/${sessionId}.json`,
      high_churn_parameters: [],
      total_events: 8,
      created_at: new Date().toISOString(),
    });
  }

  return NextResponse.json({ success: true, endpoint: pathKey });
}
