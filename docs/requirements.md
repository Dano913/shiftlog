# Requirements Specification — Leson (ShiftLog)

## 1. Document information

- Project: Leson / ShiftLog (`shiftlog`) — Turnos de Prosegur
- Document version: 0.1
- Date: 2026-12-22
- Status: In Review
- Prepared by: OpenCode (TASK-037, Personal OS Engineering)
- Approved by: Pendiente

## 2. Purpose and context

- **Problem**: gestionar cuadrantes de turnos, horas y nóminas de forma
  personal desde web/PWA.
- **Users**: uso personal de Daniel.
- **Outcome**: turnos registrados, horas/salario estimados, nóminas
  desglosadas y sincronización opcional con el ecosistema (Velt/Cesto).

## 3. Scope

### Included

- Cuadrante de turnos (Mañana, Tarde, Noche, Partido, Extra, Guardia).
- Cálculo de horas, nocturnas, festivos, extras y estimación salarial.
- Nóminas mensuales (PDF/imagen) con extracción local/IA y desglose.
- Resumen mensual, precio/hora bruto/neto, recordatorios PWA y `.ics`.
- Sync con GitHub Gist privado `turnos_nominas.json`.
- Import/export JSON, ajustes, reset y PWA offline.

### Excluded / future

- Backend propio, SSO y PostgreSQL (Fase B Personal OS).
- Rediseño de seguridad de pairing/Gist (propuesta separada).
- Tests automatizados y lint (pendientes de añadir).

## 4. Functional requirements

| ID | Requirement | Priority | Acceptance criteria | Status |
|---|---|---|---|---|
| FR-001 | Registrar y visualizar cuadrante de turnos | Must | Turnos por fecha/tipo visibles y editables | Implementado; verificado por build; UI no validada manualmente |
| FR-002 | Cálculo de horas y estimación salarial | Must | Horas normales/nocturnas/festivas/extras y salario estimado | Implementado; sin tests automáticos |
| FR-003 | Gestión de nóminas y desglose mensual | Must | Alta de nómina (PDF/imagen/manual), desglose y resumen | Implementado; sin tests automáticos |
| FR-004 | Recordatorios y exportación `.ics` | Should | Notificaciones PWA y fichero calendario con alarma | Implementado; sin tests automáticos |
| FR-005 | Sync Gist y pairing | Should | Emparejamiento y sincronización con `turnos_nominas.json` | Implementado; rediseño de seguridad pendiente |
| FR-006 | Import/export JSON, reset y ajustes | Must | Backup local restaurable | Implementado |
| FR-007 | PWA offline | Should | Instalable y con caché autoUpdate | Implementado (`vite-plugin-pwa`) |

## 5. Non-functional requirements

| ID | Category | Requirement | Verification method |
|---|---|---|---|
| NFR-001 | Maintainability | Build TypeScript/Vite sin errores | `npm run build` |
| NFR-002 | Reliability | Datos locales persistentes y backup | Prueba manual/tests pendientes |
| NFR-003 | Security | Sin secretos en Git; pairing de un solo uso; sync Personal OS cifrado AES-GCM; token/clave IA/frase solo en sesión | `pos project verify shiftlog`; tests `syncCrypto` |
| NFR-004 | Privacy | Documentar qué nóminas se envían a IA de terceros | Revisión pendiente |

## 6. Data requirements

- Entidades: turnos, nóminas/desgloses, ajustes, resumen/estimaciones.
- Persistencia local: `localStorage` (`shiftlog_app_v1`,
  `shiftlog_notified_v1`); export JSON.
- Gist compartido: `turnos_nominas.json` (contrato con Velt).

## 7. Interfaces and integrations

- UI React/PWA; proveedores IA opcionales para nóminas (Groq/Gemini/
  OpenRouter/OpenAI) con clave del usuario; lector PDF local alternativo.
- API GitHub Gist para sync con token personal.
- `publicar.sh` a GitHub Pages (`push --force`; solo con aprobación).

## 8. Acceptance and validation

- Gate `./pos project verify shiftlog` (build) en PASS.
- Evidencia en `docs/testing-strategy.md` y TASK-037.
- Validación manual de UI/nóminas y datos pendiente.

## 9. Open questions

| ID | Question | Impact | Status |
|---|---|---|---|
| Q-001 | ¿Backend Personal OS o cifrado cliente para sync? | Alto | Propuesta pendiente |
| Q-002 | ¿Política de privacidad para PDFs de nóminas enviados a IA? | Alto | Open |
| Q-003 | ¿Añadir oxlint/Vitest en próxima tarea? | Medio | Open |

## 10. Change history

| Version | Date | Change | Approved by |
|---|---|---|---|
| 0.1 | 2026-12-22 | Documento inicial (TASK-037) | Pendiente |
