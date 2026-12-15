import React from 'react';
import {
  BarChart3,
  CalendarClock,
  Cloud,
  ExternalLink,
  FileSpreadsheet,
  Settings,
} from 'lucide-react';
import { ShiftProvider, useShifts } from './context/ShiftContext';
import type { ShiftTab } from './types/shifts';
import { ShiftsView } from './components/ShiftsView';
import { PayslipsView } from './components/PayslipsView';
import { SummaryView } from './components/SummaryView';
import { SettingsView } from './components/SettingsView';

const NAV_ITEMS: Array<{ id: ShiftTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'shifts', label: 'Turnos', icon: CalendarClock },
  { id: 'payslips', label: 'Nóminas IA', icon: FileSpreadsheet },
  { id: 'summary', label: 'Resumen', icon: BarChart3 },
  { id: 'settings', label: 'Ajustes', icon: Settings },
];

const AppShell: React.FC = () => {
  const { state, activeTab, setActiveTab, cloudStatus, clearDemoData } = useShifts();

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-60 md:flex-col md:justify-between border-r border-slate-800/80 bg-slate-950/90 p-4 sticky top-0 h-screen">
        <div className="space-y-6">
          <div className="flex items-center gap-2.5 px-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-indigo-600 font-black text-white shadow-lg shadow-sky-500/20">
              SL
            </div>
            <div>
              <p className="text-base font-bold leading-tight text-slate-100">ShiftLog</p>
              <p className="text-[11px] text-slate-400">Turnos y Nóminas IA</p>
            </div>
          </div>

          <nav className="space-y-1">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  onClick={() => setActiveTab(id)}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
                    active
                      ? 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                      : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {label}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-2 border-t border-slate-800/80 pt-3">
          <div className="flex items-center gap-2 px-2 text-xs text-slate-400">
            <Cloud
              className={`h-3.5 w-3.5 ${
                cloudStatus === 'synced'
                  ? 'text-emerald-400'
                  : cloudStatus === 'syncing'
                  ? 'text-sky-400 animate-pulse'
                  : cloudStatus === 'error'
                  ? 'text-rose-400'
                  : 'text-slate-500'
              }`}
            />
            <span>
              {cloudStatus === 'synced'
                ? 'Gist sincronizado'
                : cloudStatus === 'syncing'
                ? 'Sincronizando...'
                : cloudStatus === 'error'
                ? 'Error de sync'
                : 'Solo local'}
            </span>
          </div>
          <a
            href="https://dano913.github.io/cashlog/"
            target="_blank"
            rel="noreferrer"
            className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-xs font-medium text-slate-300 hover:border-slate-700 hover:text-slate-100"
          >
            <span>Abrir CashLog</span>
            <ExternalLink className="h-3.5 w-3.5 text-slate-500" />
          </a>
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="md:hidden sticky top-0 z-20 flex items-center justify-between border-b border-slate-800/80 bg-slate-950/95 px-4 py-3 backdrop-blur">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-sky-500 to-indigo-600 text-xs font-black text-white">
            SL
          </div>
          <div>
            <p className="text-sm font-bold leading-tight">ShiftLog</p>
            <p className="text-[10px] text-slate-400">Turnos y Nóminas IA</p>
          </div>
        </div>
        <a
          href="https://dano913.github.io/cashlog/"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-300"
        >
          CashLog
          <ExternalLink className="h-3 w-3" />
        </a>
      </header>

      {/* Main Content */}
      <main className="flex-1 px-4 py-5 pb-24 md:px-8 md:py-7 md:pb-8 max-w-6xl w-full mx-auto space-y-4">
        {state.hasDemoData && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/30 bg-amber-400/10 px-3.5 py-2 text-xs text-amber-200">
            <span>Estás viendo turnos y nómina de ejemplo.</span>
            <button
              onClick={clearDemoData}
              className="rounded-lg bg-amber-400/20 px-2.5 py-1 font-semibold text-amber-200 hover:bg-amber-400/30"
            >
              Limpiar demo
            </button>
          </div>
        )}

        {activeTab === 'shifts' && <ShiftsView />}
        {activeTab === 'payslips' && <PayslipsView />}
        {activeTab === 'summary' && <SummaryView />}
        {activeTab === 'settings' && <SettingsView />}
      </main>

      {/* Mobile Bottom Nav */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-20 grid grid-cols-4 border-t border-slate-800 bg-slate-950/95 px-2 py-1.5 backdrop-blur">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[11px] font-semibold ${
                active ? 'text-sky-400' : 'text-slate-400'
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
    <ShiftProvider>
      <AppShell />
    </ShiftProvider>
  );
}

export default App;
