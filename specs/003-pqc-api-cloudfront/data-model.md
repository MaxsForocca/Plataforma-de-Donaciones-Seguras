# Modelo de datos: Migración poscuántica del acceso a la API

Esta funcionalidad **no añade ni modifica datos persistentes**: ninguna tabla de DynamoDB, ningún
esquema compartido y ninguna clave cambian. Las entidades son elementos de configuración de
infraestructura, definidos en `infra/template.yaml`.

## Entidades de configuración

### Parámetro `SpaDomain`

| Campo | Regla |
|---|---|
| Tipo | Cadena |
| Patrón | `^[a-z0-9]+\.cloudfront\.net$` |
| Valor por defecto | Dominio de la distribución ya desplegada |
| Usos | Orígenes CORS de las funciones y de la HTTP API, URL de callback y de logout de Cognito |

**Regla**: debe coincidir con el dominio real de la distribución; si la distribución se recrea, se
debe pasar el dominio nuevo.

### Origen `api`

| Campo | Valor |
|---|---|
| Destino | API Gateway de la pila, en `<id>.execute-api.<región>.amazonaws.com` |
| Ruta de origen | `/<Stage>` |
| Protocolo | Solo HTTPS, TLS 1.2 |

### Comportamiento `/v1/*`

| Campo | Valor |
|---|---|
| Origen | `api` |
| Protocolo del visitante | Solo HTTPS |
| Métodos permitidos | `GET, HEAD, OPTIONS, PUT, PATCH, POST, DELETE` |
| Métodos en caché | `GET, HEAD` (inertes: la política de caché está deshabilitada) |
| Política de caché | `CachingDisabled` (administrada) |
| Solicitud al origen | `AllViewerExceptHostHeader` (administrada) |
| Cabeceras de respuesta | Misma política de seguridad que la SPA |

### Comportamiento por defecto (SPA)

Origen `spa-s3` con OAC, `GET`/`HEAD`, redirección a HTTPS y la función `SpaRouterFunction` en
`viewer-request`.

### `SpaRouterFunction`

Entrada: solicitud con URI. Salida: la misma solicitud, con URI `/index.html` si el último segmento de
la ruta no contiene `.`.

| URI de entrada | URI resultante |
|---|---|
| `/projects/123` | `/index.html` |
| `/callback` | `/index.html` |
| `/assets/app.js` | `/assets/app.js` |
| `/favicon.ico` | `/favicon.ico` |

### Salidas del despliegue

| Salida | Significado |
|---|---|
| `ApiUrl` | URL base de la API **por CloudFront**; valor de `VITE_API_BASE_URL` |
| `ApiDirectUrl` | URL directa de API Gateway; solo comparación o reversión |

## Relaciones

```text
SPA (navegador) ──HTTPS──▶ Distribución ──┬─ por defecto ─▶ S3 (OAC)
                                          └─ /v1/*       ─▶ API Gateway (HTTP API)
Parámetro SpaDomain ──▶ CORS, callback y logout (rompe el ciclo API ↔ distribución)
```

## Transición de estado (reversión)

`Acceso por CloudFront` ⇄ `Acceso directo`: se cambia `VITE_API_BASE_URL` entre `ApiUrl` y
`ApiDirectUrl` y se reconstruye y vuelve a publicar la SPA. La infraestructura no necesita cambios.
