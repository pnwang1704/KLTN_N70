import React, { useState, useEffect, useCallback } from 'react';
import {
  Truck,
  PackageCheck,
  ArrowLeftRight,
  Building2,
  Plus,
  X,
  Trash2,
  RotateCw,
  Sparkles,
  AlertTriangle,
  Receipt,
  Send,
} from 'lucide-react';
import api from '../lib/axios';
import { cn, formatCurrency, formatDateTimeFull } from '../lib/utils';

function extractApiError(err: any, fallback: string): string {
  const msg = err?.response?.data?.message || err?.message;
  if (Array.isArray(msg)) return msg.join(', ');
  return msg ? String(msg) : fallback;
}

const PO_STATUS_META: Record<string, { label: string; badge: string }> = {
  DRAFT: { label: 'Bản nháp (DRAFT)', badge: 'bg-zinc-100 text-zinc-700 border-zinc-300' },
  ORDERED: { label: 'Đã đặt hàng', badge: 'bg-blue-100 text-blue-800 border-blue-200' },
  PARTIALLY_RECEIVED: { label: 'Nhận 1 phần', badge: 'bg-amber-100 text-amber-800 border-amber-200' },
  RECEIVED: { label: 'Đã nhận đủ', badge: 'bg-emerald-100 text-emerald-700 border-emerald-200' },
  CANCELLED: { label: 'Đã hủy', badge: 'bg-red-50 text-red-600 border-red-200' },
};

const TRANSFER_STATUS_META: Record<string, { label: string; badge: string }> = {
  REQUESTED: { label: 'Chờ CN xuất duyệt', badge: 'bg-amber-100 text-amber-800 border-amber-200' },
  IN_TRANSIT: { label: 'Đang vận chuyển', badge: 'bg-blue-100 text-blue-800 border-blue-200' },
  RECEIVED: { label: 'Đã nhận hàng', badge: 'bg-emerald-100 text-emerald-700 border-emerald-200' },
  REJECTED: { label: 'Đã từ chối', badge: 'bg-red-100 text-red-700 border-red-200' },
  CANCELLED: { label: 'Đã hủy', badge: 'bg-zinc-100 text-zinc-500 border-zinc-200' },
};

// ============================================================================
// 1. SUPPLIERS TAB (NHÀ CUNG CẤP)
// ============================================================================
export const SuppliersTab: React.FC<{
  onSuppliersChanged?: () => void;
  onSuccess: (title: string, message: string, subMessage?: string) => void;
  onError: (title: string, error: string) => void;
}> = ({ onSuppliersChanged, onSuccess, onError }) => {
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [form, setForm] = useState({
    code: '',
    name: '',
    phone: '',
    email: '',
    address: '',
    paymentTerms: '',
  });

  const loadSuppliers = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await api.get('/inventory/suppliers?includeInactive=true');
      setSuppliers(Array.isArray(res.data) ? res.data : []);
    } catch (err: any) {
      onError('Lỗi tải nhà cung cấp', extractApiError(err, 'Không thể tải danh sách NCC'));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSuppliers();
  }, [loadSuppliers]);

  const openCreate = () => {
    setEditing(null);
    setForm({ code: '', name: '', phone: '', email: '', address: '', paymentTerms: '' });
    setShowModal(true);
  };

  const openEdit = (sup: any) => {
    setEditing(sup);
    setForm({
      code: sup.code || '',
      name: sup.name || '',
      phone: sup.phone || '',
      email: sup.email || '',
      address: sup.address || '',
      paymentTerms: sup.paymentTerms || '',
    });
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editing) {
        await api.put(`/inventory/suppliers/${editing.id}`, form);
        onSuccess('Cập nhật NCC thành công', `Đã cập nhật thông tin "${form.name}".`);
      } else {
        await api.post('/inventory/suppliers', form);
        onSuccess('Thêm NCC thành công', `Đã thêm nhà cung cấp "${form.name}".`);
      }
      setShowModal(false);
      await loadSuppliers();
      onSuppliersChanged?.();
    } catch (err: any) {
      onError('Lỗi lưu nhà cung cấp', extractApiError(err, 'Không thể lưu NCC'));
    }
  };

  const handleToggleActive = async (sup: any) => {
    try {
      await api.put(`/inventory/suppliers/${sup.id}`, { isActive: !sup.isActive });
      await loadSuppliers();
      onSuppliersChanged?.();
    } catch (err: any) {
      onError('Lỗi cập nhật trạng thái', extractApiError(err, 'Thao tác thất bại'));
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white p-4 rounded-2xl border border-zinc-200 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-bold text-base text-zinc-900 flex items-center gap-2">
            <Building2 size={18} className="text-blue-600" />
            Danh sách Nhà Cung Cấp (NCC)
          </h3>
          <p className="text-xs text-zinc-500 mt-0.5">
            Gán NCC mặc định cho từng nguyên liệu để AI Dự báo tự động gom chung PO theo từng NCC.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
        >
          <Plus size={14} /> Thêm Nhà cung cấp
        </button>
      </div>

      <div className="bg-white rounded-2xl border border-zinc-200 shadow-xs overflow-hidden">
        <table className="w-full text-left text-xs">
          <thead className="bg-zinc-100 text-zinc-600 font-bold uppercase border-b border-zinc-200">
            <tr>
              <th className="px-4 py-3.5">Mã NCC</th>
              <th className="px-4 py-3.5">Tên nhà cung cấp</th>
              <th className="px-4 py-3.5">Liên hệ</th>
              <th className="px-4 py-3.5">Điều khoản thanh toán</th>
              <th className="px-4 py-3.5 text-center">Trạng thái</th>
              <th className="px-4 py-3.5 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-200">
            {isLoading && suppliers.length === 0 ? (
              <tr>
                <td colSpan={6} className="text-center py-10 text-zinc-400">Đang tải...</td>
              </tr>
            ) : suppliers.length === 0 ? (
              <tr>
                <td colSpan={6} className="text-center py-10 text-zinc-400">Chưa có nhà cung cấp nào</td>
              </tr>
            ) : (
              suppliers.map((sup) => (
                <tr key={sup.id} className="hover:bg-zinc-50">
                  <td className="px-4 py-3 font-black text-blue-700">{sup.code}</td>
                  <td className="px-4 py-3">
                    <div className="font-bold text-zinc-900">{sup.name}</div>
                    {sup.address && <div className="text-[11px] text-zinc-400">{sup.address}</div>}
                  </td>
                  <td className="px-4 py-3 text-zinc-600">
                    <div>{sup.phone || '—'}</div>
                    <div className="text-[11px] text-zinc-400">{sup.email || ''}</div>
                  </td>
                  <td className="px-4 py-3 text-zinc-700">{sup.paymentTerms || '—'}</td>
                  <td className="px-4 py-3 text-center">
                    <span
                      className={cn(
                        'px-2.5 py-0.5 rounded-full font-bold text-[11px]',
                        sup.isActive
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-zinc-100 text-zinc-500',
                      )}
                    >
                      {sup.isActive ? 'Đang hợp tác' : 'Ngừng'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEdit(sup)}
                        className="px-2.5 py-1 rounded-lg bg-zinc-100 hover:bg-blue-50 text-zinc-700 hover:text-blue-700 font-bold cursor-pointer"
                      >
                        Sửa
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleActive(sup)}
                        className="px-2.5 py-1 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-zinc-600 font-bold cursor-pointer"
                      >
                        {sup.isActive ? 'Tạm ngừng' : 'Kích hoạt'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl w-full max-w-md overflow-hidden shadow-2xl">
            <div className="px-6 py-4 border-b border-zinc-200 flex justify-between items-center">
              <h3 className="font-bold text-base text-zinc-900">
                {editing ? 'Cập nhật Nhà cung cấp' : 'Thêm Nhà cung cấp mới'}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1 text-zinc-400 hover:text-zinc-900 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-3.5">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">Mã NCC</label>
                  <input
                    type="text"
                    value={form.code}
                    onChange={(e) => setForm({ ...form, code: e.target.value })}
                    placeholder="NCC-01"
                    className="w-full px-3 py-2 bg-zinc-50 border border-zinc-200 rounded-xl text-xs font-bold"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">Tên NCC *</label>
                  <input
                    type="text"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="VD: Công ty Sữa Vinamilk..."
                    className="w-full px-3 py-2 bg-zinc-50 border border-zinc-200 rounded-xl text-xs"
                    required
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">Số điện thoại</label>
                  <input
                    type="text"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full px-3 py-2 bg-zinc-50 border border-zinc-200 rounded-xl text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">Email</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full px-3 py-2 bg-zinc-50 border border-zinc-200 rounded-xl text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">Địa chỉ</label>
                <input
                  type="text"
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="w-full px-3 py-2 bg-zinc-50 border border-zinc-200 rounded-xl text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">Điều khoản thanh toán</label>
                <input
                  type="text"
                  value={form.paymentTerms}
                  onChange={(e) => setForm({ ...form, paymentTerms: e.target.value })}
                  placeholder="VD: Công nợ 15 ngày / COD"
                  className="w-full px-3 py-2 bg-zinc-50 border border-zinc-200 rounded-xl text-xs"
                />
              </div>
              <button
                type="submit"
                className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold cursor-pointer mt-2"
              >
                Lưu Nhà cung cấp
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 2. PURCHASE ORDERS TAB (PO + NHẬN HÀNG 1 PHẦN + WAC + PHIẾU CHI TỰ ĐỘNG)
// ============================================================================
export const PurchaseOrdersTab: React.FC<{
  branchId: string;
  ingredients: any[];
  suppliers: any[];
  onDataChanged: () => void;
  onSuccess: (title: string, message: string, subMessage?: string) => void;
  onError: (title: string, error: string) => void;
}> = ({ branchId, ingredients, suppliers, onDataChanged, onSuccess, onError }) => {
  const effectiveBranch = branchId && branchId !== 'ALL' ? branchId : '1';
  const [pos, setPos] = useState<any[]>([]);
  const [selectedPo, setSelectedPo] = useState<any | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Create PO modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createSupplierId, setCreateSupplierId] = useState('');
  const [createExpense, setCreateExpense] = useState(true);
  const [createNotes, setCreateNotes] = useState('');
  const [createRows, setCreateRows] = useState<
    Array<{ ingredientId: string; orderedPackQty: string; expectedPackPrice: string }>
  >([]);

  // Receive PO modal (partial receipt)
  const [showReceiveModal, setShowReceiveModal] = useState(false);
  const [receiveNotes, setReceiveNotes] = useState('');
  const [receiveRows, setReceiveRows] = useState<
    Array<{
      poItemId: string;
      ingredientId: string;
      ingredientName: string;
      purchaseUnit: string;
      baseUnit: string;
      conversionFactor: number;
      remainingPackQty: number;
      deltaPackQty: string;
      actualPackPrice: string;
    }>
  >([]);

  const loadPos = useCallback(
    async (keepId?: string) => {
      setIsLoading(true);
      try {
        const res = await api.get(`/inventory/purchase-orders?branchId=${effectiveBranch}`);
        const list = Array.isArray(res.data) ? res.data : [];
        setPos(list);
        const targetId = keepId || selectedPo?.id || list[0]?.id;
        if (targetId) {
          const detail = await api.get(`/inventory/purchase-orders/${targetId}`);
          setSelectedPo(detail.data);
        } else {
          setSelectedPo(null);
        }
      } catch (err: any) {
        onError('Lỗi tải đơn nhập hàng', extractApiError(err, 'Không thể tải danh sách PO'));
      } finally {
        setIsLoading(false);
      }
    },
    [effectiveBranch],
  );

  useEffect(() => {
    loadPos();
  }, [loadPos]);

  const getIng = (id: string) => ingredients.find((i) => i.id === id);

  const openCreateModal = () => {
    const first = ingredients[0];
    setCreateSupplierId(suppliers[0]?.id || '');
    setCreateExpense(true);
    setCreateNotes('');
    setCreateRows(
      first
        ? [
            {
              ingredientId: first.id,
              orderedPackQty: '1',
              expectedPackPrice: String(
                Math.round(
                  Number(first.averageCost || first.costPerUnit || 0) *
                    Number(first.conversionFactor || 1),
                ),
              ),
            },
          ]
        : [],
    );
    setShowCreateModal(true);
  };

  const handleCreatePo = async (e: React.FormEvent) => {
    e.preventDefault();
    const validItems = createRows
      .filter((r) => r.ingredientId && Number(r.orderedPackQty) > 0)
      .map((r) => ({
        ingredientId: r.ingredientId,
        orderedPackQty: Number(r.orderedPackQty),
        expectedPackPrice: Number(r.expectedPackPrice || 0),
      }));
    if (validItems.length === 0) {
      onError('Thiếu dữ liệu', 'Vui lòng chọn ít nhất 1 nguyên liệu có số lượng > 0');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await api.post('/inventory/purchase-orders', {
        branchId: effectiveBranch,
        supplierId: createSupplierId || null,
        createExpense,
        notes: createNotes.trim() || undefined,
        items: validItems,
      });
      setShowCreateModal(false);
      await loadPos(res.data?.id);
      onSuccess('Tạo đơn nhập hàng thành công', `PO ${res.data?.code} đã được lưu ở trạng thái DRAFT.`);
    } catch (err: any) {
      onError('Lỗi tạo PO', extractApiError(err, 'Không thể tạo đơn nhập hàng'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAssignSupplier = async (supplierId: string) => {
    if (!selectedPo) return;
    try {
      const res = await api.patch(`/inventory/purchase-orders/${selectedPo.id}`, {
        supplierId: supplierId || null,
      });
      setSelectedPo(res.data);
      setPos((prev) => prev.map((p) => (p.id === res.data.id ? res.data : p)));
    } catch (err: any) {
      onError('Lỗi gán NCC', extractApiError(err, 'Không thể cập nhật NCC'));
    }
  };

  const handleConfirmPo = async () => {
    if (!selectedPo) return;
    setIsSubmitting(true);
    try {
      await api.post(`/inventory/purchase-orders/${selectedPo.id}/confirm`);
      await loadPos(selectedPo.id);
      onSuccess('Đã xác nhận đặt hàng', `PO ${selectedPo.code} đã chuyển sang trạng thái ORDERED.`);
    } catch (err: any) {
      onError('Không thể xác nhận PO', extractApiError(err, 'Xác nhận PO thất bại'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCancelPo = async () => {
    if (!selectedPo) return;
    setIsSubmitting(true);
    try {
      await api.post(`/inventory/purchase-orders/${selectedPo.id}/cancel`);
      await loadPos(selectedPo.id);
      onSuccess('Đã hủy PO', `PO ${selectedPo.code} đã được hủy.`);
    } catch (err: any) {
      onError('Không thể hủy PO', extractApiError(err, 'Hủy PO thất bại'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const openReceiveModal = () => {
    if (!selectedPo) return;
    const rows = (selectedPo.items || [])
      .map((it: any) => {
        const remaining = Math.max(
          0,
          Math.round((Number(it.orderedPackQty || 0) - Number(it.receivedPackQty || 0)) * 10000) /
            10000,
        );
        return {
          poItemId: it.id,
          ingredientId: it.ingredientId,
          ingredientName: it.ingredientName,
          purchaseUnit: it.purchaseUnit || it.baseUnit,
          baseUnit: it.baseUnit,
          conversionFactor: Number(it.conversionFactor || 1),
          remainingPackQty: remaining,
          deltaPackQty: String(remaining),
          actualPackPrice: String(Number(it.lastActualPackPrice ?? it.expectedPackPrice ?? 0)),
        };
      })
      .filter((r: any) => r.remainingPackQty > 0);
    setReceiveRows(rows);
    setReceiveNotes('');
    setShowReceiveModal(true);
  };

  const handleReceivePo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPo) return;
    const lines = receiveRows
      .filter((r) => Number(r.deltaPackQty) > 0)
      .map((r) => ({
        poItemId: r.poItemId,
        ingredientId: r.ingredientId,
        deltaPackQty: Number(r.deltaPackQty),
        actualPackPrice: Number(r.actualPackPrice || 0),
      }));
    if (lines.length === 0) {
      onError('Chưa nhập số lượng nhận', 'Vui lòng nhập số lượng > 0 ở ít nhất 1 nguyên liệu.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await api.post(`/inventory/purchase-orders/${selectedPo.id}/receive`, {
        notes: receiveNotes.trim() || undefined,
        items: lines,
      });
      setShowReceiveModal(false);
      await loadPos(selectedPo.id);
      onDataChanged();
      onSuccess(
        'Nhận hàng & Cập nhật WAC thành công',
        `Phiếu nhập ${res.data?.receipt?.receiptCode} đã cộng tồn kho chi nhánh và tính lại giá vốn bình quân gia quyền (WAC).`,
        res.data?.receipt?.expenseSynced
          ? `Đã tự động gửi sự kiện RabbitMQ tạo phiếu chi Quỹ công ty (${formatCurrency(Number(res.data?.receipt?.totalReceiptAmount || 0))}) — tách bạch hoàn toàn khỏi Báo cáo P&L.`
          : undefined,
      );
    } catch (err: any) {
      onError('Lỗi nhận hàng PO', extractApiError(err, 'Không thể nhận hàng'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const previewReceiveTotal = receiveRows.reduce(
    (sum, r) => sum + Math.round((Number(r.deltaPackQty) || 0) * (Number(r.actualPackPrice) || 0)),
    0,
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Left: List POs */}
      <div className="lg:col-span-4 bg-white rounded-2xl border border-zinc-200 shadow-xs flex flex-col max-h-[680px] overflow-hidden">
        <div className="p-4 border-b border-zinc-200 bg-zinc-50 flex items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-sm text-zinc-900 flex items-center gap-1.5">
              <Truck size={16} className="text-blue-600" />
              Đơn nhập hàng (CN {effectiveBranch})
            </h3>
            <p className="text-[11px] text-zinc-500 mt-0.5">Hỗ trợ nhận nhiều đợt & tính WAC</p>
          </div>
          <button
            type="button"
            onClick={openCreateModal}
            className="px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer shadow-xs"
          >
            <Plus size={14} /> Tạo PO
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-zinc-100 p-2 space-y-1">
          {isLoading && pos.length === 0 ? (
            <div className="py-10 text-center text-xs text-zinc-400">Đang tải...</div>
          ) : pos.length === 0 ? (
            <div className="py-10 text-center text-xs text-zinc-400">
              Chưa có đơn nhập hàng. Tạo thủ công hoặc bấm tạo 1-chạm ở tab <strong>AI Dự báo</strong>.
            </div>
          ) : (
            pos.map((po) => {
              const meta = PO_STATUS_META[po.status] || {
                label: po.status,
                badge: 'bg-zinc-100 text-zinc-700',
              };
              const isSelected = selectedPo?.id === po.id;
              return (
                <button
                  key={po.id}
                  type="button"
                  onClick={() => loadPos(po.id)}
                  className={cn(
                    'w-full text-left p-3 rounded-xl border transition-all cursor-pointer',
                    isSelected
                      ? 'bg-blue-50 border-blue-300 shadow-2xs'
                      : 'bg-white border-transparent hover:bg-zinc-50',
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-black text-xs text-zinc-900">{po.code}</span>
                    <span className={cn('px-2 py-0.5 rounded-full text-[10px] font-bold border', meta.badge)}>
                      {meta.label}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-zinc-600">
                    <span className="truncate font-semibold">
                      {po.supplierName || '⚠️ Chưa chọn NCC'}
                    </span>
                    {po.source === 'AI_FORECAST' && (
                      <span className="shrink-0 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 text-[10px] font-bold">
                        <Sparkles size={10} /> AI
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-zinc-400">
                    <span>{formatDateTimeFull(po.createdAt)}</span>
                    <span className="font-bold text-zinc-800">
                      {formatCurrency(Number(po.totalReceivedAmount || po.totalExpectedAmount || 0))}
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Right: PO Detail */}
      <div className="lg:col-span-8 bg-white rounded-2xl border border-zinc-200 shadow-xs flex flex-col max-h-[680px] overflow-hidden">
        {!selectedPo ? (
          <div className="flex-1 flex flex-col items-center justify-center p-12 text-center text-zinc-400">
            <PackageCheck size={40} className="mb-3 opacity-40" />
            <p className="text-sm font-semibold text-zinc-600">Chọn một Đơn nhập hàng (PO) để xem chi tiết</p>
          </div>
        ) : (
          <>
            <div className="p-4 border-b border-zinc-200 bg-zinc-50 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-black text-base text-zinc-900">{selectedPo.code}</h3>
                    <span
                      className={cn(
                        'px-2.5 py-0.5 rounded-full text-[11px] font-bold border',
                        PO_STATUS_META[selectedPo.status]?.badge || 'bg-zinc-100',
                      )}
                    >
                      {PO_STATUS_META[selectedPo.status]?.label || selectedPo.status}
                    </span>
                    {selectedPo.source === 'AI_FORECAST' && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-700 inline-flex items-center gap-1">
                        <Sparkles size={11} /> Từ AI Dự báo
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-zinc-500 mt-1">
                    Dự kiến: <strong>{formatCurrency(Number(selectedPo.totalExpectedAmount || 0))}</strong> •{' '}
                    Thực nhận: <strong className="text-emerald-700">{formatCurrency(Number(selectedPo.totalReceivedAmount || 0))}</strong> •{' '}
                    Phiếu chi tự động: <strong>{selectedPo.createExpense ? 'Có (Quỹ công ty)' : 'Không'}</strong>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {selectedPo.status === 'DRAFT' && (
                    <>
                      <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={handleConfirmPo}
                        className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Send size={13} /> Xác nhận đặt hàng (ORDERED)
                      </button>
                      <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={handleCancelPo}
                        className="px-3 py-2 rounded-xl bg-white border border-zinc-300 hover:bg-red-50 hover:text-red-600 text-zinc-600 text-xs font-bold cursor-pointer"
                      >
                        Hủy PO
                      </button>
                    </>
                  )}
                  {(selectedPo.status === 'ORDERED' || selectedPo.status === 'PARTIALLY_RECEIVED') && (
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={openReceiveModal}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                    >
                      <PackageCheck size={14} /> Nhận hàng & Tính WAC
                    </button>
                  )}
                  {selectedPo.status === 'ORDERED' && (
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={handleCancelPo}
                      className="px-3 py-2 rounded-xl bg-white border border-zinc-300 hover:bg-red-50 hover:text-red-600 text-zinc-600 text-xs font-bold cursor-pointer"
                    >
                      Hủy PO
                    </button>
                  )}
                </div>
              </div>

              {/* Supplier selector when DRAFT */}
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span className="font-bold text-zinc-600">Nhà cung cấp:</span>
                {selectedPo.status === 'DRAFT' ? (
                  <select
                    value={selectedPo.supplierId || ''}
                    onChange={(e) => handleAssignSupplier(e.target.value)}
                    className="px-3 py-1.5 bg-white border border-zinc-300 rounded-xl font-semibold text-zinc-800"
                  >
                    <option value="">-- Chọn Nhà cung cấp --</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.code} — {s.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="font-bold text-zinc-900">{selectedPo.supplierName || '—'}</span>
                )}
                {selectedPo.notes && (
                  <span className="text-zinc-500 italic">• {selectedPo.notes}</span>
                )}
              </div>
            </div>

            <div className="flex-1 overflow-auto p-4 space-y-5">
              {/* Items */}
              <div>
                <h4 className="text-xs font-bold uppercase text-zinc-500 mb-2">
                  Chi tiết nguyên liệu đặt mua (Quy đổi UoM → Đơn vị cơ sở)
                </h4>
                <div className="border border-zinc-200 rounded-xl overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-zinc-100 text-zinc-600 font-bold uppercase border-b border-zinc-200">
                      <tr>
                        <th className="px-3.5 py-2.5">Nguyên liệu</th>
                        <th className="px-3 py-2.5">Quy đổi UoM</th>
                        <th className="px-3 py-2.5 text-right">SL Đặt</th>
                        <th className="px-3 py-2.5 text-right">Đã nhận</th>
                        <th className="px-3 py-2.5 text-right">Giá dự kiến / gói</th>
                        <th className="px-3 py-2.5 text-right">Giá thực tế gần nhất</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100">
                      {(selectedPo.items || []).map((it: any) => (
                        <tr key={it.id}>
                          <td className="px-3.5 py-2.5 font-bold text-zinc-900">{it.ingredientName}</td>
                          <td className="px-3 py-2.5 text-zinc-500">
                            1 {it.purchaseUnit || it.baseUnit} = {Number(it.conversionFactor || 1).toLocaleString('vi-VN')} {it.baseUnit}
                          </td>
                          <td className="px-3 py-2.5 text-right font-bold">
                            {Number(it.orderedPackQty || 0)} {it.purchaseUnit || it.baseUnit}
                          </td>
                          <td
                            className={cn(
                              'px-3 py-2.5 text-right font-black',
                              Number(it.receivedPackQty || 0) >= Number(it.orderedPackQty || 0)
                                ? 'text-emerald-600'
                                : 'text-amber-600',
                            )}
                          >
                            {Number(it.receivedPackQty || 0)} / {Number(it.orderedPackQty || 0)}
                          </td>
                          <td className="px-3 py-2.5 text-right text-zinc-700">
                            {formatCurrency(Number(it.expectedPackPrice || 0))}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-bold text-blue-700">
                            {it.lastActualPackPrice !== null && it.lastActualPackPrice !== undefined
                              ? formatCurrency(Number(it.lastActualPackPrice))
                              : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Receipts History */}
              <div>
                <h4 className="text-xs font-bold uppercase text-zinc-500 mb-2 flex items-center gap-1.5">
                  <Receipt size={14} /> Lịch sử đợt nhận hàng (po_receipts — Idempotency Key tạo phiếu chi)
                </h4>
                {!selectedPo.receipts || selectedPo.receipts.length === 0 ? (
                  <div className="p-4 rounded-xl bg-zinc-50 border border-zinc-200 text-xs text-zinc-400 text-center">
                    Chưa có đợt nhận hàng nào
                  </div>
                ) : (
                  <div className="space-y-2">
                    {selectedPo.receipts.map((rc: any) => (
                      <div
                        key={rc.id}
                        className="p-3 rounded-xl bg-emerald-50/60 border border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <span className="font-black text-emerald-900">{rc.receiptCode}</span>
                          <span className="text-zinc-500 ml-2">
                            {formatDateTimeFull(rc.receivedAt)} • Bởi: {rc.receivedBy}
                          </span>
                          {rc.notes && <div className="text-[11px] text-zinc-600 mt-0.5">{rc.notes}</div>}
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-black text-emerald-700 text-sm">
                            {formatCurrency(Number(rc.totalReceiptAmount || 0))}
                          </span>
                          {rc.expenseSynced && (
                            <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 text-[10px] font-bold">
                              ✓ Đã đồng bộ phiếu chi
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {/* Create PO Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl w-full max-w-2xl overflow-hidden shadow-2xl">
            <div className="px-6 py-4 border-b border-zinc-200 flex justify-between items-center">
              <h3 className="font-bold text-base text-zinc-900">Tạo Đơn nhập hàng (PO) — CN {effectiveBranch}</h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1 text-zinc-400 hover:text-zinc-900 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleCreatePo} className="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">Nhà cung cấp</label>
                  <select
                    value={createSupplierId}
                    onChange={(e) => setCreateSupplierId(e.target.value)}
                    className="w-full px-3 py-2 bg-zinc-50 border border-zinc-200 rounded-xl text-xs font-semibold"
                  >
                    <option value="">-- Chọn sau (DRAFT) --</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.code} — {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">Ghi chú PO</label>
                  <input
                    type="text"
                    value={createNotes}
                    onChange={(e) => setCreateNotes(e.target.value)}
                    placeholder="VD: Nhập định kỳ đầu tuần..."
                    className="w-full px-3 py-2 bg-zinc-50 border border-zinc-200 rounded-xl text-xs"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-zinc-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={createExpense}
                  onChange={(e) => setCreateExpense(e.target.checked)}
                  className="rounded accent-blue-600"
                />
                Tự động sinh phiếu chi Quỹ công ty (<code>INVENTORY_PURCHASE</code>) qua RabbitMQ khi nhận hàng (tách bạch P&L)
              </label>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold uppercase text-zinc-600">Danh sách nguyên liệu đặt mua</label>
                  <button
                    type="button"
                    onClick={() => {
                      const first = ingredients[0];
                      if (!first) return;
                      setCreateRows((prev) => [
                        ...prev,
                        {
                          ingredientId: first.id,
                          orderedPackQty: '1',
                          expectedPackPrice: String(
                            Math.round(
                              Number(first.averageCost || first.costPerUnit || 0) *
                                Number(first.conversionFactor || 1),
                            ),
                          ),
                        },
                      ]);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Plus size={12} /> Thêm dòng
                  </button>
                </div>

                {createRows.map((row, idx) => {
                  const ing = getIng(row.ingredientId);
                  return (
                    <div
                      key={idx}
                      className="grid grid-cols-12 gap-2 items-center p-2.5 rounded-xl bg-zinc-50 border border-zinc-200"
                    >
                      <select
                        value={row.ingredientId}
                        onChange={(e) => {
                          const nextIng = getIng(e.target.value);
                          const defaultPrice = nextIng
                            ? Math.round(
                                Number(nextIng.averageCost || nextIng.costPerUnit || 0) *
                                  Number(nextIng.conversionFactor || 1),
                              )
                            : 0;
                          setCreateRows((prev) =>
                            prev.map((r, i) =>
                              i === idx
                                ? {
                                    ...r,
                                    ingredientId: e.target.value,
                                    expectedPackPrice: String(defaultPrice),
                                  }
                                : r,
                            ),
                          );
                        }}
                        className="col-span-5 px-2.5 py-2 bg-white border border-zinc-200 rounded-lg text-xs font-semibold"
                      >
                        {ingredients.map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.name} ({i.purchaseUnit || i.unit})
                          </option>
                        ))}
                      </select>
                      <div className="col-span-2">
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          value={row.orderedPackQty}
                          onChange={(e) =>
                            setCreateRows((prev) =>
                              prev.map((r, i) =>
                                i === idx ? { ...r, orderedPackQty: e.target.value } : r,
                              ),
                            )
                          }
                          placeholder="SL"
                          className="w-full px-2 py-2 bg-white border border-zinc-200 rounded-lg text-xs font-bold text-right"
                        />
                        <div className="text-[10px] text-zinc-400 text-right mt-0.5">
                          {ing?.purchaseUnit || ing?.unit}
                        </div>
                      </div>
                      <div className="col-span-4">
                        <input
                          type="number"
                          step="1"
                          min="0"
                          value={row.expectedPackPrice}
                          onChange={(e) =>
                            setCreateRows((prev) =>
                              prev.map((r, i) =>
                                i === idx ? { ...r, expectedPackPrice: e.target.value } : r,
                              ),
                            )
                          }
                          placeholder="Giá / đơn vị mua"
                          className="w-full px-2 py-2 bg-white border border-zinc-200 rounded-lg text-xs font-bold text-right text-emerald-700"
                        />
                        <div className="text-[10px] text-zinc-400 text-right mt-0.5">
                          VNĐ / {ing?.purchaseUnit || ing?.unit}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setCreateRows((prev) => prev.filter((_, i) => i !== idx))}
                        className="col-span-1 p-1.5 text-zinc-400 hover:text-red-600 cursor-pointer flex justify-center"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  );
                })}
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold cursor-pointer disabled:opacity-50"
              >
                {isSubmitting ? 'Đang tạo PO...' : 'Lưu Đơn nhập hàng (DRAFT)'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Receive PO Modal */}
      {showReceiveModal && selectedPo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl w-full max-w-2xl overflow-hidden shadow-2xl">
            <div className="px-6 py-4 border-b border-zinc-200 flex justify-between items-center">
              <h3 className="font-bold text-base text-zinc-900">
                Nhận hàng PO {selectedPo.code} (Hỗ trợ nhận 1 phần & Tính lại WAC)
              </h3>
              <button
                type="button"
                onClick={() => setShowReceiveModal(false)}
                className="p-1 text-zinc-400 hover:text-zinc-900 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleReceivePo} className="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
              <div className="space-y-2.5">
                {receiveRows.map((row, idx) => {
                  const addedBase =
                    Math.round((Number(row.deltaPackQty) || 0) * row.conversionFactor * 100) / 100;
                  const unitBaseCost =
                    Math.round(((Number(row.actualPackPrice) || 0) / Math.max(row.conversionFactor, 0.0001)) * 100) / 100;
                  return (
                    <div
                      key={row.poItemId}
                      className="p-3 rounded-xl bg-zinc-50 border border-zinc-200 space-y-2"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-zinc-900">{row.ingredientName}</span>
                        <span className="text-zinc-500">
                          Còn lại: <strong>{row.remainingPackQty} {row.purchaseUnit}</strong>
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">
                            SL thực nhận đợt này ({row.purchaseUnit})
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            max={row.remainingPackQty}
                            value={row.deltaPackQty}
                            onChange={(e) =>
                              setReceiveRows((prev) =>
                                prev.map((r, i) =>
                                  i === idx ? { ...r, deltaPackQty: e.target.value } : r,
                                ),
                              )
                            }
                            className="w-full px-3 py-1.5 bg-white border border-zinc-300 rounded-lg text-xs font-black text-blue-700"
                          />
                          <div className="text-[10px] text-emerald-700 mt-0.5">
                            → Quy đổi cộng kho: +{addedBase.toLocaleString('vi-VN')} {row.baseUnit}
                          </div>
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">
                            Giá thực tế / 1 {row.purchaseUnit} (VNĐ)
                          </label>
                          <input
                            type="number"
                            step="1"
                            min="0"
                            value={row.actualPackPrice}
                            onChange={(e) =>
                              setReceiveRows((prev) =>
                                prev.map((r, i) =>
                                  i === idx ? { ...r, actualPackPrice: e.target.value } : r,
                                ),
                              )
                            }
                            className="w-full px-3 py-1.5 bg-white border border-zinc-300 rounded-lg text-xs font-black text-emerald-700"
                          />
                          <div className="text-[10px] text-zinc-500 mt-0.5">
                            → Đơn giá cơ sở: {formatCurrency(unitBaseCost)}/{row.baseUnit}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">Ghi chú đợt giao hàng</label>
                <input
                  type="text"
                  value={receiveNotes}
                  onChange={(e) => setReceiveNotes(e.target.value)}
                  placeholder="VD: Giao đợt 1 đủ chứng từ hóa đơn đỏ..."
                  className="w-full px-3 py-2 bg-zinc-50 border border-zinc-200 rounded-xl text-xs"
                />
              </div>

              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-800">Tổng giá trị phiếu nhập đợt này:</span>
                <span className="text-base font-black text-emerald-700">{formatCurrency(previewReceiveTotal)}</span>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold cursor-pointer disabled:opacity-50"
              >
                {isSubmitting ? 'Đang nhập kho & tính WAC...' : 'Xác nhận Nhận hàng'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 3. STOCK TRANSFERS TAB (CHUYỂN KHO NỘI BỘ ĐA CHI NHÁNH)
// ============================================================================
export const StockTransfersTab: React.FC<{
  branchId: string;
  user?: any;
  branches: Array<{ id: string; code?: string; name: string }>;
  ingredients: any[];
  onDataChanged: () => void;
  onSuccess: (title: string, message: string, subMessage?: string) => void;
  onError: (title: string, error: string) => void;
}> = ({ branchId, user, branches, ingredients, onDataChanged, onSuccess, onError }) => {
  const effectiveBranch = branchId && branchId !== 'ALL' ? branchId : '1';
  const branchList =
    branches && branches.length > 0
      ? branches
      : [
          { id: '1', name: 'Chi nhánh 1' },
          { id: '2', name: 'Chi nhánh 2' },
          { id: '3', name: 'Chi nhánh 3' },
        ];

  const [transfers, setTransfers] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Create modal
  const [showCreate, setShowCreate] = useState(false);
  const [fromBranchId, setFromBranchId] = useState(effectiveBranch);
  const [toBranchId, setToBranchId] = useState(
    branchList.find((b) => String(b.id) !== String(effectiveBranch))?.id || '2',
  );
  const [notes, setNotes] = useState('');
  const [rows, setRows] = useState<Array<{ ingredientId: string; requestedQty: string }>>([]);

  // Receive modal (supports recording lossQty)
  const [receivingTransfer, setReceivingTransfer] = useState<any | null>(null);
  const [receiveQtyMap, setReceiveQtyMap] = useState<Record<string, string>>({});

  const loadTransfers = useCallback(async () => {
    setIsLoading(true);
    try {
      const q = user?.role === 'ADMIN' ? '' : `?branchId=${effectiveBranch}`;
      const res = await api.get(`/inventory/transfers${q}`);
      setTransfers(Array.isArray(res.data) ? res.data : []);
    } catch (err: any) {
      onError('Lỗi tải phiếu chuyển kho', extractApiError(err, 'Không thể tải danh sách chuyển kho'));
    } finally {
      setIsLoading(false);
    }
  }, [effectiveBranch, user?.role]);

  useEffect(() => {
    loadTransfers();
  }, [loadTransfers]);

  const branchName = (id: string) =>
    branchList.find((b) => String(b.id) === String(id))?.name || `Chi nhánh ${id}`;

  const openCreateModal = () => {
    setFromBranchId(effectiveBranch);
    setToBranchId(
      String(branchList.find((b) => String(b.id) !== String(effectiveBranch))?.id || '2'),
    );
    setNotes('');
    setRows(ingredients[0] ? [{ ingredientId: ingredients[0].id, requestedQty: '500' }] : []);
    setShowCreate(true);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const validItems = rows
      .filter((r) => r.ingredientId && Number(r.requestedQty) > 0)
      .map((r) => ({ ingredientId: r.ingredientId, requestedQty: Number(r.requestedQty) }));
    if (validItems.length === 0) {
      onError('Thiếu dữ liệu', 'Vui lòng chọn ít nhất 1 nguyên liệu với số lượng > 0');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await api.post('/inventory/transfers', {
        fromBranchId,
        toBranchId,
        notes: notes.trim() || undefined,
        items: validItems,
      });
      setShowCreate(false);
      await loadTransfers();
      onSuccess(
        'Đã tạo yêu cầu chuyển kho',
        `Phiếu ${res.data?.code} (${branchName(fromBranchId)} → ${branchName(toBranchId)}) đang chờ CN xuất duyệt.`,
      );
    } catch (err: any) {
      onError('Lỗi tạo phiếu chuyển kho', extractApiError(err, 'Không thể tạo phiếu chuyển kho'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleShip = async (tr: any) => {
    setIsSubmitting(true);
    try {
      await api.post(`/inventory/transfers/${tr.id}/ship`, {});
      await loadTransfers();
      onDataChanged();
      onSuccess(
        'Duyệt xuất chuyển kho thành công',
        `Phiếu ${tr.code} đã trừ tồn CN ${tr.fromBranchId}, chốt giá vốn xuất (WAC) và chuyển sang trạng thái Đang vận chuyển (IN_TRANSIT).`,
      );
    } catch (err: any) {
      onError('Không thể duyệt xuất', extractApiError(err, 'Duyệt xuất kho thất bại'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const openReceiveModal = (tr: any) => {
    const map: Record<string, string> = {};
    (tr.items || []).forEach((it: any) => {
      map[it.ingredientId] = String(Number(it.shippedQty || it.requestedQty || 0));
    });
    setReceiveQtyMap(map);
    setReceivingTransfer(tr);
  };

  const handleReceive = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receivingTransfer) return;
    const items = (receivingTransfer.items || []).map((it: any) => ({
      ingredientId: it.ingredientId,
      receivedQty: Number(receiveQtyMap[it.ingredientId] ?? it.shippedQty ?? 0),
    }));

    setIsSubmitting(true);
    try {
      await api.post(`/inventory/transfers/${receivingTransfer.id}/receive`, { items });
      const code = receivingTransfer.code;
      setReceivingTransfer(null);
      await loadTransfers();
      onDataChanged();
      onSuccess(
        'Duyệt nhận chuyển kho thành công',
        `Phiếu ${code} đã cộng tồn kho CN nhận, tính lại WAC theo giá xuất của CN gửi và tự động ghi nhận TRANSFER_LOSS nếu thiếu hụt.`,
      );
    } catch (err: any) {
      onError('Không thể duyệt nhận', extractApiError(err, 'Duyệt nhận kho thất bại'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReject = async (tr: any) => {
    try {
      await api.post(`/inventory/transfers/${tr.id}/reject`);
      await loadTransfers();
    } catch (err: any) {
      onError('Lỗi từ chối phiếu', extractApiError(err, 'Không thể từ chối'));
    }
  };

  const canShip = (tr: any) =>
    user?.role === 'ADMIN' || String(user?.branchId || effectiveBranch) === String(tr.fromBranchId);

  const canReceive = (tr: any) =>
    user?.role === 'ADMIN' || String(user?.branchId || effectiveBranch) === String(tr.toBranchId);

  return (
    <div className="space-y-4">
      <div className="bg-white p-4 rounded-2xl border border-zinc-200 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-bold text-base text-zinc-900 flex items-center gap-2">
            <ArrowLeftRight size={18} className="text-indigo-600" />
            Điều chuyển kho nội bộ đa chi nhánh
          </h3>
          <p className="text-xs text-zinc-500 mt-0.5">
            Phân quyền chặt 2 chiều: CN xuất duyệt <code>IN_TRANSIT</code> (chốt WAC xuất), CN nhận duyệt <code>RECEIVED</code> (tính lại WAC nhận & ghi <code>TRANSFER_LOSS</code> nếu hao hụt).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadTransfers}
            className="px-3 py-2 rounded-xl bg-zinc-100 hover:bg-zinc-200 text-zinc-700 text-xs font-bold flex items-center gap-1 cursor-pointer"
          >
            <RotateCw size={13} className={cn(isLoading && 'animate-spin')} /> Làm mới
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <Plus size={14} /> Tạo phiếu chuyển kho
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-zinc-200 shadow-xs overflow-hidden">
        <table className="w-full text-left text-xs">
          <thead className="bg-zinc-100 text-zinc-600 font-bold uppercase border-b border-zinc-200">
            <tr>
              <th className="px-4 py-3.5">Mã phiếu / Thời gian</th>
              <th className="px-4 py-3.5">Tuyến điều chuyển</th>
              <th className="px-4 py-3.5">Chi tiết nguyên liệu</th>
              <th className="px-4 py-3.5 text-center">Trạng thái</th>
              <th className="px-4 py-3.5 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-200">
            {transfers.length === 0 ? (
              <tr>
                <td colSpan={5} className="text-center py-12 text-zinc-400">
                  Chưa có phiếu chuyển kho nội bộ nào
                </td>
              </tr>
            ) : (
              transfers.map((tr) => {
                const meta = TRANSFER_STATUS_META[tr.status] || {
                  label: tr.status,
                  badge: 'bg-zinc-100 text-zinc-700',
                };
                return (
                  <tr key={tr.id} className="hover:bg-zinc-50">
                    <td className="px-4 py-3">
                      <div className="font-black text-zinc-900">{tr.code}</div>
                      <div className="text-[11px] text-zinc-400 mt-0.5">
                        {formatDateTimeFull(tr.createdAt)} • Tạo bởi: {tr.requestedBy || '—'}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-bold text-zinc-800">
                        {branchName(tr.fromBranchId)} <span className="text-indigo-600">→</span> {branchName(tr.toBranchId)}
                      </div>
                      {tr.notes && <div className="text-[11px] text-zinc-500 mt-0.5">{tr.notes}</div>}
                    </td>
                    <td className="px-4 py-3 space-y-1">
                      {(tr.items || []).map((it: any) => (
                        <div key={it.id} className="text-zinc-700">
                          <strong>{it.ingredientName}</strong>: YC {Number(it.requestedQty)} {it.unit}
                          {Number(it.shippedQty) > 0 && ` • Xuất ${Number(it.shippedQty)}`}
                          {Number(it.receivedQty) > 0 && ` • Nhận ${Number(it.receivedQty)}`}
                          {Number(it.lossQty) > 0 && (
                            <span className="ml-1 text-red-600 font-bold">
                              (Hao hụt: {Number(it.lossQty)} {it.unit})
                            </span>
                          )}
                        </div>
                      ))}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className={cn('px-2.5 py-1 rounded-full font-bold border text-[11px]', meta.badge)}>
                        {meta.label}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {tr.status === 'REQUESTED' && canShip(tr) && (
                          <>
                            <button
                              type="button"
                              disabled={isSubmitting}
                              onClick={() => handleShip(tr)}
                              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold cursor-pointer"
                            >
                              Duyệt xuất
                            </button>
                            <button
                              type="button"
                              disabled={isSubmitting}
                              onClick={() => handleReject(tr)}
                              className="px-2.5 py-1.5 rounded-lg bg-zinc-100 hover:bg-red-100 text-red-600 font-bold cursor-pointer"
                            >
                              Từ chối
                            </button>
                          </>
                        )}
                        {tr.status === 'IN_TRANSIT' && canReceive(tr) && (
                          <button
                            type="button"
                            disabled={isSubmitting}
                            onClick={() => openReceiveModal(tr)}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
                          >
                            Duyệt nhận
                          </button>
                        )}
                        {tr.status === 'RECEIVED' && (
                          <span className="text-[11px] text-emerald-700 font-semibold">
                            ✓ Hoàn tất ({tr.receivedBy})
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Create Transfer Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl w-full max-w-xl overflow-hidden shadow-2xl">
            <div className="px-6 py-4 border-b border-zinc-200 flex justify-between items-center">
              <h3 className="font-bold text-base text-zinc-900">Tạo phiếu điều chuyển kho nội bộ</h3>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="p-1 text-zinc-400 hover:text-zinc-900 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleCreate} className="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">Chi nhánh xuất *</label>
                  <select
                    value={fromBranchId}
                    onChange={(e) => setFromBranchId(e.target.value)}
                    className="w-full px-3 py-2 bg-zinc-50 border border-zinc-200 rounded-xl text-xs font-semibold"
                  >
                    {branchList.map((b) => (
                      <option key={b.id} value={String(b.id)}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">Chi nhánh nhận *</label>
                  <select
                    value={toBranchId}
                    onChange={(e) => setToBranchId(e.target.value)}
                    className="w-full px-3 py-2 bg-zinc-50 border border-zinc-200 rounded-xl text-xs font-semibold"
                  >
                    {branchList.map((b) => (
                      <option key={b.id} value={String(b.id)}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">Ghi chú</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="VD: Hỗ trợ gấp nguyên liệu cuối tuần..."
                  className="w-full px-3 py-2 bg-zinc-50 border border-zinc-200 rounded-xl text-xs"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold uppercase text-zinc-600">Nguyên liệu điều chuyển</label>
                  <button
                    type="button"
                    onClick={() =>
                      setRows((prev) => [
                        ...prev,
                        { ingredientId: ingredients[0]?.id || '', requestedQty: '500' },
                      ])
                    }
                    className="px-2.5 py-1 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Plus size={12} /> Thêm dòng
                  </button>
                </div>
                {rows.map((row, idx) => (
                  <div
                    key={idx}
                    className="flex items-center gap-2 p-2.5 rounded-xl bg-zinc-50 border border-zinc-200"
                  >
                    <select
                      value={row.ingredientId}
                      onChange={(e) =>
                        setRows((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, ingredientId: e.target.value } : r,
                          ),
                        )
                      }
                      className="flex-1 px-2.5 py-2 bg-white border border-zinc-200 rounded-lg text-xs font-semibold"
                    >
                      {ingredients.map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.name} ({i.unit})
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={row.requestedQty}
                      onChange={(e) =>
                        setRows((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, requestedQty: e.target.value } : r,
                          ),
                        )
                      }
                      className="w-28 px-2.5 py-2 bg-white border border-zinc-200 rounded-lg text-xs font-bold text-right"
                    />
                    <button
                      type="button"
                      onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-1.5 text-zinc-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold cursor-pointer disabled:opacity-50"
              >
                {isSubmitting ? 'Đang gửi yêu cầu...' : 'Tạo phiếu chuyển kho'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Receive Transfer Modal */}
      {receivingTransfer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl">
            <div className="px-6 py-4 border-b border-zinc-200 flex justify-between items-center">
              <h3 className="font-bold text-base text-zinc-900">
                Duyệt nhận chuyển kho — {receivingTransfer.code}
              </h3>
              <button
                type="button"
                onClick={() => setReceivingTransfer(null)}
                className="p-1 text-zinc-400 hover:text-zinc-900 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleReceive} className="p-6 space-y-4">
              <p className="text-xs text-zinc-500">
                Nhập số lượng thực nhận tại <strong>{branchName(receivingTransfer.toBranchId)}</strong>. Nếu nhận ít hơn số xuất, phần chênh lệch sẽ tự động ghi sổ cái <code>TRANSFER_LOSS</code> (không trừ tồn thêm).
              </p>

              <div className="space-y-2.5">
                {(receivingTransfer.items || []).map((it: any) => {
                  const shipped = Number(it.shippedQty || 0);
                  const recv = Number(receiveQtyMap[it.ingredientId] ?? shipped);
                  const loss = Math.max(0, Math.round((shipped - recv) * 100) / 100);
                  const lossVal = Math.round(loss * Number(it.unitCostSnapshot || 0));
                  return (
                    <div
                      key={it.id}
                      className="p-3 rounded-xl bg-zinc-50 border border-zinc-200 space-y-1.5"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-zinc-900">{it.ingredientName}</span>
                        <span className="text-zinc-500">
                          Đã xuất: <strong>{shipped} {it.unit}</strong> (@ {formatCurrency(Number(it.unitCostSnapshot || 0))})
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <label className="text-xs text-zinc-600">Thực nhận:</label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          max={shipped}
                          value={receiveQtyMap[it.ingredientId] ?? ''}
                          onChange={(e) =>
                            setReceiveQtyMap((prev) => ({
                              ...prev,
                              [it.ingredientId]: e.target.value,
                            }))
                          }
                          className="w-32 px-3 py-1.5 bg-white border border-zinc-300 rounded-lg text-xs font-black text-right text-emerald-700"
                        />
                      </div>
                      {loss > 0 && (
                        <div className="text-[11px] font-bold text-red-600 flex items-center gap-1">
                          <AlertTriangle size={12} /> Hao hụt vận chuyển: {loss} {it.unit} ({formatCurrency(lossVal)})
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold cursor-pointer disabled:opacity-50"
              >
                {isSubmitting ? 'Đang cập nhật tồn & WAC...' : 'Xác nhận Nhận kho'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
