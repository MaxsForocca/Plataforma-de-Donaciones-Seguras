# Especificación: Auditoría y gestión de proyectos desde la web (extensión)

**Feature**: `002-audit-and-management-ui` · **Extiende**: `001-secure-donations-core` · **HU**: HU-10 (extensión) y pantallas de HU-08

## Contexto y motivación

El núcleo (001) dejó fuera `GET /v1/audit` (HU-10) y no tiene pantallas para GESTOR ni AUDITOR. Al
probar el sistema desplegado en AWS (informe de la Guía 04) solo se pudieron demostrar con la API
las funciones del gestor, y la del auditor quedó sin probar. Esta extensión cierra ambas brechas sin
debilitar ningún control: la autorización sigue decidiéndose solo en el backend.

## Historias de usuario

### US-A — Consultar auditoría (HU-10)

Como **auditor** quiero consultar los eventos críticos (creación y publicación de proyectos,
donaciones creadas, confirmadas o rechazadas, accesos denegados) filtrando por tipo y fecha, para
investigar desviaciones.

- **CA-10.1:** Solo AUDITOR (con MFA TOTP, exigido por el User Pool) obtiene eventos. DONANTE y GESTOR
  reciben 403; sin token o con un ID token, 401. La autorización se evalúa antes de validar la consulta.
- **CA-10.2:** Filtros opcionales `type` (uno o varios, separados por coma), `from` y `to` (fecha
  `YYYY-MM-DD` UTC o instante ISO-8601 UTC, ambos inclusivos) y `limit` (1–100, por defecto 50).
  Un tipo desconocido, una fecha inválida o inexistente, un rango invertido, un `limit` fuera de rango
  o cualquier otro parámetro responde 400 sin consultar la base de datos.
- **CA-10.3:** La respuesta lista los eventos más recientes primero y cumple `auditEventSchema`. El
  actor va seudonimizado (`actor:<hash>`); nunca se devuelven tokens, `sub`, claves de idempotencia,
  datos personales ni la clave interna `sk`.
- **CA-10.4:** La consulta usa `Query` por clave (`eventType` + `sk`), nunca `Scan`, y el rol de la
  Lambda solo tiene `dynamodb:Query` sobre `AuditEvents`.

### US-B — Gestionar proyectos desde la web (HU-08)

Como **gestor** quiero crear un proyecto en borrador y publicarlo desde la web, para no depender de
llamadas manuales a la API.

- **CA-08.4:** El formulario envía solo `title`, `description` y `goalAmountCents` (la meta se escribe
  en soles y se convierte a céntimos con aritmética de texto/BigInt, sin decimales de punto flotante).
  El estado, el acumulado, el id y el propietario los fija el servidor.
- **CA-08.5:** Publicar usa `PATCH /v1/projects/{id}/publish`; el 403 (sin permiso) y el 409 (ya
  publicado) se muestran con mensajes seguros, sin detalles del servidor.
- **CA-08.6:** Tras publicar, el catálogo público se vuelve a consultar.

### US-C — Navegación por rol (solo UX)

Cada rol ve en el menú solo los enlaces de sus pantallas (DONANTE: «Mis donaciones»; GESTOR:
«Gestionar proyectos»; AUDITOR: «Auditoría»). Ocultar un enlace **no es autorización**: el backend
responde 403 a quien no tenga el grupo.

## Fuera de alcance y límites conocidos

- El backend no ofrece listado de borradores: la pantalla del gestor muestra los proyectos creados en
  la sesión del navegador (se reinicia al recargar). Un listado real requeriría un nuevo endpoint
  `GET /v1/projects/manage` restringido a GESTOR.
- La consulta de auditoría no pagina: devuelve hasta 100 eventos recientes (con `limit`); quien necesite
  más acota por tipo y fecha.
- Las fechas se interpretan y muestran en UTC.
- No se escriben eventos nuevos: se consultan los que ya registran las operaciones (T020).
