# Project Plan — Leson (ShiftLog)

## 1. Document information

- Project: Leson / ShiftLog (`shiftlog`)
- Date: 2026-12-22
- Status: In Review
- Source: auditoría `docs/architecture/app-audits/2026-12-22-turnos.md`
  (TASK-029) + TASK-037.

## 2. Estado actual

- **Repositorio**: `~/Documentos/GitHub/shiftlog` (`Dano913/shiftlog`, `main`,
  commit `219b006`), limpio y sincronizado; registrado en `projects.yaml`.
- **Funcionalidad**: cuadrante de turnos, cálculo de horas/salario, nóminas
  con PDF/imagen/IA opcional, resumen mensual, recordatorios PWA, `.ics`,
  sync Gist, import/export y PWA.
- **Calidad**: `npm run build` OK (438 ms; aviso bundle principal >500 kB);
  **sin lint ni tests**; gate `build` en `.pos-quality.json`.
- **Documentación**: `docs/{requirements,project-plan,architecture,testing-strategy}.md`
  añadida; README con nombres antiguos (pendiente actualizar).
- **Copia antigua**: `~/.local/share/pos-archive/scratch-2026-12-22/shift-tracker`
  (no editar; conservada como respaldo).

## 3. Fases

### Fase A — Estabilización (2026-12-22)

- [x] Auditoría, confirmación de ruta canónica, clonado y registro (TASK-029/TASK-033).
- [x] Gate `.pos-quality.json` con `build`; `./pos project verify shiftlog` PASS.
- [x] Documentación estándar en `docs/`.
- [x] Verificación real de build.
- [ ] Añadir lint (`oxlint`) y tests unitarios (`format.ts`, `sync.ts`).
- [ ] Rediseño de seguridad de sync/pairing y privacidad de nóminas (IA).
- [ ] Actualizar README/nombres a Leson.

### Fase B — Evolución (pendiente de decisión)

- Refactor de `PayslipsView`/`ShiftsView`/`payslipAI` con tests previos.
- Integración con backend Personal OS o cifrado cliente para sync.
- Revisar `publicar.sh` (force push) y documentar rollback.
- Despliegue/SSO/PostgreSQL en fases posteriores.

## 4. Próximos pasos

1. Configurar `oxlint` y tests unitarios; añadir gates `lint`/`test`.
2. Aplicar la propuesta común de rediseño de pairing/Gist/sync.
3. Validación manual de UI y flujos de nóminas.

## 5. Trazabilidad

- Framework: `docs/architecture/app-audits/2026-12-22-turnos.md`,
  `TASK-029`, `TASK-033`, `TASK-037`.
