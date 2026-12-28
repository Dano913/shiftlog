import type {
  HourlyRates,
  MonthlyShiftSummary,
  PayslipRecord,
  ShiftRecord,
} from '../types/shifts';
import { SHIFT_TYPE_META } from '../types/shifts.ts';

export function uid(prefix = 'sh'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function toISODate(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function toYearMonth(d: Date = new Date()): string {
  return toISODate(d).slice(0, 7);
}

export function addDaysISO(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + days);
  return toISODate(dt);
}

const eurFormatter = new Intl.NumberFormat('es-ES', {
  style: 'currency',
  currency: 'EUR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatEUR(amount: number): string {
  return eurFormatter.format(Number.isFinite(amount) ? amount : 0);
}

const MONTH_NAMES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

const SHORT_MONTHS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const WEEKDAYS_SHORT = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

export function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return ym;
  return `${MONTH_NAMES[m - 1]} ${y}`;
}

export function formatShortDateWithDay(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  const dt = new Date(y, m - 1, d);
  return `${WEEKDAYS_SHORT[dt.getDay()]} ${d} ${SHORT_MONTHS[m - 1]}`;
}

export function shiftMonth(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1 + delta, 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

function parseTimeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

/**
 * Calculates total worked hours AND Spanish legal night hours (22:00 - 06:00),
 * accurately handling overnight shifts crossing midnight.
 */
export function calculateShiftHours(
  startTime: string,
  endTime: string,
  breakMinutes = 0
): { totalHours: number; nightHours: number } {
  const start = parseTimeToMinutes(startTime);
  let end = parseTimeToMinutes(endTime);
  if (end <= start) end += 24 * 60; // crosses midnight

  const grossMins = Math.max(0, end - start);
  const netMins = Math.max(0, grossMins - Math.max(0, breakMinutes));

  // Night windows on a 48h timeline: [0..360] (00:00-06:00), [1320..1800] (22:00-30:00), [2760..2880]
  const nightWindows: Array<[number, number]> = [
    [0, 6 * 60],
    [22 * 60, 30 * 60],
    [46 * 60, 48 * 60],
  ];

  let nightMins = 0;
  for (const [wStart, wEnd] of nightWindows) {
    const overlap = Math.max(0, Math.min(end, wEnd) - Math.max(start, wStart));
    nightMins += overlap;
  }

  return {
    totalHours: Number((netMins / 60).toFixed(2)),
    nightHours: Number((Math.min(netMins, nightMins) / 60).toFixed(2)),
  };
}

export function getShiftStartDate(shift: ShiftRecord): Date {
  const [y, m, d] = shift.date.split('-').map(Number);
  const [hh, mm] = shift.startTime.split(':').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0, 0);
}

export function getShiftEndDate(shift: ShiftRecord): Date {
  const start = getShiftStartDate(shift);
  const { totalHours } = calculateShiftHours(shift.startTime, shift.endTime, 0);
  return new Date(start.getTime() + totalHours * 3600 * 1000);
}

export function formatCountdown(targetDate: Date, nowMs = Date.now()): string {
  const diffMin = Math.round((targetDate.getTime() - nowMs) / 60000);
  if (diffMin <= 0) return 'En curso / ahora';
  if (diffMin < 60) return `en ${diffMin} min`;
  const hours = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  if (hours < 24) return `en ${hours}h ${mins}m`;
  const days = Math.floor(hours / 24);
  const remH = hours % 24;
  return `en ${days}d ${remH}h`;
}

export interface ShiftPayBreakdown {
  totalHours: number;
  nightHours: number;
  weekendOrHoliday: boolean;
  hourlyRateUsed: number;
  basePay: number;
  nightPay: number;
  holidayPay: number;
  fixedPay: number;
  plusesTotal: number;
  gross: number;
  net: number;
}

export function computeShiftPayBreakdown(
  shift: ShiftRecord,
  rates: HourlyRates
): ShiftPayBreakdown {
  const { totalHours, nightHours } = calculateShiftHours(
    shift.startTime,
    shift.endTime,
    shift.breakMinutes
  );

  const hourlyRateUsed =
    shift.customHourlyRate && shift.customHourlyRate > 0
      ? shift.customHourlyRate
      : shift.isExtra || shift.type === 'extra'
      ? rates.extraHourlyRate || rates.baseHourlyRate
      : rates.baseHourlyRate;

  const basePay = totalHours * hourlyRateUsed;
  const nightPay = nightHours * rates.nightPlusHourly;
  const dayOfWeek = shift.date ? new Date(`${shift.date}T12:00:00Z`).getUTCDay() : -1;
  const weekendOrHoliday = shift.isHoliday || dayOfWeek === 0 || dayOfWeek === 6;
  const holidayPay = weekendOrHoliday ? totalHours * rates.holidayPlusHourly : 0;
  const fixedPay = shift.fixedPay && shift.fixedPay > 0 ? shift.fixedPay : 0;
  const plusesTotal = nightPay + holidayPay + fixedPay;
  const gross = basePay + plusesTotal;
  const net = gross * (rates.estimatedNetRatio || 0.82);

  return {
    totalHours,
    nightHours,
    weekendOrHoliday,
    hourlyRateUsed: Number(hourlyRateUsed.toFixed(4)),
    basePay: Number(basePay.toFixed(2)),
    nightPay: Number(nightPay.toFixed(2)),
    holidayPay: Number(holidayPay.toFixed(2)),
    fixedPay: Number(fixedPay.toFixed(2)),
    plusesTotal: Number(plusesTotal.toFixed(2)),
    gross: Number(gross.toFixed(2)),
    net: Number(net.toFixed(2)),
  };
}

export function estimateShiftPay(shift: ShiftRecord, rates: HourlyRates): { gross: number; net: number } {
  const b = computeShiftPayBreakdown(shift, rates);
  return { gross: b.gross, net: b.net };
}

/** Computes monthly shift + payslip summary exported inside turnos_nominas.json for CashLog */
export function computeSummaryByMonth(
  shifts: ShiftRecord[],
  payslips: PayslipRecord[],
  rates: HourlyRates
): Record<string, MonthlyShiftSummary> {
  const out: Record<string, MonthlyShiftSummary> = {};

  const ensure = (month: string): MonthlyShiftSummary => {
    if (!out[month]) {
      out[month] = {
        month,
        shiftCount: 0,
        totalHours: 0,
        nightHours: 0,
        holidayHours: 0,
        extraHours: 0,
        estimatedGross: 0,
        estimatedNet: 0,
      };
    }
    return out[month];
  };

  for (const sh of shifts) {
    const month = sh.date.slice(0, 7);
    const b = ensure(month);
    const { totalHours, nightHours } = calculateShiftHours(sh.startTime, sh.endTime, sh.breakMinutes);
    const est = estimateShiftPay(sh, rates);

    b.shiftCount += 1;
    b.totalHours = Number((b.totalHours + totalHours).toFixed(2));
    b.nightHours = Number((b.nightHours + nightHours).toFixed(2));
    if (sh.isHoliday) b.holidayHours = Number((b.holidayHours + totalHours).toFixed(2));
    if (sh.isExtra || sh.type === 'extra') b.extraHours = Number((b.extraHours + totalHours).toFixed(2));
    b.estimatedGross = Number((b.estimatedGross + est.gross).toFixed(2));
    b.estimatedNet = Number((b.estimatedNet + est.net).toFixed(2));
  }

  for (const p of payslips) {
    const b = ensure(p.month);
    b.actualGross = Number(((b.actualGross ?? 0) + p.grossSalary).toFixed(2));
    b.actualNet = Number(((b.actualNet ?? 0) + p.netSalary).toFixed(2));
  }

  return out;
}

function toICSDateTime(dt: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}${pad(dt.getMonth() + 1)}${pad(dt.getDate())}T${pad(dt.getHours())}${pad(dt.getMinutes())}00`;
}

/** Generates a standard .ics calendar file with native VALARM reminders for mobile/PC calendars */
export function buildShiftsICS(shifts: ShiftRecord[]): string {
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Sentry//Turnos Laborales//ES',
    'CALSCALE:GREGORIAN',
  ];

  for (const sh of shifts) {
    const start = getShiftStartDate(sh);
    const end = getShiftEndDate(sh);
    const meta = SHIFT_TYPE_META[sh.type];
    const summary = `Turno ${meta.label}${sh.location ? ` · ${sh.location}` : ''}${sh.isHoliday ? ' (Festivo)' : ''}`;
    const desc = [
      `Horario: ${sh.startTime} - ${sh.endTime}`,
      sh.notes ? `Notas: ${sh.notes}` : '',
    ]
      .filter(Boolean)
      .join('\\n');

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${sh.id}@shiftlog`);
    lines.push(`DTSTART:${toICSDateTime(start)}`);
    lines.push(`DTEND:${toICSDateTime(end)}`);
    lines.push(`SUMMARY:${summary}`);
    if (sh.location) lines.push(`LOCATION:${sh.location}`);
    if (desc) lines.push(`DESCRIPTION:${desc}`);

    if (sh.reminderMinutesBefore > 0) {
      lines.push('BEGIN:VALARM');
      lines.push('ACTION:DISPLAY');
      lines.push(`DESCRIPTION:Aviso de ${summary}`);
      lines.push(`TRIGGER:-PT${sh.reminderMinutesBefore}M`);
      lines.push('END:VALARM');
    }
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

export function downloadICSFile(shifts: ShiftRecord[], filename: string): void {
  const content = buildShiftsICS(shifts);
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
