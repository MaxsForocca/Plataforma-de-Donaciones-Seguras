# Contrato: API publicada por CloudFront

Contrato de la interfaz externa que cambia con este piloto. **El contrato funcional de la API no
cambia**: sigue vigente `docs/api.yaml` (idéntico a
`specs/001-secure-donations-core/contracts/openapi.yaml`). Este documento solo fija lo que añade el
acceso por CloudFront.

## Direcciones

| Nombre | Forma | Uso |
|---|---|---|
| URL base por CloudFront | `https://<SpaDomain>` + `/v1/...` | Valor de `VITE_API_BASE_URL`; camino con intercambio híbrido |
| URL directa | `https://<id>.execute-api.<región>.amazonaws.com/<Stage>` + `/v1/...` | Comparación y reversión |

La ruta `/v1/<recurso>` por CloudFront se corresponde con `/<Stage>/v1/<recurso>` en el origen.

## Garantías de equivalencia

Para cualquier ruta de `docs/api.yaml`, la respuesta por CloudFront MUST coincidir con la directa en:

1. Código de estado.
2. Cuerpo, incluido el formato de error `{ code, message, requestId }`.
3. Semántica de autenticación (401 sin token válido) y autorización (403).
4. Semántica de idempotencia de `POST /v1/donations` (misma respuesta o 409).

Pueden diferir, sin que sea un incumplimiento, cabeceras añadidas por CloudFront (por ejemplo las de
seguridad de la política de respuesta) y el valor de `requestId`.

## Reglas del comportamiento `/v1/*`

| Regla | Detalle |
|---|---|
| Protocolo | Solo HTTPS; HTTP se rechaza, no se redirige |
| Métodos | `GET, HEAD, OPTIONS, PUT, PATCH, POST, DELETE` |
| Caché | Ninguna respuesta se almacena |
| Cabeceras reenviadas | Todas las del cliente salvo `Host` (incluye `Authorization`, `Idempotency-Key`, `Origin`) |
| Cadena de consulta y cuerpo | Reenviados sin cambios |
| Errores 403/404 de la API | Se devuelven tal cual; no se reescriben a la página de la SPA |
| Cabeceras de seguridad | Las de la política de respuesta de la SPA (HSTS, etc.) |

## Reglas de la SPA (sin cambios de cara al usuario)

| Solicitud | Resultado |
|---|---|
| Ruta sin extensión (`/projects/1`, `/callback`) | `index.html` con 200 |
| Archivo con extensión existente | El archivo |
| Archivo con extensión inexistente | Error de S3 sin reescritura |
| Método distinto de `GET`/`HEAD` fuera de `/v1/*` | Rechazado |

## Salidas del despliegue

| Salida | Contenido |
|---|---|
| `ApiUrl` | `https://<dominio de CloudFront>` |
| `ApiDirectUrl` | URL directa de API Gateway, solo para comparar |

## Fuera de contrato

- No se garantiza el intercambio híbrido para navegadores sin soporte; negocian el clásico.
- No se garantiza protección poscuántica en el tramo CloudFront–API Gateway (TLS 1.2).
- No existe recibo firmado ni otra interfaz nueva; ver la comparación en [research.md](../research.md).
