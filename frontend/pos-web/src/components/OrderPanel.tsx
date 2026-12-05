import React, { useState, useEffect } from 'react';
import { useCart } from '../context/CartContext';
import { useHeldOrders } from '../context/HeldOrdersContext';
import { formatCurrency, cn } from '../lib/utils';
import { Trash2, Send, CreditCard, LayoutGrid, Tag, BookmarkPlus, AlertTriangle, Ticket, X, UserCheck, UserPlus } from 'lucide-react';
import api from '../lib/axios';
import { TableMap } from './TableMap';
import { SuccessModal, ErrorModal, WarningModal } from './ui/Modals';

export interface OpenPaymentParams {
  orderId?: string;
  orderData?: any;
  totalAmount: number;
}

interface OrderPanelProps {
  branchId: string;
  branchName?: string;
  onOpenPayment: (params: OpenPaymentParams) => void;
  onManageTableOrders?: (tableId: string) => void;
}

export const OrderPanel: React.FC<OrderPanelProps> = ({
  branchId,
  branchName,
  onOpenPayment,
  onManageTableOrders,
}) => {
  const { 
    cart, 
    updateQuantity, 
    removeFromCart, 
    totalAmount, 
    clearCart,
    orderType,
    setOrderType,
    tableId,
    setTableId,
    discountType,
    setDiscountType,
    discountInput,
    setDiscountInput
  } = useCart();
  const { holdOrder } = useHeldOrders();
  const [showTableMap, setShowTableMap] = useState(false);
  const [isAddingToOccupiedTable, setIsAddingToOccupiedTable] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState<{ title?: string; message: string; subMessage?: string } | null>(null);
  const [warningMsg, setWarningMsg] = useState<{ title?: string; message: string } | null>(null);
  const [errorMsg, setErrorMsg] = useState<{ title?: string; error: string } | null>(null);
  const [voucherInput, setVoucherInput] = useState<string>('');
  const [appliedVoucher, setAppliedVoucher] = useState<{
    code: string;
    name: string;
    discountAmount: number;
    discountPercent: number;
    minOrderAmount: number;
    customerId?: string | null;
  } | null>(null);
  const [voucherError, setVoucherError] = useState<string | null>(null);
  const [isValidatingVoucher, setIsValidatingVoucher] = useState(false);

  // Khách hàng thành viên (Tích điểm)
  const [customerPhoneInput, setCustomerPhoneInput] = useState<string>('');
  const [selectedCustomer, setSelectedCustomer] = useState<{
    id: string;
    phone: string;
    fullName: string;
    note?: string | null;
    totalPoints: number;
    tierName: string;
    tierMultiplier: number;
    tierColor: string;
  } | null>(null);
  const [customerLookupMsg, setCustomerLookupMsg] = useState<string | null>(null);
  const [isLookingUpCustomer, setIsLookingUpCustomer] = useState(false);
  const [quickCustName, setQuickCustName] = useState('');
  const [showQuickRegister, setShowQuickRegister] = useState(false);
  const [availableVouchers, setAvailableVouchers] = useState<
    Array<{
      id: string;
      code: string;
      name: string;
      discountType: 'PERCENT' | 'AMOUNT';
      discountValue: number;
      maxDiscountAmount?: number | null;
      minOrderAmount: number;
      maxUses?: number | null;
      usedCount: number;
      customerId?: string | null;
      customerPhone?: string | null;
      expiresAt?: string | null;
      isActive: boolean;
    }>
  >([]);

  useEffect(() => {
    let mounted = true;
    const params = new URLSearchParams();
    const targetBranch =
      branchId && String(branchId).toUpperCase() !== 'ALL' ? String(branchId) : '';
    if (targetBranch) params.set('branchId', targetBranch);
    if (selectedCustomer?.id) params.set('customerId', selectedCustomer.id);
    const qs = params.toString();
    api
      .get(qs ? `/vouchers?${qs}` : '/vouchers')
      .then((res) => {
        if (!mounted || !Array.isArray(res.data)) return;
        const now = new Date();
        const active = res.data.filter((v: any) => {
          if (!v.isActive) return false;
          if (v.expiresAt && now > new Date(v.expiresAt)) return false;
          if (v.maxUses !== null && v.maxUses !== undefined && v.usedCount >= v.maxUses) return false;
          return true;
        });
        setAvailableVouchers(active);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [branchId, selectedCustomer?.id]);

  const isAllBranchesMode =
    !branchId ||
    String(branchId).trim() === '' ||
    String(branchId).trim().toUpperCase() === 'ALL';

  const subtotal = Math.round(Number(totalAmount) || 0);
  const parsedDiscountRaw = parseInt(discountInput.replace(/\D/g, '') || '0', 10);

  let discountAmount = 0;
  let discountPercent = 0;

  if (appliedVoucher) {
    discountAmount = Math.min(subtotal, Math.max(0, appliedVoucher.discountAmount));
    discountPercent = subtotal > 0 ? Math.round((discountAmount / subtotal) * 100) : 0;
  } else if (discountType === 'PERCENT') {
    discountPercent = Math.min(100, Math.max(0, parsedDiscountRaw));
    discountAmount = Math.round((subtotal * discountPercent) / 100);
  } else {
    discountAmount = Math.min(subtotal, Math.max(0, parsedDiscountRaw));
    discountPercent = subtotal > 0 ? Math.round((discountAmount / subtotal) * 100) : 0;
  }

  const finalTotal = Math.max(0, subtotal - discountAmount);

  useEffect(() => {
    if (cart.length === 0) {
      setTableId('');
      setIsAddingToOccupiedTable(false);
      setDiscountInput('');
      setVoucherInput('');
      setAppliedVoucher(null);
      setVoucherError(null);
      setSelectedCustomer(null);
      setCustomerPhoneInput('');
      setCustomerLookupMsg(null);
      setShowQuickRegister(false);
    }
  }, [cart.length]);

  useEffect(() => {
    if (appliedVoucher && subtotal < appliedVoucher.minOrderAmount) {
      setAppliedVoucher(null);
      setVoucherError(
        `Đã gỡ mã ${appliedVoucher.code} vì tạm tính nhỏ hơn tối thiểu ${formatCurrency(appliedVoucher.minOrderAmount)}`,
      );
    }
  }, [subtotal, appliedVoucher]);

  const handleLookupCustomer = async () => {
    const digits = customerPhoneInput.replace(/[^\d]/g, '').trim();
    if (!digits || digits.length < 9) {
      setCustomerLookupMsg('Nhập SĐT hợp lệ (9–11 số)');
      return;
    }
    setIsLookingUpCustomer(true);
    setCustomerLookupMsg(null);
    setShowQuickRegister(false);
    try {
      const res = await api.get(`/customers/lookup?phone=${encodeURIComponent(digits)}`);
      if (res.data && res.data.id) {
        setSelectedCustomer(res.data);
        setCustomerPhoneInput(res.data.phone);
      } else {
        setSelectedCustomer(null);
        setShowQuickRegister(true);
        setCustomerLookupMsg('Chưa có SĐT này — nhập tên để đăng ký nhanh:');
      }
    } catch {
      setSelectedCustomer(null);
      setShowQuickRegister(true);
      setCustomerLookupMsg('Chưa có SĐT này — nhập tên để đăng ký nhanh:');
    } finally {
      setIsLookingUpCustomer(false);
    }
  };

  const handleQuickRegisterCustomer = async () => {
    const digits = customerPhoneInput.replace(/[^\d]/g, '').trim();
    if (!digits || !quickCustName.trim()) return;
    setIsLookingUpCustomer(true);
    try {
      const res = await api.post('/customers', {
        phone: digits,
        fullName: quickCustName.trim(),
        registeredBranchId: String(branchId || '1'),
      });
      setSelectedCustomer(res.data);
      setQuickCustName('');
      setShowQuickRegister(false);
      setCustomerLookupMsg(null);
    } catch (err: any) {
      setCustomerLookupMsg(err?.response?.data?.message || 'Đăng ký thất bại');
    } finally {
      setIsLookingUpCustomer(false);
    }
  };

  const handleApplyVoucher = async (overrideCode?: string) => {
    const code = (overrideCode ?? voucherInput).trim().toUpperCase();
    if (!code) return;
    if (cart.length === 0) {
      setVoucherError('Vui lòng chọn món trước khi áp dụng mã khuyến mãi');
      return;
    }
    setVoucherInput(code);
    setIsValidatingVoucher(true);
    setVoucherError(null);
    try {
      const res = await api.post('/vouchers/validate', {
        code,
        subtotal,
        branchId: String(branchId || '1'),
        customerId: selectedCustomer?.id || undefined,
      });
      const data = res.data;
      setAppliedVoucher({
        code: data.voucher.code,
        name: data.voucher.name,
        discountAmount: Number(data.discountAmount || 0),
        discountPercent: Number(data.discountPercent || 0),
        minOrderAmount: Number(data.voucher.minOrderAmount || 0),
        customerId: data.voucher.customerId || null,
      });
      setDiscountInput('');
    } catch (err: any) {
      setAppliedVoucher(null);
      setVoucherError(err?.response?.data?.message || 'Mã khuyến mãi không hợp lệ');
    } finally {
      setIsValidatingVoucher(false);
    }
  };

  const handleDiscountChange = (val: string) => {
    const digits = val.replace(/\D/g, '');
    if (!digits) {
      setDiscountInput('');
      return;
    }
    if (discountType === 'PERCENT') {
      const num = Math.min(100, parseInt(digits, 10));
      setDiscountInput(num.toString());
    } else {
      const num = parseInt(digits, 10);
      setDiscountInput(num.toLocaleString('vi-VN'));
    }
  };

  const handleHoldOrder = () => {
    if (cart.length === 0) {
      setWarningMsg({ title: 'Giỏ hàng trống', message: 'Vui lòng chọn món trước khi lưu tạm!' });
      return;
    }
    holdOrder({
      items: cart,
      orderType,
      tableId: orderType === 'AT_TABLE' ? tableId : undefined,
      discountType,
      discountInput,
      discountPercent,
      discountAmount,
      subtotal,
      finalTotal,
    });
    clearCart();
  };

  const handleSendToKitchen = async () => {
    if (isAllBranchesMode) {
      setWarningMsg({
        title: 'Chưa chọn chi nhánh cụ thể',
        message: 'Vui lòng chọn một chi nhánh cụ thể để thực hiện bán hàng!',
      });
      return;
    }
    if (cart.length === 0) {
      setWarningMsg({ title: 'Giỏ hàng trống', message: 'Vui lòng chọn món trước khi gửi đơn!' });
      return;
    }
    if (orderType === 'AT_TABLE' && !tableId) {
      setWarningMsg({ title: 'Chưa chọn bàn', message: 'Vui lòng nhập hoặc chọn số bàn phục vụ!' });
      return;
    }
    
    setIsSubmitting(true);
    try {
      const userStr = localStorage.getItem('pos_user');
      const user = userStr ? JSON.parse(userStr) : null;
      const createdBy = user
        ? `${user.username || user.fullName || user.id} (${user.role || 'STAFF'})`
        : 'POS_STAFF';

      const payload = {
        branchId: String(branchId).trim(),
        cashierId: user?.id || user?.sub,
        createdBy,
        tableId: orderType === 'AT_TABLE' ? tableId : undefined,
        orderType,
        totalAmount: subtotal,
        finalAmount: finalTotal,
        discountPercent,
        voucherCode: appliedVoucher?.code,
        customerId: selectedCustomer?.id,
        customerPhone: selectedCustomer?.phone,
        items: cart.map(item => ({
          productId: item.productId,
          productName: item.productName,
          size: item.size || undefined,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          note: item.note || undefined,
          toppings: item.toppings.map(t => ({
            toppingId: t.toppingId,
            toppingName: t.toppingName,
            price: t.price,
            quantity: t.quantity
          }))
        }))
      };

      await api.post('/orders', payload);
      
      setSuccessMsg({
        title: isAddingToOccupiedTable ? 'Đã gửi món gọi thêm cho bếp' : 'Đã gửi đơn cho bếp',
        message: isAddingToOccupiedTable
          ? `Các món gọi thêm cho Bàn ${tableId} đã được chuyển tới bếp thành công!`
          : 'Đơn hàng đã được chuyển tới bếp thành công!',
        subMessage: 'Nhân viên bếp sẽ nhận được thông báo ngay lập tức.'
      });
      clearCart();
      setTableId('');
      setIsAddingToOccupiedTable(false);
      setDiscountInput('');
      setVoucherInput('');
      setAppliedVoucher(null);
      setVoucherError(null);
    } catch (error) {
      console.error(error);
      setErrorMsg({
        title: 'Lỗi tạo đơn',
        error: 'Có lỗi xảy ra khi gửi đơn hàng cho bếp. Vui lòng thử lại!'
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePaymentClick = () => {
    if (isAllBranchesMode) {
      setWarningMsg({
        title: 'Chưa chọn chi nhánh cụ thể',
        message: 'Vui lòng chọn một chi nhánh cụ thể để thực hiện bán hàng!',
      });
      return;
    }
    if (cart.length === 0) {
      setWarningMsg({ title: 'Giỏ hàng trống', message: 'Vui lòng chọn món trước khi thanh toán!' });
      return;
    }
    if (orderType === 'AT_TABLE' && !tableId) {
      setWarningMsg({ title: 'Chưa chọn bàn', message: 'Vui lòng nhập hoặc chọn số bàn phục vụ!' });
      return;
    }

    const userStr = localStorage.getItem('pos_user');
    const user = userStr ? JSON.parse(userStr) : null;
    const createdBy = user
      ? `${user.username || user.fullName || user.id} (${user.role || 'STAFF'})`
      : 'POS_STAFF';

    const orderData = {
      branchId: String(branchId).trim(),
      cashierId: user?.id || user?.sub,
      createdBy,
      tableId: orderType === 'AT_TABLE' ? tableId : undefined,
      orderType,
      totalAmount: subtotal,
      finalAmount: finalTotal,
      discountPercent,
      voucherCode: appliedVoucher?.code,
      customerId: selectedCustomer?.id,
      customerPhone: selectedCustomer?.phone,
      items: cart.map(item => ({
        productId: item.productId,
        productName: item.productName,
        size: item.size || undefined,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        note: item.note || undefined,
        toppings: item.toppings.map(t => ({
          toppingId: t.toppingId,
          toppingName: t.toppingName,
          price: t.price,
          quantity: t.quantity
        }))
      }))
    };

    onOpenPayment({ orderData, totalAmount: finalTotal });
  };

  return (
    <div className="flex flex-col h-full bg-white relative">
      {/* Type Toggle */}
      <div className="p-4 border-b border-zinc-200">
        <div className="flex bg-zinc-100 p-1 rounded-xl mb-3">
          <button 
            onClick={() => {
              setOrderType('TAKE_AWAY');
              setIsAddingToOccupiedTable(false);
            }}
            className={cn("flex-1 py-2 text-sm font-semibold rounded-lg transition-colors", orderType === 'TAKE_AWAY' ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-500")}
          >
            Mang về
          </button>
          <button 
            onClick={() => setOrderType('AT_TABLE')}
            className={cn("flex-1 py-2 text-sm font-semibold rounded-lg transition-colors", orderType === 'AT_TABLE' ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-500")}
          >
            Tại bàn
          </button>
        </div>
        {orderType === 'AT_TABLE' && (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <input 
                type="text" 
                placeholder={isAllBranchesMode ? "Vui lòng chọn chi nhánh trước..." : "Chọn bàn hoặc nhập..."}
                value={tableId ? `Bàn ${tableId}` : ''}
                readOnly
                disabled={isAllBranchesMode}
                className="w-full px-4 py-2 bg-white border border-zinc-200 rounded-lg text-sm font-semibold text-zinc-900 focus:outline-none focus:border-blue-500 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                onClick={() => !isAllBranchesMode && setShowTableMap(true)}
              />
              <button 
                type="button"
                disabled={isAllBranchesMode}
                onClick={() => setShowTableMap(true)}
                className="p-2 bg-blue-100 text-blue-600 rounded-lg hover:bg-blue-200 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                title={isAllBranchesMode ? "Vui lòng chọn một chi nhánh cụ thể" : "Mở sơ đồ bàn"}
              >
                <LayoutGrid size={20} />
              </button>
            </div>
            {tableId && isAddingToOccupiedTable && (
              <div className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
                <span>Đang gọi thêm món cho Bàn {tableId}</span>
                <button
                  type="button"
                  onClick={() => {
                    setTableId('');
                    setIsAddingToOccupiedTable(false);
                  }}
                  className="text-emerald-600 hover:text-emerald-900 cursor-pointer p-0.5"
                  title="Bỏ chọn bàn"
                >
                  <X size={14} />
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {showTableMap && (
        <TableMap 
          branchId={branchId || '1'}
          branchName={branchName}
          onSelectTable={(id, isOccupied) => {
            setOrderType('AT_TABLE');
            setTableId(id);
            setIsAddingToOccupiedTable(Boolean(isOccupied));
            setShowTableMap(false);
          }}
          onPayTable={(id, total, orderObj) => {
            onOpenPayment({ orderId: id, totalAmount: Math.round(Number(total || 0)), orderData: orderObj });
            setShowTableMap(false);
          }}
          onManageTableOrders={(id) => {
            setShowTableMap(false);
            onManageTableOrders?.(id);
          }}
          onClose={() => setShowTableMap(false)}
        />
      )}

      {/* Cart Items */}
      <div className="flex-1 overflow-y-auto p-4 bg-zinc-50/50">
        {cart.length === 0 ? (
          <div className="h-full flex items-center justify-center text-zinc-400 text-sm font-medium">
            Chưa có món nào được chọn
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {cart.map((item) => (
              <div key={item.cartItemId} className="bg-white border border-zinc-200 p-3 rounded-xl flex gap-3">
                <div className="flex-1">
                  <div className="font-semibold text-zinc-900 text-sm leading-tight">{item.productName}</div>
                  <div className="text-xs text-zinc-500 mt-1">
                    {item.size && <span>{item.size}</span>}
                    {item.toppings.length > 0 && <span> + {item.toppings.map(t => t.toppingName).join(', ')}</span>}
                  </div>
                  {item.note && <div className="text-xs text-blue-600 mt-1">Ghi chú: {item.note}</div>}
                  <div className="font-bold text-zinc-900 text-sm mt-2">{formatCurrency(item.totalPrice)}</div>
                </div>

                <div className="flex flex-col justify-between items-end">
                  <button onClick={() => removeFromCart(item.cartItemId)} className="p-1 text-zinc-400 hover:text-red-500">
                    <Trash2 size={16} />
                  </button>
                  <div className="flex items-center bg-zinc-100 rounded-lg border border-zinc-200">
                    <button onClick={() => updateQuantity(item.cartItemId, -1)} className="w-7 h-7 flex items-center justify-center font-bold text-zinc-600">-</button>
                    <span className="w-6 text-center text-xs font-semibold text-zinc-900">{item.quantity}</span>
                    <button onClick={() => updateQuantity(item.cartItemId, 1)} className="w-7 h-7 flex items-center justify-center font-bold text-zinc-600">+</button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Footer Actions */}
      <div className="border-t border-zinc-200 p-4 bg-white shadow-[0_-10px_30px_rgba(0,0,0,0.03)] space-y-3">
        {/* Tạm tính */}
        <div className="flex justify-between items-center text-zinc-600 text-sm">
          <span>Tạm tính</span>
          <span className="font-semibold text-zinc-900">{formatCurrency(subtotal)}</span>
        </div>

        {/* Khối Khách hàng thành viên (Tích điểm) */}
        <div className="bg-violet-50/50 border border-violet-200/80 rounded-xl p-2 space-y-1.5">
          {selectedCustomer ? (
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs min-w-0">
                  <UserCheck size={14} className="text-violet-600 shrink-0" />
                  <span className="font-bold text-violet-900 truncate">
                    {selectedCustomer.fullName}
                  </span>
                  <span
                    className="px-1.5 py-0.5 rounded text-[10px] font-bold text-white shrink-0"
                    style={{ backgroundColor: selectedCustomer.tierColor || '#7c3aed' }}
                  >
                    {selectedCustomer.tierName} (×{selectedCustomer.tierMultiplier})
                  </span>
                  <span className="text-[11px] font-bold text-violet-700 shrink-0">
                    {selectedCustomer.totalPoints}đ
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCustomer(null);
                    setCustomerPhoneInput('');
                    setCustomerLookupMsg(null);
                    if (appliedVoucher?.customerId) {
                      setAppliedVoucher(null);
                      setVoucherInput('');
                    }
                  }}
                  className="text-violet-500 hover:text-red-600 cursor-pointer p-0.5"
                  title="Bỏ chọn khách hàng"
                >
                  <X size={14} />
                </button>
              </div>
              {selectedCustomer.note && (
                <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2 py-0.5 font-medium truncate">
                  Khẩu vị: {selectedCustomer.note}
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={customerPhoneInput}
                  onChange={(e) => {
                    setCustomerPhoneInput(e.target.value);
                    setCustomerLookupMsg(null);
                    setShowQuickRegister(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleLookupCustomer();
                    }
                  }}
                  placeholder="SĐT tích điểm thành viên..."
                  className="flex-1 min-w-0 px-2.5 py-1.5 bg-white border border-violet-200 rounded-lg text-xs focus:outline-none focus:border-violet-500"
                />
                <button
                  type="button"
                  disabled={isLookingUpCustomer || !customerPhoneInput.trim()}
                  onClick={handleLookupCustomer}
                  className="px-2.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 disabled:opacity-40 text-white text-xs font-bold shrink-0 cursor-pointer"
                >
                  {isLookingUpCustomer ? '...' : 'Tìm'}
                </button>
              </div>
              {customerLookupMsg && (
                <div className="text-[11px] text-violet-700 font-medium">{customerLookupMsg}</div>
              )}
              {showQuickRegister && (
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={quickCustName}
                    onChange={(e) => setQuickCustName(e.target.value)}
                    placeholder="Tên khách hàng mới..."
                    className="flex-1 min-w-0 px-2.5 py-1.5 bg-white border border-emerald-300 rounded-lg text-xs focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={isLookingUpCustomer || !quickCustName.trim()}
                    onClick={handleQuickRegisterCustomer}
                    className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <UserPlus size={12} /> Lưu
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {/* Khối Áp mã khuyến mãi / Voucher */}
        <div className="bg-blue-50/50 border border-blue-200/80 rounded-xl p-2.5 space-y-1.5">
          {appliedVoucher ? (
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-blue-700 min-w-0">
                <Ticket size={14} className="shrink-0" />
                <span className="truncate">
                  Voucher {appliedVoucher.code} (-{formatCurrency(appliedVoucher.discountAmount)})
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAppliedVoucher(null);
                  setVoucherInput('');
                  setVoucherError(null);
                }}
                className="p-1 rounded-md text-zinc-500 hover:bg-blue-100 hover:text-red-600 cursor-pointer"
                title="Gỡ mã khuyến mãi"
              >
                <X size={14} />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1">
                <Ticket
                  size={14}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-blue-500"
                />
                <input
                  type="text"
                  value={voucherInput}
                  onChange={(e) => {
                    setVoucherInput(e.target.value.toUpperCase());
                    if (voucherError) setVoucherError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleApplyVoucher();
                    }
                  }}
                  placeholder="Nhập mã Voucher (VD: WELCOME10, GIAM15K)..."
                  className="w-full pl-8 pr-2.5 py-1.5 text-xs font-semibold uppercase bg-white border border-blue-200 rounded-lg focus:outline-none focus:border-blue-500"
                />
              </div>
              <button
                type="button"
                disabled={isValidatingVoucher || !voucherInput.trim() || cart.length === 0}
                onClick={() => handleApplyVoucher()}
                className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold disabled:opacity-40 cursor-pointer shrink-0"
              >
                {isValidatingVoucher ? '...' : 'Áp mã'}
              </button>
            </div>
          )}

          {/* Danh sách thẻ Voucher chọn nhanh 1-chạm (không cần nhớ mã) */}
          {!appliedVoucher && availableVouchers.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 pt-0.5">
              {availableVouchers.map((v) => {
                const minOrder = Number(v.minOrderAmount || 0);
                const isEligible = cart.length > 0 && subtotal >= minOrder;
                const isPersonal = Boolean(v.customerId);
                const missing = Math.max(0, minOrder - subtotal);
                const label =
                  v.discountType === 'PERCENT'
                    ? `-${v.discountValue}%`
                    : `-${Math.round(v.discountValue / 1000)}k`;
                return (
                  <button
                    key={v.id}
                    type="button"
                    disabled={isValidatingVoucher || !isEligible}
                    onClick={() => handleApplyVoucher(v.code)}
                    title={
                      isEligible
                        ? `${v.name} (Nhấn để áp dụng ngay)`
                        : `${v.name} — Cần thêm ${formatCurrency(missing)}`
                    }
                    className={cn(
                      'shrink-0 px-2.5 py-1.5 rounded-lg border text-left transition-all flex flex-col gap-0.5',
                      isEligible
                        ? isPersonal
                          ? 'bg-violet-50 border-violet-400 hover:border-violet-600 hover:bg-violet-100 cursor-pointer shadow-2xs'
                          : 'bg-white border-blue-300 hover:border-blue-600 hover:bg-blue-50 cursor-pointer shadow-2xs'
                        : 'bg-zinc-100/80 border-zinc-200 opacity-65 cursor-not-allowed',
                    )}
                  >
                    <div className="flex items-center gap-1.5">
                      <span
                        className={cn(
                          'text-[11px] font-black tracking-wide',
                          isEligible
                            ? isPersonal
                              ? 'text-violet-800'
                              : 'text-blue-700'
                            : 'text-zinc-500',
                        )}
                      >
                        {isPersonal ? `🎁 ${v.code}` : v.code}
                      </span>
                      <span
                        className={cn(
                          'text-[10px] font-bold px-1 py-0.2 rounded',
                          isEligible
                            ? isPersonal
                              ? 'bg-violet-200 text-violet-900'
                              : 'bg-blue-100 text-blue-700'
                            : 'bg-zinc-200 text-zinc-500',
                        )}
                      >
                        {label}
                      </span>
                    </div>
                    <span className="text-[10px] text-zinc-500 leading-tight">
                      {isEligible
                        ? isPersonal
                          ? 'Ưu đãi riêng của khách'
                          : minOrder > 0
                          ? `Đơn ≥ ${Math.round(minOrder / 1000)}k`
                          : 'Áp dụng ngay'
                        : cart.length === 0
                        ? `Đơn ≥ ${Math.round(minOrder / 1000)}k`
                        : `Thiếu ${formatCurrency(missing)}`}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {voucherError && (
            <p className="text-[11px] font-medium text-red-600">{voucherError}</p>
          )}
        </div>

        {/* Khối Chiết khấu (Discount) */}
        <div className="p-3 bg-zinc-50 border border-zinc-200/80 rounded-xl space-y-2.5">
          <div className={cn('space-y-2.5 transition-opacity', appliedVoucher && 'opacity-45 pointer-events-none select-none')}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-zinc-700 flex items-center gap-1">
                <Tag size={13} className="text-blue-600" />
                Chiết khấu:
              </span>
              {/* Type Switcher: % or VNĐ */}
              <div className="inline-flex p-0.5 bg-zinc-200/70 rounded-lg text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    setDiscountType('PERCENT');
                    setDiscountInput('');
                  }}
                  className={cn(
                    "px-2 py-0.5 rounded-md transition-all cursor-pointer",
                    discountType === 'PERCENT'
                      ? "bg-white text-blue-600 shadow-xs font-bold"
                      : "text-zinc-600 hover:text-zinc-900"
                  )}
                >
                  %
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDiscountType('AMOUNT');
                    setDiscountInput('');
                  }}
                  className={cn(
                    "px-2 py-0.5 rounded-md transition-all cursor-pointer",
                    discountType === 'AMOUNT'
                      ? "bg-white text-blue-600 shadow-xs font-bold"
                      : "text-zinc-600 hover:text-zinc-900"
                  )}
                >
                  VNĐ
                </button>
              </div>
            </div>

            {/* Input field */}
            <div className="relative w-32">
              <input
                type="text"
                disabled={Boolean(appliedVoucher)}
                value={discountInput}
                onChange={(e) => handleDiscountChange(e.target.value)}
                placeholder="0"
                className="w-full pl-2.5 pr-7 py-1 text-right text-xs font-bold bg-white border border-zinc-200 rounded-lg focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 text-zinc-900"
              />
              <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs font-bold text-zinc-400 pointer-events-none">
                {discountType === 'PERCENT' ? '%' : '₫'}
              </span>
            </div>
          </div>

          {/* Quick chips when PERCENT */}
          {discountType === 'PERCENT' ? (
            <div className="flex items-center gap-1 overflow-x-auto py-0.5">
              {[0, 5, 10, 15, 20, 50].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => {
                    if (pct === 0) {
                      setDiscountInput('');
                    } else {
                      setDiscountInput(pct.toString());
                    }
                  }}
                  className={cn(
                    "px-2 py-0.5 text-[11px] font-semibold rounded-md border transition-all cursor-pointer shrink-0",
                    discountPercent === pct && discountInput !== ''
                      ? "bg-blue-600 border-blue-600 text-white shadow-xs font-bold"
                      : pct === 0 && (!discountInput || discountPercent === 0)
                      ? "bg-zinc-200 border-zinc-300 text-zinc-700 font-bold"
                      : "bg-white border-zinc-200 text-zinc-600 hover:bg-zinc-100"
                  )}
                >
                  {pct === 0 ? '0%' : `${pct}%`}
                </button>
              ))}
            </div>
          ) : (
            <div className="flex items-center gap-1 overflow-x-auto py-0.5">
              {[0, 10000, 20000, 50000, 100000].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => {
                    if (amt === 0) {
                      setDiscountInput('');
                    } else {
                      const capped = Math.min(subtotal, amt);
                      setDiscountInput(capped.toLocaleString('vi-VN'));
                    }
                  }}
                  className={cn(
                    "px-2 py-0.5 text-[11px] font-semibold rounded-md border transition-all cursor-pointer shrink-0",
                    discountAmount === amt && discountInput !== ''
                      ? "bg-blue-600 border-blue-600 text-white shadow-xs font-bold"
                      : amt === 0 && (!discountInput || discountAmount === 0)
                      ? "bg-zinc-200 border-zinc-300 text-zinc-700 font-bold"
                      : "bg-white border-zinc-200 text-zinc-600 hover:bg-zinc-100"
                  )}
                >
                  {amt === 0 ? '0 ₫' : `${(amt / 1000).toLocaleString('vi-VN')}k`}
                </button>
              ))}
            </div>
          )}
          </div>

          {/* If discount applied, show discount deduction line */}
          {discountAmount > 0 && (
            <div className="flex justify-between items-center text-xs text-emerald-600 font-semibold pt-1 border-t border-zinc-200/60">
              <span>
                Giảm trừ {discountType === 'PERCENT' ? `(${discountPercent}%)` : ''}:
              </span>
              <span>-{formatCurrency(discountAmount)}</span>
            </div>
          )}
        </div>

        {/* Tổng thanh toán */}
        <div className="flex justify-between items-center pt-1">
          <span className="font-bold text-base text-zinc-900">Tổng thanh toán</span>
          <span className="text-2xl font-bold text-blue-600">{formatCurrency(finalTotal)}</span>
        </div>

        {/* Cảnh báo khi Admin đang ở chế độ Tất cả chi nhánh */}
        {isAllBranchesMode && (
          <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs font-bold flex items-center gap-2">
            <AlertTriangle size={16} className="text-amber-600 shrink-0" />
            <span>Vui lòng chọn một chi nhánh cụ thể để thực hiện bán hàng</span>
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex gap-2 pt-1">
          <button 
            type="button"
            onClick={handleHoldOrder}
            disabled={isAllBranchesMode || cart.length === 0}
            className="flex-1 py-3 bg-blue-50/60 hover:bg-blue-100 text-blue-700 border border-blue-200 font-bold rounded-xl flex items-center justify-center gap-1.5 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer text-xs sm:text-sm shadow-xs active:scale-95"
            title={isAllBranchesMode ? "Vui lòng chọn một chi nhánh cụ thể để thực hiện bán hàng" : "Lưu tạm hóa đơn hiện tại vào danh sách chờ"}
          >
            <BookmarkPlus size={17} />
            <span>Lưu tạm</span>
          </button>
          {orderType === 'AT_TABLE' && (
            <button 
              type="button"
              onClick={handleSendToKitchen}
              disabled={isAllBranchesMode || isSubmitting || cart.length === 0}
              className={cn(
                "py-3 font-bold rounded-xl flex items-center justify-center gap-1.5 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer text-xs sm:text-sm active:scale-95",
                isAddingToOccupiedTable
                  ? "flex-[1.6] bg-emerald-600 hover:bg-emerald-700 text-white shadow-md shadow-emerald-600/20"
                  : "flex-1 bg-zinc-100 text-zinc-900 hover:bg-zinc-200"
              )}
              title={
                isAllBranchesMode
                  ? "Vui lòng chọn một chi nhánh cụ thể để thực hiện bán hàng"
                  : isAddingToOccupiedTable
                  ? `Gửi món gọi thêm cho Bàn ${tableId}`
                  : "Gửi đơn cho bếp"
              }
            >
              <Send size={16} /> {isAddingToOccupiedTable && tableId ? `Gửi bếp (Bàn ${tableId})` : 'Gửi bếp'}
            </button>
          )}
          {!isAddingToOccupiedTable && (
            <button 
              type="button"
              onClick={handlePaymentClick}
              disabled={isAllBranchesMode || isSubmitting || cart.length === 0}
              className="flex-[1.4] py-3 bg-blue-600 text-white font-bold rounded-xl flex items-center justify-center gap-1.5 hover:bg-blue-700 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shadow-md shadow-blue-600/20 text-xs sm:text-sm active:scale-95"
              title={isAllBranchesMode ? "Vui lòng chọn một chi nhánh cụ thể để thực hiện bán hàng" : "Thanh toán đơn hàng"}
            >
              <CreditCard size={16} /> Thanh toán
            </button>
          )}
        </div>
      </div>

      <SuccessModal
        isOpen={!!successMsg}
        onClose={() => setSuccessMsg(null)}
        title={successMsg?.title}
        message={successMsg?.message || ''}
        subMessage={successMsg?.subMessage}
      />

      <WarningModal
        isOpen={!!warningMsg}
        onClose={() => setWarningMsg(null)}
        title={warningMsg?.title}
        message={warningMsg?.message || ''}
      />

      <ErrorModal
        isOpen={!!errorMsg}
        onClose={() => setErrorMsg(null)}
        title={errorMsg?.title}
        error={errorMsg?.error || ''}
      />
    </div>
  );
};
