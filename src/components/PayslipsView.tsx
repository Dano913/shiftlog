import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Edit3,
  FileText,
  KeyRound,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useShifts } from '../context/ShiftContext';
import type {
  PayslipConcept,
  PayslipConceptCategory,
  PayslipRecord,
} from '../types/shifts';
import { CONCEPT_CATEGORY_META } from '../types/shifts';
import { formatEUR, formatMonthLabel, toISODate, uid } from '../utils/format';
import { analyzePayslipDocument } from '../utils/payslipAI';

interface DraftForm {
  editingId: string | null;
  employer: string;
  month: string;
  date: string;
  grossSalary: number;
  netSalary: number;
  irpfAmount: number;
  irpfPercent: number;
  socialSecurityAmount: number;
  totalHours: number;
  nightHours: number;
  holidayHours: number;
  extraHours: number;
  concepts: PayslipConcept[];
  aiSummary: string;
  notes: string;
  usedModel?: string;
}

function emptyDraft(): DraftForm {
  const today = toISODate();
  return {
    editingId: null,
    employer: '',
    month: today.slice(0, 7),
    date: today,
    grossSalary: 0,
    netSalary: 0,
    irpfAmount: 0,
    irpfPercent: 0,
    socialSecurityAmount: 0,
    totalHours: 160,
    nightHours: 0,
    holidayHours: 0,
    extraHours: 0,
    concepts: [],
    aiSummary: '',
    notes: '',
  };
}

export const PayslipsView: React.FC = () => {
  const { state, setActiveTab, addPayslip, updatePayslip, deletePayslip } = useShifts();
  const hasApiKey = Boolean(state.settings.aiApiKey?.trim());
  const [useAI, setUseAI] = useState(false);

  const [draft, setDraft] = useState<DraftForm | null>(null);
  const [rawText, setRawText] = useState('');
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [progressMsg, setProgressMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [warningMsg, setWarningMsg] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(state.payslips[0]?.id ?? null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await runAnalysis({ file });
  };

  const handleAnalyzeText = async () => {
    if (!rawText.trim()) return;
    await runAnalysis({ rawText });
  };

  const runAnalysis = async (input: { file?: File; rawText?: string }) => {
    setAnalyzing(true);
    setErrorMsg(null);
    setWarningMsg(null);
    setProgressMsg('Preparando nómina...');

    try {
      const { draft: parsed, warning } = await analyzePayslipDocument({
        file: input.file,
        rawText: input.rawText,
        aiApiKey: useAI ? state.settings.aiApiKey : undefined,
        onProgress: (m) => setProgressMsg(m),
      });
      if (warning) setWarningMsg(warning);
      setDraft({
        editingId: null,
        employer: parsed.employer,
        month: parsed.month,
        date: parsed.date,
        grossSalary: parsed.grossSalary,
        netSalary: parsed.netSalary,
        irpfAmount: parsed.irpfAmount,
        irpfPercent: parsed.irpfPercent,
        socialSecurityAmount: parsed.socialSecurityAmount,
        totalHours: parsed.totalHours,
        nightHours: parsed.nightHours,
        holidayHours: parsed.holidayHours,
        extraHours: parsed.extraHours,
        concepts: parsed.concepts,
        aiSummary: parsed.aiSummary,
        notes: '',
        usedModel: parsed.usedModel,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error analizando la nómina.');
    } finally {
      setAnalyzing(false);
      setProgressMsg('');
    }
  };

  const openEditPayslip = (p: PayslipRecord) => {
    setDraft({
      editingId: p.id,
      employer: p.employer,
      month: p.month,
      date: p.date,
      grossSalary: p.grossSalary,
      netSalary: p.netSalary,
      irpfAmount: p.irpfAmount,
      irpfPercent: p.irpfPercent,
      socialSecurityAmount: p.socialSecurityAmount,
      totalHours: p.totalHours,
      nightHours: p.nightHours,
      holidayHours: p.holidayHours,
      extraHours: p.extraHours,
      concepts: p.concepts,
      aiSummary: p.aiSummary ?? '',
      notes: p.notes ?? '',
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSaveDraft = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;

    const payload = {
      employer: draft.employer.trim() || 'Mi Empresa',
      month: draft.month,
      date: draft.date,
      grossSalary: Number(draft.grossSalary) || 0,
      netSalary: Number(draft.netSalary) || 0,
      irpfAmount: Number(draft.irpfAmount) || 0,
      irpfPercent: Number(draft.irpfPercent) || 0,
      socialSecurityAmount: Number(draft.socialSecurityAmount) || 0,
      totalHours: Number(draft.totalHours) || 0,
      nightHours: Number(draft.nightHours) || 0,
      holidayHours: Number(draft.holidayHours) || 0,
      extraHours: Number(draft.extraHours) || 0,
      concepts: draft.concepts,
      aiSummary: draft.aiSummary.trim() || undefined,
      notes: draft.notes.trim() || undefined,
    };

    if (draft.editingId) {
      updatePayslip({ id: draft.editingId, ...payload });
    } else {
      addPayslip(payload);
    }
    setDraft(null);
    setRawText('');
    setShowPasteBox(false);
  };

  const updateConcept = (id: string, patch: Partial<PayslipConcept>) => {
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            concepts: prev.concepts.map((c) => (c.id === id ? { ...c, ...patch } : c)),
          }
        : null
    );
  };

  const addConcept = () => {
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            concepts: [
              ...prev.concepts,
              {
                id: uid('con'),
                label: 'Nuevo concepto',
                category: 'complemento',
                hours: null,
                rate: null,
                amount: 0,
              },
            ],
          }
        : null
    );
  };

  const removeConcept = (id: string) => {
    setDraft((prev) =>
      prev ? { ...prev, concepts: prev.concepts.filter((c) => c.id !== id) } : null
    );
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-100">Nóminas con IA</h1>
        <p className="text-xs text-slate-400">
          Sube tu nómina mensual en PDF o foto para desglosar horas, pluses, IRPF, Seguridad Social y tu precio real por hora.
        </p>
      </div>

      {/* API Key notice */}
      {!hasApiKey && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/35 bg-amber-400/10 p-4">
          <div className="flex items-start gap-2.5">
            <KeyRound className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" />
            <div>
              <p className="text-sm font-semibold text-amber-200">
                Configura tu clave IA para el desglose automático completo
              </p>
              <p className="text-xs text-amber-200/80">
                Acepta Groq (gsk_*), Gemini (AIza* / AQ.*), OpenRouter u OpenAI. Sin clave solo funcionará la extracción básica de texto en PDF.
              </p>
            </div>
          </div>
          <button
            onClick={() => setActiveTab('settings')}
            className="rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-300"
          >
            Configurar clave IA
          </button>
        </div>
      )}

      {/* Upload Box */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5 space-y-4">
        {hasApiKey && (
          <label className="flex items-start gap-2.5 rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={useAI}
              onChange={(e) => setUseAI(e.target.checked)}
              className="mt-0.5 accent-sky-500"
            />
            <span>
              Usar IA para analizar esta nómina (opcional). Al activarlo, el PDF/imagen se envía al proveedor externo configurado. Sin marcar, se usa solo el lector local de PDF.
            </span>
          </label>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="group flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-sky-500/35 bg-sky-500/5 p-6 text-center transition hover:border-sky-400 hover:bg-sky-500/10">
            <input
              type="file"
              accept="application/pdf,image/*"
              onChange={(e) => void handleFileChange(e)}
              disabled={analyzing}
              className="sr-only"
            />
            <Upload className="h-7 w-7 text-sky-400 mb-2 group-hover:scale-105 transition" />
            <span className="text-sm font-bold text-slate-100">
              Subir nómina (PDF o Foto)
            </span>
            <span className="mt-1 text-xs text-slate-400">
              {hasApiKey && useAI
                ? 'Se analizará con IA (se envía la nómina al proveedor configurado)'
                : 'Lector local de PDF por defecto · Activa IA abajo para fotos/desglose completo'}
            </span>
          </label>

          <div className="flex flex-col justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-950/60 p-4">
            <div>
              <p className="text-sm font-semibold text-slate-200">Otras opciones</p>
              <p className="mt-1 text-xs text-slate-400">
                También puedes pegar el texto copiado de tu nómina o introducir una manualmente.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setShowPasteBox((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
              >
                <FileText className="h-3.5 w-3.5" />
                Pegar texto de nómina
              </button>
              <button
                type="button"
                onClick={() => setDraft(emptyDraft())}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" />
                Añadir manual
              </button>
            </div>
          </div>
        </div>

        {showPasteBox && (
          <div className="space-y-2">
            <textarea
              rows={5}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="Pega aquí el texto de tu nómina..."
              className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
            />
            <div className="flex justify-end">
              <button
                type="button"
                disabled={analyzing || !rawText.trim()}
                onClick={() => void handleAnalyzeText()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-4 py-2 text-xs font-bold text-slate-950 disabled:opacity-50 hover:bg-sky-400"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Analizar texto
              </button>
            </div>
          </div>
        )}

        {analyzing && (
          <div className="flex items-center gap-2.5 rounded-xl border border-sky-500/30 bg-sky-500/10 p-3 text-xs font-medium text-sky-200">
            <Loader2 className="h-4 w-4 animate-spin text-sky-400" />
            {progressMsg || 'Analizando nómina...'}
          </div>
        )}

        {errorMsg && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <span>{errorMsg}</span>
          </div>
        )}

        {warningMsg && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-400/35 bg-amber-400/10 p-3 text-xs text-amber-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
            <span>{warningMsg}</span>
          </div>
        )}
      </div>

      {/* Editable Draft Workbench */}
      {draft && (
        <form
          onSubmit={handleSaveDraft}
          className="rounded-2xl border border-sky-500/40 bg-slate-900 p-5 shadow-xl space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-100 flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-sky-400" />
                {draft.editingId ? 'Editar nómina guardada' : 'Revisar desglose de nómina'}
              </h2>
              {draft.usedModel && (
                <p className="text-[11px] text-sky-300/80">
                  Analizado con IA ({draft.usedModel}) · Puedes ajustar cualquier cifra antes de guardar.
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setDraft(null)}
              className="rounded-lg border border-slate-700 px-3 py-1 text-xs text-slate-300 hover:bg-slate-800"
            >
              Descartar
            </button>
          </div>

          {draft.aiSummary && (
            <div className="rounded-xl border border-sky-500/25 bg-sky-500/10 p-3 text-xs text-sky-100">
              <strong className="text-sky-300">Resumen IA:</strong> {draft.aiSummary}
            </div>
          )}

          {/* Live effective €/hour metrics */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
              <p className="text-[11px] text-slate-400">€/hora neta real</p>
              <p className="text-lg font-bold text-emerald-400">
                {draft.totalHours > 0
                  ? `${(draft.netSalary / draft.totalHours).toFixed(2)} €/h`
                  : '—'}
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
              <p className="text-[11px] text-slate-400">€/hora bruta</p>
              <p className="text-lg font-bold text-sky-300">
                {draft.totalHours > 0
                  ? `${(draft.grossSalary / draft.totalHours).toFixed(2)} €/h`
                  : '—'}
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
              <p className="text-[11px] text-slate-400">Impuestos + SS</p>
              <p className="text-lg font-bold text-rose-400">
                {formatEUR(draft.irpfAmount + draft.socialSecurityAmount)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
              <p className="text-[11px] text-slate-400">% neto sobre bruto</p>
              <p className="text-lg font-bold text-slate-100">
                {draft.grossSalary > 0
                  ? `${((draft.netSalary / draft.grossSalary) * 100).toFixed(1)}%`
                  : '—'}
              </p>
            </div>
          </div>

          {/* Main fields */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs text-slate-400">Empresa</label>
              <input
                type="text"
                value={draft.employer}
                onChange={(e) => setDraft({ ...draft, employer: e.target.value })}
                placeholder="Nombre de la empresa"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">Mes de nómina</label>
              <input
                type="month"
                required
                value={draft.month}
                onChange={(e) => setDraft({ ...draft, month: e.target.value })}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">Bruto (€)</label>
              <input
                type="number"
                step="0.01"
                value={draft.grossSalary}
                onChange={(e) => setDraft({ ...draft, grossSalary: Number(e.target.value) })}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">Neto a percibir (€)</label>
              <input
                type="number"
                step="0.01"
                value={draft.netSalary}
                onChange={(e) => setDraft({ ...draft, netSalary: Number(e.target.value) })}
                className="w-full rounded-xl border border-emerald-500/40 bg-slate-950 px-3 py-2 text-sm font-semibold text-emerald-300"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">IRPF (€)</label>
              <input
                type="number"
                step="0.01"
                value={draft.irpfAmount}
                onChange={(e) => setDraft({ ...draft, irpfAmount: Number(e.target.value) })}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">IRPF (%)</label>
              <input
                type="number"
                step="0.01"
                value={draft.irpfPercent}
                onChange={(e) => setDraft({ ...draft, irpfPercent: Number(e.target.value) })}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">Seguridad Social (€)</label>
              <input
                type="number"
                step="0.01"
                value={draft.socialSecurityAmount}
                onChange={(e) =>
                  setDraft({ ...draft, socialSecurityAmount: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">Horas totales</label>
              <input
                type="number"
                step="0.5"
                value={draft.totalHours}
                onChange={(e) => setDraft({ ...draft, totalHours: Number(e.target.value) })}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">Horas nocturnas</label>
              <input
                type="number"
                step="0.5"
                value={draft.nightHours}
                onChange={(e) => setDraft({ ...draft, nightHours: Number(e.target.value) })}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">Horas festivas</label>
              <input
                type="number"
                step="0.5"
                value={draft.holidayHours}
                onChange={(e) => setDraft({ ...draft, holidayHours: Number(e.target.value) })}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">Horas extra</label>
              <input
                type="number"
                step="0.5"
                value={draft.extraHours}
                onChange={(e) => setDraft({ ...draft, extraHours: Number(e.target.value) })}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">Fecha emisión</label>
              <input
                type="date"
                value={draft.date}
                onChange={(e) => setDraft({ ...draft, date: e.target.value })}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
              />
            </div>
          </div>

          {/* Concepts breakdown */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Conceptos desglosados ({draft.concepts.length})
              </h3>
              <button
                type="button"
                onClick={addConcept}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:bg-slate-700"
              >
                <Plus className="h-3.5 w-3.5" />
                Añadir concepto
              </button>
            </div>

            {draft.concepts.length > 0 && (
              <div className="space-y-2">
                {draft.concepts.map((c) => (
                  <div
                    key={c.id}
                    className="grid gap-2 rounded-xl border border-slate-800 bg-slate-950/60 p-2.5 sm:grid-cols-12 items-center"
                  >
                    <input
                      type="text"
                      value={c.label}
                      onChange={(e) => updateConcept(c.id, { label: e.target.value })}
                      className="sm:col-span-4 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100"
                      placeholder="Concepto"
                    />
                    <select
                      value={c.category}
                      onChange={(e) =>
                        updateConcept(c.id, {
                          category: e.target.value as PayslipConceptCategory,
                        })
                      }
                      className="sm:col-span-3 rounded-lg border border-slate-800 bg-slate-900 px-2 py-1.5 text-xs text-slate-200"
                    >
                      {(Object.keys(CONCEPT_CATEGORY_META) as PayslipConceptCategory[]).map(
                        (cat) => (
                          <option key={cat} value={cat}>
                            {CONCEPT_CATEGORY_META[cat].label}
                          </option>
                        )
                      )}
                    </select>
                    <input
                      type="number"
                      step="0.5"
                      value={c.hours ?? ''}
                      onChange={(e) =>
                        updateConcept(c.id, {
                          hours: e.target.value === '' ? null : Number(e.target.value),
                        })
                      }
                      placeholder="Horas"
                      className="sm:col-span-2 rounded-lg border border-slate-800 bg-slate-900 px-2 py-1.5 text-xs text-slate-200"
                    />
                    <input
                      type="number"
                      step="0.01"
                      value={c.amount}
                      onChange={(e) => updateConcept(c.id, { amount: Number(e.target.value) })}
                      placeholder="Importe €"
                      className="sm:col-span-2 rounded-lg border border-slate-800 bg-slate-900 px-2 py-1.5 text-xs font-semibold text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => removeConcept(c.id)}
                      className="sm:col-span-1 flex justify-center rounded-lg p-1.5 text-slate-500 hover:bg-rose-500/15 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setDraft(null)}
              className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-5 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400"
            >
              <CheckCircle2 className="h-4 w-4" />
              Guardar nómina
            </button>
          </div>
        </form>
      )}

      {/* Saved Payslips History */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold text-slate-200">
          Historial de nóminas ({state.payslips.length})
        </h2>

        {state.payslips.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 p-8 text-center text-sm text-slate-400">
            Aún no has guardado ninguna nómina. Sube tu primer PDF o foto arriba.
          </div>
        ) : (
          state.payslips.map((p) => {
            const expanded = expandedId === p.id;
            const netPerHour = p.totalHours > 0 ? p.netSalary / p.totalHours : 0;
            const grossPerHour = p.totalHours > 0 ? p.grossSalary / p.totalHours : 0;
            const netPct = p.grossSalary > 0 ? Math.min(100, (p.netSalary / p.grossSalary) * 100) : 0;

            return (
              <div
                key={p.id}
                className="rounded-2xl border border-slate-800 bg-slate-900/80 overflow-hidden"
              >
                <div
                  onClick={() => setExpandedId(expanded ? null : p.id)}
                  className="flex cursor-pointer flex-wrap items-center justify-between gap-3 p-4 hover:bg-slate-800/40"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="text-base font-bold text-slate-100">
                        {formatMonthLabel(p.month)}
                      </span>
                      <span className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                        {p.employer}
                      </span>
                      {p.isDemo && (
                        <span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                          Demo
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400">
                      {p.totalHours}h totales
                      {p.nightHours > 0 ? ` · ${p.nightHours}h noct.` : ''}
                      {p.holidayHours > 0 ? ` · ${p.holidayHours}h fest.` : ''}
                      {p.extraHours > 0 ? ` · ${p.extraHours}h extra` : ''}
                      {netPerHour > 0 ? ` · ${netPerHour.toFixed(2)} €/h netos` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-4">
                    <div className="text-right">
                      <p className="text-lg font-bold text-emerald-400">{formatEUR(p.netSalary)}</p>
                      <p className="text-[11px] text-slate-400">
                        Bruto {formatEUR(p.grossSalary)} · IRPF {p.irpfPercent.toFixed(1)}%
                      </p>
                    </div>
                    {expanded ? (
                      <ChevronUp className="h-4 w-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-slate-400" />
                    )}
                  </div>
                </div>

                {expanded && (
                  <div className="border-t border-slate-800 bg-slate-950/50 p-4 space-y-4">
                    {p.aiSummary && (
                      <div className="rounded-xl border border-sky-500/20 bg-sky-500/10 p-3 text-xs text-sky-100">
                        {p.aiSummary}
                      </div>
                    )}

                    {/* Tax & Net ratio bar */}
                    <div className="space-y-1.5">
                      <div className="flex justify-between text-[11px] text-slate-400">
                        <span>Neto ({netPct.toFixed(1)}%)</span>
                        <span>
                          IRPF: {formatEUR(p.irpfAmount)} · SS: {formatEUR(p.socialSecurityAmount)}
                        </span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800 flex">
                        <div
                          className="bg-emerald-500"
                          style={{ width: `${netPct}%` }}
                        />
                        <div
                          className="bg-rose-500/80"
                          style={{ width: `${Math.max(0, 100 - netPct)}%` }}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-xs">
                      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-2.5">
                        <span className="text-slate-400">€/h bruta</span>
                        <p className="font-bold text-sky-300 mt-0.5">
                          {grossPerHour > 0 ? `${grossPerHour.toFixed(2)} €/h` : '—'}
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-2.5">
                        <span className="text-slate-400">€/h neta</span>
                        <p className="font-bold text-emerald-400 mt-0.5">
                          {netPerHour > 0 ? `${netPerHour.toFixed(2)} €/h` : '—'}
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-2.5">
                        <span className="text-slate-400">IRPF retenido</span>
                        <p className="font-bold text-rose-300 mt-0.5">
                          {formatEUR(p.irpfAmount)} ({p.irpfPercent.toFixed(1)}%)
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-2.5">
                        <span className="text-slate-400">Seguridad Social</span>
                        <p className="font-bold text-amber-300 mt-0.5">
                          {formatEUR(p.socialSecurityAmount)}
                        </p>
                      </div>
                    </div>

                    {p.concepts.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                          Desglose de conceptos
                        </p>
                        <div className="divide-y divide-slate-800/80 rounded-xl border border-slate-800 bg-slate-900/60">
                          {p.concepts.map((c) => {
                            const catMeta = CONCEPT_CATEGORY_META[c.category];
                            return (
                              <div
                                key={c.id}
                                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                              >
                                <div className="flex items-center gap-2">
                                  <span
                                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${catMeta.badgeClass}`}
                                  >
                                    {catMeta.label}
                                  </span>
                                  <span className="font-medium text-slate-200">{c.label}</span>
                                  {c.hours ? (
                                    <span className="text-slate-400">
                                      ({c.hours}h{c.rate ? ` × ${c.rate.toFixed(2)} €` : ''})
                                    </span>
                                  ) : null}
                                </div>
                                <span
                                  className={`font-semibold ${
                                    c.category === 'deduccion' || c.amount < 0
                                      ? 'text-rose-400'
                                      : 'text-emerald-300'
                                  }`}
                                >
                                  {formatEUR(c.amount)}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <div className="flex justify-end gap-2 pt-1">
                      <button
                        onClick={() => openEditPayslip(p)}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Editar
                      </button>
                      <button
                        onClick={() => deletePayslip(p.id)}
                        className="inline-flex items-center gap-1 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/20"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Eliminar
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
