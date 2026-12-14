# Tareas: Migración poscuántica del acceso a la API

**Entrada**: documentos de diseño de `specs/003-pqc-api-cloudfront/`

**Prerrequisitos**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/api-via-cloudfront.md](contracts/api-via-cloudfront.md), [quickstart.md](quickstart.md)

**Contexto**: el cambio de infraestructura ya está implementado en el commit `730ef8c`
(`infra/template.yaml` y `scripts/validate-template.py`). Por eso las tareas son de **verificación,
evidencia y cierre**, no de construcción. Esta lista no modifica código ni despliega nada.

**Regla de marcado**: solo están marcadas `[x]` las tareas que el equipo declaró verificadas el
**2026-12-14** (o, donde se indica, el 2026-12-13): despliegue, publicación de la SPA, validación de la
plantilla, X25519MLKEM768, respuestas de la API, cabeceras, enrutamiento, salidas, latencia y una
donación de prueba. Todo lo demás está sin marcar, incluido el ensayo de reversión y el Pull Request.
Los resultados están en `evidence/pqc-cloudfront.md`; esta lista no los repite por sí misma.

**Formato**: `- [ ] T### [P?] [US#?] Descripción con ruta`. `[P]` = se puede hacer en paralelo (archivos
o recursos distintos, sin dependencias abiertas).

## Fase 1: Preparación

**Propósito**: tener la pila y la SPA disponibles para verificar.

- [x] T001 Desplegar la pila con el commit `730ef8c` y anotar las salidas `ApiUrl` y `ApiDirectUrl` (`infra/template.yaml`, `infra/samconfig.toml`). Verificado el 2026-12-14.
- [x] T002 Publicar la SPA con `VITE_API_BASE_URL` igual a `ApiUrl` (`scripts/deploy-frontend.ts`). Verificado el 2026-12-14.
- [x] T003 [P] Crear `evidence/pqc-cloudfront.md` con la tabla de resultados del quickstart (copiar el "Registro de resultados" de `specs/003-pqc-api-cloudfront/quickstart.md`) y registrar en ella T001 y T002 como verificados el 2026-12-14. Verificado el 2026-12-14 (`evidence/pqc-cloudfront.md` creado).

---

## Fase 2: Base común (bloquea las historias)

**Propósito**: comprobaciones automáticas que no dependen de AWS.

- [x] T004 Ejecutar `python scripts/validate-template.py` y guardar la salida en `evidence/pqc-cloudfront.md`; todas las líneas deben ser `OK`, incluidas las de orígenes S3 con OAC, orígenes personalizados solo HTTPS, `/v1/*` solo HTTPS y sin caché, y sin reescritura de errores (FR-013, SC-007). Verificado el 2026-12-14: `RESULTADO: OK` (56 comprobaciones) y `cfn-lint` sin hallazgos.
- [x] T005 [P] Confirmar que `infra/template.yaml` declara el parámetro `SpaDomain` con el patrón `^[a-z0-9]+\.cloudfront\.net$` y que su valor coincide con el dominio de `ApiUrl` desplegado (FR-011). Verificado el 2026-12-14: patrón correcto y dominio desplegado.

**Punto de control**: T004 y T005 pasan; se pueden verificar las historias.

---

## Fase 3: Historia 1 - El tráfico del navegador hacia la API usa el intercambio híbrido (P1) 🎯 MVP

**Objetivo**: todas las llamadas a `/v1/*` van al dominio de CloudFront y negocian X25519MLKEM768.

**Prueba independiente**: con un navegador compatible, iniciar sesión y listar proyectos; la conexión
muestra X25519MLKEM768 (SC-001).

- [x] T006 [US1] Confirmar en el navegador (herramientas de desarrollo, pestaña de seguridad) que la conexión a `ApiUrl` negocia X25519MLKEM768. Verificado el 2026-12-14. Escenario 1a de `specs/003-pqc-api-cloudfront/quickstart.md`.
- [x] T007 [P] [US1] Comprobar por línea de comandos que el dominio de CloudFront negocia `X25519MLKEM768` y que la URL directa no lo hace; anotar el resultado en `evidence/pqc-cloudfront.md` (escenario 1b). Si la directa también lo negocia, registrarlo como hallazgo que afecta a la alternativa B de `specs/003-pqc-api-cloudfront/research.md`. Verificado: CloudFront admite X25519MLKEM768 (2026-12-14) y la URL directa no (2026-12-13); sin el hallazgo previsto.
- [ ] T008 [P] [US1] Repetir el flujo en un navegador sin soporte híbrido y confirmar que todo funciona con intercambio clásico y sin errores (escenario 1c).
- [ ] T009 [US1] Revisar en la pestaña Red que el 100 % de las solicitudes `/v1/*` de una sesión completa (listar, donar, historial) se dirigen al dominio de CloudFront y no a `execute-api` (FR-001, FR-002, SC-001).

**Punto de control**: la Historia 1 queda demostrada con evidencia en `evidence/pqc-cloudfront.md`.

---

## Fase 4: Historia 2 - Equivalencia funcional y de seguridad de la API (P1)

**Objetivo**: autenticación, autorización, idempotencia y errores se comportan igual por CloudFront y
por la URL directa.

**Prueba independiente**: misma batería de solicitudes por ambas rutas; códigos y cuerpos coinciden
(SC-002).

- [x] T010 [US2] Verificar por `ApiUrl` la respuesta 200 de una consulta autenticada (listado de proyectos). Verificado el 2026-12-14.
- [x] T011 [US2] Verificar por `ApiUrl` la respuesta 404 de un recurso inexistente. Verificado el 2026-12-14.
- [x] T012 [US2] Verificar por `ApiUrl` la respuesta 401 de una solicitud sin token válido. Verificado el 2026-12-14.
- [x] T013 [US2] Verificar por `ApiUrl` la respuesta de `/v1/audit` con un usuario con rol de auditor. Verificado el 2026-12-14.
- [x] T014 [US2] Crear una donación de prueba por `ApiUrl`. Verificado el 2026-12-14.
- [ ] T015 [US2] Comparar por `ApiUrl` y por `ApiDirectUrl` el código y el cuerpo (incluido `{ code, message, requestId }`) de: lista de proyectos, recurso inexistente, donar sin token, auditoría sin token y auditoría con rol de auditor; registrar la comparación en `evidence/pqc-cloudfront.md` (escenario 2, FR-003, SC-002). **Avance (2026-12-14)**: lista (200), inexistente (404), donar sin token (401) y auditoría sin token (401) dan igual código y cuerpo por ambas rutas; **pendiente**: auditoría con rol de auditor.
- [ ] T016 [P] [US2] Repetir `POST /v1/donations` con la misma `Idempotency-Key` por CloudFront y comprobar misma respuesta; repetirla con otro cuerpo y comprobar 409 (escenario 2, FR-004).
- [ ] T017 [P] [US2] Con dos usuarios distintos, pedir el mismo recurso propio por CloudFront y comprobar que `x-cache` nunca es `Hit` y que cada uno ve solo sus datos (escenario 3, FR-005, SC-003).
- [ ] T018 [P] [US2] Comprobar que `http://<dominio>.cloudfront.net/v1/projects` es rechazado y no redirigido (escenario 4, FR-006).
- [x] T019 [P] [US2] Comprobar que las respuestas de `/v1/*` incluyen las cabeceras de seguridad de la SPA (FR-010). Verificado el 2026-12-14: HSTS, nosniff, Referrer-Policy, CSP y X-Frame-Options.
- [ ] T034 [US2] Ejecutar por `ApiUrl` las pruebas negativas de seguridad y comparar con `ApiDirectUrl`: 401 con token expirado, con token alterado, de otro app client y con ID token; 403 con rol insuficiente (por ejemplo un donante en `/v1/audit`); y `donorSub`, `sub` o roles enviados por el cliente en el cuerpo, la consulta o cabeceras que no sean `Authorization`, rechazados o ignorados. El authorizer y el código de la API no cambiaron; se comprueba que CloudFront no altera el resultado (constitución, principio I y puertas de calidad; FR-003, FR-004). Registrar en `evidence/pqc-cloudfront.md`.
- [ ] T035 [P] [US2] Enviar por CloudFront una solicitud `OPTIONS` a `/v1/projects` con `Origin` y `Access-Control-Request-Method`, y confirmar que llega al origen y devuelve las cabeceras de CORS esperadas (caso límite de la especificación, FR-007).
- [ ] T036 [P] [US2] Comprobar que `http://<dominio>.cloudfront.net/` (SPA) redirige a HTTPS, a diferencia de `/v1/*`, que se rechaza (FR-006, segunda parte).
- [x] T038 [US2] Revisar en `infra/template.yaml` que el comportamiento `/v1/*` declara los siete métodos (`GET, HEAD, OPTIONS, PUT, PATCH, POST, DELETE`) y que el comportamiento por defecto (SPA) permite solo `GET` y `HEAD` (FR-007). Revisado el 2026-12-14. Revisión manual de la plantilla; `scripts/validate-template.py` solo comprueba los métodos del comportamiento por defecto (observación 3 del plan).

**Punto de control**: T015 completa la prueba de equivalencia y T034 la de seguridad; T010-T014 solos no las cubren.

---

## Fase 5: Historia 3 - La SPA sigue enrutando sus pantallas sin afectar a la API (P2)

**Objetivo**: recargar rutas profundas funciona y los errores de la API no se reescriben a la SPA.

**Prueba independiente**: recargar en `/projects/<id>` y provocar un 404 de la API (SC-004).

- [x] T020 [US3] Abrir directamente `<ApiUrl>/projects/<id>` y `<ApiUrl>/callback` (recarga en ruta profunda) y confirmar que la SPA carga (escenario 4, FR-009). Verificado el 2026-12-14: `/projects/abc` y `/callback` dan 200 con la SPA.
- [x] T021 [P] [US3] Solicitar por CloudFront un archivo estático inexistente con extensión y confirmar que no se sustituye por la página principal (Historia 3, escenario 2). Verificado el 2026-12-14: `/no-existe.js` da 403 y no la SPA.
- [ ] T022 [US3] Confirmar que el 404 de T011 llegó como 404 con cuerpo JSON y no como 200 con HTML, y que los 403 de la API tampoco se reescriben (FR-008). Registrar la comprobación del 403 con un token sin permiso suficiente.
- [ ] T023 [P] [US3] Registrar en `evidence/pqc-cloudfront.md` la limitación de `SpaRouterFunction`: una ruta de archivo estático sin extensión se serviría como página de la SPA (research D3).

**Punto de control**: las pantallas de la SPA y los errores de la API conviven en el mismo dominio.

---

## Fase 6: Historia 4 - Poder volver atrás (P2)

**Objetivo**: revertir al acceso directo cambiando solo la URL base de la SPA.

**Prueba independiente**: reconstruir la SPA con `ApiDirectUrl` y comprobar que todo funciona (SC-005).

- [x] T024 [US4] Confirmar que las salidas del despliegue incluyen `ApiUrl` y `ApiDirectUrl` con la descripción esperada en `infra/template.yaml` (escenario de la Historia 4, FR-012). Verificado el 2026-12-14: la plantilla declara `ApiUrl` y `ApiDirectUrl`.
- [ ] T025 [US4] Ensayar la reversión: publicar la SPA con `VITE_API_BASE_URL` igual a `ApiDirectUrl` (`scripts/deploy-frontend.ts`), repetir el escenario 2 desde el navegador y medir el tiempo total (objetivo: menos de 15 minutos). **Sin hacer**.
- [ ] T026 [US4] Volver a publicar la SPA con `ApiUrl` y confirmar que la Historia 1 sigue cumpliéndose tras el ensayo (T006, T009).
- [ ] T027 [P] [US4] Documentar en `evidence/pqc-cloudfront.md` el procedimiento y el tiempo medidos en T025 y T026 (FR-014).

**Punto de control**: la reversión queda demostrada, no solo descrita.

---

## Fase 7: Cierre y asuntos transversales

- [x] T028 [P] Medir la latencia por CloudFront y por la URL directa (cinco solicitudes cada una) y anotar la diferencia en `evidence/pqc-cloudfront.md` (escenario 5; sin objetivo cuantitativo formal). Verificado: 20 solicitudes; mediana 166 ms directa (2026-12-13) y 236 ms por CloudFront (2026-12-14); percentil 95: 194 y 331 ms. Muestras de días distintos.
- [ ] T029 [P] Decidir si se amplía `scripts/validate-template.py` para comprobar los métodos de los comportamientos adicionales (`/v1/*`) y que la función de rutas no esté asociada a `/v1/*` (observaciones 3 y 4 de `specs/003-pqc-api-cloudfront/plan.md`). Es una decisión; el cambio de código sería una tarea nueva.
- [ ] T030 [P] Decidir si se retira o se mantiene el valor por defecto de `SpaDomain` en `infra/template.yaml` (observación 6 del plan: si la distribución se recrea hay que pasar el dominio nuevo). La falta de registro de acceso de CloudFront ya está aceptada en `specs/003-pqc-api-cloudfront/research.md` (D8).
- [ ] T031 [P] Actualizar `docs/threat-model.md` con el alcance del piloto: protección híbrida solo en el tramo navegador–CloudFront, tramo CloudFront–API Gateway con TLS 1.2 y URL directa accesible.
- [ ] T037 Verificar SC-006 de forma cualitativa: recorrer por `ApiUrl` listar, donar, historial y auditar con cada rol, sin pasos adicionales ni errores nuevos respecto a antes del piloto, e informar en `evidence/pqc-cloudfront.md` la latencia de T028 sin umbral de aceptación.
- [ ] T032 Completar `evidence/pqc-cloudfront.md` con todos los resultados y fechas, y enlazarlo desde `evidence/traceability.md`.
- [ ] T033 Abrir el Pull Request de `feat/pqc-piloto` hacia `main` con el resumen del piloto y el enlace a `evidence/pqc-cloudfront.md`, y cerrarlo solo cuando: (a) el CI esté en verde (lint, typecheck, pruebas y `npm audit`); (b) lo revise un integrante distinto del autor; y (c) la declaración de uso de IA esté en `AI_USAGE.md` (entrada «Extensión 003», ya añadida). **Sin hacer**; depende de T015, T025, T034 y T037.

---

## Dependencias y orden de ejecución

- **Fase 1 → Fase 2 → historias → Fase 7.** T001 y T002 están hechas; T004 y T005 no dependen de AWS y pueden hacerse ya.
- **US1 y US2 (P1)** son independientes entre sí; ambas dependen de T001 y T002. T015 depende de T010-T013.
- **US3 (P2)** depende de T001 y T002 y reutiliza el 404 de T011 (T022).
- **US4 (P2)** modifica el estado de la SPA publicada: hacerlo después de cerrar US1-US3 para no mezclar evidencias. T026 vuelve al estado normal.
- **T033 (Pull Request)** se hace al final, tras T015, T025, T034, T037 y T032.
- **Numeración**: T034-T038 se añadieron después de la primera versión y se ubican en su fase, por lo que sus IDs no siguen el orden del archivo.

```text
T001, T002 (hechas) ─┬─ T006 (hecha), T007-T009           [US1]
                     ├─ T010-T014 (hechas), T015-T019, T034-T036, T038 [US2]
                     ├─ T020-T023                          [US3]
                     └─ T024-T027 (tras US1-US3)           [US4]
T004, T005 ──────────────────────────── independientes de AWS
T028-T032, T037 ── cierre ── T033 (PR)
```

## Oportunidades de paralelismo

- Fase 2: T004 y T005.
- US1: T007 y T008 a la vez; T009 después de T006.
- US2: T016, T017, T018, T019, T035 y T036 en paralelo tras T015 o junto a ella; T034 después de T015.
- US3: T021 y T023.
- Cierre: T028, T029, T030, T031 y T037.

## Estrategia de implementación

**MVP**: Historia 1. T006 ya está verificada; T007-T009 completan su evidencia. La Historia 2 es igual
de prioritaria, pero está **a medias**: T010-T014 prueban que cada ruta responde, no que sean
equivalentes; falta T015.

**Entrega incremental**:

1. Cerrar la evidencia de US1 (T007-T009) y la equivalencia y seguridad de US2 (T015-T019, T034-T036).
2. Verificar US3 (T020-T023).
3. Ensayar la reversión (US4) y volver a `ApiUrl`.
4. Cierre (T028-T032, T037) y Pull Request (T033).

## Resumen

| Concepto | Cantidad |
|---|---|
| Tareas totales | 38 |
| Hechas | 18 (T001-T007, T010-T014, T019-T021, T024, T028, T038) |
| Pendientes | 20 |
| Preparación / Base común | 3 / 2 (todas hechas) |
| US1 / US2 / US3 / US4 | 4 / 14 / 4 / 4 |
| Hechas por historia | US1 2 de 4; US2 7 de 14; US3 2 de 4; US4 1 de 4 |
| Cierre | 7 (hecha: T028) |

## Notas

- Las 18 marcadas provienen de verificaciones declaradas (2026-12-13 y 2026-12-14); esta sesión no
  volvió a ejecutarlas. Quién ejecutó cada una consta en `AI_USAGE.md`. Los resultados están en `evidence/pqc-cloudfront.md`.
- T034-T037 están sin marcar: no se ha verificado nada de ellas. T038 (FR-007) se añadió ya revisada.
- T015 sigue sin marcar: cuatro comparaciones coinciden; falta la de auditoría con rol de auditor.
- T007 y T028 combinan medidas de días distintos (directa el 2026-12-13, CloudFront el 2026-12-14).
- Siguen sin hacer el ensayo de reversión (T025, T026) y el Pull Request (T033).
- Ninguna tarea de esta lista cambia código sin que se cree antes una tarea específica (T029, T030).
- Las tareas sin marcar que dependen de despliegues (T025, T026) deben ejecutarlas personas del equipo.
