import React, { useState } from 'react';
import {
  Bell,
  ChevronDown,
  Cloud,
  Database,
  Download,
  KeyRound,
  Moon,
  RefreshCw,
  Settings,
  Sliders,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { useShifts } from '../context/ShiftContext';
import { useTheme } from '../context/useTheme';
import { SYNC_APP_ID } from '../utils/sync';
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
  const { theme, setTheme } = useTheme();

  const [aiKeyInput, setAiKeyInput] = useState(state.settings.aiApiKey ?? '');
  const [passphraseInput, setPassphraseInput] = useState(
    readSessionValue(SESSION_KEYS.syncPassphrase)
  );
  const [pairInput, setPairInput] = useState('');
  const [paired, setPaired] = useState(Boolean(readSessionValue(SESSION_KEYS.syncToken).trim()));
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);

  const handleSaveAIKey = () => {
    updateSettings({ aiApiKey: aiKeyInput.trim() || undefined });
    setStatusFeedback('Clave IA guardada solo en esta pestaña (se borra al cerrarla).');
  };

  const handlePassphraseChange = (value: string) => {
    setPassphraseInput(value);
    writeSessionValue(SESSION_KEYS.syncPassphrase, value.trim());
  };

  const handleSyncNow = async () => {
    const res = await syncNow();
    setStatusFeedback(res.message);
  };

  const handleApplyPair = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pairInput.trim()) return;
    const res = await applyPairingCode(pairInput.trim());
    setStatusFeedback(res.message);
    if (res.ok) {
      setPairInput('');
      setPaired(true);
    }
  };

  const handleDownloadBackup = async () => {
    const json = exportBackupJSON();
    const filename = `leson-backup-${new Date().toISOString().slice(0, 10)}.json`;
    const blob = new Blob([json], { type: 'application/json' });

    // En móvil (PWA / iOS / Android), ofrecer hoja nativa de compartir/guardar si está disponible
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        const file = new File([blob], filename, { type: 'application/json' });
        if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: filename });
          setStatusFeedback('Copia JSON lista para guardar o compartir.');
          return;
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        // Fallback a descarga directa
      }
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    setStatusFeedback('Copia JSON descargada correctamente.');
  };

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    const res = importBackupJSON(text);
    setStatusFeedback(
      res.ok
        ? `Datos cargados correctamente (${res.shiftsCount ?? 0} turnos · ${res.payslipsCount ?? 0} nóminas).`
        : (res.error ?? 'Error al importar.')
    );
  };

  return (
    <div className="space-y-4 max-w-3xl">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text)] flex items-center gap-2">
          <Settings className="h-5 w-5 text-[var(--accent-text)]" />
          Ajustes
        </h1>
        <p className="text-xs text-[var(--text-dim)] mt-0.5">
          Sincronización Personal OS, tarifas, avisos y copias de seguridad.
        </p>
      </div>

      {statusFeedback && (
        <div className="rounded-[var(--radius)] border border-[var(--active-border)] bg-[var(--active)] px-4 py-2.5 text-xs font-medium text-[var(--accent-text)] flex items-center justify-between gap-2">
          <span>{statusFeedback}</span>
          <button
            type="button"
            onClick={() => setStatusFeedback(null)}
            className="text-xs opacity-80 hover:opacity-100 cursor-pointer shrink-0"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* 1. Sincronización Personal OS (esquemática en 3 pasos) */}
      <section className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Cloud className="h-4 w-4 text-[var(--accent-text)]" />
            <h2 className="text-sm font-semibold text-[var(--text)]">
              Sincronización Personal OS
            </h2>
            <span className="text-[11px] text-[var(--text-dim)]">({SYNC_APP_ID})</span>
          </div>
          <span
            className={`text-[11px] font-semibold px-2 py-0.5 rounded-[var(--radius-sm)] border ${
              paired
                ? 'bg-[var(--active)] border-[var(--active-border)] text-[var(--accent-text)]'
                : 'bg-[var(--surface-2)] border-[var(--border)] text-[var(--text-dim)]'
            }`}
          >
            {paired ? 'Vinculado' : 'Sin vincular'}
          </span>
        </div>

        <div className="p-4 space-y-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-[var(--text)]">1. Dispositivo</label>
              <code className="text-[10px] text-[var(--text-dim)] truncate">
                pos sync pair --device &quot;...&quot; --scope shifts
              </code>
            </div>
            <form onSubmit={(e) => void handleApplyPair(e)} className="flex gap-2">
              <input
                type="password"
                value={pairInput}
                onChange={(e) => setPairInput(e.target.value)}
                placeholder={paired ? 'Nuevo código opcional' : 'Código XXXX-XXXX-XXXX'}
                className="flex-1 h-9 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-3 text-xs sm:text-sm text-[var(--text)] placeholder:text-[var(--text-dim)] focus:border-[var(--accent)] focus:outline-none"
              />
              <button
                type="submit"
                className="px-3.5 h-9 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-2)] hover:bg-[var(--surface-3)] text-xs font-semibold text-[var(--text)] transition-colors cursor-pointer shrink-0"
              >
                Emparejar
              </button>
            </form>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-[var(--text)]">
                2. Frase de cifrado (AES-GCM)
              </label>
              <span className="text-[10px] text-[var(--text-dim)]">Solo en esta pestaña</span>
            </div>
            <input
              type="password"
              value={passphraseInput}
              onChange={(e) => handlePassphraseChange(e.target.value)}
              placeholder="Frase compartida entre tus dispositivos"
              className="w-full h-9 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-3 text-xs sm:text-sm text-[var(--text)] placeholder:text-[var(--text-dim)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void handleSyncNow()}
              disabled={cloudStatus === 'syncing'}
              className="inline-flex items-center gap-1.5 h-9 rounded-[var(--radius-sm)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] px-4 text-xs font-semibold text-[var(--on-accent)] transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${cloudStatus === 'syncing' ? 'animate-spin' : ''}`}
              />
              Sincronizar ahora
            </button>
            {cloudMessage && <span className="text-xs text-[var(--text-muted)]">{cloudMessage}</span>}
          </div>
        </div>
      </section>

      {/* 2. Apariencia y Avisos */}
      <section className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4 space-y-4">
        <h2 className="text-sm font-semibold text-[var(--text)]">Preferencias</h2>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--text-muted)]">Apariencia</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setTheme('dark')}
                className={`h-9 rounded-[var(--radius-sm)] text-xs font-semibold border inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  theme === 'dark'
                    ? 'bg-[var(--active)] border-[var(--active-border)] text-[var(--accent-text)]'
                    : 'bg-[var(--bg)] border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
              >
                <Moon className="h-3.5 w-3.5" />
                Oscuro
              </button>
              <button
                type="button"
                onClick={() => setTheme('light')}
                className={`h-9 rounded-[var(--radius-sm)] text-xs font-semibold border inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  theme === 'light'
                    ? 'bg-[var(--active)] border-[var(--active-border)] text-[var(--accent-text)]'
                    : 'bg-[var(--bg)] border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
              >
                <Sun className="h-3.5 w-3.5" />
                Claro beige
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--text-muted)] flex items-center gap-1.5">
              <Bell className="h-3.5 w-3.5 text-[var(--accent-text)]" />
              Aviso por defecto
            </label>
            <div className="flex gap-2">
              <select
                value={state.settings.defaultReminderMinutes}
                onChange={(e) =>
                  updateSettings({ defaultReminderMinutes: Number(e.target.value) })
                }
                className="flex-1 h-9 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-3 text-xs text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
              >
                <option value={0}>Sin aviso</option>
                <option value={30}>30 min antes</option>
                <option value={60}>1 hora antes</option>
                <option value={120}>2 horas antes</option>
                <option value={720}>12 horas antes</option>
              </select>

              {notificationPermission !== 'granted' && notificationPermission !== 'unsupported' && (
                <button
                  type="button"
                  onClick={() => void requestNotificationPermission()}
                  className="px-3 h-9 rounded-[var(--radius-sm)] bg-[var(--active)] border border-[var(--active-border)] text-xs font-semibold text-[var(--accent-text)] cursor-pointer shrink-0"
                >
                  Permitir
                </button>
              )}
              {notificationPermission === 'granted' && (
                <button
                  type="button"
                  onClick={sendTestNotification}
                  className="px-3 h-9 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-2)] text-xs font-medium text-[var(--text)] cursor-pointer shrink-0"
                >
                  Probar
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 3. Tarifas estimadas para turnos */}
      <details className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] overflow-hidden group">
        <summary className="list-none px-4 py-3 flex items-center justify-between gap-2 text-sm font-semibold text-[var(--text)] hover:bg-[var(--surface-2)]/40 transition-colors cursor-pointer select-none">
          <span className="inline-flex items-center gap-2">
            <Sliders className="h-4 w-4 text-[var(--accent-text)]" />
            Tarifas estimadas de turnos
          </span>
          <ChevronDown className="h-4 w-4 text-[var(--text-dim)] transition-transform group-open:rotate-180" />
        </summary>
        <div className="p-4 pt-3 border-t border-[var(--border)] grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs text-[var(--text-muted)]">
              Hora base (€/h bruto)
            </label>
            <input
              type="number"
              step="0.05"
              value={state.settings.rates.baseHourlyRate}
              onChange={(e) => updateRates({ baseHourlyRate: Number(e.target.value) })}
              className="w-full h-9 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-3 text-sm text-[var(--text)] tabular-nums focus:border-[var(--accent)] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-[var(--text-muted)]">
              Plus nocturnidad (+€/h)
            </label>
            <input
              type="number"
              step="0.05"
              value={state.settings.rates.nightPlusHourly}
              onChange={(e) => updateRates({ nightPlusHourly: Number(e.target.value) })}
              className="w-full h-9 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-3 text-sm text-[var(--text)] tabular-nums focus:border-[var(--accent)] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-[var(--text-muted)]">
              Plus festivo (+€/h)
            </label>
            <input
              type="number"
              step="0.05"
              value={state.settings.rates.holidayPlusHourly}
              onChange={(e) => updateRates({ holidayPlusHourly: Number(e.target.value) })}
              className="w-full h-9 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-3 text-sm text-[var(--text)] tabular-nums focus:border-[var(--accent)] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-[var(--text-muted)]">
              Hora extra (€/h bruto)
            </label>
            <input
              type="number"
              step="0.05"
              value={state.settings.rates.extraHourlyRate}
              onChange={(e) => updateRates({ extraHourlyRate: Number(e.target.value) })}
              className="w-full h-9 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-3 text-sm text-[var(--text)] tabular-nums focus:border-[var(--accent)] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-[var(--text-muted)]">
              Ratio neto (ej. 0.85)
            </label>
            <input
              type="number"
              step="0.01"
              min="0.5"
              max="1"
              value={state.settings.rates.estimatedNetRatio}
              onChange={(e) => updateRates({ estimatedNetRatio: Number(e.target.value) })}
              className="w-full h-9 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-3 text-sm text-[var(--text)] tabular-nums focus:border-[var(--accent)] focus:outline-none"
            />
          </div>
        </div>
      </details>

      {/* 4. Clave IA opcional (plegada) */}
      <details className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] overflow-hidden group">
        <summary className="list-none px-4 py-3 flex items-center justify-between gap-2 text-sm font-semibold text-[var(--text)] hover:bg-[var(--surface-2)]/40 transition-colors cursor-pointer select-none">
          <span className="inline-flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-[var(--text-muted)]" />
            Clave IA opcional (solo si subes fotos)
          </span>
          <ChevronDown className="h-4 w-4 text-[var(--text-dim)] transition-transform group-open:rotate-180" />
        </summary>
        <div className="p-4 pt-3 border-t border-[var(--border)] space-y-2.5">
          <p className="text-xs text-[var(--text-muted)]">
            Los PDFs se analizan y auditan 100 % en local. Solo necesitas una clave (Groq, Gemini,
            OpenRouter u OpenAI) si quieres analizar fotos. Vive solo en esta pestaña.
          </p>
          <div className="flex gap-2">
            <input
              type="password"
              value={aiKeyInput}
              onChange={(e) => setAiKeyInput(e.target.value)}
              placeholder="gsk_... / AIza... / sk-..."
              className="flex-1 h-9 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-3 text-xs sm:text-sm text-[var(--text)] placeholder:text-[var(--text-dim)] focus:border-[var(--accent)] focus:outline-none"
            />
            <button
              type="button"
              onClick={handleSaveAIKey}
              className="px-3.5 h-9 rounded-[var(--radius-sm)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-[var(--on-accent)] cursor-pointer shrink-0"
            >
              Guardar
            </button>
          </div>
        </div>
      </details>

      {/* 5. Subir / descargar todos los datos (eventos + nóminas) */}
      <section className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--text)]">
            <Database className="h-4 w-4 text-[var(--accent-text)]" />
            Datos completos (eventos y nóminas)
          </span>
          <span className="text-[11px] text-[var(--text-dim)] tabular-nums">
            {state.shifts.length} turnos · {state.payslips.length} nóminas
          </span>
        </div>
        <div className="p-4 space-y-3">
          <p className="text-xs text-[var(--text-muted)]">
            Sube o descarga un archivo <code className="text-[var(--text)]">.json</code> con todos
            tus eventos/turnos, nóminas y tarifas de una sola vez. Si el archivo solo trae turnos,
            conserva tus nóminas ya guardadas.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 h-9 rounded-[var(--radius-sm)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] px-3.5 text-xs font-semibold text-[var(--on-accent)] transition-colors">
              <input
                type="file"
                accept=".json,application/json"
                onChange={(e) => void handleImportBackup(e)}
                className="sr-only"
              />
              <Upload className="h-3.5 w-3.5" />
              Subir todos los datos (.json)
            </label>
            <button
              type="button"
              onClick={handleDownloadBackup}
              className="inline-flex items-center gap-1.5 h-9 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] hover:border-[var(--active-border)] px-3.5 text-xs font-semibold text-[var(--text)] transition-colors cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 text-[var(--accent-text)]" />
              Descargar copia (.json)
            </button>
            {state.hasDemoData && (
              <button
                type="button"
                onClick={clearDemoData}
                className="inline-flex items-center gap-1.5 h-9 rounded-[var(--radius-sm)] border border-[var(--active-border)] bg-[var(--active)] px-3.5 text-xs font-semibold text-[var(--accent-text)] cursor-pointer"
              >
                Limpiar demo
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (window.confirm('¿Seguro que quieres borrar todos los turnos y nóminas locales?')) {
                  resetAllData();
                }
              }}
              className="inline-flex items-center gap-1.5 h-9 rounded-[var(--radius-sm)] border px-3 text-xs font-semibold cursor-pointer sm:ml-auto"
              style={{
                backgroundColor: 'var(--danger-bg)',
                borderColor: 'var(--danger-border)',
                color: 'var(--danger)',
              }}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Empezar de cero
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
