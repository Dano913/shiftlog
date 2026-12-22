# Architecture Specification — Leson (ShiftLog)

## 1. Document information

- Project: Leson / ShiftLog (`shiftlog`)
- Version: 0.1
- Date: 2026-12-22
- Status: In Review
- Author: OpenCode (TASK-037)
- Approved by: Pendiente

## 2. Overview

- **Frontend**: React 19 + TypeScript + Vite 8 + Tailwind CSS 4 +
  `vite-plugin-pwa` (autoUpdate); `@google/genai`, `pdfjs-dist`,
  `lucide-react`. ~4.230 líneas en `src`.
- **Vistas**: `App.tsx` (~170), `ShiftsView` (~775), `PayslipsView` (~832),
  `SettingsView` (~374), `SummaryView` (~225).
- **Estado**: `ShiftContext.tsx` (~499) con `localStorage` (`shiftlog_app_v1`,
  `shiftlog_notified_v1`).
- **Lógica**: `utils/format.ts` (~273; horas/nóminas), `utils/payslipAI.ts`
  (~544; extracción de nóminas), `utils/sync.ts` (~176; Gist y pairing).
- **Datos/tipos**: `data/defaults.ts` (~196), `types/shifts.ts` (~166).
- **Despliegue**: GitHub Pages vía `publicar.sh` (`gh-pages`, `push --force`);
  PWA con service worker.

## 3. Component design

| Component | Responsibility | Inputs/Outputs | Notes |
|---|---|---|---|
| `ShiftContext` | Estado global, turnos, nóminas, persistencia y sync | localStorage / Gist | Lógica de negocio a testear |
| `ShiftsView` | Calendario/cuadrante y edición de turnos | Turnos del contexto | Monolito a dividir |
| `PayslipsView` | Alta/visualización de nóminas y desglose | PDF/imagen/manual | Usa `payslipAI` opcional |
| `utils/format` | Cálculo de horas, festivos, extras y salario | Turnos/ajustes | Candidato a tests |
| `utils/sync` | Merge Gist y pairing Base64 | JSON local/Gist | Rediseño de seguridad pendiente |
| `utils/payslipAI` | Extracción con IA/PDF | Documento/clave IA | Privacidad a documentar |

## 4. Data and security

- Persistencia local en navegador; export/import JSON manual; PWA cachea
  assets y datos de la app.
- Gist privado compartido con Velt (`turnos_nominas.json`) y Cesto/Velt
  (mismo token/Gist); merge por `updatedAt`/`deletedIds` (last-write-wins).
- Riesgos: token GitHub y API keys de IA en `localStorage`; código de
  emparejamiento `*PAIR:` en Base64 con `{token, gistId}` (no cifrado); datos
  de nóminas en Gist sin cifrado; PDFs enviados a proveedores IA de terceros
  si se activa.
- Sin secretos en Git; `backend/.env` no aplica; backup = Gist/localStorage
  fuera de `backup-nucleo`.

- **Fase 1 ADR-007 (2026-12-22)**: pairing v2 (`SHIFTLOGPAIR:`) solo con `{v:2, g}` (sin token); códigos legacy v1 aceptados temporalmente con aviso; contenido del Gist cifrado AES-GCM/PBKDF2-SHA256 con sobre versionado `pos-sync` (`schemaVersion: 1`); token y clave IA y frase de cifrado se guardan solo en `sessionStorage` (se migran desde `localStorage` y se eliminan de ahí). Lector PDF local por defecto; IA de nóminas opt-in por análisis.

## 5. Quality attributes

| Attribute | Approach | Verification |
|---|---|---|
| Maintainability | TypeScript + build Vite/PWA | Gate build |
| Reliability | Merge Gist y backup JSON | Manual; tests pendientes |
| Security | Revisión/rediseño sync y claves IA | Propuesta pendiente |
| Performance | PWA; bundle principal 593,82 kB (149,09 kB gzip) | Aviso build >500 kB |

## 6. Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Pairing Base64 expone token/Gist | Alto | Rediseño sync/pairing (propuesta común) |
| Datos/nóminas sin cifrar en Gist | Alto | Cifrado cliente o backend propio |
| Sin lint ni tests | Medio | Añadir oxlint/Vitest en próxima tarea |
| Monolitos (`PayslipsView`, `ShiftsView`, `payslipAI`) | Medio | Refactor incremental con tests |
| `publicar.sh` force push | Medio | Solo con aprobación y remoto verificado |

## 7. Change history

| Version | Date | Change | Approved by |
|---|---|---|---|
| 0.1 | 2026-12-22 | Documento inicial (TASK-037) | Pendiente |
