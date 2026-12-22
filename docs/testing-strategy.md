# Testing Strategy — Leson (ShiftLog)

## 1. Document information

- Project: Leson / ShiftLog (`shiftlog`)
- Date: 2026-12-22
- Status: In Review

## 2. Scope and risk

- **Critical flows**: cálculo de horas/nocturnas/festivos/extras y salario,
  desglose de nóminas, import/export, sync/merge Gist y pairing.
- **Main risks**: errores en cálculos salariales, pérdida de turnos/nóminas
  en sync last-write-wins, fuga de token/datos sensibles.
- **Out of scope (actual)**: E2E de navegador, extracción real con IA/PDF y
  tests de service worker/PWA.

## 3. Test levels

- **Build**: `npm run build` (`tsc -b && vite build`) — OK el 2026-12-22
  (445 ms); PWA precachea 10 entradas; avisos de chunks >500 kB
  (`pdf.worker` 1.232,30 kB, `index` 600,06 kB / 151,15 kB gzip).
- **Lint**: no configurado todavía.
- **Unit tests (sync)**: `npm test` (`src/utils/syncCrypto.test.ts`, runner nativo de Node 24, 11 tests):
  pairing v2 sin token, prefijos cruzados, legacy v1, rechazo de códigos inválidos, AES-GCM
  ida/vuelta, sal/IV únicos, frase incorrecta/manipulación, sobre/legacy y `schemaVersion`.
  Resultado 2026-12-22: **11 passed (~1.0 s)**.
- **Unit tests (lógica de app)**: pendientes; candidatos `utils/format.ts` (cálculos),
  `utils/sync.ts` (merge/pairing) y parsers de `payslipAI.ts` con fixtures.
- **Manual**: validación UI/nóminas pendiente.

## 4. Quality gates

Configurados en `.pos-quality.json` y ejecutables con
`./pos project verify shiftlog`:

| Gate | Command | Evidence 2026-12-22 |
|---|---|---|
| test | `npm test` | 11 passed, ~1.0 s |
| build | `npm run build` | exit 0, 445 ms |

Comprobaciones del framework: proyecto registrado, Git, secretos, `.env` no
trackeado, `git diff --check`, documentación mínima.

## 5. Execution

```bash
cd ~/Documentos/GitHub/shiftlog
npm test
npm run build
cd ~/personal-os-engineering
./pos project verify shiftlog
```

- Registrar evidencia (fecha, resultado, commit) en la tarea del framework.
- CI: pendiente.

## 6. Test data and environments

- Datos demo en `src/data/defaults.ts`; estado local en `localStorage`.
- Build local con `node_modules` (copiados desde la copia archivada; no
  requiere red ni claves).
- Limitación: sin red de seguridad automática para cálculos ni sync.

## 7. Defects and follow-up

- **Priority**: bloqueante si falla build o pérdida de datos; alta si cálculo
  salarial/horas incorrecto; alta si expone token/Gist.
- **Pending coverage**:
  - Añadir oxlint y gate `lint`.
  - Tests unitarios de `format.ts` y de merge en `sync.ts` (pairing/cifrado ya cubiertos en `syncCrypto.test.ts`).
  - Fixtures de nóminas para parser local (sin IA).
  - Validación manual UI/PWA y CI futuro.
