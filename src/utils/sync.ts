import type { ShiftAppState } from '../types/shifts';
import { computeSummaryByMonth } from './format';
import {
  SYNC_SCHEMA_VERSION,
  assertSupportedSchemaVersion,
  decodePairingCodeAny,
  decryptRemoteJson,
  encodePairingCodeV2,
  serializeEncryptedJson,
  type DecodedPairingCode,
} from './syncCrypto';

export const SHIFTS_GIST_FILENAME = 'turnos_nominas.json';
const PAIR_PREFIX = 'SHIFTLOGPAIR:';

function sanitizeForGist(state: ShiftAppState): ShiftAppState & { schemaVersion: number } {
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
      aiApiKey: undefined,
    },
  };
}

/** El código v2 solo transfiere el Gist ID (nunca el token ni la frase). */
export function encodePairingCode(gistId: string): string {
  return encodePairingCodeV2(PAIR_PREFIX, gistId);
}

export function decodePairingCode(raw: string): DecodedPairingCode {
  return decodePairingCodeAny(raw);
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
      githubToken: local.settings.githubToken,
      gistId: local.settings.gistId || remote.settings.gistId,
      aiApiKey: local.settings.aiApiKey,
    },
  };
}

function ghHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token.trim()}`,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json',
  };
}

export interface GistSyncResult {
  ok: boolean;
  state?: ShiftAppState;
  gistId?: string;
  notInitialized?: boolean;
  legacyPlaintext?: boolean;
  error?: string;
}

export async function pushShiftsGist(
  token: string,
  gistId: string,
  state: ShiftAppState,
  passphrase: string
): Promise<GistSyncResult> {
  if (!token.trim()) return { ok: false, error: 'Introduce tu GitHub Token (permiso gist).' };
  if (!passphrase.trim()) {
    return { ok: false, error: 'Configura la frase de cifrado de sincronización en Ajustes.' };
  }
  const safe = sanitizeForGist({ ...state, settings: { ...state.settings, gistId } });

  let content: string;
  try {
    content = await serializeEncryptedJson(safe, passphrase);
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'No se pudo cifrar el contenido.',
    };
  }

  if (!gistId.trim()) {
    try {
      const res = await fetch('https://api.github.com/gists', {
        method: 'POST',
        headers: ghHeaders(token),
        body: JSON.stringify({
          description: 'Ecosistema Personal — Datos privados cifrados (Turnos, Tickets, Finanzas)',
          public: false,
          files: {
            [SHIFTS_GIST_FILENAME]: { content },
          },
        }),
      });
      if (!res.ok) return { ok: false, error: `Error GitHub (${res.status}).` };
      const data = (await res.json()) as { id?: string };
      if (!data.id) return { ok: false, error: 'GitHub no devolvió Gist ID.' };
      return { ok: true, gistId: data.id };
    } catch {
      return { ok: false, error: 'Sin conexión con GitHub.' };
    }
  }

  try {
    const res = await fetch(`https://api.github.com/gists/${gistId.trim()}`, {
      method: 'PATCH',
      headers: ghHeaders(token),
      body: JSON.stringify({
        files: {
          [SHIFTS_GIST_FILENAME]: { content },
        },
      }),
    });
    if (!res.ok) return { ok: false, error: `Error al guardar en Gist (${res.status}).` };
    return { ok: true, gistId: gistId.trim() };
  } catch {
    return { ok: false, error: 'Sin conexión con GitHub.' };
  }
}

export async function pullShiftsGist(
  token: string,
  gistId: string,
  passphrase: string
): Promise<GistSyncResult> {
  if (!token.trim() || !gistId.trim()) return { ok: false, error: 'Falta Token o Gist ID.' };
  let content = '';
  try {
    const res = await fetch(`https://api.github.com/gists/${gistId.trim()}`, {
      method: 'GET',
      headers: ghHeaders(token),
      cache: 'no-store',
    });
    if (!res.ok) return { ok: false, error: `Error al leer Gist (${res.status}).` };
    const data = (await res.json()) as { files?: Record<string, { content?: string }> };
    const fileObj = data.files?.[SHIFTS_GIST_FILENAME];
    if (!fileObj?.content) return { ok: true, notInitialized: true, gistId: gistId.trim() };
    content = fileObj.content;
  } catch {
    return { ok: false, error: 'Sin conexión con GitHub.' };
  }

  let remote: ShiftAppState;
  let legacyPlaintext = false;
  try {
    const parsed = await decryptRemoteJson<ShiftAppState>(content, passphrase);
    assertSupportedSchemaVersion(parsed.data);
    remote = parsed.data;
    legacyPlaintext = parsed.legacyPlaintext;
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'No se pudo descifrar el Gist.',
    };
  }
  if (!remote || !Array.isArray(remote.shifts)) {
    return { ok: false, error: 'Formato inválido en turnos_nominas.json.' };
  }
  return { ok: true, state: remote, gistId: gistId.trim(), legacyPlaintext };
}
