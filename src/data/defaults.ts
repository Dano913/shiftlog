import type { HourlyRates, ShiftAppState } from '../types/shifts';
import { addDaysISO, computeSummaryByMonth, shiftMonth, toISODate } from '../utils/format';

export const DEFAULT_RATES: HourlyRates = {
  baseHourlyRate: 9.8,
  nightPlusHourly: 1.65,
  holidayPlusHourly: 1.4,
  extraHourlyRate: 12.5,
  estimatedNetRatio: 0.82,
};

export function createEmptyShiftState(
  existingSettings?: Partial<ShiftAppState['settings']>
): ShiftAppState {
  return {
    module: 'shifts',
    version: 1,
    updatedAt: Date.now(),
    hasDemoData: false,
    deletedIds: [],
    shifts: [],
    payslips: [],
    summaryByMonth: {},
    settings: {
      autoCloudSync: existingSettings?.autoCloudSync ?? true,
      notificationsEnabled: existingSettings?.notificationsEnabled ?? true,
      defaultReminderMinutes: existingSettings?.defaultReminderMinutes ?? 60,
      rates: {
        ...DEFAULT_RATES,
        ...(existingSettings?.rates ?? {}),
      },
      githubToken: existingSettings?.githubToken,
      gistId: existingSettings?.gistId,
      aiApiKey: existingSettings?.aiApiKey,
    },
  };
}

export function createInitialShiftState(): ShiftAppState {
  const today = toISODate();
  const thisMonth = today.slice(0, 7);
  const prevMonth = shiftMonth(thisMonth, -1);

  const shifts: ShiftAppState['shifts'] = [
    {
      id: 'demo_sh_1',
      date: addDaysISO(today, 1),
      startTime: '07:00',
      endTime: '15:00',
      breakMinutes: 0,
      type: 'manana',
      location: 'Centro Principal',
      isHoliday: false,
      isExtra: false,
      reminderMinutesBefore: 60,
      notes: 'Turno de ejemplo (puedes borrar los datos demo en Ajustes)',
      isDemo: true,
    },
    {
      id: 'demo_sh_2',
      date: addDaysISO(today, 3),
      startTime: '15:00',
      endTime: '23:00',
      breakMinutes: 0,
      type: 'tarde',
      location: 'Servicio Norte',
      isHoliday: false,
      isExtra: false,
      reminderMinutesBefore: 120,
      isDemo: true,
    },
    {
      id: 'demo_sh_3',
      date: addDaysISO(today, 5),
      startTime: '22:00',
      endTime: '06:00',
      breakMinutes: 0,
      type: 'noche',
      location: 'Centro Principal',
      isHoliday: true,
      isExtra: false,
      reminderMinutesBefore: 120,
      notes: 'Incluye nocturnidad y festivo',
      isDemo: true,
    },
    {
      id: 'demo_sh_4',
      date: addDaysISO(today, -2),
      startTime: '08:00',
      endTime: '16:00',
      breakMinutes: 0,
      type: 'manana',
      location: 'Centro Principal',
      isHoliday: false,
      isExtra: false,
      reminderMinutesBefore: 60,
      isDemo: true,
    },
  ];

  const payslips: ShiftAppState['payslips'] = [
    {
      id: 'demo_pay_1',
      month: prevMonth,
      date: `${prevMonth}-28`,
      employer: 'Empresa Demo S.L.',
      grossSalary: 1845.6,
      netSalary: 1512.4,
      irpfAmount: 215.2,
      irpfPercent: 11.66,
      socialSecurityAmount: 118.0,
      totalHours: 168,
      nightHours: 32,
      holidayHours: 16,
      extraHours: 8,
      concepts: [
        {
          id: 'demo_c1',
          label: 'Salario Base',
          category: 'base',
          hours: 160,
          rate: 9.25,
          amount: 1480.0,
        },
        {
          id: 'demo_c2',
          label: 'Plus Nocturnidad',
          category: 'nocturnidad',
          hours: 32,
          rate: 1.65,
          amount: 52.8,
        },
        {
          id: 'demo_c3',
          label: 'Plus Festivos / Domingos',
          category: 'festivos',
          hours: 16,
          rate: 1.4,
          amount: 22.4,
        },
        {
          id: 'demo_c4',
          label: 'Horas Extra',
          category: 'extras',
          hours: 8,
          rate: 12.5,
          amount: 100.0,
        },
        {
          id: 'demo_c5',
          label: 'Plus Transporte y Vestuario',
          category: 'complemento',
          hours: null,
          rate: null,
          amount: 190.4,
        },
        {
          id: 'demo_c6',
          label: 'Retención IRPF (11,66%)',
          category: 'deduccion',
          hours: null,
          rate: null,
          amount: -215.2,
        },
        {
          id: 'demo_c7',
          label: 'Cotización Seguridad Social',
          category: 'deduccion',
          hours: null,
          rate: null,
          amount: -118.0,
        },
      ],
      aiSummary:
        'Nómina de ejemplo: has cobrado 1.512,40 € netos por 168h (9,00 €/h netos · 10,99 €/h brutos). Las horas extra y nocturnidad aportaron 152,80 € adicionales.',
      isDemo: true,
    },
  ];

  return {
    module: 'shifts',
    version: 1,
    updatedAt: Date.now(),
    hasDemoData: true,
    deletedIds: [],
    shifts,
    payslips,
    summaryByMonth: computeSummaryByMonth(shifts, payslips, DEFAULT_RATES),
    settings: {
      autoCloudSync: true,
      notificationsEnabled: true,
      defaultReminderMinutes: 60,
      rates: { ...DEFAULT_RATES },
    },
  };
}
