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
import { createEmptyShiftState, createInitialShiftState, DEFAULT_RATES } from '../data/defaults';
import { computeSummaryByMonth, getShiftStartDate, toYearMonth, uid } from '../utils/format';
import { decodePairingCode, mergeShiftStates, pullShiftsGist, pushShiftsGist } from '../utils/sync';
import { SESSION_KEYS, readSessionValue, writeSessionValue } from '../utils/syncCrypto';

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
  importBackupJSON: (raw: string) => { ok: boolean; error?: string };
  syncNow: (overrideToken?: string, overrideGistId?: string) => Promise<{ ok: boolean; message: string }>;
  applyPairingCode: (rawCode: string) => Promise<{ ok: boolean; message: string }>;
}

const ShiftContext = createContext<ShiftContextValue | null>(null);

function applySessionSecrets(state: ShiftAppState): ShiftAppState {
  const sessionToken = readSessionValue(SESSION_KEYS.githubToken);
  const sessionAi = readSessionValue(AI_KEY_SESSION);
  const legacyToken = state.settings.githubToken?.trim();
  const legacyAi = state.settings.aiApiKey?.trim();
  const githubToken = sessionToken || legacyToken || undefined;
  const aiApiKey = sessionAi || legacyAi || undefined;
  if (githubToken && !sessionToken) writeSessionValue(SESSION_KEYS.githubToken, githubToken);
  if (aiApiKey && !sessionAi) writeSessionValue(AI_KEY_SESSION, aiApiKey);
  return { ...state, settings: { ...state.settings, githubToken, aiApiKey } };
}

function loadState(): ShiftAppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return applySessionSecrets(createInitialShiftState());
    const parsed = JSON.parse(raw) as Partial<ShiftAppState>;
    if (!parsed || !Array.isArray(parsed.shifts)) {
      return applySessionSecrets(createInitialShiftState());
    }
    const base = createEmptyShiftState();
    const parsedSettings = (parsed.settings ?? {}) as Partial<ShiftSettings>;
    const rates: HourlyRates = {
      ...DEFAULT_RATES,
      ...(parsedSettings.rates ?? {}),
    };
    const shifts = parsed.shifts;
    const payslips = Array.isArray(parsed.payslips) ? parsed.payslips : [];
    return applySessionSecrets({
      ...base,
      ...parsed,
      shifts,
      payslips,
      summaryByMonth: computeSummaryByMonth(shifts, payslips, rates),
      settings: {
        ...base.settings,
        ...parsedSettings,
        rates,
      },
    });
  } catch {
    return applySessionSecrets(createInitialShiftState());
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

  useEffect(() => {
    writeSessionValue(SESSION_KEYS.githubToken, state.settings.githubToken?.trim() ?? '');
    writeSessionValue(AI_KEY_SESSION, state.settings.aiApiKey?.trim() ?? '');
    try {
      const persisted = {
        ...state,
        settings: { ...state.settings, githubToken: undefined, aiApiKey: undefined },
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(persisted));
    } catch {
      // ignore quota errors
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

  const syncNow = useCallback(
    async (
      overrideToken?: string,
      overrideGistId?: string
    ): Promise<{ ok: boolean; message: string }> => {
      const cur = stateRef.current;
      const token = (overrideToken ?? cur.settings.githubToken ?? '').trim();
      const gistId = (overrideGistId ?? cur.settings.gistId ?? '').trim();

      const passphrase = readSessionValue(SESSION_KEYS.syncPassphrase).trim();
      if (!token) {
        return { ok: false, message: 'Introduce tu GitHub Token (permiso gist) en Ajustes.' };
      }
      if (!passphrase) {
        return {
          ok: false,
          message: 'Configura la frase de cifrado de sincronización en Ajustes (solo se guarda en esta pestaña).',
        };
      }

      setCloudStatus('syncing');
      setCloudMessage('Sincronizando con GitHub Gist...');

      if (gistId) {
        const pulled = await pullShiftsGist(token, gistId, passphrase);
        if (!pulled.ok) {
          setCloudStatus('error');
          setCloudMessage(pulled.error ?? 'Error al leer el Gist.');
          return { ok: false, message: pulled.error ?? 'Error al leer el Gist.' };
        }

        const merged = pulled.state
          ? mergeShiftStates(
              { ...cur, settings: { ...cur.settings, githubToken: token, gistId } },
              pulled.state
            )
          : { ...cur, settings: { ...cur.settings, githubToken: token, gistId } };

        const pushed = await pushShiftsGist(token, gistId, merged, passphrase);
        if (!pushed.ok) {
          setCloudStatus('error');
          setCloudMessage(pushed.error ?? 'Error al guardar en GitHub Gist.');
          return { ok: false, message: pushed.error ?? 'Error al guardar en GitHub Gist.' };
        }

        skipNextPushRef.current = true;
        setState(merged);
        setCloudStatus('synced');
        const syncMsg = pulled.legacyPlaintext
          ? 'Sincronizado y migrado a formato cifrado (turnos_nominas.json)'
          : 'Sincronizado con GitHub Gist (turnos_nominas.json, cifrado)';
        setCloudMessage(syncMsg);
        return { ok: true, message: pulled.legacyPlaintext ? 'Sincronizado y migrado a cifrado.' : 'Sincronizado correctamente.' };
      }

      const created = await pushShiftsGist(token, '', cur, passphrase);
      if (!created.ok || !created.gistId) {
        setCloudStatus('error');
        setCloudMessage(created.error ?? 'No se pudo crear el Gist.');
        return { ok: false, message: created.error ?? 'No se pudo crear el Gist.' };
      }

      skipNextPushRef.current = true;
      setState((prev) => ({
        ...prev,
        settings: { ...prev.settings, githubToken: token, gistId: created.gistId },
      }));
      setCloudStatus('synced');
      setCloudMessage('Gist privado creado y sincronizado');
      return { ok: true, message: 'Gist privado creado y sincronizado.' };
    },
    []
  );

  // Pull on mount if configured
  useEffect(() => {
    const { githubToken, gistId, autoCloudSync } = stateRef.current.settings;
    if (
      autoCloudSync &&
      githubToken &&
      gistId &&
      readSessionValue(SESSION_KEYS.syncPassphrase).trim()
    ) {
      void syncNow(githubToken, gistId);
    }
  }, [syncNow]);

  // Debounced auto-push on state changes
  useEffect(() => {
    const { githubToken, gistId, autoCloudSync } = state.settings;
    const passphrase = readSessionValue(SESSION_KEYS.syncPassphrase).trim();
    if (!autoCloudSync || !githubToken || !gistId || !passphrase) return;
    if (skipNextPushRef.current) {
      skipNextPushRef.current = false;
      return;
    }

    if (pushTimerRef.current) window.clearTimeout(pushTimerRef.current);
    pushTimerRef.current = window.setTimeout(() => {
      setCloudStatus('syncing');
      void pushShiftsGist(githubToken, gistId, stateRef.current, passphrase).then((res) => {
        if (res.ok) {
          setCloudStatus('synced');
          setCloudMessage('Guardado en GitHub Gist');
        } else {
          setCloudStatus('error');
          setCloudMessage(res.error ?? 'Error al sincronizar');
        }
      });
    }, 1500);

    return () => {
      if (pushTimerRef.current) window.clearTimeout(pushTimerRef.current);
    };
  }, [state.shifts, state.payslips, state.updatedAt, state.settings.autoCloudSync, state.settings.githubToken, state.settings.gistId]);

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
      new Notification('Leson · Aviso de prueba', {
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
    setState((prev) => createEmptyShiftState(prev.settings));
  }, []);

  const exportBackupJSON = useCallback(() => {
    const safe = {
      ...stateRef.current,
      settings: {
        ...stateRef.current.settings,
        githubToken: undefined,
        aiApiKey: undefined,
      },
    };
    return JSON.stringify(safe, null, 2);
  }, []);

  const importBackupJSON = useCallback((raw: string): { ok: boolean; error?: string } => {
    try {
      const parsed = JSON.parse(raw) as Partial<ShiftAppState>;
      if (!parsed || !Array.isArray(parsed.shifts)) {
        return { ok: false, error: 'El archivo no tiene formato ShiftLog válido.' };
      }
      setState((prev) => {
        const rates = { ...prev.settings.rates, ...(parsed.settings?.rates ?? {}) };
        const shifts = parsed.shifts ?? [];
        const payslips = Array.isArray(parsed.payslips) ? parsed.payslips : [];
        return {
          ...prev,
          hasDemoData: false,
          shifts,
          payslips,
          summaryByMonth: computeSummaryByMonth(shifts, payslips, rates),
          updatedAt: Date.now(),
          settings: { ...prev.settings, rates },
        };
      });
      return { ok: true };
    } catch {
      return { ok: false, error: 'JSON inválido.' };
    }
  }, []);

  const applyPairingCode = useCallback(
    async (rawCode: string): Promise<{ ok: boolean; message: string }> => {
      try {
        const decoded = decodePairingCode(rawCode);
        const patch: Partial<ShiftSettings> = {
          gistId: decoded.gistId,
          autoCloudSync: true,
        };
        if (decoded.legacyToken) patch.githubToken = decoded.legacyToken;
        updateSettings(patch);
        if (decoded.isLegacy) {
          return {
            ok: true,
            message:
              'Código antiguo: incluía tu token y se ha importado. Rota ese token y genera un código nuevo (solo Gist ID). Pulsa Sincronizar ahora.',
          };
        }
        return {
          ok: true,
          message:
            'Gist vinculado (solo Gist ID). Introduce tu token de GitHub y la frase de cifrado en este dispositivo y pulsa Sincronizar ahora.',
        };
      } catch (err) {
        return {
          ok: false,
          message: err instanceof Error ? err.message : 'Código de emparejamiento inválido.',
        };
      }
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
