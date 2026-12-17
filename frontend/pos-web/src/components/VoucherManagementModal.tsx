import React, { useState, useEffect, useCallback } from 'react';
import { Ticket, Plus, X, Trash2, Power, Pencil, RefreshCw } from 'lucide-react';
import api from '../lib/axios';
import { cn, formatCurrency, toVnDateInputValue } from '../lib/utils';

interface VoucherItem {
  id: string;
  code: string;
  name: string;
  discountType: 'PERCENT' | 'AMOUNT';
  discountValue: number;
  maxDiscountAmount: number | null;
  minOrderAmount: number;
  maxUses: number | null;
  usedCount: number;
  branchId: string | null;
  expiresAt: string | null;
  isActive: boolean;
}

interface VoucherManagementModalProps {
  isOpen: boolean;
  onClose: () => void;
  branches?: Array<{ id: string; name: string }>;
}

const EMPTY_FORM = {
  code: '',
  name: '',
  discountType: 'PERCENT' as 'PERCENT' | 'AMOUNT',
  discountValue: '10',
  maxDiscountAmount: '',
  minOrderAmount: '0',
  maxUses: '',
  branchId: '',
  expiresAt: '',
};

export const VoucherManagementModal: React.FC<VoucherManagementModalProps> = ({
  isOpen,
  onClose,
  branches = [],
}) => {
  const [vouchers, setVouchers] = useState<VoucherItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchVouchers = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await api.get('/vouchers?includePersonal=true');
      setVouchers(Array.isArray(res.data) ? res.data : []);
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.message || 'Không thể tải danh sách voucher');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      fetchVouchers();
      setErrorMsg(null);
    }
  }, [isOpen, fetchVouchers]);

  if (!isOpen) return null;

  const handleEdit = (v: VoucherItem) => {
    setEditingId(v.id);
    setForm({
      code: v.code,
      name: v.name,
      discountType: v.discountType,
      discountValue: String(v.discountValue),
      maxDiscountAmount: v.maxDiscountAmount != null ? String(v.maxDiscountAmount) : '',
      minOrderAmount: String(v.minOrderAmount || 0),
      maxUses: v.maxUses != null ? String(v.maxUses) : '',
      branchId: v.branchId || '',
      expiresAt: v.expiresAt ? toVnDateInputValue(v.expiresAt) : '',
    });
    setErrorMsg(null);
  };

  const handleResetForm = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setErrorMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setErrorMsg(null);
    try {
      const payload = {
        code: form.code.trim().toUpperCase(),
        name: form.name.trim(),
        discountType: form.discountType,
        discountValue: Number(form.discountValue),
        maxDiscountAmount:
          form.discountType === 'PERCENT' && form.maxDiscountAmount.trim() !== ''
            ? Number(form.maxDiscountAmount)
            : null,
        minOrderAmount: Number(form.minOrderAmount || 0),
        maxUses: form.maxUses.trim() !== '' ? Number(form.maxUses) : null,
        branchId: form.branchId || null,
        expiresAt: form.expiresAt ? `${form.expiresAt}T23:59:59+07:00` : null,
      };

      if (editingId) {
        await api.put(`/vouchers/${editingId}`, payload);
      } else {
        await api.post('/vouchers', payload);
      }
      handleResetForm();
      await fetchVouchers();
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.message || 'Lưu voucher thất bại');
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggle = async (id: string) => {
    try {
      await api.patch(`/vouchers/${id}/toggle`);
      await fetchVouchers();
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.message || 'Không thể đổi trạng thái voucher');
    }
  };

  const handleDelete = async (id: string, code: string) => {
    if (!window.confirm(`Xóa mã khuyến mãi "${code}"?`)) return;
    try {
      await api.delete(`/vouchers/${id}`);
      if (editingId === id) handleResetForm();
      await fetchVouchers();
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.message || 'Không thể xóa voucher');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden border border-zinc-200">
        {/* Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-blue-600 to-sky-600 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-white/15">
              <Ticket size={20} />
            </div>
            <div>
              <h2 className="font-bold text-lg">Quản lý Khuyến mãi & Mã Voucher</h2>
              <p className="text-xs text-blue-100">
                Tạo, kích hoạt và theo dõi lượt sử dụng mã giảm giá toàn chuỗi hoặc theo chi nhánh
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={fetchVouchers}
              className="p-2 rounded-lg hover:bg-white/15 transition-colors cursor-pointer"
              title="Làm mới"
            >
              <RefreshCw size={17} className={cn(isLoading && 'animate-spin')} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg hover:bg-white/15 transition-colors cursor-pointer"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 bg-zinc-50">
          {/* Left: Form */}
          <form
            onSubmit={handleSubmit}
            className="lg:col-span-4 bg-white rounded-2xl border border-zinc-200 p-4 space-y-3 h-fit shadow-xs"
          >
            <div className="flex items-center justify-between border-b border-zinc-100 pb-2">
              <h3 className="font-bold text-sm text-zinc-900 flex items-center gap-1.5">
                <Plus size={15} className="text-blue-600" />
                <span>{editingId ? 'Chỉnh sửa mã Voucher' : 'Tạo mã Voucher mới'}</span>
              </h3>
              {editingId && (
                <button
                  type="button"
                  onClick={handleResetForm}
                  className="text-xs text-zinc-500 hover:text-zinc-800 cursor-pointer"
                >
                  Hủy sửa
                </button>
              )}
            </div>

            {errorMsg && (
              <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
                {errorMsg}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">Mã Voucher *</label>
              <input
                type="text"
                required
                placeholder="VD: SUMMER20"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                className="w-full px-3 py-2 rounded-xl border border-zinc-300 text-sm font-bold uppercase focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">Tên chương trình *</label>
              <input
                type="text"
                required
                placeholder="VD: Giảm 20% mừng khai trương"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-zinc-300 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">Loại giảm</label>
                <select
                  value={form.discountType}
                  onChange={(e) =>
                    setForm({ ...form, discountType: e.target.value as 'PERCENT' | 'AMOUNT' })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-zinc-300 text-sm bg-white focus:ring-2 focus:ring-blue-500 focus:outline-none"
                >
                  <option value="PERCENT">Phần trăm (%)</option>
                  <option value="AMOUNT">Số tiền (VNĐ)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Giá trị ({form.discountType === 'PERCENT' ? '%' : 'VNĐ'}) *
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  max={form.discountType === 'PERCENT' ? 100 : undefined}
                  value={form.discountValue}
                  onChange={(e) => setForm({ ...form, discountValue: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-zinc-300 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
              </div>
            </div>

            {form.discountType === 'PERCENT' && (
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Giảm tối đa (VNĐ, bỏ trống = không giới hạn)
                </label>
                <input
                  type="number"
                  min={0}
                  step={1000}
                  placeholder="VD: 30000"
                  value={form.maxDiscountAmount}
                  onChange={(e) => setForm({ ...form, maxDiscountAmount: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-zinc-300 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">Đơn tối thiểu (VNĐ)</label>
                <input
                  type="number"
                  min={0}
                  step={1000}
                  value={form.minOrderAmount}
                  onChange={(e) => setForm({ ...form, minOrderAmount: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-zinc-300 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">Giới hạn lượt dùng</label>
                <input
                  type="number"
                  min={1}
                  placeholder="Không giới hạn"
                  value={form.maxUses}
                  onChange={(e) => setForm({ ...form, maxUses: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-zinc-300 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">Phạm vi chi nhánh</label>
                <select
                  value={form.branchId}
                  onChange={(e) => setForm({ ...form, branchId: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-zinc-300 text-sm bg-white focus:ring-2 focus:ring-blue-500 focus:outline-none"
                >
                  <option value="">Toàn chuỗi</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">Ngày hết hạn</label>
                <input
                  type="date"
                  value={form.expiresAt}
                  onChange={(e) => setForm({ ...form, expiresAt: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-zinc-300 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isSaving}
              className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold shadow-xs disabled:opacity-50 cursor-pointer"
            >
              {isSaving ? 'Đang lưu...' : editingId ? 'Cập nhật Voucher' : 'Tạo Voucher'}
            </button>
          </form>

          {/* Right: List */}
          <div className="lg:col-span-8 bg-white rounded-2xl border border-zinc-200 overflow-hidden shadow-xs">
            <table className="w-full text-left text-sm">
              <thead className="bg-zinc-100 text-zinc-600 text-xs uppercase border-b border-zinc-200">
                <tr>
                  <th className="px-4 py-3">Mã & Chương trình</th>
                  <th className="px-4 py-3">Mức giảm</th>
                  <th className="px-4 py-3">Điều kiện & Lượt dùng</th>
                  <th className="px-4 py-3 text-center">Trạng thái</th>
                  <th className="px-4 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200">
                {vouchers.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-zinc-400 text-xs">
                      Chưa có mã khuyến mãi nào
                    </td>
                  </tr>
                ) : (
                  vouchers.map((v) => {
                    const isExpired = v.expiresAt ? new Date() > new Date(v.expiresAt) : false;
                    const isOutOfUses = v.maxUses !== null && v.usedCount >= v.maxUses;
                    return (
                      <tr key={v.id} className="hover:bg-zinc-50">
                        <td className="px-4 py-3">
                          <div className="font-black text-blue-700 tracking-wide">{v.code}</div>
                          <div className="text-xs text-zinc-600">{v.name}</div>
                        </td>
                        <td className="px-4 py-3 font-bold text-zinc-900">
                          {v.discountType === 'PERCENT'
                            ? `${v.discountValue}%`
                            : formatCurrency(v.discountValue)}
                          {v.discountType === 'PERCENT' && v.maxDiscountAmount ? (
                            <div className="text-[11px] font-normal text-zinc-500">
                              Tối đa {formatCurrency(v.maxDiscountAmount)}
                            </div>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 text-xs text-zinc-600 space-y-0.5">
                          <div>Đơn tối thiểu: {formatCurrency(v.minOrderAmount || 0)}</div>
                          <div>
                            Đã dùng:{' '}
                            <strong>
                              {v.usedCount} / {v.maxUses ?? '∞'}
                            </strong>
                          </div>
                          {v.expiresAt && (
                            <div className={cn(isExpired && 'text-red-600 font-semibold')}>
                              HSD: {new Date(v.expiresAt).toLocaleDateString('vi-VN')}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-center">
                          {!v.isActive ? (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-zinc-200 text-zinc-600">
                              Đã tắt
                            </span>
                          ) : isExpired ? (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-red-100 text-red-700">
                              Hết hạn
                            </span>
                          ) : isOutOfUses ? (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800">
                              Hết lượt
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-700">
                              Hoạt động
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleToggle(v.id)}
                              title={v.isActive ? 'Tạm tắt' : 'Kích hoạt'}
                              className={cn(
                                'p-1.5 rounded-lg border cursor-pointer',
                                v.isActive
                                  ? 'text-emerald-600 border-emerald-200 hover:bg-emerald-50'
                                  : 'text-zinc-500 border-zinc-200 hover:bg-zinc-100',
                              )}
                            >
                              <Power size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleEdit(v)}
                              title="Chỉnh sửa"
                              className="p-1.5 rounded-lg border border-zinc-200 text-blue-600 hover:bg-blue-50 cursor-pointer"
                            >
                              <Pencil size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(v.id, v.code)}
                              title="Xóa"
                              className="p-1.5 rounded-lg border border-zinc-200 text-red-600 hover:bg-red-50 cursor-pointer"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
