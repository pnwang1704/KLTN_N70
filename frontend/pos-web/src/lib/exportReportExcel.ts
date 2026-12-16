import XLSX from 'xlsx-js-style';

export interface ExportReportParams {
  selectedBranchId: string;
  branchTitle: string;
  startDate: string;
  endDate: string;
  overview: {
    netRevenue: number;
    estimatedCogs: number;
    grossProfit: number;
    grossMarginPercent: number;
    totalOrders: number;
    aov: number;
    voidedCount: number;
    voidedAmount: number;
  };
  topProducts: Array<{
    productId: string;
    productName: string;
    quantity: number;
    revenue: number;
    estimatedCogs: number;
    profit: number;
  }>;
  branchComparison: Array<{
    branchCode: string;
    branchName: string;
    netRevenue: number;
    totalOrders: number;
    aov: number;
    estimatedCogs: number;
    grossProfit: number;
    voidedCount: number;
    cancelRate: number;
  }>;
  detailOrders: Array<{
    orderId: string;
    branchName: string;
    orderType: string;
    status: string;
    paymentMethod: string;
    itemsSummary: string;
    revenue: number;
    estimatedCogs: number;
    grossProfit: number;
    cancelReason?: string;
    createdAt?: string;
  }>;
}

const FONT_NAME = 'Calibri';

const BORDER_THIN = {
  top: { style: 'thin', color: { rgb: 'CBD5E1' } },
  bottom: { style: 'thin', color: { rgb: 'CBD5E1' } },
  left: { style: 'thin', color: { rgb: 'CBD5E1' } },
  right: { style: 'thin', color: { rgb: 'CBD5E1' } },
};

const BORDER_TOTAL = {
  top: { style: 'medium', color: { rgb: '1E3A8A' } },
  bottom: { style: 'double', color: { rgb: '1E3A8A' } },
  left: { style: 'thin', color: { rgb: 'CBD5E1' } },
  right: { style: 'thin', color: { rgb: 'CBD5E1' } },
};

const STYLE_BANNER = {
  font: { name: FONT_NAME, sz: 14, bold: true, color: { rgb: 'FFFFFF' } },
  fill: { fgColor: { rgb: '0F2A52' } },
  alignment: { horizontal: 'center', vertical: 'center' },
};

const STYLE_SUBTITLE = {
  font: { name: FONT_NAME, sz: 10.5, italic: true, color: { rgb: '334155' } },
  fill: { fgColor: { rgb: 'EFF6FF' } },
  alignment: { horizontal: 'center', vertical: 'center' },
  border: { bottom: { style: 'thin', color: { rgb: 'BFDBFE' } } },
};

const STYLE_TABLE_HEADER = {
  font: { name: FONT_NAME, sz: 11, bold: true, color: { rgb: 'FFFFFF' } },
  fill: { fgColor: { rgb: '1D4ED8' } },
  alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
  border: {
    top: { style: 'thin', color: { rgb: '1E40AF' } },
    bottom: { style: 'medium', color: { rgb: '0F2A52' } },
    left: { style: 'thin', color: { rgb: '3B82F6' } },
    right: { style: 'thin', color: { rgb: '3B82F6' } },
  },
};

function makeCellStyle(opts: {
  bold?: boolean;
  color?: string;
  bg?: string;
  align?: 'left' | 'center' | 'right';
  wrap?: boolean;
  numFmt?: string;
  isTotal?: boolean;
}) {
  return {
    font: {
      name: FONT_NAME,
      sz: opts.isTotal ? 11 : 10.5,
      bold: Boolean(opts.bold || opts.isTotal),
      color: { rgb: opts.color || (opts.isTotal ? '0F2A52' : '0F172A') },
    },
    fill: opts.bg ? { fgColor: { rgb: opts.bg } } : undefined,
    alignment: {
      horizontal: opts.align || 'left',
      vertical: 'center',
      wrapText: Boolean(opts.wrap),
    },
    border: opts.isTotal ? BORDER_TOTAL : BORDER_THIN,
    numFmt: opts.numFmt,
  };
}

function setCell(
  ws: XLSX.WorkSheet,
  r: number,
  c: number,
  value: string | number,
  style: Record<string, any>,
) {
  const addr = XLSX.utils.encode_cell({ r, c });
  const cellType = typeof value === 'number' ? 'n' : 's';
  ws[addr] = { v: value, t: cellType, s: style };
}

function updateRange(ws: XLSX.WorkSheet, maxRow: number, maxCol: number) {
  ws['!ref'] = XLSX.utils.encode_range({
    s: { r: 0, c: 0 },
    e: { r: maxRow, c: maxCol },
  });
}

function addBannerAndMeta(
  ws: XLSX.WorkSheet,
  title: string,
  subtitle: string,
  colCount: number,
) {
  ws['!merges'] = ws['!merges'] || [];
  ws['!merges'].push(
    { s: { r: 0, c: 0 }, e: { r: 0, c: colCount - 1 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: colCount - 1 } },
  );
  for (let c = 0; c < colCount; c++) {
    setCell(ws, 0, c, c === 0 ? title : '', STYLE_BANNER);
    setCell(ws, 1, c, c === 0 ? subtitle : '', STYLE_SUBTITLE);
  }
}

function autoFitColumns(
  rows: Array<Array<string | number>>,
  minWidths: number[],
  maxWidths: number[],
): XLSX.ColInfo[] {
  const colCount = minWidths.length;
  const widths = [...minWidths];
  for (const row of rows) {
    for (let c = 0; c < colCount; c++) {
      const val = row[c];
      if (val === undefined || val === null) continue;
      const text = typeof val === 'number' ? val.toLocaleString('en-US') : String(val);
      const longestLine = Math.max(...text.split('\n').map((l) => l.length));
      widths[c] = Math.max(widths[c], longestLine + 4);
    }
  }
  return widths.map((w, i) => ({ wch: Math.min(maxWidths[i] ?? 50, Math.max(minWidths[i], w)) }));
}

function buildOverviewSheet(params: ExportReportParams): XLSX.WorkSheet {
  const ws: XLSX.WorkSheet = {};
  const exportedAt = new Date().toLocaleString('vi-VN');
  const subtitle = `Chi nhánh: ${params.branchTitle}  |  Kỳ: ${params.startDate} → ${params.endDate}  |  Xuất lúc: ${exportedAt}`;

  addBannerAndMeta(ws, 'BÁO CÁO DOANH THU & LỢI NHUẬN - N70 POS', subtitle, 3);

  // Info section (rows 3..5)
  const metaRows: Array<[string, string]> = [
    ['Chi nhánh áp dụng', params.branchTitle],
    ['Kỳ báo cáo', `${params.startDate} đến ${params.endDate}`],
    ['Thời điểm xuất báo cáo', exportedAt],
  ];
  ws['!merges'] = ws['!merges'] || [];
  metaRows.forEach(([label, val], idx) => {
    const r = 3 + idx;
    ws['!merges']!.push({ s: { r, c: 1 }, e: { r, c: 2 } });
    setCell(ws, r, 0, label, makeCellStyle({ bold: true, color: '1E3A8A', bg: 'F1F5F9' }));
    setCell(ws, r, 1, val, makeCellStyle({ bg: 'FFFFFF' }));
    setCell(ws, r, 2, '', makeCellStyle({ bg: 'FFFFFF' }));
  });

  // KPI Table Header (row 7)
  const headerRow = 7;
  setCell(ws, headerRow, 0, 'Chỉ tiêu kinh doanh', STYLE_TABLE_HEADER);
  setCell(ws, headerRow, 1, 'Giá trị', STYLE_TABLE_HEADER);
  setCell(ws, headerRow, 2, 'Đơn vị / Ghi chú', STYLE_TABLE_HEADER);

  const kpiRows: Array<{
    label: string;
    value: number;
    unit: string;
    fmt: string;
    tone?: 'profit' | 'danger' | 'primary';
  }> = [
    { label: 'Doanh thu thực thu', value: Number(params.overview.netRevenue || 0), unit: 'VNĐ', fmt: '#,##0', tone: 'primary' },
    { label: 'Giá vốn nguyên liệu ước tính (BOM COGS)', value: Number(params.overview.estimatedCogs || 0), unit: 'VNĐ', fmt: '#,##0' },
    { label: 'Lợi nhuận gộp', value: Number(params.overview.grossProfit || 0), unit: 'VNĐ', fmt: '#,##0', tone: 'profit' },
    { label: 'Biên lợi nhuận gộp', value: Number(params.overview.grossMarginPercent || 0) / 100, unit: '%', fmt: '0.0%', tone: 'profit' },
    { label: 'Tổng số đơn đã thanh toán (PAID)', value: Number(params.overview.totalOrders || 0), unit: 'Đơn', fmt: '#,##0' },
    { label: 'Giá trị trung bình / đơn (AOV)', value: Number(params.overview.aov || 0), unit: 'VNĐ / đơn', fmt: '#,##0' },
    { label: 'Số đơn Hủy / Void Bill', value: Number(params.overview.voidedCount || 0), unit: 'Đơn', fmt: '#,##0', tone: 'danger' },
    { label: 'Tổng giá trị đơn Hủy / Void', value: Number(params.overview.voidedAmount || 0), unit: 'VNĐ', fmt: '#,##0', tone: 'danger' },
  ];

  kpiRows.forEach((item, idx) => {
    const r = headerRow + 1 + idx;
    const zebraBg = idx % 2 === 0 ? 'FFFFFF' : 'F8FAFC';
    const bg =
      item.tone === 'profit'
        ? 'ECFDF5'
        : item.tone === 'danger'
          ? 'FFF1F2'
          : item.tone === 'primary'
            ? 'EFF6FF'
            : zebraBg;
    const valColor =
      item.tone === 'profit'
        ? '047857'
        : item.tone === 'danger'
          ? 'BE123C'
          : item.tone === 'primary'
            ? '1D4ED8'
            : '0F172A';

    setCell(ws, r, 0, item.label, makeCellStyle({ bold: Boolean(item.tone), color: '0F2A52', bg }));
    setCell(ws, r, 1, item.value, makeCellStyle({ bold: true, color: valColor, bg, align: 'right', numFmt: item.fmt }));
    setCell(ws, r, 2, item.unit, makeCellStyle({ color: '475569', bg, align: 'center' }));
  });

  const maxRow = headerRow + kpiRows.length;
  updateRange(ws, maxRow, 2);
  ws['!cols'] = [{ wch: 44 }, { wch: 24 }, { wch: 18 }];
  ws['!rows'] = [
    { hpt: 30 },
    { hpt: 22 },
    { hpt: 10 },
    { hpt: 22 },
    { hpt: 22 },
    { hpt: 22 },
    { hpt: 12 },
    { hpt: 26 },
    ...kpiRows.map(() => ({ hpt: 23 })),
  ];
  return ws;
}

function buildTopProductsSheet(params: ExportReportParams): XLSX.WorkSheet {
  const ws: XLSX.WorkSheet = {};
  const headers = ['Hạng', 'Mã món', 'Tên món', 'Số lượng bán', 'Doanh thu (VNĐ)', 'Giá vốn (VNĐ)', 'Lợi nhuận gộp (VNĐ)'];
  const subtitle = `Chi nhánh: ${params.branchTitle}  |  Kỳ báo cáo: ${params.startDate} → ${params.endDate}`;

  addBannerAndMeta(ws, 'TOP MÓN BÁN CHẠY & HIỆU QUẢ LỢI NHUẬN', subtitle, headers.length);

  const headerRow = 3;
  headers.forEach((h, c) => setCell(ws, headerRow, c, h, STYLE_TABLE_HEADER));

  const rawRows: Array<Array<string | number>> = [headers];
  let totalQty = 0;
  let totalRev = 0;
  let totalCogs = 0;
  let totalProfit = 0;

  if (params.topProducts.length === 0) {
    ws['!merges'] = ws['!merges'] || [];
    ws['!merges'].push({ s: { r: 4, c: 0 }, e: { r: 4, c: headers.length - 1 } });
    setCell(ws, 4, 0, 'Chưa có dữ liệu món bán trong kỳ báo cáo.', makeCellStyle({ align: 'center', color: '64748B', bg: 'F8FAFC' }));
    updateRange(ws, 4, headers.length - 1);
  } else {
    params.topProducts.forEach((p, idx) => {
      const r = headerRow + 1 + idx;
      const bg = idx % 2 === 0 ? 'FFFFFF' : 'F8FAFC';
      const qty = Number(p.quantity || 0);
      const rev = Number(p.revenue || 0);
      const cogs = Number(p.estimatedCogs || 0);
      const profit = Number(p.profit || 0);
      totalQty += qty;
      totalRev += rev;
      totalCogs += cogs;
      totalProfit += profit;

      setCell(ws, r, 0, idx + 1, makeCellStyle({ bold: idx < 3, align: 'center', bg, color: idx < 3 ? 'D97706' : '334155' }));
      setCell(ws, r, 1, String(p.productId || ''), makeCellStyle({ align: 'center', bg, color: '475569' }));
      setCell(ws, r, 2, String(p.productName || ''), makeCellStyle({ bold: idx < 3, bg }));
      setCell(ws, r, 3, qty, makeCellStyle({ align: 'right', bg, numFmt: '#,##0' }));
      setCell(ws, r, 4, rev, makeCellStyle({ align: 'right', bg, numFmt: '#,##0' }));
      setCell(ws, r, 5, cogs, makeCellStyle({ align: 'right', bg, numFmt: '#,##0', color: '64748B' }));
      setCell(ws, r, 6, profit, makeCellStyle({ bold: true, align: 'right', bg, numFmt: '#,##0', color: '047857' }));

      rawRows.push([idx + 1, p.productId, p.productName, qty, rev, cogs, profit]);
    });

    const totalRow = headerRow + 1 + params.topProducts.length;
    setCell(ws, totalRow, 0, '', makeCellStyle({ isTotal: true, bg: 'EFF6FF' }));
    setCell(ws, totalRow, 1, '', makeCellStyle({ isTotal: true, bg: 'EFF6FF' }));
    setCell(ws, totalRow, 2, 'TỔNG CỘNG', makeCellStyle({ isTotal: true, bg: 'EFF6FF', align: 'right' }));
    setCell(ws, totalRow, 3, totalQty, makeCellStyle({ isTotal: true, bg: 'EFF6FF', align: 'right', numFmt: '#,##0' }));
    setCell(ws, totalRow, 4, totalRev, makeCellStyle({ isTotal: true, bg: 'EFF6FF', align: 'right', numFmt: '#,##0' }));
    setCell(ws, totalRow, 5, totalCogs, makeCellStyle({ isTotal: true, bg: 'EFF6FF', align: 'right', numFmt: '#,##0' }));
    setCell(ws, totalRow, 6, totalProfit, makeCellStyle({ isTotal: true, bg: 'ECFDF5', color: '047857', align: 'right', numFmt: '#,##0' }));
    updateRange(ws, totalRow, headers.length - 1);
  }

  ws['!cols'] = autoFitColumns(rawRows, [8, 14, 30, 15, 19, 18, 21], [10, 22, 42, 18, 24, 22, 24]);
  ws['!rows'] = [
    { hpt: 30 },
    { hpt: 22 },
    { hpt: 10 },
    { hpt: 26 },
    ...Array.from({ length: Math.max(1, params.topProducts.length) + 1 }, () => ({ hpt: 22 })),
  ];
  return ws;
}

function buildBranchComparisonSheet(params: ExportReportParams): XLSX.WorkSheet {
  const ws: XLSX.WorkSheet = {};
  const headers = [
    'Mã CN',
    'Tên chi nhánh',
    'Doanh thu thực thu (VNĐ)',
    'Số đơn PAID',
    'AOV (VNĐ)',
    'Giá vốn (VNĐ)',
    'Lợi nhuận gộp (VNĐ)',
    'Đơn Hủy/Void',
    'Tỷ lệ hủy (%)',
  ];
  const subtitle = `So sánh hiệu quả toàn chuỗi  |  Kỳ báo cáo: ${params.startDate} → ${params.endDate}`;

  addBannerAndMeta(ws, 'SO SÁNH HIỆU QUẢ KINH DOANH CÁC CHI NHÁNH', subtitle, headers.length);

  const headerRow = 3;
  headers.forEach((h, c) => setCell(ws, headerRow, c, h, STYLE_TABLE_HEADER));

  const rawRows: Array<Array<string | number>> = [headers];
  let sumRev = 0;
  let sumOrders = 0;
  let sumCogs = 0;
  let sumProfit = 0;
  let sumVoid = 0;

  params.branchComparison.forEach((b, idx) => {
    const r = headerRow + 1 + idx;
    const bg = idx % 2 === 0 ? 'FFFFFF' : 'F8FAFC';
    const rev = Number(b.netRevenue || 0);
    const orders = Number(b.totalOrders || 0);
    const aov = Number(b.aov || 0);
    const cogs = Number(b.estimatedCogs || 0);
    const profit = Number(b.grossProfit || 0);
    const voided = Number(b.voidedCount || 0);
    const cancelRate = Number(b.cancelRate || 0) / 100;

    sumRev += rev;
    sumOrders += orders;
    sumCogs += cogs;
    sumProfit += profit;
    sumVoid += voided;

    setCell(ws, r, 0, b.branchCode, makeCellStyle({ bold: true, align: 'center', bg, color: '1D4ED8' }));
    setCell(ws, r, 1, b.branchName, makeCellStyle({ bold: true, bg }));
    setCell(ws, r, 2, rev, makeCellStyle({ bold: true, align: 'right', bg, numFmt: '#,##0' }));
    setCell(ws, r, 3, orders, makeCellStyle({ align: 'right', bg, numFmt: '#,##0' }));
    setCell(ws, r, 4, aov, makeCellStyle({ align: 'right', bg, numFmt: '#,##0' }));
    setCell(ws, r, 5, cogs, makeCellStyle({ align: 'right', bg, numFmt: '#,##0', color: '64748B' }));
    setCell(ws, r, 6, profit, makeCellStyle({ bold: true, align: 'right', bg, numFmt: '#,##0', color: '047857' }));
    setCell(ws, r, 7, voided, makeCellStyle({ align: 'right', bg, numFmt: '#,##0', color: voided > 0 ? 'BE123C' : '475569' }));
    setCell(ws, r, 8, cancelRate, makeCellStyle({ align: 'right', bg, numFmt: '0.0%', color: cancelRate > 0.05 ? 'BE123C' : '475569' }));

    rawRows.push([b.branchCode, b.branchName, rev, orders, aov, cogs, profit, voided, `${b.cancelRate}%`]);
  });

  const totalRow = headerRow + 1 + params.branchComparison.length;
  const avgAov = sumOrders > 0 ? Math.round(sumRev / sumOrders) : 0;
  const totalCancelRate = sumOrders + sumVoid > 0 ? sumVoid / (sumOrders + sumVoid) : 0;

  setCell(ws, totalRow, 0, '', makeCellStyle({ isTotal: true, bg: 'EFF6FF' }));
  setCell(ws, totalRow, 1, 'TỔNG TOÀN CHUỖI', makeCellStyle({ isTotal: true, bg: 'EFF6FF', align: 'right' }));
  setCell(ws, totalRow, 2, sumRev, makeCellStyle({ isTotal: true, bg: 'EFF6FF', align: 'right', numFmt: '#,##0' }));
  setCell(ws, totalRow, 3, sumOrders, makeCellStyle({ isTotal: true, bg: 'EFF6FF', align: 'right', numFmt: '#,##0' }));
  setCell(ws, totalRow, 4, avgAov, makeCellStyle({ isTotal: true, bg: 'EFF6FF', align: 'right', numFmt: '#,##0' }));
  setCell(ws, totalRow, 5, sumCogs, makeCellStyle({ isTotal: true, bg: 'EFF6FF', align: 'right', numFmt: '#,##0' }));
  setCell(ws, totalRow, 6, sumProfit, makeCellStyle({ isTotal: true, bg: 'ECFDF5', color: '047857', align: 'right', numFmt: '#,##0' }));
  setCell(ws, totalRow, 7, sumVoid, makeCellStyle({ isTotal: true, bg: 'EFF6FF', align: 'right', numFmt: '#,##0' }));
  setCell(ws, totalRow, 8, totalCancelRate, makeCellStyle({ isTotal: true, bg: 'EFF6FF', align: 'right', numFmt: '0.0%' }));

  updateRange(ws, totalRow, headers.length - 1);
  ws['!cols'] = autoFitColumns(
    rawRows,
    [10, 28, 22, 14, 16, 18, 21, 15, 15],
    [14, 38, 26, 16, 20, 22, 24, 18, 18],
  );
  ws['!rows'] = [
    { hpt: 30 },
    { hpt: 22 },
    { hpt: 10 },
    { hpt: 26 },
    ...Array.from({ length: params.branchComparison.length + 1 }, () => ({ hpt: 23 })),
  ];
  return ws;
}

function buildDetailOrdersSheet(params: ExportReportParams): XLSX.WorkSheet {
  const ws: XLSX.WorkSheet = {};
  const headers = [
    'Mã đơn',
    'Chi nhánh',
    'Hình thức',
    'Trạng thái',
    'Phương thức TT',
    'Chi tiết món',
    'Doanh thu (VNĐ)',
    'Giá vốn (VNĐ)',
    'Lợi nhuận gộp (VNĐ)',
    'Lý do hủy/void',
    'Thời gian tạo',
  ];
  const subtitle = `Chi nhánh: ${params.branchTitle}  |  Kỳ báo cáo: ${params.startDate} → ${params.endDate}  |  Tổng dòng: ${params.detailOrders.length}`;

  addBannerAndMeta(ws, 'CHI TIẾT ĐƠN HÀNG TRONG KỲ BÁO CÁO', subtitle, headers.length);

  const headerRow = 3;
  headers.forEach((h, c) => setCell(ws, headerRow, c, h, STYLE_TABLE_HEADER));

  const rawRows: Array<Array<string | number>> = [headers];
  let sumRev = 0;
  let sumCogs = 0;
  let sumProfit = 0;

  if (params.detailOrders.length === 0) {
    ws['!merges'] = ws['!merges'] || [];
    ws['!merges'].push({ s: { r: 4, c: 0 }, e: { r: 4, c: headers.length - 1 } });
    setCell(ws, 4, 0, 'Không có đơn hàng trong kỳ lọc.', makeCellStyle({ align: 'center', color: '64748B', bg: 'F8FAFC' }));
    updateRange(ws, 4, headers.length - 1);
  } else {
    params.detailOrders.forEach((o, idx) => {
      const r = headerRow + 1 + idx;
      const bg = idx % 2 === 0 ? 'FFFFFF' : 'F8FAFC';
      const statusUpper = String(o.status || '').toUpperCase();
      const isCancelled = statusUpper.includes('CANCEL') || statusUpper.includes('VOID');
      const isCompleted = statusUpper === 'COMPLETED' || statusUpper === 'PAID';

      const rev = Number(o.revenue || 0);
      const cogs = Number(o.estimatedCogs || 0);
      const profit = Number(o.grossProfit || 0);
      if (!isCancelled) {
        sumRev += rev;
        sumCogs += cogs;
        sumProfit += profit;
      }

      const createdStr = o.createdAt ? new Date(o.createdAt).toLocaleString('vi-VN') : '';
      const shortOrderId = String(o.orderId || '').length > 14 ? String(o.orderId).slice(0, 8).toUpperCase() : String(o.orderId || '');

      const statusStyle = makeCellStyle({
        bold: true,
        align: 'center',
        bg: isCancelled ? 'FFF1F2' : isCompleted ? 'ECFDF5' : 'FEF3C7',
        color: isCancelled ? 'BE123C' : isCompleted ? '047857' : 'B45309',
      });

      setCell(ws, r, 0, shortOrderId, makeCellStyle({ bold: true, align: 'center', bg, color: '1E3A8A' }));
      setCell(ws, r, 1, String(o.branchName || ''), makeCellStyle({ bg }));
      setCell(ws, r, 2, String(o.orderType || ''), makeCellStyle({ align: 'center', bg }));
      setCell(ws, r, 3, String(o.status || ''), statusStyle);
      setCell(ws, r, 4, String(o.paymentMethod || ''), makeCellStyle({ align: 'center', bg }));
      setCell(ws, r, 5, String(o.itemsSummary || ''), makeCellStyle({ bg, wrap: true }));
      setCell(ws, r, 6, rev, makeCellStyle({ align: 'right', bg, numFmt: '#,##0' }));
      setCell(ws, r, 7, cogs, makeCellStyle({ align: 'right', bg, numFmt: '#,##0', color: '64748B' }));
      setCell(ws, r, 8, profit, makeCellStyle({ bold: true, align: 'right', bg, numFmt: '#,##0', color: profit >= 0 ? '047857' : 'BE123C' }));
      setCell(ws, r, 9, String(o.cancelReason || ''), makeCellStyle({ bg, wrap: true, color: isCancelled ? 'BE123C' : '64748B' }));
      setCell(ws, r, 10, createdStr, makeCellStyle({ align: 'center', bg, color: '475569' }));

      rawRows.push([
        shortOrderId,
        o.branchName || '',
        o.orderType || '',
        o.status || '',
        o.paymentMethod || '',
        o.itemsSummary || '',
        rev,
        cogs,
        profit,
        o.cancelReason || '',
        createdStr,
      ]);
    });

    const totalRow = headerRow + 1 + params.detailOrders.length;
    for (let c = 0; c < headers.length; c++) {
      setCell(ws, totalRow, c, '', makeCellStyle({ isTotal: true, bg: 'EFF6FF' }));
    }
    setCell(ws, totalRow, 5, 'TỔNG CỘNG (ĐƠN HỢP LỆ)', makeCellStyle({ isTotal: true, bg: 'EFF6FF', align: 'right' }));
    setCell(ws, totalRow, 6, sumRev, makeCellStyle({ isTotal: true, bg: 'EFF6FF', align: 'right', numFmt: '#,##0' }));
    setCell(ws, totalRow, 7, sumCogs, makeCellStyle({ isTotal: true, bg: 'EFF6FF', align: 'right', numFmt: '#,##0' }));
    setCell(ws, totalRow, 8, sumProfit, makeCellStyle({ isTotal: true, bg: 'ECFDF5', color: '047857', align: 'right', numFmt: '#,##0' }));

    updateRange(ws, totalRow, headers.length - 1);
  }

  ws['!cols'] = autoFitColumns(
    rawRows,
    [13, 24, 14, 15, 16, 36, 18, 17, 20, 22, 22],
    [18, 32, 18, 18, 20, 48, 22, 20, 22, 34, 24],
  );
  ws['!rows'] = [
    { hpt: 30 },
    { hpt: 22 },
    { hpt: 10 },
    { hpt: 26 },
    ...params.detailOrders.map((o) => {
      const len = String(o.itemsSummary || '').length;
      return { hpt: len > 45 ? Math.min(60, 20 + Math.ceil(len / 42) * 14) : 22 };
    }),
    { hpt: 25 },
  ];
  return ws;
}

export function exportReportToExcel(params: ExportReportParams) {
  const wb = XLSX.utils.book_new();

  XLSX.utils.book_append_sheet(wb, buildOverviewSheet(params), 'Tong_Quan');
  XLSX.utils.book_append_sheet(wb, buildTopProductsSheet(params), 'Top_Mon_Ban_Chay');

  if (params.selectedBranchId === 'ALL' && params.branchComparison.length > 0) {
    XLSX.utils.book_append_sheet(wb, buildBranchComparisonSheet(params), 'So_Sanh_Chi_Nhanh');
  }

  XLSX.utils.book_append_sheet(wb, buildDetailOrdersSheet(params), 'Chi_Tiet_Don_Hang');

  const fileName = `Bao_Cao_N70_${params.selectedBranchId}_${params.startDate}_${params.endDate}.xlsx`;
  XLSX.writeFile(wb, fileName);
}
