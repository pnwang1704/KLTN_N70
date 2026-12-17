import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as fs from 'fs';
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { PayrollPeriod } from './entities/payroll-period.entity';
import { PayrollItem } from './entities/payroll-item.entity';
import { ActorContext, assertManagerBranchAccess } from '../common/types/actor.type';

@Injectable()
export class PayrollExportService {
  constructor(
    @InjectRepository(PayrollPeriod)
    private readonly periodRepo: Repository<PayrollPeriod>,
    @InjectRepository(PayrollItem)
    private readonly itemRepo: Repository<PayrollItem>,
  ) {}

  private formatVnd(val: number): string {
    return `${Math.round(Number(val || 0)).toLocaleString('vi-VN')} đ`;
  }

  /**
   * Xuất bảng lương kỳ dạng Excel (.xlsx) chuẩn doanh nghiệp với công thức =SUM(...)
   */
  async buildExcelBuffer(
    periodId: string,
    actor?: ActorContext,
  ): Promise<{ filename: string; buffer: Buffer }> {
    const period = await this.periodRepo.findOne({ where: { id: periodId } });
    if (!period) throw new NotFoundException('Không tìm thấy kỳ lương');
    assertManagerBranchAccess(actor, period.branchId, 'bảng lương xuất Excel');

    const items = await this.itemRepo.find({
      where: { periodId: period.id },
      order: { employeeCode: 'ASC' },
    });

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'N70 Coffee & Tea POS System';
    workbook.created = new Date();

    const ws = workbook.addWorksheet(`Luong_T${period.month}_${period.year}`, {
      views: [{ state: 'frozen', ySplit: 4 }],
    });

    // Tiêu đề báo cáo (16 cột: A..P)
    ws.mergeCells('A1:P1');
    const titleCell = ws.getCell('A1');
    titleCell.value = `BẢNG LƯƠNG NHÂN VIÊN — CHI NHÁNH ${period.branchId} — THÁNG ${period.month}/${period.year}`;
    titleCell.font = { name: 'Arial', size: 14, bold: true, color: { argb: 'FF1E3A8A' } };
    titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
    ws.getRow(1).height = 28;

    ws.mergeCells('A2:P2');
    const subCell = ws.getCell('A2');
    subCell.value = `Trạng thái: ${period.status} | Tổng nhân sự: ${items.length} | Xuất lúc: ${new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}`;
    subCell.font = { name: 'Arial', size: 10, italic: true, color: { argb: 'FF4B5563' } };
    subCell.alignment = { horizontal: 'center', vertical: 'middle' };
    ws.getRow(2).height = 20;

    // Header dòng 4 (A..P = 16 cột, chèn cột K = Phụ trội Lễ)
    const headers = [
      'Mã NV',               // A (1)
      'Họ và tên',           // B (2)
      'Chức vụ',             // C (3)
      'Loại lương',          // D (4)
      'Số công',             // E (5)
      'Tổng giờ',            // F (6)
      'Giờ OT duyệt',        // G (7)
      'Trễ / Sớm',           // H (8)
      'Lương chính',         // I (9)
      'Tiền OT',             // J (10)
      'Phụ trội Lễ',         // K (11)
      'Phụ cấp',             // L (12)
      'Thưởng (CC + Thêm)',  // M (13)
      'Phạt + Khấu trừ',     // N (14)
      'Tạm ứng',             // O (15)
      'THỰC LÃNH (VNĐ)',     // P (16)
    ];

    const headerRow = ws.getRow(4);
    headerRow.values = headers;
    headerRow.height = 24;
    headerRow.eachCell((cell) => {
      cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } };
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFD1D5DB' } },
        bottom: { style: 'thin', color: { argb: 'FFD1D5DB' } },
        left: { style: 'thin', color: { argb: 'FFD1D5DB' } },
        right: { style: 'thin', color: { argb: 'FFD1D5DB' } },
      };
    });

    const startDataRow = 5;
    items.forEach((it, idx) => {
      const rowNum = startDataRow + idx;
      const row = ws.getRow(rowNum);
      const totalBonus = Number(it.attendanceBonus || 0) + Number(it.manualBonus || 0);
      const totalPenalty = Number(it.latePenalty || 0) + Number(it.manualDeduction || 0);

      row.values = [
        it.employeeCode,
        it.employeeName,
        it.role,
        it.salaryType === 'MONTHLY' ? 'Full-time' : 'Part-time',
        Number(it.workDays || 0),
        Number(it.totalWorkingHours || 0),
        Number(it.approvedOtHours || 0),
        `${it.lateCount || 0}/${it.earlyLeaveCount || 0}`,
        Number(it.basePay || 0),       // I (9)
        Number(it.otPay || 0),         // J (10)
        Number(it.holidayPay || 0),    // K (11)
        Number(it.allowance || 0),     // L (12)
        totalBonus,                    // M (13)
        totalPenalty,                  // N (14)
        Number(it.advanceAmount || 0), // O (15)
        // Công thức Excel sống tính thực lãnh từng dòng (I+J+K+L+M-N-O)
        {
          formula: `MAX(0, I${rowNum}+J${rowNum}+K${rowNum}+L${rowNum}+M${rowNum}-N${rowNum}-O${rowNum})`,
          result: Number(it.netSalary || 0),
        },
      ];

      row.height = 20;
      row.eachCell((cell, colNumber) => {
        cell.font = { name: 'Arial', size: 10, bold: colNumber === 16 };
        cell.border = {
          top: { style: 'thin', color: { argb: 'FFE5E7EB' } },
          bottom: { style: 'thin', color: { argb: 'FFE5E7EB' } },
          left: { style: 'thin', color: { argb: 'FFE5E7EB' } },
          right: { style: 'thin', color: { argb: 'FFE5E7EB' } },
        };
        if (colNumber >= 9) {
          cell.numFmt = '#,##0';
          cell.alignment = { horizontal: 'right', vertical: 'middle' };
        } else if (colNumber >= 5 && colNumber <= 8) {
          cell.alignment = { horizontal: 'center', vertical: 'middle' };
        } else {
          cell.alignment = { horizontal: 'left', vertical: 'middle' };
        }
        if (colNumber === 16) {
          cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF047857' } };
        }
      });
    });

    // Dòng TỔNG CỘNG dùng công thức =SUM(...) khớp chuẩn 16 cột A..P
    const endDataRow = Math.max(startDataRow, startDataRow + items.length - 1);
    const totalRowNum = startDataRow + items.length;
    const totalRow = ws.getRow(totalRowNum);
    totalRow.height = 24;

    totalRow.getCell(1).value = 'TỔNG CỘNG';
    ws.mergeCells(`A${totalRowNum}:D${totalRowNum}`);

    const sumCols = [
      { col: 5, letter: 'E', fmt: '0.##' },
      { col: 6, letter: 'F', fmt: '0.##' },
      { col: 7, letter: 'G', fmt: '0.##' },
      { col: 9, letter: 'I', fmt: '#,##0' },
      { col: 10, letter: 'J', fmt: '#,##0' },
      { col: 11, letter: 'K', fmt: '#,##0' },
      { col: 12, letter: 'L', fmt: '#,##0' },
      { col: 13, letter: 'M', fmt: '#,##0' },
      { col: 14, letter: 'N', fmt: '#,##0' },
      { col: 15, letter: 'O', fmt: '#,##0' },
      { col: 16, letter: 'P', fmt: '#,##0' },
    ];

    if (items.length > 0) {
      for (const sc of sumCols) {
        const cell = totalRow.getCell(sc.col);
        cell.value = { formula: `SUM(${sc.letter}${startDataRow}:${sc.letter}${endDataRow})` };
        cell.numFmt = sc.fmt;
      }
    }

    totalRow.eachCell((cell, colNumber) => {
      cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF111827' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
      cell.border = {
        top: { style: 'medium', color: { argb: 'FF9CA3AF' } },
        bottom: { style: 'double', color: { argb: 'FF9CA3AF' } },
        left: { style: 'thin', color: { argb: 'FFD1D5DB' } },
        right: { style: 'thin', color: { argb: 'FFD1D5DB' } },
      };
      if (colNumber >= 9) cell.alignment = { horizontal: 'right', vertical: 'middle' };
      else if (colNumber >= 5) cell.alignment = { horizontal: 'center', vertical: 'middle' };
      else cell.alignment = { horizontal: 'center', vertical: 'middle' };
    });

    const widths = [10, 24, 12, 12, 10, 11, 13, 10, 15, 14, 15, 14, 18, 16, 14, 18];
    widths.forEach((w, idx) => {
      ws.getColumn(idx + 1).width = w;
    });

    const arrayBuffer = await workbook.xlsx.writeBuffer();
    return {
      filename: `BangLuong_CN${period.branchId}_T${period.month}_${period.year}.xlsx`,
      buffer: Buffer.from(arrayBuffer),
    };
  }

  private resolveUnicodeFont(): { regular?: string; bold?: string } {
    const candidates = [
      {
        regular: '/usr/share/fonts/dejavu/DejaVuSans.ttf',
        bold: '/usr/share/fonts/dejavu/DejaVuSans-Bold.ttf',
      },
      {
        regular: 'C:/Windows/Fonts/arial.ttf',
        bold: 'C:/Windows/Fonts/arialbd.ttf',
      },
    ];
    for (const c of candidates) {
      if (fs.existsSync(c.regular)) {
        return {
          regular: c.regular,
          bold: fs.existsSync(c.bold) ? c.bold : c.regular,
        };
      }
    }
    return {};
  }

  /**
   * Xuất phiếu lương PDF định dạng A5 (hoặc in nhiệt 80mm) chuẩn Unicode tiếng Việt
   */
  async buildPayslipPdfBuffer(
    itemId: string,
    format: 'a5' | 'thermal' = 'a5',
    actor?: ActorContext,
  ): Promise<{ filename: string; buffer: Buffer; employeeId: string }> {
    const item = await this.itemRepo.findOne({
      where: { id: itemId },
      relations: { period: true },
    });
    if (!item || !item.period) {
      throw new NotFoundException('Không tìm thấy phiếu lương');
    }
    assertManagerBranchAccess(actor, item.period.branchId, 'phiếu lương PDF');

    const period = item.period;
    const snap = item.calculationSnapshot;
    const fonts = this.resolveUnicodeFont();

    return new Promise((resolve, reject) => {
      const isThermal = format === 'thermal';
      const doc = new PDFDocument({
        size: isThermal ? [226, 460] : 'A5',
        margin: isThermal ? 14 : 28,
      });

      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(c));
      doc.on('end', () =>
        resolve({
          filename: `PhieuLuong_${item.employeeCode}_T${period.month}_${period.year}.pdf`,
          buffer: Buffer.concat(chunks),
          employeeId: item.employeeId,
        }),
      );
      doc.on('error', reject);

      const fontRegular = fonts.regular || 'Helvetica';
      const fontBold = fonts.bold || 'Helvetica-Bold';

      // Header
      doc.font(fontBold).fontSize(isThermal ? 11 : 14).text('N70 COFFEE & TEA', { align: 'center' });
      doc
        .font(fontBold)
        .fontSize(isThermal ? 9.5 : 12)
        .text(`PHIẾU LƯƠNG THÁNG ${period.month}/${period.year}`, { align: 'center' });
      doc
        .font(fontRegular)
        .fontSize(isThermal ? 7.5 : 9)
        .fillColor('#555555')
        .text(`Chi nhánh ${period.branchId} • Trạng thái: ${period.status}`, { align: 'center' });

      doc.moveDown(0.6);
      doc.fillColor('#000000');

      const drawLine = () => {
        const y = doc.y;
        doc
          .moveTo(doc.page.margins.left, y)
          .lineTo(doc.page.width - doc.page.margins.right, y)
          .strokeColor('#CCCCCC')
          .lineWidth(0.7)
          .stroke();
        doc.moveDown(0.4);
      };

      const drawRow = (label: string, value: string, bold = false) => {
        const leftX = doc.page.margins.left;
        const contentW = doc.page.width - doc.page.margins.left - doc.page.margins.right;
        const y = doc.y;
        doc.font(bold ? fontBold : fontRegular).fontSize(isThermal ? 8 : 9.5);
        doc.text(label, leftX, y, { width: contentW * 0.58 });
        doc.text(value, leftX + contentW * 0.58, y, {
          width: contentW * 0.42,
          align: 'right',
        });
        doc.moveDown(0.25);
      };

      drawLine();
      drawRow('Nhân viên:', `${item.employeeName} (${item.employeeCode})`, true);
      drawRow('Chức vụ / Hình thức:', `${item.role} • ${item.salaryType === 'MONTHLY' ? 'Full-time' : 'Part-time'}`);
      if (snap?.bankAccountMasked) {
        drawRow('Tài khoản nhận:', `${snap.bankName ? snap.bankName + ' - ' : ''}${snap.bankAccountMasked}`);
      }
      drawRow('Công / Tổng giờ:', `${item.workDays} công • ${item.totalWorkingHours} giờ`);
      if (Number(item.holidayHours || 0) > 0) {
        drawRow('Giờ làm Ngày lễ:', `${item.holidayHours} giờ`);
      }
      drawRow('OT duyệt / Trễ-Sớm:', `${item.approvedOtHours}h OT • ${item.lateCount} trễ / ${item.earlyLeaveCount} sớm`);

      doc.moveDown(0.2);
      drawLine();

      drawRow('Lương chính:', this.formatVnd(item.basePay));
      if (Number(item.otPay) > 0) drawRow('Tiền tăng ca (OT):', `+ ${this.formatVnd(item.otPay)}`);
      if (Number(item.holidayPay) > 0) drawRow('Phụ trội Ngày lễ:', `+ ${this.formatVnd(item.holidayPay)}`);
      if (Number(item.allowance) > 0) drawRow('Phụ cấp:', `+ ${this.formatVnd(item.allowance)}`);
      if (Number(item.attendanceBonus) > 0) drawRow('Thưởng chuyên cần:', `+ ${this.formatVnd(item.attendanceBonus)}`);
      if (Number(item.manualBonus) > 0) drawRow('Thưởng khác:', `+ ${this.formatVnd(item.manualBonus)}`);
      if (Number(item.latePenalty) > 0) drawRow('Phạt đi trễ/về sớm:', `- ${this.formatVnd(item.latePenalty)}`);
      if (Number(item.manualDeduction) > 0) drawRow('Khấu trừ khác:', `- ${this.formatVnd(item.manualDeduction)}`);
      if (Number(item.advanceAmount) > 0) drawRow('Tạm ứng lương:', `- ${this.formatVnd(item.advanceAmount)}`);

      doc.moveDown(0.2);
      drawLine();
      drawRow('THỰC LÃNH:', this.formatVnd(item.netSalary), true);

      if (item.note) {
        doc.moveDown(0.3);
        doc.font(fontRegular).fontSize(isThermal ? 7.5 : 8.5).fillColor('#444444').text(`Ghi chú: ${item.note}`);
      }

      doc.moveDown(0.8);
      doc
        .font(fontRegular)
        .fontSize(isThermal ? 7 : 8)
        .fillColor('#777777')
        .text(
          `Chốt theo snapshot lúc: ${
            snap?.snapshotAt
              ? new Date(snap.snapshotAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })
              : new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })
          }`,
          { align: 'center' },
        );

      doc.end();
    });
  }
}
