import type { ShiftAppState } from '../types/shifts';
import { computeSummaryByMonth } from './format';

export const SHIFTS_GIST_FILENAME = 'turnos_nominas.json';
const PAIR_PREFIX = 'SHIFTLOGPAIR:';

function sanitizeForGist(state: ShiftAppState): ShiftAppState {
  return {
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

export function encodePairingCode(token: string, gistId: string): string {
  return `${PAIR_PREFIX}${btoa(JSON.stringify({ t: token.trim(), g: gistId.trim() }))}`;
}

export function decodePairingCode(raw: string): { token: string; gistId: string } {
  const trimmed = raw.trim();
  const prefixes = ['SHIFTLOGPAIR:', 'CASHLOGPAIR:', 'TICKETLOGPAIR:'];
  let b64 = '';
  for (const p of prefixes) {
    if (trimmed.startsWith(p)) {
      b64 = trimmed.slice(p.length);
      break;
    }
  }
  if (!b64) throw new Error('Pega un código SHIFTLOGPAIR:..., CASHLOGPAIR:... o TICKETLOGPAIR:...');
  const parsed = JSON.parse(atob(b64)) as { t?: string; g?: string };
  if (!parsed.t || !parsed.g) throw new Error('Código incompleto.');
  return { token: parsed.t, gistId: parsed.g };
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
  error?: string;
}

export async function pushShiftsGist(
  token: string,
  gistId: string,
  state: ShiftAppState
): Promise<GistSyncResult> {
  if (!token.trim()) return { ok: false, error: 'Introduce tu GitHub Token (permiso gist).' };
  const safe = sanitizeForGist({ ...state, settings: { ...state.settings, gistId } });

  if (!gistId.trim()) {
    try {
      const res = await fetch('https://api.github.com/gists', {
        method: 'POST',
        headers: ghHeaders(token),
        body: JSON.stringify({
          description: 'Ecosistema Personal — Datos privados sincronizados (Turnos, Tickets, Finanzas)',
          public: false,
          files: {
            [SHIFTS_GIST_FILENAME]: { content: JSON.stringify(safe, null, 2) },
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
          [SHIFTS_GIST_FILENAME]: { content: JSON.stringify(safe, null, 2) },
        },
      }),
    });
    if (!res.ok) return { ok: false, error: `Error al guardar en Gist (${res.status}).` };
    return { ok: true, gistId: gistId.trim() };
  } catch {
    return { ok: false, error: 'Sin conexión con GitHub.' };
  }
}

export async function pullShiftsGist(token: string, gistId: string): Promise<GistSyncResult> {
  if (!token.trim() || !gistId.trim()) return { ok: false, error: 'Falta Token o Gist ID.' };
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
    const remote = JSON.parse(fileObj.content) as ShiftAppState;
    if (!remote || !Array.isArray(remote.shifts)) {
      return { ok: false, error: 'Formato inválido en turnos_nominas.json.' };
    }
    return { ok: true, state: remote, gistId: gistId.trim() };
  } catch {
    return { ok: false, error: 'Sin conexión con GitHub.' };
  }
}
