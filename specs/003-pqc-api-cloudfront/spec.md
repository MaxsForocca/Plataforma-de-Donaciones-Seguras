# Especificación de la funcionalidad: Migración poscuántica del acceso a la API

**Rama de trabajo**: `feat/pqc-piloto` (no se crea ni se cambia de rama)

**Creada**: 2026-12-14

**Estado**: Implementada, verificación en curso (documenta el commit `730ef8c`)

**Extiende**: `001-secure-donations-core`, `002-audit-and-management-ui`

**Entrada**: "Migración poscuántica del acceso a la API. El navegador llama a la API en execute-api sin intercambio de claves híbrido; debe llamarla por CloudFront, que ofrece X25519MLKEM768, sin cambiar códigos ni formato de respuesta y pudiendo volver atrás."

## Contexto y motivación

Hoy el navegador de cada usuario se comunica con la API directamente en su dirección de API Gateway
(`execute-api`). Esa conexión negocia las claves de sesión con intercambio clásico, que un adversario
podría grabar hoy y descifrar en el futuro con un ordenador cuántico ("capturar ahora, descifrar
después"). La entrega de la página web (SPA) ya pasa por CloudFront, que sí ofrece el intercambio de
claves híbrido poscuántico X25519MLKEM768 a los navegadores compatibles.

Esta funcionalidad es un **piloto**: hacer que el tráfico de la API llegue por la misma dirección
de CloudFront que la SPA, para que quede protegido por el intercambio híbrido en el tramo
navegador–CloudFront, sin alterar el comportamiento observable de la API y con una vía de retorno
inmediata a la dirección directa.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia 1 - El tráfico del navegador hacia la API usa el intercambio híbrido (Prioridad: P1)

Una persona usa la SPA (donante, gestor o auditor). Todas las llamadas a `/v1/*` que hace su navegador
se dirigen al dominio de CloudFront y no al de `execute-api`.

**Por qué esta prioridad**: es el objetivo del piloto; sin ella no hay protección poscuántica del
tráfico de API.

**Prueba independiente**: con un navegador compatible, abrir la SPA, iniciar sesión y consultar
proyectos; en las herramientas de red del navegador todas las solicitudes a `/v1/*` van al dominio de
CloudFront y la conexión muestra el grupo de claves X25519MLKEM768.

**Escenarios de aceptación**:

1. **Dado** la SPA configurada con la URL de API de salida del despliegue, **Cuando** el usuario lista
   proyectos, **Entonces** la solicitud se envía al dominio de CloudFront bajo `/v1/...` y la
   conexión negocia X25519MLKEM768.
2. **Dado** un navegador sin soporte híbrido, **Cuando** el usuario usa la SPA, **Entonces** la
   conexión se establece con intercambio clásico y todo funciona igual (degradación sin errores).
3. **Dado** cualquier endpoint existente (proyectos, donaciones, historial, auditoría), **Cuando**
   se invoca a través de CloudFront, **Entonces** responde con los mismos códigos de estado, cuerpo y
   formato de error `{ code, message, requestId }` que por la dirección directa.

---

### Historia 2 - Equivalencia funcional y de seguridad de la API (Prioridad: P1)

Los consumidores de la API no deben notar diferencia: autenticación, autorización, idempotencia y
errores se comportan igual.

**Por qué esta prioridad**: el piloto no puede degradar el modelo Zero Trust ni romper contratos
existentes.

**Prueba independiente**: ejecutar la misma batería de solicitudes (con y sin token, con
`Idempotency-Key`, con ids inexistentes) por ambas rutas y comparar códigos y cuerpos.

**Escenarios de aceptación**:

1. **Dado** una solicitud sin `Authorization` o con token inválido, **Cuando** llega por CloudFront,
   **Entonces** recibe 401 con el mismo formato de error que por la ruta directa.
2. **Dado** una solicitud a un recurso inexistente (404) o prohibido (403), **Cuando** llega por
   CloudFront, **Entonces** el código y el cuerpo originales se conservan y no se sustituyen por la
   página de la SPA.
3. **Dado** `POST /v1/donations` con `Idempotency-Key`, **Cuando** se repite por CloudFront,
   **Entonces** se aplican las mismas reglas de idempotencia (misma respuesta o 409).
4. **Dado** una respuesta de la API, **Cuando** pasa por CloudFront, **Entonces** no se guarda en
   caché: cada usuario recibe solo sus propios datos.
5. **Dado** una solicitud HTTP sin cifrar, **Cuando** se dirige a `/v1/*`, **Entonces** se rechaza;
   solo se admite HTTPS.

---

### Historia 3 - La SPA sigue enrutando sus pantallas sin afectar a la API (Prioridad: P2)

Al compartir distribución, la resolución de rutas de la SPA (recarga en `/projects/123`, retorno de
`/callback`) no debe reescribir errores de la API como si fueran páginas.

**Por qué esta prioridad**: evita una regresión de navegación y de diagnóstico de errores.

**Prueba independiente**: recargar el navegador en una ruta profunda de la SPA y comprobar que carga;
provocar un 404 de la API y comprobar que sigue siendo 404 con cuerpo JSON.

**Escenarios de aceptación**:

1. **Dado** una ruta de la SPA sin extensión de archivo, **Cuando** se solicita directamente,
   **Entonces** se entrega la página principal de la SPA.
2. **Dado** una ruta de archivo estático (con extensión) inexistente, **Cuando** se solicita,
   **Entonces** no se sustituye por la página principal.
3. **Dado** un error 403 o 404 originado en la API, **Cuando** se devuelve al navegador, **Entonces**
   no se reescribe a 200 con la página de la SPA.

---

### Historia 4 - Poder volver atrás (Prioridad: P2)

Un operador puede revertir al acceso directo si el piloto da problemas, sin cambiar la API.

**Por qué esta prioridad**: es un requisito explícito de reversibilidad del piloto.

**Prueba independiente**: reconfigurar la SPA con la URL directa publicada como salida del
despliegue y comprobar que todo funciona como antes.

**Escenarios de aceptación**:

1. **Dado** el despliegue con el piloto, **Cuando** el operador consulta las salidas, **Entonces**
   dispone de la URL de API vía CloudFront (la habitual) y de la URL directa (solo para comparar o
   revertir).
2. **Dado** la SPA reconstruida con la URL directa, **Cuando** el usuario la usa, **Entonces** la
   funcionalidad es idéntica a la previa al piloto.
3. **Dado** que el dominio de CloudFront ya existe, **Cuando** se despliega el cambio, **Entonces**
   la infraestructura lo recibe como dato de configuración y no se crea una dependencia circular
   entre la API y la distribución.

### Casos límite

- Navegador sin soporte híbrido: usa intercambio clásico; sin errores ni cambios funcionales.
- Solicitudes `OPTIONS` (preflight CORS) por CloudFront: deben llegar al origen y responder con las
  cabeceras de CORS esperadas. Al ser la SPA y la API del mismo dominio, el navegador las trata como
  mismo origen.
- Cabeceras del cliente (`Authorization`, `Idempotency-Key`) deben llegar intactas al origen; el
  encabezado `Host` no se reenvía tal cual al origen.
- Métodos de escritura (`POST`, `PUT`, `PATCH`, `DELETE`) permitidos solo en `/v1/*`; la SPA estática
  sigue limitada a `GET` y `HEAD`.
- Dominio de CloudFront mal escrito en la configuración: el parámetro solo admite el patrón
  `*.cloudfront.net`.
- Redirecciones de inicio y cierre de sesión (Cognito) y orígenes CORS permitidos deben seguir
  apuntando al dominio de CloudFront.
- El tramo CloudFront–API Gateway no es protegido por X25519MLKEM768 (ver Supuestos).

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema MUST exponer la API bajo la ruta `/v1/*` del mismo dominio de CloudFront que
  sirve la SPA.
- **FR-002**: La URL base de API entregada como salida principal del despliegue MUST ser la de
  CloudFront; la SPA MUST usarla para todas las llamadas.
- **FR-003**: El sistema MUST conservar los códigos de estado, el cuerpo y el formato de error
  `{ code, message, requestId }` de todos los endpoints existentes.
- **FR-004**: El sistema MUST reenviar sin alterar `Authorization` e `Idempotency-Key`, el método, la
  cadena de consulta y el cuerpo; la autenticación y autorización siguen resolviéndose en el backend
  (CloudFront no se considera fuente de confianza).
- **FR-005**: El sistema MUST NOT almacenar en caché respuestas de `/v1/*`.
- **FR-006**: El sistema MUST aceptar solo HTTPS en `/v1/*` y en la conexión hacia el origen de la
  API; el resto del sitio sigue redirigiendo HTTP a HTTPS.
- **FR-007**: El sistema MUST permitir los métodos `GET`, `HEAD`, `OPTIONS`, `PUT`, `PATCH`, `POST` y
  `DELETE` en `/v1/*` y MUST mantener `GET` y `HEAD` únicamente para el contenido estático de la SPA.
  *Justificación*: CloudFront solo admite tres conjuntos de métodos por comportamiento: `GET`/`HEAD`,
  `GET`/`HEAD`/`OPTIONS` o los siete. Para que la API reciba `POST` (donaciones) y `PATCH` (gestión de
  proyectos) hay que habilitar los siete. La API no tiene rutas `PUT` ni `DELETE`, por lo que esos dos
  métodos llegan al origen y reciben su respuesta de error habitual; no amplían la autorización.
- **FR-008**: Los errores 403 y 404 originados en la API MUST NOT reescribirse a la página de la SPA.
- **FR-009**: El enrutamiento de la SPA MUST resolver a la página principal toda ruta cuyo último
  segmento no tenga extensión de archivo, sin intervenir en `/v1/*`.
- **FR-010**: Las respuestas de `/v1/*` MUST incluir las mismas cabeceras de seguridad que la SPA.
- **FR-011**: El dominio de CloudFront MUST proporcionarse a la plantilla como parámetro validado
  (`*.cloudfront.net`) y MUST usarse para CORS, URL de retorno y URL de cierre de sesión, evitando
  una referencia circular API–distribución.
- **FR-012**: Los despliegues MUST publicar también la URL directa de API Gateway, identificada como
  solo para comparación o reversión.
- **FR-013**: La validación automática de la plantilla (`scripts/validate-template.py`) MUST
  comprobar: orígenes S3 con control de acceso de origen, orígenes personalizados solo HTTPS,
  comportamientos adicionales solo HTTPS y sin caché, y ausencia de reescritura de errores de la API.
- **FR-014**: El cambio MUST ser reversible sin modificar código de la API ni de la autorización,
  reconfigurando la URL base de la SPA.

### Entidades clave

- **Distribución de contenido (CloudFront)**: punto de entrada único de navegador para SPA y API;
  ofrece el intercambio híbrido a los navegadores compatibles.
- **Comportamiento `/v1/*`**: regla que dirige las solicitudes de API al origen de API, sin caché y
  solo HTTPS.
- **Origen de API**: API Gateway en su etapa publicada; permanece accesible por su URL directa.
- **Regla de enrutamiento de la SPA**: lógica que sirve la página principal para rutas de la SPA.
- **Salidas del despliegue**: URL de API por CloudFront (principal) y URL directa (reversión).

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: En una sesión completa de prueba (listar proyectos, donar, consultar el historial), el
  100 % de las solicitudes `/v1/*` de la SPA se dirigen al dominio de CloudFront, y en un navegador
  compatible la conexión muestra X25519MLKEM768.
- **SC-002**: La batería de pruebas funcionales de la API produce códigos de estado y cuerpos
  idénticos por CloudFront y por la URL directa en el 100 % de los casos.
- **SC-003**: Ninguna respuesta de `/v1/*` se sirve desde caché (0 aciertos de caché en pruebas con
  dos usuarios distintos).
- **SC-004**: La recarga directa de cualquier ruta de la SPA carga correctamente en el 100 % de los
  casos y los errores 403/404 de la API se siguen recibiendo como tales.
- **SC-005**: Volver al acceso directo requiere únicamente cambiar la URL base de la SPA y
  reconstruirla (sin cambios de código de API), y se completa en menos de 15 minutos.
- **SC-006**: Los usuarios no perciben cambios funcionales: ninguna tarea existente (listar, donar, ver
  historial, auditar) requiere pasos adicionales ni muestra errores nuevos. Es un criterio
  cualitativo; la latencia adicional se informa en la evidencia, sin umbral de aceptación.
- **SC-007**: La validación de la plantilla pasa con todas las comprobaciones nuevas.

## Supuestos

- La protección poscuántica del piloto cubre solo el tramo navegador–CloudFront; el tramo
  CloudFront–API Gateway permanece con TLS 1.2 clásico (el origen sólo admite ese protocolo en la
  configuración actual) y queda fuera de alcance.
- Los navegadores compatibles son los que ya implementan X25519MLKEM768; el resto degrada a
  intercambio clásico.
- Se mantiene el certificado por defecto de CloudFront (sin dominio propio), por lo que la versión
  mínima de TLS no es configurable (límite académico ya documentado).
- La distribución de CloudFront ya está desplegada y su dominio es estable; se pasa como parámetro.
- Se conserva la URL directa de la API como vía de retorno y para comparación.
- La latencia adicional por pasar por CloudFront se mide e informa, sin umbral de aceptación.
- La política de caché deshabilitada y la política de solicitud de origen "todo salvo `Host`" son las
  gestionadas por AWS.
- Los límites de AWS Free plan y la región única de la constitución se mantienen.
- No se modifican el modelo de datos, los roles IAM de las funciones ni el JWT authorizer.
- Este documento describe un cambio ya implementado; no implica nuevos despliegues ni cambios de
  código.
