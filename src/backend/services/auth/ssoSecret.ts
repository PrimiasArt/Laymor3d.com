/**
 * Khóa ký HMAC cho cookie phiên `laymor_sso_token`.
 * Production: BẮT BUỘC đặt AUTH_SECRET (>= 32 ký tự ngẫu nhiên). Không có giá trị dự phòng công khai.
 */
const DEV_ONLY_SECRET = 'laymor-dev-only-insecure-secret-do-not-use-in-production';

export class AuthSecretMissingError extends Error {
  constructor() {
    super('AUTH_SECRET chưa được cấu hình (hoặc ngắn hơn 32 ký tự) trên môi trường production.');
    this.name = 'AuthSecretMissingError';
  }
}

export function getSsoSigningSecret(): string {
  const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET || '';
  if (secret.length >= 32) return secret;
  if (process.env.NODE_ENV === 'production') {
    throw new AuthSecretMissingError();
  }
  return secret || DEV_ONLY_SECRET;
}
