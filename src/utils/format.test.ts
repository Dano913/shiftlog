import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateShiftHours, estimateShiftPay } from './format.ts';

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
