# Plan de implementación: Auditoría y gestión de proyectos desde la web

## Decisiones

| Decisión | Motivo |
|---|---|
| `Query` por `eventType` + rango sobre `sk`, una consulta por tipo y combinación en memoria | `AuditEvents` ya tiene esa clave (T023); evita `Scan` y un GSI nuevo. El costo depende de los tipos pedidos, no del tamaño de la tabla. |
| Reutilizar la acción `audit:read` y el scope `api/audit.read` que ya existían | El RBAC y el JWT authorizer ya estaban definidos (T022, T025); solo faltaba la ruta. |
| `AUDIT_EVENT_TYPES` pasa a `packages/shared` y el backend lo reexporta | Una sola fuente para backend, frontend y pruebas; evita que las listas se desincronicen. |
| `auditEventSchema` estricto en `packages/shared` | La SPA valida la respuesta; un campo inesperado (p. ej. `sub`) la rechaza. |
| Función Lambda propia `ListAuditEventsFunction` con solo `dynamodb:Query` | Mínimo privilegio (constitución); no se amplía el IAM de las funciones existentes. |
| Meta en soles con `parsePenToCents` | Constitución, principio III: importes enteros, sin float. |
| «Mis donaciones» se oculta solo a GESTOR/AUDITOR sin grupo DONANTE | Al probar, el gestor veía ese enlace y recibía un 403 confuso; sin grupos conocidos se conserva el comportamiento anterior. |

## Archivos

- Backend: `backend/src/audit/query.ts`, `backend/src/audit/handlers/listAuditEvents.ts`,
  `backend/src/audit/repository.ts` (reexporta tipos).
- Compartido: `packages/shared/src/schemas.ts`.
- Infra y contrato: `infra/template.yaml` (función, log group, ruta), `docs/api.yaml` y
  `specs/001-secure-donations-core/contracts/openapi.yaml` (idénticos).
- Frontend: `pages/AuditPage.tsx`, `pages/ManageProjectsPage.tsx`, `services/useAuditEvents.ts`,
  `services/useManageProjects.ts`, `components/Layout.tsx`, `App.tsx`.
- Pruebas: `backend/test/unit/audit/list.test.ts`, `backend/test/integration/audit.query.test.ts`
  (DynamoDB Local), `backend/test/contract/authz.errors.test.ts`, `backend/test/helpers/fakeTables.ts`,
  `frontend/test/{AuditPage,ManageProjectsPage,RoleNavigation,App}.test.tsx`.

## Verificación pendiente en AWS

La implementación se verificó con pruebas automatizadas. Falta desplegarla (`sam build && sam deploy
--config-env academic`, lo ejecuta una persona del equipo) y probar con un AUDITOR real: 200 con
token de auditor, 403 con token de donante o gestor, y que los eventos de las pruebas anteriores
aparezcan.
