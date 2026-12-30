import type { SystemModuleKey } from './config';

export type UserRole = 'admin' | 'mod' | 'seller' | 'staff' | 'user';

/**
 * Các chức năng cụ thể mà tài khoản người dùng được phép sử dụng (Feature Action Permissions).
 * Admin có thể bật/tắt từng quyền này cho mỗi tài khoản người dùng.
 */
export interface IUserFeaturePermissions {
  canEditPrintProfile: boolean;      // Chỉnh sửa bộ thông số in Bambu Studio trên 3D Simulator
  canExport3MF: boolean;             // Xuất file .3MF kèm đầy đủ profile Bambu Studio & G-code
  canSubmitDefectKnowledge: boolean; // Gửi báo cáo lỗi thực tế & giải thích để hệ thống học
  canUseAI3DGenerator: boolean;      // Tạo phôi 3D bằng AI (Trellis / Tripo / Meshy)
  canUseCrossReference: boolean;     // Sử dụng đối chiếu tri thức & tự động sửa lỗi (Auto-Fix)
  canOrderPrintService: boolean;     // Đặt lệnh in 3D xưởng & thanh toán ví
  canManageKnowledgeBase: boolean;   // Chỉnh sửa & phê duyệt kho tri thức giả lập (Admin / Chuyên gia)
}

export const DEFAULT_USER_FEATURE_PERMISSIONS: Record<UserRole, IUserFeaturePermissions> = {
  admin: {
    canEditPrintProfile: true,
    canExport3MF: true,
    canSubmitDefectKnowledge: true,
    canUseAI3DGenerator: true,
    canUseCrossReference: true,
    canOrderPrintService: true,
    canManageKnowledgeBase: true,
  },
  mod: {
    canEditPrintProfile: true,
    canExport3MF: true,
    canSubmitDefectKnowledge: true,
    canUseAI3DGenerator: true,
    canUseCrossReference: true,
    canOrderPrintService: true,
    canManageKnowledgeBase: true,
  },
  staff: {
    canEditPrintProfile: true,
    canExport3MF: true,
    canSubmitDefectKnowledge: true,
    canUseAI3DGenerator: true,
    canUseCrossReference: true,
    canOrderPrintService: true,
    canManageKnowledgeBase: false,
  },
  seller: {
    canEditPrintProfile: true,
    canExport3MF: true,
    canSubmitDefectKnowledge: false,
    canUseAI3DGenerator: true,
    canUseCrossReference: true,
    canOrderPrintService: true,
    canManageKnowledgeBase: false,
  },
  user: {
    canEditPrintProfile: true,
    canExport3MF: true,
    canSubmitDefectKnowledge: false,
    canUseAI3DGenerator: true,
    canUseCrossReference: true,
    canOrderPrintService: true,
    canManageKnowledgeBase: false,
  },
};

export interface IUser {
  id: string;
  username: string;                  // ID đăng nhập riêng (VD: hlcai_admin)
  password?: string;                 // Mật khẩu đăng nhập
  name: string;
  email: string;
  role: UserRole;
  avatar: string;
  walletBalanceVnd: number;
  phone?: string;
  address?: string;
  createdAt: string;
  status: 'active' | 'suspended';
  googleId?: string;
  sellerStoreName?: string;
  sellerRating?: number;
  sellerPendingBalanceVnd?: number;
  /**
   * Cấu hình tắt/mở các vùng chức năng (Modules) mà tài khoản này có thể nhìn thấy trên giao diện.
   * Nếu được thiết lập cho user, giá trị này sẽ ưu tiên hơn cấu hình mặc định của Role.
   */
  allowedModules?: Partial<Record<SystemModuleKey, boolean>>;
  /**
   * Cấu hình tắt/mở các chức năng thao tác cụ thể mà tài khoản này có thể sử dụng.
   */
  allowedFeatures?: Partial<IUserFeaturePermissions>;
}

export interface IPermission {
  canAccessAdmin: boolean;
  canAccessSeller: boolean;
  canManageUsers: boolean;
  canManageOrders: boolean;
  canManageProducts: boolean;
  canModerateCommunity: boolean;
  canAdjustWallet: boolean;
  canConfigureAIPricing: boolean;
}

export const ROLE_PERMISSIONS: Record<UserRole, IPermission> = {
  admin: {
    canAccessAdmin: true,
    canAccessSeller: true,
    canManageUsers: true,
    canManageOrders: true,
    canManageProducts: true,
    canModerateCommunity: true,
    canAdjustWallet: true,
    canConfigureAIPricing: true,
  },
  mod: {
    canAccessAdmin: true,
    canAccessSeller: true,
    canManageUsers: false,
    canManageOrders: true,
    canManageProducts: true,
    canModerateCommunity: true,
    canAdjustWallet: false,
    canConfigureAIPricing: false,
  },
  seller: {
    canAccessAdmin: false,
    canAccessSeller: true,
    canManageUsers: false,
    canManageOrders: true,
    canManageProducts: true,
    canModerateCommunity: false,
    canAdjustWallet: false,
    canConfigureAIPricing: false,
  },
  staff: {
    canAccessAdmin: true,
    canAccessSeller: false,
    canManageUsers: false,
    canManageOrders: true,
    canManageProducts: false,
    canModerateCommunity: false,
    canAdjustWallet: false,
    canConfigureAIPricing: false,
  },
  user: {
    canAccessAdmin: false,
    canAccessSeller: false,
    canManageUsers: false,
    canManageOrders: false,
    canManageProducts: false,
    canModerateCommunity: false,
    canAdjustWallet: false,
    canConfigureAIPricing: false,
  },
};

/**
 * Tài khoản Admin chính được tạo từ biến môi trường ADMIN_USERNAME + ADMIN_PASSWORD_HASH
 * (xem src/backend/db/schema.ts). Không còn tài khoản / mật khẩu mẫu viết cứng trong mã nguồn.
 */
