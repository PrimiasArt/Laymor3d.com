import { NextRequest, NextResponse } from 'next/server';
import { userRepository, isMasterAdminId } from '@/backend/repositories/UserRepository';
import { ROLE_PERMISSIONS, UserRole, IUser } from '@/backend/domain/user';
import {
  attachSsoCookies,
  clearSsoCookies,
  resolveRequestUser,
  isModerationAdmin,
  isStrictAdmin,
} from '@/backend/services/auth/sessionGuard';
import { consumeRateLimit, getClientIp } from '@/backend/services/security/rateLimit';
import { apiErrorResponse } from '@/backend/services/http/apiError';

const USERNAME_PATTERN = /^[a-zA-Z0-9_.-]{3,32}$/;
const MIN_PASSWORD_LENGTH = 8;
const MOD_MANAGEABLE_ROLES: UserRole[] = ['user', 'seller'];

function validatePassword(password: unknown): string | null {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    return `Mật khẩu tối thiểu ${MIN_PASSWORD_LENGTH} ký tự.`;
  }
  if (password.length > 128) return 'Mật khẩu quá dài.';
  return null;
}

/** Mod chỉ được thao tác trên tài khoản khách hàng / seller; Admin được thao tác mọi tài khoản. */
function canManageTarget(caller: IUser | null, target: IUser | undefined): boolean {
  if (!caller || !target) return false;
  if (isStrictAdmin(caller)) return true;
  if (caller.role === 'mod') return MOD_MANAGEABLE_ROLES.includes(target.role) && caller.id !== target.id;
  return false;
}

export async function GET(req: NextRequest) {
  try {
    const { user } = await resolveRequestUser(req);
    const permissions = user ? ROLE_PERMISSIONS[user.role] : ROLE_PERMISSIONS.user;
    const allUsers = isModerationAdmin(user) ? await userRepository.getAllUsers() : user ? [user] : [];

    const res = NextResponse.json({ success: true, user, permissions, allUsers });
    if (user) attachSsoCookies(res, user);
    return res;
  } catch (err) {
    return apiErrorResponse(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const {
      action,
      userId,
      username,
      password,
      identifier,
      role,
      name,
      email,
      phone,
      avatar,
      amount,
      allowedModules,
      allowedFeatures,
    } = body || {};
    const ip = getClientIp(req);

    // 1. Đăng nhập (giới hạn 10 lần / 15 phút theo IP + ID để chống dò mật khẩu)
    if (action === 'login') {
      const loginId = String(identifier || username || email || '').trim();
      const [byIp, byAccount] = await Promise.all([
        consumeRateLimit(`login:ip:${ip}`, 30, 15 * 60),
        consumeRateLimit(`login:id:${loginId.toLowerCase()}`, 10, 15 * 60),
      ]);
      if (!byIp.allowed || !byAccount.allowed) {
        const retry = Math.max(byIp.retryAfterSec, byAccount.retryAfterSec);
        return NextResponse.json(
          { success: false, error: `Bạn đã thử đăng nhập quá nhiều lần. Vui lòng thử lại sau ${Math.ceil(retry / 60)} phút.` },
          { status: 429, headers: { 'Retry-After': String(retry) } }
        );
      }

      const result = await userRepository.authenticate(loginId, String(password || ''));
      if (result.error || !result.user) {
        return NextResponse.json({ success: false, error: result.error || 'Sai thông tin đăng nhập' }, { status: 401 });
      }

      const loggedInUser = result.user;
      const res = NextResponse.json({
        success: true,
        user: loggedInUser,
        permissions: ROLE_PERMISSIONS[loggedInUser.role],
        allUsers: isModerationAdmin(loggedInUser) ? await userRepository.getAllUsers() : [loggedInUser],
        message: `Đăng nhập thành công: ${loggedInUser.name} (${loggedInUser.username})`,
      });
      attachSsoCookies(res, loggedInUser);
      return res;
    }

    // 2. Đăng xuất
    if (action === 'logout') {
      const res = NextResponse.json({
        success: true,
        user: null,
        permissions: ROLE_PERMISSIONS.user,
        message: 'Đã đăng xuất khỏi hệ thống.',
      });
      clearSsoCookies(res);
      return res;
    }

    // 3. Tự đăng ký tài khoản khách hàng (cố định role='user', số dư 0đ)
    if (action === 'register') {
      const limit = await consumeRateLimit(`register:ip:${ip}`, 5, 60 * 60);
      if (!limit.allowed) {
        return NextResponse.json(
          { error: 'Bạn đã tạo quá nhiều tài khoản trong thời gian ngắn. Vui lòng thử lại sau.' },
          { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } }
        );
      }
      const cleanUname = String(username || String(email || '').split('@')[0] || '').trim();
      if (!USERNAME_PATTERN.test(cleanUname)) {
        return NextResponse.json(
          { error: 'ID đăng nhập 3–32 ký tự, chỉ gồm chữ không dấu, số và các ký tự _ . -' },
          { status: 400 }
        );
      }
      const passwordError = validatePassword(password);
      if (passwordError) return NextResponse.json({ error: passwordError }, { status: 400 });

      const cleanEmail = String(email || '').trim();
      if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return NextResponse.json({ error: 'Email không hợp lệ.' }, { status: 400 });
      }
      if (cleanEmail && (await userRepository.getUserByEmail(cleanEmail))) {
        return NextResponse.json({ error: 'Email này đã được đăng ký.' }, { status: 400 });
      }

      const created = await userRepository.createUser(
        String(name || cleanUname).slice(0, 120),
        cleanEmail,
        'user',
        undefined,
        { username: cleanUname, password: String(password), phone: String(phone || '').slice(0, 20), walletBalanceVnd: 0 }
      );
      if (created.error || !created.user) {
        return NextResponse.json({ error: created.error || 'Không tạo được tài khoản' }, { status: 400 });
      }

      const registeredUser = created.user;
      const res = NextResponse.json({
        success: true,
        user: registeredUser,
        allUsers: [registeredUser],
        permissions: ROLE_PERMISSIONS.user,
        message: `Đăng ký tài khoản "${registeredUser.username}" thành công!`,
      });
      attachSsoCookies(res, registeredUser);
      return res;
    }

    const { user: caller } = await resolveRequestUser(req);
    if (!caller) {
      return NextResponse.json({ error: 'Vui lòng đăng nhập.' }, { status: 401 });
    }

    // 4. Cập nhật thông tin (chính chủ, Mod với khách hàng/seller, hoặc Admin)
    if (action === 'update_user') {
      if (!userId) return NextResponse.json({ error: 'userId là bắt buộc' }, { status: 400 });
      const target = await userRepository.getUserById(String(userId));
      if (!target) return NextResponse.json({ error: 'Không tìm thấy người dùng' }, { status: 404 });

      const isSelfUpdate = caller.id === target.id;
      const callerIsAdmin = isStrictAdmin(caller);
      if (!isSelfUpdate && !canManageTarget(caller, target)) {
        return NextResponse.json({ error: 'Bạn không có quyền chỉnh sửa tài khoản này.' }, { status: 403 });
      }
      if (body.password) {
        const passwordError = validatePassword(body.password);
        if (passwordError) return NextResponse.json({ error: passwordError }, { status: 400 });
      }
      if (body.username !== undefined && body.username !== target.username && !USERNAME_PATTERN.test(String(body.username))) {
        return NextResponse.json({ error: 'ID đăng nhập không hợp lệ.' }, { status: 400 });
      }

      const basicPatch = {
        name: body.name,
        email: body.email,
        phone: body.phone,
        ...(body.password ? { password: String(body.password) } : {}),
      };
      // Chỉ Admin được đổi role / quyền chức năng; Mod chỉ được đổi thông tin cơ bản + trạng thái của khách hàng.
      const safePatch = callerIsAdmin && !isSelfUpdate
        ? {
            ...basicPatch,
            username: body.username && body.username !== target.username ? String(body.username) : undefined,
            role: body.role && body.role !== target.role ? body.role : undefined,
            status: body.status,
            allowedModules: body.allowedModules,
            allowedFeatures: body.allowedFeatures,
          }
        : !isSelfUpdate
          ? { ...basicPatch, status: body.status }
          : basicPatch;
      const requestedStatus = (safePatch as { status?: unknown }).status;
      if (requestedStatus !== undefined && !['active', 'suspended'].includes(String(requestedStatus))) {
        return NextResponse.json({ error: 'Trạng thái không hợp lệ.' }, { status: 400 });
      }

      const result = await userRepository.updateUser(target.id, safePatch);
      if (result.error || !result.user) {
        return NextResponse.json({ error: result.error || 'Không cập nhật được' }, { status: 400 });
      }
      const updated = result.user;
      const res = NextResponse.json({
        success: true,
        user: updated,
        allUsers: isModerationAdmin(caller) ? await userRepository.getAllUsers() : [updated],
        message: `Đã cập nhật thông tin cho ${updated.name}`,
      });
      if (caller.id === updated.id) attachSsoCookies(res, updated);
      return res;
    }

    // Mọi thao tác quản trị bên dưới bắt buộc Admin / Mod
    if (!isModerationAdmin(caller)) {
      return NextResponse.json(
        { error: 'Truy cập bị từ chối: Yêu cầu quyền Quản trị viên (Admin/Mod).' },
        { status: 403 }
      );
    }

    // 9. Khóa / Mở khóa tài khoản (Mod: chỉ khách hàng / seller)
    if (action === 'toggle_status') {
      if (!userId) return NextResponse.json({ error: 'userId là bắt buộc' }, { status: 400 });
      const target = await userRepository.getUserById(String(userId));
      if (!canManageTarget(caller, target) || isMasterAdminId(target?.id)) {
        return NextResponse.json({ error: 'Bạn không có quyền khóa tài khoản này.' }, { status: 403 });
      }
      const updated = await userRepository.toggleUserStatus(String(userId));
      if (!updated) return NextResponse.json({ error: 'Không tìm thấy tài khoản' }, { status: 404 });
      return NextResponse.json({
        success: true,
        user: updated,
        allUsers: await userRepository.getAllUsers(),
        message: `Tài khoản ${updated.name} hiện đang: ${updated.status === 'active' ? 'Đang hoạt động' : 'Đã tạm khóa'}`,
      });
    }

    // Các thao tác bên dưới (vai trò, tạo tài khoản, phân quyền, số dư, xóa) chỉ dành cho Admin.
    if (!isStrictAdmin(caller)) {
      return NextResponse.json(
        { error: 'Chỉ Quản trị viên tối cao (Admin) mới được thực hiện thao tác này.' },
        { status: 403 }
      );
    }

    // 5. Đổi role
    if (action === 'switch_role') {
      if (!userId) return NextResponse.json({ error: 'Thiếu userId cần cập nhật vai trò' }, { status: 400 });
      const result = await userRepository.updateRole(String(userId), role as UserRole);
      if (result.error || !result.user) {
        return NextResponse.json({ error: result.error || 'Không cập nhật được vai trò' }, { status: 400 });
      }
      const res = NextResponse.json({
        success: true,
        user: result.user,
        allUsers: await userRepository.getAllUsers(),
        message: `Đã cập nhật vai trò sang: ${String(role).toUpperCase()}`,
      });
      if (caller.id === result.user.id) attachSsoCookies(res, result.user);
      return res;
    }

    // 6. Tạo tài khoản mới
    if (action === 'create_user') {
      const cleanUname = String(username || String(email || '').split('@')[0] || '').trim();
      if (!USERNAME_PATTERN.test(cleanUname)) {
        return NextResponse.json({ error: 'ID đăng nhập 3–32 ký tự, chỉ gồm chữ không dấu, số và _ . -' }, { status: 400 });
      }
      const passwordError = validatePassword(password);
      if (passwordError) return NextResponse.json({ error: passwordError }, { status: 400 });
      const initialBalance = amount !== undefined ? Math.max(0, Math.round(Number(amount) || 0)) : 0;

      const created = await userRepository.createUser(
        String(name || cleanUname),
        String(email || ''),
        (role as UserRole) || 'user',
        avatar,
        {
          username: cleanUname,
          password: String(password),
          phone: String(phone || ''),
          walletBalanceVnd: initialBalance,
          allowedModules,
          allowedFeatures,
        }
      );
      if (created.error || !created.user) {
        return NextResponse.json({ error: created.error || 'Không tạo được tài khoản' }, { status: 400 });
      }
      return NextResponse.json({
        success: true,
        user: created.user,
        allUsers: await userRepository.getAllUsers(),
        permissions: ROLE_PERMISSIONS[created.user.role],
        message: `Tạo tài khoản "${created.user.username}" thành công!`,
      });
    }

    // 7. Cập nhật phân quyền vùng hiển thị & chức năng
    if (action === 'update_user_permissions') {
      if (!userId) return NextResponse.json({ error: 'userId là bắt buộc' }, { status: 400 });
      const existing = await userRepository.getUserById(String(userId));
      if (!existing) return NextResponse.json({ error: 'Không tìm thấy tài khoản' }, { status: 404 });
      if (password) {
        const passwordError = validatePassword(password);
        if (passwordError) return NextResponse.json({ error: passwordError }, { status: 400 });
      }

      const result = await userRepository.updateUser(existing.id, {
        allowedModules: allowedModules ? { ...(existing.allowedModules || {}), ...allowedModules } : undefined,
        allowedFeatures: allowedFeatures ? { ...(existing.allowedFeatures || {}), ...allowedFeatures } : undefined,
        ...(password ? { password: String(password) } : {}),
        ...(username && username !== existing.username ? { username: String(username) } : {}),
        ...(role && role !== existing.role ? { role } : {}),
      });
      if (result.error || !result.user) {
        return NextResponse.json({ error: result.error || 'Không cập nhật được' }, { status: 400 });
      }
      const res = NextResponse.json({
        success: true,
        user: result.user,
        allUsers: await userRepository.getAllUsers(),
        message: `Đã lưu cấu hình vùng hiển thị & quyền chức năng cho tài khoản ${result.user.username}!`,
      });
      if (caller.id === result.user.id) attachSsoCookies(res, result.user);
      return res;
    }

    // 8. Điều chỉnh số dư ví (Admin)
    if (action === 'adjust_balance') {
      if (!userId) return NextResponse.json({ error: 'userId là bắt buộc' }, { status: 400 });
      const delta = Math.round(Number(amount) || 0);
      if (!delta) return NextResponse.json({ error: 'Số tiền điều chỉnh không hợp lệ' }, { status: 400 });
      const description =
        String(body.description || '').slice(0, 300) ||
        `Điều chỉnh số dư ví quản trị: ${delta >= 0 ? '+' : '-'}${Math.abs(delta).toLocaleString('vi-VN')} đ (bởi ${caller.username})`;
      const newBal = await userRepository.adjustBalance(String(userId), delta, description);
      return NextResponse.json({
        success: true,
        balanceVnd: newBal,
        allUsers: await userRepository.getAllUsers(),
        message: `Đã điều chỉnh ${delta >= 0 ? '+' : ''}${delta.toLocaleString('vi-VN')} đ`,
      });
    }

    // 10. Xóa tài khoản
    if (action === 'delete_user') {
      if (!userId) return NextResponse.json({ error: 'userId là bắt buộc' }, { status: 400 });
      if (String(userId) === caller.id) {
        return NextResponse.json({ error: 'Không thể tự xóa tài khoản đang đăng nhập.' }, { status: 400 });
      }
      const result = await userRepository.deleteUser(String(userId));
      if (!result.ok) {
        return NextResponse.json({ error: result.error || 'Không thể xóa tài khoản này' }, { status: 400 });
      }
      return NextResponse.json({
        success: true,
        allUsers: await userRepository.getAllUsers(),
        message: 'Đã xóa tài khoản thành công',
      });
    }

    return NextResponse.json({ error: 'Action không hợp lệ' }, { status: 400 });
  } catch (err) {
    return apiErrorResponse(err);
  }
}
