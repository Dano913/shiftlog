import React, { Suspense, lazy } from 'react';
import {
  BarChart3,
  CalendarClock,
  Cloud,
  FileSpreadsheet,
  Moon,
  Settings,
  Sun,
} from 'lucide-react';
import { ShiftProvider, useShifts } from './context/ShiftContext';
import { ThemeProvider } from './context/ThemeContext';
import { useTheme } from './context/useTheme';
import type { ShiftTab } from './types/shifts';
import { ShiftsView } from './components/ShiftsView';

const PayslipsView = lazy(() =>
  import('./components/PayslipsView').then((m) => ({ default: m.PayslipsView }))
);
const SummaryView = lazy(() =>
  import('./components/SummaryView').then((m) => ({ default: m.SummaryView }))
);
const SettingsView = lazy(() =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView }))
);

const NAV_ITEMS: Array<{
  id: ShiftTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'shifts', label: 'Turnos', icon: CalendarClock },
  { id: 'payslips', label: 'Nóminas', icon: FileSpreadsheet },
  { id: 'summary', label: 'Resumen', icon: BarChart3 },
  { id: 'settings', label: 'Ajustes', icon: Settings },
];

const AppShell: React.FC = () => {
  const { state, activeTab, setActiveTab, cloudStatus, clearDemoData } = useShifts();
  const { theme, toggleTheme } = useTheme();

  const syncColor =
    cloudStatus === 'synced'
      ? 'var(--accent-text)'
      : cloudStatus === 'error'
      ? 'var(--danger)'
      : 'var(--text-dim)';

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)] flex flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-60 md:flex-col md:justify-between border-r border-[var(--border)] bg-[var(--surface)] p-4 sticky top-0 h-screen">
        <div className="space-y-6">
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src="./leson-globe-192.png?v=2"
                alt="Leson"
                className="h-9 w-9 rounded-[var(--radius-sm)] border border-[var(--border)] shrink-0"
              />
              <div className="min-w-0">
                <p className="text-base font-bold leading-tight text-[var(--text)] truncate">
                  Leson
                </p>
                <p className="text-[11px] text-[var(--text-dim)] truncate">Turnos y Nóminas</p>
              </div>
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              title={theme === 'dark' ? 'Cambiar a modo claro beige' : 'Cambiar a modo oscuro'}
              aria-label={theme === 'dark' ? 'Cambiar a modo claro beige' : 'Cambiar a modo oscuro'}
              className="w-8 h-8 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-2)] hover:bg-[var(--surface-3)] text-[var(--text-muted)] hover:text-[var(--text)] inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>

          <nav className="space-y-1" aria-label="Navegación principal">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  type="button"
                  key={id}
                  onClick={() => setActiveTab(id)}
                  className={`flex w-full items-center gap-3 rounded-[var(--radius)] px-3 py-2.5 text-sm font-semibold border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--active)] text-[var(--accent-text)] border-[var(--active-border)]'
                      : 'text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)] border-transparent'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {label}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="border-t border-[var(--border)] pt-3">
          <div className="flex items-center gap-2 px-2 text-xs text-[var(--text-muted)]">
            <Cloud className="h-3.5 w-3.5 shrink-0" style={{ color: syncColor }} />
            <span className="truncate">
              {cloudStatus === 'synced'
                ? 'Personal OS sincronizado'
                : cloudStatus === 'syncing'
                ? 'Sincronizando...'
                : cloudStatus === 'error'
                ? 'Error de sync'
                : 'Solo local'}
            </span>
          </div>
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="md:hidden sticky top-0 z-20 flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface)] px-4 py-2.5">
        <div className="flex items-center gap-2.5">
          <img
            src="./leson-globe-192.png?v=2"
            alt="Leson"
            className="h-8 w-8 rounded-[var(--radius-sm)] border border-[var(--border)]"
          />
          <div>
            <p className="text-sm font-bold leading-tight text-[var(--text)]">Leson</p>
            <p className="text-[10px] text-[var(--text-dim)]">Turnos y Nóminas</p>
          </div>
        </div>

        <button
          type="button"
          onClick={toggleTheme}
          title={theme === 'dark' ? 'Cambiar a modo claro beige' : 'Cambiar a modo oscuro'}
          aria-label={theme === 'dark' ? 'Cambiar a modo claro beige' : 'Cambiar a modo oscuro'}
          className="w-8 h-8 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-2)] hover:bg-[var(--surface-3)] text-[var(--text-muted)] hover:text-[var(--text)] inline-flex items-center justify-center transition-colors cursor-pointer"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
      </header>

      {/* Main Content */}
      <main className="flex-1 px-4 py-5 pb-24 md:px-8 md:py-7 md:pb-8 max-w-6xl w-full mx-auto space-y-4">
        {state.hasDemoData && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius)] border border-[var(--active-border)] bg-[var(--active)] px-3.5 py-2 text-xs text-[var(--accent-text)]">
            <span>Estás viendo turnos y nómina de ejemplo.</span>
            <button
              type="button"
              onClick={clearDemoData}
              className="rounded-[var(--radius-sm)] bg-[var(--surface)] border border-[var(--border)] px-2.5 py-1 font-semibold text-[var(--text)] hover:border-[var(--active-border)] transition-colors cursor-pointer"
            >
              Limpiar demo
            </button>
          </div>
        )}

        <Suspense
          fallback={
            <div className="py-16 text-center text-xs text-[var(--text-dim)]">Cargando...</div>
          }
        >
          {activeTab === 'shifts' && <ShiftsView />}
          {activeTab === 'payslips' && <PayslipsView />}
          {activeTab === 'summary' && <SummaryView />}
          {activeTab === 'settings' && <SettingsView />}
        </Suspense>
      </main>

      {/* Mobile Bottom Nav */}
      <nav
        aria-label="Navegación móvil"
        className="md:hidden fixed bottom-0 left-0 right-0 z-20 grid grid-cols-4 border-t border-[var(--border)] bg-[var(--surface)] px-2 py-1.5"
      >
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              type="button"
              key={id}
              onClick={() => setActiveTab(id)}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-[var(--radius-sm)] py-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                active
                  ? 'text-[var(--accent-text)] bg-[var(--active)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text)]'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};

export function App() {
  return (
    <ThemeProvider>
      <ShiftProvider>
        <AppShell />
      </ShiftProvider>
    </ThemeProvider>
  );
}

export default App;
