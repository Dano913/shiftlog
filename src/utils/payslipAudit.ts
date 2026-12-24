import type {
  PayslipConcept,
  PayslipConceptCategory,
  PayslipRecord,
  ShiftRecord,
} from '../types/shifts.ts';
import { calculateShiftHours, toISODate, uid } from './format.ts';

export interface PdfTextSpan {
  str: string;
  x: number;
  y: number;
}

export interface PdfTransformItem {
  str: string;
  transform: number[];
}

export function multiplyTransformMatrix(
  m1: readonly number[],
  m2: readonly number[]
): [number, number, number, number, number, number] {
  const a1 = m1[0] ?? 1;
  const b1 = m1[1] ?? 0;
  const c1 = m1[2] ?? 0;
  const d1 = m1[3] ?? 1;
  const e1 = m1[4] ?? 0;
  const f1 = m1[5] ?? 0;

  const a2 = m2[0] ?? 1;
  const b2 = m2[1] ?? 0;
  const c2 = m2[2] ?? 0;
  const d2 = m2[3] ?? 1;
  const e2 = m2[4] ?? 0;
  const f2 = m2[5] ?? 0;

  return [
    a1 * a2 + c1 * b2,
    b1 * a2 + d1 * b2,
    a1 * c2 + c1 * d2,
    b1 * c2 + d1 * d2,
    a1 * e2 + c1 * f2 + e1,
    b1 * e2 + d1 * f2 + f1,
  ];
}

/**
 * Normaliza los items de pdfjs usando la matriz del viewport (maneja /Rotate 0/90/180/270)
 * y detecta si el texto está rotado ±90° sobre página vertical (muy común en nóminas SAP/Prosegur).
 */
export function reconstructPdfLinesFromTransforms(
  items: PdfTransformItem[],
  viewportTransform: readonly number[],
  yTolerance = 4
): string[] {
  const projected = items
    .filter((i) => i.str.trim().length > 0 && i.transform.length >= 6)
    .map((i) => {
      const tx = multiplyTransformMatrix(viewportTransform, i.transform);
      return { str: i.str, a: tx[0], b: tx[1], x: tx[4], y: tx[5] };
    });

  if (projected.length === 0) return [];

  let horizCount = 0;
  let rotUpCount = 0; // texto de abajo hacia arriba (b < 0)
  let rotDownCount = 0; // texto de arriba hacia abajo (b > 0)
  for (const p of projected) {
    if (Math.abs(p.a) >= Math.abs(p.b)) {
      horizCount++;
    } else if (p.b < 0) {
      rotUpCount++;
    } else {
      rotDownCount++;
    }
  }

  let spans: PdfTextSpan[];
  if (horizCount >= rotUpCount && horizCount >= rotDownCount) {
    // Texto horizontal en viewport: X izq->der, Y arriba->abajo (invertimos Y para orden descendente)
    spans = projected.map((p) => ({ str: p.str, x: p.x, y: -p.y }));
  } else if (rotUpCount >= rotDownCount) {
    // Rotado 90° antihorario: línea avanza en -Y, filas avanzan de izq a der (+X -> invertimos)
    spans = projected.map((p) => ({ str: p.str, x: -p.y, y: -p.x }));
  } else {
    // Rotado 90° horario: línea avanza en +Y, filas avanzan de der a izq (-X -> +X descendente)
    spans = projected.map((p) => ({ str: p.str, x: p.y, y: p.x }));
  }

  return reconstructPdfLines(spans, yTolerance);
}

/**
 * Reconstruye líneas visuales reales a partir de fragmentos PDF (que suelen venir
 * ordenados columna a columna en nóminas SAP/Prosegur): agrupa por coordenada Y
 * (tolerancia 4 pt) y ordena cada fila de izquierda a derecha por coordenada X.
 */
export function reconstructPdfLines(spans: PdfTextSpan[], yTolerance = 4): string[] {
  const valid = spans.filter((s) => s.str.trim().length > 0);
  if (valid.length === 0) return [];

  // Ordenar de arriba hacia abajo (Y descendente en coordenadas PDF)
  const sortedByY = [...valid].sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: Array<{ y: number; items: PdfTextSpan[] }> = [];

  for (const span of sortedByY) {
    const match = rows.find((r) => Math.abs(r.y - span.y) <= yTolerance);
    if (match) {
      match.items.push(span);
    } else {
      rows.push({ y: span.y, items: [span] });
    }
  }

  return rows
    .sort((a, b) => b.y - a.y)
    .map((row) =>
      row.items
        .sort((a, b) => a.x - b.x)
        .map((i) => i.str.trim())
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter(Boolean);
}

export interface PayslipAuditCheck {
  id: string;
  status: 'ok' | 'warn' | 'error';
  title: string;
  detail: string;
}

export interface PayslipAuditReport {
  overall: 'ok' | 'warn' | 'error';
  checks: PayslipAuditCheck[];
  earningsSum: number;
  deductionsSum: number;
  expectedNet: number;
  netDiff: number;
}

export interface OfflineParsedPayslip {
  employer: string;
  month: string; // YYYY-MM
  date: string; // YYYY-MM-DD
  grossSalary: number;
  netSalary: number;
  irpfAmount: number;
  irpfPercent: number;
  socialSecurityAmount: number;
  totalHours: number;
  nightHours: number;
  holidayHours: number;
  extraHours: number;
  concepts: PayslipConcept[];
  aiSummary: string;
  sourceEngine: 'offline-pdf';
}

function parseEsNum(raw: string): number {
  const cleaned = raw.replace(/[€\s]/g, '').trim();
  if (!cleaned) return 0;
  if (cleaned.includes(',') && cleaned.includes('.')) {
    return Number(cleaned.replace(/\./g, '').replace(',', '.')) || 0;
  }
  return Number(cleaned.replace(',', '.')) || 0;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function detectPeriodFromText(text: string, fallbackISO: string): { month: string; date: string } {
  // Ej: "PERIODO 01/11/26 al 30/11/26" o "01/11/2026 al 30/11/2026"
  const periodM = text.match(
    /periodo[^\d]{0,15}\d{1,2}[/-](\d{1,2})[/-](\d{2,4})\s+al\s+(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/i
  );
  if (periodM) {
    const endDay = periodM[3].padStart(2, '0');
    const endMonth = periodM[4].padStart(2, '0');
    const rawYear = periodM[5];
    const year = rawYear.length === 2 ? `20${rawYear}` : rawYear;
    return {
      month: `${year}-${endMonth}`,
      date: `${year}-${endMonth}-${endDay}`,
    };
  }
  const dmy = text.match(/\b(\d{1,2})[/-](\d{1,2})[/-](20\d{2})\b/);
  if (dmy) {
    const iso = `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
    return { month: iso.slice(0, 7), date: iso };
  }
  const ymd = text.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
  if (ymd) {
    return { month: `${ymd[1]}-${ymd[2]}`, date: ymd[0] };
  }
  return { month: fallbackISO.slice(0, 7), date: fallbackISO };
}

function classifyConcept(label: string): PayslipConceptCategory {
  const l = label.toLowerCase();
  if (l.includes('descuento') || l.includes('conting') || l.includes('desempleo') || l.includes('irpf') || l.includes('retenci')) {
    return 'deduccion';
  }
  if (l.includes('salario base')) return 'base';
  if (l.includes('nocturn')) return 'nocturnidad';
  if (l.includes('festiv') || l.includes('fin de semana') || l.includes('domingo')) return 'festivos';
  if (l.includes('hora') && l.includes('extra')) return 'extras';
  if (l.includes('paga extra') || l.includes('prorrata')) return 'paga_extra';
  return 'complemento';
}

/**
 * Explicación en lenguaje claro de a qué corresponde cada concepto de nómina.
 */
export function explainPayslipConcept(label: string, category: PayslipConceptCategory): string {
  const l = label.toLowerCase();
  if (l.includes('salario base')) {
    return 'Retribución base según convenio por las horas ordinarias trabajadas.';
  }
  if (l.includes('nocturn')) {
    return 'Plus adicional por las horas trabajadas en franja nocturna (22:00–06:00).';
  }
  if (l.includes('fin de semana') || l.includes('festiv')) {
    return 'Plus por horas trabajadas en sábado, domingo o día festivo.';
  }
  if (l.includes('servicios especiales')) {
    return 'Complemento por servicio o puesto especial asignado en el periodo.';
  }
  if (l.includes('paga extra') && l.includes('julio')) {
    return 'Prorrata mensual de la paga extraordinaria de verano (julio).';
  }
  if (l.includes('paga extra') && (l.includes('diciembre') || l.includes('navidad'))) {
    return 'Prorrata mensual de la paga extraordinaria de Navidad (diciembre).';
  }
  if (l.includes('paga extra') || l.includes('prorrata')) {
    return 'Parte proporcional mensual de paga extraordinaria prorrateada.';
  }
  if (l.includes('locomoci') || l.includes('kilometraj')) {
    return 'Compensación por desplazamiento o kilometraje realizado en servicio.';
  }
  if (l.includes('gratificaci')) {
    return 'Ajuste o gratificación extraordinaria (habitualmente regularización de mes anterior).';
  }
  if (l.includes('transporte')) {
    return 'Complemento de desplazamiento/transporte según convenio.';
  }
  if (l.includes('vestuario')) {
    return 'Complemento para mantenimiento de uniformidad/vestuario.';
  }
  if (l.includes('peligrosidad') || l.includes('arma')) {
    return 'Plus de peligrosidad o servicio con arma reglamentaria.';
  }
  if (l.includes('conting')) {
    return 'Cotización del trabajador a Contingencias Comunes (4,70 %) + MEI (0,15 %).';
  }
  if (l.includes('desempleo')) {
    return 'Cotización del trabajador por Desempleo (1,55 %) y Formación Profesional (0,10 %).';
  }
  if (l.includes('seguridad social')) {
    return 'Suma total de aportaciones del trabajador a la Seguridad Social.';
  }
  if (l.includes('irpf') || l.includes('retenci')) {
    return 'Retención a cuenta del Impuesto sobre la Renta (IRPF).';
  }
  if (category === 'extras') return 'Compensación por horas extraordinarias realizadas.';
  if (category === 'deduccion') return 'Descuento o retención aplicada sobre el salario bruto.';
  return 'Complemento salarial o devengo incluido en el bruto del periodo.';
}

const KNOWN_EARNING_PATTERNS: Array<{ pattern: RegExp; canonical: string; category: PayslipConceptCategory }> = [
  { pattern: /salario\s+base/i, canonical: 'Salario Base', category: 'base' },
  { pattern: /plus\s+nocturnidad/i, canonical: 'Plus Nocturnidad', category: 'nocturnidad' },
  {
    pattern: /plus\s+fin\s+de\s+semana\s*\/?\s*festivos?/i,
    canonical: 'Plus Fin de Semana/Festivos',
    category: 'festivos',
  },
  { pattern: /servicios\s+especiales/i, canonical: 'Servicios Especiales', category: 'complemento' },
  { pattern: /locomoci[oó]n|kilometraje/i, canonical: 'Locomoción', category: 'complemento' },
  {
    pattern: /gratificaci[oó]n(?:\s+mes\s+anterior)?/i,
    canonical: 'Gratificación Mes Anterior',
    category: 'complemento',
  },
  { pattern: /paga\s+extra\s+(?:de\s+)?julio/i, canonical: 'Paga Extra de Julio', category: 'paga_extra' },
  {
    pattern: /paga\s+extra\s+(?:de\s+)?diciembre/i,
    canonical: 'Paga Extra de Diciembre',
    category: 'paga_extra',
  },
  { pattern: /paga\s+extra\s+(?:de\s+)?beneficios/i, canonical: 'Paga Extra Beneficios', category: 'paga_extra' },
  { pattern: /plus\s+transporte/i, canonical: 'Plus Transporte', category: 'complemento' },
  { pattern: /plus\s+vestuario/i, canonical: 'Plus Vestuario', category: 'complemento' },
  { pattern: /plus\s+peligrosidad/i, canonical: 'Plus Peligrosidad', category: 'complemento' },
  { pattern: /horas\s+extras?(?!\s+empresa)/i, canonical: 'Horas Extras', category: 'extras' },
];

/**
 * Parser 100 % offline calibrado para nóminas españolas y formato Prosegur.
 * Extrae conceptos, cantidades, precios, deducciones SS/IRPF y filtra cotizaciones de empresa.
 */
export function parsePayslipTextOffline(
  rawText: string,
  todayISO = toISODate()
): OfflineParsedPayslip {
  const { month, date } = detectPeriodFromText(rawText, todayISO);
  const employer = 'Prosegur';

  // 1. Extraer líneas de conceptos (ignorando filas de empresa)
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const concepts: PayslipConcept[] = [];
  const seenLabels = new Set<string>();

  for (const line of lines) {
    // Filtrar cotizaciones a cargo de la empresa y bases informativas
    if (
      /empresa$/i.test(line) ||
      /^cotiz\./i.test(line) ||
      /^cot\.ad\.solidaridad/i.test(line) ||
      /^base\s+seguro\s+accidente/i.test(line)
    ) {
      continue;
    }

    for (const def of KNOWN_EARNING_PATTERNS) {
      if (!def.pattern.test(line)) continue;
      // Evitar confundir la fila "HORAS EXTRAS 0,00 4,70 0,00" del cuadro superior de cotizaciones SS
      if (def.category === 'extras' && /4,70\s+0,00/.test(line)) continue;

      const afterLabel = line.replace(def.pattern, '').trim();
      const nums = afterLabel.match(/\d{1,3}(?:\.\d{3})*,\d{2,6}|\d+\.\d{2,6}/g) ?? [];
      if (nums.length === 0) continue;

      let hours: number | null = null;
      let rate: number | null = null;
      let amount = 0;

      if (nums.length >= 3) {
        hours = parseEsNum(nums[0] ?? '');
        rate = parseEsNum(nums[1] ?? '');
        amount = parseEsNum(nums[2] ?? '');
      } else if (nums.length === 2) {
        hours = parseEsNum(nums[0] ?? '');
        amount = parseEsNum(nums[1] ?? '');
      } else {
        amount = parseEsNum(nums[0] ?? '');
      }

      if (amount > 0 && !seenLabels.has(def.canonical)) {
        seenLabels.add(def.canonical);
        concepts.push({
          id: uid('con'),
          label: def.canonical,
          category: def.category,
          hours: hours && hours > 0 ? hours : null,
          rate: rate && rate > 0 ? rate : null,
          amount: round2(amount),
        });
      }
      break;
    }
  }

  // 2. Cotizaciones Seguridad Social del trabajador
  const cgM = rawText.match(
    /conting\.?\s*generales[^\d]{0,20}(\d{1,3}(?:\.\d{3})*,\d{2})[^\d]{0,15}(\d{1,2},\d{2})[^\d]{0,15}(\d{1,3}(?:\.\d{3})*,\d{2})/i
  );
  const desM = rawText.match(
    /desempleo\s+y\s+f\.?p\.?[^\d]{0,20}(\d{1,3}(?:\.\d{3})*,\d{2})[^\d]{0,15}(\d{1,2},\d{2})[^\d]{0,15}(\d{1,3}(?:\.\d{3})*,\d{2})/i
  );

  if (cgM) {
    const desc = parseEsNum(cgM[3]);
    if (desc > 0) {
      concepts.push({
        id: uid('con'),
        label: `Contingencias Generales (${cgM[2]}%)`,
        category: 'deduccion',
        hours: null,
        rate: parseEsNum(cgM[2]),
        amount: round2(desc),
      });
    }
  }
  if (desM) {
    const desc = parseEsNum(desM[3]);
    if (desc > 0) {
      concepts.push({
        id: uid('con'),
        label: `Desempleo y F.P. (${desM[2]}%)`,
        category: 'deduccion',
        hours: null,
        rate: parseEsNum(desM[2]),
        amount: round2(desc),
      });
    }
  }

  // 3. Totales (formato Prosegur "TOTALES 238,92 15,59" y "NETO A PERCIBIR 223,33")
  const totalesM = rawText.match(
    /t\s*o\s*t\s*a\s*l\s*e\s*s[^\d]{0,20}(\d{1,3}(?:\.\d{3})*,\d{2})[^\d]{0,20}(\d{1,3}(?:\.\d{3})*,\d{2})/i
  );
  const grossM =
    rawText.match(/total\s+devengado[^\d]*(\d{1,3}(?:[.,]\d{3})*[.,]\d{2})/i) ??
    rawText.match(/bruto[^\d]*(\d{1,3}(?:[.,]\d{3})*[.,]\d{2})/i);
  const netM =
    rawText.match(/neto\s+a\s+percibir[^\d]*(\d{1,3}(?:[.,]\d{3})*[.,]\d{2})/i) ??
    rawText.match(/l[ií]quido\s+(?:total\s+)?a\s+percibir[^\d]*(\d{1,3}(?:[.,]\d{3})*[.,]\d{2})/i) ??
    rawText.match(/neto[^\d]*(\d{1,3}(?:[.,]\d{3})*[.,]\d{2})/i);

  const irpfRowM = rawText.match(
    /base\s+mes\s+i\.?\s*r\.?\s*p\.?\s*f\.?[^\d]{0,30}(\d{1,3}(?:\.\d{3})*,\d{2})[^\d]{0,20}(\d{1,2},\d{2})[^\d]{0,20}(\d{1,3}(?:\.\d{3})*,\d{2})/i
  );
  const irpfConceptM = rawText.match(
    /(?:retenci[oó]n|descuento|tributaci[oó]n)\s+i\.?\s*r\.?\s*p\.?\s*f\.?[^\d]{0,25}(?:(\d{1,2},\d{2})[^\d]{0,20})?(\d{1,3}(?:\.\d{3})*,\d{2})/i
  );
  const irpfPctFallback = rawText.match(/i\.?\s*r\.?\s*p\.?\s*f\.?[^\d%]{0,25}(\d{1,2}(?:[.,]\d{1,2})?)\s*%/i);

  const ssDiscountLineM = rawText.match(
    /descuento\s+seguridad\s+social[^\d]{0,25}(\d{1,3}(?:\.\d{3})*,\d{2})/i
  );

  const earningsFromConcepts = round2(
    concepts.filter((c) => c.category !== 'deduccion').reduce((acc, c) => acc + c.amount, 0)
  );
  const grossSalary = totalesM
    ? parseEsNum(totalesM[1])
    : grossM
    ? parseEsNum(grossM[1])
    : earningsFromConcepts;

  const irpfPercent = irpfRowM
    ? parseEsNum(irpfRowM[2])
    : irpfConceptM?.[1]
    ? parseEsNum(irpfConceptM[1])
    : irpfPctFallback
    ? parseEsNum(irpfPctFallback[1])
    : 0;
  const irpfAmount = irpfRowM
    ? parseEsNum(irpfRowM[3])
    : irpfConceptM?.[2]
    ? parseEsNum(irpfConceptM[2])
    : grossSalary > 0 && irpfPercent > 0
    ? round2((grossSalary * irpfPercent) / 100)
    : 0;

  if (irpfAmount > 0) {
    concepts.push({
      id: uid('con'),
      label: `Retención IRPF (${irpfPercent}%)`,
      category: 'deduccion',
      hours: null,
      rate: irpfPercent || null,
      amount: round2(irpfAmount),
    });
  }

  const ssFromParts = round2(
    (cgM ? parseEsNum(cgM[3]) : 0) + (desM ? parseEsNum(desM[3]) : 0)
  );
  const totalDeductionsFromRow = totalesM ? parseEsNum(totalesM[2]) : 0;
  const socialSecurityAmount = ssDiscountLineM
    ? parseEsNum(ssDiscountLineM[1])
    : ssFromParts > 0
    ? ssFromParts
    : totalDeductionsFromRow > 0
    ? round2(Math.max(0, totalDeductionsFromRow - irpfAmount))
    : 0;

  const netSalary = netM
    ? parseEsNum(netM[1])
    : grossSalary > 0
    ? round2(Math.max(0, grossSalary - socialSecurityAmount - irpfAmount))
    : 0;

  // 4. Horas extraídas directamente de los conceptos
  const baseConcept = concepts.find((c) => c.category === 'base');
  const nightConcept = concepts.find((c) => c.category === 'nocturnidad');
  const holidayConcept = concepts.find((c) => c.category === 'festivos');
  const extraConcept = concepts.find((c) => c.category === 'extras');

  const totalHours = baseConcept?.hours ?? 0;
  const nightHours = nightConcept?.hours ?? 0;
  const holidayHours = holidayConcept?.hours ?? 0;
  const extraHours = extraConcept?.hours ?? 0;

  const netHourly = totalHours > 0 ? round2(netSalary / totalHours) : 0;
  const aiSummary =
    totalHours > 0
      ? `Leído en local (offline): ${netSalary.toFixed(2)} € netos por ${totalHours} h (${netHourly.toFixed(2)} €/h neto efectivo).`
      : 'Leído en local (offline). Revisa el desglose y la auditoría automática abajo.';

  return {
    employer,
    month,
    date,
    grossSalary: round2(grossSalary),
    netSalary: round2(netSalary),
    irpfAmount: round2(irpfAmount),
    irpfPercent: round2(irpfPercent),
    socialSecurityAmount: round2(socialSecurityAmount),
    totalHours,
    nightHours,
    holidayHours,
    extraHours,
    concepts: concepts.map((c) => ({ ...c, category: c.category || classifyConcept(c.label) })),
    aiSummary,
    sourceEngine: 'offline-pdf',
  };
}

/**
 * Auditor matemático 100 % offline de una nómina + cruce con los turnos registrados ese mes.
 */
export function auditPayslip(
  payslip: Pick<
    PayslipRecord,
    | 'month'
    | 'grossSalary'
    | 'netSalary'
    | 'irpfAmount'
    | 'irpfPercent'
    | 'socialSecurityAmount'
    | 'totalHours'
    | 'nightHours'
    | 'holidayHours'
    | 'extraHours'
    | 'concepts'
  >,
  monthShifts: ShiftRecord[] = [],
  shiftsPeriodLabel = 'del mes'
): PayslipAuditReport {
  const checks: PayslipAuditCheck[] = [];

  const earnings = payslip.concepts.filter((c) => c.category !== 'deduccion');
  const deductions = payslip.concepts.filter((c) => c.category === 'deduccion');
  const earningsSum = round2(earnings.reduce((acc, c) => acc + c.amount, 0));
  const deductionsSum = round2(payslip.socialSecurityAmount + payslip.irpfAmount);

  // 1. Comprobación línea a línea: cantidad × precio = importe
  const badLines: string[] = [];
  let checkedLines = 0;
  for (const c of earnings) {
    if (c.hours && c.hours > 0 && c.rate && c.rate > 0) {
      checkedLines++;
      const expected = round2(c.hours * c.rate);
      const diff = Math.abs(expected - c.amount);
      if (diff > 0.02) {
        badLines.push(
          `${c.label}: ${c.hours} × ${c.rate} = ${expected.toFixed(2)} € (aparece ${c.amount.toFixed(2)} €)`
        );
      }
    }
  }
  if (checkedLines > 0) {
    if (badLines.length === 0) {
      checks.push({
        id: 'line_math',
        status: 'ok',
        title: 'Cálculos cantidad × precio correctos',
        detail: `Las ${checkedLines} líneas con tarifa unitaria cuadran al céntimo.`,
      });
    } else {
      checks.push({
        id: 'line_math',
        status: 'error',
        title: `Descuadre en ${badLines.length} línea(s)`,
        detail: badLines.join(' · '),
      });
    }
  }

  // 2. Suma de devengos vs Bruto
  if (earnings.length > 0 && payslip.grossSalary > 0) {
    const grossDiff = round2(earningsSum - payslip.grossSalary);
    if (Math.abs(grossDiff) <= 0.05) {
      checks.push({
        id: 'gross_sum',
        status: 'ok',
        title: 'Devengos cuadran con el Bruto',
        detail: `Suma de conceptos: ${earningsSum.toFixed(2)} € = Bruto ${payslip.grossSalary.toFixed(2)} €.`,
      });
    } else {
      checks.push({
        id: 'gross_sum',
        status: 'warn',
        title: 'Diferencia entre conceptos y Bruto',
        detail: `Conceptos suman ${earningsSum.toFixed(2)} € frente a ${payslip.grossSalary.toFixed(2)} € de bruto (dif. ${grossDiff > 0 ? '+' : ''}${grossDiff.toFixed(2)} €).`,
      });
    }
  }

  // 3. Bruto - Deducciones = Neto
  const expectedNet = round2(payslip.grossSalary - deductionsSum);
  const netDiff = round2(payslip.netSalary - expectedNet);
  if (payslip.grossSalary > 0 && payslip.netSalary > 0) {
    if (Math.abs(netDiff) <= 0.05) {
      checks.push({
        id: 'net_balance',
        status: 'ok',
        title: 'Neto a percibir exacto',
        detail: `${payslip.grossSalary.toFixed(2)} € bruto − ${deductionsSum.toFixed(2)} € deducciones = ${payslip.netSalary.toFixed(2)} € neto.`,
      });
    } else {
      checks.push({
        id: 'net_balance',
        status: 'error',
        title: 'Descuadre en el Neto a percibir',
        detail: `Debería ser ${expectedNet.toFixed(2)} € pero figura ${payslip.netSalary.toFixed(2)} € (dif. ${netDiff > 0 ? '+' : ''}${netDiff.toFixed(2)} €).`,
      });
    }
  }

  // 4. Verificación IRPF si hay %
  if (payslip.irpfPercent > 0 && payslip.grossSalary > 0) {
    const expectedIrpf = round2((payslip.grossSalary * payslip.irpfPercent) / 100);
    const irpfDiff = round2(payslip.irpfAmount - expectedIrpf);
    if (Math.abs(irpfDiff) <= 0.15) {
      checks.push({
        id: 'irpf_check',
        status: 'ok',
        title: `IRPF (${payslip.irpfPercent}%) verificado`,
        detail: `Retención de ${payslip.irpfAmount.toFixed(2)} € acorde al ${payslip.irpfPercent}% sobre el bruto.`,
      });
    } else {
      checks.push({
        id: 'irpf_check',
        status: 'warn',
        title: `Revisar retención IRPF (${payslip.irpfPercent}%)`,
        detail: `Esperado ~${expectedIrpf.toFixed(2)} € sobre bruto, retenido ${payslip.irpfAmount.toFixed(2)} € (puede variar si hay conceptos exentos).`,
      });
    }
  }

  // 5. Cruce con los turnos registrados en Leson para ese mismo mes
  if (monthShifts.length > 0 && payslip.totalHours > 0) {
    let shiftTotal = 0;
    let shiftNight = 0;
    let shiftHoliday = 0;
    for (const sh of monthShifts) {
      const h = calculateShiftHours(sh.startTime, sh.endTime, sh.breakMinutes);
      shiftTotal += h.totalHours;
      shiftNight += h.nightHours;
      const dayOfWeek = new Date(`${sh.date}T12:00:00Z`).getUTCDay();
      const isWeekendOrHoliday = sh.isHoliday || dayOfWeek === 0 || dayOfWeek === 6;
      if (isWeekendOrHoliday) shiftHoliday += h.totalHours;
    }
    shiftTotal = round2(shiftTotal);
    shiftNight = round2(shiftNight);
    shiftHoliday = round2(shiftHoliday);

    const diffTotal = round2(payslip.totalHours - shiftTotal);
    const diffNight = round2(payslip.nightHours - shiftNight);
    const issues: string[] = [];

    if (Math.abs(diffTotal) > 0.25) {
      issues.push(
        `Totales: nómina ${payslip.totalHours}h vs turnos ${shiftTotal}h (${diffTotal > 0 ? '+' : ''}${diffTotal}h)`
      );
    }
    if (Math.abs(diffNight) > 0.25) {
      issues.push(
        `Nocturnas: nómina ${payslip.nightHours}h vs turnos ${shiftNight}h (${diffNight > 0 ? '+' : ''}${diffNight}h)`
      );
    }
    if (shiftHoliday > 0 && Math.abs(payslip.holidayHours - shiftHoliday) > 0.25) {
      const diffHol = round2(payslip.holidayHours - shiftHoliday);
      issues.push(
        `Festivos: nómina ${payslip.holidayHours}h vs turnos ${shiftHoliday}h (${diffHol > 0 ? '+' : ''}${diffHol}h)`
      );
    }

    if (issues.length === 0) {
      checks.push({
        id: 'shifts_match',
        status: 'ok',
        title: `Cuadra con tus ${monthShifts.length} turnos (${shiftsPeriodLabel})`,
        detail: `Totales (${shiftTotal}h), nocturnas (${shiftNight}h) y finde/festivos (${shiftHoliday}h) coinciden.`,
      });
    } else {
      checks.push({
        id: 'shifts_match',
        status: 'warn',
        title: `Diferencia frente a tus ${monthShifts.length} turnos (${shiftsPeriodLabel})`,
        detail: issues.join(' · '),
      });
    }
  }

  // Si hubo deducciones desglosadas, comprobar que su suma coincide con SS+IRPF
  if (deductions.length > 0 && deductionsSum > 0) {
    const dedConceptsSum = round2(deductions.reduce((acc, c) => acc + c.amount, 0));
    if (Math.abs(dedConceptsSum - deductionsSum) > 0.05) {
      checks.push({
        id: 'deductions_sum',
        status: 'warn',
        title: 'Revisar suma de deducciones',
        detail: `Las líneas de deducción suman ${dedConceptsSum.toFixed(2)} € frente a ${deductionsSum.toFixed(2)} € en totales.`,
      });
    }
  }

  const overall: 'ok' | 'warn' | 'error' = checks.some((c) => c.status === 'error')
    ? 'error'
    : checks.some((c) => c.status === 'warn')
    ? 'warn'
    : 'ok';

  return {
    overall,
    checks,
    earningsSum,
    deductionsSum,
    expectedNet,
    netDiff,
  };
}
