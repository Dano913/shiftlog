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
  (~544; extracción de nóminas), `utils/sync.ts` (+176; sync Personal OS y merge).
- **Datos/tipos**: `data/defaults.ts` (~196), `types/shifts.ts` (~166).
- **Despliegue**: GitHub Pages vía `publicar.sh` (`gh-pages`, `push --force`);
  PWA con service worker.

## 3. Component design

| Component | Responsibility | Inputs/Outputs | Notes |
|---|---|---|---|
| `ShiftContext` | Estado global, turnos, nóminas, persistencia y sync | localStorage / API Personal OS | Lógica de negocio a testear |
| `ShiftsView` | Calendario/cuadrante y edición de turnos | Turnos del contexto | Monolito a dividir |
| `PayslipsView` | Alta/visualización de nóminas y desglose | PDF/imagen/manual | Usa `payslipAI` opcional |
| `utils/format` | Cálculo de horas, festivos, extras y salario | Turnos/ajustes | Candidato a tests |
| `utils/sync` | Merge de estados y sync versionado | JSON local / API Personal OS | Cifrado AES-GCM en cliente |
| `utils/payslipAI` | Extracción con IA/PDF | Documento/clave IA | Privacidad a documentar |

## 4. Data and security

- Persistencia local en navegador; export/import JSON manual; PWA offline.
- **Sync Personal OS (Fase 2 ADR-007/ADR-008)**: `POST /auth/pair` con código de un solo uso generado en el PC (`pos sync pair --device "..." --scope shifts`) → token de dispositivo con scopes guardado solo en `sessionStorage`; `GET/PUT /sync/shifts` versionado (`baseVersion` → 409) con payload cifrado AES-GCM 256 + PBKDF2-SHA256 (sobre `pos-sync` v1, `schemaVersion: 1`) y frase de cifrado en `sessionStorage` (misma en Leson/Cesto/Velt para compartir datos). La app ya no usa GitHub Gist ni tokens de terceros. clave IA sigue solo en `sessionStorage`.
- Servicio backend: `https://cachyos-dano.taildff672.ts.net:11443` (Tailscale, solo tailnet), auth central mínima, tokens revocables y auditoría (ver `docs/architecture/sync-service.md` del framework).
- Riesgos residuales: token/frase y clave IA en `sessionStorage` (se pierden al cerrar la pestaña; exposición ante XSS mientras siga abierta); PDFs de nóminas a IA de terceros solo con opt-in; sin OIDC/MFA ni PostgreSQL todavía (evolución Fase 3/4).

## 5. Quality attributes

| Attribute | Approach | Verification |
|---|---|---|
| Maintainability | TypeScript + build Vite/PWA | Gate build |
| Reliability | Merge de estados y backup JSON | Manual; tests pendientes |
| Security | Revisión/rediseño sync y claves IA | Propuesta pendiente |
| Performance | PWA; bundle principal 593,82 kB (149,09 kB gzip) | Aviso build >500 kB |

## 6. Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Token/frase en sesión expuestos ante XSS | Medio | sessionStorage + HTTPS Tailscale; no persistir en localStorage |
| Datos/nóminas en tránsito/reposo | Medio | TLS Tailscale + cifrado AES-GCM cliente |
| Sin lint ni tests | Medio | Añadir oxlint/Vitest en próxima tarea |
| Monolitos (`PayslipsView`, `ShiftsView`, `payslipAI`) | Medio | Refactor incremental con tests |
| `publicar.sh` force push | Medio | Solo con aprobación y remoto verificado |

## 7. Change history

| Version | Date | Change | Approved by |
|---|---|---|---|
| 0.1 | 2026-12-22 | Documento inicial (TASK-037) | Pendiente |
