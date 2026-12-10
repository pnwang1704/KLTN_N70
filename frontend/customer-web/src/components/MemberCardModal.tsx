import React, { useState, useEffect } from 'react';
import { X, Award, Gift, Send, Copy, Check, UserPlus, Loader2 } from 'lucide-react';
import api from '../lib/axios';
import { formatCurrency } from '../lib/utils';

interface MemberCardModalProps {
  onClose: () => void;
}

export const MemberCardModal: React.FC<MemberCardModalProps> = ({ onClose }) => {
  const [phoneInput, setPhoneInput] = useState(
    () => localStorage.getItem('customer_loyalty_phone') || '',
  );
  const [customer, setCustomer] = useState<any | null>(null);
  const [settings, setSettings] = useState<any | null>(null);
  const [telegramInfo, setTelegramInfo] = useState<{
    enabled: boolean;
    username: string | null;
    url: string | null;
  } | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showRegister, setShowRegister] = useState(false);
  const [fullNameInput, setFullNameInput] = useState('');
  const [redeemedVoucher, setRedeemedVoucher] = useState<any | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [redeemingId, setRedeemingId] = useState<string | null>(null);

  useEffect(() => {
    Promise.allSettled([
      api.get('/customers/loyalty-settings'),
      api.get('/customers/telegram-info'),
    ]).then(([setRes, tgRes]) => {
      if (setRes.status === 'fulfilled') setSettings(setRes.value.data);
      if (tgRes.status === 'fulfilled') setTelegramInfo(tgRes.value.data);
    });
  }, []);

  const handleLookup = async (overridePhone?: string) => {
    const digits = (overridePhone ?? phoneInput).replace(/[^\d]/g, '').trim();
    if (!digits || digits.length < 9) {
      setErrorMsg('Vui lòng nhập số điện thoại hợp lệ (9–11 chữ số).');
      return;
    }
    setIsLoading(true);
    setErrorMsg(null);
    setShowRegister(false);
    setRedeemedVoucher(null);
    try {
      const res = await api.get(`/customers/lookup?phone=${encodeURIComponent(digits)}`);
      if (res.data && res.data.id) {
        setCustomer(res.data);
        localStorage.setItem('customer_loyalty_phone', res.data.phone);
      } else {
        setCustomer(null);
        setShowRegister(true);
      }
    } catch {
      setCustomer(null);
      setShowRegister(true);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    const saved = localStorage.getItem('customer_loyalty_phone');
    if (saved) {
      handleLookup(saved);
    }
  }, []);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    const digits = phoneInput.replace(/[^\d]/g, '').trim();
    if (!digits || !fullNameInput.trim()) return;
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res = await api.post('/customers', {
        phone: digits,
        fullName: fullNameInput.trim(),
      });
      setCustomer(res.data);
      setShowRegister(false);
      setFullNameInput('');
      localStorage.setItem('customer_loyalty_phone', res.data.phone);
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.message || 'Đăng ký thành viên thất bại.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleRedeem = async (pkg: any) => {
    if (!customer) return;
    setRedeemingId(pkg.id);
    setErrorMsg(null);
    try {
      const res = await api.post(`/customers/${customer.id}/redeem`, {
        packageId: pkg.id,
      });
      setCustomer(res.data.customer);
      setRedeemedVoucher(res.data.voucher);
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.message || 'Không thể đổi voucher.');
    } finally {
      setRedeemingId(null);
    }
  };

  const handleCopyCode = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4 animate-in fade-in duration-150">
      <div className="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-md max-h-[88vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 bg-zinc-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <Award size={20} className="text-amber-400" />
            <h2 className="font-bold text-base">Thẻ Thành Viên & Tích Điểm</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full text-zinc-400 hover:text-white hover:bg-zinc-800 cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Phone lookup */}
          <div className="flex gap-2">
            <input
              type="tel"
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleLookup();
                }
              }}
              placeholder="Nhập số điện thoại của bạn..."
              className="flex-1 px-3.5 py-2.5 bg-zinc-100 border border-zinc-200 rounded-xl text-sm font-semibold focus:outline-none focus:border-orange-500"
            />
            <button
              type="button"
              disabled={isLoading}
              onClick={() => handleLookup()}
              className="px-4 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white text-xs font-bold shrink-0 cursor-pointer"
            >
              {isLoading ? <Loader2 size={16} className="animate-spin" /> : 'Tra cứu'}
            </button>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
              {errorMsg}
            </div>
          )}

          {showRegister && (
            <form
              onSubmit={handleRegister}
              className="p-4 rounded-2xl bg-orange-50 border border-orange-200 space-y-2.5"
            >
              <div className="text-xs font-bold text-orange-900">
                SĐT chưa đăng ký — Tạo thẻ thành viên miễn phí ngay:
              </div>
              <input
                type="text"
                required
                value={fullNameInput}
                onChange={(e) => setFullNameInput(e.target.value)}
                placeholder="Nhập họ tên của bạn *"
                className="w-full px-3 py-2 bg-white border border-orange-300 rounded-xl text-xs"
              />
              <button
                type="submit"
                disabled={isLoading}
                className="w-full py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <UserPlus size={14} /> Đăng ký thành viên
              </button>
            </form>
          )}

          {customer && (
            <>
              {/* Member Card */}
              <div
                className="p-5 rounded-2xl text-white shadow-lg"
                style={{
                  background: `linear-gradient(135deg, ${customer.tierColor || '#ea580c'}, #18181b)`,
                }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="inline-block px-2.5 py-0.5 rounded-full bg-white/20 text-[10px] font-black uppercase tracking-wider">
                      Hạng {customer.tierName} • ×{customer.tierMultiplier}
                    </span>
                    <div className="text-lg font-black mt-2">{customer.fullName}</div>
                    <div className="text-xs text-white/80 font-mono">{customer.phone}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-[11px] text-white/80">Điểm khả dụng</div>
                    <div className="text-3xl font-black">{customer.totalPoints}</div>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-white/20 text-xs space-y-1">
                  <div>
                    Tích lũy {settings?.tierCycleMonths || 12} tháng gần nhất:{' '}
                    <strong>{customer.cyclePoints} điểm</strong>
                  </div>
                  <div className="text-white/85">
                    Tổng chi tiêu: <strong>{formatCurrency(Number(customer.totalSpent || 0))}</strong> •{' '}
                    <strong>{customer.visitCount || 0}</strong> lần mua
                  </div>
                  {customer.birthday && (
                    <div className="text-white/85">
                      Ngày sinh: <strong>{new Date(customer.birthday).toLocaleDateString('vi-VN')}</strong>
                    </div>
                  )}
                  {customer.nextTierName ? (
                    <div className="text-white/90">
                      Còn <strong>{customer.pointsToNextTier} điểm</strong> để lên hạng{' '}
                      <strong>{customer.nextTierName}</strong>
                    </div>
                  ) : (
                    <div className="text-amber-300 font-bold">Bạn đang ở hạng thẻ cao nhất!</div>
                  )}
                </div>
              </div>

              {/* Telegram Bot CTA */}
              {telegramInfo?.url && (
                <a
                  href={telegramInfo.url}
                  target="_blank"
                  rel="noreferrer"
                  className="w-full p-3 rounded-2xl bg-sky-50 border border-sky-200 flex items-center justify-between gap-3 text-sky-900 hover:bg-sky-100 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-sky-500 text-white flex items-center justify-center shrink-0">
                      <Send size={15} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold">Xem điểm & nhận thông báo trên Telegram</div>
                      <div className="text-[11px] text-sky-700 truncate">
                        Mở @{telegramInfo.username} và nhắn SĐT {customer.phone}
                      </div>
                    </div>
                  </div>
                  <span className="text-xs font-black text-sky-600 shrink-0">Mở →</span>
                </a>
              )}

              {/* Newly Redeemed Voucher */}
              {redeemedVoucher && (
                <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-300 space-y-1.5">
                  <div className="text-xs font-bold text-emerald-900">
                    🎉 Đổi Voucher thành công! Đưa mã này cho thu ngân:
                  </div>
                  <div className="flex items-center justify-between gap-2 bg-white px-3 py-2 rounded-xl border border-emerald-200">
                    <span className="font-mono font-black text-sm text-emerald-700">
                      {redeemedVoucher.code}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyCode(redeemedVoucher.code)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold cursor-pointer"
                    >
                      {copiedCode ? <Check size={12} /> : <Copy size={12} />}
                      {copiedCode ? 'Đã copy' : 'Copy mã'}
                    </button>
                  </div>
                </div>
              )}

              {/* Redeem Packages */}
              {settings?.redeemPackages?.length > 0 && (
                <div>
                  <div className="text-xs font-bold uppercase text-zinc-500 mb-2 flex items-center gap-1.5">
                    <Gift size={14} className="text-orange-600" />
                    Đổi điểm lấy Voucher
                  </div>
                  <div className="space-y-2">
                    {settings.redeemPackages.map((pkg: any) => {
                      const canAfford = customer.totalPoints >= pkg.pointsCost;
                      return (
                        <div
                          key={pkg.id}
                          className="p-3 rounded-xl border border-zinc-200 bg-zinc-50 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-black text-orange-600">
                              {pkg.pointsCost} điểm → Giảm {formatCurrency(pkg.discountAmount)}
                            </div>
                            <div className="text-[11px] text-zinc-500">
                              Đơn từ {formatCurrency(pkg.minOrderAmount)} • Hạn {pkg.validDays} ngày
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={!canAfford || redeemingId === pkg.id}
                            onClick={() => handleRedeem(pkg)}
                            className="px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 disabled:bg-zinc-200 disabled:text-zinc-500 text-white text-xs font-bold shrink-0 cursor-pointer disabled:cursor-not-allowed"
                          >
                            {redeemingId === pkg.id ? '...' : 'Đổi'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
