import React, { useState, useEffect, useCallback } from 'react';
import {
  X,
  Search,
  UserPlus,
  Award,
  Gift,
  History,
  Settings,
  Plus,
  Trash2,
  Save,
  Send,
  CheckCircle2,
  Loader2,
  Pencil,
  Copy,
  Check,
  Ticket,
  Sparkles,
} from 'lucide-react';
import api from '../lib/axios';
import { cn, formatCurrency } from '../lib/utils';

interface CustomerSummary {
  id: string;
  phone: string;
  fullName: string;
  email?: string | null;
  birthday?: string | null;
  gender?: string | null;
  note?: string | null;
  registeredBranchId?: string | null;
  totalSpent?: number;
  visitCount?: number;
  lastVisitAt?: string | null;
  totalPoints: number;
  cyclePoints: number;
  tier: string;
  tierName: string;
  tierMultiplier: number;
  tierColor: string;
  nextTierName: string | null;
  pointsToNextTier: number;
  nearestExpiryDate: string | null;
  nearestExpiryPoints: number;
  telegramChatId?: string | null;
  telegramUsername?: string | null;
}

interface LoyaltyTierConfig {
  code: string;
  name: string;
  minPoints: number;
  multiplier: number;
  color?: string;
}

interface LoyaltyRedeemPackage {
  id: string;
  label: string;
  pointsCost: number;
  discountAmount: number;
  minOrderAmount: number;
  validDays: number;
}

interface LoyaltySettings {
  id: string;
  vndPerPoint: number;
  tierCycleMonths: number;
  pointExpiryMonths: number;
  birthdayMultiplier: number;
  tiers: LoyaltyTierConfig[];
  redeemPackages: LoyaltyRedeemPackage[];
}

interface CustomerManagementModalProps {
  isOpen: boolean;
  onClose: () => void;
  userRole?: string;
}

export const CustomerManagementModal: React.FC<CustomerManagementModalProps> = ({
  isOpen,
  onClose,
  userRole,
}) => {
  const canConfigurePolicy = userRole === 'ADMIN' || userRole === 'MANAGER';
  const [activeTab, setActiveTab] = useState<'CUSTOMERS' | 'POLICY'>('CUSTOMERS');
  const [customers, setCustomers] = useState<CustomerSummary[]>([]);
  const [search, setSearch] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerSummary | null>(null);
  const [pointHistory, setPointHistory] = useState<any[]>([]);
  const [settings, setSettings] = useState<LoyaltySettings | null>(null);
  const [telegramInfo, setTelegramInfo] = useState<{
    enabled: boolean;
    username: string | null;
    url: string | null;
  } | null>(null);

  const [isLoading, setIsLoading] = useState(false);
  const [isSavingPolicy, setIsSavingPolicy] = useState(false);
  const [redeemingPkgId, setRedeemingPkgId] = useState<string | null>(null);
  const [pendingRedeemPkg, setPendingRedeemPkg] = useState<LoyaltyRedeemPackage | null>(null);
  const [redeemResult, setRedeemResult] = useState<{
    customerName: string;
    customerPhone: string;
    hasTelegram: boolean;
    voucherCode: string;
    label: string;
    discountAmount: number;
    minOrderAmount: number;
    expiresAt: string | null;
    pointsDeducted: number;
    remainingPoints: number;
  } | null>(null);
  const [copiedVoucherCode, setCopiedVoucherCode] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Quick Add Customer Form
  const [showAddForm, setShowAddForm] = useState(false);
  const [newPhone, setNewPhone] = useState('');
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  // Edit Customer Profile Form (POS staff/manager only)
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [editFullName, setEditFullName] = useState('');
  const [editGender, setEditGender] = useState('');
  const [editBirthday, setEditBirthday] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editNote, setEditNote] = useState('');
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  const showNotice = (type: 'success' | 'error', text: string) => {
    setBanner({ type, text });
    setTimeout(() => setBanner(null), 5000);
  };

  const fetchData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [custRes, setRes, tgRes] = await Promise.allSettled([
        api.get(search.trim() ? `/customers?search=${encodeURIComponent(search.trim())}` : '/customers'),
        api.get('/customers/loyalty-settings'),
        api.get('/customers/telegram-info'),
      ]);
      if (custRes.status === 'fulfilled' && Array.isArray(custRes.value.data)) {
        setCustomers(custRes.value.data);
        setSelectedCustomer((prev) => {
          if (!prev) return custRes.value.data[0] || null;
          return custRes.value.data.find((c: CustomerSummary) => c.id === prev.id) || custRes.value.data[0] || null;
        });
      }
      if (setRes.status === 'fulfilled' && setRes.value.data) {
        setSettings(setRes.value.data);
      }
      if (tgRes.status === 'fulfilled' && tgRes.value.data) {
        setTelegramInfo(tgRes.value.data);
      }
    } finally {
      setIsLoading(false);
    }
  }, [search]);

  useEffect(() => {
    if (isOpen) {
      fetchData();
    }
  }, [isOpen, fetchData]);

  useEffect(() => {
    if (!selectedCustomer?.id) {
      setPointHistory([]);
      return;
    }
    setIsEditingProfile(false);
    api
      .get(`/customers/${selectedCustomer.id}/points`)
      .then((res) => setPointHistory(Array.isArray(res.data) ? res.data : []))
      .catch(() => setPointHistory([]));
  }, [selectedCustomer?.id, selectedCustomer?.totalPoints]);

  if (!isOpen) return null;

  const handleOpenEditProfile = () => {
    if (!selectedCustomer) return;
    setEditFullName(selectedCustomer.fullName || '');
    setEditGender(selectedCustomer.gender || '');
    setEditBirthday(selectedCustomer.birthday || '');
    setEditEmail(selectedCustomer.email || '');
    setEditNote(selectedCustomer.note || '');
    setIsEditingProfile(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomer) return;
    setIsSavingProfile(true);
    try {
      const res = await api.patch(`/customers/${selectedCustomer.id}`, {
        fullName: editFullName.trim(),
        gender: editGender || undefined,
        birthday: editBirthday || undefined,
        email: editEmail.trim() || undefined,
        note: editNote.trim() || undefined,
      });
      setSelectedCustomer(res.data);
      setIsEditingProfile(false);
      await fetchData();
      showNotice('success', `Đã cập nhật hồ sơ thành viên "${res.data.fullName}".`);
    } catch (err: any) {
      const msg = err?.response?.data?.message || 'Không thể cập nhật hồ sơ.';
      showNotice('error', Array.isArray(msg) ? msg.join(', ') : String(msg));
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsCreating(true);
    try {
      const res = await api.post('/customers', {
        phone: newPhone.trim(),
        fullName: newName.trim(),
        email: newEmail.trim() || undefined,
      });
      setNewPhone('');
      setNewName('');
      setNewEmail('');
      setShowAddForm(false);
      await fetchData();
      setSelectedCustomer(res.data);
      showNotice('success', `Đã đăng ký thành viên "${res.data.fullName}" (${res.data.phone})!`);
    } catch (err: any) {
      const msg = err?.response?.data?.message || 'Không thể tạo khách hàng.';
      showNotice('error', Array.isArray(msg) ? msg.join(', ') : String(msg));
    } finally {
      setIsCreating(false);
    }
  };

  const handleRedeemVoucher = (pkg: LoyaltyRedeemPackage) => {
    if (!selectedCustomer) return;
    setPendingRedeemPkg(pkg);
  };

  const handleConfirmRedeemVoucher = async () => {
    if (!selectedCustomer || !pendingRedeemPkg) return;
    const pkg = pendingRedeemPkg;
    setRedeemingPkgId(pkg.id);
    try {
      const res = await api.post(`/customers/${selectedCustomer.id}/redeem`, {
        packageId: pkg.id,
      });
      const voucher = res.data?.voucher;
      const updatedCustomer = res.data?.customer;
      const code = voucher?.code || '';
      setPendingRedeemPkg(null);
      setCopiedVoucherCode(false);
      setRedeemResult({
        customerName: selectedCustomer.fullName,
        customerPhone: selectedCustomer.phone,
        hasTelegram: Boolean(selectedCustomer.telegramChatId),
        voucherCode: code,
        label: pkg.label,
        discountAmount: Number(pkg.discountAmount || 0),
        minOrderAmount: Number(pkg.minOrderAmount || 0),
        expiresAt: voucher?.expiresAt || null,
        pointsDeducted: Number(pkg.pointsCost || 0),
        remainingPoints:
          updatedCustomer?.totalPoints !== undefined
            ? Number(updatedCustomer.totalPoints)
            : Math.max(0, Number(selectedCustomer.totalPoints || 0) - Number(pkg.pointsCost || 0)),
      });
      await fetchData();
    } catch (err: any) {
      setPendingRedeemPkg(null);
      const msg = err?.response?.data?.message || 'Không thể đổi voucher.';
      showNotice('error', Array.isArray(msg) ? msg.join(', ') : String(msg));
    } finally {
      setRedeemingPkgId(null);
    }
  };

  const handleCopyRedeemedCode = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedVoucherCode(true);
    setTimeout(() => setCopiedVoucherCode(false), 2500);
  };

  const handleSavePolicy = async () => {
    if (!settings) return;
    setIsSavingPolicy(true);
    try {
      const res = await api.put('/customers/loyalty-settings', settings);
      setSettings(res.data);
      await fetchData();
      showNotice(
        'success',
        'Đã lưu chính sách tích điểm & tính lại hạng thẻ cho toàn bộ khách hàng!',
      );
    } catch (err: any) {
      const msg = err?.response?.data?.message || 'Không thể lưu chính sách.';
      showNotice('error', Array.isArray(msg) ? msg.join(', ') : String(msg));
    } finally {
      setIsSavingPolicy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl w-full max-w-5xl h-[88vh] flex flex-col overflow-hidden shadow-2xl border border-zinc-200">
        {/* Header */}
        <div className="px-6 py-4 bg-zinc-900 text-white flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-lg font-bold flex items-center gap-2">
              <Award size={20} className="text-amber-400" />
              Khách hàng thân thiết & Chính sách Tích điểm
            </h2>
            <p className="text-xs text-zinc-400">
              Lưu hồ sơ thành viên, xét hạng theo chu kỳ động, trừ điểm FIFO có hạn dùng & tích hợp Telegram Bot
            </p>
          </div>
          <div className="flex items-center gap-3">
            {telegramInfo && (
              <span
                className={cn(
                  'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold',
                  telegramInfo.enabled
                    ? 'bg-sky-500/20 text-sky-300 border border-sky-400/40'
                    : 'bg-zinc-800 text-zinc-400 border border-zinc-700',
                )}
              >
                <Send size={12} />
                {telegramInfo.enabled
                  ? `Telegram: @${telegramInfo.username || 'Bot Active'}`
                  : 'Telegram Bot: Chưa gắn Token'}
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-full text-zinc-400 hover:text-white hover:bg-zinc-800 cursor-pointer"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Sub-tabs */}
        <div className="px-6 py-3 bg-zinc-50 border-b border-zinc-200 flex items-center justify-between shrink-0">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('CUSTOMERS')}
              className={cn(
                'px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 cursor-pointer transition-colors',
                activeTab === 'CUSTOMERS'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-white text-zinc-600 border border-zinc-200 hover:bg-zinc-100',
              )}
            >
              <Award size={15} />
              Khách hàng ({customers.length})
            </button>
            {canConfigurePolicy && (
              <button
                type="button"
                onClick={() => setActiveTab('POLICY')}
                className={cn(
                  'px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 cursor-pointer transition-colors',
                  activeTab === 'POLICY'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'bg-white text-zinc-600 border border-zinc-200 hover:bg-zinc-100',
                )}
              >
                <Settings size={15} />
                Cấu hình Chính sách & Hạng thẻ
              </button>
            )}
          </div>

          {activeTab === 'CUSTOMERS' && (
            <button
              type="button"
              onClick={() => setShowAddForm((v) => !v)}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <UserPlus size={15} />
              {showAddForm ? 'Đóng form' : 'Thêm khách hàng'}
            </button>
          )}
        </div>

        {/* Notice banner */}
        {banner && (
          <div
            className={cn(
              'mx-6 mt-3 px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 border shrink-0',
              banner.type === 'success'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-red-50 text-red-700 border-red-200',
            )}
          >
            <CheckCircle2 size={15} className="shrink-0" />
            <span>{banner.text}</span>
          </div>
        )}

        {/* Body */}
        {activeTab === 'CUSTOMERS' ? (
          <div className="flex-1 overflow-hidden flex flex-col md:flex-row">
            {/* Left column: Search + Customer list */}
            <div className="w-full md:w-[38%] border-r border-zinc-200 flex flex-col overflow-hidden bg-zinc-50/40">
              <div className="p-4 border-b border-zinc-200 space-y-2.5">
                {showAddForm && (
                  <form
                    onSubmit={handleCreateCustomer}
                    className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2"
                  >
                    <div className="text-xs font-bold text-emerald-900">Đăng ký thành viên mới</div>
                    <input
                      type="text"
                      required
                      value={newPhone}
                      onChange={(e) => setNewPhone(e.target.value)}
                      placeholder="Số điện thoại (VD: 0909123456) *"
                      className="w-full px-3 py-1.5 bg-white border border-zinc-300 rounded-lg text-xs"
                    />
                    <input
                      type="text"
                      required
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="Họ và tên *"
                      className="w-full px-3 py-1.5 bg-white border border-zinc-300 rounded-lg text-xs"
                    />
                    <input
                      type="email"
                      value={newEmail}
                      onChange={(e) => setNewEmail(e.target.value)}
                      placeholder="Email (tùy chọn)"
                      className="w-full px-3 py-1.5 bg-white border border-zinc-300 rounded-lg text-xs"
                    />
                    <button
                      type="submit"
                      disabled={isCreating}
                      className="w-full py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                    >
                      {isCreating ? 'Đang lưu...' : 'Lưu thành viên'}
                    </button>
                  </form>
                )}

                <div className="relative">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Tìm theo SĐT hoặc tên khách..."
                    className="w-full pl-8 pr-3 py-2 bg-white border border-zinc-200 rounded-xl text-xs focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
                {isLoading ? (
                  <div className="py-10 flex items-center justify-center text-zinc-400 text-xs gap-2">
                    <Loader2 size={16} className="animate-spin" /> Đang tải...
                  </div>
                ) : customers.length === 0 ? (
                  <div className="py-10 text-center text-zinc-400 text-xs">
                    Chưa có khách hàng nào khớp tìm kiếm.
                  </div>
                ) : (
                  customers.map((c) => {
                    const isSelected = selectedCustomer?.id === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setSelectedCustomer(c)}
                        className={cn(
                          'w-full p-3 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between gap-2',
                          isSelected
                            ? 'bg-blue-50 border-blue-300 shadow-2xs'
                            : 'bg-white border-zinc-200/80 hover:bg-zinc-50',
                        )}
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-sm text-zinc-900 truncate">{c.fullName}</div>
                          <div className="text-xs text-zinc-500 font-mono">{c.phone}</div>
                        </div>
                        <div className="text-right shrink-0">
                          <span
                            className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold text-white"
                            style={{ backgroundColor: c.tierColor || '#0284c7' }}
                          >
                            {c.tierName}
                          </span>
                          <div className="text-xs font-black text-blue-600 mt-0.5">
                            {c.totalPoints} điểm
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Right column: Selected Customer Card + Redeem + History */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {selectedCustomer ? (
                <>
                  {/* Member Card */}
                  <div
                    className="p-5 rounded-2xl text-white shadow-md relative overflow-hidden"
                    style={{
                      background: `linear-gradient(135deg, ${selectedCustomer.tierColor || '#0284c7'}, #18181b)`,
                    }}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <span className="inline-block px-2.5 py-0.5 rounded-full bg-white/20 text-[11px] font-black uppercase tracking-wider">
                          Hạng {selectedCustomer.tierName} • Hệ số ×{selectedCustomer.tierMultiplier}
                        </span>
                        <h3 className="text-xl font-black mt-2">{selectedCustomer.fullName}</h3>
                        <p className="text-xs text-white/80 font-mono mt-0.5">
                          {selectedCustomer.phone}
                          {selectedCustomer.email ? ` • ${selectedCustomer.email}` : ''}
                        </p>
                      </div>
                      <div className="text-right">
                        <div className="text-[11px] text-white/80">Điểm khả dụng</div>
                        <div className="text-3xl font-black">{selectedCustomer.totalPoints}</div>
                        <div className="text-[11px] text-white/80 mt-0.5">
                          Tích lũy {settings?.tierCycleMonths || 12}T: <strong>{selectedCustomer.cyclePoints}</strong>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-white/20 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span>
                        {selectedCustomer.nextTierName
                          ? `Cần thêm ${selectedCustomer.pointsToNextTier} điểm trong chu kỳ để lên hạng ${selectedCustomer.nextTierName}`
                          : 'Đã đạt hạng thẻ cao nhất'}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] bg-black/25 px-2.5 py-1 rounded-full">
                        <Send size={11} />
                        {selectedCustomer.telegramChatId
                          ? `Đã liên kết Telegram${selectedCustomer.telegramUsername ? ` (@${selectedCustomer.telegramUsername})` : ''}`
                          : 'Chưa liên kết Telegram'}
                      </span>
                    </div>
                  </div>

                  {/* Thông tin hồ sơ & Chỉ số hành vi */}
                  <div className="p-4 rounded-2xl border border-zinc-200 bg-zinc-50/70 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase text-zinc-500">
                        Hồ sơ & Thống kê hành vi
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          isEditingProfile ? setIsEditingProfile(false) : handleOpenEditProfile()
                        }
                        className="inline-flex items-center gap-1 text-xs font-bold text-blue-600 hover:text-blue-800 cursor-pointer"
                      >
                        <Pencil size={13} />
                        {isEditingProfile ? 'Đóng' : 'Sửa hồ sơ'}
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-2.5">
                      <div className="p-2.5 rounded-xl bg-white border border-zinc-200">
                        <div className="text-[10px] font-bold uppercase text-zinc-400">Tổng chi tiêu</div>
                        <div className="text-sm font-black text-zinc-900 mt-0.5">
                          {formatCurrency(Number(selectedCustomer.totalSpent || 0))}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-xl bg-white border border-zinc-200">
                        <div className="text-[10px] font-bold uppercase text-zinc-400">Số lần mua</div>
                        <div className="text-sm font-black text-blue-600 mt-0.5">
                          {selectedCustomer.visitCount || 0} đơn
                        </div>
                      </div>
                      <div className="p-2.5 rounded-xl bg-white border border-zinc-200">
                        <div className="text-[10px] font-bold uppercase text-zinc-400">Ghé gần nhất</div>
                        <div className="text-xs font-bold text-zinc-800 mt-1">
                          {selectedCustomer.lastVisitAt
                            ? new Date(selectedCustomer.lastVisitAt).toLocaleDateString('vi-VN')
                            : 'Chưa có'}
                        </div>
                      </div>
                    </div>

                    {isEditingProfile ? (
                      <form onSubmit={handleSaveProfile} className="space-y-2.5 pt-2 border-t border-zinc-200">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-bold text-zinc-600 mb-1">Họ tên *</label>
                            <input
                              type="text"
                              required
                              value={editFullName}
                              onChange={(e) => setEditFullName(e.target.value)}
                              className="w-full px-3 py-1.5 bg-white border border-zinc-300 rounded-lg text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-zinc-600 mb-1">Giới tính (tùy chọn)</label>
                            <select
                              value={editGender}
                              onChange={(e) => setEditGender(e.target.value)}
                              className="w-full px-3 py-1.5 bg-white border border-zinc-300 rounded-lg text-xs"
                            >
                              <option value="">-- Không cung cấp --</option>
                              <option value="Nam">Nam</option>
                              <option value="Nữ">Nữ</option>
                              <option value="Khác">Khác</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-zinc-600 mb-1">Ngày sinh (tùy chọn)</label>
                            <input
                              type="date"
                              value={editBirthday}
                              onChange={(e) => setEditBirthday(e.target.value)}
                              className="w-full px-3 py-1.5 bg-white border border-zinc-300 rounded-lg text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-zinc-600 mb-1">Email (tùy chọn)</label>
                            <input
                              type="email"
                              value={editEmail}
                              onChange={(e) => setEditEmail(e.target.value)}
                              placeholder="email@domain.com"
                              className="w-full px-3 py-1.5 bg-white border border-zinc-300 rounded-lg text-xs"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-zinc-600 mb-1">
                            Ghi chú khẩu vị / dị ứng (hiển thị ngay tại POS khi gọi món)
                          </label>
                          <input
                            type="text"
                            value={editNote}
                            onChange={(e) => setEditNote(e.target.value)}
                            placeholder="VD: Ít đường, dị ứng sữa bò, thích uống nóng..."
                            className="w-full px-3 py-1.5 bg-white border border-zinc-300 rounded-lg text-xs"
                          />
                        </div>
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setIsEditingProfile(false)}
                            className="px-3 py-1.5 rounded-lg border border-zinc-300 text-xs font-bold text-zinc-600 cursor-pointer"
                          >
                            Hủy
                          </button>
                          <button
                            type="submit"
                            disabled={isSavingProfile}
                            className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
                          >
                            {isSavingProfile ? 'Đang lưu...' : 'Lưu hồ sơ'}
                          </button>
                        </div>
                      </form>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-zinc-600 pt-1">
                        <div>
                          <span className="text-zinc-400">Giới tính:</span>{' '}
                          <strong className="text-zinc-800">{selectedCustomer.gender || 'Chưa cập nhật'}</strong>
                        </div>
                        <div>
                          <span className="text-zinc-400">Ngày sinh:</span>{' '}
                          <strong className="text-zinc-800">
                            {selectedCustomer.birthday
                              ? new Date(selectedCustomer.birthday).toLocaleDateString('vi-VN')
                              : 'Chưa cung cấp'}
                          </strong>
                        </div>
                        <div className="sm:col-span-2">
                          <span className="text-zinc-400">Ghi chú khẩu vị:</span>{' '}
                          <strong className="text-amber-700">
                            {selectedCustomer.note || 'Chưa có ghi chú'}
                          </strong>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Redeem Packages */}
                  {settings && settings.redeemPackages.length > 0 && (
                    <div>
                      <h4 className="text-xs font-bold uppercase text-zinc-500 mb-2.5 flex items-center gap-1.5">
                        <Gift size={14} className="text-amber-600" />
                        Đổi điểm lấy Voucher (Trừ điểm FIFO — dùng ngay tại POS)
                      </h4>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        {settings.redeemPackages.map((pkg) => {
                          const canAfford = selectedCustomer.totalPoints >= pkg.pointsCost;
                          return (
                            <div
                              key={pkg.id}
                              className="p-3.5 rounded-xl border border-zinc-200 bg-zinc-50/70 flex flex-col justify-between gap-2.5"
                            >
                              <div>
                                <div className="text-xs font-black text-amber-700">
                                  {pkg.pointsCost} điểm
                                </div>
                                <div className="text-sm font-bold text-zinc-900 mt-0.5">
                                  Giảm {formatCurrency(pkg.discountAmount)}
                                </div>
                                <div className="text-[11px] text-zinc-500 mt-0.5">
                                  Đơn từ {formatCurrency(pkg.minOrderAmount)} • Hạn {pkg.validDays} ngày
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={!canAfford || redeemingPkgId === pkg.id}
                                onClick={() => handleRedeemVoucher(pkg)}
                                className="w-full py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-zinc-200 disabled:text-zinc-500 text-white text-xs font-bold cursor-pointer disabled:cursor-not-allowed transition-colors"
                              >
                                {redeemingPkgId === pkg.id
                                  ? 'Đang đổi...'
                                  : canAfford
                                    ? 'Đổi ngay'
                                    : 'Chưa đủ điểm'}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Point History */}
                  <div>
                    <h4 className="text-xs font-bold uppercase text-zinc-500 mb-2 flex items-center gap-1.5">
                      <History size={14} className="text-blue-600" />
                      Lịch sử tích & đổi điểm ({pointHistory.length})
                    </h4>
                    <div className="border border-zinc-200 rounded-xl divide-y divide-zinc-100 overflow-hidden">
                      {pointHistory.length === 0 ? (
                        <div className="p-6 text-center text-xs text-zinc-400">
                          Chưa có giao dịch điểm nào.
                        </div>
                      ) : (
                        pointHistory.map((tx) => (
                          <div key={tx.id} className="p-3 bg-white flex items-center justify-between gap-3 text-xs">
                            <div className="min-w-0">
                              <div className="font-semibold text-zinc-800">{tx.note || tx.type}</div>
                              <div className="text-[11px] text-zinc-400 mt-0.5">
                                {new Date(tx.createdAt).toLocaleString('vi-VN')}
                                {tx.expiresAt && tx.type === 'EARN'
                                  ? ` • Hết hạn: ${new Date(tx.expiresAt).toLocaleDateString('vi-VN')} (còn ${tx.remainingPoints}đ)`
                                  : ''}
                              </div>
                            </div>
                            <span
                              className={cn(
                                'font-black shrink-0 px-2 py-0.5 rounded-md',
                                tx.points > 0
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-amber-50 text-amber-700',
                              )}
                            >
                              {tx.points > 0 ? `+${tx.points}` : tx.points} điểm
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </>
              ) : (
                <div className="h-full flex items-center justify-center text-zinc-400 text-sm">
                  Chọn một khách hàng ở danh sách bên trái để xem chi tiết
                </div>
              )}
            </div>
          </div>
        ) : (
          /* TAB 2: CẤU HÌNH CHÍNH SÁCH ĐỘNG */
          settings && (
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {/* Quy tắc chung */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 p-4 rounded-2xl bg-zinc-50 border border-zinc-200">
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">
                    VNĐ để tích 1 điểm
                  </label>
                  <input
                    type="number"
                    min={1000}
                    step={1000}
                    value={settings.vndPerPoint}
                    onChange={(e) =>
                      setSettings({ ...settings, vndPerPoint: Number(e.target.value) || 20000 })
                    }
                    className="w-full px-3 py-2 bg-white border border-zinc-300 rounded-xl text-sm font-bold text-blue-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">
                    Chu kỳ xét hạng (Tháng)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={settings.tierCycleMonths}
                    onChange={(e) =>
                      setSettings({ ...settings, tierCycleMonths: Number(e.target.value) || 12 })
                    }
                    className="w-full px-3 py-2 bg-white border border-zinc-300 rounded-xl text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">
                    Hạn dùng điểm (Tháng)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={settings.pointExpiryMonths}
                    onChange={(e) =>
                      setSettings({ ...settings, pointExpiryMonths: Number(e.target.value) || 12 })
                    }
                    className="w-full px-3 py-2 bg-white border border-zinc-300 rounded-xl text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">
                    Hệ số tháng sinh nhật
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={5}
                    step={0.1}
                    value={settings.birthdayMultiplier ?? 2}
                    onChange={(e) =>
                      setSettings({ ...settings, birthdayMultiplier: Number(e.target.value) || 1 })
                    }
                    className="w-full px-3 py-2 bg-white border border-zinc-300 rounded-xl text-sm font-bold text-amber-700"
                    title="Đặt 1.0 để tắt ưu đãi sinh nhật"
                  />
                </div>
              </div>

              {/* Cấu hình Hạng thẻ */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-bold uppercase text-zinc-600">
                    Bảng Hạng thẻ thành viên (Tên, Ngưỡng điểm chu kỳ, Hệ số nhân điểm)
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      setSettings({
                        ...settings,
                        tiers: [
                          ...settings.tiers,
                          {
                            code: `TIER_${settings.tiers.length + 1}`,
                            name: 'Hạng mới',
                            minPoints: 1000,
                            multiplier: 2.0,
                            color: '#0f766e',
                          },
                        ],
                      })
                    }
                    className="inline-flex items-center gap-1 text-xs font-bold text-blue-600 hover:text-blue-800 cursor-pointer"
                  >
                    <Plus size={14} /> Thêm hạng thẻ
                  </button>
                </div>

                <div className="space-y-2">
                  {settings.tiers.map((t, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-xl border border-zinc-200 bg-white grid grid-cols-12 gap-2 items-center"
                    >
                      <input
                        type="text"
                        value={t.code}
                        onChange={(e) => {
                          const next = [...settings.tiers];
                          next[idx] = { ...t, code: e.target.value.toUpperCase() };
                          setSettings({ ...settings, tiers: next });
                        }}
                        placeholder="Mã (GOLD)"
                        className="col-span-2 px-2.5 py-1.5 bg-zinc-50 border border-zinc-300 rounded-lg text-xs font-mono font-bold"
                      />
                      <input
                        type="text"
                        value={t.name}
                        onChange={(e) => {
                          const next = [...settings.tiers];
                          next[idx] = { ...t, name: e.target.value };
                          setSettings({ ...settings, tiers: next });
                        }}
                        placeholder="Tên hiển thị"
                        className="col-span-4 px-2.5 py-1.5 bg-zinc-50 border border-zinc-300 rounded-lg text-xs font-semibold"
                      />
                      <div className="col-span-2 flex items-center gap-1">
                        <input
                          type="number"
                          min={0}
                          disabled={idx === 0}
                          value={t.minPoints}
                          onChange={(e) => {
                            const next = [...settings.tiers];
                            next[idx] = { ...t, minPoints: Number(e.target.value) || 0 };
                            setSettings({ ...settings, tiers: next });
                          }}
                          className="w-full px-2 py-1.5 bg-zinc-50 border border-zinc-300 rounded-lg text-xs font-bold text-right disabled:opacity-50"
                        />
                        <span className="text-[11px] text-zinc-500">đ</span>
                      </div>
                      <div className="col-span-2 flex items-center gap-1">
                        <span className="text-[11px] text-zinc-500">×</span>
                        <input
                          type="number"
                          step="0.1"
                          min="0.1"
                          value={t.multiplier}
                          onChange={(e) => {
                            const next = [...settings.tiers];
                            next[idx] = { ...t, multiplier: Number(e.target.value) || 1 };
                            setSettings({ ...settings, tiers: next });
                          }}
                          className="w-full px-2 py-1.5 bg-zinc-50 border border-zinc-300 rounded-lg text-xs font-bold text-right"
                        />
                      </div>
                      <div className="col-span-2 flex items-center justify-end gap-2">
                        <input
                          type="color"
                          value={t.color || '#0284c7'}
                          onChange={(e) => {
                            const next = [...settings.tiers];
                            next[idx] = { ...t, color: e.target.value };
                            setSettings({ ...settings, tiers: next });
                          }}
                          className="w-7 h-7 rounded cursor-pointer border border-zinc-200"
                        />
                        {settings.tiers.length > 1 && idx > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setSettings({
                                ...settings,
                                tiers: settings.tiers.filter((_, i) => i !== idx),
                              })
                            }
                            className="p-1.5 text-zinc-400 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Cấu hình Gói đổi Voucher */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-bold uppercase text-zinc-600">
                    Gói đổi điểm lấy Voucher khuyến mãi
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      setSettings({
                        ...settings,
                        redeemPackages: [
                          ...settings.redeemPackages,
                          {
                            id: `PACK_${settings.redeemPackages.length + 1}`,
                            label: 'Gói ưu đãi mới',
                            pointsCost: 30,
                            discountAmount: 25000,
                            minOrderAmount: 150000,
                            validDays: 30,
                          },
                        ],
                      })
                    }
                    className="inline-flex items-center gap-1 text-xs font-bold text-blue-600 hover:text-blue-800 cursor-pointer"
                  >
                    <Plus size={14} /> Thêm gói đổi
                  </button>
                </div>

                <div className="space-y-2">
                  {settings.redeemPackages.map((pkg, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-xl border border-zinc-200 bg-white grid grid-cols-12 gap-2 items-center"
                    >
                      <input
                        type="text"
                        value={pkg.label}
                        onChange={(e) => {
                          const next = [...settings.redeemPackages];
                          next[idx] = { ...pkg, label: e.target.value };
                          setSettings({ ...settings, redeemPackages: next });
                        }}
                        placeholder="Mô tả gói"
                        className="col-span-4 px-2.5 py-1.5 bg-zinc-50 border border-zinc-300 rounded-lg text-xs font-semibold"
                      />
                      <div className="col-span-2">
                        <input
                          type="number"
                          min={1}
                          value={pkg.pointsCost}
                          onChange={(e) => {
                            const next = [...settings.redeemPackages];
                            next[idx] = { ...pkg, pointsCost: Number(e.target.value) || 1 };
                            setSettings({ ...settings, redeemPackages: next });
                          }}
                          className="w-full px-2 py-1.5 bg-zinc-50 border border-zinc-300 rounded-lg text-xs font-bold text-right"
                          title="Số điểm cần đổi"
                        />
                        <span className="text-[10px] text-zinc-400 block text-right">điểm</span>
                      </div>
                      <div className="col-span-2">
                        <input
                          type="number"
                          min={1000}
                          step={1000}
                          value={pkg.discountAmount}
                          onChange={(e) => {
                            const next = [...settings.redeemPackages];
                            next[idx] = { ...pkg, discountAmount: Number(e.target.value) || 1000 };
                            setSettings({ ...settings, redeemPackages: next });
                          }}
                          className="w-full px-2 py-1.5 bg-zinc-50 border border-zinc-300 rounded-lg text-xs font-bold text-right text-emerald-700"
                          title="Số tiền giảm (VNĐ)"
                        />
                        <span className="text-[10px] text-zinc-400 block text-right">giảm (đ)</span>
                      </div>
                      <div className="col-span-2">
                        <input
                          type="number"
                          min={0}
                          step={10000}
                          value={pkg.minOrderAmount}
                          onChange={(e) => {
                            const next = [...settings.redeemPackages];
                            next[idx] = { ...pkg, minOrderAmount: Number(e.target.value) || 0 };
                            setSettings({ ...settings, redeemPackages: next });
                          }}
                          className="w-full px-2 py-1.5 bg-zinc-50 border border-zinc-300 rounded-lg text-xs font-bold text-right"
                          title="Đơn tối thiểu (VNĐ)"
                        />
                        <span className="text-[10px] text-zinc-400 block text-right">đơn từ (đ)</span>
                      </div>
                      <div className="col-span-2 flex items-center justify-end gap-1.5">
                        <div className="w-16">
                          <input
                            type="number"
                            min={1}
                            value={pkg.validDays}
                            onChange={(e) => {
                              const next = [...settings.redeemPackages];
                              next[idx] = { ...pkg, validDays: Number(e.target.value) || 30 };
                              setSettings({ ...settings, redeemPackages: next });
                            }}
                            className="w-full px-1.5 py-1.5 bg-zinc-50 border border-zinc-300 rounded-lg text-xs font-bold text-right"
                            title="Hạn voucher (ngày)"
                          />
                          <span className="text-[10px] text-zinc-400 block text-right">ngày</span>
                        </div>
                        {settings.redeemPackages.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setSettings({
                                ...settings,
                                redeemPackages: settings.redeemPackages.filter((_, i) => i !== idx),
                              })
                            }
                            className="p-1.5 text-zinc-400 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-3 border-t border-zinc-200 flex justify-end">
                <button
                  type="button"
                  disabled={isSavingPolicy}
                  onClick={handleSavePolicy}
                  className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-bold inline-flex items-center gap-2 shadow-md cursor-pointer"
                >
                  <Save size={16} />
                  {isSavingPolicy ? 'Đang lưu & tính lại hạng...' : 'Lưu chính sách tích điểm'}
                </button>
              </div>
            </div>
          )
        )}
      </div>

      {/* Sub-modal Xác nhận đổi điểm lấy Voucher */}
      {pendingRedeemPkg && selectedCustomer && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 backdrop-blur-xs p-4 animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl w-full max-w-md overflow-hidden shadow-2xl border border-zinc-200 animate-in zoom-in-95 duration-150">
            <div className="px-5 py-4 bg-gradient-to-r from-amber-500 to-orange-500 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center">
                  <Gift size={18} />
                </div>
                <div>
                  <h3 className="font-extrabold text-sm">Xác nhận Quy đổi Điểm thưởng</h3>
                  <p className="text-[11px] text-amber-50">
                    Trừ điểm tự động theo lô gần hết hạn (FIFO)
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={Boolean(redeemingPkgId)}
                onClick={() => setPendingRedeemPkg(null)}
                className="p-1 rounded-full hover:bg-white/20 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="p-3.5 rounded-xl bg-zinc-50 border border-zinc-200 space-y-2 text-xs">
                <div className="flex justify-between items-center">
                  <span className="text-zinc-500">Hội viên</span>
                  <span className="font-bold text-zinc-900">
                    {selectedCustomer.fullName} ({selectedCustomer.phone})
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-zinc-500">Gói ưu đãi</span>
                  <span className="font-bold text-amber-700">{pendingRedeemPkg.label}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-zinc-500">Điều kiện áp dụng</span>
                  <span className="font-semibold text-zinc-700">
                    Đơn từ {formatCurrency(pendingRedeemPkg.minOrderAmount)} • Hạn {pendingRedeemPkg.validDays} ngày
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-2.5 rounded-xl bg-zinc-50 border border-zinc-200">
                  <div className="text-[10px] font-semibold uppercase text-zinc-500">Điểm hiện có</div>
                  <div className="text-sm font-black text-zinc-900 mt-0.5">
                    {selectedCustomer.totalPoints}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200">
                  <div className="text-[10px] font-semibold uppercase text-amber-700">Điểm quy đổi</div>
                  <div className="text-sm font-black text-amber-700 mt-0.5">
                    −{pendingRedeemPkg.pointsCost}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
                  <div className="text-[10px] font-semibold uppercase text-emerald-700">Còn lại</div>
                  <div className="text-sm font-black text-emerald-700 mt-0.5">
                    {Math.max(0, selectedCustomer.totalPoints - pendingRedeemPkg.pointsCost)}
                  </div>
                </div>
              </div>

              <p className="text-[11px] text-zinc-500 leading-relaxed">
                Mã Voucher cá nhân phát hành chỉ áp dụng <strong>01 lần</strong> cho đúng số điện thoại{' '}
                <strong>{selectedCustomer.phone}</strong> và hiển thị tự động khi thu ngân tra cứu hội viên tại quầy POS.
              </p>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={Boolean(redeemingPkgId)}
                  onClick={() => setPendingRedeemPkg(null)}
                  className="px-4 py-2 rounded-xl bg-zinc-100 hover:bg-zinc-200 text-zinc-700 text-xs font-bold cursor-pointer"
                >
                  Hủy bỏ
                </button>
                <button
                  type="button"
                  disabled={Boolean(redeemingPkgId)}
                  onClick={handleConfirmRedeemVoucher}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  {redeemingPkgId ? (
                    <>
                      <Loader2 size={14} className="animate-spin" />
                      <span>Đang phát hành...</span>
                    </>
                  ) : (
                    <>
                      <Gift size={14} />
                      <span>Xác nhận Đổi Voucher</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Sub-modal Kết quả phát hành Voucher thành công */}
      {redeemResult && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 backdrop-blur-xs p-4 animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl w-full max-w-md overflow-hidden shadow-2xl border border-emerald-200 animate-in zoom-in-95 duration-150">
            <div className="p-6 text-center space-y-4">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center">
                <Sparkles size={28} />
              </div>

              <div>
                <h3 className="text-lg font-extrabold text-zinc-900">
                  Phát hành Voucher Thành Công
                </h3>
                <p className="text-xs text-zinc-500 mt-1">
                  Hội viên <strong className="text-zinc-800">{redeemResult.customerName}</strong> ({redeemResult.customerPhone})
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-gradient-to-br from-blue-50 via-indigo-50 to-violet-50 border-2 border-dashed border-blue-300 space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-blue-700 flex items-center justify-center gap-1">
                  <Ticket size={13} /> Mã ưu đãi cá nhân (Dùng 1 lần)
                </div>
                <div className="text-2xl font-black tracking-widest text-zinc-900 font-mono">
                  {redeemResult.voucherCode}
                </div>
                <div className="text-xs font-bold text-blue-800">
                  Giảm {formatCurrency(redeemResult.discountAmount)} • Đơn từ{' '}
                  {formatCurrency(redeemResult.minOrderAmount)}
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyRedeemedCode(redeemResult.voucherCode)}
                  className={cn(
                    'mt-1 px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer',
                    copiedVoucherCode
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white hover:bg-blue-600 text-blue-700 hover:text-white border border-blue-200',
                  )}
                >
                  {copiedVoucherCode ? (
                    <>
                      <Check size={13} /> Đã sao chép mã
                    </>
                  ) : (
                    <>
                      <Copy size={13} /> Sao chép mã Voucher
                    </>
                  )}
                </button>
              </div>

              <div className="p-3 rounded-xl bg-zinc-50 border border-zinc-200 text-xs space-y-1.5 text-left">
                <div className="flex justify-between">
                  <span className="text-zinc-500">Điểm đã trừ (FIFO):</span>
                  <span className="font-bold text-amber-700">−{redeemResult.pointsDeducted} điểm</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">Điểm khả dụng còn lại:</span>
                  <span className="font-bold text-emerald-700">{redeemResult.remainingPoints} điểm</span>
                </div>
                {redeemResult.expiresAt && (
                  <div className="flex justify-between">
                    <span className="text-zinc-500">Hạn sử dụng:</span>
                    <span className="font-semibold text-zinc-800">
                      {new Date(redeemResult.expiresAt).toLocaleDateString('vi-VN', {
                        timeZone: 'Asia/Ho_Chi_Minh',
                      })}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-1.5 text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2 text-left">
                <div className="flex items-center gap-1.5 font-semibold">
                  <CheckCircle2 size={13} className="text-emerald-600 shrink-0" />
                  <span>Đã kích hoạt — thu ngân có thể áp dụng 1-chạm ngay tại quầy POS.</span>
                </div>
                {redeemResult.hasTelegram && (
                  <div className="flex items-center gap-1.5 font-semibold text-sky-800">
                    <Send size={13} className="text-sky-600 shrink-0" />
                    <span>Đã đồng bộ gửi mã Voucher trực tiếp qua Telegram hội viên.</span>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setRedeemResult(null)}
                className="w-full py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-bold cursor-pointer"
              >
                Hoàn tất
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
