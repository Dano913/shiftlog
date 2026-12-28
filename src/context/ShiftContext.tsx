import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type {
  HourlyRates,
  PayslipRecord,
  ShiftAppState,
  ShiftRecord,
  ShiftSettings,
  ShiftTab,
} from '../types/shifts';
import { SHIFT_TYPE_META } from '../types/shifts';
import { createEmptyShiftState, DEFAULT_RATES } from '../data/defaults';
import { computeSummaryByMonth, getShiftStartDate, toYearMonth, uid } from '../utils/format';
import {
  clearPersistedState,
  loadPersistedState,
  requestPersistentStorage,
  savePersistedState,
} from '../utils/persistence';
import { mergeShiftStates, pullShiftsSync, pushShiftsSync } from '../utils/sync';
import { SESSION_KEYS, pairSyncDevice, readSessionValue, writeSessionValue } from '../utils/syncCrypto';

const STORAGE_KEY = 'shiftlog_app_v1';
const NOTIFIED_KEY = 'shiftlog_notified_v1';
const AI_KEY_SESSION = 'pos_leson_ai_key';

export type CloudSyncStatus = 'idle' | 'syncing' | 'synced' | 'error';

interface ShiftContextValue {
  state: ShiftAppState;
  activeTab: ShiftTab;
  setActiveTab: (t: ShiftTab) => void;
  selectedMonth: string;
  setSelectedMonth: (ym: string) => void;
  cloudStatus: CloudSyncStatus;
  cloudMessage: string | null;
  notificationPermission: NotificationPermission | 'unsupported';
  requestNotificationPermission: () => Promise<NotificationPermission | 'unsupported'>;
  sendTestNotification: () => void;
  addShift: (shift: Omit<ShiftRecord, 'id'>) => void;
  updateShift: (shift: ShiftRecord) => void;
  deleteShift: (id: string) => void;
  addPayslip: (payslip: Omit<PayslipRecord, 'id'>) => void;
  updatePayslip: (payslip: PayslipRecord) => void;
  deletePayslip: (id: string) => void;
  updateSettings: (patch: Partial<ShiftSettings>) => void;
  updateRates: (patch: Partial<HourlyRates>) => void;
  clearDemoData: () => void;
  resetAllData: () => void;
  exportBackupJSON: () => string;
  importBackupJSON: (
    raw: string
  ) => { ok: boolean; error?: string; shiftsCount?: number; payslipsCount?: number };
  syncNow: () => Promise<{ ok: boolean; message: string }>;
  applyPairingCode: (rawCode: string) => Promise<{ ok: boolean; message: string }>;
}

const ShiftContext = createContext<ShiftContextValue | null>(null);

function applySessionSecrets(state: ShiftAppState): ShiftAppState {
  const sessionAi = readSessionValue(AI_KEY_SESSION);
  const legacyAi = state.settings.aiApiKey?.trim();
  const aiApiKey = sessionAi || legacyAi || undefined;
  if (aiApiKey && !sessionAi) writeSessionValue(AI_KEY_SESSION, aiApiKey);
  return {
    ...state,
    settings: {
      ...state.settings,
      githubToken: undefined,
      gistId: undefined,
      aiApiKey,
    },
  };
}

function sanitizePersistedState(parsed: Partial<ShiftAppState>): ShiftAppState {
  const base = createEmptyShiftState();
  const parsedSettings = (parsed.settings ?? {}) as Partial<ShiftSettings>;
  const rates: HourlyRates = {
    ...DEFAULT_RATES,
    ...(parsedSettings.rates ?? {}),
  };
  const shifts = (Array.isArray(parsed.shifts) ? parsed.shifts : []).filter((s) => !s.isDemo);
  const payslips = (Array.isArray(parsed.payslips) ? parsed.payslips : []).filter((p) => !p.isDemo);
  return {
    ...base,
    ...parsed,
    module: 'shifts',
    hasDemoData: false,
    shifts,
    payslips,
    summaryByMonth: computeSummaryByMonth(shifts, payslips, rates),
    settings: {
      ...base.settings,
      ...parsedSettings,
      rates,
      githubToken: undefined,
      gistId: undefined,
      aiApiKey: undefined,
    },
  };
}

function writeLocalStorageSafe(state: ShiftAppState): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitizePersistedState(state)));
    return true;
  } catch {
    return false;
  }
}

function loadState(): ShiftAppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return applySessionSecrets(createEmptyShiftState());
    const parsed = JSON.parse(raw) as Partial<ShiftAppState>;
    if (!parsed || !Array.isArray(parsed.shifts)) {
      return applySessionSecrets(createEmptyShiftState());
    }
    return applySessionSecrets(sanitizePersistedState(parsed));
  } catch {
    return applySessionSecrets(createEmptyShiftState());
  }
}

function getNotifiedSet(): Set<string> {
  try {
    const raw = localStorage.getItem(NOTIFIED_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw) as string[];
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

function saveNotifiedSet(set: Set<string>): void {
  try {
    localStorage.setItem(NOTIFIED_KEY, JSON.stringify(Array.from(set).slice(-200)));
  } catch {
    // ignore
  }
}

export const ShiftProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<ShiftAppState>(() => loadState());
  const [activeTab, setActiveTab] = useState<ShiftTab>('shifts');
  const [selectedMonth, setSelectedMonth] = useState<string>(() => toYearMonth());
  const [cloudStatus, setCloudStatus] = useState<CloudSyncStatus>('idle');
  const [cloudMessage, setCloudMessage] = useState<string | null>(null);
  const [notificationPermission, setNotificationPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() => (typeof Notification === 'undefined' ? 'unsupported' : Notification.permission));

  const stateRef = useRef(state);
  stateRef.current = state;
  const skipNextPushRef = useRef(false);
  const pushTimerRef = useRef<number | null>(null);
  const syncVersionRef = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    if (stateRef.current.shifts.length === 0 && stateRef.current.payslips.length === 0) {
      void loadPersistedState<ShiftAppState>().then((backup) => {
        if (!active || !backup) return;
        const clean = sanitizePersistedState(backup);
        if (clean.shifts.length === 0 && clean.payslips.length === 0) return;
        if (stateRef.current.shifts.length > 0 || stateRef.current.payslips.length > 0) return;
        const restored = applySessionSecrets(clean);
        skipNextPushRef.current = true;
        setState(restored);
        writeLocalStorageSafe(restored);
      });
    }
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    writeSessionValue(AI_KEY_SESSION, state.settings.aiApiKey?.trim() ?? '');
    const persisted = sanitizePersistedState(state);
    writeLocalStorageSafe(persisted);
    void savePersistedState(persisted);
    if (persisted.shifts.length > 0 || persisted.payslips.length > 0) {
      void requestPersistentStorage();
    }
  }, [state]);

  const mutate = useCallback((updater: (prev: ShiftAppState) => ShiftAppState) => {
    setState((prev) => {
      const next = updater(prev);
      return {
        ...next,
        updatedAt: Date.now(),
        summaryByMonth: computeSummaryByMonth(next.shifts, next.payslips, next.settings.rates),
      };
    });
  }, []);

  const syncNow = useCallback(async (): Promise<{ ok: boolean; message: string }> => {
    const cur = stateRef.current;
    const token = readSessionValue(SESSION_KEYS.syncToken).trim();
    const passphrase = readSessionValue(SESSION_KEYS.syncPassphrase).trim();
    if (!token) {
      const msg = 'Empareja este dispositivo en Ajustes con un código de un solo uso.';
      setCloudStatus('error');
      setCloudMessage(msg);
      return { ok: false, message: msg };
    }
    if (!passphrase) {
      const msg = 'Configura la frase de cifrado de sincronización en Ajustes (solo se guarda en esta pestaña).';
      setCloudStatus('error');
      setCloudMessage(msg);
      return { ok: false, message: msg };
    }

    setCloudStatus('syncing');
    setCloudMessage('Sincronizando con Personal OS...');

    const pulled = await pullShiftsSync(token, passphrase);
    if (!pulled.ok) {
      setCloudStatus('error');
      const msg = pulled.error ?? 'Error al leer los datos remotos.';
      setCloudMessage(msg);
      return { ok: false, message: msg };
    }

    const merged = pulled.state ? mergeShiftStates(cur, pulled.state) : cur;
    const baseVersion = pulled.notInitialized ? 0 : pulled.version ?? 0;
    const pushed = await pushShiftsSync(token, merged, passphrase, baseVersion);
    if (!pushed.ok) {
      setCloudStatus('error');
      const msg = pushed.error ?? 'Error al guardar en el servicio de sincronización.';
      setCloudMessage(msg);
      return { ok: false, message: msg };
    }

    skipNextPushRef.current = true;
    syncVersionRef.current = pushed.version ?? null;
    setState(merged);
    setCloudStatus('synced');
    const migrated = Boolean(pulled.legacyPlaintext);
    setCloudMessage(
      migrated
        ? 'Sincronizado y cifrado en Personal OS'
        : 'Sincronizado con Personal OS (turnos)'
    );
    return { ok: true, message: migrated ? 'Sincronizado y migrado a cifrado.' : 'Sincronizado correctamente.' };
  }, []);

  // Pull on mount if configured
  useEffect(() => {
    const { autoCloudSync } = stateRef.current.settings;
    if (
      autoCloudSync &&
      readSessionValue(SESSION_KEYS.syncToken).trim() &&
      readSessionValue(SESSION_KEYS.syncPassphrase).trim()
    ) {
      void syncNow();
    }
  }, [syncNow]);

  // Debounced auto-push on state changes
  useEffect(() => {
    const { autoCloudSync } = state.settings;
    const token = readSessionValue(SESSION_KEYS.syncToken).trim();
    const passphrase = readSessionValue(SESSION_KEYS.syncPassphrase).trim();
    if (!autoCloudSync || !token || !passphrase) return;
    if (skipNextPushRef.current) {
      skipNextPushRef.current = false;
      return;
    }

    if (pushTimerRef.current) window.clearTimeout(pushTimerRef.current);
    pushTimerRef.current = window.setTimeout(() => {
      setCloudStatus('syncing');
      void pushShiftsSync(token, stateRef.current, passphrase, syncVersionRef.current ?? 0).then((res) => {
        if (res.ok) {
          syncVersionRef.current = res.version ?? syncVersionRef.current;
          setCloudStatus('synced');
          setCloudMessage('Guardado en Personal OS');
        } else {
          setCloudStatus('error');
          setCloudMessage(res.error ?? 'Error al sincronizar');
        }
      });
    }, 1500);

    return () => {
      if (pushTimerRef.current) window.clearTimeout(pushTimerRef.current);
    };
  }, [state.shifts, state.payslips, state.updatedAt, state.settings.autoCloudSync]);

  // Browser notification scheduler (checks every 60s for upcoming shifts inside reminder window)
  useEffect(() => {
    if (typeof Notification === 'undefined') return;
    if (!state.settings.notificationsEnabled || Notification.permission !== 'granted') return;

    const checkReminders = () => {
      const now = Date.now();
      const notified = getNotifiedSet();
      let changed = false;

      for (const sh of stateRef.current.shifts) {
        if (!sh.reminderMinutesBefore || sh.reminderMinutesBefore <= 0) continue;
        const start = getShiftStartDate(sh).getTime();
        const diffMin = (start - now) / 60000;
        const key = `${sh.id}_${sh.date}_${sh.startTime}_${sh.reminderMinutesBefore}`;

        if (diffMin > -5 && diffMin <= sh.reminderMinutesBefore && !notified.has(key)) {
          const meta = SHIFT_TYPE_META[sh.type];
          const whenText =
            diffMin <= 1 ? 'empieza ahora' : `empieza en ${Math.round(diffMin)} min`;
          try {
            new Notification(`Turno ${meta.label} (${sh.startTime}–${sh.endTime})`, {
              body: `${sh.location ? `${sh.location} · ` : ''}Tu turno ${whenText}.`,
              tag: key,
            });
            notified.add(key);
            changed = true;
          } catch {
            // ignore notification errors on restricted environments
          }
        }
      }

      if (changed) saveNotifiedSet(notified);
    };

    checkReminders();
    const id = window.setInterval(checkReminders, 60_000);
    return () => window.clearInterval(id);
  }, [state.shifts, state.settings.notificationsEnabled, notificationPermission]);

  const requestNotificationPermission = useCallback(async () => {
    if (typeof Notification === 'undefined') {
      setNotificationPermission('unsupported');
      return 'unsupported' as const;
    }
    const perm = await Notification.requestPermission();
    setNotificationPermission(perm);
    if (perm === 'granted') {
      mutate((prev) => ({
        ...prev,
        settings: { ...prev.settings, notificationsEnabled: true },
      }));
    }
    return perm;
  }, [mutate]);

  const sendTestNotification = useCallback(() => {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    try {
      new Notification('Sentry · Aviso de prueba', {
        body: 'Las notificaciones de turnos están activas en este dispositivo.',
      });
    } catch {
      // ignore
    }
  }, []);

  const addShift = useCallback(
    (shift: Omit<ShiftRecord, 'id'>) => {
      const record: ShiftRecord = { ...shift, id: uid('sh'), isDemo: false };
      mutate((prev) => ({
        ...prev,
        shifts: [record, ...prev.shifts].sort((a, b) =>
          `${b.date} ${b.startTime}`.localeCompare(`${a.date} ${a.startTime}`)
        ),
      }));
    },
    [mutate]
  );

  const updateShift = useCallback(
    (shift: ShiftRecord) => {
      mutate((prev) => ({
        ...prev,
        shifts: prev.shifts
          .map((s) => (s.id === shift.id ? { ...shift, isDemo: false } : s))
          .sort((a, b) => `${b.date} ${b.startTime}`.localeCompare(`${a.date} ${a.startTime}`)),
      }));
    },
    [mutate]
  );

  const deleteShift = useCallback(
    (id: string) => {
      mutate((prev) => ({
        ...prev,
        shifts: prev.shifts.filter((s) => s.id !== id),
        deletedIds: [...(prev.deletedIds ?? []), id].slice(-500),
      }));
    },
    [mutate]
  );

  const addPayslip = useCallback(
    (payslip: Omit<PayslipRecord, 'id'>) => {
      const record: PayslipRecord = { ...payslip, id: uid('pay'), isDemo: false };
      mutate((prev) => ({
        ...prev,
        payslips: [record, ...prev.payslips].sort((a, b) => b.month.localeCompare(a.month)),
      }));
    },
    [mutate]
  );

  const updatePayslip = useCallback(
    (payslip: PayslipRecord) => {
      mutate((prev) => ({
        ...prev,
        payslips: prev.payslips
          .map((p) => (p.id === payslip.id ? { ...payslip, isDemo: false } : p))
          .sort((a, b) => b.month.localeCompare(a.month)),
      }));
    },
    [mutate]
  );

  const deletePayslip = useCallback(
    (id: string) => {
      mutate((prev) => ({
        ...prev,
        payslips: prev.payslips.filter((p) => p.id !== id),
        deletedIds: [...(prev.deletedIds ?? []), id].slice(-500),
      }));
    },
    [mutate]
  );

  const updateSettings = useCallback(
    (patch: Partial<ShiftSettings>) => {
      mutate((prev) => ({
        ...prev,
        settings: { ...prev.settings, ...patch },
      }));
    },
    [mutate]
  );

  const updateRates = useCallback(
    (patch: Partial<HourlyRates>) => {
      mutate((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          rates: { ...prev.settings.rates, ...patch },
        },
      }));
    },
    [mutate]
  );

  const clearDemoData = useCallback(() => {
    mutate((prev) => ({
      ...prev,
      hasDemoData: false,
      shifts: prev.shifts.filter((s) => !s.isDemo),
      payslips: prev.payslips.filter((p) => !p.isDemo),
    }));
  }, [mutate]);

  const resetAllData = useCallback(() => {
    const empty = createEmptyShiftState(stateRef.current.settings);
    setState(empty);
    writeLocalStorageSafe(empty);
    void clearPersistedState();
  }, []);

  const exportBackupJSON = useCallback(() => {
    const safe = {
      ...stateRef.current,
      settings: {
        ...stateRef.current.settings,
        githubToken: undefined,
        gistId: undefined,
        aiApiKey: undefined,
      },
    };
    return JSON.stringify(safe, null, 2);
  }, []);

  const importBackupJSON = useCallback(
    (
      raw: string
    ): { ok: boolean; error?: string; shiftsCount?: number; payslipsCount?: number } => {
      try {
        const parsed = JSON.parse(raw) as Partial<ShiftAppState>;
        if (!parsed || (!Array.isArray(parsed.shifts) && !Array.isArray(parsed.payslips))) {
          return { ok: false, error: 'El archivo no tiene formato Sentry válido.' };
        }
        const incomingShifts = (Array.isArray(parsed.shifts) ? parsed.shifts : []).filter(
          (s) => !s.isDemo
        );
        const incomingPayslips = (Array.isArray(parsed.payslips) ? parsed.payslips : []).filter(
          (p) => !p.isDemo
        );
        const prev = stateRef.current;
        const rates = { ...prev.settings.rates, ...(parsed.settings?.rates ?? {}) };
        const paidByMonth = {
          ...(prev.settings.paidByMonth ?? {}),
          ...(parsed.settings?.paidByMonth ?? {}),
        };
        const shifts = incomingShifts.length > 0 ? incomingShifts : prev.shifts.filter((s) => !s.isDemo);
        const payslips =
          incomingPayslips.length > 0 ? incomingPayslips : prev.payslips.filter((p) => !p.isDemo);
        const nextState: ShiftAppState = {
          ...prev,
          hasDemoData: false,
          shifts,
          payslips,
          summaryByMonth: computeSummaryByMonth(shifts, payslips, rates),
          updatedAt: Date.now(),
          settings: { ...prev.settings, rates, paidByMonth },
        };
        const persisted = sanitizePersistedState(nextState);
        writeLocalStorageSafe(persisted);
        void savePersistedState(persisted);
        void requestPersistentStorage();
        setState(nextState);
        return {
          ok: true,
          shiftsCount: shifts.length,
          payslipsCount: payslips.length,
        };
      } catch {
        return { ok: false, error: 'JSON inválido.' };
      }
    },
    []
  );

  const applyPairingCode = useCallback(
    async (rawCode: string): Promise<{ ok: boolean; message: string }> => {
      const paired = await pairSyncDevice(rawCode);
      if (!paired.ok || !paired.token) {
        return { ok: false, message: paired.error ?? 'No se pudo emparejar el dispositivo.' };
      }
      writeSessionValue(SESSION_KEYS.syncToken, paired.token);
      updateSettings({ autoCloudSync: true });
      const scopes = paired.scopes?.length ? paired.scopes.join(', ') : 'sin alcances';
      return {
        ok: true,
        message: `Dispositivo emparejado (${scopes}). Configura la frase de cifrado y pulsa Sincronizar ahora.`,
      };
    },
    [updateSettings]
  );

  return (
    <ShiftContext.Provider
      value={{
        state,
        activeTab,
        setActiveTab,
        selectedMonth,
        setSelectedMonth,
        cloudStatus,
        cloudMessage,
        notificationPermission,
        requestNotificationPermission,
        sendTestNotification,
        addShift,
        updateShift,
        deleteShift,
        addPayslip,
        updatePayslip,
        deletePayslip,
        updateSettings,
        updateRates,
        clearDemoData,
        resetAllData,
        exportBackupJSON,
        importBackupJSON,
        syncNow,
        applyPairingCode,
      }}
    >
      {children}
    </ShiftContext.Provider>
  );
};

export function useShifts(): ShiftContextValue {
  const ctx = useContext(ShiftContext);
  if (!ctx) throw new Error('useShifts must be used inside ShiftProvider');
  return ctx;
}
