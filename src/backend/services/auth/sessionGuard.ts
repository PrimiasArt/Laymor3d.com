import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { userRepository } from '@/backend/repositories/UserRepository';
import { IUser } from '@/backend/domain/user';
import { getSsoSigningSecret } from '@/backend/services/auth/ssoSecret';

/** Cookie cũ (không còn được đặt, chỉ xóa khi đăng xuất). */
export const SESSION_COOKIE_NAME = 'laymor_uid';
export const SSO_TOKEN_COOKIE_NAME = 'laymor_sso_token';
export const SSO_COOKIE_MAX_AGE_SEC = 60 * 60 * 24 * 7; // 7 days

/**
 * Nội dung token chỉ dùng để nhận diện người dùng (id). Quyền hạn luôn được đọc lại từ DB mỗi request;
 * `role` chỉ phục vụ src/proxy.ts chặn trang nội bộ ở tầng request.
 */
interface SignedSsoPayload {
  id: string;
  username?: string;
  role?: string;
  status?: string;
  iat?: number;
  exp?: number;
}

export function createSignedSsoToken(user: IUser): string {
  const now = Date.now();
  const payload: SignedSsoPayload = {
    id: user.id,
    username: user.username,
    role: user.role,
    status: user.status,
    iat: now,
    exp: now + SSO_COOKIE_MAX_AGE_SEC * 1000,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSsoSigningSecret()).update(payloadB64).digest('base64url');
  return `${payloadB64}.${sig}`;
}

export function verifySignedSsoToken(token?: string): SignedSsoPayload | null {
  if (!token || !token.includes('.')) return null;
  const [payloadB64, sig] = token.split('.');
  if (!payloadB64 || !sig) return null;

  const expectedSig = crypto.createHmac('sha256', getSsoSigningSecret()).update(payloadB64).digest('base64url');
  if (sig.length !== expectedSig.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as SignedSsoPayload;
    if (!parsed || typeof parsed.id !== 'string' || !parsed.id) return null;
    if (typeof parsed.exp !== 'number' || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function attachSsoCookies(res: NextResponse, user: IUser): void {
  res.cookies.set(SSO_TOKEN_COOKIE_NAME, createSignedSsoToken(user), {
    path: '/',
    maxAge: SSO_COOKIE_MAX_AGE_SEC,
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
  });
}

export function clearSsoCookies(res: NextResponse): void {
  res.cookies.delete(SESSION_COOKIE_NAME);
  res.cookies.delete(SSO_TOKEN_COOKIE_NAME);
}

/**
 * Xác định người gọi từ token HMAC (cookie, header x-laymor-sso-token hoặc Bearer),
 * rồi tải lại tài khoản từ DB. Tài khoản không tồn tại / bị khóa => null.
 */
export async function resolveRequestUser(
  req: NextRequest
): Promise<{ user: IUser | null; verifiedByToken: boolean }> {
  const authHeader = req.headers.get('authorization') || '';
  const bearerToken = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
  const ssoToken =
    req.cookies.get(SSO_TOKEN_COOKIE_NAME)?.value || req.headers.get('x-laymor-sso-token') || bearerToken || '';

  if (!ssoToken) {
    return { user: null, verifiedByToken: false };
  }

  const verified = verifySignedSsoToken(ssoToken);
  if (!verified) {
    return { user: null, verifiedByToken: false };
  }

  const stored = await userRepository.getAuthenticatedUser(verified.id);
  if (!stored) {
    return { user: null, verifiedByToken: false };
  }
  return { user: stored, verifiedByToken: true };
}

/**
 * Dùng cho Cửa hàng / Đơn hàng / Ví. Người chưa đăng nhập => user = null
 * (KHÔNG còn gán "khách hàng mặc định" như trước).
 */
export async function resolveRequestActiveUser(
  req: NextRequest
): Promise<{ user: IUser | null; isAuthenticated: boolean }> {
  const { user, verifiedByToken } = await resolveRequestUser(req);
  if (user && verifiedByToken) {
    return { user, isAuthenticated: true };
  }
  return { user: null, isAuthenticated: false };
}

export function isStrictAdmin(user: IUser | null | undefined): boolean {
  return Boolean(user && user.role === 'admin');
}

export function isModerationAdmin(user: IUser | null | undefined): boolean {
  return Boolean(user && (user.role === 'admin' || user.role === 'mod'));
}

export function isInternalStaff(user: IUser | null | undefined): boolean {
  return Boolean(user && (user.role === 'admin' || user.role === 'mod' || user.role === 'staff'));
}

/**
 * Quyền huấn luyện AI: nhân sự nội bộ, hoặc tài khoản được Admin bật tường minh
 * canManageKnowledgeBase / canSubmitDefectKnowledge (không còn dựa vào tiền tố username).
 */
export function isKnowledgeTrainer(user: IUser | null | undefined): boolean {
  if (!user) return false;
  if (isInternalStaff(user)) return true;
  if (user.allowedFeatures?.canManageKnowledgeBase === true) return true;
  return user.allowedFeatures?.canSubmitDefectKnowledge === true;
}
