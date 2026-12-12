import React, { useState, useEffect } from 'react';
import { X, CheckCircle2, UserCheck } from 'lucide-react';
import { formatCurrency, cn } from '../lib/utils';
import api from '../lib/axios';
import { useCart } from '../context/CartContext';
import { Receipt } from './Receipt';
import { io } from 'socket.io-client';
import { ErrorModal, WarningModal } from './ui/Modals';

interface PaymentModalProps {
  orderId?: string;
  orderData?: any;
  totalAmount: number;
  onClose: () => void;
  onSuccess: () => void;
}

export const PaymentModal: React.FC<PaymentModalProps> = ({ orderId, orderData, totalAmount, onClose, onSuccess }) => {
  const normalizedTotal = Math.round(Number(totalAmount) || 0);

  const formatAmountInput = (val: number | string): string => {
    const digits = val.toString().replace(/\D/g, '');
    if (!digits) return '';
    return Number(digits).toLocaleString('vi-VN') + ' đ';
  };

  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'BANK_TRANSFER'>('CASH');
  const [amountPaidStr, setAmountPaidStr] = useState(formatAmountInput(normalizedTotal));
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [completedOrder, setCompletedOrder] = useState<any>(null);
  const [payOsQr, setPayOsQr] = useState<string>('');
  const [payOsCheckoutUrl, setPayOsCheckoutUrl] = useState<string>('');
  const [payOsRawQr, setPayOsRawQr] = useState<string>('');
  const [orderCode, setOrderCode] = useState<number | null>(orderData?.orderCode || orderData?.orders?.[0]?.orderCode || null);
  const [activeOrderId, setActiveOrderId] = useState<string | null>(orderId || null);
  const [tempQrCreatedId, setTempQrCreatedId] = useState<string | null>(null);
  const [warningMsg, setWarningMsg] = useState<{ title?: string; message: string } | null>(null);
  const [errorMsg, setErrorMsg] = useState<{ title?: string; error: string } | null>(null);
  const { clearCart } = useCart();

  // Tra cứu nhanh khách hàng thành viên ngay lúc thanh toán (hữu ích khi thanh toán bàn từ Sơ đồ bàn)
  const existingCustomerId: string | undefined =
    orderData?.customerId || orderData?.orders?.find((o: any) => o.customerId)?.customerId || undefined;
  const existingCustomerPhone: string | undefined =
    orderData?.customerPhone || orderData?.orders?.find((o: any) => o.customerPhone)?.customerPhone || undefined;

  const [modalPhoneInput, setModalPhoneInput] = useState<string>('');
  const [modalCustomer, setModalCustomer] = useState<{
    id: string;
    phone: string;
    fullName: string;
    tierName: string;
    totalPoints: number;
  } | null>(null);
  const [modalCustMsg, setModalCustMsg] = useState<string | null>(null);
  const [isLookingUpModalCust, setIsLookingUpModalCust] = useState<boolean>(false);

  const resolvedCustomerId = modalCustomer?.id || existingCustomerId;
  const resolvedCustomerPhone = modalCustomer?.phone || existingCustomerPhone;

  const handleModalLookupCustomer = async () => {
    const digits = modalPhoneInput.replace(/[^\d]/g, '').trim();
    if (!digits || digits.length < 9) {
      setModalCustMsg('Nhập SĐT hợp lệ (9–11 số)');
      return;
    }
    setIsLookingUpModalCust(true);
    setModalCustMsg(null);
    try {
      const res = await api.get(`/customers/lookup?phone=${encodeURIComponent(digits)}`);
      if (res.data && res.data.id) {
        setModalCustomer(res.data);
      } else {
        setModalCustomer(null);
        setModalCustMsg('Chưa có SĐT này trong hệ thống thành viên.');
      }
    } catch {
      setModalCustomer(null);
      setModalCustMsg('Không thể tra cứu SĐT lúc này.');
    } finally {
      setIsLookingUpModalCust(false);
    }
  };

  useEffect(() => {
    if (orderId) {
      setActiveOrderId(orderId);
    }
  }, [orderId]);

  useEffect(() => {
    if (orderData?.orderCode) {
      setOrderCode(orderData.orderCode);
    } else if (orderData?.orders?.[0]?.orderCode) {
      setOrderCode(orderData.orders[0].orderCode);
    }
  }, [orderData]);

  useEffect(() => {
    setAmountPaidStr(formatAmountInput(normalizedTotal));
  }, [normalizedTotal]);

  const amountPaid = parseInt(amountPaidStr.replace(/\D/g, '') || '0', 10);
  const changeAmount = amountPaid - normalizedTotal;

  const handleClose = async () => {
    if (tempQrCreatedId) {
      try {
        await api.delete(`/orders/${tempQrCreatedId}`);
      } catch (e) {
        console.warn('Could not delete temporary QR order', e);
      }
    }
    onClose();
  };

  const isSuccessRef = React.useRef(isSuccess);
  const isSubmittingRef = React.useRef(isSubmitting);
  const paymentMethodRef = React.useRef(paymentMethod);
  const orderDataRef = React.useRef(orderData);
  const normalizedTotalRef = React.useRef(normalizedTotal);
  const orderCodeRef = React.useRef(orderCode);
  const resolvedCustomerRef = React.useRef<{ id?: string; phone?: string }>({
    id: resolvedCustomerId,
    phone: resolvedCustomerPhone,
  });

  useEffect(() => {
    resolvedCustomerRef.current = {
      id: resolvedCustomerId,
      phone: resolvedCustomerPhone,
    };
  }, [resolvedCustomerId, resolvedCustomerPhone]);

  useEffect(() => {
    isSuccessRef.current = isSuccess;
  }, [isSuccess]);

  useEffect(() => {
    isSubmittingRef.current = isSubmitting;
  }, [isSubmitting]);

  useEffect(() => {
    paymentMethodRef.current = paymentMethod;
  }, [paymentMethod]);

  useEffect(() => {
    orderDataRef.current = orderData;
  }, [orderData]);

  useEffect(() => {
    normalizedTotalRef.current = normalizedTotal;
  }, [normalizedTotal]);

  useEffect(() => {
    orderCodeRef.current = orderCode;
  }, [orderCode]);

  useEffect(() => {
    const userStr = localStorage.getItem('pos_user');
    const user = userStr ? JSON.parse(userStr) : null;
    const branchId =
      orderDataRef.current?.branchId ||
      localStorage.getItem('pos_active_branch_id') ||
      user?.branchId ||
      '1';
    const socketUrl =
      import.meta.env.VITE_SOCKET_URL ||
      import.meta.env.VITE_API_GATEWAY_URL ||
      'http://localhost:3000';
    const socket = io(socketUrl, {
      transports: ['websocket', 'polling'],
    });

    socket.on('connect', () => {
      socket.emit('joinBranchRoom', branchId.toString());
    });

    socket.on('order:paid', async (data: any) => {
      // If already marked success, submitting in progress, or cashier is processing CASH, do NOT overwrite!
      if (isSuccessRef.current || isSubmittingRef.current || paymentMethodRef.current === 'CASH') {
        return;
      }

      const targetId = activeOrderId || orderId;
      if (targetId && data.orderId === targetId && data.status === 'COMPLETED') {
        setTempQrCreatedId(null);
        const curOrderData = orderDataRef.current;
        const curTotal = normalizedTotalRef.current;

        // If paying for a table with multiple orders, complete remaining table orders
        if (curOrderData?.orderIds && curOrderData.orderIds.length > 0) {
          let tablePointsEarned = 0;
          try {
            const userStr = localStorage.getItem('pos_user');
            const user = userStr ? JSON.parse(userStr) : null;
            const payTableRes = await api.post('/orders/pay-table', {
              branchId,
              tableId: curOrderData.tableId,
              orderIds: curOrderData.orderIds,
              paymentMethod: 'BANK_TRANSFER',
              amountPaid: curTotal,
              cashierId: user?.id || user?.sub,
              customerId: resolvedCustomerRef.current.id || undefined,
              customerPhone: resolvedCustomerRef.current.phone || undefined,
            });
            tablePointsEarned = payTableRes.data?.pointsEarned || 0;
          } catch (err) {
            console.warn('pay-table call during socket order:paid:', err);
          }

          setCompletedOrder({
            id: curOrderData.orderIds[0],
            orderCode: orderCodeRef.current || curOrderData.orderCode || curOrderData.orders?.[0]?.orderCode || undefined,
            tableId: curOrderData.tableId,
            orderType: 'AT_TABLE',
            branchId,
            items: curOrderData.items,
            discountPercent: curOrderData.discountPercent || 0,
            voucherCode: curOrderData.voucherCode || undefined,
            customerPhone: resolvedCustomerRef.current.phone || undefined,
            pointsEarned: tablePointsEarned,
            totalAmount: curOrderData.totalAmount || curTotal,
            finalAmount: curTotal,
            createdAt: new Date().toISOString(),
            payment: { paymentMethod: 'BANK_TRANSFER', amount: curTotal }
          });
        } else if (curOrderData?.items && curOrderData.items.length > 0) {
          let qrPointsEarned = Number(data?.pointsEarned || 0);
          let qrCustomerPhone = resolvedCustomerRef.current.phone || undefined;
          if (!qrPointsEarned && qrCustomerPhone) {
            try {
              const latestRes = await api.get(`/orders?branchId=${branchId}`);
              const updated = (latestRes.data || []).find((o: any) => o.id === targetId);
              if (updated) {
                qrPointsEarned = Number(updated.pointsEarned || 0);
                qrCustomerPhone = updated.customerPhone || qrCustomerPhone;
              }
            } catch {}
          }
          setCompletedOrder({
            id: targetId,
            orderCode: orderCodeRef.current || curOrderData.orderCode || undefined,
            tableId: curOrderData.tableId,
            orderType: curOrderData.orderType || 'TAKE_AWAY',
            branchId: curOrderData.branchId || branchId,
            items: curOrderData.items,
            discountPercent: curOrderData.discountPercent || 0,
            voucherCode: curOrderData.voucherCode || undefined,
            customerPhone: qrCustomerPhone,
            pointsEarned: qrPointsEarned,
            totalAmount: curOrderData.totalAmount || curTotal,
            finalAmount: curTotal,
            createdAt: new Date().toISOString(),
            payment: { paymentMethod: 'BANK_TRANSFER', amount: curTotal }
          });
        } else {
          try {
            const res = await api.get(`/orders?branchId=${branchId}`);
            const foundOrder = res.data.find((o: any) => o.id === targetId);
            if (foundOrder) {
              let itemsToUse = foundOrder.items || [];
              let totalAmountToUse = foundOrder.totalAmount || curTotal;
              if (foundOrder.tableId && foundOrder.orderType === 'AT_TABLE') {
                const tableOrders = res.data.filter((o: any) => o.tableId === foundOrder.tableId && o.orderType === 'AT_TABLE');
                if (tableOrders.length > 1) {
                  itemsToUse = tableOrders.flatMap((o: any) => o.items || []);
                  totalAmountToUse = tableOrders.reduce((sum: number, o: any) => sum + Number(o.totalAmount || 0), 0);
                }
              }
              setCompletedOrder({ 
                ...foundOrder, 
                items: itemsToUse,
                totalAmount: totalAmountToUse,
                discountPercent: foundOrder.discountPercent || curOrderData?.discountPercent || 0, 
                finalAmount: curTotal, 
                payment: { paymentMethod: 'BANK_TRANSFER', amount: curTotal } 
              });
            }
          } catch (e) {
            console.error("Could not fetch order for receipt", e);
          }
        }
        setIsSuccess(true);
        clearCart();
      }
    });

    return () => {
      socket.disconnect();
    };
  }, [orderId, activeOrderId, clearCart]);

  const payOsInitKeyRef = React.useRef<string | null>(null);

  // Auto set amount paid to total if bank transfer & generate PayOS QR
  useEffect(() => {
    if (paymentMethod === 'BANK_TRANSFER') {
      setAmountPaidStr(formatAmountInput(normalizedTotal));

      const sessionKey = `${orderId || 'new'}-${normalizedTotal}`;
      if (payOsInitKeyRef.current === sessionKey) {
        return;
      }
      payOsInitKeyRef.current = sessionKey;

      const initPayOs = async () => {
        try {
          let targetOrderId = activeOrderId || orderId;
          let targetOrderCode = orderCode;

          // If no order created yet and we have orderData, create it now for VietQR
          if (!targetOrderId && orderData) {
            const userStr = localStorage.getItem('pos_user');
            const user = userStr ? JSON.parse(userStr) : null;
            const branchId =
              orderData.branchId ||
              localStorage.getItem('pos_active_branch_id') ||
              user?.branchId ||
              '1';

            const res = await api.post('/orders', {
              ...orderData,
              branchId,
              totalAmount: orderData.totalAmount || normalizedTotal,
              finalAmount: normalizedTotal,
              discountPercent: orderData.discountPercent || 0,
              paymentMethod: 'BANK_TRANSFER',
              cashierId: user?.id || user?.sub,
            });
            const newOrder = res.data;
            targetOrderId = newOrder.id;
            targetOrderCode = newOrder.orderCode;
            setActiveOrderId(newOrder.id);
            setTempQrCreatedId(newOrder.id);
            setOrderCode(newOrder.orderCode);
          }

          if (targetOrderId && !targetOrderCode) {
            const userStr = localStorage.getItem('pos_user');
            const user = userStr ? JSON.parse(userStr) : null;
            const branchId =
              orderData?.branchId ||
              localStorage.getItem('pos_active_branch_id') ||
              user?.branchId ||
              '1';
            const resOrder = await api.get(`/orders?branchId=${branchId}`);
            const foundOrder = resOrder.data.find((o: any) => o.id === targetOrderId);
            if (foundOrder && foundOrder.orderCode) {
              targetOrderCode = foundOrder.orderCode;
              setOrderCode(targetOrderCode);
            }
          }

          if (targetOrderId && targetOrderCode) {
            const res = await api.post('/payments/payos/create', {
              orderId: targetOrderId,
              orderCode: targetOrderCode,
              totalAmount: normalizedTotal
            });
            const data = res.data;
            const desc = data.description || `Thanh toan DON ${targetOrderCode}`;
            const bin = data.bin || '970422';
            const accNo = data.accountNumber;
            const accName = data.accountName || 'PHAN NHAT QUANG';
            const amount = data.amount || normalizedTotal;

            // Only build VietQR image URL when PayOS returned an active virtual account
            const qrUrl =
              data.qrUrl ||
              (accNo
                ? `https://img.vietqr.io/image/${bin}-${accNo}-compact2.png?amount=${amount}&addInfo=${encodeURIComponent(desc)}&accountName=${encodeURIComponent(accName)}`
                : data.qrCode
                  ? `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(data.qrCode)}`
                  : '');

            setPayOsQr(qrUrl);
            if (data.qrCode) {
              setPayOsRawQr(data.qrCode);
            }
            if (data.checkoutUrl) {
              setPayOsCheckoutUrl(data.checkoutUrl);
            }
          }
        } catch (e) {
          console.error('Failed to init PayOS', e);
          payOsInitKeyRef.current = null;
          setErrorMsg({
            title: 'Không thể tạo mã QR thanh toán',
            error: 'Không thể kết nối PayOS để tạo mã QR cho đơn hàng này. Vui lòng thử lại hoặc chọn thanh toán tiền mặt.'
          });
        }
      };
      initPayOs();
    }
  }, [paymentMethod, normalizedTotal, orderId, orderData]);

  // Fallback Polling for PayOS
  useEffect(() => {
    if (paymentMethod === 'BANK_TRANSFER' && orderCode && !isSuccess) {
      const interval = setInterval(async () => {
        try {
          const res = await api.post('/payments/payos/status', { orderCode });
          if (res.data && res.data.paid) {
            setTempQrCreatedId(null);
            const userStr = localStorage.getItem('pos_user');
            const user = userStr ? JSON.parse(userStr) : null;
            const branchId = user?.branchId || 1;

            if (orderData?.orderIds && orderData.orderIds.length > 0) {
              try {
                await api.post('/orders/pay-table', {
                  branchId,
                  tableId: orderData.tableId,
                  orderIds: orderData.orderIds,
                  paymentMethod: 'BANK_TRANSFER',
                  amountPaid: normalizedTotal,
                  cashierId: user?.id || user?.sub,
                });
              } catch (err) {
                console.warn('pay-table call during QR status check:', err);
              }
              setCompletedOrder({
                id: orderData.orderIds[0],
                orderCode: orderCode || orderData.orderCode || orderData.orders?.[0]?.orderCode || undefined,
                tableId: orderData.tableId,
                orderType: 'AT_TABLE',
                branchId,
                items: orderData.items,
                discountPercent: orderData.discountPercent || 0,
                finalAmount: normalizedTotal,
                totalAmount: orderData.totalAmount || normalizedTotal,
                createdAt: new Date().toISOString(),
                payment: { paymentMethod: 'BANK_TRANSFER', amount: normalizedTotal }
              });
            } else if (orderData?.items && orderData.items.length > 0) {
              const targetId = activeOrderId || orderId || 'ORDER';
              setCompletedOrder({
                id: targetId,
                orderCode: orderCode || orderData.orderCode || undefined,
                tableId: orderData.tableId,
                orderType: orderData.orderType || 'TAKE_AWAY',
                branchId: orderData.branchId || branchId,
                items: orderData.items,
                discountPercent: orderData.discountPercent || 0,
                totalAmount: orderData.totalAmount || normalizedTotal,
                finalAmount: normalizedTotal,
                createdAt: new Date().toISOString(),
                payment: { paymentMethod: 'BANK_TRANSFER', amount: normalizedTotal }
              });
            } else {
              const resOrder = await api.get(`/orders?branchId=${branchId}`);
              const targetId = activeOrderId || orderId;
              const foundOrder = resOrder.data.find((o: any) => o.id === targetId);
              if (foundOrder) {
                let itemsToUse = foundOrder.items || [];
                let totalAmountToUse = foundOrder.totalAmount || normalizedTotal;
                if (foundOrder.tableId && foundOrder.orderType === 'AT_TABLE') {
                  const tableOrders = resOrder.data.filter((o: any) => o.tableId === foundOrder.tableId && o.orderType === 'AT_TABLE');
                  if (tableOrders.length > 1) {
                    itemsToUse = tableOrders.flatMap((o: any) => o.items || []);
                    totalAmountToUse = tableOrders.reduce((sum: number, o: any) => sum + Number(o.totalAmount || 0), 0);
                  }
                }
                setCompletedOrder({ 
                  ...foundOrder, 
                  items: itemsToUse,
                  totalAmount: totalAmountToUse,
                  discountPercent: foundOrder.discountPercent || orderData?.discountPercent || 0, 
                  finalAmount: normalizedTotal, 
                  payment: { paymentMethod: 'BANK_TRANSFER', amount: normalizedTotal } 
                });
              }
            }
            setIsSuccess(true);
            clearCart();
          }
        } catch (e) {
          console.error('Polling payment status failed', e);
        }
      }, 3000); // Check every 3 seconds
      return () => clearInterval(interval);
    }
  }, [paymentMethod, orderCode, isSuccess, orderId, activeOrderId, normalizedTotal, clearCart, orderData]);

  const handlePayment = async () => {
    if (amountPaid < normalizedTotal) {
      setWarningMsg({
        title: 'Chưa đủ tiền',
        message: 'Số tiền khách đưa chưa đủ so với tổng giá trị đơn hàng!'
      });
      return;
    }
    
    setIsSubmitting(true);
    isSubmittingRef.current = true;
    try {
      let targetOrderId = activeOrderId || orderId;
      let orderToComplete: any = null;

      if (orderData?.orderIds && orderData.orderIds.length > 0) {
        const userStr = localStorage.getItem('pos_user');
        const user = userStr ? JSON.parse(userStr) : null;
        const branchId = user?.branchId || orderData.branchId || '1';

        const payTableRes = await api.post('/orders/pay-table', {
          branchId,
          tableId: orderData.tableId,
          orderIds: orderData.orderIds,
          paymentMethod,
          amountPaid,
          cashierId: user?.id || user?.sub,
          customerId: resolvedCustomerId || undefined,
          customerPhone: resolvedCustomerPhone || undefined,
        });

        setTempQrCreatedId(null);
        setCompletedOrder({
          id: orderData.orderIds[0],
          orderCode: orderCode || orderData.orderCode || orderData.orders?.[0]?.orderCode || undefined,
          tableId: orderData.tableId,
          orderType: 'AT_TABLE',
          branchId,
          items: orderData.items,
          discountPercent: orderData.discountPercent || 0,
          voucherCode: orderData.voucherCode || undefined,
          customerPhone: resolvedCustomerPhone || undefined,
          pointsEarned: payTableRes.data?.pointsEarned || 0,
          totalAmount: orderData.totalAmount || normalizedTotal,
          finalAmount: normalizedTotal,
          createdAt: new Date().toISOString(),
          payment: { paymentMethod, amount: paymentMethod === 'CASH' ? amountPaid : normalizedTotal }
        });
      } else {
        // If new order from cart, create it now with current items
        if (!targetOrderId && orderData) {
          const userStr = localStorage.getItem('pos_user');
          const user = userStr ? JSON.parse(userStr) : null;
          const branchId = user?.branchId || orderData.branchId || '1';

          const createRes = await api.post('/orders', {
            ...orderData,
            branchId,
            totalAmount: orderData.totalAmount || normalizedTotal,
            finalAmount: normalizedTotal,
            discountPercent: orderData.discountPercent || 0,
            paymentMethod,
            cashierId: user?.id || user?.sub,
          });
          orderToComplete = createRes.data;
          targetOrderId = orderToComplete.id;
          setActiveOrderId(targetOrderId || null);
        }

        if (targetOrderId) {
          const userStr = localStorage.getItem('pos_user');
          const user = userStr ? JSON.parse(userStr) : null;

          const payRes = await api.post(`/orders/${targetOrderId}/pay`, {
            paymentMethod,
            amountPaid,
            discountPercent: orderData?.discountPercent || 0,
            finalAmount: normalizedTotal,
            cashierId: user?.id || user?.sub,
            customerId: resolvedCustomerId || orderToComplete?.customerId || undefined,
            customerPhone: resolvedCustomerPhone || orderToComplete?.customerPhone || undefined,
          });
          const paidOrderData = payRes.data || {};

          // Clear tempQrCreatedId so handleClose won't delete the completed order
          setTempQrCreatedId(null);

          if (orderData?.items && orderData.items.length > 0) {
            setCompletedOrder({
              id: targetOrderId,
              orderCode: orderCode || orderToComplete?.orderCode || orderData.orderCode || undefined,
              tableId: orderData.tableId,
              orderType: orderData.orderType || 'TAKE_AWAY',
              branchId: orderData.branchId || '1',
              items: orderData.items,
              discountPercent: orderData.discountPercent || 0,
              voucherCode: paidOrderData.voucherCode || orderToComplete?.voucherCode || orderData.voucherCode || undefined,
              customerPhone: paidOrderData.customerPhone || resolvedCustomerPhone || undefined,
              pointsEarned: paidOrderData.pointsEarned || 0,
              totalAmount: orderData.totalAmount || normalizedTotal,
              finalAmount: normalizedTotal,
              createdAt: new Date().toISOString(),
              payment: { paymentMethod, amount: paymentMethod === 'CASH' ? amountPaid : normalizedTotal }
            });
          } else {
            // Fetch the order to get full details for the receipt
            try {
              const userStr = localStorage.getItem('pos_user');
              const user = userStr ? JSON.parse(userStr) : null;
              const res = await api.get(`/orders?branchId=${user?.branchId || 1}`);
              const foundOrder = res.data.find((o: any) => o.id === targetOrderId);
              if (foundOrder) {
                let itemsToUse = foundOrder.items || [];
                let totalAmountToUse = foundOrder.totalAmount || normalizedTotal;
                if (foundOrder.tableId && foundOrder.orderType === 'AT_TABLE') {
                  const tableOrders = res.data.filter((o: any) => o.tableId === foundOrder.tableId && o.orderType === 'AT_TABLE');
                  if (tableOrders.length > 1) {
                    itemsToUse = tableOrders.flatMap((o: any) => o.items || []);
                    totalAmountToUse = tableOrders.reduce((sum: number, o: any) => sum + Number(o.totalAmount || 0), 0);
                  }
                }
                setCompletedOrder({
                  ...foundOrder,
                  items: itemsToUse,
                  totalAmount: totalAmountToUse,
                  discountPercent: foundOrder.discountPercent || orderData?.discountPercent || 0,
                  finalAmount: normalizedTotal,
                  payment: { paymentMethod, amount: paymentMethod === 'CASH' ? amountPaid : normalizedTotal }
                });
              } else if (orderToComplete) {
                setCompletedOrder({
                  ...orderToComplete,
                  discountPercent: orderData?.discountPercent || 0,
                  finalAmount: normalizedTotal,
                  payment: { paymentMethod, amount: paymentMethod === 'CASH' ? amountPaid : normalizedTotal }
                });
              }
            } catch (e) {
              console.error("Could not fetch order for receipt", e);
              if (orderToComplete) {
                setCompletedOrder({
                  ...orderToComplete,
                  discountPercent: orderData?.discountPercent || 0,
                  finalAmount: normalizedTotal,
                  payment: { paymentMethod, amount: paymentMethod === 'CASH' ? amountPaid : normalizedTotal }
                });
              }
            }
          }
        }
      }

      setIsSuccess(true);
      clearCart();
    } catch (error) {

      console.error(error);
      setErrorMsg({
        title: 'Thanh toán thất bại',
        error: 'Thanh toán thất bại! Vui lòng kiểm tra lại quyền thu ngân hoặc kết nối máy chủ.'
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isSuccess) {
    const user = JSON.parse(localStorage.getItem('pos_user') || '{}');
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm print:bg-white print:static print:inset-auto">
        <div className="bg-white rounded-2xl w-full max-w-sm p-8 flex flex-col items-center shadow-2xl print:hidden">
          <CheckCircle2 size={64} className="text-emerald-500 mb-4" strokeWidth={1.5} />
          <h2 className="text-2xl font-bold text-zinc-900 mb-2">Thanh toán thành công!</h2>
          <p className="text-zinc-500 mb-6 text-center">Hóa đơn đã được ghi nhận vào hệ thống.</p>
          <div className="flex flex-col gap-3 w-full">
            <button 
              onClick={() => {
                if (completedOrder) {
                  setTimeout(() => window.print(), 150);
                } else {
                  setWarningMsg({
                    title: 'Đang tải hóa đơn',
                    message: 'Đang tải dữ liệu hóa đơn, vui lòng thử lại sau giây lát!'
                  });
                }
              }}
              className="w-full py-3 bg-zinc-100 text-zinc-700 font-bold rounded-xl active:scale-95 transition-transform hover:bg-zinc-200 disabled:opacity-50"
            >
              In Hóa Đơn
            </button>
            <button 
              onClick={onSuccess}
              className="w-full py-3 bg-blue-600 text-white font-bold rounded-xl active:scale-95 transition-transform hover:bg-blue-700 shadow-md shadow-blue-600/20"
            >
              Đóng & Bắt đầu đơn mới
            </button>
          </div>
        </div>

        {/* Hidden printable receipt */}
        {completedOrder && <Receipt order={completedOrder} user={user} />}
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="bg-white rounded-2xl w-full max-w-md max-h-[92vh] flex flex-col overflow-hidden shadow-2xl animate-in zoom-in-95 duration-200">
        <div className="px-6 py-4 border-b border-zinc-200 flex items-center justify-between shrink-0">
          <h2 className="text-lg font-bold text-zinc-900">Thanh Toán Đơn Hàng</h2>
          <button onClick={handleClose} className="p-1 text-zinc-400 hover:text-zinc-900">
            <X size={20} />
          </button>
        </div>

        <div className="p-6 overflow-y-auto flex-1 space-y-5">
          {/* Summary Card */}
          <div className="bg-blue-50/70 p-4 rounded-2xl border border-blue-100 flex justify-between items-center">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-blue-700 block mb-0.5">Tổng Cần Thu</span>
              <span className="text-xs text-zinc-500">Số tiền khách cần thanh toán</span>
            </div>
            <span className="text-2xl font-extrabold text-blue-600">{formatCurrency(normalizedTotal)}</span>
          </div>

          {/* Thành viên tích điểm ngay tại bước thanh toán */}
          {resolvedCustomerPhone ? (
            <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs">
              <div className="flex items-center gap-2 font-semibold">
                <UserCheck size={15} className="text-emerald-600 shrink-0" />
                <span>
                  Tích điểm thành viên: <b>{modalCustomer ? `${modalCustomer.fullName} (${modalCustomer.phone})` : resolvedCustomerPhone}</b>
                </span>
              </div>
              {modalCustomer && (
                <button
                  type="button"
                  onClick={() => {
                    setModalCustomer(null);
                    setModalPhoneInput('');
                  }}
                  className="text-emerald-700 hover:text-red-600 font-bold ml-2 cursor-pointer"
                >
                  Đổi
                </button>
              )}
            </div>
          ) : (
            <div className="bg-zinc-50 border border-zinc-200 rounded-xl p-3">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                Tích điểm thành viên (nếu khách đọc SĐT tại quầy)
              </label>
              <div className="flex gap-1.5">
                <input
                  type="tel"
                  value={modalPhoneInput}
                  onChange={(e) => {
                    setModalPhoneInput(e.target.value);
                    setModalCustMsg(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleModalLookupCustomer();
                    }
                  }}
                  placeholder="Nhập SĐT khách hàng..."
                  className="flex-1 px-3 py-1.5 text-xs bg-white border border-zinc-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  type="button"
                  onClick={handleModalLookupCustomer}
                  disabled={isLookingUpModalCust}
                  className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-900 text-white text-xs font-bold rounded-lg disabled:opacity-50 cursor-pointer"
                >
                  {isLookingUpModalCust ? '...' : 'Gắn SĐT'}
                </button>
              </div>
              {modalCustMsg && (
                <p className="text-[11px] text-amber-700 mt-1">{modalCustMsg}</p>
              )}
            </div>
          )}

          <div>
            <label className="block text-sm font-semibold text-zinc-900 mb-3">Phương thức thanh toán</label>
            <div className="grid grid-cols-2 gap-3">
              <button 
                onClick={() => setPaymentMethod('CASH')}
                className={cn("py-3 rounded-xl font-semibold border-2 transition-colors", paymentMethod === 'CASH' ? "border-blue-600 bg-blue-50 text-blue-700" : "border-zinc-200 bg-white text-zinc-600")}
              >
                Tiền mặt
              </button>
              <button 
                onClick={() => setPaymentMethod('BANK_TRANSFER')}
                className={cn("py-3 rounded-xl font-semibold border-2 transition-colors", paymentMethod === 'BANK_TRANSFER' ? "border-blue-600 bg-blue-50 text-blue-700" : "border-zinc-200 bg-white text-zinc-600")}
              >
                Chuyển khoản (QR)
              </button>
            </div>
          </div>

          {paymentMethod === 'CASH' ? (
            <div>
              <div className="flex justify-between items-center mb-2">
                <label className="block text-sm font-semibold text-zinc-900">Tiền khách đưa</label>
                <button
                  type="button"
                  onClick={() => setAmountPaidStr(formatAmountInput(normalizedTotal))}
                  className={cn(
                    "px-2.5 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer",
                    amountPaid === normalizedTotal
                      ? "bg-blue-600 text-white shadow-sm"
                      : "bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200"
                  )}
                >
                  Đúng số tiền ({formatCurrency(normalizedTotal)})
                </button>
              </div>
              <input 
                type="text" 
                value={amountPaidStr}
                onChange={(e) => {
                  const inputVal = e.target.value;
                  let digits = inputVal.replace(/\D/g, '');
                  if (inputVal.length < amountPaidStr.length && digits === amountPaidStr.replace(/\D/g, '')) {
                    digits = digits.slice(0, -1);
                  }
                  if (!digits) {
                    setAmountPaidStr('');
                  } else {
                    setAmountPaidStr(formatAmountInput(digits));
                  }
                }}
                className="w-full px-4 py-3 bg-zinc-50 border border-zinc-200 rounded-xl text-lg font-bold text-zinc-900 focus:outline-none focus:border-blue-500 focus:bg-white"
                placeholder="0 đ"
              />
              <div className="mt-3">
                <p className="text-xs font-semibold text-zinc-500 mb-2">Chọn nhanh mệnh giá tiền mặt:</p>
                <div className="grid grid-cols-3 gap-2">
                  {[10000, 20000, 50000, 100000, 200000, 500000].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setAmountPaidStr(formatAmountInput(val))}
                      className={cn(
                        "py-2.5 px-2 text-xs font-bold rounded-xl border transition-all text-center cursor-pointer active:scale-95",
                        amountPaid === val
                          ? "bg-blue-600 border-blue-600 text-white shadow-sm"
                          : "bg-zinc-50 border-zinc-200 text-zinc-700 hover:bg-zinc-100 hover:border-zinc-300"
                      )}
                    >
                      {formatCurrency(val)}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="mb-6 flex flex-col items-center">
              <div className="p-3 bg-white border-2 border-blue-100 rounded-2xl shadow-sm mb-3 min-h-[192px] flex items-center justify-center">
                {payOsQr ? (
                  <img 
                    src={payOsQr}
                    alt="VietQR"
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      const target = e.target as HTMLImageElement;
                      if (!target.src.includes('qrserver') && payOsRawQr) {
                        target.src = `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(payOsRawQr)}`;
                      }
                    }}
                    className="w-48 h-48 object-contain"
                  />
                ) : payOsCheckoutUrl ? (
                  <div className="text-center px-4 py-6">
                    <p className="text-sm text-zinc-600 mb-3">Đơn hàng đã tạo link thanh toán trên PayOS.</p>
                    <a
                      href={payOsCheckoutUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-block px-4 py-2 bg-blue-600 text-white text-sm font-semibold rounded-xl hover:bg-blue-700"
                    >
                      Mở mã QR trên PayOS
                    </a>
                  </div>
                ) : (
                  <div className="text-sm text-zinc-500 animate-pulse">Đang tạo mã thanh toán...</div>
                )}
              </div>
              <p className="text-sm font-medium text-zinc-600 text-center px-4">
                Quét mã để thanh toán. Hệ thống sẽ tự động chốt đơn khi nhận được tiền.
              </p>
              {payOsCheckoutUrl && (
                <a 
                  href={payOsCheckoutUrl} 
                  target="_blank" 
                  rel="noopener noreferrer"
                  className="mt-2 text-xs text-blue-600 hover:text-blue-700 underline font-medium"
                >
                  🔗 Mở trang thanh toán PayOS
                </a>
              )}
            </div>
          )}

          <div className="flex justify-between items-center mb-8 px-1">
            <span className="text-sm font-medium text-zinc-500">Trả lại khách</span>
            <span className={cn("text-lg font-bold", changeAmount < 0 ? "text-red-500" : "text-emerald-600")}>
              {changeAmount < 0 ? 'Chưa đủ tiền' : formatCurrency(changeAmount)}
            </span>
          </div>

          <button 
            onClick={handlePayment}
            disabled={isSubmitting || changeAmount < 0}
            className="w-full py-4 bg-blue-600 text-white font-bold text-lg rounded-xl flex items-center justify-center disabled:opacity-50 active:scale-95 transition-transform hover:bg-blue-700 shadow-lg shadow-blue-600/25 cursor-pointer"
          >
            {isSubmitting ? 'Đang xử lý...' : (paymentMethod === 'BANK_TRANSFER' ? 'Xác nhận đã nhận tiền' : 'Xác nhận Thanh toán')}
          </button>
        </div>
      </div>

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
