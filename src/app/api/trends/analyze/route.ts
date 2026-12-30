import { NextRequest, NextResponse } from 'next/server';
import { geminiAnalyticsService } from '@/backend/services/analytics/GeminiAnalyticsService';
import { trendScoringEngine } from '@/backend/services/analytics/TrendScoringEngine';
import { configRepository } from '@/backend/repositories/ConfigRepository';
import { resolveRequestUser, isStrictAdmin } from '@/backend/services/auth/sessionGuard';
import { consumeRateLimit } from '@/backend/services/security/rateLimit';

export async function GET(req: NextRequest) {
  try {
    const { user: caller } = await resolveRequestUser(req);
    if (!caller) {
      return NextResponse.json({ error: 'Vui lòng đăng nhập để dùng phân tích xu hướng AI.', requireLogin: true }, { status: 401 });
    }
    const quota = await consumeRateLimit(`trends-ai:${caller.id}`, 10, 600);
    if (!quota.allowed) {
      return NextResponse.json(
        { error: 'Bạn đang dùng tính năng AI quá nhiều trong thời gian ngắn. Vui lòng thử lại sau ít phút.' },
        { status: 429, headers: { 'Retry-After': String(quota.retryAfterSec) } }
      );
    }
    await configRepository.ensureHydratedAsync();
    const { searchParams } = new URL(req.url);
    const category = searchParams.get('category') || undefined;
    const model = isStrictAdmin(caller) ? searchParams.get('model') || undefined : undefined;

    // Lấy dữ liệu mô hình thực tế và tính điểm trend
    const allTrends = trendScoringEngine.calculateTrends('24h', 'all');
    const trends = category && category !== 'all'
      ? allTrends.filter(t => t.category?.toLowerCase() === category.toLowerCase())
      : allTrends;

    const analysis = await geminiAnalyticsService.analyzeTrends(trends, model);

    return NextResponse.json({
      success: true,
      analysis,
      trendsCount: trends.length,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Lỗi khi phân tích bằng Gemini' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { user: caller } = await resolveRequestUser(req);
    if (!caller) {
      return NextResponse.json({ error: 'Vui lòng đăng nhập để dùng phân tích xu hướng AI.', requireLogin: true }, { status: 401 });
    }
    const quota = await consumeRateLimit(`trends-ai:${caller.id}`, 10, 600);
    if (!quota.allowed) {
      return NextResponse.json(
        { error: 'Bạn đang dùng tính năng AI quá nhiều trong thời gian ngắn. Vui lòng thử lại sau ít phút.' },
        { status: 429, headers: { 'Retry-After': String(quota.retryAfterSec) } }
      );
    }
    await configRepository.ensureHydratedAsync();
    const body = await req.json().catch(() => ({}));
    const category = body.category || undefined;
    const model = isStrictAdmin(caller) ? body.model || undefined : undefined;

    const allTrends = trendScoringEngine.calculateTrends('24h', 'all');
    const trends = category && category !== 'all'
      ? allTrends.filter(t => t.category?.toLowerCase() === category.toLowerCase())
      : allTrends;

    const analysis = await geminiAnalyticsService.analyzeTrends(trends, model);

    return NextResponse.json({
      success: true,
      analysis,
      trendsCount: trends.length,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Lỗi phân tích Gemini' }, { status: 500 });
  }
}
