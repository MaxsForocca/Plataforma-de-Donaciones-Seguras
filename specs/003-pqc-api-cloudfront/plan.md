# Plan de implementación: Migración poscuántica del acceso a la API

**Rama de trabajo**: `feat/pqc-piloto` (el script de preparación reporta `003-pqc-api-cloudfront`, que es solo el nombre de la carpeta; no se creó ni cambió ninguna rama)

**Fecha**: 2026-12-14 | **Especificación**: [spec.md](spec.md)

**Entrada**: cambio real del commit `730ef8c` en `infra/template.yaml` y `scripts/validate-template.py`.

**Alcance de este plan**: solo documentos. La implementación ya existe; este plan la describe, la contrasta con dos alternativas y define cómo verificarla. No se modifica código ni se despliega nada.

## Resumen

El navegador llamaba a la API en `execute-api`, que negocia claves con intercambio clásico. El commit
`730ef8c` añade a la distribución de CloudFront que ya sirve la SPA **un segundo origen** (la API) y
**un comportamiento `/v1/*`** que lo usa. La SPA recibe como `VITE_API_BASE_URL` el dominio de
CloudFront, de modo que el tramo navegador–CloudFront puede negociar X25519MLKEM768. La API, sus
rutas, el authorizer y los formatos de respuesta no cambian. La URL directa sigue publicada como
salida (`ApiDirectUrl`) para comparar o revertir.

Para que el cambio no rompiera nada hubo que resolver tres efectos colaterales, todos presentes en el
commit: (1) el dominio de CloudFront pasa a ser el parámetro `SpaDomain`, porque la distribución ahora
depende de la API y referenciarla desde la API crearía un ciclo; (2) las `CustomErrorResponses` de la
SPA (403/404 → `index.html`) se sustituyen por una CloudFront Function `SpaRouterFunction`, porque
esas reglas son de toda la distribución y habrían reescrito los errores de la API; (3) el validador de
plantilla se ajusta a la nueva forma de la distribución.

## Contexto técnico

**Lenguaje/versión**: YAML de AWS SAM (`infra/template.yaml`); Python 3 para `scripts/validate-template.py`; función de CloudFront en `cloudfront-js-2.0`. El código de la API (TypeScript, Node.js 24) no cambia.

**Dependencias principales**: CloudFront, API Gateway HTTP API, S3 con OAC, Cognito (sin cambios). Validador: `cfn-lint` y `aws-sam-translator`.

**Almacenamiento**: N/A (no hay datos nuevos).

**Pruebas**: `python scripts/validate-template.py` (sin AWS); comparación de respuestas por ambas rutas; inspección de la conexión en el navegador. Ver [quickstart.md](quickstart.md).

**Plataforma de destino**: AWS, una región, plan Free, stage `academic` (y `prod`).

**Tipo de proyecto**: aplicación web (SPA + API serverless); este cambio es solo de infraestructura.

**Objetivos de rendimiento**: sin objetivo cuantitativo nuevo; el salto adicional por CloudFront no debe ser perceptible (a medir, ver Pendientes).

**Restricciones**: sin dominio propio (certificado por defecto de CloudFront, TLS mínimo no configurable); origen de API solo `TLSv1.2`; cero caché en `/v1/*`; solo HTTPS en `/v1/*`.

**Escala/alcance**: 2 archivos modificados (+55/−15 líneas en la plantilla, +8/−1 en el validador).

## Verificación de la constitución

*Puerta: debe cumplirse antes de la investigación y se reevalúa tras el diseño.*

| Principio / restricción | Evaluación |
|---|---|
| I. Zero Trust estricto | **Cumple.** CloudFront no se trata como fuente de confianza: el JWT authorizer y el RBAC siguen en el backend y la URL directa sigue activa con la misma validación. `Authorization` se reenvía por la política `AllViewerExceptHostHeader`. |
| II. Sin Bootstrap/Next.js | No aplica. |
| III. Dinero en céntimos | No aplica; el cuerpo de las solicitudes no se transforma. |
| IV. Idempotencia atómica | **Cumple.** `Idempotency-Key` y el cuerpo pasan intactos; la lógica no cambia. |
| V. Tokens de corta duración | **Cumple.** Sin cambios; las URL de retorno y cierre de sesión siguen en el dominio de CloudFront. |
| Stack aprobado: "API Gateway HTTP API con JWT authorizer" | **Cumple** con la opción implementada. **Incumpliría** la alternativa B (API REST) y exigiría enmendar la constitución. |
| AWS Free plan, una región | **Cumple** (CloudFront ya estaba). La alternativa B añade riesgo de costo. |
| Errores `{ code, message, requestId }` | **Cumple**; se verifica en el escenario 2 de la Historia 2. |
| Logs sin datos sensibles | **Cumple**, con una brecha de observabilidad anotada abajo. |

**Resultado de la puerta**: sin violaciones; no se requiere tabla de complejidad.

Tras el diseño de la fase 1 el resultado no cambia: no se añaden datos, roles IAM ni dependencias.

## Comparación de las tres alternativas pedidas

Detalle y fuentes de cada afirmación en [research.md](research.md). Resumen:

| Criterio | A. Segundo origen en CloudFront (implementada) | B. Migrar a API REST | C. Firmar recibos con ML-DSA |
|---|---|---|---|
| ¿Qué amenaza cubre? | Confidencialidad del tráfico frente a "capturar ahora, descifrar después" en el tramo navegador–CloudFront | Depende de si el endpoint de la API REST ofrece intercambio híbrido; **no verificado** | Autenticidad e integridad a largo plazo de un documento; **no** protege el tráfico |
| ¿Cumple el objetivo de la especificación? | Sí (Historias 1 y 2) | Solo si se confirma el soporte híbrido; no es seguro | No: otro objetivo |
| Cambios de código de la API | Ninguno | Sí: eventos de formato distinto, authorizer y rutas | Sí: nuevo caso de uso, nueva clave y nuevo campo |
| Cambios de contrato | Ninguno | Riesgo en errores del authorizer y de la pasarela | Campo nuevo en respuesta o recurso nuevo |
| Compatibilidad con la constitución | Total | Requiere enmendar el stack aprobado | Requiere definir recibo y custodia de la clave |
| Reversibilidad | Inmediata: cambiar la URL base de la SPA | Costosa | Fácil de desactivar si es opcional |
| Costo y Free plan | Sin recursos nuevos de pago | Riesgo de costo | Una clave de gestión de claves tiene costo mensual |
| Estado | Hecha | Descartada por ahora | Diferida; ver abajo |

**Decisión**: mantener A. Descartar B mientras no exista evidencia de que resuelve algo que A no
resuelve. Diferir C a una funcionalidad aparte, porque en el repositorio **no existe el concepto de
"recibo"** (no hay coincidencias en código ni en documentos) y firmar es un objetivo distinto al del
piloto.

## Estructura del proyecto

### Documentación (esta funcionalidad)

```text
specs/003-pqc-api-cloudfront/
├── spec.md
├── plan.md                  # este archivo
├── research.md              # decisiones y alternativas
├── data-model.md            # entidades de configuración
├── quickstart.md            # guía de verificación
├── contracts/
│   └── api-via-cloudfront.md
├── checklists/requirements.md
└── tasks.md                 # lo genera /speckit-tasks (no se crea aquí)
```

### Código fuente (raíz del repositorio)

```text
infra/template.yaml          # parámetro SpaDomain, SpaRouterFunction, origen "api", comportamiento /v1/*, salidas
scripts/validate-template.py # comprobaciones para orígenes S3/personalizados y comportamientos extra
```

**Decisión de estructura**: se conserva la estructura existente del monorepo; el cambio vive solo en
infraestructura y en su validador.

## Observaciones sobre el cambio real

Hallazgos al leer el diff, para tratarlos en `tasks.md` o aceptarlos explícitamente:

1. **El tramo CloudFront–API Gateway no es poscuántico.** El origen declara `TLSv1.2`. El piloto cubre
   solo el primer tramo. Ya figura en los supuestos de la especificación.
2. **La URL directa sigue accesible.** Un cliente puede saltarse CloudFront y negociar con intercambio
   clásico. Es deliberado (reversión) y no debilita la autorización, pero el piloto no obliga a usar el
   camino protegido.
3. **El validador verifica métodos solo en el comportamiento por defecto.** La comprobación
   `set(behavior["AllowedMethods"]) == {"GET","HEAD"}` se aplica a `DefaultCacheBehavior`. Los
   comportamientos adicionales se validan en protocolo y política de caché, pero no en sus métodos. El
   requisito FR-007 queda sin comprobación automática.
4. **La comprobación de errores es débil.** `"CustomErrorResponses" not in distribution or not
   api_origins` pasa siempre que no existan reglas de error; no detecta una función de CloudFront que
   reescriba rutas `/v1/*`. Hoy es suficiente porque la función solo está asociada al comportamiento
   por defecto.
5. **El CORS de la HTTP API no declara `PUT` ni `DELETE`**, mientras que CloudFront los permite en
   `/v1/*`. No hay rutas con esos métodos; si se añaden, habrá que ampliar CORS y el contrato.
6. **El dominio de CloudFront es un valor fijo por defecto** (`d348jtx3xcjr7t.cloudfront.net`). Si la
   distribución se recrea, hay que pasar el dominio nuevo o se rompen CORS, callback y cierre de sesión.
7. **Falta registro de acceso en CloudFront.** El registro de la API no guarda IP ni cabeceras y
   sigue funcionando, pero no queda evidencia de lo que CloudFront rechaza antes del origen. Se acepta
   en el piloto (ver D8 en [research.md](research.md)).
8. **`/v1` sin barra final** cae en el comportamiento por defecto y devuelve la página de la SPA. No
   hay ruta `/v1` en la API, por lo que es inocuo.

## Pendientes (fuera de este documento)

- Confirmar en un navegador con soporte que la conexión negocia X25519MLKEM768 (quickstart, escenario 1).
- Medir la latencia adicional frente a la URL directa (quickstart, escenario 5).
- Decidir si se amplía el validador para cubrir las observaciones 3 y 4.
- Evaluar C como funcionalidad `004` si el equipo define qué es un recibo.
