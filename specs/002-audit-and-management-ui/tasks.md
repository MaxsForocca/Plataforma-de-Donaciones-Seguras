# Tasks: Auditoría y gestión de proyectos desde la web (extensión)

## Backend y contrato (US-A)

- [X] T201 [US-A] Mover `AUDIT_EVENT_TYPES` y `AUDIT_OUTCOMES` a `packages/shared/src/schemas.ts` y añadir `auditEventSchema`; el backend los reexporta desde `backend/src/audit/repository.ts`
- [X] T202 [US-A] Pruebas primero: `backend/test/unit/audit/list.test.ts` (RBAC 401/403, filtros, límite, orden, 400 uniforme, sin datos sensibles, solo `Query`) y soporte de `Query` sobre `AuditEvents` en `backend/test/helpers/fakeTables.ts`
- [X] T203 [US-A] Implementar `backend/src/audit/query.ts` y `backend/src/audit/handlers/listAuditEvents.ts` con `withAuth` y la acción `audit:read`
- [X] T204 [US-A] Declarar `ListAuditEventsFunction`, su log group (retención 14 días) y la ruta `GET /v1/audit` con scope `api/audit.read` en `infra/template.yaml`, con solo `dynamodb:Query` sobre `AuditEvents`
- [X] T205 [P] [US-A] Documentar `GET /v1/audit` y `AuditEvent` en `docs/api.yaml` y sincronizar `specs/001-secure-donations-core/contracts/openapi.yaml`; incluir `listAuditEvents` en `backend/test/contract/authz.errors.test.ts`
- [X] T206 [P] [US-A] Prueba de integración contra DynamoDB Local en `backend/test/integration/audit.query.test.ts`

## Frontend (US-B y US-C)

- [X] T211 [US-B] Pruebas primero y `frontend/src/pages/ManageProjectsPage.tsx` con `frontend/src/services/useManageProjects.ts` (alta, publicación, errores 403/409/400)
- [X] T212 [US-A] Pruebas primero y `frontend/src/pages/AuditPage.tsx` con `frontend/src/services/useAuditEvents.ts` (filtros, tabla, vacío, 403, reintento)
- [X] T213 [US-C] Rutas `/manage/projects` y `/audit` bajo `ProtectedRoute` y enlaces por grupo en `frontend/src/components/Layout.tsx`; `frontend/test/RoleNavigation.test.tsx`

## Cierre

- [X] T221 Lint, typecheck, formato, `contract:validate` y `validate:template` en verde; suites backend, frontend y scripts completas
- [ ] T222 Desplegar con `sam deploy --config-env academic` y verificar `GET /v1/audit` en AWS con un AUDITOR real (200), un DONANTE (403) y un GESTOR (403); registrar en `evidence/`
- [ ] T223 Probar «Gestionar proyectos» y «Auditoría» en la web publicada y guardar capturas en `evidence/`

## Notas

- Los tests se escriben primero y deben fallar antes de la implementación.
- Ningún control de seguridad se debilita: la UI solo ayuda; la autorización es del backend.
