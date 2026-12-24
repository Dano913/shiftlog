import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateShiftHours, computeShiftPayBreakdown, estimateShiftPay } from './format.ts';

test('calculateShiftHours calcula horas diurnas, nocturnas y cruces de medianoche', () => {
  const day = calculateShiftHours('07:00', '15:00', 0);
  assert.equal(day.totalHours, 8);
  assert.equal(day.nightHours, 0);

  const night = calculateShiftHours('22:00', '06:00', 0);
  assert.equal(night.totalHours, 8);
  assert.equal(night.nightHours, 8);

  const mixed = calculateShiftHours('18:00', '02:00', 30);
  assert.equal(mixed.totalHours, 7.5);
  assert.equal(mixed.nightHours, 4);
});

test('estimateShiftPay aplica plus nocturno, festivo y ratio neto', () => {
  const res = estimateShiftPay(
    {
      id: 's1',
      date: '2026-10-12',
      startTime: '22:00',
      endTime: '06:00',
      breakMinutes: 0,
      type: 'noche',
      isHoliday: true,
      isExtra: false,
      reminderMinutesBefore: 60,
    },
    {
      baseHourlyRate: 10,
      nightPlusHourly: 1,
      holidayPlusHourly: 2,
      extraHourlyRate: 15,
      estimatedNetRatio: 0.85,
    }
  );
  // 8h * (10 + 1 + 2) = 104 bruto, 88.4 neto
  assert.equal(res.gross, 104);
  assert.equal(res.net, 88.4);
});

test('estimateShiftPay aplica tarifa especial (€/h) e importe fijo (€)', () => {
  const res = estimateShiftPay(
    {
      id: 's2',
      date: '2026-10-08', // jueves
      startTime: '18:00',
      endTime: '22:00',
      breakMinutes: 0,
      type: 'guardia',
      isHoliday: false,
      isExtra: false,
      customHourlyRate: 12.5,
      fixedPay: 20,
      reminderMinutesBefore: 0,
    },
    {
      baseHourlyRate: 7.63,
      nightPlusHourly: 0.77,
      holidayPlusHourly: 0.22,
      extraHourlyRate: 7.63,
      estimatedNetRatio: 0.9,
    }
  );
  // 4h * 12.5 + 20 = 70 bruto, 63 neto
  assert.equal(res.gross, 70);
  assert.equal(res.net, 63);
});

test('computeShiftPayBreakdown separa horas a precio normal + pluses de finde, nocturna y fijo', () => {
  const b = computeShiftPayBreakdown(
    {
      id: 's3',
      date: '2026-11-08', // domingo
      startTime: '18:00',
      endTime: '23:00',
      breakMinutes: 0,
      type: 'guardia',
      isHoliday: false,
      isExtra: false,
      fixedPay: 25,
      reminderMinutesBefore: 0,
    },
    {
      baseHourlyRate: 8.9,
      nightPlusHourly: 0.77,
      holidayPlusHourly: 0.22,
      extraHourlyRate: 8.9,
      estimatedNetRatio: 0.935,
    }
  );
  assert.equal(b.totalHours, 5);
  assert.equal(b.nightHours, 1);
  assert.equal(b.weekendOrHoliday, true);
  assert.equal(b.basePay, 44.5);
  assert.equal(b.nightPay, 0.77);
  assert.equal(b.holidayPay, 1.1);
  assert.equal(b.fixedPay, 25);
  assert.equal(b.plusesTotal, 26.87);
  assert.equal(b.gross, 71.37);
});
