import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

const SSO_TOKEN_COOKIE_NAME = 'laymor_sso_token';

function getSsoSigningSecret(): string {
  return (
    process.env.AUTH_SECRET ||
    process.env.NEXTAUTH_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    'laymor-3d-unified-sso-secret-2026'
  );
}

function verifyInternalStaffCookie(token?: string): boolean {
  if (!token || !token.includes('.')) return false;
  const [payloadB64, sig] = token.split('.');
  if (!payloadB64 || !sig) return false;

  const expectedSig = crypto
    .createHmac('sha256', getSsoSigningSecret())
    .update(payloadB64)
    .digest('base64url');
  if (sig.length !== expectedSig.length) return false;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) {
    return false;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (!parsed || !parsed.id || parsed.status === 'suspended') return false;
    if (typeof parsed.exp === 'number' && Date.now() > parsed.exp) return false;
    return (
      parsed.role === 'admin' ||
      parsed.role === 'mod' ||
      parsed.role === 'staff' ||
      parsed.username === 'hlcai_admin'
    );
  } catch {
    return false;
  }
}

export function proxy(request: NextRequest) {
  const token = request.cookies.get(SSO_TOKEN_COOKIE_NAME)?.value;
  if (!verifyInternalStaffCookie(token)) {
    const loginUrl = new URL('/admin', request.url);
    loginUrl.searchParams.set('redirect', request.nextUrl.pathname);
    return NextResponse.redirect(loginUrl);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/overview', '/overview/:path*', '/overview.html', '/crawler', '/crawler/:path*'],
};
