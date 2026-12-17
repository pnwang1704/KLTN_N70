import React, { useState, useEffect, useCallback } from 'react';
import {
  X,
  Calculator,
  AlertTriangle,
  Lock,
  CheckCircle2,
  FileSpreadsheet,
  Printer,
  Settings,
  Users,
  RefreshCw,
  Save,
  DollarSign,
  Edit3,
  Clock,
  Unlock,
  Calendar,
  Plus,
  Ban,
  Send,
} from 'lucide-react';
import api from '../lib/axios';
import { formatCurrency, cn } from '../lib/utils';
import type { BranchItem } from './BranchManagement';

interface PayrollManagementModalProps {
  isOpen: boolean;
  onClose: () => void;
  branchId: string;
  branches?: BranchItem[];
  user?: any;
}

export const PayrollManagementModal: React.FC<PayrollManagementModalProps> = ({
  isOpen,
  onClose,
  branchId,
  branches = [],
  user,
}) => {
  const [activeTab, setActiveTab] = useState<'PAYROLL' | 'EMPLOYEES' | 'SETTINGS'>('PAYROLL');
  const [selectedBranchId, setSelectedBranchId] = useState<string>(() =>
    branchId && branchId.toUpperCase() !== 'ALL' ? branchId : branches[0]?.id || '1',
  );
  const [month, setMonth] = useState<number>(() => new Date().getMonth() + 1);
  const [year, setYear] = useState<number>(() => new Date().getFullYear());

  const [period, setPeriod] = useState<any | null>(null);
  const [items, setItems] = useState<any[]>([]);
  const [anomalies, setAnomalies] = useState<any[]>([]);
  const [periodsHistory, setPeriodsHistory] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isActionLoading, setIsActionLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [confirmWarnings, setConfirmWarnings] = useState<string[]>([]);

  // Mở lại kỳ lương CONFIRMED -> DRAFT (chỉ ADMIN)
  const [showReopenModal, setShowReopenModal] = useState(false);
  const [reopenReason, setReopenReason] = useState('');

  // Thêm ngày lễ mới trong Tab Chính sách
  const [newHolidayDate, setNewHolidayDate] = useState('');

  // Chỉnh sửa từng phiếu lương ở DRAFT
  const [editingItem, setEditingItem] = useState<any | null>(null);
  const [editForm, setEditForm] = useState({
    approvedOtHours: 0,
    allowance: 0,
    manualBonus: 0,
    manualDeduction: 0,
    advanceAmount: 0,
    note: '',
  });

  // Sửa chấm công bất thường ngay tại màn hình DRAFT (cho phép sửa cả Check-in & Check-out)
  const [fixingAnomaly, setFixingAnomaly] = useState<any | null>(null);
  const [fixCheckInTime, setFixCheckInTime] = useState<string>('');
  const [fixCheckOutTime, setFixCheckOutTime] = useState<string>('');
  const [fixStatus, setFixStatus] = useState<string>('ON_TIME');

  // Từ chối / Không duyệt bản ghi chấm công bất thường
  const [rejectingAnomaly, setRejectingAnomaly] = useState<any | null>(null);
  const [rejectReason, setRejectReason] = useState<string>('');
  const [isNotifyingTelegram, setIsNotifyingTelegram] = useState<boolean>(false);

  // Tab 2: Danh sách nhân viên & cấu hình lương
  const [employees, setEmployees] = useState<any[]>([]);
  const [editingEmp, setEditingEmp] = useState<any | null>(null);
  const [empSalaryForm, setEmpSalaryForm] = useState({
    salaryType: 'HOURLY',
    hourlyRate: 28000,
    monthlySalary: 7500000,
    defaultAllowance: 300000,
    bankName: '',
    bankAccount: '',
  });

  // Tab 3: Chính sách lương động
  const [settings, setSettings] = useState<any | null>(null);
  const [isSavingSettings, setIsSavingSettings] = useState(false);

  const isAdmin = user?.role === 'ADMIN';
  const canSwitchBranch = isAdmin || !user?.branchId;

  useEffect(() => {
    if (branchId && branchId.toUpperCase() !== 'ALL') {
      setSelectedBranchId(branchId);
    } else if (branches.length > 0 && (!selectedBranchId || selectedBranchId.toUpperCase() === 'ALL')) {
      setSelectedBranchId(String(branches[0].id));
    }
  }, [branchId, branches, selectedBranchId]);

  const loadPeriodsHistory = useCallback(async () => {
    try {
      const res = await api.get(`/payroll/periods?branchId=${selectedBranchId}&year=${year}`);
      const list = Array.isArray(res.data) ? res.data : [];
      setPeriodsHistory(list);
      const matched = list.find((p: any) => Number(p.month) === month && Number(p.year) === year);
      if (matched) {
        const detailRes = await api.get(`/payroll/periods/${matched.id}`);
        setPeriod(detailRes.data.period);
        setItems(detailRes.data.items || []);
        setAnomalies(detailRes.data.anomalies || []);
      } else {
        setPeriod(null);
        setItems([]);
        setAnomalies([]);
      }
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.response?.data?.message || 'Không thể tải dữ liệu bảng lương.' });
    }
  }, [selectedBranchId, month, year]);

  const loadEmployees = useCallback(async () => {
    try {
      const res = await api.get(`/employees?branchId=${selectedBranchId}`);
      setEmployees(Array.isArray(res.data) ? res.data : []);
    } catch {}
  }, [selectedBranchId]);

  const loadSettings = useCallback(async () => {
    try {
      const res = await api.get('/payroll/settings');
      setSettings(res.data);
    } catch {}
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setFeedback(null);
    setIsLoading(true);
    Promise.allSettled([loadPeriodsHistory(), loadEmployees(), loadSettings()]).finally(() =>
      setIsLoading(false),
    );
  }, [isOpen, loadPeriodsHistory, loadEmployees, loadSettings]);

  if (!isOpen) return null;

  const handleGenerate = async () => {
    setIsActionLoading(true);
    setFeedback(null);
    try {
      const res = await api.post('/payroll/periods/generate', {
        branchId: selectedBranchId,
        month,
        year,
      });
      setPeriod(res.data.period);
      setItems(res.data.items || []);
      setAnomalies(res.data.anomalies || []);
      setFeedback({
        type: 'success',
        text: `Đã tính bảng lương Tháng ${month}/${year} (${res.data.items?.length || 0} nhân viên).`,
      });
      loadPeriodsHistory();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.response?.data?.message || 'Không thể tính bảng lương.',
      });
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleConfirm = async () => {
    if (!period) return;
    setIsActionLoading(true);
    setFeedback(null);
    setConfirmWarnings([]);
    try {
      const res = await api.post(`/payroll/periods/${period.id}/confirm`, {});
      const warns = Array.isArray(res.data?.warnings) ? res.data.warnings : [];
      setConfirmWarnings(warns);
      setFeedback({
        type: 'success',
        text: `Đã CHỐT (CONFIRMED) kỳ lương Tháng ${period.month}/${period.year}. Toàn bộ Snapshot & bảng công tháng này đã được khóa cứng!`,
      });
      await loadPeriodsHistory();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.response?.data?.message || 'Không thể chốt kỳ lương.',
      });
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleReopenPeriod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!period || !reopenReason.trim()) return;
    setIsActionLoading(true);
    setFeedback(null);
    setConfirmWarnings([]);
    try {
      await api.post(`/payroll/periods/${period.id}/reopen`, {
        reason: reopenReason.trim(),
      });
      setShowReopenModal(false);
      setReopenReason('');
      setFeedback({
        type: 'success',
        text: `Đã mở lại kỳ lương Tháng ${period.month}/${period.year} về trạng thái DRAFT. Bạn có thể sửa chấm công và bấm "Tính lại bảng lương" (các khoản thưởng/phạt/tạm ứng đã nhập tay được giữ nguyên).`,
      });
      await loadPeriodsHistory();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.response?.data?.message || 'Không thể mở lại kỳ lương.',
      });
    } finally {
      setIsActionLoading(false);
    }
  };

  const handlePay = async () => {
    if (!period) return;
    setIsActionLoading(true);
    setFeedback(null);
    try {
      const res = await api.post(`/payroll/periods/${period.id}/pay`, { createExpense: true });
      const expId = res.data?.expense?.id || res.data?.period?.expenseId;
      setFeedback({
        type: 'success',
        text: `Đã xác nhận CHI TRẢ LƯƠNG (PAID)!${expId ? ` Tự động ghi Phiếu chi #${String(expId).split('-')[0]} vào Sổ quỹ P&L chi nhánh.` : ''}`,
      });
      await loadPeriodsHistory();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.response?.data?.message || 'Không thể xác nhận chi trả lương.',
      });
    } finally {
      setIsActionLoading(false);
    }
  };

  const openEditItem = (it: any) => {
    setEditingItem(it);
    setEditForm({
      approvedOtHours: Number(it.approvedOtHours || 0),
      allowance: Number(it.allowance || 0),
      manualBonus: Number(it.manualBonus || 0),
      manualDeduction: Number(it.manualDeduction || 0),
      advanceAmount: Number(it.advanceAmount || 0),
      note: it.note || '',
    });
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    setIsActionLoading(true);
    try {
      const res = await api.patch(`/payroll/items/${editingItem.id}`, editForm);
      setItems((prev) => prev.map((x) => (x.id === editingItem.id ? res.data.item : x)));
      setPeriod(res.data.period);
      setEditingItem(null);
      setFeedback({ type: 'success', text: `Đã cập nhật phiếu lương của ${editingItem.employeeName}.` });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.response?.data?.message || 'Cập nhật thất bại.' });
    } finally {
      setIsActionLoading(false);
    }
  };

  const openFixAnomaly = (anom: any) => {
    setFixingAnomaly(anom);
    const pad = (n: number) => String(n).padStart(2, '0');
    const toLocalInput = (d: Date) =>
      `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

    const inDate = new Date(anom.checkInAt);
    const outDate = anom.checkOutAt
      ? new Date(anom.checkOutAt)
      : new Date(inDate.getTime() + 8 * 3600 * 1000);

    setFixCheckInTime(toLocalInput(inDate));
    setFixCheckOutTime(toLocalInput(outDate));
    setFixStatus('ON_TIME');
  };

  const handleSaveFixAnomaly = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fixingAnomaly || !fixCheckInTime || !fixCheckOutTime) return;
    setIsActionLoading(true);
    try {
      await api.patch(`/payroll/anomalies/${fixingAnomaly.attendanceId}/fix`, {
        checkInAt: new Date(fixCheckInTime).toISOString(),
        checkOutAt: new Date(fixCheckOutTime).toISOString(),
        status: fixStatus,
      });
      setFixingAnomaly(null);
      setFeedback({ type: 'success', text: 'Đã xử lý bản ghi chấm công lỗi. Đang tính lại bảng lương...' });
      await handleGenerate();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.response?.data?.message || 'Không thể sửa chấm công.' });
    } finally {
      setIsActionLoading(false);
    }
  };

  const openRejectAnomaly = (anom: any) => {
    setRejectingAnomaly(anom);
    setRejectReason('Nhân viên bấm nhầm / không phát sinh ca làm thực tế');
  };

  const handleConfirmRejectAnomaly = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectingAnomaly) return;
    setIsActionLoading(true);
    setFeedback(null);
    try {
      await api.patch(`/payroll/anomalies/${rejectingAnomaly.attendanceId}/reject`, {
        reason: rejectReason.trim() || 'Quản lý không duyệt bản ghi chấm công bất thường',
      });
      setRejectingAnomaly(null);
      setRejectReason('');
      setFeedback({
        type: 'success',
        text: 'Đã từ chối duyệt bản ghi chấm công bất thường. Đang tính lại bảng lương...',
      });
      await handleGenerate();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.response?.data?.message || 'Không thể từ chối bản ghi chấm công.',
      });
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleNotifyAnomaliesTelegram = async () => {
    if (!period) return;
    setIsNotifyingTelegram(true);
    setFeedback(null);
    try {
      const res = await api.post(`/payroll/periods/${period.id}/notify-anomalies`);
      setFeedback({
        type: 'success',
        text:
          res.data?.message ||
          'Đã gửi thông báo nhắc xử lý chấm công bất thường lên nhóm Telegram quản trị.',
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.response?.data?.message || 'Không thể gửi nhắc qua Telegram.',
      });
    } finally {
      setIsNotifyingTelegram(false);
    }
  };

  const handleDownloadExcel = async () => {
    if (!period) return;
    try {
      const res = await api.get(`/payroll/periods/${period.id}/export/excel`, {
        responseType: 'blob',
      });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = `BangLuong_CN${period.branchId}_T${period.month}_${period.year}.xlsx`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch {
      setFeedback({ type: 'error', text: 'Không thể tải file Excel.' });
    }
  };

  const handleDownloadPdf = async (item: any, format: 'a5' | 'thermal') => {
    try {
      const res = await api.get(`/payroll/items/${item.id}/export/pdf?format=${format}`, {
        responseType: 'blob',
      });
      const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
      window.open(url, '_blank');
    } catch {
      setFeedback({ type: 'error', text: 'Không thể xuất phiếu lương PDF.' });
    }
  };

  const openEditEmpSalary = (emp: any) => {
    setEditingEmp(emp);
    setEmpSalaryForm({
      salaryType: emp.salaryType || 'HOURLY',
      hourlyRate: Number(emp.hourlyRate || 28000),
      monthlySalary: Number(emp.monthlySalary || 7500000),
      defaultAllowance: Number(emp.defaultAllowance || 300000),
      bankName: emp.bankName || '',
      bankAccount: emp.bankAccount || '',
    });
  };

  const handleSaveEmpSalary = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEmp) return;
    setIsActionLoading(true);
    try {
      await api.put(`/employees/${editingEmp.id}`, empSalaryForm);
      setEditingEmp(null);
      setFeedback({ type: 'success', text: `Đã cập nhật mức lương cho ${editingEmp.fullName}.` });
      await loadEmployees();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.response?.data?.message || 'Không thể lưu mức lương.' });
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings || !isAdmin) return;
    setIsSavingSettings(true);
    setFeedback(null);
    try {
      const payload = {
        standardWorkDays: Number(settings.standardWorkDays),
        standardHoursPerDay: Number(settings.standardHoursPerDay),
        otMinThresholdMinutes: Number(settings.otMinThresholdMinutes),
        otMultiplierWeekday: Number(settings.otMultiplierWeekday),
        otMultiplierWeekend: Number(settings.otMultiplierWeekend),
        otMultiplierHoliday: Number(settings.otMultiplierHoliday),
        requireOtApproval: Boolean(settings.requireOtApproval),
        fullTimeMaxOneDayPerDate: Boolean(settings.fullTimeMaxOneDayPerDate),
        freeLateCountPerMonth: Number(settings.freeLateCountPerMonth),
        latePenaltyAmount: Number(settings.latePenaltyAmount),
        earlyLeavePenaltyAmount: Number(settings.earlyLeavePenaltyAmount),
        attendanceBonusAmount: Number(settings.attendanceBonusAmount),
        attendanceBonusMinDays: Number(settings.attendanceBonusMinDays),
        maxShiftHoursAnomaly: Number(settings.maxShiftHoursAnomaly),
        holidayDates: Array.isArray(settings.holidayDates) ? settings.holidayDates : [],
      };
      const res = await api.put('/payroll/settings', payload);
      setSettings(res.data);
      setFeedback({ type: 'success', text: 'Đã lưu chính sách lương động & danh sách ngày lễ thành công!' });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.response?.data?.message || 'Lưu chính sách thất bại.' });
    } finally {
      setIsSavingSettings(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-5">
      <div className="bg-white rounded-3xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-emerald-700 to-teal-600 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/15 flex items-center justify-center">
              <DollarSign size={22} />
            </div>
            <div>
              <h2 className="text-lg font-extrabold tracking-tight">Quản lý Bảng lương Nhân viên (Payroll)</h2>
              <p className="text-xs text-emerald-100">
                Tính lương tự động từ chấm công FaceID • Đóng băng Snapshot • Xuất Excel & PDF A5/Nhiệt
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-full bg-white/10 hover:bg-white/20 transition-colors cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-6 pt-3 bg-zinc-50 border-b border-zinc-200 flex items-center gap-2 shrink-0">
          <button
            onClick={() => setActiveTab('PAYROLL')}
            className={cn(
              'px-4 py-2.5 text-xs font-bold rounded-t-xl border-b-2 flex items-center gap-1.5 cursor-pointer transition-colors',
              activeTab === 'PAYROLL'
                ? 'border-emerald-600 text-emerald-700 bg-white'
                : 'border-transparent text-zinc-500 hover:text-zinc-800',
            )}
          >
            <Calculator size={15} /> Bảng lương theo kỳ
          </button>
          <button
            onClick={() => setActiveTab('EMPLOYEES')}
            className={cn(
              'px-4 py-2.5 text-xs font-bold rounded-t-xl border-b-2 flex items-center gap-1.5 cursor-pointer transition-colors',
              activeTab === 'EMPLOYEES'
                ? 'border-emerald-600 text-emerald-700 bg-white'
                : 'border-transparent text-zinc-500 hover:text-zinc-800',
            )}
          >
            <Users size={15} /> Mức lương Nhân viên ({employees.length})
          </button>
          <button
            onClick={() => setActiveTab('SETTINGS')}
            className={cn(
              'px-4 py-2.5 text-xs font-bold rounded-t-xl border-b-2 flex items-center gap-1.5 cursor-pointer transition-colors',
              activeTab === 'SETTINGS'
                ? 'border-emerald-600 text-emerald-700 bg-white'
                : 'border-transparent text-zinc-500 hover:text-zinc-800',
            )}
          >
            <Settings size={15} /> Chính sách lương động
          </button>
        </div>

        {/* Feedback Banner */}
        {feedback && (
          <div
            className={cn(
              'mx-6 mt-3 px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-between',
              feedback.type === 'success'
                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                : 'bg-red-50 text-red-700 border border-red-200',
            )}
          >
            <span>{feedback.text}</span>
            <button onClick={() => setFeedback(null)} className="ml-3 opacity-60 hover:opacity-100 cursor-pointer">
              <X size={14} />
            </button>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {activeTab === 'PAYROLL' && (
            <>
              {/* Filter & Actions Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 bg-zinc-50 p-4 rounded-2xl border border-zinc-200">
                <div className="flex flex-wrap items-center gap-2.5">
                  {canSwitchBranch && branches.length > 0 && (
                    <select
                      value={selectedBranchId}
                      onChange={(e) => setSelectedBranchId(e.target.value)}
                      className="px-3 py-2 bg-white border border-zinc-200 rounded-xl text-xs font-bold text-zinc-800"
                    >
                      {branches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  )}
                  <select
                    value={month}
                    onChange={(e) => setMonth(Number(e.target.value))}
                    className="px-3 py-2 bg-white border border-zinc-200 rounded-xl text-xs font-bold text-zinc-800"
                  >
                    {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                      <option key={m} value={m}>
                        Tháng {m}
                      </option>
                    ))}
                  </select>
                  <select
                    value={year}
                    onChange={(e) => setYear(Number(e.target.value))}
                    className="px-3 py-2 bg-white border border-zinc-200 rounded-xl text-xs font-bold text-zinc-800"
                  >
                    {[2025, 2026, 2027].map((y) => (
                      <option key={y} value={y}>
                        Năm {y}
                      </option>
                    ))}
                  </select>

                  {(!period || period.status === 'DRAFT') && (
                    <button
                      onClick={handleGenerate}
                      disabled={isActionLoading}
                      className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm disabled:opacity-50 cursor-pointer"
                    >
                      <RefreshCw size={14} className={cn(isActionLoading && 'animate-spin')} />
                      {period ? 'Tính lại bảng lương' : 'Khởi tạo & Tính lương'}
                    </button>
                  )}
                </div>

                {period && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={handleDownloadExcel}
                      className="px-3.5 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <FileSpreadsheet size={14} /> Xuất Excel (.xlsx)
                    </button>

                    {period.status === 'DRAFT' && (
                      <button
                        onClick={handleConfirm}
                        disabled={isActionLoading || anomalies.length > 0}
                        title={
                          anomalies.length > 0
                            ? 'Phải xử lý hết chấm công bất thường trước khi chốt lương'
                            : 'Chốt & đóng băng Snapshot kỳ lương'
                        }
                        className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                      >
                        <Lock size={14} /> Chốt lương (CONFIRMED)
                      </button>
                    )}

                    {period.status === 'CONFIRMED' && (
                      <>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => {
                              setReopenReason('');
                              setShowReopenModal(true);
                            }}
                            disabled={isActionLoading}
                            className="px-3.5 py-2 bg-orange-50 hover:bg-orange-100 text-orange-800 border border-orange-300 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <Unlock size={14} /> Mở lại kỳ lương
                          </button>
                        )}
                        <button
                          onClick={handlePay}
                          disabled={isActionLoading}
                          className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm disabled:opacity-50 cursor-pointer"
                        >
                          <CheckCircle2 size={14} /> Xác nhận Trả lương & Tạo Phiếu chi
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* Cảnh báo mềm khi chốt kỳ lương của tháng chưa kết thúc */}
              {confirmWarnings.length > 0 && (
                <div className="bg-amber-50 border border-amber-300 rounded-2xl p-3.5 text-xs text-amber-900 space-y-1">
                  {confirmWarnings.map((w, idx) => (
                    <div key={idx} className="flex items-start gap-2 font-semibold">
                      <AlertTriangle size={15} className="text-amber-600 shrink-0 mt-0.5" />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Thông tin đã từng mở lại kỳ lương (audit) */}
              {period?.reopenReason && period.status === 'DRAFT' && (
                <div className="bg-orange-50 border border-orange-200 rounded-2xl px-4 py-2.5 text-xs text-orange-900 flex items-center gap-2">
                  <Unlock size={14} className="text-orange-600 shrink-0" />
                  <span>
                    Kỳ lương từng được mở lại bởi <strong>{period.reopenedBy || 'ADMIN'}</strong> — Lý do:{' '}
                    <em>"{period.reopenReason}"</em>
                  </span>
                </div>
              )}

              {/* Anomaly Warning Box (Chặn chốt lương nếu còn chấm công lỗi) */}
              {anomalies.length > 0 && (
                <div className="bg-red-50 border-2 border-red-200 rounded-2xl p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-red-800 font-extrabold text-sm">
                      <AlertTriangle size={18} className="text-red-600 shrink-0" />
                      <span>
                        Phát hiện {anomalies.length} bản ghi chấm công bất thường — Chặn chốt lương cho đến khi xử lý xong!
                      </span>
                    </div>
                    {period && (
                      <button
                        type="button"
                        disabled={isNotifyingTelegram}
                        onClick={handleNotifyAnomaliesTelegram}
                        className="px-3 py-1.5 bg-white hover:bg-blue-50 text-blue-700 border border-blue-200 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Send size={13} />
                        <span>{isNotifyingTelegram ? 'Đang gửi...' : 'Gửi nhắc Telegram'}</span>
                      </button>
                    )}
                  </div>
                  <div className="divide-y divide-red-200/70 bg-white rounded-xl border border-red-200 overflow-hidden">
                    {anomalies.map((a) => (
                      <div key={a.attendanceId} className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                        <div>
                          <span className="font-bold text-zinc-900">
                            {a.employeeCode} — {a.employeeName}
                          </span>
                          <span className="text-zinc-500 ml-2">
                            Check-in: {new Date(a.checkInAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })} ({a.shiftCode})
                          </span>
                          <p className="text-red-600 font-semibold mt-0.5">⚠️ {a.reason}</p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => openFixAnomaly(a)}
                            className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white font-bold rounded-lg text-xs flex items-center gap-1 cursor-pointer"
                          >
                            <Clock size={13} /> Sửa Check-in / Out
                          </button>
                          <button
                            type="button"
                            onClick={() => openRejectAnomaly(a)}
                            className="px-3 py-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 border border-zinc-300 font-bold rounded-lg text-xs flex items-center gap-1 cursor-pointer"
                          >
                            <Ban size={13} /> Từ chối công
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Period Summary Cards */}
              {period ? (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3.5 rounded-2xl bg-zinc-50 border border-zinc-200">
                      <span className="text-[11px] font-bold uppercase text-zinc-500">Trạng thái kỳ lương</span>
                      <div className="mt-1 flex items-center gap-2">
                        <span
                          className={cn(
                            'px-2.5 py-0.5 rounded-full text-xs font-extrabold',
                            period.status === 'PAID'
                              ? 'bg-emerald-100 text-emerald-800'
                              : period.status === 'CONFIRMED'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-blue-100 text-blue-800',
                          )}
                        >
                          {period.status}
                        </span>
                        {period.expenseId && (
                          <span className="text-[10px] font-mono text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">
                            Phiếu chi #{String(period.expenseId).split('-')[0]}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-blue-50/70 border border-blue-100">
                      <span className="text-[11px] font-bold uppercase text-blue-700">Tổng lương chính + OT</span>
                      <p className="text-lg font-extrabold text-blue-900 mt-0.5">{formatCurrency(period.totalGross)}</p>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-amber-50/70 border border-amber-100">
                      <span className="text-[11px] font-bold uppercase text-amber-700">Phụ cấp & Thưởng / Khấu trừ</span>
                      <p className="text-xs font-bold text-emerald-700 mt-1">+{formatCurrency(period.totalBonus)}</p>
                      <p className="text-xs font-bold text-red-600">-{formatCurrency(period.totalDeduction)}</p>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200">
                      <span className="text-[11px] font-bold uppercase text-emerald-700">TỔNG THỰC LÃNH ({period.employeeCount} NV)</span>
                      <p className="text-xl font-black text-emerald-800 mt-0.5">{formatCurrency(period.totalNet)}</p>
                    </div>
                  </div>

                  {/* Payroll Items Table */}
                  <div className="border border-zinc-200 rounded-2xl overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-zinc-100 text-zinc-600 uppercase text-[10px] font-bold">
                        <tr>
                          <th className="px-3 py-3">Nhân viên</th>
                          <th className="px-3 py-3 text-center">Loại</th>
                          <th className="px-3 py-3 text-center">Công / Giờ</th>
                          <th className="px-3 py-3 text-center">OT (Raw / Duyệt)</th>
                          <th className="px-3 py-3 text-center">Trễ / Sớm</th>
                          <th className="px-3 py-3 text-right">Lương + OT</th>
                          <th className="px-3 py-3 text-right">Phụ trội Lễ</th>
                          <th className="px-3 py-3 text-right">Phụ cấp & Thưởng</th>
                          <th className="px-3 py-3 text-right">Phạt & Ứng</th>
                          <th className="px-3 py-3 text-right">Thực lãnh</th>
                          <th className="px-3 py-3 text-center">Thao tác</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100">
                        {items.map((it) => (
                          <tr key={it.id} className="hover:bg-zinc-50/80">
                            <td className="px-3 py-3">
                              <div className="font-bold text-zinc-900">
                                {it.employeeCode} • {it.employeeName}
                              </div>
                              <div className="text-[10px] text-zinc-500">
                                {it.role}
                                {it.calculationSnapshot?.bankAccountMasked &&
                                  ` • STK: ${it.calculationSnapshot.bankAccountMasked}`}
                              </div>
                              {it.note && <div className="text-[10px] text-amber-700 italic mt-0.5">{it.note}</div>}
                            </td>
                            <td className="px-3 py-3 text-center">
                              <span
                                className={cn(
                                  'px-2 py-0.5 rounded-full text-[10px] font-bold',
                                  it.salaryType === 'MONTHLY'
                                    ? 'bg-purple-100 text-purple-800'
                                    : 'bg-sky-100 text-sky-800',
                                )}
                              >
                                {it.salaryType === 'MONTHLY' ? 'Full-time' : 'Part-time'}
                              </span>
                            </td>
                            <td className="px-3 py-3 text-center font-semibold">
                              {it.workDays} công / {it.totalWorkingHours}h
                            </td>
                            <td className="px-3 py-3 text-center">
                              <span className="text-zinc-500">{it.rawOtHours}h</span>
                              {' / '}
                              <span className="font-bold text-blue-700">{it.approvedOtHours}h</span>
                            </td>
                            <td className="px-3 py-3 text-center">
                              <span className={cn(it.lateCount > 0 ? 'text-red-600 font-bold' : 'text-zinc-400')}>
                                {it.lateCount}
                              </span>
                              {' / '}
                              <span className={cn(it.earlyLeaveCount > 0 ? 'text-amber-600 font-bold' : 'text-zinc-400')}>
                                {it.earlyLeaveCount}
                              </span>
                            </td>
                            <td className="px-3 py-3 text-right font-semibold">
                              <div>{formatCurrency(it.basePay)}</div>
                              {Number(it.otPay) > 0 && (
                                <div className="text-[10px] text-blue-600">+{formatCurrency(it.otPay)} OT</div>
                              )}
                            </td>
                            <td className="px-3 py-3 text-right font-semibold">
                              {Number(it.holidayPay || 0) > 0 ? (
                                <div>
                                  <div className="text-rose-700 font-bold">+{formatCurrency(it.holidayPay)}</div>
                                  <div className="text-[10px] text-zinc-500">{Number(it.holidayHours || 0)}h lễ</div>
                                </div>
                              ) : (
                                <span className="text-zinc-400">0 đ</span>
                              )}
                            </td>
                            <td className="px-3 py-3 text-right text-emerald-700 font-semibold">
                              +{formatCurrency(Number(it.allowance) + Number(it.attendanceBonus) + Number(it.manualBonus))}
                            </td>
                            <td className="px-3 py-3 text-right text-red-600 font-semibold">
                              -{formatCurrency(Number(it.latePenalty) + Number(it.manualDeduction) + Number(it.advanceAmount))}
                            </td>
                            <td className="px-3 py-3 text-right font-black text-emerald-800 text-sm">
                              {formatCurrency(it.netSalary)}
                            </td>
                            <td className="px-3 py-3 text-center">
                              <div className="flex items-center justify-center gap-1">
                                {period.status === 'DRAFT' && (
                                  <button
                                    onClick={() => openEditItem(it)}
                                    title="Duyệt OT / Thưởng / Phạt / Tạm ứng"
                                    className="p-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 cursor-pointer"
                                  >
                                    <Edit3 size={13} />
                                  </button>
                                )}
                                <button
                                  onClick={() => handleDownloadPdf(it, 'a5')}
                                  title="Xuất phiếu lương PDF (A5)"
                                  className="px-2 py-1 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-zinc-700 font-bold text-[10px] flex items-center gap-1 cursor-pointer"
                                >
                                  <Printer size={12} /> A5
                                </button>
                                <button
                                  onClick={() => handleDownloadPdf(it, 'thermal')}
                                  title="Xuất phiếu lương in nhiệt 80mm"
                                  className="px-2 py-1 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-zinc-700 font-bold text-[10px] cursor-pointer"
                                >
                                  80mm
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : (
                <div className="text-center py-14 bg-zinc-50 rounded-2xl border border-dashed border-zinc-300">
                  <Calculator size={40} className="mx-auto text-zinc-300 mb-3" />
                  <p className="font-bold text-zinc-700">
                    {isLoading ? 'Đang tải...' : `Chưa có bảng lương Tháng ${month}/${year} cho Chi nhánh ${selectedBranchId}`}
                  </p>
                  <p className="text-xs text-zinc-500 mt-1">
                    Bấm nút <b>"Khởi tạo & Tính lương"</b> phía trên để tổng hợp tự động từ dữ liệu chấm công FaceID.
                  </p>
                </div>
              )}

              {periodsHistory.length > 0 && (
                <div className="pt-2">
                  <p className="text-[11px] font-bold uppercase text-zinc-500 mb-2">Các kỳ lương năm {year} đã tạo:</p>
                  <div className="flex flex-wrap gap-2">
                    {periodsHistory.map((p) => (
                      <button
                        key={p.id}
                        onClick={() => {
                          setMonth(p.month);
                          setYear(p.year);
                        }}
                        className={cn(
                          'px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition-all',
                          p.month === month && p.year === year
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-50',
                        )}
                      >
                        T{p.month}/{p.year} ({p.status}) • {formatCurrency(p.totalNet)}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {/* TAB 2: Mức lương Nhân viên */}
          {activeTab === 'EMPLOYEES' && (
            <div className="border border-zinc-200 rounded-2xl overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-zinc-100 text-zinc-600 uppercase text-[10px] font-bold">
                  <tr>
                    <th className="px-4 py-3">Nhân viên</th>
                    <th className="px-4 py-3">Hình thức</th>
                    <th className="px-4 py-3 text-right">Đơn giá giờ (Part-time)</th>
                    <th className="px-4 py-3 text-right">Lương tháng (Full-time)</th>
                    <th className="px-4 py-3 text-right">Phụ cấp mặc định</th>
                    <th className="px-4 py-3">Ngân hàng / STK</th>
                    <th className="px-4 py-3 text-center">Cấu hình</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {employees.map((emp) => (
                    <tr key={emp.id} className="hover:bg-zinc-50">
                      <td className="px-4 py-3">
                        <div className="font-bold text-zinc-900">
                          {emp.employeeCode} — {emp.fullName}
                        </div>
                        <div className="text-[10px] text-zinc-500">{emp.role}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={cn(
                            'px-2 py-0.5 rounded-full text-[10px] font-bold',
                            emp.salaryType === 'MONTHLY'
                              ? 'bg-purple-100 text-purple-800'
                              : 'bg-sky-100 text-sky-800',
                          )}
                        >
                          {emp.salaryType === 'MONTHLY' ? 'Full-time (Tháng)' : 'Part-time (Giờ)'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold">{formatCurrency(emp.hourlyRate || 28000)}/h</td>
                      <td className="px-4 py-3 text-right font-semibold">{formatCurrency(emp.monthlySalary || 7500000)}</td>
                      <td className="px-4 py-3 text-right font-semibold text-emerald-700">
                        {formatCurrency(emp.defaultAllowance || 0)}
                      </td>
                      <td className="px-4 py-3 text-zinc-600">
                        {emp.bankName || emp.bankAccount ? `${emp.bankName || ''} ${emp.bankAccount || ''}` : '—'}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <button
                          onClick={() => openEditEmpSalary(emp)}
                          className="px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold rounded-lg cursor-pointer"
                        >
                          Sửa lương
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* TAB 3: Chính sách lương động */}
          {activeTab === 'SETTINGS' && settings && (
            <form onSubmit={handleSaveSettings} className="space-y-4 max-w-3xl">
              {!isAdmin && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 font-semibold">
                  🔒 Chế độ chỉ xem: Chỉ Quản trị viên (ADMIN) mới có quyền chỉnh sửa chính sách lương & danh sách ngày lễ toàn chuỗi.
                </div>
              )}
              <fieldset disabled={!isAdmin} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-zinc-50 p-5 rounded-2xl border border-zinc-200">
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">Số công chuẩn / tháng (Full-time)</label>
                  <input
                    type="number"
                    value={settings.standardWorkDays}
                    onChange={(e) => setSettings({ ...settings, standardWorkDays: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-white border border-zinc-200 rounded-xl text-sm font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">Số giờ chuẩn / ngày công</label>
                  <input
                    type="number"
                    step="0.5"
                    value={settings.standardHoursPerDay}
                    onChange={(e) => setSettings({ ...settings, standardHoursPerDay: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-white border border-zinc-200 rounded-xl text-sm font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">Ngưỡng tối thiểu tính OT (phút)</label>
                  <input
                    type="number"
                    value={settings.otMinThresholdMinutes}
                    onChange={(e) => setSettings({ ...settings, otMinThresholdMinutes: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-white border border-zinc-200 rounded-xl text-sm font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">Hệ số OT ngày thường (×)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={settings.otMultiplierWeekday}
                    onChange={(e) => setSettings({ ...settings, otMultiplierWeekday: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-white border border-zinc-200 rounded-xl text-sm font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">Hệ số OT cuối tuần (×)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={settings.otMultiplierWeekend}
                    onChange={(e) => setSettings({ ...settings, otMultiplierWeekend: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-white border border-zinc-200 rounded-xl text-sm font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">Hệ số OT ngày lễ (×)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={settings.otMultiplierHoliday}
                    onChange={(e) => setSettings({ ...settings, otMultiplierHoliday: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-white border border-zinc-200 rounded-xl text-sm font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">Số lần đi trễ miễn phạt / tháng</label>
                  <input
                    type="number"
                    value={settings.freeLateCountPerMonth}
                    onChange={(e) => setSettings({ ...settings, freeLateCountPerMonth: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-white border border-zinc-200 rounded-xl text-sm font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">Mức phạt đi trễ / lần (VNĐ)</label>
                  <input
                    type="number"
                    step="5000"
                    value={settings.latePenaltyAmount}
                    onChange={(e) => setSettings({ ...settings, latePenaltyAmount: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-white border border-zinc-200 rounded-xl text-sm font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">Mức phạt về sớm / lần (VNĐ)</label>
                  <input
                    type="number"
                    step="5000"
                    value={settings.earlyLeavePenaltyAmount}
                    onChange={(e) => setSettings({ ...settings, earlyLeavePenaltyAmount: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-white border border-zinc-200 rounded-xl text-sm font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">Thưởng chuyên cần (VNĐ)</label>
                  <input
                    type="number"
                    step="50000"
                    value={settings.attendanceBonusAmount}
                    onChange={(e) => setSettings({ ...settings, attendanceBonusAmount: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-white border border-zinc-200 rounded-xl text-sm font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">Số công tối thiểu nhận thưởng chuyên cần</label>
                  <input
                    type="number"
                    value={settings.attendanceBonusMinDays}
                    onChange={(e) => setSettings({ ...settings, attendanceBonusMinDays: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-white border border-zinc-200 rounded-xl text-sm font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">Ngưỡng cảnh báo ca bất thường (giờ)</label>
                  <input
                    type="number"
                    value={settings.maxShiftHoursAnomaly}
                    onChange={(e) => setSettings({ ...settings, maxShiftHoursAnomaly: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-white border border-zinc-200 rounded-xl text-sm font-semibold"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs font-bold text-zinc-800 cursor-pointer pt-2">
                  <input
                    type="checkbox"
                    checked={Boolean(settings.requireOtApproval)}
                    onChange={(e) => setSettings({ ...settings, requireOtApproval: e.target.checked })}
                    className="w-4 h-4 accent-emerald-600"
                  />
                  Bắt buộc Quản lý duyệt giờ OT ở bước DRAFT
                </label>
                <label className="flex items-center gap-2 text-xs font-bold text-zinc-800 cursor-pointer pt-2">
                  <input
                    type="checkbox"
                    checked={Boolean(settings.fullTimeMaxOneDayPerDate)}
                    onChange={(e) => setSettings({ ...settings, fullTimeMaxOneDayPerDate: e.target.checked })}
                    className="w-4 h-4 accent-emerald-600"
                  />
                  Full-time tối đa 1 công/ngày (giờ vượt đẩy sang OT)
                </label>
              </div>

              {/* Quản lý danh sách Ngày lễ (YYYY-MM-DD) động */}
              <div className="bg-zinc-50 p-5 rounded-2xl border border-zinc-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-extrabold uppercase text-zinc-800 flex items-center gap-1.5">
                      <Calendar size={14} className="text-rose-600" />
                      Danh sách Ngày lễ áp dụng hệ số ×{settings.otMultiplierHoliday || 3} ({(settings.holidayDates || []).length} ngày)
                    </h4>
                    <p className="text-[11px] text-zinc-500 mt-0.5">
                      Nhân viên làm việc vào các ngày dưới đây được tự động hưởng phụ trội ngày lễ và OT lễ (theo giờ Việt Nam +07:00).
                    </p>
                  </div>
                  {isAdmin && (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="date"
                        value={newHolidayDate}
                        onChange={(e) => setNewHolidayDate(e.target.value)}
                        className="px-2.5 py-1.5 bg-white border border-zinc-300 rounded-lg text-xs font-semibold"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!newHolidayDate) return;
                          const cur: string[] = Array.isArray(settings.holidayDates) ? settings.holidayDates : [];
                          if (!cur.includes(newHolidayDate)) {
                            setSettings({
                              ...settings,
                              holidayDates: [...cur, newHolidayDate].sort(),
                            });
                          }
                          setNewHolidayDate('');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Plus size={12} /> Thêm ngày lễ
                      </button>
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {(Array.isArray(settings.holidayDates) ? settings.holidayDates : []).length === 0 ? (
                    <span className="text-xs text-zinc-400 italic">Chưa cấu hình ngày lễ nào.</span>
                  ) : (
                    (settings.holidayDates as string[]).map((d) => (
                      <span
                        key={d}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-50 text-rose-800 border border-rose-200 text-xs font-bold"
                      >
                        {d}
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() =>
                              setSettings({
                                ...settings,
                                holidayDates: (settings.holidayDates as string[]).filter((x) => x !== d),
                              })
                            }
                            className="text-rose-500 hover:text-rose-800 cursor-pointer"
                            title="Xóa ngày lễ"
                          >
                            <X size={12} />
                          </button>
                        )}
                      </span>
                    ))
                  )}
                </div>
              </div>
              </fieldset>
              {isAdmin && (
                <button
                  type="submit"
                  disabled={isSavingSettings}
                  className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-sm flex items-center gap-2 shadow-sm cursor-pointer disabled:opacity-50"
                >
                  <Save size={16} /> {isSavingSettings ? 'Đang lưu...' : 'Lưu chính sách lương'}
                </button>
              )}
            </form>
          )}
        </div>
      </div>

      {/* Sub-Modal: Chỉnh sửa phiếu lương DRAFT */}
      {editingItem && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={handleSaveItem} className="bg-white rounded-2xl w-full max-w-md p-5 space-y-3.5 shadow-2xl">
            <div className="flex items-center justify-between border-b pb-2.5">
              <h3 className="font-extrabold text-zinc-900">
                Điều chỉnh phiếu lương: {editingItem.employeeName} ({editingItem.employeeCode})
              </h3>
              <button type="button" onClick={() => setEditingItem(null)} className="text-zinc-400 hover:text-zinc-800">
                <X size={18} />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="font-bold text-zinc-600 block mb-1">
                  Giờ OT duyệt (Raw: {editingItem.rawOtHours}h)
                </label>
                <input
                  type="number"
                  step="0.25"
                  value={editForm.approvedOtHours}
                  onChange={(e) => setEditForm({ ...editForm, approvedOtHours: Number(e.target.value) })}
                  className="w-full px-3 py-2 border rounded-xl font-semibold"
                />
              </div>
              <div>
                <label className="font-bold text-zinc-600 block mb-1">Phụ cấp (VNĐ)</label>
                <input
                  type="number"
                  step="10000"
                  value={editForm.allowance}
                  onChange={(e) => setEditForm({ ...editForm, allowance: Number(e.target.value) })}
                  className="w-full px-3 py-2 border rounded-xl font-semibold"
                />
              </div>
              <div>
                <label className="font-bold text-emerald-700 block mb-1">Thưởng thêm (VNĐ)</label>
                <input
                  type="number"
                  step="10000"
                  value={editForm.manualBonus}
                  onChange={(e) => setEditForm({ ...editForm, manualBonus: Number(e.target.value) })}
                  className="w-full px-3 py-2 border rounded-xl font-semibold"
                />
              </div>
              <div>
                <label className="font-bold text-red-600 block mb-1">Khấu trừ khác (VNĐ)</label>
                <input
                  type="number"
                  step="10000"
                  value={editForm.manualDeduction}
                  onChange={(e) => setEditForm({ ...editForm, manualDeduction: Number(e.target.value) })}
                  className="w-full px-3 py-2 border rounded-xl font-semibold"
                />
              </div>
              <div className="col-span-2">
                <label className="font-bold text-amber-700 block mb-1">Tạm ứng lương (VNĐ)</label>
                <input
                  type="number"
                  step="50000"
                  value={editForm.advanceAmount}
                  onChange={(e) => setEditForm({ ...editForm, advanceAmount: Number(e.target.value) })}
                  className="w-full px-3 py-2 border rounded-xl font-semibold"
                />
              </div>
              <div className="col-span-2">
                <label className="font-bold text-zinc-600 block mb-1">Ghi chú (lý do thưởng/phạt/ứng)</label>
                <input
                  type="text"
                  value={editForm.note}
                  onChange={(e) => setEditForm({ ...editForm, note: e.target.value })}
                  placeholder="VD: Thưởng doanh số, tạm ứng giữa tháng..."
                  className="w-full px-3 py-2 border rounded-xl"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="px-4 py-2 rounded-xl bg-zinc-100 font-bold text-xs cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isActionLoading}
                className="px-4 py-2 rounded-xl bg-blue-600 text-white font-bold text-xs cursor-pointer"
              >
                Lưu điều chỉnh
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Sub-Modal: Sửa chấm công bất thường */}
      {fixingAnomaly && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={handleSaveFixAnomaly} className="bg-white rounded-2xl w-full max-w-md p-5 space-y-3.5 shadow-2xl">
            <h3 className="font-extrabold text-red-700">
              Xử lý chấm công lỗi: {fixingAnomaly.employeeName} ({fixingAnomaly.employeeCode})
            </h3>
            <p className="text-xs text-zinc-600">
              Check-in: <b>{new Date(fixingAnomaly.checkInAt).toLocaleString('vi-VN')}</b> • {fixingAnomaly.reason}
            </p>
            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-zinc-700 block mb-1">Giờ Check-in chính xác</label>
                <input
                  type="datetime-local"
                  required
                  value={fixCheckInTime}
                  onChange={(e) => setFixCheckInTime(e.target.value)}
                  className="w-full px-3 py-2 border rounded-xl font-semibold"
                />
              </div>
              <div>
                <label className="font-bold text-zinc-700 block mb-1">Giờ Check-out chính xác</label>
                <input
                  type="datetime-local"
                  required
                  value={fixCheckOutTime}
                  onChange={(e) => setFixCheckOutTime(e.target.value)}
                  className="w-full px-3 py-2 border rounded-xl font-semibold"
                />
              </div>
              <div>
                <label className="font-bold text-zinc-700 block mb-1">Trạng thái ca</label>
                <select
                  value={fixStatus}
                  onChange={(e) => setFixStatus(e.target.value)}
                  className="w-full px-3 py-2 border rounded-xl font-semibold"
                >
                  <option value="ON_TIME">Đúng giờ (ON_TIME)</option>
                  <option value="LATE">Đi trễ (LATE)</option>
                  <option value="EARLY_LEAVE">Về sớm (EARLY_LEAVE)</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setFixingAnomaly(null)}
                className="px-4 py-2 rounded-xl bg-zinc-100 font-bold text-xs cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isActionLoading}
                className="px-4 py-2 rounded-xl bg-red-600 text-white font-bold text-xs cursor-pointer"
              >
                Lưu & Tính lại lương
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Sub-Modal: Cấu hình mức lương nhân viên */}
      {editingEmp && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={handleSaveEmpSalary} className="bg-white rounded-2xl w-full max-w-md p-5 space-y-3.5 shadow-2xl">
            <h3 className="font-extrabold text-zinc-900">
              Cấu hình lương: {editingEmp.fullName} ({editingEmp.employeeCode})
            </h3>
            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-zinc-700 block mb-1">Hình thức trả lương</label>
                <select
                  value={empSalaryForm.salaryType}
                  onChange={(e) => setEmpSalaryForm({ ...empSalaryForm, salaryType: e.target.value })}
                  className="w-full px-3 py-2 border rounded-xl font-semibold"
                >
                  <option value="HOURLY">Part-time (Tính theo giờ công)</option>
                  <option value="MONTHLY">Full-time (Lương tháng cố định theo công chuẩn)</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-zinc-700 block mb-1">Đơn giá giờ (VNĐ/h)</label>
                  <input
                    type="number"
                    step="1000"
                    value={empSalaryForm.hourlyRate}
                    onChange={(e) => setEmpSalaryForm({ ...empSalaryForm, hourlyRate: Number(e.target.value) })}
                    className="w-full px-3 py-2 border rounded-xl font-semibold"
                  />
                </div>
                <div>
                  <label className="font-bold text-zinc-700 block mb-1">Lương tháng (VNĐ)</label>
                  <input
                    type="number"
                    step="100000"
                    value={empSalaryForm.monthlySalary}
                    onChange={(e) => setEmpSalaryForm({ ...empSalaryForm, monthlySalary: Number(e.target.value) })}
                    className="w-full px-3 py-2 border rounded-xl font-semibold"
                  />
                </div>
              </div>
              <div>
                <label className="font-bold text-zinc-700 block mb-1">Phụ cấp cố định / tháng (VNĐ)</label>
                <input
                  type="number"
                  step="50000"
                  value={empSalaryForm.defaultAllowance}
                  onChange={(e) => setEmpSalaryForm({ ...empSalaryForm, defaultAllowance: Number(e.target.value) })}
                  className="w-full px-3 py-2 border rounded-xl font-semibold"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-zinc-700 block mb-1">Ngân hàng (tùy chọn)</label>
                  <input
                    type="text"
                    value={empSalaryForm.bankName}
                    onChange={(e) => setEmpSalaryForm({ ...empSalaryForm, bankName: e.target.value })}
                    placeholder="VD: Vietcombank, MB..."
                    className="w-full px-3 py-2 border rounded-xl"
                  />
                </div>
                <div>
                  <label className="font-bold text-zinc-700 block mb-1">Số tài khoản (tùy chọn)</label>
                  <input
                    type="text"
                    value={empSalaryForm.bankAccount}
                    onChange={(e) => setEmpSalaryForm({ ...empSalaryForm, bankAccount: e.target.value })}
                    placeholder="0123456789"
                    className="w-full px-3 py-2 border rounded-xl"
                  />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingEmp(null)}
                className="px-4 py-2 rounded-xl bg-zinc-100 font-bold text-xs cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isActionLoading}
                className="px-4 py-2 rounded-xl bg-emerald-600 text-white font-bold text-xs cursor-pointer"
              >
                Lưu mức lương
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Sub-Modal: Từ chối / Không duyệt bản ghi chấm công bất thường */}
      {rejectingAnomaly && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleConfirmRejectAnomaly}
            className="bg-white rounded-2xl w-full max-w-md p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b pb-2.5">
              <h3 className="font-extrabold text-zinc-900 flex items-center gap-2">
                <Ban size={16} className="text-rose-600" />
                Từ chối duyệt công bất thường
              </h3>
              <button
                type="button"
                onClick={() => setRejectingAnomaly(null)}
                className="text-zinc-400 hover:text-zinc-800 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs space-y-1">
              <div className="font-bold text-zinc-900">
                {rejectingAnomaly.employeeCode} — {rejectingAnomaly.employeeName} ({rejectingAnomaly.shiftCode})
              </div>
              <div className="text-rose-700 font-semibold">⚠️ {rejectingAnomaly.reason}</div>
            </div>
            <p className="text-xs text-zinc-600 leading-relaxed">
              Bản ghi này sẽ chuyển sang trạng thái <strong>Từ chối công (REJECTED)</strong>, đặt giờ công về <strong>0h</strong>, không tính vào lương / phạt và không còn chặn chốt bảng lương (vẫn lưu lại dấu vết trong Bảng công để đối soát).
            </p>
            <div>
              <label className="block text-xs font-bold text-zinc-700 mb-1">
                Lý do từ chối duyệt công
              </label>
              <textarea
                rows={2}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="VD: Nhân viên bấm nhầm máy chấm công / thực tế nghỉ ca này..."
                className="w-full px-3 py-2 border border-zinc-300 rounded-xl text-xs focus:outline-none focus:border-rose-500"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectingAnomaly(null)}
                className="px-4 py-2 rounded-xl bg-zinc-100 font-bold text-xs cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isActionLoading}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs cursor-pointer disabled:opacity-50"
              >
                Xác nhận Từ chối công
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Sub-Modal: Mở lại kỳ lương CONFIRMED -> DRAFT (chỉ ADMIN) */}
      {showReopenModal && period && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleReopenPeriod}
            className="bg-white rounded-2xl w-full max-w-md p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b pb-2.5">
              <h3 className="font-extrabold text-zinc-900 flex items-center gap-2">
                <Unlock size={16} className="text-orange-600" />
                Mở lại kỳ lương Tháng {period.month}/{period.year}
              </h3>
              <button
                type="button"
                onClick={() => setShowReopenModal(false)}
                className="text-zinc-400 hover:text-zinc-800 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <p className="text-xs text-zinc-600 leading-relaxed">
              Thao tác này sẽ chuyển kỳ lương từ <strong>CONFIRMED</strong> về <strong>DRAFT</strong>, mở khóa bảng chấm công tháng này và xóa Snapshot cũ. Toàn bộ các khoản thưởng/phạt/tạm ứng/phụ cấp nhập tay vẫn được giữ nguyên.
            </p>
            <div>
              <label className="block text-xs font-bold text-zinc-700 mb-1">
                Lý do mở lại kỳ lương *
              </label>
              <textarea
                rows={3}
                required
                value={reopenReason}
                onChange={(e) => setReopenReason(e.target.value)}
                placeholder="VD: Chốt nhầm trước khi kết thúc tháng / bổ sung công nhân viên quên chấm công..."
                className="w-full px-3 py-2 border border-zinc-300 rounded-xl text-xs focus:outline-none focus:border-orange-500"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowReopenModal(false)}
                className="px-4 py-2 rounded-xl bg-zinc-100 font-bold text-xs cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isActionLoading || !reopenReason.trim()}
                className="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs cursor-pointer disabled:opacity-50"
              >
                Xác nhận Mở lại (DRAFT)
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
