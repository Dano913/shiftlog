import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  Info,
  Loader2,
  Moon,
  Plus,
  ShieldCheck,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { useShifts } from '../context/ShiftContext';
import type {
  PayslipConcept,
  PayslipConceptCategory,
  PayslipRecord,
} from '../types/shifts';
import {
  computeShiftPayBreakdown,
  formatEUR,
  formatMonthLabel,
  formatShortDateWithDay,
  shiftMonth,
  toISODate,
  uid,
} from '../utils/format';
import { analyzePayslipDocument } from '../utils/payslipAI';
import { auditPayslip, explainPayslipConcept } from '../utils/payslipAudit';

const CATEGORY_LABELS: Record<PayslipConceptCategory, string> = {
  base: 'Base',
  nocturnidad: 'Nocturnidad',
  festivos: 'Festivos',
  extras: 'Extras',
  complemento: 'Complemento',
  paga_extra: 'Paga extra',
  deduccion: 'Deducción',
};

export const PayslipsView: React.FC = () => {
  const {
    state,
    selectedMonth,
    setSelectedMonth,
    addPayslip,
    updatePayslip,
    deletePayslip,
    updateSettings,
  } = useShifts();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [progressMsg, setProgressMsg] = useState<string | null>(null);
  const [warningMsg, setWarningMsg] = useState<string | null>(null);
  const [useAiForNext, setUseAiForNext] = useState(false);
  const [auditShiftScope, setAuditShiftScope] = useState<'prev' | 'same'>('prev');

  // Modal de edición / revisión / creación manual
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [employer, setEmployer] = useState('Prosegur');
  const [month, setMonth] = useState(selectedMonth);
  const [date, setDate] = useState(toISODate());
  const [grossSalary, setGrossSalary] = useState('');
  const [netSalary, setNetSalary] = useState('');
  const [irpfAmount, setIrpfAmount] = useState('');
  const [irpfPercent, setIrpfPercent] = useState('');
  const [socialSecurityAmount, setSocialSecurityAmount] = useState('');
  const [totalHours, setTotalHours] = useState('');
  const [nightHours, setNightHours] = useState('');
  const [holidayHours, setHolidayHours] = useState('');
  const [extraHours, setExtraHours] = useState('');
  const [concepts, setConcepts] = useState<PayslipConcept[]>([]);
  const [aiSummary, setAiSummary] = useState('');
  const [notes, setNotes] = useState('');
  const [debugPdfText, setDebugPdfText] = useState<string | null>(null);

  const sortedPayslips = useMemo(
    () => [...state.payslips].sort((a, b) => b.month.localeCompare(a.month)),
    [state.payslips]
  );

  const currentPayslip: PayslipRecord | undefined = useMemo(
    () => state.payslips.find((p) => p.month === selectedMonth),
    [state.payslips, selectedMonth]
  );

  const savedPaidAmount = state.settings.paidByMonth?.[selectedMonth];
  const effectivePaidAmount =
    typeof savedPaidAmount === 'number' && Number.isFinite(savedPaidAmount)
      ? savedPaidAmount
      : currentPayslip && currentPayslip.netSalary > 0
      ? currentPayslip.netSalary
      : null;

  const [paidInput, setPaidInput] = useState<string>(() =>
    effectivePaidAmount !== null ? effectivePaidAmount.toFixed(2) : ''
  );

  useEffect(() => {
    setPaidInput(effectivePaidAmount !== null ? effectivePaidAmount.toFixed(2) : '');
  }, [selectedMonth, effectivePaidAmount]);

  const commitPaidAmount = (raw: string) => {
    const trimmed = raw.trim().replace(',', '.');
    const nextMap = { ...(state.settings.paidByMonth ?? {}) };
    if (!trimmed) {
      delete nextMap[selectedMonth];
      updateSettings({ paidByMonth: nextMap });
      return;
    }
    const parsed = parseFloat(trimmed);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    nextMap[selectedMonth] = Number(parsed.toFixed(2));
    updateSettings({ paidByMonth: nextMap });
  };

  const auditTargetMonth = useMemo(
    () => (auditShiftScope === 'prev' ? shiftMonth(selectedMonth, -1) : selectedMonth),
    [auditShiftScope, selectedMonth]
  );

  const monthShifts = useMemo(
    () =>
      state.shifts
        .filter((s) =>
          s.payMonth ? s.payMonth === selectedMonth : s.date.startsWith(auditTargetMonth)
        )
        .sort((a, b) => {
          const aDeferred = a.date.slice(0, 7) !== auditTargetMonth ? 0 : 1;
          const bDeferred = b.date.slice(0, 7) !== auditTargetMonth ? 0 : 1;
          if (aDeferred !== bDeferred) return aDeferred - bDeferred;
          return `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`);
        }),
    [state.shifts, selectedMonth, auditTargetMonth]
  );

  const eventBreakdown = useMemo(() => {
    const rows = monthShifts.map((sh) => ({
      shift: sh,
      pay: computeShiftPayBreakdown(sh, state.settings.rates),
    }));
    const totals = rows.reduce(
      (acc, r) => ({
        hours: acc.hours + r.pay.totalHours,
        nightHours: acc.nightHours + r.pay.nightHours,
        weekendHours: acc.weekendHours + (r.pay.weekendOrHoliday ? r.pay.totalHours : 0),
        basePay: acc.basePay + r.pay.basePay,
        plusesTotal: acc.plusesTotal + r.pay.plusesTotal,
        gross: acc.gross + r.pay.gross,
        net: acc.net + r.pay.net,
      }),
      { hours: 0, nightHours: 0, weekendHours: 0, basePay: 0, plusesTotal: 0, gross: 0, net: 0 }
    );
    return {
      rows,
      totals: {
        hours: Number(totals.hours.toFixed(2)),
        nightHours: Number(totals.nightHours.toFixed(2)),
        weekendHours: Number(totals.weekendHours.toFixed(2)),
        basePay: Number(totals.basePay.toFixed(2)),
        plusesTotal: Number(totals.plusesTotal.toFixed(2)),
        gross: Number(totals.gross.toFixed(2)),
        net: Number(totals.net.toFixed(2)),
      },
    };
  }, [monthShifts, state.settings.rates]);

  const auditReport = useMemo(
    () =>
      currentPayslip
        ? auditPayslip(
            currentPayslip,
            monthShifts,
            auditShiftScope === 'prev'
              ? `mes anterior · ${formatMonthLabel(auditTargetMonth)}`
              : formatMonthLabel(auditTargetMonth)
          )
        : null,
    [currentPayslip, monthShifts, auditShiftScope, auditTargetMonth]
  );

  // Acumulado anual del año seleccionado
  const selectedYear = selectedMonth.slice(0, 4);
  const yearStats = useMemo(() => {
    const yearSlips = sortedPayslips.filter((p) => p.month.startsWith(selectedYear));
    const net = yearSlips.reduce((acc, p) => acc + p.netSalary, 0);
    const gross = yearSlips.reduce((acc, p) => acc + p.grossSalary, 0);
    const hours = yearSlips.reduce((acc, p) => acc + p.totalHours, 0);
    const irpf = yearSlips.reduce((acc, p) => acc + p.irpfAmount, 0);
    const ss = yearSlips.reduce((acc, p) => acc + p.socialSecurityAmount, 0);
    return {
      count: yearSlips.length,
      net,
      gross,
      hours: Number(hours.toFixed(1)),
      avgNetPerHour: hours > 0 ? net / hours : 0,
      deductions: irpf + ss,
    };
  }, [sortedPayslips, selectedYear]);

  const populateFormFromDraft = (draft: {
    id?: string | null;
    employer: string;
    month: string;
    date: string;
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
    debugExtractedText?: string;
  }) => {
    setEditingId(draft.id ?? null);
    setEmployer('Prosegur');
    setMonth(draft.month || selectedMonth);
    setDate(draft.date || toISODate());
    setGrossSalary(draft.grossSalary ? String(draft.grossSalary) : '');
    setNetSalary(draft.netSalary ? String(draft.netSalary) : '');
    setIrpfAmount(String(draft.irpfAmount ?? 0));
    setIrpfPercent(String(draft.irpfPercent ?? 0));
    setSocialSecurityAmount(String(draft.socialSecurityAmount ?? 0));
    setTotalHours(draft.totalHours ? String(draft.totalHours) : '');
    setNightHours(draft.nightHours ? String(draft.nightHours) : '');
    setHolidayHours(draft.holidayHours ? String(draft.holidayHours) : '');
    setExtraHours(draft.extraHours ? String(draft.extraHours) : '');
    setConcepts(draft.concepts ?? []);
    setAiSummary(draft.aiSummary ?? '');
    setNotes(draft.notes ?? '');
    setDebugPdfText(draft.debugExtractedText ?? null);
    setModalOpen(true);
  };

  const openManualModal = () => {
    populateFormFromDraft({
      id: null,
      employer: 'Prosegur',
      month: selectedMonth,
      date: `${selectedMonth}-28`,
      grossSalary: 0,
      netSalary: 0,
      irpfAmount: 0,
      irpfPercent: 0,
      socialSecurityAmount: 0,
      totalHours: 0,
      nightHours: 0,
      holidayHours: 0,
      extraHours: 0,
      concepts: [],
    });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setAnalyzing(true);
    setWarningMsg(null);
    setProgressMsg('Leyendo PDF en local...');
    try {
      const apiKey = useAiForNext ? state.settings.aiApiKey : undefined;
      const { draft, warning } = await analyzePayslipDocument({
        file,
        aiApiKey: apiKey,
        onProgress: setProgressMsg,
      });
      if (warning) setWarningMsg(warning);
      populateFormFromDraft({ ...draft, id: null });
    } catch (err) {
      setWarningMsg(err instanceof Error ? err.message : 'No se pudo analizar la nómina.');
    } finally {
      setAnalyzing(false);
      setProgressMsg(null);
    }
  };

  const handleSavePayslip = (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      month,
      date,
      employer: employer.trim() || 'Prosegur',
      grossSalary: Math.max(0, parseFloat(grossSalary) || 0),
      netSalary: Math.max(0, parseFloat(netSalary) || 0),
      irpfAmount: Math.max(0, parseFloat(irpfAmount) || 0),
      irpfPercent: Math.max(0, parseFloat(irpfPercent) || 0),
      socialSecurityAmount: Math.max(0, parseFloat(socialSecurityAmount) || 0),
      totalHours: Math.max(0, parseFloat(totalHours) || 0),
      nightHours: Math.max(0, parseFloat(nightHours) || 0),
      holidayHours: Math.max(0, parseFloat(holidayHours) || 0),
      extraHours: Math.max(0, parseFloat(extraHours) || 0),
      concepts,
      aiSummary: aiSummary.trim() || undefined,
      notes: notes.trim() || undefined,
    };

    if (editingId) {
      updatePayslip({ id: editingId, ...payload });
    } else {
      addPayslip(payload);
    }
    setSelectedMonth(month);
    setModalOpen(false);
  };

  const addConceptRow = () => {
    setConcepts((prev) => [
      ...prev,
      { id: uid('con'), label: '', category: 'complemento', hours: null, rate: null, amount: 0 },
    ]);
  };

  const updateConceptRow = (id: string, patch: Partial<PayslipConcept>) => {
    setConcepts((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  };

  const removeConceptRow = (id: string) => {
    setConcepts((prev) => prev.filter((c) => c.id !== id));
  };

  const earningsConcepts = currentPayslip
    ? currentPayslip.concepts.filter((c) => c.category !== 'deduccion')
    : [];
  const deductionConcepts = currentPayslip
    ? currentPayslip.concepts.filter((c) => c.category === 'deduccion')
    : [];

  const effectiveNetHourly =
    currentPayslip && currentPayslip.totalHours > 0
      ? currentPayslip.netSalary / currentPayslip.totalHours
      : 0;
  const effectiveGrossHourly =
    currentPayslip && currentPayslip.totalHours > 0
      ? currentPayslip.grossSalary / currentPayslip.totalHours
      : 0;

  return (
    <div className="space-y-4">
      {/* Barra superior en 1 fila: selector de mes + Subir PDF + Manual */}
      <div className="flex items-center justify-between gap-1.5 sm:gap-2">
        <div className="flex items-center gap-0.5 sm:gap-1 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-1 min-w-0">
          <button
            type="button"
            onClick={() => setSelectedMonth(shiftMonth(selectedMonth, -1))}
            className="w-7 h-7 rounded-[var(--radius-sm)] inline-flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)] transition-colors cursor-pointer shrink-0"
            aria-label="Mes anterior"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-[84px] sm:min-w-[116px] text-center text-xs sm:text-sm font-semibold text-[var(--text)] capitalize truncate px-1">
            {formatMonthLabel(selectedMonth)}
          </span>
          <button
            type="button"
            onClick={() => setSelectedMonth(shiftMonth(selectedMonth, 1))}
            className="w-7 h-7 rounded-[var(--radius-sm)] inline-flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)] transition-colors cursor-pointer shrink-0"
            aria-label="Mes siguiente"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            disabled={analyzing}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1 sm:gap-1.5 h-9 rounded-[var(--radius)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] px-2.5 sm:px-3.5 text-xs sm:text-sm font-semibold text-[var(--on-accent)] transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            {analyzing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Upload className="h-3.5 w-3.5" />
            )}
            Subir PDF
          </button>

          <button
            type="button"
            onClick={openManualModal}
            className="inline-flex items-center gap-1 h-9 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-2)] px-2.5 sm:px-3 text-xs font-semibold text-[var(--text)] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5 text-[var(--accent-text)]" />
            Manual
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="application/pdf,image/*"
          className="hidden"
          onChange={(e) => void handleFileChange(e)}
        />
      </div>

      {/* Opt-in IA solo si el usuario tiene clave configurada en Ajustes */}
      {Boolean(state.settings.aiApiKey?.trim()) && (
        <label className="inline-flex items-center gap-2 text-xs text-[var(--text-muted)] cursor-pointer px-1">
          <input
            type="checkbox"
            checked={useAiForNext}
            onChange={(e) => setUseAiForNext(e.target.checked)}
            className="h-3.5 w-3.5 rounded accent-[var(--accent)]"
          />
          Usar IA externa al subir (envía el documento al proveedor configurado en Ajustes)
        </label>
      )}

      {progressMsg && (
        <div className="rounded-[var(--radius)] border border-[var(--active-border)] bg-[var(--active)] px-4 py-2.5 text-xs font-medium text-[var(--accent-text)] flex items-center gap-2">
          <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
          {progressMsg}
        </div>
      )}

      {warningMsg && (
        <div
          className="rounded-[var(--radius)] border px-4 py-2.5 text-xs flex items-center justify-between gap-2"
          style={{
            backgroundColor: 'var(--warning-bg)',
            borderColor: 'var(--warning-border)',
            color: 'var(--warning)',
          }}
        >
          <span>{warningMsg}</span>
          <button
            type="button"
            onClick={() => setWarningMsg(null)}
            className="text-xs underline cursor-pointer shrink-0"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* 1. Desglose por eventos a cobrar este mes (mes vencido primero) */}
      <div className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text)]">
              Eventos a cobrar · {formatMonthLabel(selectedMonth)}
            </h2>
            <p className="text-[11px] text-[var(--text-dim)]">
              Mes vencido primero · horas a precio normal + pluses por servicio
            </p>
          </div>
          <div className="inline-flex rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setAuditShiftScope('prev')}
              className={`px-2 py-0.5 rounded-[4px] font-medium transition-colors cursor-pointer ${
                auditShiftScope === 'prev'
                  ? 'bg-[var(--active)] text-[var(--accent-text)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text)]'
              }`}
            >
              Turnos mes ant.
            </button>
            <button
              type="button"
              onClick={() => setAuditShiftScope('same')}
              className={`px-2 py-0.5 rounded-[4px] font-medium transition-colors cursor-pointer ${
                auditShiftScope === 'same'
                  ? 'bg-[var(--active)] text-[var(--accent-text)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text)]'
              }`}
            >
              Mismo mes
            </button>
          </div>
        </div>

        {eventBreakdown.rows.length === 0 ? (
          <div className="px-4 py-4 text-center text-xs text-[var(--text-muted)]">
            No hay turnos asignados a cobrar en{' '}
            <span className="capitalize font-medium text-[var(--text)]">
              {formatMonthLabel(selectedMonth)}
            </span>
            . Añádelos en <strong>Turnos</strong> o ajusta su <em>Mes de cobro</em>.
          </div>
        ) : (
          <>
            <div className="divide-y divide-[var(--border)]">
              {eventBreakdown.rows.map(({ shift: sh, pay }) => (
                <div
                  key={sh.id}
                  className="px-4 py-2.5 flex items-start justify-between gap-3 hover:bg-[var(--surface-2)]/30 transition-colors"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-semibold text-[var(--text)] tabular-nums">
                        {formatShortDateWithDay(sh.date)}
                      </span>
                      <span className="text-xs sm:text-sm font-medium text-[var(--text)] truncate">
                        {sh.location || 'Turno'}
                      </span>
                      {sh.date.slice(0, 7) !== auditTargetMonth && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--active)] text-[var(--accent-text)] font-medium">
                          Mes vencido
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)] tabular-nums flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span>
                        {pay.totalHours}h × {pay.hourlyRateUsed.toFixed(2)} € ={' '}
                        <strong className="text-[var(--text)]">{formatEUR(pay.basePay)}</strong>
                      </span>
                      {pay.holidayPay > 0 && <span>· Finde +{formatEUR(pay.holidayPay)}</span>}
                      {pay.nightPay > 0 && (
                        <span>
                          · Noct. {pay.nightHours}h (+{formatEUR(pay.nightPay)})
                        </span>
                      )}
                      {pay.fixedPay > 0 && (
                        <span className="text-[var(--accent-text)] font-medium">
                          · Plus +{formatEUR(pay.fixedPay)}
                        </span>
                      )}
                    </p>
                  </div>

                  <div className="text-right shrink-0 tabular-nums">
                    <p className="text-xs sm:text-sm font-bold text-[var(--text)]">
                      {formatEUR(pay.gross)}
                    </p>
                    <p className="text-[10px] text-[var(--text-dim)]">
                      ~{formatEUR(pay.net)} neto
                    </p>
                  </div>
                </div>
              ))}
            </div>

            {/* Fila de totales + contraste con nómina si existe */}
            <div className="px-4 py-3 border-t border-[var(--border)] bg-[var(--bg)]/50 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[var(--text-muted)]">
                  <span>
                    <strong className="text-[var(--text)]">{eventBreakdown.rows.length}</strong>{' '}
                    {eventBreakdown.rows.length === 1 ? 'evento' : 'eventos'}
                  </span>
                  <span>
                    <strong className="text-[var(--text)]">{eventBreakdown.totals.hours}h</strong>{' '}
                    totales
                  </span>
                  {eventBreakdown.totals.weekendHours > 0 && (
                    <span>
                      <strong className="text-[var(--text)]">
                        {eventBreakdown.totals.weekendHours}h
                      </strong>{' '}
                      finde
                    </span>
                  )}
                  <span>
                    Base {formatEUR(eventBreakdown.totals.basePay)} + Pluses{' '}
                    {formatEUR(eventBreakdown.totals.plusesTotal)}
                  </span>
                </div>
                <div className="text-right">
                  <span className="font-bold text-[var(--accent-text)] text-sm">
                    ~{formatEUR(eventBreakdown.totals.net)} neto
                  </span>
                  <span className="text-[11px] text-[var(--text-dim)] ml-1.5">
                    ({formatEUR(eventBreakdown.totals.gross)} bruto)
                  </span>
                </div>
              </div>

              {/* Ingresado en nómina + resta y aviso de descuadre */}
              <div className="pt-2.5 border-t border-[var(--border)] space-y-2">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    commitPaidAmount(paidInput);
                  }}
                  className="flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <label
                    htmlFor="paid-amount-input"
                    className="font-medium text-[var(--text-muted)]"
                  >
                    Ingresado en nómina (neto)
                  </label>
                  <div className="flex items-center gap-1.5">
                    <div className="relative">
                      <input
                        id="paid-amount-input"
                        type="text"
                        inputMode="decimal"
                        value={paidInput}
                        onChange={(e) => setPaidInput(e.target.value)}
                        onBlur={() => commitPaidAmount(paidInput)}
                        placeholder="0,00"
                        className="w-28 h-8 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] pl-2.5 pr-6 text-right text-xs font-semibold text-[var(--text)] tabular-nums focus:outline-none focus:border-[var(--accent)]"
                      />
                      <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[11px] text-[var(--text-dim)]">
                        €
                      </span>
                    </div>
                    <button
                      type="submit"
                      className="h-8 px-2.5 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--active-border)] hover:text-[var(--accent-text)] text-[11px] font-semibold text-[var(--text-muted)] transition-colors cursor-pointer"
                    >
                      OK
                    </button>
                  </div>
                </form>

                {(() => {
                  const typedNum = parseFloat(paidInput.trim().replace(',', '.'));
                  const paidVal =
                    paidInput.trim() !== '' && Number.isFinite(typedNum) && typedNum >= 0
                      ? Number(typedNum.toFixed(2))
                      : effectivePaidAmount;
                  if (paidVal === null || paidVal <= 0) return null;

                  const diffNet = Number((paidVal - eventBreakdown.totals.net).toFixed(2));
                  const isShort = diffNet < -5;
                  const isOver = diffNet > 5;

                  return (
                    <div
                      className="rounded-[var(--radius-sm)] border px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums"
                      style={
                        isShort
                          ? {
                              backgroundColor: 'var(--danger-bg)',
                              borderColor: 'var(--danger-border)',
                              color: 'var(--danger)',
                            }
                          : isOver
                          ? {
                              backgroundColor: 'var(--active)',
                              borderColor: 'var(--active-border)',
                              color: 'var(--accent-text)',
                            }
                          : {
                              backgroundColor: 'var(--surface)',
                              borderColor: 'var(--border)',
                              color: 'var(--text)',
                            }
                      }
                    >
                      <span className="inline-flex items-center gap-1.5 font-semibold">
                        {isShort ? (
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        )}
                        {isShort
                          ? `Descuadre: faltan ${formatEUR(Math.abs(diffNet))}`
                          : isOver
                          ? `Por encima: +${formatEUR(diffNet)}`
                          : `Cuadra (${diffNet >= 0 ? '+' : ''}${formatEUR(diffNet)})`}
                      </span>
                      <span className="text-[11px] opacity-85">
                        {formatEUR(paidVal)} − {formatEUR(eventBreakdown.totals.net)} est.
                      </span>
                    </div>
                  );
                })()}
              </div>
            </div>
          </>
        )}
      </div>

      {/* CONTENIDO DE LA NÓMINA (si existe PDF/registro este mes) */}
      {currentPayslip && (
        <>
          {/* 1. Resumen del mes (4 KPIs + tira de horas + acciones editar/borrar) */}
          <div className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-sm font-semibold text-[var(--text)] truncate">
                  {currentPayslip.employer}
                </span>
                <span className="text-xs text-[var(--text-dim)] capitalize">
                  · {formatMonthLabel(currentPayslip.month)}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => populateFormFromDraft(currentPayslip)}
                  className="inline-flex items-center gap-1 px-2.5 h-7 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-2)] hover:bg-[var(--surface-3)] text-xs font-medium text-[var(--text)] cursor-pointer"
                >
                  <Edit3 className="h-3 w-3" />
                  Editar
                </button>
                <button
                  type="button"
                  onClick={() => deletePayslip(currentPayslip.id)}
                  className="w-7 h-7 rounded-[var(--radius-sm)] inline-flex items-center justify-center text-[var(--text-dim)] hover:text-[var(--danger)] hover:bg-[var(--danger-bg)] cursor-pointer"
                  aria-label="Eliminar nómina"
                  title="Eliminar nómina"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-[var(--border)]">
              <div className="p-3.5">
                <p className="text-[11px] text-[var(--text-dim)]">Neto a percibir</p>
                <p className="text-xl font-bold text-[var(--accent-text)] tabular-nums mt-0.5">
                  {formatEUR(currentPayslip.netSalary)}
                </p>
              </div>
              <div className="p-3.5">
                <p className="text-[11px] text-[var(--text-dim)]">Bruto (Devengos)</p>
                <p className="text-xl font-bold text-[var(--text)] tabular-nums mt-0.5">
                  {formatEUR(currentPayslip.grossSalary)}
                </p>
              </div>
              <div className="p-3.5">
                <p className="text-[11px] text-[var(--text-dim)]">Precio/hora neto</p>
                <p className="text-xl font-bold text-[var(--text)] tabular-nums mt-0.5">
                  {effectiveNetHourly > 0 ? `${effectiveNetHourly.toFixed(2)} €/h` : '—'}
                </p>
                {effectiveGrossHourly > 0 && (
                  <p className="text-[11px] text-[var(--text-dim)] tabular-nums">
                    {effectiveGrossHourly.toFixed(2)} €/h bruto
                  </p>
                )}
              </div>
              <div className="p-3.5">
                <p className="text-[11px] text-[var(--text-dim)]">Deducciones</p>
                <p className="text-xl font-bold text-[var(--text)] tabular-nums mt-0.5">
                  {formatEUR(currentPayslip.socialSecurityAmount + currentPayslip.irpfAmount)}
                </p>
                <p className="text-[11px] text-[var(--text-dim)] tabular-nums">
                  SS {formatEUR(currentPayslip.socialSecurityAmount)} · IRPF{' '}
                  {currentPayslip.irpfPercent}%
                </p>
              </div>
            </div>

            {/* Tira compacta de horas */}
            <div className="px-4 py-2 border-t border-[var(--border)] bg-[var(--bg)]/40 flex flex-wrap items-center gap-4 text-xs text-[var(--text-muted)] tabular-nums">
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                <strong className="text-[var(--text)]">{currentPayslip.totalHours}h</strong> totales
              </span>
              {currentPayslip.nightHours > 0 && (
                <span className="inline-flex items-center gap-1">
                  <Moon className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                  <strong className="text-[var(--text)]">{currentPayslip.nightHours}h</strong> noct.
                </span>
              )}
              {currentPayslip.holidayHours > 0 && (
                <span>
                  <strong className="text-[var(--text)]">{currentPayslip.holidayHours}h</strong>{' '}
                  festivo/finde
                </span>
              )}
              {currentPayslip.extraHours > 0 && (
                <span>
                  <strong className="text-[var(--text)]">{currentPayslip.extraHours}h</strong>{' '}
                  extras
                </span>
              )}
            </div>
          </div>

          {/* 2. Semáforo de Auditoría Offline */}
          {auditReport && auditReport.checks.length > 0 && (
            <div className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck
                    className="h-4 w-4 shrink-0"
                    style={{
                      color:
                        auditReport.overall === 'error'
                          ? 'var(--danger)'
                          : auditReport.overall === 'warn'
                          ? 'var(--warning)'
                          : 'var(--accent-text)',
                    }}
                  />
                  <h2 className="text-sm font-semibold text-[var(--text)]">
                    Auditoría de cálculos (offline)
                  </h2>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="inline-flex rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setAuditShiftScope('prev')}
                      className={`px-2 py-0.5 rounded-[4px] font-medium transition-colors cursor-pointer ${
                        auditShiftScope === 'prev'
                          ? 'bg-[var(--active)] text-[var(--accent-text)]'
                          : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                      }`}
                    >
                      Turnos mes ant.
                    </button>
                    <button
                      type="button"
                      onClick={() => setAuditShiftScope('same')}
                      className={`px-2 py-0.5 rounded-[4px] font-medium transition-colors cursor-pointer ${
                        auditShiftScope === 'same'
                          ? 'bg-[var(--active)] text-[var(--accent-text)]'
                          : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                      }`}
                    >
                      Mismo mes
                    </button>
                  </div>
                  <span
                    className="text-[11px] font-semibold px-2 py-0.5 rounded-[var(--radius-sm)] border"
                  style={
                    auditReport.overall === 'error'
                      ? {
                          backgroundColor: 'var(--danger-bg)',
                          borderColor: 'var(--danger-border)',
                          color: 'var(--danger)',
                        }
                      : auditReport.overall === 'warn'
                      ? {
                          backgroundColor: 'var(--warning-bg)',
                          borderColor: 'var(--warning-border)',
                          color: 'var(--warning)',
                        }
                      : {
                          backgroundColor: 'var(--active)',
                          borderColor: 'var(--active-border)',
                          color: 'var(--accent-text)',
                        }
                  }
                >
                  {auditReport.overall === 'error'
                    ? 'Descuadre detectado'
                    : auditReport.overall === 'warn'
                    ? 'Revisar aviso'
                    : 'Todo cuadra'}
                  </span>
                </div>
              </div>

              <div className="divide-y divide-[var(--border)]">
                {auditReport.checks.map((ck) => (
                  <div key={ck.id} className="px-4 py-2.5 flex items-start gap-2.5">
                    {ck.status === 'ok' ? (
                      <CheckCircle2 className="h-4 w-4 text-[var(--accent-text)] shrink-0 mt-0.5" />
                    ) : ck.status === 'warn' ? (
                      <AlertTriangle
                        className="h-4 w-4 shrink-0 mt-0.5"
                        style={{ color: 'var(--warning)' }}
                      />
                    ) : (
                      <XCircle
                        className="h-4 w-4 shrink-0 mt-0.5"
                        style={{ color: 'var(--danger)' }}
                      />
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[var(--text)]">{ck.title}</p>
                      <p className="text-[11px] text-[var(--text-muted)] mt-0.5">{ck.detail}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 3. Desglose de conceptos con explicación en lenguaje llano */}
          {currentPayslip.concepts.length > 0 && (
            <div className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--border)] flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[var(--text)]">
                  Desglose y explicación de conceptos
                </h2>
                <span className="text-[11px] text-[var(--text-dim)] tabular-nums">
                  {currentPayslip.concepts.length} líneas
                </span>
              </div>

              <div className="divide-y divide-[var(--border)]">
                {earningsConcepts.map((c) => (
                  <div
                    key={c.id}
                    className="px-4 py-3 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs sm:text-sm font-semibold text-[var(--text)]">
                          {c.label}
                        </span>
                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[var(--surface-2)] text-[var(--text-muted)]">
                          {CATEGORY_LABELS[c.category]}
                        </span>
                      </div>
                      <p className="text-[11px] text-[var(--text-dim)] flex items-start gap-1">
                        <Info className="h-3 w-3 shrink-0 mt-0.5 text-[var(--accent-text)]" />
                        <span>{explainPayslipConcept(c.label, c.category)}</span>
                      </p>
                    </div>

                    <div className="text-right shrink-0 tabular-nums">
                      <p className="text-sm font-bold text-[var(--text)]">
                        +{formatEUR(c.amount)}
                      </p>
                      {c.hours && c.rate ? (
                        <p className="text-[10px] text-[var(--text-dim)]">
                          {c.hours} × {c.rate.toFixed(4)} €
                        </p>
                      ) : null}
                    </div>
                  </div>
                ))}

                {deductionConcepts.map((c) => (
                  <div
                    key={c.id}
                    className="px-4 py-3 flex items-start justify-between gap-3 bg-[var(--bg)]/40"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs sm:text-sm font-semibold text-[var(--text)]">
                          {c.label}
                        </span>
                        <span
                          className="text-[10px] font-medium px-1.5 py-0.5 rounded"
                          style={{
                            backgroundColor: 'var(--danger-bg)',
                            color: 'var(--danger)',
                          }}
                        >
                          Deducción
                        </span>
                      </div>
                      <p className="text-[11px] text-[var(--text-dim)] flex items-start gap-1">
                        <Info className="h-3 w-3 shrink-0 mt-0.5 text-[var(--text-dim)]" />
                        <span>{explainPayslipConcept(c.label, c.category)}</span>
                      </p>
                    </div>

                    <div className="text-right shrink-0 tabular-nums">
                      <p className="text-sm font-bold" style={{ color: 'var(--danger)' }}>
                        −{formatEUR(c.amount)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {/* 4. Resumen y acumulado anual + historial de meses (integrado) */}
      {sortedPayslips.length > 0 && (
        <details className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] overflow-hidden group">
          <summary className="list-none px-4 py-3 flex items-center justify-between gap-2 cursor-pointer select-none hover:bg-[var(--surface-2)]/40 transition-colors">
            <div className="flex items-center gap-3 flex-wrap">
              <span className="text-sm font-semibold text-[var(--text)]">
                Acumulado {selectedYear} ({yearStats.count}{' '}
                {yearStats.count === 1 ? 'nómina' : 'nóminas'})
              </span>
              <span className="text-xs font-bold text-[var(--accent-text)] tabular-nums">
                {formatEUR(yearStats.net)} netos
              </span>
              {yearStats.hours > 0 && (
                <span className="text-xs text-[var(--text-dim)] tabular-nums">
                  · {yearStats.hours}h · {yearStats.avgNetPerHour.toFixed(2)} €/h
                </span>
              )}
            </div>
            <ChevronDown className="h-4 w-4 text-[var(--text-dim)] transition-transform group-open:rotate-180 shrink-0" />
          </summary>

          <div className="border-t border-[var(--border)] divide-y divide-[var(--border)]">
            {sortedPayslips.map((p) => {
              const isCurrent = p.month === selectedMonth;
              const rate = p.totalHours > 0 ? p.netSalary / p.totalHours : 0;
              return (
                <button
                  type="button"
                  key={p.id}
                  onClick={() => setSelectedMonth(p.month)}
                  className={`w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                    isCurrent ? 'bg-[var(--active)]/50' : 'hover:bg-[var(--surface-2)]/40'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-semibold text-[var(--text)] capitalize truncate">
                      {formatMonthLabel(p.month)}
                    </p>
                    <p className="text-[11px] text-[var(--text-dim)] tabular-nums">
                      {p.employer} · {p.totalHours}h
                    </p>
                  </div>
                  <div className="text-right tabular-nums shrink-0">
                    <p className="text-sm font-bold text-[var(--accent-text)]">
                      {formatEUR(p.netSalary)}
                    </p>
                    {rate > 0 && (
                      <p className="text-[10px] text-[var(--text-dim)]">
                        {rate.toFixed(2)} €/h neto
                      </p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </details>
      )}

      {/* Modal de revisión / creación manual de nómina */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4"
          onClick={() => setModalOpen(false)}
        >
          <form
            onSubmit={handleSavePayslip}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-t-[var(--radius-lg)] sm:rounded-[var(--radius-lg)] border border-[var(--border-strong)] bg-[var(--surface)] overflow-hidden"
            style={{ boxShadow: 'var(--shadow-float)' }}
          >
            <div className="px-5 py-3.5 border-b border-[var(--border)] flex items-center justify-between">
              <h2 className="text-base font-semibold text-[var(--text)]">
                {editingId ? 'Editar nómina' : 'Revisar y guardar nómina'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="w-8 h-8 rounded-[var(--radius-sm)] inline-flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)] cursor-pointer"
                aria-label="Cerrar"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 flex-1">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-[var(--text-muted)] mb-1">Empresa</label>
                  <input
                    type="text"
                    value={employer}
                    onChange={(e) => setEmployer(e.target.value)}
                    className="w-full h-9 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-3 text-sm text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--text-muted)] mb-1">Mes</label>
                  <input
                    type="month"
                    required
                    value={month}
                    onChange={(e) => setMonth(e.target.value)}
                    className="w-full h-9 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-3 text-sm text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-xs text-[var(--text-muted)] mb-1">Fecha</label>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full h-9 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-3 text-sm text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs text-[var(--text-muted)] mb-1">Bruto (€)</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={grossSalary}
                    onChange={(e) => setGrossSalary(e.target.value)}
                    className="w-full h-9 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-3 text-sm text-[var(--text)] tabular-nums focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--accent-text)] font-semibold mb-1">
                    Neto (€)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={netSalary}
                    onChange={(e) => setNetSalary(e.target.value)}
                    className="w-full h-9 rounded-[var(--radius-sm)] border border-[var(--active-border)] bg-[var(--bg)] px-3 text-sm font-bold text-[var(--text)] tabular-nums focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--text-muted)] mb-1">SS (€)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={socialSecurityAmount}
                    onChange={(e) => setSocialSecurityAmount(e.target.value)}
                    className="w-full h-9 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-3 text-sm text-[var(--text)] tabular-nums focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--text-muted)] mb-1">IRPF (€)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={irpfAmount}
                    onChange={(e) => setIrpfAmount(e.target.value)}
                    className="w-full h-9 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-3 text-sm text-[var(--text)] tabular-nums focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs text-[var(--text-muted)] mb-1">Horas tot.</label>
                  <input
                    type="number"
                    step="0.25"
                    value={totalHours}
                    onChange={(e) => setTotalHours(e.target.value)}
                    className="w-full h-9 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-3 text-sm text-[var(--text)] tabular-nums focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--text-muted)] mb-1">Nocturnas</label>
                  <input
                    type="number"
                    step="0.25"
                    value={nightHours}
                    onChange={(e) => setNightHours(e.target.value)}
                    className="w-full h-9 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-3 text-sm text-[var(--text)] tabular-nums focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--text-muted)] mb-1">Festivos</label>
                  <input
                    type="number"
                    step="0.25"
                    value={holidayHours}
                    onChange={(e) => setHolidayHours(e.target.value)}
                    className="w-full h-9 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-3 text-sm text-[var(--text)] tabular-nums focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--text-muted)] mb-1">IRPF (%)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={irpfPercent}
                    onChange={(e) => setIrpfPercent(e.target.value)}
                    className="w-full h-9 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-3 text-sm text-[var(--text)] tabular-nums focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
              </div>

              {/* Líneas de conceptos */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-dim)]">
                    Conceptos ({concepts.length})
                  </span>
                  <button
                    type="button"
                    onClick={addConceptRow}
                    className="inline-flex items-center gap-1 px-2.5 h-7 rounded-[var(--radius-sm)] bg-[var(--active)] border border-[var(--active-border)] text-[var(--accent-text)] text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="h-3 w-3" />
                    Añadir línea
                  </button>
                </div>

                {concepts.length > 0 && (
                  <div className="space-y-2">
                    {concepts.map((c) => (
                      <div
                        key={c.id}
                        className="grid grid-cols-12 gap-1.5 items-center rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] p-2"
                      >
                        <input
                          type="text"
                          value={c.label}
                          onChange={(e) => updateConceptRow(c.id, { label: e.target.value })}
                          placeholder="Concepto"
                          className="col-span-5 h-8 bg-[var(--surface)] border border-[var(--border)] rounded px-2 text-xs text-[var(--text)]"
                        />
                        <select
                          value={c.category}
                          onChange={(e) =>
                            updateConceptRow(c.id, {
                              category: e.target.value as PayslipConceptCategory,
                            })
                          }
                          className="col-span-3 h-8 bg-[var(--surface)] border border-[var(--border)] rounded px-1.5 text-[11px] text-[var(--text)]"
                        >
                          {(Object.keys(CATEGORY_LABELS) as PayslipConceptCategory[]).map((cat) => (
                            <option key={cat} value={cat}>
                              {CATEGORY_LABELS[cat]}
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          step="0.01"
                          value={c.amount}
                          onChange={(e) =>
                            updateConceptRow(c.id, { amount: parseFloat(e.target.value) || 0 })
                          }
                          className="col-span-3 h-8 bg-[var(--surface)] border border-[var(--border)] rounded px-2 text-xs text-right tabular-nums text-[var(--text)]"
                        />
                        <button
                          type="button"
                          onClick={() => removeConceptRow(c.id)}
                          className="col-span-1 h-8 inline-flex items-center justify-center text-[var(--text-dim)] hover:text-[var(--danger)] cursor-pointer"
                          aria-label="Quitar concepto"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {debugPdfText && (
                <details className="rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)]">
                  <summary className="list-none cursor-pointer px-3 py-2 text-[11px] text-[var(--text-dim)] hover:text-[var(--text)] flex items-center justify-between">
                    <span>Ver texto leído del PDF (solo local, para diagnóstico)</span>
                    <ChevronDown className="h-3.5 w-3.5" />
                  </summary>
                  <pre className="px-3 pb-3 pt-1 text-[10px] leading-relaxed text-[var(--text-muted)] font-mono whitespace-pre-wrap break-words max-h-48 overflow-y-auto border-t border-[var(--border)]">
                    {debugPdfText}
                  </pre>
                </details>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-[var(--border)] bg-[var(--bg)]/60 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 h-9 rounded-[var(--radius-sm)] text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-5 h-9 rounded-[var(--radius-sm)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-[var(--on-accent)] cursor-pointer"
              >
                Guardar nómina
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
