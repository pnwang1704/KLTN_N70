export const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

export interface VnDateParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  hour: number; // 0..23
  minute: number; // 0..59
  second: number; // 0..59
  dayOfWeek: number; // 0 (CN) .. 6 (T7)
  minuteOfDay: number; // 0..1439
  dateKey: string; // 'YYYY-MM-DD'
}

/**
 * Chuyển đổi tường minh sang múi giờ Việt Nam (Asia/Ho_Chi_Minh, UTC+07:00),
 * tuyệt đối không phụ thuộc vào TZ mặc định của hệ điều hành / container.
 */
export function getVnDateParts(input: Date | string | number): VnDateParts {
  const raw = input instanceof Date ? input : new Date(input);
  const shifted = new Date(raw.getTime() + VN_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  const hour = shifted.getUTCHours();
  const minute = shifted.getUTCMinutes();
  const second = shifted.getUTCSeconds();
  const dayOfWeek = shifted.getUTCDay();
  const minuteOfDay = hour * 60 + minute;
  const dateKey = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    dayOfWeek,
    minuteOfDay,
    dateKey,
  };
}

/**
 * Trả về khoảng thời gian chính xác của tháng [month/year] theo múi giờ +07:00:
 * - start: YYYY-MM-01T00:00:00.000+07:00
 * - end:   YYYY-MM-<lastDay>T23:59:59.999+07:00
 */
export function getVnMonthDateRange(month: number, year: number): { start: Date; end: Date } {
  const mm = String(month).padStart(2, '0');
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const dd = String(lastDay).padStart(2, '0');
  const start = new Date(`${year}-${mm}-01T00:00:00.000+07:00`);
  const end = new Date(`${year}-${mm}-${dd}T23:59:59.999+07:00`);
  return { start, end };
}

export function getVnDayRange(dateStr: string): { start: Date; end: Date } {
  const clean = String(dateStr || '').slice(0, 10);
  return {
    start: new Date(`${clean}T00:00:00.000+07:00`),
    end: new Date(`${clean}T23:59:59.999+07:00`),
  };
}

export function isSameVnDate(a: Date | string, b: Date | string): boolean {
  return getVnDateParts(a).dateKey === getVnDateParts(b).dateKey;
}

export function parseTimeToMinutes(timeStr: string): number {
  const [h, m] = String(timeStr || '00:00').split(':').map(Number);
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
}

/**
 * Tính số phút đi trễ (lateMinutes) và về sớm (earlyLeaveMinutes) độc lập,
 * hỗ trợ đầy đủ cả ca trong ngày lẫn ca đêm vắt qua 00:00 (endMin < startMin).
 */
export function computeShiftPunctuality(params: {
  shiftStartTime: string;
  shiftEndTime: string;
  gracePeriodMinutes?: number;
  checkInAt: Date | string;
  checkOutAt?: Date | string | null;
}): { lateMinutes: number; earlyLeaveMinutes: number; status: 'ON_TIME' | 'LATE' | 'EARLY_LEAVE' } {
  const startMin = parseTimeToMinutes(params.shiftStartTime);
  const endMin = parseTimeToMinutes(params.shiftEndTime);
  const grace = Math.max(0, Number(params.gracePeriodMinutes ?? 15));
  const shiftDurationMin = endMin >= startMin ? endMin - startMin : 1440 - startMin + endMin;

  const checkInDate = params.checkInAt instanceof Date ? params.checkInAt : new Date(params.checkInAt);
  const inParts = getVnDateParts(checkInDate);

  // Xác định mốc bắt đầu ca (shiftStartMs) gần nhất tương ứng với ngày check-in theo giờ VN
  let shiftStartDateKey = inParts.dateKey;
  if (endMin < startMin && inParts.minuteOfDay < endMin) {
    // Ca qua đêm (VD 22:00 - 06:00), nhân viên check-in sau 00:00 -> mốc bắt đầu ca thuộc ngày hôm trước
    const prevDay = new Date(checkInDate.getTime() - 24 * 60 * 60 * 1000);
    shiftStartDateKey = getVnDateParts(prevDay).dateKey;
  }

  const startH = String(Math.floor(startMin / 60)).padStart(2, '0');
  const startM = String(startMin % 60).padStart(2, '0');
  const shiftStartMs = new Date(`${shiftStartDateKey}T${startH}:${startM}:00.000+07:00`).getTime();
  const shiftEndMs = shiftStartMs + shiftDurationMin * 60 * 1000;

  // 1. Đi trễ: số phút vượt qua (shiftStart + grace)
  const minutesAfterStart = Math.floor((checkInDate.getTime() - shiftStartMs) / 60000);
  const lateMinutes = minutesAfterStart > grace ? minutesAfterStart - grace : 0;

  // 2. Về sớm: nếu có checkOutAt và check-out trước mốc kết thúc ca (shiftEndMs - grace)
  let earlyLeaveMinutes = 0;
  if (params.checkOutAt) {
    const checkOutDate =
      params.checkOutAt instanceof Date ? params.checkOutAt : new Date(params.checkOutAt);
    const minutesBeforeEnd = Math.floor((shiftEndMs - checkOutDate.getTime()) / 60000);
    if (minutesBeforeEnd > grace) {
      earlyLeaveMinutes = minutesBeforeEnd;
    }
  }

  // Giữ tương thích ngược cho cột status đơn trị
  const status: 'ON_TIME' | 'LATE' | 'EARLY_LEAVE' =
    lateMinutes > 0 ? 'LATE' : earlyLeaveMinutes > 0 ? 'EARLY_LEAVE' : 'ON_TIME';

  return { lateMinutes, earlyLeaveMinutes, status };
}
