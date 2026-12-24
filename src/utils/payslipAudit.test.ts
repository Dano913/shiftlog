import assert from 'node:assert/strict';
import test from 'node:test';
import type { ShiftRecord } from '../types/shifts.ts';
import {
  auditPayslip,
  explainPayslipConcept,
  parsePayslipTextOffline,
  reconstructPdfLines,
  reconstructPdfLinesFromTransforms,
} from './payslipAudit.ts';

// Texto sintético de prueba (cifras ficticias, mismo layout tabular)
const SYNTHETIC_PAYSLIP_TEXT = `
COTIZACIONES DEL PERIODO BASE % DESCUENTOS
CONTING. GENERALES 500,00 4,85 24,25
DESEMPLEO Y F.P. 500,00 1,65 8,25
HORAS EXTRAS 0,00 4,70 0,00
BASE MES I.R.P.F 500,00 2,00 10,00
CONCEPTOS CANTIDAD PRECIO DEVENGOS DEDUCCIONES
Salario Base 40,0000 10,000000 400,00
Plus Nocturnidad 5,0000 1,000000 5,00
Plus Fin de Semana/Festivos 10,0000 0,500000 5,00
Servicios Especiales 40,00
Paga Extra de Julio 40,0000 0,625000 25,00
Paga Extra de Diciembre 40,0000 0,625000 25,00
Descuento Seguridad Social 32,50
Cotiz. Contig. Com. Empresa 120,00
Cotiz. Desempleo Empresa 25,00
TOTALES 500,00 42,50
PERIODO 01/10/26 al 31/10/26
NETO A PERCIBIR 457,50
`;

test('parsePayslipTextOffline extrae periodo, conceptos, SS, IRPF y filtra filas de empresa', () => {
  const draft = parsePayslipTextOffline(SYNTHETIC_PAYSLIP_TEXT, '2026-10-31');
  assert.equal(draft.month, '2026-10');
  assert.equal(draft.grossSalary, 500);
  assert.equal(draft.socialSecurityAmount, 32.5);
  assert.equal(draft.irpfPercent, 2);
  assert.equal(draft.irpfAmount, 10);
  assert.equal(draft.netSalary, 457.5);
  assert.equal(draft.totalHours, 40);
  assert.equal(draft.nightHours, 5);
  assert.equal(draft.holidayHours, 10);

  // No debe incluir cotizaciones de empresa
  assert.equal(
    draft.concepts.some((c) => c.label.toLowerCase().includes('empresa')),
    false
  );
  // Debe haber extraído los 6 devengos + 3 deducciones (CG, Desempleo, IRPF)
  const earnings = draft.concepts.filter((c) => c.category !== 'deduccion');
  assert.equal(earnings.length, 6);
});

test('auditPayslip valida OK una nómina cuadrada y detecta descuadre si se altera el neto', () => {
  const draft = parsePayslipTextOffline(SYNTHETIC_PAYSLIP_TEXT, '2026-10-31');
  const okReport = auditPayslip(draft);
  assert.equal(okReport.overall, 'ok');
  assert.equal(okReport.netDiff, 0);

  const badReport = auditPayslip({ ...draft, netSalary: 440 });
  assert.equal(badReport.overall, 'error');
  assert.ok(badReport.checks.some((c) => c.id === 'net_balance' && c.status === 'error'));
});

test('auditPayslip cruza horas contra turnos registrados del mes y avisa diferencias', () => {
  const draft = parsePayslipTextOffline(SYNTHETIC_PAYSLIP_TEXT, '2026-10-31');
  const shifts: ShiftRecord[] = [
    {
      id: 'sh1',
      date: '2026-10-05',
      startTime: '07:00',
      endTime: '15:00',
      breakMinutes: 0,
      type: 'manana',
      isHoliday: false,
      isExtra: false,
      reminderMinutesBefore: 60,
    },
  ];
  const report = auditPayslip(draft, shifts);
  assert.ok(report.checks.some((c) => c.id === 'shifts_match' && c.status === 'warn'));
});

test('explainPayslipConcept devuelve explicación legible en español', () => {
  const msg = explainPayslipConcept('Plus Nocturnidad', 'nocturnidad');
  assert.ok(msg.toLowerCase().includes('nocturna'));
});

test('reconstructPdfLines reconstruye filas visuales desde un PDF emitido columna a columna', () => {
  // Simula un PDF tabular que emite primero toda la columna de etiquetas y luego las de números
  const scrambledSpans = [
    { str: 'Salario Base', x: 40, y: 500 },
    { str: 'Plus Nocturnidad', x: 40, y: 480 },
    { str: '40,0000', x: 260, y: 500 },
    { str: '5,0000', x: 260, y: 480 },
    { str: '10,000000', x: 340, y: 500 },
    { str: '1,000000', x: 340, y: 480 },
    { str: '400,00', x: 420, y: 500 },
    { str: '5,00', x: 420, y: 480 },
    { str: 'CONTING. GENERALES', x: 40, y: 600 },
    { str: '500,00', x: 160, y: 600 },
    { str: '4,85', x: 210, y: 600 },
    { str: '24,25', x: 260, y: 600 },
    { str: 'BASE MES I.R.P.F', x: 320, y: 600 },
    { str: '500,00', x: 420, y: 600 },
    { str: '0,00', x: 470, y: 600 },
    { str: '0,00', x: 510, y: 600 },
  ];
  const lines = reconstructPdfLines(scrambledSpans);
  assert.equal(lines[0], 'CONTING. GENERALES 500,00 4,85 24,25 BASE MES I.R.P.F 500,00 0,00 0,00');
  assert.equal(lines[1], 'Salario Base 40,0000 10,000000 400,00');
  assert.equal(lines[2], 'Plus Nocturnidad 5,0000 1,000000 5,00');

  const parsed = parsePayslipTextOffline(lines.join('\n'), '2026-10-31');
  assert.equal(parsed.totalHours, 40);
  assert.equal(parsed.nightHours, 5);
  assert.equal(parsed.socialSecurityAmount, 24.25);
  assert.equal(parsed.concepts.filter((c) => c.category !== 'deduccion').length, 2);
});

test('reconstructPdfLinesFromTransforms reconstruye nóminas rotadas 90° en página vertical', () => {
  // Simula viewport estándar [1, 0, 0, -1, 0, 842] con texto rotado 90° antihorario (a=0, b=10 en PDF -> b=-10 en viewport)
  const viewport = [1, 0, 0, -1, 0, 842];
  const rotatedItems = [
    // Fila 1 (top = x 100): Salario Base (izq = y_pdf 100) ... 400,00 (der = y_pdf 500)
    { str: 'Salario Base', transform: [0, 10, -10, 0, 100, 100] },
    { str: '40,0000', transform: [0, 10, -10, 0, 100, 300] },
    { str: '10,000000', transform: [0, 10, -10, 0, 100, 400] },
    { str: '400,00', transform: [0, 10, -10, 0, 100, 500] },
    // Fila 2 (bottom = x 400): NETO A PERCIBIR ... 367,50
    { str: 'NETO A PERCIBIR', transform: [0, 10, -10, 0, 400, 350] },
    { str: '367,50', transform: [0, 10, -10, 0, 400, 500] },
  ];
  const lines = reconstructPdfLinesFromTransforms(rotatedItems, viewport);
  assert.equal(lines[0], 'Salario Base 40,0000 10,000000 400,00');
  assert.equal(lines[1], 'NETO A PERCIBIR 367,50');
});

test('parsePayslipTextOffline extrae Locomoción y Gratificación y auditPayslip cuenta sábados/domingos', () => {
  const text = `
Salario Base 10,0000 10,000000 100,00
Plus Fin de Semana/Festivos 10,0000 0,500000 5,00
Locomocion 150,00
Gratificacion Mes Anterior 1,00
Descuento Seguridad Social 10,00
TOTALES 256,00 10,00
PERIODO 01/10/26 al 31/10/26
NETO A PERCIBIR 246,00
`;
  const parsed = parsePayslipTextOffline(text, '2026-10-31');
  assert.equal(parsed.employer, 'Prosegur');
  assert.ok(parsed.concepts.some((c) => c.label === 'Locomoción' && c.amount === 150));
  assert.ok(parsed.concepts.some((c) => c.label === 'Gratificación Mes Anterior' && c.amount === 1));

  // Sábado 2026-10-10 (6h) + Domingo 2026-10-11 (4h) = 10h finde sin marcar isHoliday manualmente
  const weekendShifts: ShiftRecord[] = [
    {
      id: 'w1',
      date: '2026-10-10',
      startTime: '10:00',
      endTime: '16:00',
      breakMinutes: 0,
      type: 'guardia',
      isHoliday: false,
      isExtra: false,
      reminderMinutesBefore: 60,
    },
    {
      id: 'w2',
      date: '2026-10-11',
      startTime: '10:00',
      endTime: '14:00',
      breakMinutes: 0,
      type: 'guardia',
      isHoliday: false,
      isExtra: false,
      reminderMinutesBefore: 60,
    },
  ];
  const report = auditPayslip(parsed, weekendShifts, 'mes anterior');
  assert.equal(report.overall, 'ok');
  assert.ok(report.checks.some((c) => c.id === 'shifts_match' && c.status === 'ok'));
});
