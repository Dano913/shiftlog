export type ShiftTab = 'shifts' | 'payslips' | 'settings';

export type ShiftType = 'manana' | 'tarde' | 'noche' | 'partido' | 'extra' | 'guardia';

export interface ShiftRecord {
  id: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  breakMinutes: number;
  type: ShiftType;
  location?: string; // Puesto / servicio / centro (opcional y genérico)
  isHoliday: boolean;
  isExtra: boolean;
  payMonth?: string; // YYYY-MM (mes de cobro en nómina, ej. mes vencido)
  customHourlyRate?: number; // €/h especial para este turno
  fixedPay?: number; // € fijo o plus adicional (ej. viaje / servicio especial)
  reminderMinutesBefore: number; // 0 = sin aviso, 30, 60, 120, 720 (12h)
  notes?: string;
  isDemo?: boolean;
}

export type PayslipConceptCategory =
  | 'base'
  | 'nocturnidad'
  | 'festivos'
  | 'extras'
  | 'complemento'
  | 'paga_extra'
  | 'deduccion';

export interface PayslipConcept {
  id: string;
  label: string;
  category: PayslipConceptCategory;
  hours?: number | null;
  rate?: number | null;
  amount: number;
}

export interface PayslipRecord {
  id: string;
  month: string; // YYYY-MM
  date: string; // YYYY-MM-DD
  employer: string;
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
  aiSummary?: string;
  notes?: string;
  isDemo?: boolean;
}

export interface HourlyRates {
  baseHourlyRate: number; // €/h base aproximado
  nightPlusHourly: number; // +€/h nocturna (22:00-06:00)
  holidayPlusHourly: number; // +€/h festivo/domingo
  extraHourlyRate: number; // €/h hora extra
  estimatedNetRatio: number; // ej. 0.80 (80% neto aprox. del bruto)
}

export interface MonthlyShiftSummary {
  month: string; // YYYY-MM
  shiftCount: number;
  totalHours: number;
  nightHours: number;
  holidayHours: number;
  extraHours: number;
  estimatedGross: number;
  estimatedNet: number;
  actualGross?: number;
  actualNet?: number;
}

export interface ShiftSettings {
  autoCloudSync: boolean;
  notificationsEnabled: boolean;
  defaultReminderMinutes: number;
  rates: HourlyRates;
  paidByMonth?: Record<string, number>; // Neto ingresado en nómina por mes (YYYY-MM -> €)
  githubToken?: string; // Local only
  gistId?: string; // Shared GitHub Gist ID
  aiApiKey?: string; // Local only (Groq gsk_*, Gemini AIza*/AQ.*, OpenRouter, OpenAI)
}

export interface ShiftAppState {
  module: 'shifts';
  version: number;
  updatedAt: number;
  hasDemoData?: boolean;
  deletedIds?: string[];
  shifts: ShiftRecord[];
  payslips: PayslipRecord[];
  summaryByMonth?: Record<string, MonthlyShiftSummary>;
  settings: ShiftSettings;
}

export const SHIFT_TYPE_META: Record<
  ShiftType,
  { label: string; short: string; defaultStart: string; defaultEnd: string; badgeClass: string; dotColor: string }
> = {
  manana: {
    label: 'Mañana',
    short: 'M',
    defaultStart: '07:00',
    defaultEnd: '15:00',
    badgeClass: 'bg-amber-400/15 text-amber-300 border-amber-400/30',
    dotColor: '#fbbf24',
  },
  tarde: {
    label: 'Tarde',
    short: 'T',
    defaultStart: '15:00',
    defaultEnd: '23:00',
    badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    dotColor: '#38bdf8',
  },
  noche: {
    label: 'Noche',
    short: 'N',
    defaultStart: '22:00',
    defaultEnd: '06:00',
    badgeClass: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/35',
    dotColor: '#818cf8',
  },
  partido: {
    label: 'Partido / Largo',
    short: 'P',
    defaultStart: '08:00',
    defaultEnd: '20:00',
    badgeClass: 'bg-teal-500/15 text-teal-300 border-teal-500/30',
    dotColor: '#14b8a6',
  },
  extra: {
    label: 'Turno Extra',
    short: 'E',
    defaultStart: '09:00',
    defaultEnd: '17:00',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    dotColor: '#10b981',
  },
  guardia: {
    label: 'Guardia / Evento',
    short: 'G',
    defaultStart: '18:00',
    defaultEnd: '02:00',
    badgeClass: 'bg-purple-500/15 text-purple-300 border-purple-500/30',
    dotColor: '#a855f7',
  },
};

export const CONCEPT_CATEGORY_META: Record<
  PayslipConceptCategory,
  { label: string; badgeClass: string }
> = {
  base: { label: 'Salario base', badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  nocturnidad: { label: 'Nocturnidad', badgeClass: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30' },
  festivos: { label: 'Festivos / Domingos', badgeClass: 'bg-amber-400/15 text-amber-300 border-amber-400/30' },
  extras: { label: 'Horas extra', badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/30' },
  complemento: { label: 'Plus / Complemento', badgeClass: 'bg-teal-500/15 text-teal-300 border-teal-500/30' },
  paga_extra: { label: 'Paga extra / Prorrata', badgeClass: 'bg-purple-500/15 text-purple-300 border-purple-500/30' },
  deduccion: { label: 'Deducción / Impuesto', badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/30' },
};
