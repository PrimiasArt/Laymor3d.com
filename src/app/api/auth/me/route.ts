import { NextRequest, NextResponse } from 'next/server';
import { userRepository, sanitizeUserForClient } from '@/backend/repositories/UserRepository';
import { ROLE_PERMISSIONS, UserRole } from '@/backend/domain/user';
import {
  attachSsoCookies,
  clearSsoCookies,
  resolveRequestUser,
  isModerationAdmin,
} from '@/backend/services/auth/sessionGuard';

export async function GET(req: NextRequest) {
  const { user } = await resolveRequestUser(req);

  const permissions = user ? ROLE_PERMISSIONS[user.role] : ROLE_PERMISSIONS.user;
  const allUsers = isModerationAdmin(user)
    ? userRepository.getAllUsers()
    : user
      ? [sanitizeUserForClient(user)]
      : [];

  const res = NextResponse.json({
    success: true,
    user,
    permissions,
    allUsers,
  });

  if (user) {
    attachSsoCookies(res, user);
  }

  return res;
}

export async function POST(req: NextRequest) {
  try {
    await userRepository.ensureHydrated();
    const body = await req.json();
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
    } = body;

    // 1. Đăng nhập hệ thống bằng ID / Username + Password (đồng bộ SSO toàn miền / và /3dsim)
    if (action === 'login') {
      const loginId = identifier || username || email || '';
      const result = userRepository.authenticate(loginId, password || '');
      if (result.error || !result.user) {
        return NextResponse.json(
          { success: false, error: result.error || 'Sai thông tin đăng nhập' },
          { status: 401 }
        );
      }

      const loggedInUser = result.user;
      const res = NextResponse.json({
        success: true,
        user: loggedInUser,
        permissions: ROLE_PERMISSIONS[loggedInUser.role],
        allUsers: isModerationAdmin(loggedInUser)
          ? userRepository.getAllUsers()
          : [loggedInUser],
        message: `Đăng nhập thành công: ${loggedInUser.name} (${loggedInUser.username})`,
      });
      attachSsoCookies(res, loggedInUser);
      return res;
    }

    // 2. Đăng xuất tài khoản (xóa sạch phiên SSO trên cả / và /3dsim, không đụng phiên người khác)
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

    // 3. Tự đăng ký tài khoản khách hàng (cố định role='user', số dư khởi tạo 0đ)
    if (action === 'register') {
      if (!username && !email) {
        return NextResponse.json(
          { error: 'Vui lòng nhập ID đăng nhập (Username) hoặc Email!' },
          { status: 400 }
        );
      }
      if (!password || String(password).length < 6) {
        return NextResponse.json(
          { error: 'Mật khẩu tối thiểu 6 ký tự.' },
          { status: 400 }
        );
      }
      const cleanUname = (username || email?.split('@')[0] || '').trim();
      if (userRepository.getUserByUsername(cleanUname)) {
        return NextResponse.json(
          { error: `ID đăng nhập "${cleanUname}" đã tồn tại trong hệ thống!` },
          { status: 400 }
        );
      }

      const registeredUser = userRepository.createUser(
        name || cleanUname || 'Thành Viên LAYMOR',
        email || `${cleanUname}@laymor3d.com`,
        'user',
        avatar,
        {
          username: cleanUname,
          password,
          phone: phone || '',
          walletBalanceVnd: 0,
        }
      );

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

    // Xác thực phiên người gọi cho các thao tác quản trị hoặc tự cập nhật hồ sơ
    const { user: caller } = await resolveRequestUser(req);
    const callerIsAdmin = isModerationAdmin(caller);

    // 4. Cập nhật thông tin người dùng (Admin hoặc chính chủ tự cập nhật hồ sơ cá nhân)
    if (action === 'update_user') {
      if (!userId) {
        return NextResponse.json({ error: 'userId là bắt buộc' }, { status: 400 });
      }
      const isSelfUpdate = Boolean(caller && caller.id === userId);
      if (!callerIsAdmin && !isSelfUpdate) {
        return NextResponse.json(
          { error: 'Bạn không có quyền chỉnh sửa tài khoản này.' },
          { status: 403 }
        );
      }

      const safePatch = callerIsAdmin
        ? {
            name: body.name,
            username: body.username,
            password: body.password,
            email: body.email,
            phone: body.phone,
            role: body.role,
            status: body.status,
            allowedModules: body.allowedModules,
            allowedFeatures: body.allowedFeatures,
          }
        : {
            name: body.name,
            email: body.email,
            phone: body.phone,
            ...(body.password ? { password: body.password } : {}),
          };

      const updated = userRepository.updateUser(userId, safePatch);
      if (!updated) {
        return NextResponse.json({ error: 'Không tìm thấy người dùng' }, { status: 404 });
      }

      const res = NextResponse.json({
        success: true,
        user: updated,
        allUsers: callerIsAdmin ? userRepository.getAllUsers() : [updated],
        message: `Đã cập nhật thông tin cho ${updated.name}`,
      });
      if (caller && caller.id === updated.id) {
        attachSsoCookies(res, updated);
      }
      return res;
    }

    // Mọi thao tác quản trị bên dưới bắt buộc quyền Admin / Mod
    if (!callerIsAdmin) {
      return NextResponse.json(
        { error: 'Truy cập bị từ chối: Yêu cầu quyền Quản trị viên (Admin/Mod).' },
        { status: 403 }
      );
    }

    // 5. Đổi role của user (dành cho Admin)
    if (action === 'switch_role') {
      if (!userId) {
        return NextResponse.json({ error: 'Thiếu userId cần cập nhật vai trò' }, { status: 400 });
      }
      userRepository.updateRole(userId, role as UserRole);
      const updated = userRepository.getUserById(userId);
      const safeUpdated = updated ? sanitizeUserForClient(updated) : undefined;
      const res = NextResponse.json({
        success: true,
        user: safeUpdated,
        allUsers: userRepository.getAllUsers(),
        message: `Đã cập nhật vai trò sang: ${String(role).toUpperCase()}`,
      });
      if (safeUpdated && caller && caller.id === safeUpdated.id) {
        attachSsoCookies(res, safeUpdated);
      }
      return res;
    }

    // 6. Tạo tài khoản mới từ Admin (kèm ID đăng nhập, mật khẩu, phân vùng hiển thị & quyền chức năng)
    if (action === 'create_user') {
      if (!username && !email) {
        return NextResponse.json(
          { error: 'Vui lòng nhập ID đăng nhập (Username) cho tài khoản mới!' },
          { status: 400 }
        );
      }
      const existing = username ? userRepository.getUserByUsername(username) : undefined;
      if (existing) {
        return NextResponse.json(
          { error: `ID đăng nhập "${username}" đã tồn tại trong hệ thống!` },
          { status: 400 }
        );
      }

      const newUser = userRepository.createUser(
        name || username || 'Thành Viên Trải Nghiệm',
        email || `${username}@laymor3d.com`,
        (role as UserRole) || 'user',
        avatar,
        {
          username: username || email?.split('@')[0],
          password: password || '123456',
          phone: phone || '',
          walletBalanceVnd: amount !== undefined ? Number(amount) : 100000,
          allowedModules,
          allowedFeatures,
        }
      );

      return NextResponse.json({
        success: true,
        user: newUser,
        allUsers: userRepository.getAllUsers(),
        permissions: ROLE_PERMISSIONS[newUser.role],
        message: `Tạo tài khoản "${newUser.username}" thành công!`,
      });
    }

    // 7. Cập nhật phân quyền Vùng Hiển Thị (allowedModules) & Chức Năng Sử Dụng (allowedFeatures)
    if (action === 'update_user_permissions') {
      if (!userId) {
        return NextResponse.json({ error: 'userId là bắt buộc' }, { status: 400 });
      }
      const existing = userRepository.getUserById(userId);
      if (!existing) {
        return NextResponse.json({ error: 'Không tìm thấy tài khoản' }, { status: 404 });
      }

      const updated = userRepository.updateUser(userId, {
        allowedModules: allowedModules
          ? { ...(existing.allowedModules || {}), ...allowedModules }
          : existing.allowedModules,
        allowedFeatures: allowedFeatures
          ? { ...(existing.allowedFeatures || {}), ...allowedFeatures }
          : existing.allowedFeatures,
        ...(password ? { password } : {}),
        ...(username ? { username } : {}),
        ...(role ? { role } : {}),
      });

      const res = NextResponse.json({
        success: true,
        user: updated,
        allUsers: userRepository.getAllUsers(),
        message: `Đã lưu cấu hình vùng hiển thị & quyền chức năng cho tài khoản ${updated?.username}!`,
      });
      if (updated && caller && caller.id === updated.id) {
        attachSsoCookies(res, updated);
      }
      return res;
    }

    // 8. Nạp / điều chỉnh số dư ví từ Admin (chỉ Admin tối cao)
    if (action === 'adjust_balance') {
      if (caller?.role !== 'admin') {
        return NextResponse.json(
          { error: 'Chỉ Quản trị viên tối cao (Admin) mới được điều chỉnh số dư ví.' },
          { status: 403 }
        );
      }
      if (!userId) {
        return NextResponse.json({ error: 'userId là bắt buộc' }, { status: 400 });
      }
      const delta = Number(amount) || 0;
      const newBal = userRepository.updateBalance(userId, delta);
      userRepository.addTransaction({
        userId,
        amountVnd: Math.abs(delta),
        method: 'wallet',
        type: delta >= 0 ? 'deposit' : 'withdraw',
        status: 'completed',
        description:
          body.description ||
          `Điều chỉnh số dư ví quản trị: ${delta >= 0 ? '+' : '-'}${Math.abs(delta).toLocaleString('vi-VN')} đ`,
      });
      return NextResponse.json({
        success: true,
        balanceVnd: newBal,
        allUsers: userRepository.getAllUsers(),
        message: `Đã điều chỉnh ${delta >= 0 ? '+' : ''}${delta.toLocaleString('vi-VN')} đ`,
      });
    }

    // 9. Khóa / Mở khóa tài khoản (Toggle Status)
    if (action === 'toggle_status') {
      if (!userId) {
        return NextResponse.json({ error: 'userId là bắt buộc' }, { status: 400 });
      }
      const updated = userRepository.toggleUserStatus(userId);
      if (!updated) {
        return NextResponse.json({ error: 'Không thể khóa tài khoản Quản trị viên tối cao' }, { status: 400 });
      }
      return NextResponse.json({
        success: true,
        user: updated,
        allUsers: userRepository.getAllUsers(),
        message: `Tài khoản ${updated.name} hiện đang: ${updated.status === 'active' ? 'Đang hoạt động' : 'Đã tạm khóa'}`,
      });
    }

    // 10. Xóa tài khoản
    if (action === 'delete_user') {
      if (!userId) {
        return NextResponse.json({ error: 'userId là bắt buộc' }, { status: 400 });
      }
      const deleted = userRepository.deleteUser(userId);
      if (!deleted) {
        return NextResponse.json({ error: 'Không thể xóa tài khoản này' }, { status: 400 });
      }
      return NextResponse.json({
        success: true,
        allUsers: userRepository.getAllUsers(),
        message: 'Đã xóa tài khoản thành công',
      });
    }

    return NextResponse.json({ error: 'Action không hợp lệ' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

