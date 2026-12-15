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
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useShifts } from '../context/ShiftContext';
import type { ShiftRecord, ShiftType } from '../types/shifts';
import { SHIFT_TYPE_META } from '../types/shifts';
import {
  calculateShiftHours,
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
  const [showForm, setShowForm] = useState(false);

  // Form state
  const [date, setDate] = useState(todayISO);
  const [type, setType] = useState<ShiftType>('manana');
  const [startTime, setStartTime] = useState('07:00');
  const [endTime, setEndTime] = useState('15:00');
  const [breakMinutes, setBreakMinutes] = useState(0);
  const [location, setLocation] = useState('');
  const [isHoliday, setIsHoliday] = useState(false);
  const [isExtra, setIsExtra] = useState(false);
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
    // Monday = 0 ... Sunday = 6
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

  const openNewShiftForm = (targetDate?: string) => {
    setEditingId(null);
    setDate(targetDate ?? (selectedMonth === todayISO.slice(0, 7) ? todayISO : `${selectedMonth}-01`));
    setType('manana');
    setStartTime('07:00');
    setEndTime('15:00');
    setBreakMinutes(0);
    setLocation('');
    setIsHoliday(false);
    setIsExtra(false);
    setReminderMinutesBefore(state.settings.defaultReminderMinutes ?? 60);
    setNotes('');
    setShowForm(true);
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
    setReminderMinutesBefore(sh.reminderMinutesBefore);
    setNotes(sh.notes ?? '');
    setShowForm(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      date,
      startTime,
      endTime,
      breakMinutes: Math.max(0, Number(breakMinutes) || 0),
      type,
      location: location.trim() || undefined,
      isHoliday,
      isExtra,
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
    setShowForm(false);
    setEditingId(null);
  };

  const previewHours = useMemo(
    () => calculateShiftHours(startTime, endTime, breakMinutes),
    [startTime, endTime, breakMinutes]
  );

  const previewPay = useMemo(
    () =>
      estimateShiftPay(
        {
          id: 'preview',
          date,
          startTime,
          endTime,
          breakMinutes,
          type,
          isHoliday,
          isExtra,
          reminderMinutesBefore,
        },
        state.settings.rates
      ),
    [date, startTime, endTime, breakMinutes, type, isHoliday, isExtra, reminderMinutesBefore, state.settings.rates]
  );

  const displayedShifts = selectedDay
    ? monthShifts.filter((s) => s.date === selectedDay)
    : monthShifts;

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

  return (
    <div className="space-y-5">
      {/* Header & Month selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-100">Mis Turnos</h1>
          <p className="text-xs text-slate-400">
            Programa los turnos que vayas cogiendo, recibe avisos y expórtalos a tu calendario.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-900/90 p-1">
            <button
              onClick={() => {
                setSelectedMonth(shiftMonth(selectedMonth, -1));
                setSelectedDay(null);
              }}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
              aria-label="Mes anterior"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="min-w-[120px] text-center text-sm font-semibold text-slate-100">
              {formatMonthLabel(selectedMonth)}
            </span>
            <button
              onClick={() => {
                setSelectedMonth(shiftMonth(selectedMonth, 1));
                setSelectedDay(null);
              }}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
              aria-label="Mes siguiente"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <button
            onClick={() => openNewShiftForm(selectedDay ?? undefined)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-3.5 py-2 text-sm font-semibold text-slate-950 shadow-lg shadow-sky-500/20 hover:bg-sky-400"
          >
            <Plus className="h-4 w-4" />
            Nuevo turno
          </button>
        </div>
      </div>

      {/* Next shift countdown + notification banner */}
      <div className="grid gap-3 md:grid-cols-3">
        <div className="md:col-span-2 rounded-2xl border border-sky-500/25 bg-gradient-to-br from-sky-500/15 via-slate-900/90 to-slate-900 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-sky-300">
                <BellRing className="h-3.5 w-3.5" />
                Próximo turno programado
              </div>
              {nextShift ? (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-lg font-bold text-slate-100">
                      {formatShortDateWithDay(nextShift.sh.date)} · {nextShift.sh.startTime}–
                      {nextShift.sh.endTime}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                        SHIFT_TYPE_META[nextShift.sh.type].badgeClass
                      }`}
                    >
                      {SHIFT_TYPE_META[nextShift.sh.type].label}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300">
                    Empieza{' '}
                    <span className="font-semibold text-sky-300">
                      {formatCountdown(nextShift.start)}
                    </span>
                    {nextShift.sh.location ? ` · ${nextShift.sh.location}` : ''}
                    {nextShift.sh.reminderMinutesBefore > 0
                      ? ` · Aviso ${nextShift.sh.reminderMinutesBefore} min antes`
                      : ''}
                  </p>
                </>
              ) : (
                <p className="text-sm text-slate-400">
                  No tienes turnos futuros programados. Pulsa «Nuevo turno» para añadir el próximo.
                </p>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {notificationPermission !== 'granted' && notificationPermission !== 'unsupported' && (
                <button
                  onClick={() => void requestNotificationPermission()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-400/15 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-400/25"
                >
                  <Bell className="h-3.5 w-3.5" />
                  Activar avisos
                </button>
              )}
              {notificationPermission === 'granted' && (
                <span className="inline-flex items-center gap-1 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-medium text-emerald-300">
                  <Bell className="h-3.5 w-3.5" />
                  Avisos activos
                </span>
              )}
              {monthShifts.length > 0 && (
                <button
                  onClick={() =>
                    downloadICSFile(monthShifts, `turnos-${selectedMonth}.ics`)
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                  title="Exporta todos los turnos del mes con alarmas nativas para Google Calendar / Apple Calendar"
                >
                  <Download className="h-3.5 w-3.5" />
                  Calendario (.ics)
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Month quick KPIs */}
        <div className="grid grid-cols-2 gap-2 rounded-2xl border border-slate-800 bg-slate-900/80 p-3.5">
          <div>
            <p className="text-[11px] text-slate-400">Turnos mes</p>
            <p className="text-xl font-bold text-slate-100">{monthTotals.count}</p>
            <p className="text-[11px] text-slate-400">{monthTotals.hours} h totales</p>
          </div>
          <div>
            <p className="text-[11px] text-slate-400">Neto estimado</p>
            <p className="text-xl font-bold text-emerald-400">{formatEUR(monthTotals.estNet)}</p>
            <p className="text-[11px] text-indigo-300">{monthTotals.night} h nocturnas</p>
          </div>
        </div>
      </div>

      {/* Add / Edit Shift Modal-like Drawer */}
      {showForm && (
        <form
          onSubmit={handleSave}
          className="rounded-2xl border border-sky-500/35 bg-slate-900 p-4 shadow-xl space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-100 flex items-center gap-2">
              <CalendarPlus className="h-4 w-4 text-sky-400" />
              {editingId ? 'Editar turno' : 'Programar nuevo turno'}
            </h2>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Shift type presets */}
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-400">
              Plantilla rápida de turno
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
                    className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? `${meta.badgeClass} ring-1 ring-white/20`
                        : 'border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                    }`}
                  >
                    {meta.label} ({meta.defaultStart}–{meta.defaultEnd})
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs text-slate-400">Fecha</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">Hora entrada</label>
              <input
                type="time"
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">Hora salida</label>
              <input
                type="time"
                required
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">Descanso no pagado (min)</label>
              <input
                type="number"
                min={0}
                max={240}
                value={breakMinutes}
                onChange={(e) => setBreakMinutes(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs text-slate-400">
                Puesto / Centro (opcional)
              </label>
              <input
                type="text"
                placeholder="Ej. Centro Norte, Sede Central..."
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">Aviso / Recordatorio</label>
              <select
                value={reminderMinutesBefore}
                onChange={(e) => setReminderMinutesBefore(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
              >
                {REMINDER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">Notas (opcional)</label>
              <input
                type="text"
                placeholder="Uniforme, acceso, relevo..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3">
            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-200">
                <input
                  type="checkbox"
                  checked={isHoliday}
                  onChange={(e) => setIsHoliday(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-600 bg-slate-900 accent-amber-400"
                />
                Festivo / Domingo
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-200">
                <input
                  type="checkbox"
                  checked={isExtra}
                  onChange={(e) => setIsExtra(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-600 bg-slate-900 accent-emerald-400"
                />
                Horas extra
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="text-slate-300">
                <strong className="text-slate-100">{previewHours.totalHours}h</strong> totales
              </span>
              {previewHours.nightHours > 0 && (
                <span className="inline-flex items-center gap-1 text-indigo-300">
                  <Moon className="h-3.5 w-3.5" />
                  {previewHours.nightHours}h noct.
                </span>
              )}
              <span className="text-emerald-400 font-semibold">
                ~{formatEUR(previewPay.net)} netos
              </span>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-xl bg-sky-500 px-5 py-2 text-xs font-bold text-slate-950 hover:bg-sky-400"
            >
              {editingId ? 'Guardar cambios' : 'Guardar turno'}
            </button>
          </div>
        </form>
      )}

      {/* Calendar + Shifts List */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Monthly Calendar */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-sm font-semibold text-slate-200 flex items-center gap-1.5">
              <Calendar className="h-4 w-4 text-sky-400" />
              Calendario
            </span>
            {selectedDay && (
              <button
                onClick={() => setSelectedDay(null)}
                className="text-xs font-medium text-sky-400 hover:text-sky-300"
              >
                Ver todo el mes
              </button>
            )}
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-slate-500 mb-1.5">
            {WEEKDAYS.map((w) => (
              <div key={w} className="py-1">
                {w}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {calendarCells.map((cell, idx) => {
              if (!cell.iso || !cell.day) {
                return <div key={`empty_${idx}`} className="h-11" />;
              }
              const dayShifts = shiftsByDay.get(cell.iso) ?? [];
              const isToday = cell.iso === todayISO;
              const isSelected = cell.iso === selectedDay;

              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => setSelectedDay(isSelected ? null : cell.iso)}
                  onDoubleClick={() => openNewShiftForm(cell.iso!)}
                  className={`relative flex h-11 flex-col items-center justify-center rounded-xl border text-xs transition ${
                    isSelected
                      ? 'border-sky-400 bg-sky-500/20 text-sky-200 font-bold'
                      : isToday
                      ? 'border-sky-500/40 bg-slate-800/80 text-slate-100 font-semibold'
                      : dayShifts.length > 0
                      ? 'border-slate-700/80 bg-slate-950/80 text-slate-200 hover:border-slate-600'
                      : 'border-transparent bg-slate-950/30 text-slate-400 hover:bg-slate-800/50'
                  }`}
                >
                  <span>{cell.day}</span>
                  {dayShifts.length > 0 && (
                    <div className="mt-0.5 flex items-center gap-0.5">
                      {dayShifts.slice(0, 3).map((sh) => (
                        <span
                          key={sh.id}
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: SHIFT_TYPE_META[sh.type].dotColor }}
                        />
                      ))}
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          {/* Legend */}
          <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-800 pt-3">
            {(Object.keys(SHIFT_TYPE_META) as ShiftType[]).map((k) => (
              <span key={k} className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: SHIFT_TYPE_META[k].dotColor }}
                />
                {SHIFT_TYPE_META[k].label}
              </span>
            ))}
          </div>
        </div>

        {/* Shifts list */}
        <div className="lg:col-span-7 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-200">
              {selectedDay
                ? `Turnos del ${formatShortDateWithDay(selectedDay)}`
                : `Turnos de ${formatMonthLabel(selectedMonth)} (${displayedShifts.length})`}
            </h2>
            {selectedDay && (
              <button
                onClick={() => openNewShiftForm(selectedDay)}
                className="inline-flex items-center gap-1 rounded-lg bg-sky-500/15 px-2.5 py-1 text-xs font-semibold text-sky-300 hover:bg-sky-500/25"
              >
                <Plus className="h-3.5 w-3.5" />
                Añadir en este día
              </button>
            )}
          </div>

          {displayedShifts.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 p-8 text-center">
              <Clock className="mx-auto h-8 w-8 text-slate-600 mb-2" />
              <p className="text-sm font-medium text-slate-300">
                No hay turnos registrados {selectedDay ? 'en este día' : 'en este mes'}.
              </p>
              <button
                onClick={() => openNewShiftForm(selectedDay ?? undefined)}
                className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-sky-500/15 border border-sky-500/30 px-3.5 py-2 text-xs font-semibold text-sky-300 hover:bg-sky-500/25"
              >
                <Plus className="h-3.5 w-3.5" />
                Programar turno
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {displayedShifts.map((sh) => {
                const meta = SHIFT_TYPE_META[sh.type];
                const h = calculateShiftHours(sh.startTime, sh.endTime, sh.breakMinutes);
                const est = estimateShiftPay(sh, state.settings.rates);

                return (
                  <div
                    key={sh.id}
                    className="rounded-2xl border border-slate-800 bg-slate-900/80 p-3.5 transition hover:border-slate-700"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-slate-100">
                            {formatShortDateWithDay(sh.date)}
                          </span>
                          <span className="text-sm font-semibold text-sky-300">
                            {sh.startTime} – {sh.endTime}
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
                          {sh.isHoliday && (
                            <span className="rounded-full border border-amber-400/30 bg-amber-400/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                              Festivo
                            </span>
                          )}
                          {sh.isExtra && (
                            <span className="rounded-full border border-emerald-400/30 bg-emerald-400/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                              Extra
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5 text-slate-500" />
                            {h.totalHours}h
                          </span>
                          {h.nightHours > 0 && (
                            <span className="inline-flex items-center gap-1 text-indigo-300">
                              <Moon className="h-3.5 w-3.5" />
                              {h.nightHours}h noct.
                            </span>
                          )}
                          {sh.location && (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="h-3.5 w-3.5 text-slate-500" />
                              {sh.location}
                            </span>
                          )}
                          {sh.reminderMinutesBefore > 0 && (
                            <span className="inline-flex items-center gap-1 text-sky-400">
                              <Bell className="h-3.5 w-3.5" />
                              -{sh.reminderMinutesBefore >= 60 ? `${sh.reminderMinutesBefore / 60}h` : `${sh.reminderMinutesBefore}m`}
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                            <Sparkles className="h-3.5 w-3.5" />
                            ~{formatEUR(est.net)} netos
                          </span>
                        </div>

                        {sh.notes && (
                          <p className="text-xs text-slate-400 italic">{sh.notes}</p>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => downloadICSFile([sh], `turno-${sh.date}.ics`)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-sky-300"
                          title="Añadir este turno a tu calendario (.ics con alarma)"
                        >
                          <Download className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => openEditShift(sh)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
                          title="Editar turno"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => deleteShift(sh.id)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400"
                          title="Eliminar turno"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
