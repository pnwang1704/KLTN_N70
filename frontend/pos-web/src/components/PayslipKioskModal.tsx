import React, { useState, useEffect, useCallback, useRef } from 'react';
import { X, ShieldCheck, Lock, Printer, LogOut, Clock, KeyRound } from 'lucide-react';
import api from '../lib/axios';
import { formatCurrency, cn } from '../lib/utils';

interface PayslipKioskModalProps {
  isOpen: boolean;
  onClose: () => void;
  branchId?: string;
}

const AUTO_LOGOUT_SECONDS = 45;

export const PayslipKioskModal: React.FC<PayslipKioskModalProps> = ({
  isOpen,
  onClose,
  branchId,
}) => {
  const [employeeCode, setEmployeeCode] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [sessionData, setSessionData] = useState<{
    employee: any;
    payslips: any[];
    kioskToken?: string;
  } | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(AUTO_LOGOUT_SECONDS);
  const timerRef = useRef<number | null>(null);

  const clearSession = useCallback(() => {
    setSessionData(null);
    setPinCode('');
    setErrorMsg(null);
    setSecondsLeft(AUTO_LOGOUT_SECONDS);
  }, []);

  const resetInactivityTimer = useCallback(() => {
    setSecondsLeft(AUTO_LOGOUT_SECONDS);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      clearSession();
      setEmployeeCode('');
      return;
    }
  }, [isOpen, clearSession]);

  // Bảo mật Kiosk: Tự động đăng xuất sau 45 giây không thao tác
  useEffect(() => {
    if (!isOpen || !sessionData) return;

    timerRef.current = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearSession();
          return AUTO_LOGOUT_SECONDS;
        }
        return prev - 1;
      });
    }, 1000);

    const events = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll'];
    events.forEach((ev) => window.addEventListener(ev, resetInactivityTimer, { passive: true }));

    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      events.forEach((ev) => window.removeEventListener(ev, resetInactivityTimer));
    };
  }, [isOpen, sessionData, clearSession, resetInactivityTimer]);

  if (!isOpen) return null;

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!employeeCode.trim() || !pinCode.trim()) return;
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res = await api.post('/payroll/kiosk/lookup', {
        employeeCode: employeeCode.trim().toUpperCase(),
        pinCode: pinCode.trim(),
        branchId,
      });
      setSessionData(res.data);
      setSecondsLeft(AUTO_LOGOUT_SECONDS);
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.message || 'Mã nhân viên hoặc mã PIN không đúng.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleDownloadPdf = async (itemId: string, format: 'a5' | 'thermal') => {
    resetInactivityTimer();
    try {
      const tokenParam = sessionData?.kioskToken
        ? `&kioskToken=${encodeURIComponent(sessionData.kioskToken)}`
        : '';
      const res = await api.get(`/payroll/items/${itemId}/export/pdf?format=${format}${tokenParam}`, {
        responseType: 'blob',
      });
      const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
      window.open(url, '_blank');
    } catch {
      setErrorMsg('Phiên tra cứu đã hết hạn hoặc không thể mở phiếu lương PDF.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <div className="bg-white rounded-3xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-indigo-700 to-blue-600 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <ShieldCheck size={22} />
            <div>
              <h2 className="text-base font-extrabold">Cổng Tra cứu Phiếu lương (Kiosk)</h2>
              <p className="text-[11px] text-indigo-100">
                Bảo mật riêng tư • Tự động đăng xuất sau {AUTO_LOGOUT_SECONDS}s không thao tác
              </p>
            </div>
          </div>
          <button
            onClick={() => {
              clearSession();
              onClose();
            }}
            className="p-1.5 rounded-full bg-white/15 hover:bg-white/25 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-6 overflow-y-auto flex-1">
          {!sessionData ? (
            <form onSubmit={handleLookup} className="space-y-4">
              <div className="p-3.5 rounded-2xl bg-indigo-50 border border-indigo-100 text-xs text-indigo-900 flex items-start gap-2.5">
                <Lock size={16} className="text-indigo-600 shrink-0 mt-0.5" />
                <div>
                  Nhập <b>Mã nhân viên</b> (VD: <code>NV01</code>) và <b>Mã PIN</b> cá nhân để xem phiếu lương. Nhập sai quá 5 lần sẽ tạm khóa 15 phút.
                </div>
              </div>

              {errorMsg && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
                  ⚠️ {errorMsg}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-zinc-700 mb-1.5">Mã nhân viên</label>
                <input
                  type="text"
                  autoFocus
                  value={employeeCode}
                  onChange={(e) => setEmployeeCode(e.target.value.toUpperCase())}
                  placeholder="VD: NV01"
                  className="w-full px-4 py-3 border border-zinc-200 rounded-xl text-sm font-bold uppercase focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-700 mb-1.5">Mã PIN bảo mật</label>
                <input
                  type="password"
                  inputMode="numeric"
                  value={pinCode}
                  onChange={(e) => setPinCode(e.target.value)}
                  placeholder="••••"
                  className="w-full px-4 py-3 border border-zinc-200 rounded-xl text-sm font-bold tracking-widest focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <button
                type="submit"
                disabled={isLoading || !employeeCode.trim() || !pinCode.trim()}
                className="w-full py-3.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-sm flex items-center justify-center gap-2 shadow-md disabled:opacity-50 cursor-pointer"
              >
                <KeyRound size={16} /> {isLoading ? 'Đang xác thực...' : 'Xem phiếu lương của tôi'}
              </button>
            </form>
          ) : (
            <div className="space-y-4">
              {/* Auto-logout countdown & profile bar */}
              <div className="flex items-center justify-between bg-zinc-50 border border-zinc-200 rounded-2xl p-3.5">
                <div>
                  <div className="font-extrabold text-zinc-900 text-sm">
                    {sessionData.employee.fullName} ({sessionData.employee.employeeCode})
                  </div>
                  <div className="text-[11px] text-zinc-500">
                    {sessionData.employee.role} •{' '}
                    {sessionData.employee.salaryType === 'MONTHLY' ? 'Full-time' : 'Part-time'}
                    {sessionData.employee.bankAccountMasked &&
                      ` • STK: ${sessionData.employee.bankName ? sessionData.employee.bankName + ' ' : ''}${sessionData.employee.bankAccountMasked}`}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={cn(
                      'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-extrabold',
                      secondsLeft <= 10 ? 'bg-red-100 text-red-700 animate-pulse' : 'bg-indigo-100 text-indigo-700',
                    )}
                  >
                    <Clock size={12} /> {secondsLeft}s
                  </span>
                  <button
                    onClick={clearSession}
                    className="p-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 cursor-pointer"
                    title="Đăng xuất ngay"
                  >
                    <LogOut size={15} />
                  </button>
                </div>
              </div>

              {sessionData.payslips.length === 0 ? (
                <div className="text-center py-10 text-zinc-500 text-sm">
                  Chưa có phiếu lương nào được khởi tạo cho bạn.
                </div>
              ) : (
                <div className="space-y-3">
                  {sessionData.payslips.map((p) => {
                    const it = p.item;
                    return (
                      <div key={it.id} className="border border-zinc-200 rounded-2xl p-4 space-y-2.5 bg-white shadow-2xs">
                        <div className="flex items-center justify-between">
                          <div className="font-extrabold text-zinc-900">
                            Kỳ lương Tháng {p.month}/{p.year}
                          </div>
                          <span
                            className={cn(
                              'px-2.5 py-0.5 rounded-full text-[10px] font-extrabold',
                              p.status === 'PAID'
                                ? 'bg-emerald-100 text-emerald-800'
                                : p.status === 'CONFIRMED'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-blue-100 text-blue-800',
                            )}
                          >
                            {p.status === 'PAID'
                              ? 'Đã trả lương'
                              : p.status === 'CONFIRMED'
                              ? 'Đã chốt'
                              : 'Tạm tính'}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-y-1 text-xs text-zinc-600 pt-1 border-t border-zinc-100">
                          <span>Công / Tổng giờ:</span>
                          <span className="text-right font-semibold text-zinc-900">
                            {it.workDays} công • {it.totalWorkingHours}h
                          </span>
                          <span>OT được duyệt:</span>
                          <span className="text-right font-semibold text-blue-700">{it.approvedOtHours}h</span>
                          <span>Lương chính + OT:</span>
                          <span className="text-right font-semibold text-zinc-900">
                            {formatCurrency(Number(it.basePay) + Number(it.otPay))}
                          </span>
                          {Number(it.holidayPay || 0) > 0 && (
                            <>
                              <span>Phụ trội Ngày lễ ({Number(it.holidayHours || 0)}h):</span>
                              <span className="text-right font-semibold text-rose-700">
                                +{formatCurrency(it.holidayPay)}
                              </span>
                            </>
                          )}
                          <span>Phụ cấp & Thưởng:</span>
                          <span className="text-right font-semibold text-emerald-700">
                            +{formatCurrency(Number(it.allowance) + Number(it.attendanceBonus) + Number(it.manualBonus))}
                          </span>
                          <span>Phạt / Khấu trừ / Ứng:</span>
                          <span className="text-right font-semibold text-red-600">
                            -{formatCurrency(Number(it.latePenalty) + Number(it.manualDeduction) + Number(it.advanceAmount))}
                          </span>
                        </div>

                        <div className="flex items-center justify-between pt-2 border-t border-zinc-200">
                          <div>
                            <span className="text-[10px] uppercase font-bold text-zinc-500 block">Thực lãnh</span>
                            <span className="text-lg font-black text-emerald-700">{formatCurrency(it.netSalary)}</span>
                          </div>
                          <div className="flex gap-1.5">
                            <button
                              onClick={() => handleDownloadPdf(it.id, 'a5')}
                              className="px-3 py-1.5 rounded-xl bg-zinc-100 hover:bg-zinc-200 text-zinc-800 font-bold text-xs flex items-center gap-1 cursor-pointer"
                            >
                              <Printer size={13} /> PDF A5
                            </button>
                            <button
                              onClick={() => handleDownloadPdf(it.id, 'thermal')}
                              className="px-3 py-1.5 rounded-xl bg-zinc-100 hover:bg-zinc-200 text-zinc-800 font-bold text-xs cursor-pointer"
                            >
                              In 80mm
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
