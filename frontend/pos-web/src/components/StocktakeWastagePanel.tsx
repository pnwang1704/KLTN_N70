import React, { useState, useEffect, useCallback } from 'react';
import {
  ClipboardCheck,
  Flame,
  Settings,
  Plus,
  CheckCircle2,
  XCircle,
  Send,
  AlertTriangle,
  RotateCw,
  Trash2,
  Save,
  X,
  Clock,
  ShieldCheck,
  Search,
} from 'lucide-react';
import api from '../lib/axios';
import { cn, formatCurrency, formatDateTimeFull } from '../lib/utils';

const REASON_LABELS: Record<string, { label: string; color: string }> = {
  EXPIRED: { label: 'Hết hạn sử dụng', color: 'bg-red-100 text-red-700 border-red-200' },
  DAMAGED: { label: 'Hư hỏng / Rơi vỡ', color: 'bg-orange-100 text-orange-800 border-orange-200' },
  BARISTA_ERROR: { label: 'Pha chế lỗi', color: 'bg-amber-100 text-amber-800 border-amber-200' },
  SPOILED: { label: 'Biến chất / Ôi thiu', color: 'bg-rose-100 text-rose-800 border-rose-200' },
  TRANSFER_LOSS: { label: 'Hao hụt chuyển kho', color: 'bg-purple-100 text-purple-800 border-purple-200' },
  OTHER: { label: 'Lý do khác', color: 'bg-zinc-100 text-zinc-700 border-zinc-200' },
};

const STOCKTAKE_STATUS_META: Record<string, { label: string; badge: string }> = {
  DRAFT: { label: 'Đang kiểm đếm (DRAFT)', badge: 'bg-blue-100 text-blue-800 border-blue-200' },
  PENDING_APPROVAL: { label: 'Chờ duyệt', badge: 'bg-amber-100 text-amber-800 border-amber-200' },
  APPROVED: { label: 'Đã duyệt & Cân bằng', badge: 'bg-emerald-100 text-emerald-700 border-emerald-200' },
  CANCELLED: { label: 'Đã hủy', badge: 'bg-zinc-100 text-zinc-500 border-zinc-200' },
};

const WASTAGE_STATUS_META: Record<string, { label: string; badge: string }> = {
  PENDING: { label: 'Chờ quản lý duyệt', badge: 'bg-amber-100 text-amber-800 border-amber-200' },
  APPROVED: { label: 'Đã duyệt (Đã trừ kho)', badge: 'bg-emerald-100 text-emerald-700 border-emerald-200' },
  REJECTED: { label: 'Đã từ chối', badge: 'bg-red-100 text-red-700 border-red-200' },
};

interface SharedCallbacks {
  branchId: string;
  user?: any;
  ingredients: any[];
  onDataChanged: () => void;
  onSuccess: (title: string, message: string, subMessage?: string) => void;
  onError: (title: string, error: string) => void;
}

function extractApiError(err: any, fallback: string): string {
  const msg = err?.response?.data?.message || err?.message;
  if (Array.isArray(msg)) return msg.join(', ');
  return msg ? String(msg) : fallback;
}

// ============================================================================
// 1. TAB KIỂM KÊ KHO (STOCKTAKE — CHỐNG TRỪ ĐÚP THEO countedAt)
// ============================================================================
export const StocktakeTab: React.FC<SharedCallbacks> = ({
  branchId,
  onDataChanged,
  onSuccess,
  onError,
}) => {
  const [sessions, setSessions] = useState<any[]>([]);
  const [selectedSession, setSelectedSession] = useState<any | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isSavingItemId, setIsSavingItemId] = useState<string | null>(null);
  const [isActionLoading, setIsActionLoading] = useState(false);
  const [draftCounts, setDraftCounts] = useState<Record<string, string>>({});
  const [itemSearch, setItemSearch] = useState('');
  const [onlyVariance, setOnlyVariance] = useState(false);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createMode, setCreateMode] = useState<'END_OF_SHIFT' | 'LIVE_COUNT'>('END_OF_SHIFT');
  const [createNotes, setCreateNotes] = useState('');

  const effectiveBranch = branchId && branchId !== 'ALL' ? branchId : '1';

  const loadSessions = useCallback(
    async (keepSelectedId?: string) => {
      setIsLoading(true);
      try {
        const res = await api.get(`/inventory/stocktakes?branchId=${effectiveBranch}`);
        const list = Array.isArray(res.data) ? res.data : [];
        setSessions(list);
        const targetId = keepSelectedId || selectedSession?.id || list[0]?.id;
        if (targetId) {
          const detailRes = await api.get(`/inventory/stocktakes/${targetId}`);
          setSelectedSession(detailRes.data);
          const nextDrafts: Record<string, string> = {};
          (detailRes.data?.items || []).forEach((it: any) => {
            nextDrafts[it.ingredientId] =
              it.actualQty !== null && it.actualQty !== undefined ? String(it.actualQty) : '';
          });
          setDraftCounts(nextDrafts);
        } else {
          setSelectedSession(null);
        }
      } catch (err: any) {
        onError('Lỗi tải danh sách kiểm kê', extractApiError(err, 'Không thể tải danh sách kiểm kê'));
      } finally {
        setIsLoading(false);
      }
    },
    [effectiveBranch],
  );

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  const handleSelectSession = async (id: string) => {
    try {
      const res = await api.get(`/inventory/stocktakes/${id}`);
      setSelectedSession(res.data);
      const nextDrafts: Record<string, string> = {};
      (res.data?.items || []).forEach((it: any) => {
        nextDrafts[it.ingredientId] =
          it.actualQty !== null && it.actualQty !== undefined ? String(it.actualQty) : '';
      });
      setDraftCounts(nextDrafts);
    } catch (err: any) {
      onError('Lỗi tải chi tiết phiên kiểm kê', extractApiError(err, 'Không thể tải chi tiết'));
    }
  };

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsActionLoading(true);
    try {
      const res = await api.post('/inventory/stocktakes', {
        branchId: effectiveBranch,
        mode: createMode,
        notes: createNotes.trim() || undefined,
      });
      setShowCreateModal(false);
      setCreateNotes('');
      await loadSessions(res.data?.id);
      onSuccess(
        'Đã mở phiên kiểm kê mới',
        `Phiên ${res.data?.code} đã được khởi tạo với ${res.data?.items?.length || 0} nguyên liệu.`,
        'Khi bạn nhập số đếm từng dòng, hệ thống tự chốt mốc countedAt và tồn sổ sách đúng thời điểm đếm để chống trừ đúp.',
      );
    } catch (err: any) {
      onError('Không thể tạo phiên kiểm kê', extractApiError(err, 'Tạo phiên kiểm kê thất bại'));
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleSaveItemCount = async (ingredientId: string) => {
    if (!selectedSession) return;
    const raw = draftCounts[ingredientId];
    if (raw === undefined || raw.trim() === '') return;
    const actualQty = Number(raw);
    if (!Number.isFinite(actualQty) || actualQty < 0) {
      onError('Số lượng không hợp lệ', 'Số lượng thực tế phải là số >= 0');
      return;
    }
    setIsSavingItemId(ingredientId);
    try {
      const res = await api.patch(`/inventory/stocktakes/${selectedSession.id}/items`, {
        ingredientId,
        actualQty,
      });
      if (res.data?.session) {
        setSelectedSession(res.data.session);
        setSessions((prev) =>
          prev.map((s) => (s.id === res.data.session.id ? res.data.session : s)),
        );
      }
    } catch (err: any) {
      onError('Không thể lưu số đếm', extractApiError(err, 'Lưu số đếm thất bại'));
    } finally {
      setIsSavingItemId(null);
    }
  };

  const handleSubmitSession = async () => {
    if (!selectedSession) return;
    setIsActionLoading(true);
    try {
      const res = await api.post(`/inventory/stocktakes/${selectedSession.id}/submit`);
      await loadSessions(selectedSession.id);
      onDataChanged();
      if (res.data?.status === 'APPROVED') {
        onSuccess(
          'Kiểm kê đã tự động cân bằng kho',
          `Phiên ${selectedSession.code} đã hoàn tất cân bằng tồn kho (theo cấu hình không yêu cầu duyệt riêng).`,
        );
      } else {
        onSuccess(
          'Đã gửi duyệt phiên kiểm kê',
          `Phiên ${selectedSession.code} đã chuyển sang trạng thái Chờ duyệt.`,
        );
      }
    } catch (err: any) {
      onError('Lỗi gửi duyệt kiểm kê', extractApiError(err, 'Không thể gửi duyệt'));
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleApproveSession = async () => {
    if (!selectedSession) return;
    setIsActionLoading(true);
    try {
      const res = await api.post(`/inventory/stocktakes/${selectedSession.id}/approve`);
      await loadSessions(selectedSession.id);
      onDataChanged();
      onSuccess(
        'Duyệt & Cân bằng kho thành công',
        `Phiên ${res.data?.code} đã cập nhật tồn kho thực tế và ghi sổ cái STOCKTAKE_ADJUST.`,
        `Tổng giá trị chênh lệch: ${formatCurrency(Number(res.data?.totalVarianceValue || 0))}. Đã tự động bù trừ các đơn hàng phát sinh sau thời điểm đếm (countedAt).`,
      );
    } catch (err: any) {
      onError('Lỗi duyệt kiểm kê', extractApiError(err, 'Không thể duyệt phiên kiểm kê'));
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleCancelSession = async () => {
    if (!selectedSession) return;
    setIsActionLoading(true);
    try {
      await api.post(`/inventory/stocktakes/${selectedSession.id}/cancel`);
      await loadSessions(selectedSession.id);
      onSuccess('Đã hủy phiên kiểm kê', `Phiên ${selectedSession.code} đã được hủy.`);
    } catch (err: any) {
      onError('Lỗi hủy phiên', extractApiError(err, 'Không thể hủy phiên kiểm kê'));
    } finally {
      setIsActionLoading(false);
    }
  };

  const isEditable =
    selectedSession &&
    (selectedSession.status === 'DRAFT' || selectedSession.status === 'PENDING_APPROVAL');

  const filteredItems = (selectedSession?.items || []).filter((it: any) => {
    if (itemSearch.trim()) {
      const q = itemSearch.trim().toLowerCase();
      if (!String(it.ingredientName || '').toLowerCase().includes(q)) return false;
    }
    if (onlyVariance) {
      return Number(it.varianceQty || 0) !== 0 || Boolean(it.isOverThreshold);
    }
    return true;
  });

  const countedCount = (selectedSession?.items || []).filter(
    (it: any) => it.actualQty !== null && it.actualQty !== undefined,
  ).length;
  const overThresholdCount = (selectedSession?.items || []).filter(
    (it: any) => it.isOverThreshold,
  ).length;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* CỘT TRÁI: Danh sách phiên kiểm kê */}
      <div className="lg:col-span-4 bg-white rounded-2xl border border-zinc-200 shadow-xs flex flex-col max-h-[680px] overflow-hidden">
        <div className="p-4 border-b border-zinc-200 bg-zinc-50 flex items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-sm text-zinc-900 flex items-center gap-1.5">
              <ClipboardCheck size={16} className="text-blue-600" />
              Phiên kiểm kê (CN {effectiveBranch})
            </h3>
            <p className="text-[11px] text-zinc-500 mt-0.5">
              Tự động đối soát phát sinh sau <code>countedAt</code>
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer shadow-xs"
          >
            <Plus size={14} /> Mở phiên
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-zinc-100 p-2 space-y-1">
          {isLoading && sessions.length === 0 ? (
            <div className="py-10 text-center text-xs text-zinc-400">Đang tải...</div>
          ) : sessions.length === 0 ? (
            <div className="py-10 text-center text-xs text-zinc-400">
              Chưa có phiên kiểm kê nào. Bấm <strong>Mở phiên</strong> để bắt đầu.
            </div>
          ) : (
            sessions.map((s) => {
              const meta = STOCKTAKE_STATUS_META[s.status] || {
                label: s.status,
                badge: 'bg-zinc-100 text-zinc-700',
              };
              const isSelected = selectedSession?.id === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => handleSelectSession(s.id)}
                  className={cn(
                    'w-full text-left p-3 rounded-xl border transition-all cursor-pointer',
                    isSelected
                      ? 'bg-blue-50 border-blue-300 shadow-2xs'
                      : 'bg-white border-transparent hover:bg-zinc-50',
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-black text-xs text-zinc-900">{s.code}</span>
                    <span className={cn('px-2 py-0.5 rounded-full text-[10px] font-bold border', meta.badge)}>
                      {meta.label}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-zinc-500">
                    <span>{s.mode === 'LIVE_COUNT' ? '⚡ Kiểm giữa ca' : '🌙 Cuối ca'}</span>
                    <span>{formatDateTimeFull(s.startedAt)}</span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[11px]">
                    <span className="text-zinc-500">Người mở: {s.createdBy || '—'}</span>
                    <span
                      className={cn(
                        'font-bold',
                        Number(s.totalVarianceValue || 0) < 0
                          ? 'text-red-600'
                          : Number(s.totalVarianceValue || 0) > 0
                            ? 'text-emerald-600'
                            : 'text-zinc-500',
                      )}
                    >
                      Lệch: {formatCurrency(Number(s.totalVarianceValue || 0))}
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* CỘT PHẢI: Chi tiết đếm thực tế & đối soát */}
      <div className="lg:col-span-8 bg-white rounded-2xl border border-zinc-200 shadow-xs flex flex-col max-h-[680px] overflow-hidden">
        {!selectedSession ? (
          <div className="flex-1 flex flex-col items-center justify-center p-12 text-center text-zinc-400">
            <ClipboardCheck size={40} className="mb-3 opacity-40" />
            <p className="text-sm font-semibold text-zinc-600">Chọn hoặc mở một phiên kiểm kê</p>
            <p className="text-xs mt-1 max-w-md">
              Mỗi nguyên liệu khi nhập số đếm sẽ lưu chính xác mốc thời gian <code>countedAt</code> và tồn kho sổ sách tại thời điểm đó để tránh trừ đúp khi POS vẫn đang bán hàng.
            </p>
          </div>
        ) : (
          <>
            {/* Session Header & Actions */}
            <div className="p-4 border-b border-zinc-200 bg-zinc-50 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-black text-base text-zinc-900">{selectedSession.code}</h3>
                    <span
                      className={cn(
                        'px-2.5 py-0.5 rounded-full text-[11px] font-bold border',
                        STOCKTAKE_STATUS_META[selectedSession.status]?.badge || 'bg-zinc-100',
                      )}
                    >
                      {STOCKTAKE_STATUS_META[selectedSession.status]?.label || selectedSession.status}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-500 mt-0.5">
                    Đã đếm: <strong>{countedCount}/{selectedSession.items?.length || 0}</strong> nguyên liệu •{' '}
                    Vượt ngưỡng hao hụt:{' '}
                    <strong className={overThresholdCount > 0 ? 'text-red-600' : 'text-emerald-600'}>
                      {overThresholdCount}
                    </strong>{' '}
                    • Tổng chênh lệch:{' '}
                    <strong
                      className={
                        Number(selectedSession.totalVarianceValue || 0) < 0
                          ? 'text-red-600'
                          : 'text-emerald-700'
                      }
                    >
                      {formatCurrency(Number(selectedSession.totalVarianceValue || 0))}
                    </strong>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {selectedSession.status === 'DRAFT' && (
                    <button
                      type="button"
                      disabled={isActionLoading}
                      onClick={handleSubmitSession}
                      className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Send size={13} /> Gửi duyệt
                    </button>
                  )}
                  {(selectedSession.status === 'DRAFT' ||
                    selectedSession.status === 'PENDING_APPROVAL') && (
                    <>
                      <button
                        type="button"
                        disabled={isActionLoading}
                        onClick={handleApproveSession}
                        className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-xs"
                      >
                        <CheckCircle2 size={14} /> Duyệt & Cân bằng kho
                      </button>
                      <button
                        type="button"
                        disabled={isActionLoading}
                        onClick={handleCancelSession}
                        className="px-3 py-2 rounded-xl bg-white border border-zinc-300 hover:bg-red-50 hover:text-red-600 hover:border-red-200 text-zinc-600 text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <XCircle size={13} /> Hủy
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Filter row */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="relative flex-1 min-w-[200px]">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                  <input
                    type="text"
                    value={itemSearch}
                    onChange={(e) => setItemSearch(e.target.value)}
                    placeholder="Tìm nhanh nguyên liệu trong phiếu..."
                    className="w-full pl-8 pr-3 py-1.5 bg-white border border-zinc-200 rounded-xl text-xs focus:outline-none focus:border-blue-500"
                  />
                </div>
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={onlyVariance}
                    onChange={(e) => setOnlyVariance(e.target.checked)}
                    className="rounded border-zinc-300"
                  />
                  Chỉ hiện dòng có chênh lệch
                </label>
              </div>
            </div>

            {/* Items Table */}
            <div className="flex-1 overflow-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-zinc-100 text-zinc-600 font-bold uppercase sticky top-0 z-10 border-b border-zinc-200">
                  <tr>
                    <th className="px-4 py-3">Nguyên liệu</th>
                    <th className="px-3 py-3 text-right">Sổ sách lúc đếm</th>
                    <th className="px-3 py-3 text-center">Thực tế đếm</th>
                    <th className="px-3 py-3 text-right">Phát sinh sau đếm</th>
                    <th className="px-3 py-3 text-right">Chênh lệch</th>
                    <th className="px-3 py-3 text-right">Giá trị lệch</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {filteredItems.map((it: any) => {
                    const isCounted = it.actualQty !== null && it.actualQty !== undefined;
                    const vQty = Number(it.varianceQty || 0);
                    const delta = Number(it.deltaAfterCount || 0);
                    return (
                      <tr
                        key={it.id}
                        className={cn(
                          'hover:bg-zinc-50',
                          it.isOverThreshold && 'bg-red-50/50',
                        )}
                      >
                        <td className="px-4 py-2.5">
                          <div className="font-bold text-zinc-900">{it.ingredientName}</div>
                          <div className="text-[10px] text-zinc-400 flex items-center gap-1.5 mt-0.5">
                            <span>Đơn vị: {it.unit}</span>
                            {it.countedAt && (
                              <span className="inline-flex items-center gap-0.5 text-blue-600">
                                <Clock size={10} /> {formatDateTimeFull(it.countedAt)}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-right font-semibold text-zinc-700">
                          {Number(it.systemQtyAtCount || 0).toLocaleString('vi-VN')}
                        </td>
                        <td className="px-3 py-2.5">
                          {isEditable ? (
                            <div className="flex items-center justify-center gap-1">
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={draftCounts[it.ingredientId] ?? ''}
                                onChange={(e) =>
                                  setDraftCounts((prev) => ({
                                    ...prev,
                                    [it.ingredientId]: e.target.value,
                                  }))
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleSaveItemCount(it.ingredientId);
                                  }
                                }}
                                placeholder="Nhập SL..."
                                className="w-24 px-2 py-1 text-right bg-white border border-zinc-300 rounded-lg font-bold text-blue-700 focus:outline-none focus:border-blue-500"
                              />
                              <button
                                type="button"
                                disabled={isSavingItemId === it.ingredientId}
                                onClick={() => handleSaveItemCount(it.ingredientId)}
                                title="Lưu số đếm & chốt thời điểm countedAt"
                                className="px-2 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold cursor-pointer disabled:opacity-40"
                              >
                                {isSavingItemId === it.ingredientId ? '...' : <Save size={12} />}
                              </button>
                            </div>
                          ) : (
                            <div className="text-center font-black text-zinc-900">
                              {isCounted ? Number(it.actualQty).toLocaleString('vi-VN') : '—'}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          {selectedSession.status === 'APPROVED' && isCounted ? (
                            <span
                              className={cn(
                                'font-semibold',
                                delta !== 0 ? 'text-indigo-700' : 'text-zinc-400',
                              )}
                              title="Tổng xuất/nhập kho phát sinh trong khoảng (countedAt, approvedAt]"
                            >
                              {delta > 0 ? `+${delta}` : delta}
                            </span>
                          ) : (
                            <span className="text-zinc-300">—</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          {!isCounted ? (
                            <span className="text-zinc-300">Chưa đếm</span>
                          ) : (
                            <div className="flex flex-col items-end">
                              <span
                                className={cn(
                                  'font-black',
                                  vQty < 0
                                    ? 'text-red-600'
                                    : vQty > 0
                                      ? 'text-emerald-600'
                                      : 'text-zinc-500',
                                )}
                              >
                                {vQty > 0 ? `+${vQty}` : vQty} ({Number(it.variancePercent || 0)}%)
                              </span>
                              {it.isOverThreshold && (
                                <span className="mt-0.5 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-red-600 text-white text-[10px] font-bold">
                                  <AlertTriangle size={10} /> Vượt ngưỡng
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                        <td
                          className={cn(
                            'px-3 py-2.5 text-right font-bold',
                            Number(it.varianceValue || 0) < 0
                              ? 'text-red-600'
                              : Number(it.varianceValue || 0) > 0
                                ? 'text-emerald-600'
                                : 'text-zinc-500',
                          )}
                        >
                          {isCounted ? formatCurrency(Number(it.varianceValue || 0)) : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Modal mở phiên kiểm kê */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl w-full max-w-md overflow-hidden shadow-2xl">
            <div className="px-6 py-4 border-b border-zinc-200 flex justify-between items-center">
              <h3 className="font-bold text-base text-zinc-900">Mở phiên kiểm kê kho (CN {effectiveBranch})</h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1 text-zinc-400 hover:text-zinc-900 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleCreateSession} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase text-zinc-600 mb-1.5">
                  Chế độ kiểm kê
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setCreateMode('END_OF_SHIFT')}
                    className={cn(
                      'p-3 rounded-xl border text-left cursor-pointer transition-all',
                      createMode === 'END_OF_SHIFT'
                        ? 'bg-blue-50 border-blue-500 text-blue-900'
                        : 'bg-zinc-50 border-zinc-200 text-zinc-700',
                    )}
                  >
                    <div className="font-bold text-xs">🌙 Cuối ca / Cuối ngày</div>
                    <div className="text-[11px] text-zinc-500 mt-0.5">Kiểm kê định kỳ khi đóng ca</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreateMode('LIVE_COUNT')}
                    className={cn(
                      'p-3 rounded-xl border text-left cursor-pointer transition-all',
                      createMode === 'LIVE_COUNT'
                        ? 'bg-blue-50 border-blue-500 text-blue-900'
                        : 'bg-zinc-50 border-zinc-200 text-zinc-700',
                    )}
                  >
                    <div className="font-bold text-xs">⚡ Kiểm giữa ca (Live)</div>
                    <div className="text-[11px] text-zinc-500 mt-0.5">Tự bù trừ đơn POS sau countedAt</div>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">
                  Ghi chú phiên kiểm kê
                </label>
                <input
                  type="text"
                  value={createNotes}
                  onChange={(e) => setCreateNotes(e.target.value)}
                  placeholder="VD: Kiểm kê cuối tuần / đột xuất quầy pha chế..."
                  className="w-full px-3.5 py-2.5 bg-zinc-50 border border-zinc-200 rounded-xl text-xs focus:outline-none focus:border-blue-500"
                />
              </div>

              <button
                type="submit"
                disabled={isActionLoading}
                className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold cursor-pointer disabled:opacity-50"
              >
                {isActionLoading ? 'Đang tạo phiên...' : 'Khởi tạo phiên kiểm kê'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 2. TAB XUẤT HỦY / HAO HỤT (WASTAGE RECORDS)
// ============================================================================
export const WastageTab: React.FC<SharedCallbacks> = ({
  branchId,
  ingredients,
  onDataChanged,
  onSuccess,
  onError,
}) => {
  const [records, setRecords] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [reasonCode, setReasonCode] = useState('EXPIRED');
  const [note, setNote] = useState('');
  const [rows, setRows] = useState<Array<{ ingredientId: string; quantity: string }>>([]);

  const effectiveBranch = branchId && branchId !== 'ALL' ? branchId : '1';

  const loadWastages = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await api.get(`/inventory/wastages?branchId=${effectiveBranch}`);
      setRecords(Array.isArray(res.data) ? res.data : []);
    } catch (err: any) {
      onError('Lỗi tải phiếu xuất hủy', extractApiError(err, 'Không thể tải danh sách xuất hủy'));
    } finally {
      setIsLoading(false);
    }
  }, [effectiveBranch]);

  useEffect(() => {
    loadWastages();
  }, [loadWastages]);

  const openCreateModal = () => {
    setReasonCode('EXPIRED');
    setNote('');
    setRows(ingredients[0] ? [{ ingredientId: ingredients[0].id, quantity: '100' }] : []);
    setShowCreateModal(true);
  };

  const getIng = (id: string) => ingredients.find((i) => i.id === id);

  const previewTotal = rows.reduce((sum, r) => {
    const ing = getIng(r.ingredientId);
    const unitCost = Number(ing?.averageCost || ing?.costPerUnit || 0);
    return sum + Math.round((Number(r.quantity) || 0) * unitCost);
  }, 0);

  const handleCreateWastage = async (e: React.FormEvent) => {
    e.preventDefault();
    const validItems = rows
      .filter((r) => r.ingredientId && Number(r.quantity) > 0)
      .map((r) => ({ ingredientId: r.ingredientId, quantity: Number(r.quantity) }));
    if (validItems.length === 0) {
      onError('Thiếu dữ liệu', 'Vui lòng chọn ít nhất 1 nguyên liệu với số lượng > 0');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await api.post('/inventory/wastages', {
        branchId: effectiveBranch,
        reasonCode,
        note: note.trim() || undefined,
        items: validItems,
      });
      setShowCreateModal(false);
      await loadWastages();
      onDataChanged();
      onSuccess(
        'Lập phiếu xuất hủy thành công',
        res.data?.status === 'APPROVED'
          ? `Phiếu ${res.data?.code} đã được duyệt tự động và trừ tồn kho (${formatCurrency(Number(res.data?.totalValue || 0))}).`
          : `Phiếu ${res.data?.code} đã được lưu ở trạng thái Chờ Quản lý duyệt.`,
      );
    } catch (err: any) {
      onError('Lỗi lập phiếu xuất hủy', extractApiError(err, 'Không thể tạo phiếu xuất hủy'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleApprove = async (id: string, code: string) => {
    try {
      await api.post(`/inventory/wastages/${id}/approve`);
      await loadWastages();
      onDataChanged();
      onSuccess('Đã duyệt phiếu xuất hủy', `Phiếu ${code} đã được duyệt và trừ kho thành công.`);
    } catch (err: any) {
      onError('Không thể duyệt phiếu', extractApiError(err, 'Duyệt phiếu xuất hủy thất bại'));
    }
  };

  const handleReject = async (id: string, code: string) => {
    try {
      await api.post(`/inventory/wastages/${id}/reject`);
      await loadWastages();
      onSuccess('Đã từ chối phiếu xuất hủy', `Phiếu ${code} đã bị từ chối (không trừ kho).`);
    } catch (err: any) {
      onError('Không thể từ chối phiếu', extractApiError(err, 'Từ chối phiếu thất bại'));
    }
  };

  const totalApprovedLoss = records
    .filter((r) => r.status === 'APPROVED')
    .reduce((sum, r) => sum + Number(r.totalValue || 0), 0);

  return (
    <div className="space-y-4">
      <div className="bg-white p-4 rounded-2xl border border-zinc-200 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-bold text-base text-zinc-900 flex items-center gap-2">
            <Flame size={18} className="text-rose-600" />
            Quản lý Xuất hủy / Hao hụt nguyên liệu (CN {effectiveBranch})
          </h3>
          <p className="text-xs text-zinc-500 mt-0.5">
            Tổng giá trị xuất hủy đã duyệt: <strong className="text-rose-600">{formatCurrency(totalApprovedLoss)}</strong> (được hạch toán riêng vào Chi phí thất thoát kho trong Báo cáo P&L)
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadWastages}
            className="px-3 py-2 rounded-xl bg-zinc-100 hover:bg-zinc-200 text-zinc-700 text-xs font-bold flex items-center gap-1 cursor-pointer"
          >
            <RotateCw size={13} className={cn(isLoading && 'animate-spin')} /> Làm mới
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <Plus size={14} /> Lập phiếu xuất hủy
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-zinc-200 shadow-xs overflow-hidden">
        <table className="w-full text-left text-xs">
          <thead className="bg-zinc-100 text-zinc-600 font-bold uppercase border-b border-zinc-200">
            <tr>
              <th className="px-4 py-3.5">Mã phiếu / Thời gian</th>
              <th className="px-4 py-3.5">Lý do hủy</th>
              <th className="px-4 py-3.5">Chi tiết nguyên liệu</th>
              <th className="px-4 py-3.5 text-right">Giá trị thất thoát</th>
              <th className="px-4 py-3.5 text-center">Trạng thái</th>
              <th className="px-4 py-3.5 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-200">
            {records.length === 0 ? (
              <tr>
                <td colSpan={6} className="text-center py-12 text-zinc-400">
                  Chưa có phiếu xuất hủy nào tại chi nhánh này
                </td>
              </tr>
            ) : (
              records.map((rec) => {
                const reason = REASON_LABELS[rec.reasonCode] || REASON_LABELS.OTHER;
                const status = WASTAGE_STATUS_META[rec.status] || {
                  label: rec.status,
                  badge: 'bg-zinc-100 text-zinc-700',
                };
                return (
                  <tr key={rec.id} className="hover:bg-zinc-50">
                    <td className="px-4 py-3">
                      <div className="font-black text-zinc-900">{rec.code}</div>
                      <div className="text-[11px] text-zinc-400 mt-0.5">
                        {formatDateTimeFull(rec.createdAt)} • Bởi: {rec.createdBy || '—'}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className={cn('px-2.5 py-0.5 rounded-full font-bold border text-[11px]', reason.color)}>
                        {reason.label}
                      </span>
                      {rec.note && <div className="text-[11px] text-zinc-500 mt-1">{rec.note}</div>}
                    </td>
                    <td className="px-4 py-3">
                      <div className="space-y-0.5">
                        {(rec.items || []).map((it: any) => (
                          <div key={it.id} className="text-zinc-700">
                            <strong>{it.ingredientName}</strong>: -{Number(it.quantity).toLocaleString('vi-VN')} {it.unit}{' '}
                            <span className="text-zinc-400">
                              (@ {formatCurrency(Number(it.unitCostSnapshot || 0))})
                            </span>
                          </div>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-black text-rose-600 text-sm">
                      {formatCurrency(Number(rec.totalValue || 0))}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className={cn('px-2.5 py-1 rounded-full font-bold border text-[11px]', status.badge)}>
                        {status.label}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {rec.status === 'PENDING' ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleApprove(rec.id, rec.code)}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
                          >
                            Duyệt
                          </button>
                          <button
                            type="button"
                            onClick={() => handleReject(rec.id, rec.code)}
                            className="px-2.5 py-1.5 rounded-lg bg-zinc-100 hover:bg-red-100 text-red-600 font-bold cursor-pointer"
                          >
                            Từ chối
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-zinc-400">
                          {rec.approvedBy ? `Duyệt: ${rec.approvedBy}` : '—'}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Modal lập phiếu xuất hủy */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl w-full max-w-xl overflow-hidden shadow-2xl">
            <div className="px-6 py-4 border-b border-zinc-200 flex justify-between items-center">
              <h3 className="font-bold text-base text-zinc-900 flex items-center gap-2">
                <Flame size={18} className="text-rose-600" />
                Lập phiếu xuất hủy nguyên liệu (CN {effectiveBranch})
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1 text-zinc-400 hover:text-zinc-900 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateWastage} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">
                    Lý do xuất hủy *
                  </label>
                  <select
                    value={reasonCode}
                    onChange={(e) => setReasonCode(e.target.value)}
                    className="w-full px-3 py-2.5 bg-zinc-50 border border-zinc-200 rounded-xl text-xs font-semibold focus:outline-none focus:border-rose-500"
                  >
                    <option value="EXPIRED">Hết hạn sử dụng (EXPIRED)</option>
                    <option value="DAMAGED">Hư hỏng / Rơi vỡ (DAMAGED)</option>
                    <option value="BARISTA_ERROR">Pha chế lỗi (BARISTA_ERROR)</option>
                    <option value="SPOILED">Biến chất / Ôi thiu (SPOILED)</option>
                    <option value="OTHER">Lý do khác (OTHER)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">
                    Ghi chú chi tiết
                  </label>
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="VD: Sữa tươi mở nắp quá 3 ngày..."
                    className="w-full px-3 py-2.5 bg-zinc-50 border border-zinc-200 rounded-xl text-xs focus:outline-none focus:border-rose-500"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold uppercase text-zinc-600">
                    Danh sách nguyên liệu hủy
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setRows((prev) => [
                        ...prev,
                        { ingredientId: ingredients[0]?.id || '', quantity: '100' },
                      ])
                    }
                    className="px-2.5 py-1 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-zinc-700 text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Plus size={12} /> Thêm dòng
                  </button>
                </div>

                {rows.map((row, idx) => {
                  const ing = getIng(row.ingredientId);
                  const unitCost = Number(ing?.averageCost || ing?.costPerUnit || 0);
                  const lineVal = Math.round((Number(row.quantity) || 0) * unitCost);
                  return (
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
                        value={row.quantity}
                        onChange={(e) =>
                          setRows((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, quantity: e.target.value } : r,
                            ),
                          )
                        }
                        className="w-24 px-2.5 py-2 bg-white border border-zinc-200 rounded-lg text-xs font-bold text-right"
                      />
                      <span className="w-24 text-right text-xs font-bold text-rose-600">
                        {formatCurrency(lineVal)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1.5 text-zinc-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-between">
                <span className="text-xs font-bold text-rose-800">Tổng giá trị thất thoát dự kiến (theo WAC chi nhánh):</span>
                <span className="text-base font-black text-rose-600">{formatCurrency(previewTotal)}</span>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold cursor-pointer disabled:opacity-50"
              >
                {isSubmitting ? 'Đang lưu...' : 'Xác nhận lập phiếu xuất hủy'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 3. TAB CHÍNH SÁCH KHO (INVENTORY SETTINGS — TOÀN CHUỖI / CHI NHÁNH)
// ============================================================================
export const InventorySettingsTab: React.FC<{
  branchId: string;
  user?: any;
  onSuccess: (title: string, message: string, subMessage?: string) => void;
  onError: (title: string, error: string) => void;
}> = ({ branchId, user, onSuccess, onError }) => {
  const isAdmin = user?.role === 'ADMIN';
  const effectiveBranch = branchId && branchId !== 'ALL' ? branchId : '1';
  const [scope, setScope] = useState<'GLOBAL' | 'BRANCH'>(isAdmin ? 'GLOBAL' : 'BRANCH');
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [form, setForm] = useState({
    defaultAllowedVariancePercent: '3',
    expiryWarningDays: '5',
    requireApprovalForStocktake: true,
    requireApprovalForWastage: false,
    updatedBy: '',
    updatedAt: '',
  });

  const loadSettings = useCallback(async () => {
    setIsLoading(true);
    try {
      const q = scope === 'BRANCH' ? `?branchId=${effectiveBranch}` : '';
      const res = await api.get(`/inventory/settings${q}`);
      const d = res.data || {};
      setForm({
        defaultAllowedVariancePercent: String(d.defaultAllowedVariancePercent ?? 3),
        expiryWarningDays: String(d.expiryWarningDays ?? 5),
        requireApprovalForStocktake: Boolean(d.requireApprovalForStocktake ?? true),
        requireApprovalForWastage: Boolean(d.requireApprovalForWastage ?? false),
        updatedBy: d.updatedBy || '',
        updatedAt: d.updatedAt || '',
      });
    } catch (err: any) {
      onError('Lỗi tải chính sách kho', extractApiError(err, 'Không thể tải cấu hình kho'));
    } finally {
      setIsLoading(false);
    }
  }, [scope, effectiveBranch]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      await api.put('/inventory/settings', {
        branchId: scope === 'BRANCH' ? effectiveBranch : null,
        defaultAllowedVariancePercent: Number(form.defaultAllowedVariancePercent),
        expiryWarningDays: Number(form.expiryWarningDays),
        requireApprovalForStocktake: form.requireApprovalForStocktake,
        requireApprovalForWastage: form.requireApprovalForWastage,
      });
      await loadSettings();
      onSuccess(
        'Đã lưu chính sách kho',
        scope === 'GLOBAL'
          ? 'Cấu hình mặc định toàn chuỗi đã được cập nhật.'
          : `Cấu hình riêng cho Chi nhánh ${effectiveBranch} đã được cập nhật.`,
      );
    } catch (err: any) {
      onError('Lỗi lưu chính sách kho', extractApiError(err, 'Không thể cập nhật cấu hình'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto bg-white rounded-2xl border border-zinc-200 shadow-xs overflow-hidden">
      <div className="p-5 border-b border-zinc-200 bg-zinc-50 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-bold text-base text-zinc-900 flex items-center gap-2">
            <Settings size={18} className="text-blue-600" />
            Cấu hình Chính sách Kho (Động theo DB)
          </h3>
          <p className="text-xs text-zinc-500 mt-0.5">
            Không khóa cứng ngưỡng hao hụt hay quy trình duyệt trong code — Quản trị viên có thể điều chỉnh linh hoạt.
          </p>
        </div>

        {isAdmin && (
          <div className="flex bg-zinc-200/80 p-1 rounded-xl gap-1">
            <button
              type="button"
              onClick={() => setScope('GLOBAL')}
              className={cn(
                'px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer',
                scope === 'GLOBAL' ? 'bg-white text-blue-700 shadow-2xs' : 'text-zinc-600',
              )}
            >
              Mặc định toàn chuỗi
            </button>
            <button
              type="button"
              onClick={() => setScope('BRANCH')}
              className={cn(
                'px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer',
                scope === 'BRANCH' ? 'bg-white text-blue-700 shadow-2xs' : 'text-zinc-600',
              )}
            >
              Riêng CN {effectiveBranch}
            </button>
          </div>
        )}
      </div>

      <form onSubmit={handleSave} className="p-6 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold uppercase text-zinc-600 mb-1.5">
              Ngưỡng hao hụt kiểm kê cho phép (%)
            </label>
            <input
              type="number"
              step="0.1"
              min="0"
              max="100"
              disabled={isLoading}
              value={form.defaultAllowedVariancePercent}
              onChange={(e) =>
                setForm({ ...form, defaultAllowedVariancePercent: e.target.value })
              }
              className="w-full px-3.5 py-2.5 bg-zinc-50 border border-zinc-200 rounded-xl text-sm font-bold text-blue-700 focus:outline-none focus:border-blue-500"
              required
            />
            <p className="text-[11px] text-zinc-400 mt-1">
              Mặc định 3%. Nguyên liệu có thể cấu hình ngưỡng riêng để ghi đè.
            </p>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase text-zinc-600 mb-1.5">
              Cảnh báo cận hạn sử dụng (ngày)
            </label>
            <input
              type="number"
              step="1"
              min="1"
              max="365"
              disabled={isLoading}
              value={form.expiryWarningDays}
              onChange={(e) => setForm({ ...form, expiryWarningDays: e.target.value })}
              className="w-full px-3.5 py-2.5 bg-zinc-50 border border-zinc-200 rounded-xl text-sm font-bold text-zinc-900 focus:outline-none focus:border-blue-500"
              required
            />
            <p className="text-[11px] text-zinc-400 mt-1">
              Số ngày cảnh báo trước hạn sử dụng (mặc định 5 ngày).
            </p>
          </div>
        </div>

        <div className="space-y-3 pt-2 border-t border-zinc-100">
          <label className="flex items-start justify-between gap-4 p-3.5 rounded-xl bg-zinc-50 border border-zinc-200 cursor-pointer">
            <div>
              <div className="font-bold text-sm text-zinc-900 flex items-center gap-1.5">
                <ShieldCheck size={15} className="text-emerald-600" />
                Yêu cầu Quản lý duyệt phiên Kiểm kê
              </div>
              <p className="text-xs text-zinc-500 mt-0.5">
                Khi bật: nhấn "Gửi duyệt" sẽ chuyển sang Chờ duyệt. Khi tắt: gửi kiểm kê sẽ tự động cân bằng tồn kho ngay.
              </p>
            </div>
            <input
              type="checkbox"
              checked={form.requireApprovalForStocktake}
              onChange={(e) =>
                setForm({ ...form, requireApprovalForStocktake: e.target.checked })
              }
              className="w-5 h-5 mt-0.5 rounded accent-blue-600"
            />
          </label>

          <label className="flex items-start justify-between gap-4 p-3.5 rounded-xl bg-zinc-50 border border-zinc-200 cursor-pointer">
            <div>
              <div className="font-bold text-sm text-zinc-900 flex items-center gap-1.5">
                <ShieldCheck size={15} className="text-rose-600" />
                Yêu cầu Quản lý duyệt phiếu Xuất hủy
              </div>
              <p className="text-xs text-zinc-500 mt-0.5">
                Khi bật: nhân viên lập phiếu sẽ ở trạng thái PENDING chờ Quản lý duyệt mới trừ kho. Khi tắt: trừ kho ngay lập tức.
              </p>
            </div>
            <input
              type="checkbox"
              checked={form.requireApprovalForWastage}
              onChange={(e) =>
                setForm({ ...form, requireApprovalForWastage: e.target.checked })
              }
              className="w-5 h-5 mt-0.5 rounded accent-rose-600"
            />
          </label>
        </div>

        <div className="flex items-center justify-between pt-2">
          <span className="text-[11px] text-zinc-400">
            {form.updatedBy
              ? `Cập nhật gần nhất bởi ${form.updatedBy}${form.updatedAt ? ` lúc ${formatDateTimeFull(form.updatedAt)}` : ''}`
              : 'Chưa có lịch sử cập nhật'}
          </span>
          <button
            type="submit"
            disabled={isSaving || isLoading}
            className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-xs"
          >
            <Save size={14} />
            <span>{isSaving ? 'Đang lưu...' : 'Lưu chính sách kho'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
