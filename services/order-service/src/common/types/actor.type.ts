import { ForbiddenException } from '@nestjs/common';

export interface ActorContext {
  userId?: string;
  username?: string;
  role?: string;
  branchId?: string | null;
}

export function assertAdminOnly(actor?: ActorContext, actionLabel = 'thao tác này'): void {
  if (!actor) return;
  const role = String(actor.role || '').toUpperCase();
  if (role !== 'ADMIN') {
    throw new ForbiddenException(`Chỉ Quản trị viên (ADMIN) mới có quyền thực hiện ${actionLabel}!`);
  }
}

export function assertManagerBranchAccess(
  actor: ActorContext | undefined,
  targetBranchId: string | null | undefined,
  resourceLabel = 'dữ liệu chi nhánh khác',
): void {
  if (!actor) return;
  const role = String(actor.role || '').toUpperCase();
  if (role === 'ADMIN') return;
  if (role === 'MANAGER') {
    if (!actor.branchId) {
      throw new ForbiddenException('Tài khoản Quản lý chưa được gán chi nhánh hợp lệ!');
    }
    if (String(targetBranchId || '') !== String(actor.branchId)) {
      throw new ForbiddenException(
        `Quản lý chi nhánh ${actor.branchId} không có quyền truy cập hoặc chỉnh sửa ${resourceLabel} (CN ${targetBranchId})!`,
      );
    }
  }
}

export function resolveScopedBranchId(
  actor: ActorContext | undefined,
  requestedBranchId?: string | null,
): string | undefined {
  if (actor && String(actor.role || '').toUpperCase() === 'MANAGER' && actor.branchId) {
    return String(actor.branchId);
  }
  return requestedBranchId !== undefined && requestedBranchId !== null && String(requestedBranchId) !== ''
    ? String(requestedBranchId)
    : undefined;
}
