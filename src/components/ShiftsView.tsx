import React, { useMemo, useState } from 'react';
import {
  Bell,
  BellRing,
  Calendar,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Edit3,
  MapPin,
  Moon,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useShifts } from '../context/ShiftContext';
import type { ShiftRecord, ShiftType } from '../types/shifts';
import { SHIFT_TYPE_META } from '../types/shifts';
import {
  calculateShiftHours,
  computeShiftPayBreakdown,
  downloadICSFile,
  estimateShiftPay,
  formatCountdown,
  formatEUR,
  formatMonthLabel,
  formatShortDateWithDay,
  getShiftStartDate,
  shiftMonth,
  toISODate,
} from '../utils/format';

const REMINDER_OPTIONS = [
  { value: 0, label: 'Sin aviso' },
  { value: 30, label: '30 min antes' },
  { value: 60, label: '1 hora antes' },
  { value: 120, label: '2 horas antes' },
  { value: 720, label: '12 horas antes' },
];

const WEEKDAYS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

export const ShiftsView: React.FC = () => {
  const {
    state,
    selectedMonth,
    setSelectedMonth,
    notificationPermission,
    requestNotificationPermission,
    addShift,
    updateShift,
    deleteShift,
  } = useShifts();

  const todayISO = toISODate();
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);

  // Form state
  const [date, setDate] = useState(todayISO);
  const [type, setType] = useState<ShiftType>('manana');
  const [startTime, setStartTime] = useState('07:00');
  const [endTime, setEndTime] = useState('15:00');
  const [breakMinutes, setBreakMinutes] = useState(0);
  const [location, setLocation] = useState('');
  const [isHoliday, setIsHoliday] = useState(false);
  const [isExtra, setIsExtra] = useState(false);
  const [payMonth, setPayMonth] = useState('');
  const [customHourlyRate, setCustomHourlyRate] = useState('');
  const [fixedPay, setFixedPay] = useState('');
  const [reminderMinutesBefore, setReminderMinutesBefore] = useState(
    state.settings.defaultReminderMinutes ?? 60
  );
  const [notes, setNotes] = useState('');

  const monthShifts = useMemo(
    () =>
      state.shifts
        .filter((s) => s.date.startsWith(selectedMonth))
        .sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`)),
    [state.shifts, selectedMonth]
  );

  const shiftsByDay = useMemo(() => {
    const map = new Map<string, ShiftRecord[]>();
    for (const sh of monthShifts) {
      const list = map.get(sh.date) ?? [];
      list.push(sh);
      map.set(sh.date, list);
    }
    return map;
  }, [monthShifts]);

  const nextShift = useMemo(() => {
    const now = Date.now();
    const upcoming = state.shifts
      .map((sh) => ({ sh, start: getShiftStartDate(sh) }))
      .filter(({ start }) => start.getTime() > now - 30 * 60 * 1000)
      .sort((a, b) => a.start.getTime() - b.start.getTime());
    return upcoming[0] ?? null;
  }, [state.shifts]);

  const calendarCells = useMemo(() => {
    const [y, m] = selectedMonth.split('-').map(Number);
    const first = new Date(y, (m || 1) - 1, 1);
    const daysInMonth = new Date(y, m || 1, 0).getDate();
    const startOffset = (first.getDay() + 6) % 7;

    const cells: Array<{ iso: string | null; day: number | null }> = [];
    for (let i = 0; i < startOffset; i++) cells.push({ iso: null, day: null });
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${selectedMonth}-${String(d).padStart(2, '0')}`;
      cells.push({ iso, day: d });
    }
    return cells;
  }, [selectedMonth]);

  const applyPreset = (t: ShiftType) => {
    const meta = SHIFT_TYPE_META[t];
    setType(t);
    setStartTime(meta.defaultStart);
    setEndTime(meta.defaultEnd);
    if (t === 'extra') setIsExtra(true);
    else if (!editingId) setIsExtra(false);
  };

  const openNewShiftModal = (targetDate?: string) => {
    const d =
      targetDate ?? (selectedMonth === todayISO.slice(0, 7) ? todayISO : `${selectedMonth}-01`);
    setEditingId(null);
    setDate(d);
    setType('manana');
    setStartTime('07:00');
    setEndTime('15:00');
    setBreakMinutes(0);
    setLocation('');
    setIsHoliday(false);
    setIsExtra(false);
    setPayMonth('');
    setCustomHourlyRate('');
    setFixedPay('');
    setReminderMinutesBefore(state.settings.defaultReminderMinutes ?? 60);
    setNotes('');
    setShowModal(true);
  };

  const openEditShift = (sh: ShiftRecord) => {
    setEditingId(sh.id);
    setDate(sh.date);
    setType(sh.type);
    setStartTime(sh.startTime);
    setEndTime(sh.endTime);
    setBreakMinutes(sh.breakMinutes);
    setLocation(sh.location ?? '');
    setIsHoliday(sh.isHoliday);
    setIsExtra(sh.isExtra);
    setPayMonth(sh.payMonth ?? '');
    setCustomHourlyRate(sh.customHourlyRate ? String(sh.customHourlyRate) : '');
    setFixedPay(sh.fixedPay ? String(sh.fixedPay) : '');
    setReminderMinutesBefore(sh.reminderMinutesBefore);
    setNotes(sh.notes ?? '');
    setShowModal(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedRate = parseFloat(customHourlyRate);
    const parsedFixed = parseFloat(fixedPay);
    const payload = {
      date,
      startTime,
      endTime,
      breakMinutes: Math.max(0, Number(breakMinutes) || 0),
      type,
      location: location.trim() || undefined,
      isHoliday,
      isExtra,
      payMonth: payMonth.trim() || undefined,
      customHourlyRate: Number.isFinite(parsedRate) && parsedRate > 0 ? parsedRate : undefined,
      fixedPay: Number.isFinite(parsedFixed) && parsedFixed > 0 ? parsedFixed : undefined,
      reminderMinutesBefore,
      notes: notes.trim() || undefined,
    };

    if (editingId) {
      updateShift({ id: editingId, ...payload });
    } else {
      addShift(payload);
    }
    setSelectedMonth(date.slice(0, 7));
    setSelectedDay(date);
    setShowModal(false);
    setEditingId(null);
  };

  const previewHours = useMemo(
    () => calculateShiftHours(startTime, endTime, breakMinutes),
    [startTime, endTime, breakMinutes]
  );

  const previewPay = useMemo(() => {
    const parsedRate = parseFloat(customHourlyRate);
    const parsedFixed = parseFloat(fixedPay);
    return computeShiftPayBreakdown(
      {
        id: 'preview',
        date,
        startTime,
        endTime,
        breakMinutes,
        type,
        isHoliday,
        isExtra,
        customHourlyRate: Number.isFinite(parsedRate) && parsedRate > 0 ? parsedRate : undefined,
        fixedPay: Number.isFinite(parsedFixed) && parsedFixed > 0 ? parsedFixed : undefined,
        reminderMinutesBefore,
      },
      state.settings.rates
    );
  }, [
    date,
    startTime,
    endTime,
    breakMinutes,
    type,
    isHoliday,
    isExtra,
    customHourlyRate,
    fixedPay,
    reminderMinutesBefore,
    state.settings.rates,
  ]);

  const monthTotals = useMemo(() => {
    let hours = 0;
    let night = 0;
    let estNet = 0;
    for (const sh of monthShifts) {
      const h = calculateShiftHours(sh.startTime, sh.endTime, sh.breakMinutes);
      const p = estimateShiftPay(sh, state.settings.rates);
      hours += h.totalHours;
      night += h.nightHours;
      estNet += p.net;
    }
    return {
      count: monthShifts.length,
      hours: Number(hours.toFixed(1)),
      night: Number(night.toFixed(1)),
      estNet,
    };
  }, [monthShifts, state.settings.rates]);

  const selectedDayShifts = selectedDay ? (shiftsByDay.get(selectedDay) ?? []) : [];

  return (
    <div className="space-y-4">
      {/* Cabecera + selector de mes + botón Nuevo turno */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text)]">
          Mis Turnos
        </h1>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-1">
            <button
              type="button"
              onClick={() => {
                setSelectedMonth(shiftMonth(selectedMonth, -1));
                setSelectedDay(null);
              }}
              className="w-7 h-7 rounded-[var(--radius-sm)] inline-flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)] transition-colors cursor-pointer"
              aria-label="Mes anterior"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="min-w-[116px] text-center text-xs sm:text-sm font-semibold text-[var(--text)] capitalize">
              {formatMonthLabel(selectedMonth)}
            </span>
            <button
              type="button"
              onClick={() => {
                setSelectedMonth(shiftMonth(selectedMonth, 1));
                setSelectedDay(null);
              }}
              className="w-7 h-7 rounded-[var(--radius-sm)] inline-flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)] transition-colors cursor-pointer"
              aria-label="Mes siguiente"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => openNewShiftModal(selectedDay ?? undefined)}
            className="inline-flex items-center gap-1.5 h-9 rounded-[var(--radius)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] px-3.5 text-xs sm:text-sm font-semibold text-[var(--on-accent)] transition-colors cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Nuevo turno
          </button>
        </div>
      </div>

      {/* Próximo turno + resumen mensual compacto */}
      <div className="grid gap-3 md:grid-cols-3">
        <div className="md:col-span-2 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-text)]">
                <BellRing className="h-3.5 w-3.5" />
                Próximo turno programado
              </div>
              {nextShift ? (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base sm:text-lg font-bold text-[var(--text)] tabular-nums">
                      {formatShortDateWithDay(nextShift.sh.date)} · {nextShift.sh.startTime}–
                      {nextShift.sh.endTime}
                    </span>
                    <span className="rounded-[var(--radius-sm)] border border-[var(--active-border)] bg-[var(--active)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-text)]">
                      {SHIFT_TYPE_META[nextShift.sh.type].label}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-muted)]">
                    Empieza{' '}
                    <span className="font-semibold text-[var(--accent-text)]">
                      {formatCountdown(nextShift.start)}
                    </span>
                    {nextShift.sh.location ? ` · ${nextShift.sh.location}` : ''}
                    {nextShift.sh.reminderMinutesBefore > 0
                      ? ` · Aviso ${nextShift.sh.reminderMinutesBefore} min antes`
                      : ''}
                  </p>
                </>
              ) : (
                <p className="text-sm text-[var(--text-muted)]">No hay turnos programados</p>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5 shrink-0">
              {notificationPermission !== 'granted' && notificationPermission !== 'unsupported' && (
                <button
                  type="button"
                  onClick={() => void requestNotificationPermission()}
                  className="inline-flex items-center gap-1.5 h-8 rounded-[var(--radius-sm)] border border-[var(--active-border)] bg-[var(--active)] px-2.5 text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--accent)] hover:text-[var(--on-accent)] transition-colors cursor-pointer"
                >
                  <Bell className="h-3.5 w-3.5" />
                  Avisos
                </button>
              )}
              {notificationPermission === 'granted' && (
                <span className="inline-flex items-center gap-1 h-8 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-2)] px-2.5 text-xs font-medium text-[var(--text-muted)]">
                  <Bell className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                  Avisos ON
                </span>
              )}
              {monthShifts.length > 0 && (
                <button
                  type="button"
                  onClick={() => downloadICSFile(monthShifts, `turnos-${selectedMonth}.ics`)}
                  className="inline-flex items-center gap-1.5 h-8 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-2)] hover:bg-[var(--surface-3)] px-2.5 text-xs font-semibold text-[var(--text)] transition-colors cursor-pointer"
                  title="Exportar turnos del mes (.ics)"
                >
                  <Download className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                  .ics
                </button>
              )}
            </div>
          </div>
        </div>

        {/* KPIs rápidos del mes */}
        <div className="grid grid-cols-2 gap-3 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4">
          <div>
            <p className="text-[11px] text-[var(--text-dim)]">Turnos mes</p>
            <p className="text-xl font-bold text-[var(--text)] tabular-nums mt-0.5">
              {monthTotals.count}
            </p>
            <p className="text-[11px] text-[var(--text-muted)] tabular-nums">
              {monthTotals.hours} h totales
            </p>
          </div>
          <div>
            <p className="text-[11px] text-[var(--text-dim)]">Neto estimado</p>
            <p className="text-xl font-bold text-[var(--accent-text)] tabular-nums mt-0.5">
              {formatEUR(monthTotals.estNet)}
            </p>
            <p className="text-[11px] text-[var(--text-muted)] tabular-nums">
              {monthTotals.night} h noct.
            </p>
          </div>
        </div>
      </div>

      {/* Calendario mensual (último bloque de la pestaña) */}
      <div className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
        <div className="p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-[var(--text)] flex items-center gap-1.5">
              <Calendar className="h-4 w-4 text-[var(--accent-text)]" />
              Calendario
            </span>
            <span className="text-[11px] text-[var(--text-dim)]">
              Toca un día para ver o programar turno
            </span>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-[var(--text-dim)] mb-1.5">
            {WEEKDAYS.map((w) => (
              <div key={w} className="py-1">
                {w}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
            {calendarCells.map((cell, idx) => {
              if (!cell.iso || !cell.day) {
                return <div key={`empty_${idx}`} className="h-12 sm:h-14" />;
              }
              const dayShifts = shiftsByDay.get(cell.iso) ?? [];
              const isToday = cell.iso === todayISO;
              const isSelected = cell.iso === selectedDay;

              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => {
                    if (dayShifts.length === 0) {
                      openNewShiftModal(cell.iso!);
                    } else {
                      setSelectedDay(isSelected ? null : cell.iso);
                    }
                  }}
                  className={`relative flex h-12 sm:h-14 flex-col items-center justify-center rounded-[var(--radius)] border text-xs transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)] font-bold'
                      : isToday
                      ? 'border-[var(--active-border)] bg-[var(--active)] text-[var(--accent-text)] font-semibold'
                      : dayShifts.length > 0
                      ? 'border-[var(--border-strong)] bg-[var(--bg)] text-[var(--text)] hover:border-[var(--active-border)]'
                      : 'border-[var(--border)]/60 bg-transparent text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]'
                  }`}
                >
                  <span className="tabular-nums">{cell.day}</span>
                  {dayShifts.length > 0 && (
                    <div className="mt-0.5 flex items-center gap-0.5">
                      {dayShifts.slice(0, 3).map((sh) => (
                        <span
                          key={sh.id}
                          className="h-1.5 w-1.5 rounded-full"
                          style={{
                            backgroundColor: isSelected ? 'var(--on-accent)' : 'var(--accent)',
                          }}
                        />
                      ))}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Detalle compacto del día seleccionado (dentro del propio recuadro de calendario) */}
        {selectedDay && selectedDayShifts.length > 0 && (
          <div className="border-t border-[var(--border)] bg-[var(--bg)]/60 px-4 py-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--text)] capitalize">
                {formatShortDateWithDay(selectedDay)}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openNewShiftModal(selectedDay)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-text)] hover:underline cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Añadir
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedDay(null)}
                  className="text-[var(--text-dim)] hover:text-[var(--text)] p-0.5 cursor-pointer"
                  aria-label="Cerrar detalle del día"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="space-y-2">
              {selectedDayShifts.map((sh) => {
                const meta = SHIFT_TYPE_META[sh.type];
                const pay = computeShiftPayBreakdown(sh, state.settings.rates);

                return (
                  <div
                    key={sh.id}
                    className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-bold text-[var(--text)] tabular-nums">
                          {sh.startTime}–{sh.endTime}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-[var(--active)] text-[var(--accent-text)] font-semibold text-[11px]">
                          {meta.label}
                        </span>
                        {sh.isHoliday && (
                          <span className="px-1.5 py-0.5 rounded bg-[var(--surface-2)] text-[var(--text-muted)] text-[10px] font-semibold">
                            Festivo
                          </span>
                        )}
                        {sh.isExtra && (
                          <span className="px-1.5 py-0.5 rounded bg-[var(--surface-2)] text-[var(--text-muted)] text-[10px] font-semibold">
                            Extra
                          </span>
                        )}
                        {sh.payMonth && sh.payMonth !== sh.date.slice(0, 7) && (
                          <span className="px-1.5 py-0.5 rounded border border-[var(--active-border)] bg-[var(--active)] text-[var(--accent-text)] text-[10px] font-semibold capitalize">
                            Cobra {formatMonthLabel(sh.payMonth)}
                          </span>
                        )}
                        {sh.customHourlyRate && (
                          <span className="px-1.5 py-0.5 rounded bg-[var(--surface-2)] text-[var(--text-muted)] text-[10px] font-semibold tabular-nums">
                            {sh.customHourlyRate} €/h
                          </span>
                        )}
                        {sh.fixedPay && (
                          <span className="px-1.5 py-0.5 rounded bg-[var(--surface-2)] text-[var(--text-muted)] text-[10px] font-semibold tabular-nums">
                            +{sh.fixedPay} €
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2.5 text-[11px] text-[var(--text-muted)] tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3 text-[var(--text-dim)]" />
                          {pay.totalHours}h
                        </span>
                        {pay.nightHours > 0 && (
                          <span className="inline-flex items-center gap-1">
                            <Moon className="h-3 w-3 text-[var(--accent-text)]" />
                            {pay.nightHours}h noct.
                          </span>
                        )}
                        {sh.location && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3 w-3 text-[var(--text-dim)]" />
                            {sh.location}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[var(--text-dim)] tabular-nums flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                        <span>
                          Normal: {pay.totalHours}h × {pay.hourlyRateUsed.toFixed(2)} € ={' '}
                          <strong className="text-[var(--text)]">{formatEUR(pay.basePay)}</strong>
                        </span>
                        {pay.holidayPay > 0 && (
                          <span>· Finde +{formatEUR(pay.holidayPay)}</span>
                        )}
                        {pay.nightPay > 0 && (
                          <span>· Noct. +{formatEUR(pay.nightPay)}</span>
                        )}
                        {pay.fixedPay > 0 && (
                          <span>· Plus +{formatEUR(pay.fixedPay)}</span>
                        )}
                        <span className="font-semibold text-[var(--accent-text)]">
                          → {formatEUR(pay.gross)} bruto (~{formatEUR(pay.net)} neto)
                        </span>
                      </p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => downloadICSFile([sh], `turno-${sh.date}.ics`)}
                        className="w-8 h-8 rounded-[var(--radius-sm)] inline-flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)] cursor-pointer"
                        title="Exportar .ics"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditShift(sh)}
                        className="w-8 h-8 rounded-[var(--radius-sm)] inline-flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)] cursor-pointer"
                        title="Editar turno"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteShift(sh.id)}
                        className="w-8 h-8 rounded-[var(--radius-sm)] inline-flex items-center justify-center text-[var(--text-dim)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger)] cursor-pointer"
                        title="Eliminar turno"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Modal de Nuevo / Editar turno */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4"
          onClick={() => setShowModal(false)}
        >
          <form
            onSubmit={handleSave}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl max-h-[90vh] flex flex-col rounded-t-[var(--radius-lg)] sm:rounded-[var(--radius-lg)] border border-[var(--border-strong)] bg-[var(--surface)] overflow-hidden"
            style={{ boxShadow: 'var(--shadow-float)' }}
          >
            <div className="px-5 py-3.5 border-b border-[var(--border)] flex items-center justify-between">
              <h2 className="text-base font-semibold text-[var(--text)] flex items-center gap-2">
                <CalendarPlus className="h-4 w-4 text-[var(--accent-text)]" />
                {editingId ? 'Editar turno' : 'Nuevo turno'}
              </h2>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="w-8 h-8 rounded-[var(--radius-sm)] inline-flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)] cursor-pointer"
                aria-label="Cerrar modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 flex-1">
              {/* Plantillas rápidas */}
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]">
                  Tipo de turno
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {(Object.keys(SHIFT_TYPE_META) as ShiftType[]).map((key) => {
                    const meta = SHIFT_TYPE_META[key];
                    const active = type === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => applyPreset(key)}
                        className={`rounded-[var(--radius-sm)] border px-2.5 h-8 text-xs font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--on-accent)]'
                            : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text-muted)] hover:text-[var(--text)]'
                        }`}
                      >
                        {meta.label} ({meta.defaultStart}–{meta.defaultEnd})
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid gap-3 grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs text-[var(--text-muted)]">Fecha</label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full h-10 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-3 text-sm text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[var(--text-muted)]">
                    Descanso (min)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={240}
                    value={breakMinutes}
                    onChange={(e) => setBreakMinutes(Number(e.target.value))}
                    className="w-full h-10 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-3 text-sm text-[var(--text)] tabular-nums focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[var(--text-muted)]">Entrada</label>
                  <input
                    type="time"
                    required
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full h-10 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-3 text-sm text-[var(--text)] tabular-nums focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[var(--text-muted)]">Salida</label>
                  <input
                    type="time"
                    required
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="w-full h-10 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-3 text-sm text-[var(--text)] tabular-nums focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs text-[var(--text-muted)]">
                    Puesto / Centro (opcional)
                  </label>
                  <input
                    type="text"
                    placeholder="Ej. Centro Norte..."
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    className="w-full h-10 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-3 text-sm text-[var(--text)] placeholder:text-[var(--text-dim)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[var(--text-muted)]">Aviso</label>
                  <select
                    value={reminderMinutesBefore}
                    onChange={(e) => setReminderMinutesBefore(Number(e.target.value))}
                    className="w-full h-10 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-3 text-sm text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
                  >
                    {REMINDER_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Cobro especial / mes de cobro */}
              <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--bg)] p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-dim)]">
                    Cobro en nómina (opcional)
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setPayMonth(date.slice(0, 7))}
                      className={`px-2 py-0.5 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
                        payMonth === date.slice(0, 7)
                          ? 'bg-[var(--active)] border-[var(--active-border)] text-[var(--accent-text)]'
                          : 'border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]'
                      }`}
                    >
                      Mismo mes
                    </button>
                    <button
                      type="button"
                      onClick={() => setPayMonth(shiftMonth(date.slice(0, 7), 1))}
                      className={`px-2 py-0.5 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
                        payMonth === shiftMonth(date.slice(0, 7), 1)
                          ? 'bg-[var(--active)] border-[var(--active-border)] text-[var(--accent-text)]'
                          : 'border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]'
                      }`}
                    >
                      Mes siguiente
                    </button>
                  </div>
                </div>

                <div className="grid gap-2.5 grid-cols-1 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-[11px] text-[var(--text-muted)]">
                      Mes de cobro
                    </label>
                    <input
                      type="month"
                      value={payMonth}
                      onChange={(e) => setPayMonth(e.target.value)}
                      className="w-full h-9 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-[var(--text-muted)]">
                      Tarifa especial (€/h)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder={`Estándar (${state.settings.rates.baseHourlyRate})`}
                      value={customHourlyRate}
                      onChange={(e) => setCustomHourlyRate(e.target.value)}
                      className="w-full h-9 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs text-[var(--text)] tabular-nums placeholder:text-[var(--text-dim)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-[var(--text-muted)]">
                      Importe fijo / plus (€)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="Ej. 170"
                      value={fixedPay}
                      onChange={(e) => setFixedPay(e.target.value)}
                      className="w-full h-9 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs text-[var(--text)] tabular-nums placeholder:text-[var(--text-dim)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs text-[var(--text-muted)]">
                  Notas (opcional)
                </label>
                <input
                  type="text"
                  placeholder="Uniforme, acceso, relevo..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full h-10 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-3 text-sm text-[var(--text)] placeholder:text-[var(--text-dim)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              {/* Opciones + previsualización en vivo */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--bg)] p-3">
                <div className="flex flex-wrap items-center gap-4">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--text)]">
                    <input
                      type="checkbox"
                      checked={isHoliday}
                      onChange={(e) => setIsHoliday(e.target.checked)}
                      className="h-4 w-4 rounded accent-[var(--accent)]"
                    />
                    Festivo / Domingo
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--text)]">
                    <input
                      type="checkbox"
                      checked={isExtra}
                      onChange={(e) => setIsExtra(e.target.checked)}
                      className="h-4 w-4 rounded accent-[var(--accent)]"
                    />
                    Horas extra
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 text-xs tabular-nums">
                  <span className="text-[var(--text-muted)]">
                    <strong className="text-[var(--text)]">{previewHours.totalHours}h</strong>
                  </span>
                  <span className="text-[11px] text-[var(--text-dim)]">
                    Base {formatEUR(previewPay.basePay)}
                    {previewPay.plusesTotal > 0 ? ` + Pluses ${formatEUR(previewPay.plusesTotal)}` : ''}
                  </span>
                  <span className="font-bold text-[var(--accent-text)]">
                    ~{formatEUR(previewPay.net)} neto
                  </span>
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-[var(--border)] bg-[var(--bg)]/60 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="px-4 h-9 rounded-[var(--radius-sm)] text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text)] transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-5 h-9 rounded-[var(--radius-sm)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-[var(--on-accent)] transition-colors cursor-pointer"
              >
                {editingId ? 'Guardar cambios' : 'Guardar turno'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
