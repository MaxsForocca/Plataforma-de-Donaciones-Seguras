# Investigación: Migración poscuántica del acceso a la API

Cada decisión indica qué se **verificó en el repositorio** (commit `730ef8c`) y qué es **conocimiento
externo no verificado en esta sesión**. Lo segundo debe confirmarse en la documentación vigente de AWS
antes de usarlo para decidir.

## D1. Exponer la API como segundo origen de la distribución existente

- **Decisión**: añadir el origen `api` y el comportamiento `/v1/*` a la distribución de la SPA.
- **Verificado**: el origen apunta a `${HttpApi}.execute-api.${AWS::Region}.amazonaws.com` con
  `OriginPath: /${Stage}`, `https-only` y `TLSv1.2`; el comportamiento no usa caché
  (`CachingDisabled`), reenvía todo salvo `Host` (`AllViewerExceptHostHeader`), admite siete métodos,
  solo HTTPS y aplica la misma política de cabeceras de seguridad que la SPA.
- **Motivo**: es el cambio mínimo que lleva el tráfico del navegador a un punto de entrada que ofrece
  el intercambio híbrido, sin tocar el código de la API.
- **Métodos HTTP (FR-007)**: CloudFront solo admite `GET`/`HEAD`, `GET`/`HEAD`/`OPTIONS` o los siete
  métodos. La API necesita `POST` y `PATCH`, de modo que hay que habilitar los siete. La API no tiene
  rutas `PUT` ni `DELETE`; esos métodos llegan al origen y reciben el error habitual, sin ampliar la
  autorización.
- **Alternativas**:
  - *Segunda distribución solo para la API*: aislaría errores y permitiría políticas distintas, pero
    obligaría a un segundo dominio `cloudfront.net`, CORS entre dominios (hoy es mismo origen) y más
    configuración de Cognito. Descartada por complejidad sin beneficio para el piloto.
  - *Dominio propio con certificado de ACM*: permitiría fijar la versión mínima de TLS, pero está
    fuera del alcance académico (comentario en la plantilla).

## D2. Dominio de CloudFront como parámetro (`SpaDomain`)

- **Decisión**: pasar el dominio como parámetro con patrón `^[a-z0-9]+\.cloudfront\.net$`.
- **Verificado**: sustituye cuatro usos de `!GetAtt SpaDistribution.DomainName`/`!Ref` (CORS de la
  función, CORS de la HTTP API, callback y logout de Cognito). La distribución ahora depende de la API
  (origen) y, si la API dependiera de la distribución, CloudFormation vería un ciclo.
- **Alternativas**: dividir en dos pilas (más piezas que mantener) o usar un dominio propio (fuera de
  alcance). Se aceptó el parámetro; su costo es el valor fijo por defecto (riesgo 6 del plan).

## D3. Sustituir `CustomErrorResponses` por una CloudFront Function

- **Decisión**: función `viewer-request` solo en el comportamiento por defecto que reescribe a
  `/index.html` toda ruta cuyo último segmento no contiene un punto.
- **Verificado**: las respuestas de error personalizadas se aplican a toda la distribución, por lo que
  habrían convertido en 200 con HTML los 403/404 de la API. La función no se asocia a `/v1/*`.
- **Alternativas**: mantener las reglas de error (rompería la API); mover la API a otra distribución
  (ver D1).
- **Límite conocido**: una ruta de archivo estático sin extensión se serviría como página de la SPA.

## D4. Validación automática de la plantilla

- **Decisión**: ajustar `validate-template.py` para separar orígenes S3 y personalizados y revisar los
  comportamientos adicionales.
- **Verificado**: comprueba OAC en orígenes S3, HTTPS en orígenes personalizados, HTTPS exclusivo y
  política sin caché en cada comportamiento adicional y ausencia de reglas de error con origen de API.
  No comprueba los métodos de los comportamientos adicionales ni que la función de rutas quede fuera de
  `/v1/*` (observaciones 3 y 4 del plan).

## D5. Alternativa B: migrar a API REST

- **Decisión**: no migrar.
- **Verificado en el repositorio**: hoy es HTTP API (`AWS::Serverless::HttpApi`) con authorizer JWT
  (`JwtConfiguration`: emisor y audiencia), scopes por ruta, throttling por defecto de 10 req/s y ráfaga
  de 20, y registro de acceso. La constitución fija "API Gateway HTTP API con JWT authorizer" como stack
  aprobado.
- **Conocimiento externo no verificado**:
  - La API REST usa eventos de formato distinto al de la HTTP API (cargas de versión 1.0 y 2.0) y su
    authorizer nativo para Cognito no es el JWT authorizer; implicaría reescribir adaptadores,
    declaración de scopes y probablemente los mensajes de error de la pasarela.
  - Los puntos de enlace de API REST regionales y optimizados para borde tienen opciones propias de
    política de TLS; si alguno ofrece hoy el intercambio híbrido **debe confirmarse**. Si no lo ofrece,
    migrar no cumple el objetivo; si lo ofrece, la ventaja es acortar la cadena a un solo salto.
  - Costos y cuotas del plan gratuito difieren entre HTTP y REST.
- **Rechazo**: costo alto (código, contrato, constitución) para un beneficio no demostrado. Se
  reconsidera si AWS documenta el intercambio híbrido en el endpoint de la API y se quiere eliminar el
  tramo clásico CloudFront–API Gateway.

## D6. Alternativa C: firmar recibos con ML-DSA

- **Decisión**: diferir y tratar como funcionalidad separada.
- **Verificado en el repositorio**: no hay "recibo" ni "receipt" en código, documentos ni contratos. El
  recurso más cercano es la donación (`donationSchema` con estado), y las donaciones son simuladas.
- **Análisis**:
  - ML-DSA (FIPS 204) es una firma digital: da autenticidad e integridad a un documento, pero **no
    cifra** ni cambia el intercambio de claves; no mitiga "capturar ahora, descifrar después". Es un
    objetivo distinto al de esta especificación.
  - Requeriría definir el recibo (campos, expiración, quién verifica), dónde vive la clave privada y
    cómo se distribuye la pública.
  - *Conocimiento externo no verificado*: AWS KMS ofrece claves ML-DSA para firma y Node.js 24 puede
    incluir soporte nativo según su versión menor; ambos deben confirmarse. Una clave de KMS genera
    costo mensual y exigiría un rol IAM mínimo (`kms:Sign`) por función, conforme al principio I.
  - Un recibo firmado de una donación simulada no debe parecer un comprobante de pago real; la
    constitución prohíbe procesar pagos reales.
- **Alternativas de firma**: firma clásica (Ed25519/ECDSA), más sencilla pero no poscuántica; firma
  híbrida (clásica + ML-DSA), más robusta durante la transición.

## D7. Verificar el intercambio de claves

- **Decisión**: la prueba primaria es la herramienta de red del navegador (pestaña de seguridad de la
  conexión), más una prueba de línea de comandos con un cliente TLS que soporte el grupo híbrido.
- **Motivo**: la validación de plantilla no demuestra que se negocie X25519MLKEM768; solo la conexión
  real lo hace. Esto se documenta como escenario del [quickstart](quickstart.md).
- **Alternativa**: confiar solo en la documentación de CloudFront. Rechazada: no deja evidencia.

## D8. CloudFront sin registro de acceso

- **Decisión**: no habilitar el registro de acceso de CloudFront en el piloto; queda aceptado.
- **Verificado**: la distribución no declara registro de acceso. La HTTP API conserva su registro de
  acceso en CloudWatch Logs (`ApiAccessLogGroup`, sin IP, cabeceras ni claims) y las funciones y
  `AuditEvents` siguen registrando como antes.
- **Motivo**: toda solicitud que llega al backend sigue quedando registrada en CloudWatch Logs, que es
  la evidencia que usa el modelo Zero Trust del proyecto; el registro de CloudFront añadiría un bucket
  y datos con IP de visitantes.
- **Consecuencia aceptada**: no hay registro de lo que CloudFront rechaza antes de llegar al origen
  (por ejemplo HTTP en `/v1/*` o los 403 de archivos estáticos inexistentes).
- **Revisión**: si se quiere ese registro, se reevalúa como cambio aparte con política de retención y
  sin datos personales (constitución, principio I).

## Resumen de incógnitas resueltas

| Incógnita del contexto técnico | Resolución |
|---|---|
| ¿Cómo evitar el ciclo API–distribución? | Parámetro `SpaDomain` (D2) |
| ¿Cómo no romper los errores de la API? | Función de rutas solo en el comportamiento por defecto (D3) |
| ¿Se debe migrar a API REST? | No por ahora (D5) |
| ¿Se debe firmar con ML-DSA? | Diferido, es otro objetivo (D6) |
| ¿Cómo se prueba? | Validador + comparación de respuestas + inspección de la conexión (D4, D7) |
| ¿Se registra el tráfico de CloudFront? | No; aceptado, la API sigue registrando (D8) |

No quedan marcadores `NEEDS CLARIFICATION`.
