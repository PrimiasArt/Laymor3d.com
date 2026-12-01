import { userRepository } from '@/backend/repositories/UserRepository';

class UserWalletService {
  private unlockedProfilesByUser = new Map<string, Set<string>>();

  private getUnlockedSet(userId?: string): Set<string> {
    const uid = userId || userRepository.getDefaultCustomer().id;
    let set = this.unlockedProfilesByUser.get(uid);
    if (!set) {
      set = new Set<string>(['benchy']);
      this.unlockedProfilesByUser.set(uid, set);
    }
    return set;
  }

  getBalance(userId?: string): number {
    const u = userId ? userRepository.getUserById(userId) : userRepository.getDefaultCustomer();
    return u?.walletBalanceVnd ?? 0;
  }

  getUnlockedProfiles(userId?: string): string[] {
    return Array.from(this.getUnlockedSet(userId));
  }

  topUp(amount: number, userId?: string): number {
    const targetId = userId || userRepository.getDefaultCustomer().id;
    return userRepository.updateBalance(targetId, amount);
  }

  hasUnlocked(modelId: string, userId?: string): boolean {
    return this.getUnlockedSet(userId).has(modelId);
  }

  unlock(modelId: string, cost = 1000, userId?: string): { success: boolean; error?: string } {
    const target = userId ? userRepository.getUserById(userId) : userRepository.getDefaultCustomer();
    if (!target) return { success: false, error: 'Không tìm thấy tài khoản' };
    const set = this.getUnlockedSet(target.id);
    if (set.has(modelId)) {
      return { success: true };
    }
    if (target.walletBalanceVnd < cost) {
      return { success: false, error: 'Số dư ví không đủ' };
    }
    userRepository.updateBalance(target.id, -cost);
    set.add(modelId);
    return { success: true };
  }

  lock(modelId: string, refund = 1000, userId?: string): void {
    const targetId = userId || userRepository.getDefaultCustomer().id;
    const set = this.getUnlockedSet(targetId);
    if (set.has(modelId)) {
      set.delete(modelId);
      userRepository.updateBalance(targetId, refund);
    }
  }

  deduct(
    amount: number,
    reason?: string,
    userId?: string
  ): { success: boolean; newBalance: number; error?: string } {
    const target = userId ? userRepository.getUserById(userId) : userRepository.getDefaultCustomer();
    if (!target) {
      return { success: false, newBalance: 0, error: 'Không tìm thấy tài khoản' };
    }
    if (target.walletBalanceVnd < amount) {
      return { success: false, newBalance: target.walletBalanceVnd, error: 'Số dư ví không đủ' };
    }
    const newBal = userRepository.updateBalance(target.id, -amount);
    if (reason) {
      userRepository.addTransaction({
        userId: target.id,
        amountVnd: amount,
        method: 'wallet',
        type: 'withdraw',
        status: 'completed',
        description: reason,
      });
    }
    return { success: true, newBalance: newBal };
  }

  deposit(amount: number, reason?: string, userId?: string): number {
    const targetId = userId || userRepository.getDefaultCustomer().id;
    const newBal = userRepository.updateBalance(targetId, amount);
    if (reason) {
      userRepository.addTransaction({
        userId: targetId,
        amountVnd: amount,
        method: 'wallet',
        type: 'deposit',
        status: 'completed',
        description: reason,
      });
    }
    return newBal;
  }
}

export const userWalletService = new UserWalletService();
