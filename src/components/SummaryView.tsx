import React, { useMemo } from 'react';
import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Clock,
  Euro,
  Moon,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { useShifts } from '../context/ShiftContext';
import {
  computeSummaryByMonth,
  formatEUR,
  formatMonthLabel,
  shiftMonth,
} from '../utils/format';

export const SummaryView: React.FC = () => {
  const { state, selectedMonth, setSelectedMonth } = useShifts();

  const summaryMap = useMemo(
    () => computeSummaryByMonth(state.shifts, state.payslips, state.settings.rates),
    [state.shifts, state.payslips, state.settings.rates]
  );

  const current = summaryMap[selectedMonth] ?? {
    month: selectedMonth,
    shiftCount: 0,
    totalHours: 0,
    nightHours: 0,
    holidayHours: 0,
    extraHours: 0,
    estimatedGross: 0,
    estimatedNet: 0,
  };

  const monthPayslips = useMemo(
    () => state.payslips.filter((p) => p.month === selectedMonth),
    [state.payslips, selectedMonth]
  );

  const actualHours = monthPayslips.reduce((acc, p) => acc + p.totalHours, 0);
  const actualNet = current.actualNet ?? 0;
  const actualGross = current.actualGross ?? 0;
  const realNetPerHour = actualHours > 0 ? actualNet / actualHours : 0;

  const sortedMonths = useMemo(
    () =>
      Object.values(summaryMap).sort((a, b) => b.month.localeCompare(a.month)),
    [summaryMap]
  );

  const maxNet = useMemo(() => {
    let m = 1;
    for (const row of sortedMonths) {
      m = Math.max(m, row.actualNet ?? 0, row.estimatedNet ?? 0);
    }
    return m;
  }, [sortedMonths]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-100">Resumen Mensual</h1>
          <p className="text-xs text-slate-400">
            Compara tus horas y turnos programados frente a tus nóminas reales mes a mes.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-900/90 p-1">
          <button
            onClick={() => setSelectedMonth(shiftMonth(selectedMonth, -1))}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-[120px] text-center text-sm font-semibold text-slate-100">
            {formatMonthLabel(selectedMonth)}
          </span>
          <button
            onClick={() => setSelectedMonth(shiftMonth(selectedMonth, 1))}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Horas programadas</span>
            <Clock className="h-4 w-4 text-sky-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-100">{current.totalHours} h</p>
          <p className="mt-1 text-xs text-slate-400">
            {current.shiftCount} turnos · {current.holidayHours}h fest. · {current.extraHours}h extra
          </p>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Nocturnidad (22–06h)</span>
            <Moon className="h-4 w-4 text-indigo-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-indigo-300">{current.nightHours} h</p>
          <p className="mt-1 text-xs text-slate-400">
            Calculado automáticamente al cruzar la franja nocturna
          </p>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Estimación por turnos</span>
            <Sparkles className="h-4 w-4 text-amber-300" />
          </div>
          <p className="mt-2 text-2xl font-bold text-amber-300">
            {formatEUR(current.estimatedNet)}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Bruto est.: {formatEUR(current.estimatedGross)}
          </p>
        </div>

        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4">
          <div className="flex items-center justify-between text-xs text-emerald-300">
            <span>Nómina real cargada</span>
            <Euro className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-emerald-400">
            {actualNet > 0 ? formatEUR(actualNet) : 'Sin cargar'}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {actualNet > 0
              ? `Bruto ${formatEUR(actualGross)}${realNetPerHour > 0 ? ` · ${realNetPerHour.toFixed(2)} €/h` : ''}`
              : 'Sube tu nómina en la pestaña Nóminas IA'}
          </p>
        </div>
      </div>

      {/* Multi-month comparison */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-100 flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-sky-400" />
            Evolución por meses
          </h2>
          <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
            <TrendingUp className="h-3.5 w-3.5 text-emerald-400" />
            Sincronizado con CashLog vía turnos_nominas.json
          </span>
        </div>

        {sortedMonths.length === 0 ? (
          <p className="text-sm text-slate-400 py-6 text-center">
            Todavía no hay meses registrados.
          </p>
        ) : (
          <div className="space-y-3">
            {sortedMonths.map((row) => {
              const realVal = row.actualNet ?? 0;
              const estVal = row.estimatedNet ?? 0;
              const realPct = Math.round((realVal / maxNet) * 100);
              const estPct = Math.round((estVal / maxNet) * 100);

              return (
                <div
                  key={row.month}
                  onClick={() => setSelectedMonth(row.month)}
                  className={`cursor-pointer rounded-xl border p-3 transition ${
                    row.month === selectedMonth
                      ? 'border-sky-500/40 bg-sky-500/10'
                      : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs mb-2">
                    <span className="font-bold text-slate-100">{formatMonthLabel(row.month)}</span>
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="text-slate-400">
                        {row.shiftCount} turnos · {row.totalHours}h ({row.nightHours}h noct.)
                      </span>
                      {estVal > 0 && (
                        <span className="text-amber-300 font-medium">
                          Est: {formatEUR(estVal)}
                        </span>
                      )}
                      {realVal > 0 && (
                        <span className="text-emerald-400 font-bold">
                          Real: {formatEUR(realVal)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1">
                    {realVal > 0 && (
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                        <div
                          className="h-full rounded-full bg-emerald-500"
                          style={{ width: `${Math.max(4, realPct)}%` }}
                        />
                      </div>
                    )}
                    {estVal > 0 && (
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800/70">
                        <div
                          className="h-full rounded-full bg-amber-400/80"
                          style={{ width: `${Math.max(4, estPct)}%` }}
                        />
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
