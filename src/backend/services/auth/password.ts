import crypto from 'node:crypto';

const SCRYPT_PREFIX = 'scrypt$';

export function isScryptHash(value?: string | null): boolean {
  return Boolean(value && value.startsWith(SCRYPT_PREFIX) && value.split('$').length === 3);
}

export function hashPasswordScrypt(plain: string): string {
  if (!plain) return '';
  if (isScryptHash(plain)) return plain;
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 32).toString('hex');
  return `${SCRYPT_PREFIX}${salt}$${derived}`;
}

/**
 * So khớp mật khẩu với hash scrypt. Mật khẩu cũ lưu dạng thô (dữ liệu legacy) vẫn được chấp nhận
 * để người dùng đăng nhập được, sau đó tầng repository sẽ băm lại.
 */
export function verifyPasswordScrypt(plain: string, stored?: string | null): boolean {
  if (!stored) return false;
  if (stored.startsWith(SCRYPT_PREFIX)) {
    const parts = stored.split('$');
    if (parts.length !== 3) return false;
    const [, salt, expectedHex] = parts;
    const actual = crypto.scryptSync(plain || '', salt, 32);
    const expected = Buffer.from(expectedHex, 'hex');
    if (actual.length !== expected.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  }
  const a = Buffer.from(plain || '', 'utf8');
  const b = Buffer.from(stored, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
