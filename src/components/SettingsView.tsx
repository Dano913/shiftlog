import React, { useState } from 'react';
import {
  Bell,
  Check,
  Cloud,
  Copy,
  Download,
  KeyRound,
  Link2,
  RefreshCw,
  Sliders,
  Trash2,
  Upload,
} from 'lucide-react';
import { useShifts } from '../context/ShiftContext';
import { encodePairingCode, SHIFTS_GIST_FILENAME } from '../utils/sync';
import { SESSION_KEYS, readSessionValue, writeSessionValue } from '../utils/syncCrypto';

export const SettingsView: React.FC = () => {
  const {
    state,
    cloudStatus,
    cloudMessage,
    notificationPermission,
    requestNotificationPermission,
    sendTestNotification,
    updateSettings,
    updateRates,
    clearDemoData,
    resetAllData,
    exportBackupJSON,
    importBackupJSON,
    syncNow,
    applyPairingCode,
  } = useShifts();

  const [aiKeyInput, setAiKeyInput] = useState(state.settings.aiApiKey ?? '');
  const [tokenInput, setTokenInput] = useState(state.settings.githubToken ?? '');
  const [gistInput, setGistInput] = useState(state.settings.gistId ?? '');
  const [passphraseInput, setPassphraseInput] = useState(
    readSessionValue(SESSION_KEYS.syncPassphrase)
  );
  const [pairInput, setPairInput] = useState('');
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);
  const [copiedPair, setCopiedPair] = useState(false);

  const handleSaveAIKey = () => {
    updateSettings({ aiApiKey: aiKeyInput.trim() || undefined });
    setStatusFeedback('Clave IA guardada solo en esta pestaña (se borra al cerrarla; no va al Gist).');
  };

  const handlePassphraseChange = (value: string) => {
    setPassphraseInput(value);
    writeSessionValue(SESSION_KEYS.syncPassphrase, value.trim());
  };

  const handleConnectGist = async () => {
    updateSettings({
      githubToken: tokenInput.trim() || undefined,
      gistId: gistInput.trim() || undefined,
    });
    const res = await syncNow(tokenInput.trim(), gistInput.trim());
    setStatusFeedback(res.message);
  };

  const handleApplyPair = async () => {
    if (!pairInput.trim()) return;
    const res = await applyPairingCode(pairInput.trim());
    setStatusFeedback(res.message);
    if (res.ok) setPairInput('');
  };

  const handleCopyPair = () => {
    if (!state.settings.gistId) return;
    const code = encodePairingCode(state.settings.gistId);
    void navigator.clipboard?.writeText(code);
    setCopiedPair(true);
    setTimeout(() => setCopiedPair(false), 2000);
  };

  const handleDownloadBackup = () => {
    const json = exportBackupJSON();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `shiftlog-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    const res = importBackupJSON(text);
    setStatusFeedback(res.ok ? 'Copia restaurada correctamente.' : res.error ?? 'Error al importar.');
  };

  return (
    <div className="space-y-5 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-100">Ajustes</h1>
        <p className="text-xs text-slate-400">
          Configura tu clave IA para nóminas, tarifas por hora, avisos y sincronización con tu Gist compartido.
        </p>
      </div>

      {statusFeedback && (
        <div className="rounded-xl border border-sky-500/35 bg-sky-500/10 px-4 py-2.5 text-xs font-medium text-sky-200">
          {statusFeedback}
        </div>
      )}

      {/* 1. AI API Key */}
      <section className="rounded-2xl border border-sky-500/30 bg-slate-900/90 p-5 space-y-3">
        <div className="flex items-center gap-2">
          <KeyRound className="h-5 w-5 text-sky-400" />
          <h2 className="text-base font-bold text-slate-100">Clave IA para analizar nóminas</h2>
        </div>
        <p className="text-xs text-slate-400">
          Pega tu clave de <strong>Groq</strong> (<code>gsk_...</code>, gratis),{' '}
          <strong>Google Gemini</strong> (<code>AIza...</code> / <code>AQ....</code>),{' '}
          <strong>OpenRouter</strong> (<code>sk-or-...</code>) u <strong>OpenAI</strong> (<code>sk-...</code>).
          Se guarda solo en esta pestaña (sessionStorage), nunca en localStorage ni en el Gist. Por defecto las nóminas PDF se leen en local; la IA solo interviene si la activas al analizar.
        </p>
        <div className="flex flex-wrap gap-2">
          <input
            type="password"
            value={aiKeyInput}
            onChange={(e) => setAiKeyInput(e.target.value)}
            placeholder="gsk_... / AIza... / sk-..."
            className="flex-1 min-w-[220px] rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
          />
          <button
            onClick={handleSaveAIKey}
            className="rounded-xl bg-sky-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-sky-400"
          >
            Guardar clave
          </button>
        </div>
      </section>

      {/* 2. Hourly rates */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Sliders className="h-5 w-5 text-emerald-400" />
          <h2 className="text-base font-bold text-slate-100">Tarifas estimadas para turnos</h2>
        </div>
        <p className="text-xs text-slate-400">
          Se usan para estimar cuánto ganarás con los turnos programados antes de recibir la nómina real.
        </p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs text-slate-400">Hora base (€/h bruto)</label>
            <input
              type="number"
              step="0.05"
              value={state.settings.rates.baseHourlyRate}
              onChange={(e) => updateRates({ baseHourlyRate: Number(e.target.value) })}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">Plus nocturnidad (+€/h)</label>
            <input
              type="number"
              step="0.05"
              value={state.settings.rates.nightPlusHourly}
              onChange={(e) => updateRates({ nightPlusHourly: Number(e.target.value) })}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">Plus festivo (+€/h)</label>
            <input
              type="number"
              step="0.05"
              value={state.settings.rates.holidayPlusHourly}
              onChange={(e) => updateRates({ holidayPlusHourly: Number(e.target.value) })}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">Hora extra (€/h bruto)</label>
            <input
              type="number"
              step="0.05"
              value={state.settings.rates.extraHourlyRate}
              onChange={(e) => updateRates({ extraHourlyRate: Number(e.target.value) })}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">% Neto estimado (0.82 = 82%)</label>
            <input
              type="number"
              step="0.01"
              min="0.5"
              max="1"
              value={state.settings.rates.estimatedNetRatio}
              onChange={(e) => updateRates({ estimatedNetRatio: Number(e.target.value) })}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
            />
          </div>
        </div>
      </section>

      {/* 3. Notifications */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Bell className="h-5 w-5 text-amber-300" />
          <h2 className="text-base font-bold text-slate-100">Avisos de turnos</h2>
        </div>
        <p className="text-xs text-slate-400">
          Estado del navegador:{' '}
          <strong className="text-slate-200">{notificationPermission}</strong>. Para alarmas garantizadas incluso con el navegador cerrado, usa el botón «Calendario (.ics)» en Mis Turnos.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {notificationPermission !== 'granted' && notificationPermission !== 'unsupported' && (
            <button
              onClick={() => void requestNotificationPermission()}
              className="rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-300"
            >
              Permitir notificaciones
            </button>
          )}
          {notificationPermission === 'granted' && (
            <button
              onClick={sendTestNotification}
              className="rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25"
            >
              Enviar aviso de prueba
            </button>
          )}
          <select
            value={state.settings.defaultReminderMinutes}
            onChange={(e) => updateSettings({ defaultReminderMinutes: Number(e.target.value) })}
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200"
          >
            <option value={0}>Por defecto: Sin aviso</option>
            <option value={30}>Por defecto: 30 min antes</option>
            <option value={60}>Por defecto: 1 hora antes</option>
            <option value={120}>Por defecto: 2 horas antes</option>
            <option value={720}>Por defecto: 12 horas antes</option>
          </select>
        </div>
      </section>

      {/* 4. GitHub Gist Sync */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Cloud className="h-5 w-5 text-sky-400" />
            <h2 className="text-base font-bold text-slate-100">
              Sincronización compartida (GitHub Gist)
            </h2>
          </div>
          <span className="text-xs text-slate-400">
            Archivo: <code>{SHIFTS_GIST_FILENAME}</code>
          </span>
        </div>

        <p className="text-xs text-slate-400">
          Usa el mismo Gist privado que <strong>Velt</strong> y <strong>Cesto</strong> con la misma <strong>frase de cifrado</strong> (los datos se guardan cifrados AES-GCM). El token de GitHub y la frase se introducen en cada dispositivo y no se comparten en el código de emparejamiento.
        </p>

        <div>
          <label className="mb-1 block text-xs text-slate-400">
            Frase de cifrado compartida (misma en Leson, Cesto y Velt; solo en esta pestaña)
          </label>
          <input
            type="password"
            value={passphraseInput}
            onChange={(e) => handlePassphraseChange(e.target.value)}
            placeholder="Frase de cifrado del sync (no se guarda en disco)"
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
          />
          <p className="mt-1 text-[11px] text-slate-500">
            Obligatoria para leer/escribir el Gist. Si la pierdes, no podrás descifrar los datos remotos; guarda una copia en Vaultwarden.
          </p>
        </div>

        {/* 1-step pairing */}
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-2">
          <label className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
            <Link2 className="h-3.5 w-3.5 text-sky-400" />
            Emparejar Gist (código v2: solo transfiere el Gist ID, nunca el token)
          </label>
          <div className="flex flex-wrap gap-2">
            <input
              type="password"
              value={pairInput}
              onChange={(e) => setPairInput(e.target.value)}
              placeholder="CASHLOGPAIR:... / TICKETLOGPAIR:... / SHIFTLOGPAIR:..."
              className="flex-1 min-w-[200px] rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100"
            />
            <button
              onClick={() => void handleApplyPair()}
              className="rounded-xl bg-sky-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-sky-400"
            >
              Conectar
            </button>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs text-slate-400">GitHub Token (permiso gist; solo en esta pestaña)</label>
            <input
              type="password"
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder="ghp_..."
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">Gist ID (vacío para crear uno)</label>
            <input
              type="text"
              value={gistInput}
              onChange={(e) => setGistInput(e.target.value)}
              placeholder="ID del Gist compartido"
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => void handleConnectGist()}
            disabled={cloudStatus === 'syncing'}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${cloudStatus === 'syncing' ? 'animate-spin' : ''}`} />
            Sincronizar ahora
          </button>

          {state.settings.gistId && (
            <button
              onClick={handleCopyPair}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
            >
              {copiedPair ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedPair ? 'Código copiado' : 'Copiar código de emparejamiento'}
            </button>
          )}

          {cloudMessage && <span className="text-xs text-slate-400">{cloudMessage}</span>}
        </div>
      </section>

      {/* 5. Backup & Data */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5 space-y-3">
        <h2 className="text-base font-bold text-slate-100">Copia de seguridad y datos</h2>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={handleDownloadBackup}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
          >
            <Download className="h-3.5 w-3.5" />
            Exportar JSON
          </button>
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700">
            <input
              type="file"
              accept="application/json"
              onChange={(e) => void handleImportBackup(e)}
              className="sr-only"
            />
            <Upload className="h-3.5 w-3.5" />
            Importar JSON
          </label>
          {state.hasDemoData && (
            <button
              onClick={clearDemoData}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-400/10 px-3.5 py-2 text-xs font-semibold text-amber-300 hover:bg-amber-400/20"
            >
              Limpiar datos demo
            </button>
          )}
          <button
            onClick={() => {
              if (window.confirm('¿Seguro que quieres borrar todos los turnos y nóminas locales?')) {
                resetAllData();
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/20"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Empezar de cero
          </button>
        </div>
      </section>
    </div>
  );
};
