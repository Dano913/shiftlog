import type { ShiftAppState } from '../types/shifts';
import { computeSummaryByMonth } from './format';
import {
  SYNC_SCHEMA_VERSION,
  assertSupportedSchemaVersion,
  decryptRemoteJson,
  encryptPayload,
  syncApiGet,
  syncApiPut,
} from './syncCrypto';

export const SYNC_APP_ID = 'shifts';

function sanitizeForSync(state: ShiftAppState): ShiftAppState & { schemaVersion: number } {
  return {
    schemaVersion: SYNC_SCHEMA_VERSION,
    module: 'shifts',
    version: 1,
    updatedAt: state.updatedAt ?? Date.now(),
    hasDemoData: state.hasDemoData,
    deletedIds: state.deletedIds,
    shifts: state.shifts,
    payslips: state.payslips,
    summaryByMonth: computeSummaryByMonth(state.shifts, state.payslips, state.settings.rates),
    settings: {
      ...state.settings,
      githubToken: undefined,
      gistId: undefined,
      aiApiKey: undefined,
    },
  };
}

export function mergeShiftStates(local: ShiftAppState, remote: ShiftAppState): ShiftAppState {
  const preferLocal = (local.updatedAt ?? 0) >= (remote.updatedAt ?? 0);
  const deletedSet = new Set([...(remote.deletedIds ?? []), ...(local.deletedIds ?? [])]);
  const demoCleared = local.hasDemoData === false || remote.hasDemoData === false;

  function mergeById<T extends { id: string; isDemo?: boolean }>(lArr: T[], rArr: T[]): T[] {
    const map = new Map<string, T>();
    const first = preferLocal ? rArr : lArr;
    const second = preferLocal ? lArr : rArr;
    for (const it of first) {
      if (!it?.id || deletedSet.has(it.id) || (demoCleared && it.isDemo)) continue;
      map.set(it.id, it);
    }
    for (const it of second) {
      if (!it?.id || deletedSet.has(it.id) || (demoCleared && it.isDemo)) continue;
      map.set(it.id, it);
    }
    return Array.from(map.values());
  }

  const shifts = mergeById(local.shifts, remote.shifts).sort((a, b) =>
    `${b.date} ${b.startTime}`.localeCompare(`${a.date} ${a.startTime}`)
  );
  const payslips = mergeById(local.payslips, remote.payslips).sort((a, b) =>
    b.month.localeCompare(a.month)
  );
  const rates = preferLocal ? local.settings.rates : remote.settings.rates ?? local.settings.rates;

  return {
    module: 'shifts',
    version: 1,
    updatedAt: Math.max(local.updatedAt ?? 0, remote.updatedAt ?? 0, Date.now()),
    hasDemoData: !demoCleared,
    deletedIds: Array.from(deletedSet).slice(-500),
    shifts,
    payslips,
    summaryByMonth: computeSummaryByMonth(shifts, payslips, rates),
    settings: {
      ...remote.settings,
      ...local.settings,
      rates,
      githubToken: undefined,
      gistId: undefined,
      aiApiKey: local.settings.aiApiKey,
    },
  };
}

export interface SyncResult {
  ok: boolean;
  state?: ShiftAppState;
  version?: number;
  notInitialized?: boolean;
  legacyPlaintext?: boolean;
  conflict?: boolean;
  currentVersion?: number;
  error?: string;
}

export async function pushShiftsSync(
  token: string,
  state: ShiftAppState,
  passphrase: string,
  baseVersion?: number
): Promise<SyncResult> {
  if (!passphrase.trim()) {
    return { ok: false, error: 'Configura la frase de cifrado de sincronización en Ajustes.' };
  }
  const safe = sanitizeForSync(state);
  let payload: unknown;
  try {
    payload = await encryptPayload(safe, passphrase);
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'No se pudo cifrar el contenido.',
    };
  }
  const res = await syncApiPut(token, SYNC_APP_ID, SYNC_SCHEMA_VERSION, payload, baseVersion);
  if (!res.ok) {
    return {
      ok: false,
      conflict: res.conflict,
      currentVersion: res.currentVersion,
      error: res.error,
    };
  }
  return { ok: true, version: res.version };
}

export async function pullShiftsSync(
  token: string,
  passphrase: string
): Promise<SyncResult> {
  const res = await syncApiGet(token, SYNC_APP_ID);
  if (!res.ok) return { ok: false, error: res.error };
  if (res.notFound) return { ok: true, notInitialized: true, version: 0 };
  let remote: ShiftAppState;
  let legacyPlaintext = false;
  try {
    const parsed = await decryptRemoteJson<ShiftAppState>(
      JSON.stringify(res.payload),
      passphrase
    );
    assertSupportedSchemaVersion(parsed.data);
    remote = parsed.data;
    legacyPlaintext = parsed.legacyPlaintext;
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'No se pudo descifrar el contenido remoto.',
    };
  }
  if (!remote || !Array.isArray(remote.shifts)) {
    return { ok: false, error: 'Formato inválido en los datos de Turnos.' };
  }
  return {
    ok: true,
    state: remote,
    version: res.version,
    legacyPlaintext,
  };
}
