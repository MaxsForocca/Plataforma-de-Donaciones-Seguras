# Evidencia: acceso a la API por CloudFront (piloto poscuántico)

**Funcionalidad**: [specs/003-pqc-api-cloudfront](../specs/003-pqc-api-cloudfront/spec.md)
**Commit**: `730ef8c`
**Origen de los datos**: verificaciones declaradas por el equipo (fechas indicadas en cada fila). Este
documento las registra; no las reejecutó quien lo redactó. Guía de pruebas:
[quickstart.md](../specs/003-pqc-api-cloudfront/quickstart.md).

## Registro de resultados

| Escenario | Tareas | Resultado | Fecha |
|---|---|---|---|
| 0 Validación de plantilla | T004, T005, T024 | Cumple | 2026-12-14 |
| 1 Intercambio híbrido | T006, T007 | Cumple (T008 y T009 pendientes) | 2026-12-13 y 2026-12-14 |
| 2 Equivalencia | T010-T014, T015, T019 | Parcial: falta auditoría con rol de auditor por ambas rutas | 2026-12-14 |
| 3 Sin caché | T017 | Pendiente | |
| 7 Pruebas negativas de seguridad | T034 | Pendiente | |
| 8 OPTIONS y redirección HTTP de la SPA | T035, T036 | Pendiente | |
| 4 Enrutamiento y errores | T020, T021 (T022 pendiente) | Cumple lo verificado | 2026-12-14 |
| 5 Rendimiento | T028 | Medido; ver advertencia de fechas | 2026-12-13 y 2026-12-14 |
| 6 Reversión | T025, T026, T027 | Sin hacer | |

## Preparación (T001, T002, T003)

- Pila desplegada con el commit `730ef8c` y SPA publicada con `VITE_API_BASE_URL` igual a `ApiUrl`
  (verificado el 2026-12-14).
- Este archivo cumple T003: contiene la tabla de resultados y registra T001 y T002.

## Validación de la plantilla (T004, T005, T024)

| Comprobación | Resultado |
|---|---|
| `python scripts/validate-template.py` | `RESULTADO: OK`, 56 comprobaciones |
| `cfn-lint` | Sin hallazgos |
| `SpaDomain` | Validado con el patrón `^[a-z0-9]+\.cloudfront\.net$`; usa el dominio desplegado |
| Salidas | La plantilla declara `ApiUrl` y `ApiDirectUrl` |
| Métodos (FR-007, T038) | `/v1/*` declara los siete métodos; el comportamiento por defecto solo `GET` y `HEAD` (revisión manual, 2026-12-14) |

## Intercambio de claves (T006, T007)

| Destino | Grupo X25519MLKEM768 | Fecha |
|---|---|---|
| Navegador hacia `ApiUrl` (CloudFront) | Sí (T006) | 2026-12-14 |
| Dominio de CloudFront (línea de comandos) | Admite | 2026-12-14 |
| URL directa de API Gateway | No admite | 2026-12-13 |

**Nota**: las dos medidas son de días distintos. Sirven para el piloto, pero la comparación estricta
exigiría repetir ambas el mismo día. El hallazgo previsto en la investigación (que la directa también
lo negociara) **no se produjo**: la alternativa B (API REST) no se justifica por esta vía.

## Respuestas de la API por CloudFront (T010-T014)

Verificadas el 2026-12-14 por `ApiUrl`: 200 en consulta autenticada, 404 en recurso inexistente, 401
sin token válido, respuesta de `/v1/audit` con rol de auditor y una donación de prueba.

## Equivalencia con la URL directa (T015, avance)

| Solicitud | Código | Cuerpo igual por ambas rutas |
|---|---|---|
| Listado de proyectos | 200 | Sí |
| Recurso inexistente | 404 | Sí |
| Donar sin token | 401 | Sí |
| Auditoría sin token | 401 | Sí |
| Auditoría con rol de auditor | — | **Falta comparar** |

**Estado**: T015 sigue sin marcar. Cuatro de cinco comparaciones coinciden en código y cuerpo; falta
la de auditoría con rol de auditor.

## Cabeceras de seguridad y enrutamiento (T019, T020, T021)

| Solicitud | Resultado |
|---|---|
| `/v1/projects` | Devuelve HSTS, `X-Content-Type-Options: nosniff`, Referrer-Policy, CSP y X-Frame-Options |
| `/projects/abc` | 200 con la SPA |
| `/callback` | 200 con la SPA |
| `/no-existe.js` | 403; no se sustituye por la SPA |

## Latencia (T028)

20 solicitudes por ruta.

| Ruta | Fecha | Mediana | Percentil 95 |
|---|---|---|---|
| URL directa | 2026-12-13 | 166 ms | 194 ms |
| CloudFront | 2026-12-14 | 236 ms | 331 ms |
| Diferencia | | +70 ms (+42 %) | +137 ms (+71 %) |

**Advertencias**:
- Las muestras son de días distintos; el ruido de red entre jornadas no está controlado.
- El percentil 95 sobre 20 solicitudes se apoya en una o dos observaciones.
- La especificación no fija un objetivo de latencia (SC-006 pide que no se perciban cambios). Una
  diferencia de 70 ms en la mediana es medible y probablemente imperceptible, pero no se evaluó con
  usuarios.

## Pendiente

T008, T009, T015 (auditor), T016, T017, T018, T022, T023, T025-T027 (reversión), T029-T033 (incluido
el Pull Request) y T034-T037 (pruebas negativas, `OPTIONS`, redirección HTTP de la SPA y SC-006).
Nota: la falta de registro de acceso de CloudFront está aceptada en el piloto (research D8).
