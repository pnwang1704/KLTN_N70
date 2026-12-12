import React, { useState, useEffect, useCallback } from 'react';
import { X, Users, CheckCircle, RefreshCw, Receipt, QrCode, Plus } from 'lucide-react';
import { io } from 'socket.io-client';
import api from '../lib/axios';
import { formatCurrency } from '../lib/utils';
import { cn } from '../lib/utils';
import { TableQrModal } from './TableQrModal';

interface TableMapProps {
  branchId: string;
  branchName?: string;
  onSelectTable: (tableId: string, isAddingToOccupied?: boolean) => void;
  onPayTable: (orderId: string, totalAmount: number, orderData?: any) => void;
  onManageTableOrders?: (tableId: string) => void;
  onClose: () => void;
}

export const TableMap: React.FC<TableMapProps> = ({
  branchId,
  branchName,
  onSelectTable,
  onPayTable,
  onManageTableOrders,
  onClose,
}) => {
  const [activeOrders, setActiveOrders] = useState<any[]>([]);
  const [branchTables, setBranchTables] = useState<Array<{ tableId: string; name: string; area?: string }>>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [selectedOccupiedTable, setSelectedOccupiedTable] = useState<any>(null);
  const [qrTableId, setQrTableId] = useState<string | null>(null);

  const fetchBranchTables = useCallback(async () => {
    try {
      const res = await api.get(`/branches/${branchId}/tables`);
      const list = Array.isArray(res.data) ? res.data : [];
      if (list.length > 0) {
        setBranchTables(
          list.map((t: any) => ({
            tableId: String(t.tableNumber || t.id),
            name: t.name || `Bàn ${t.tableNumber}`,
            area: t.area,
          }))
        );
        return;
      }
    } catch (err) {
      console.warn('Không tải được danh sách bàn từ branch-service, dùng mặc định:', err);
    }
    setBranchTables(
      Array.from({ length: 12 }, (_, i) => ({
        tableId: String(i + 1),
        name: `Bàn ${String(i + 1).padStart(2, '0')}`,
      }))
    );
  }, [branchId]);

  const fetchActiveOrders = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await api.get(`/orders?branchId=${branchId}`);
      // Filter all active orders that are not completed and not cancelled
      const activeAtTable = res.data.filter((o: any) => 
        o.status !== 'COMPLETED' &&
        o.status !== 'PAID' &&
        o.status !== 'CANCELLED' &&
        o.status !== 'VOIDED' &&
        o.orderType === 'AT_TABLE'
      );
      setActiveOrders(activeAtTable);
    } catch (error) {
      console.error('Error fetching active orders:', error);
    } finally {
      setIsLoading(false);
    }
  }, [branchId]);

  useEffect(() => {
    fetchBranchTables();
    fetchActiveOrders();

    // Socket.IO real-time updates for table statuses
    const socket = io(
      import.meta.env.VITE_SOCKET_URL ||
        import.meta.env.VITE_API_GATEWAY_URL ||
        'http://localhost:3000',
      {
        transports: ['websocket', 'polling'],
      }
    );
    socket.emit('joinBranchRoom', branchId);

    socket.on('NEW_ORDER_CREATED', () => {
      fetchActiveOrders();
    });

    socket.on('QR_ORDER_PENDING', () => {
      fetchActiveOrders();
    });

    socket.on('QR_ORDER_UPDATED', () => {
      fetchActiveOrders();
    });

    socket.on('table:completed', () => {
      fetchActiveOrders();
    });

    socket.on('order:paid', () => {
      fetchActiveOrders();
    });

    socket.on('orderUpdated', () => {
      fetchActiveOrders();
    });

    socket.on('orderCancelled', () => {
      fetchActiveOrders();
    });

    return () => {
      socket.disconnect();
    };
  }, [branchId, fetchActiveOrders, fetchBranchTables]);

  const openTableSummaryModal = (tableId: string, sourceOrders: any[]) => {
    const tableOrders = sourceOrders.filter(o => o.tableId === tableId);
    const confirmedOrders = tableOrders.filter(o => o.status !== 'WAITING_CONFIRM');
    const waitingOrders = tableOrders.filter(o => o.status === 'WAITING_CONFIRM');

    const confirmedItems = confirmedOrders.flatMap(o => o.items || []);
    const combinedTotal = confirmedOrders.reduce(
      (sum, o) => sum + Number(o.finalAmount || o.totalAmount || 0),
      0
    );

    setSelectedOccupiedTable({
      tableId,
      orders: tableOrders,
      confirmedOrders,
      waitingOrders,
      allOrderIds: confirmedOrders.map(o => o.id),
      primaryOrderId: confirmedOrders[0]?.id,
      allItems: confirmedItems,
      totalAmount: Math.round(combinedTotal),
    });
  };

  const handleConfirmWaitingQr = async (orderId: string, tableId: string) => {
    await api.post(`/orders/${orderId}/confirm-qr`);
    const res = await api.get(`/orders?branchId=${branchId}`);
    const activeAtTable = res.data.filter(
      (o: any) => o.status !== 'COMPLETED' && o.status !== 'CANCELLED' && o.orderType === 'AT_TABLE'
    );
    setActiveOrders(activeAtTable);
    openTableSummaryModal(tableId, activeAtTable);
  };

  const handleRejectWaitingQr = async (orderId: string, tableId: string) => {
    await api.post(`/orders/${orderId}/reject-qr`, {
      reason: 'Thu ngân từ chối đơn từ sơ đồ bàn',
    });
    const res = await api.get(`/orders?branchId=${branchId}`);
    const activeAtTable = res.data.filter(
      (o: any) => o.status !== 'COMPLETED' && o.status !== 'CANCELLED' && o.orderType === 'AT_TABLE'
    );
    setActiveOrders(activeAtTable);
    const remaining = activeAtTable.filter((o: any) => o.tableId === tableId);
    if (remaining.length === 0) {
      setSelectedOccupiedTable(null);
    } else {
      openTableSummaryModal(tableId, activeAtTable);
    }
  };

  const handleTableClick = (tableId: string) => {
    const tableOrders = activeOrders.filter(o => o.tableId === tableId);

    if (tableOrders.length > 0) {
      openTableSummaryModal(tableId, activeOrders);
    } else {
      onSelectTable(tableId, false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="bg-zinc-100 rounded-2xl w-full max-w-4xl h-[85vh] flex flex-col overflow-hidden shadow-2xl animate-in zoom-in-95 duration-200">
        <div className="px-6 py-4 bg-white border-b border-zinc-200 flex justify-between items-center shadow-sm z-10">
          <div>
            <h2 className="text-xl font-bold text-zinc-900">
              Sơ đồ bàn • {branchName || `Chi nhánh ${branchId}`}
            </h2>
            <div className="flex gap-4 mt-1.5 text-xs">
              <span className="flex items-center gap-1.5 font-medium text-zinc-600">
                <span className="w-3 h-3 rounded-full bg-white border border-zinc-300"></span> Bàn trống
              </span>
              <span className="flex items-center gap-1.5 font-medium text-blue-600">
                <span className="w-3 h-3 rounded-full bg-blue-100 border border-blue-500"></span> Đang phục vụ
              </span>
              <span className="flex items-center gap-1.5 font-medium text-amber-700">
                <span className="w-3 h-3 rounded-full bg-amber-100 border border-amber-500"></span> Chờ duyệt QR
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button 
              onClick={() => fetchActiveOrders()}
              className="p-2 text-zinc-500 hover:text-zinc-900 bg-zinc-50 hover:bg-zinc-200 rounded-full transition-colors cursor-pointer"
              title="Làm mới trạng thái bàn"
            >
              <RefreshCw size={18} className={cn(isLoading && 'animate-spin text-blue-600')} />
            </button>
            <button 
              onClick={onClose} 
              className="p-2 text-zinc-400 hover:text-zinc-900 bg-zinc-50 hover:bg-zinc-200 rounded-full transition-colors cursor-pointer"
            >
              <X size={22} />
            </button>
          </div>
        </div>

        <div className="flex-1 p-6 overflow-y-auto relative">
          {isLoading && activeOrders.length === 0 && (
            <div className="absolute inset-0 bg-white/50 z-10 flex items-center justify-center backdrop-blur-xs">
              <span className="font-semibold text-zinc-600 text-sm">Đang tải trạng thái bàn...</span>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-4 sm:gap-5">
            {(() => {
              const knownIds = new Set(branchTables.map((t) => t.tableId));
              const extraOrderTables = Array.from(
                new Set(
                  activeOrders
                    .map((o) => String(o.tableId || '').trim())
                    .filter((id) => id && !knownIds.has(id)),
                ),
              ).map((id) => ({ tableId: id, name: `Bàn ${id}`, area: 'Ngoài danh sách' }));
              return [...branchTables, ...extraOrderTables];
            })().map((tbl) => {
              const tableId = tbl.tableId;
              const tableOrders = activeOrders.filter(o => o.tableId === tableId);
              const confirmedOrders = tableOrders.filter(o => o.status !== 'WAITING_CONFIRM');
              const waitingOrders = tableOrders.filter(o => o.status === 'WAITING_CONFIRM');
              const isOccupied = confirmedOrders.length > 0;
              const hasWaitingQr = waitingOrders.length > 0;
              const tableTotal = confirmedOrders.reduce(
                (sum, o) => sum + Number(o.finalAmount || o.totalAmount || 0),
                0
              );
              const totalItemsCount = confirmedOrders.reduce(
                (sum, o) => sum + (o.items?.reduce((iSum: number, it: any) => iSum + Number(it.quantity || 1), 0) || 0),
                0
              );

              return (
                <div key={tableId} className="relative group">
                  <button
                    type="button"
                    onClick={() => handleTableClick(tableId)}
                    className={cn(
                      "w-full p-3 h-32 rounded-2xl border-2 flex flex-col items-center justify-center gap-1 transition-all active:scale-95 cursor-pointer",
                      hasWaitingQr
                        ? "bg-amber-50 border-amber-400 hover:bg-amber-100 hover:border-amber-500 shadow-sm ring-2 ring-amber-300/40"
                        : isOccupied
                        ? "bg-blue-50 border-blue-400 hover:bg-blue-100 hover:border-blue-500 shadow-sm"
                        : "bg-white border-zinc-200 hover:border-blue-300 hover:shadow-md"
                    )}
                  >
                    <span
                      className={cn(
                        "text-xl font-black",
                        hasWaitingQr
                          ? "text-amber-600"
                          : isOccupied
                          ? "text-blue-600"
                          : "text-zinc-500 group-hover:text-zinc-800"
                      )}
                    >
                      {tbl.name}
                    </span>
                    {tbl.area && (
                      <span className="text-[10px] font-semibold text-zinc-400">
                        {tbl.area}
                      </span>
                    )}

                    {hasWaitingQr ? (
                      <div className="flex flex-col items-center">
                        <span className="text-[10px] font-black px-2 py-0.5 bg-amber-500 text-white rounded-full mb-1 animate-pulse">
                          Chờ duyệt QR ({waitingOrders.length})
                        </span>
                        {isOccupied && (
                          <span className="text-xs font-bold text-zinc-900">{formatCurrency(tableTotal)}</span>
                        )}
                      </div>
                    ) : isOccupied ? (
                      <div className="flex flex-col items-center">
                        <span className="text-[10px] font-bold px-2 py-0.5 bg-blue-100 text-blue-800 rounded-full mb-1">
                          {confirmedOrders.length > 1 ? `${confirmedOrders.length} đợt • ${totalItemsCount} món` : `${totalItemsCount} món`}
                        </span>
                        <span className="text-xs font-bold text-zinc-900">{formatCurrency(tableTotal)}</span>
                      </div>
                    ) : (
                      <span className="text-xs font-semibold text-zinc-400 group-hover:text-zinc-500 opacity-0 group-hover:opacity-100 transition-opacity">
                        Mở đơn
                      </span>
                    )}
                  </button>

                  {/* Nút Tạo QR cho từng bàn */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setQrTableId(tableId);
                    }}
                    title={`Tạo mã QR gọi món cho Bàn ${tableId}`}
                    className="absolute top-2 right-2 z-10 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-zinc-100/90 hover:bg-blue-600 text-zinc-600 hover:text-white border border-zinc-200/80 hover:border-blue-600 text-[10px] font-bold transition-all shadow-2xs cursor-pointer"
                  >
                    <QrCode size={12} />
                    <span>Tạo QR</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Occupied Table Summary Modal with 100% Items Breakdown */}
      {selectedOccupiedTable && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden shadow-2xl animate-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-zinc-200 flex justify-between items-center bg-blue-50/90 shrink-0">
              <div>
                <h3 className="font-bold text-lg text-blue-950 flex items-center gap-2">
                  <Users size={20} className="text-blue-600" /> Bàn {selectedOccupiedTable.tableId}
                </h3>
                <p className="text-xs text-blue-700 mt-0.5">
                  {selectedOccupiedTable.orders.length > 1
                    ? `${selectedOccupiedTable.orders.length} đợt gọi món từ khách`
                    : 'Đơn hàng đang phục vụ'}
                </p>
              </div>
              <button 
                onClick={() => setSelectedOccupiedTable(null)} 
                className="p-1.5 text-blue-400 hover:text-blue-900 rounded-full hover:bg-blue-100 transition-colors cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>
            
            {/* Modal Body: Complete Item List */}
            <div className="p-6 overflow-y-auto flex-1">
              <div className="text-xs font-bold text-zinc-500 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                <Receipt size={14} className="text-blue-600" />
                Danh sách món khách đã gọi ({selectedOccupiedTable.allItems.length} món)
              </div>

              {/* Items container grouped by order */}
              <div className="divide-y divide-zinc-100 border border-zinc-200 rounded-2xl bg-zinc-50/60 p-2 mb-4 max-h-72 overflow-y-auto">
                {selectedOccupiedTable.orders.map((ord: any, ordIdx: number) => {
                  const ordTime = ord.createdAt 
                    ? new Date(ord.createdAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
                    : '';
                  
                  return (
                    <div key={ord.id || ordIdx} className="py-2.5 first:pt-1 last:pb-1">
                      <div className="flex justify-between items-center text-[11px] font-bold text-zinc-600 mb-1.5 px-2 bg-zinc-100/80 py-1.5 rounded-lg">
                        <div className="flex items-center gap-2">
                          <span>Đợt {ordIdx + 1} {ordTime && `• ${ordTime}`}</span>
                          {ord.status === 'WAITING_CONFIRM' && (
                            <span className="px-2 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-black">
                              Chờ duyệt QR
                            </span>
                          )}
                        </div>
                        {ord.status === 'WAITING_CONFIRM' ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleRejectWaitingQr(ord.id, selectedOccupiedTable.tableId)}
                              className="px-2 py-0.5 rounded bg-red-100 hover:bg-red-200 text-red-700 text-[10px] font-bold cursor-pointer"
                            >
                              Từ chối
                            </button>
                            <button
                              type="button"
                              onClick={() => handleConfirmWaitingQr(ord.id, selectedOccupiedTable.tableId)}
                              className="px-2.5 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold cursor-pointer"
                            >
                              Duyệt vào bếp
                            </button>
                          </div>
                        ) : (
                          <span className="font-mono text-[10px] text-zinc-400">#{ord.id.split('-')[0]}</span>
                        )}
                      </div>

                      <div className="space-y-2">
                        {ord.items?.map((item: any, itemIdx: number) => {
                          const toppingsSum = item.toppings?.reduce(
                            (tSum: number, t: any) => tSum + Number(t.price || 0) * Number(t.quantity || 1),
                            0
                          ) || 0;
                          const itemSubtotal = (Number(item.unitPrice || 0) + toppingsSum) * Number(item.quantity || 1);

                          return (
                            <div key={item.id || itemIdx} className="p-2 flex justify-between items-start text-xs hover:bg-white rounded-xl transition-colors">
                              <div className="flex-1 pr-3">
                                <div className="font-bold text-zinc-900 flex items-center gap-1.5 flex-wrap">
                                  <span className="text-blue-600 font-extrabold bg-blue-100 px-1.5 py-0.2 rounded text-[11px]">
                                    {item.quantity}x
                                  </span>
                                  <span>{item.productName}</span>
                                  {item.size && (
                                    <span className="text-[10px] px-1.5 py-0.2 bg-zinc-200 text-zinc-700 font-bold rounded">
                                      Size {item.size}
                                    </span>
                                  )}
                                </div>

                                {item.toppings && item.toppings.length > 0 && (
                                  <div className="text-[11px] text-zinc-500 mt-1 pl-6 space-y-0.5">
                                    {item.toppings.map((t: any, tIdx: number) => (
                                      <div key={t.id || tIdx}>
                                        + {t.toppingName} {t.quantity > 1 && `(x${t.quantity})`} • {formatCurrency(Number(t.price))}
                                      </div>
                                    ))}
                                  </div>
                                )}

                                {item.note && (
                                  <div className="text-[11px] text-blue-600 italic mt-0.5 pl-6">
                                    Ghi chú: {item.note}
                                  </div>
                                )}
                              </div>

                              <div className="font-bold text-zinc-900 shrink-0 text-right">
                                {formatCurrency(itemSubtotal)}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Total Summary */}
              <div className="bg-blue-50/70 border border-blue-200/80 rounded-2xl p-4 flex justify-between items-center">
                <div>
                  <span className="text-xs text-blue-800 font-medium block">Tổng tiền đã xác nhận cần thu</span>
                  <span className="text-xs text-blue-950 font-bold">
                    {(selectedOccupiedTable.confirmedOrders || []).length} đợt đã duyệt • {selectedOccupiedTable.allItems.reduce((s: number, it: any) => s + Number(it.quantity || 1), 0)} món
                  </span>
                </div>
                <span className="text-2xl font-black text-blue-600">
                  {formatCurrency(selectedOccupiedTable.totalAmount)}
                </span>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-zinc-200 bg-zinc-50/50 flex flex-col gap-2.5 shrink-0">
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    const targetTable = selectedOccupiedTable.tableId;
                    setSelectedOccupiedTable(null);
                    onSelectTable(targetTable, true);
                  }}
                  className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl flex items-center justify-center gap-1.5 active:scale-95 transition-all shadow-md cursor-pointer text-xs sm:text-sm"
                >
                  <Plus size={18} />
                  <span>Gọi thêm món</span>
                </button>
                <button 
                  disabled={!selectedOccupiedTable.confirmedOrders || selectedOccupiedTable.confirmedOrders.length === 0}
                  onClick={() => {
                    const amount = Math.round(Number(selectedOccupiedTable.totalAmount || 0));
                    onPayTable(
                      selectedOccupiedTable.primaryOrderId,
                      amount,
                      {
                        tableId: selectedOccupiedTable.tableId,
                        branchId,
                        orderIds: selectedOccupiedTable.allOrderIds,
                        orders: selectedOccupiedTable.confirmedOrders,
                        items: selectedOccupiedTable.allItems,
                        totalAmount: amount,
                        finalAmount: amount,
                        orderType: 'AT_TABLE',
                        orderCode: selectedOccupiedTable.confirmedOrders?.[0]?.orderCode,
                      }
                    );
                    setSelectedOccupiedTable(null);
                    onClose();
                  }}
                  className="flex-[1.3] py-3 bg-blue-600 text-white font-bold rounded-xl flex items-center justify-center gap-2 hover:bg-blue-700 active:scale-95 transition-all shadow-md cursor-pointer text-xs sm:text-sm disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <CheckCircle size={18} />
                  <span>
                    {selectedOccupiedTable.confirmedOrders?.length > 0
                      ? 'Thanh toán bàn này'
                      : 'Duyệt đơn QR trước khi thanh toán'}
                  </span>
                </button>
              </div>
              <div className="flex gap-2.5">
                <button 
                  onClick={() => setSelectedOccupiedTable(null)}
                  className="px-5 py-2.5 bg-zinc-100 text-zinc-700 font-bold rounded-xl hover:bg-zinc-200 transition-colors cursor-pointer text-xs sm:text-sm"
                >
                  Đóng
                </button>
                {onManageTableOrders && (
                  <button
                    type="button"
                    onClick={() => {
                      const targetTable = selectedOccupiedTable.tableId;
                      setSelectedOccupiedTable(null);
                      onClose();
                      onManageTableOrders(targetTable);
                    }}
                    className="flex-1 py-2.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 font-bold rounded-xl transition-colors cursor-pointer text-xs sm:text-sm"
                  >
                    Sửa / Hủy đơn bàn
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Table QR Code Generator & Print Modal */}
      {qrTableId && (
        <TableQrModal
          tableId={qrTableId}
          branchId={branchId}
          branchName={branchName}
          onClose={() => setQrTableId(null)}
        />
      )}
    </div>
  );
};
