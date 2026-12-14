# Guía de verificación: acceso a la API por CloudFront

Guía para comprobar la funcionalidad. **No se ejecutó al redactarla**: solo documentación; el
despliegue lo realiza una persona del equipo. Contrato: [contracts/api-via-cloudfront.md](contracts/api-via-cloudfront.md).
Entidades: [data-model.md](data-model.md).

## Requisitos previos

- Pila desplegada con el commit `730ef8c` y las salidas `ApiUrl` y `ApiDirectUrl`.
- Un navegador reciente con soporte del intercambio híbrido y otro sin él (o con la opción desactivada).
- Un usuario de prueba (donante) y su token de acceso.
- Para el escenario 1b, un cliente TLS con soporte del grupo `X25519MLKEM768` (por ejemplo OpenSSL 3.5 o
  superior).

Variables usadas abajo (valores de las salidas del despliegue):

```bash
CF="https://<dominio>.cloudfront.net"
DIRECT="https://<id>.execute-api.<región>.amazonaws.com/<Stage>"
TOKEN="<access token del donante>"
```

## Escenario 0: validación de la plantilla (sin AWS)

```bash
pip install cfn-lint aws-sam-translator
python scripts/validate-template.py
```

**Esperado**: todas las líneas `OK`, incluidas las nuevas: orígenes S3 con OAC, orígenes
personalizados solo HTTPS, `/v1/*` solo HTTPS y sin caché, y sin reescritura de errores de la API.
No cubre los métodos de los comportamientos adicionales (observación 3 del plan).

## Escenario 1: el tráfico usa el intercambio híbrido (SC-001)

**1a. Navegador.** Abrir `$CF`, iniciar sesión, listar proyectos. En las herramientas de desarrollo:
pestaña Red → solicitud a `/v1/projects` → dominio igual a `$CF`; pestaña Seguridad → grupo de
intercambio `X25519MLKEM768`.

**1b. Línea de comandos.**

```bash
openssl s_client -connect <dominio>.cloudfront.net:443 -groups X25519MLKEM768 </dev/null 2>&1 | grep -i "negotiated\|group"
openssl s_client -connect <id>.execute-api.<región>.amazonaws.com:443 -groups X25519MLKEM768 </dev/null 2>&1 | grep -i "negotiated\|group"
```

**Esperado**: el primero negocia `X25519MLKEM768`; el segundo no (el origen directo conserva el
intercambio clásico). Si el segundo también lo negociara, es un hallazgo que cambia la comparación de
la alternativa B.

**1c. Navegador sin soporte.** Repetir 1a: todo funciona y la conexión muestra un grupo clásico.

## Escenario 2: equivalencia de respuestas (SC-002)

Repetir cada solicitud contra `$CF` y `$DIRECT` y comparar código y cuerpo:

```bash
for B in "$CF" "$DIRECT"; do
  echo "== $B"
  curl -s -o /dev/null -w "sin token: %{http_code}\n"  "$B/v1/projects"
  curl -s -o /dev/null -w "token:     %{http_code}\n"  -H "Authorization: Bearer $TOKEN" "$B/v1/projects"
  curl -s -w "\ninexistente: %{http_code}\n" -H "Authorization: Bearer $TOKEN" "$B/v1/projects/no-existe"
done
```

**Esperado**: mismos códigos (401, 200, 404) y mismo formato de error `{ code, message, requestId }`;
solo difiere `requestId`.

Idempotencia (misma clave dos veces por CloudFront, y luego con otro cuerpo):

```bash
KEY=$(uuidgen)
curl -s -w "\n%{http_code}\n" -X POST "$CF/v1/donations" -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" -H "Idempotency-Key: $KEY" \
  -d '{"projectId":"<id>","amountCents":1000}'
```

**Esperado**: la repetición devuelve la misma respuesta; con otro cuerpo, 409.

## Escenario 3: sin caché (SC-003)

Con dos usuarios distintos, pedir el mismo recurso propio (por ejemplo el historial) por `$CF` y
revisar la cabecera `x-cache` de la respuesta.

**Esperado**: `Miss from cloudfront` o `Error from cloudfront`; nunca `Hit`, y cada usuario ve solo sus
datos.

## Escenario 4: enrutamiento de la SPA y errores de la API (SC-004)

1. Abrir `$CF/projects/1` directamente (recarga en ruta profunda): carga la SPA.
2. `curl -s -o /dev/null -w "%{http_code}" -H "Authorization: Bearer $TOKEN" $CF/v1/projects/no-existe`:
   devuelve 404 con cuerpo JSON, no 200 con HTML.
3. `curl -s -o /dev/null -w "%{http_code}" $CF/v1/projects` sin token: 401, no 200.
4. `curl -s -o /dev/null -w "%{http_code}" http://<dominio>.cloudfront.net/v1/projects`: rechazado (no
   redirige).

## Escenario 5: rendimiento (pendiente de medir)

```bash
for B in "$CF" "$DIRECT"; do
  for i in 1 2 3 4 5; do
    curl -s -o /dev/null -w "$B %{time_total}s\n" -H "Authorization: Bearer $TOKEN" "$B/v1/projects"
  done
done
```

**Esperado**: diferencia perceptible solo en la primera conexión; sin objetivo cuantitativo formal.

## Escenario 6: reversión (SC-005)

1. Poner `VITE_API_BASE_URL` = `ApiDirectUrl`, reconstruir y publicar la SPA.
2. Repetir el escenario 2 desde el navegador.

**Esperado**: comportamiento idéntico al previo al piloto; sin cambios en la API. Anotar el tiempo
total (objetivo: menos de 15 minutos). Volver a `ApiUrl` al terminar.

## Escenario 7: pruebas negativas de seguridad (T034)

Repetir por `$CF` y `$DIRECT` y comparar código y cuerpo:

- Token expirado, token alterado, token de otro app client y ID token: 401.
- Rol insuficiente (por ejemplo, token de donante en `/v1/audit`): 403.
- `donorSub`, `sub` o roles enviados en el cuerpo, la consulta o cabeceras distintas de
  `Authorization`: rechazados o ignorados; la identidad sale solo del token.

**Esperado**: mismos códigos y cuerpos por ambas rutas; el authorizer no cambió.

## Escenario 8: `OPTIONS` y redirección de la SPA (T035, T036)

```bash
curl -s -i -X OPTIONS "$CF/v1/projects" -H "Origin: $CF" -H "Access-Control-Request-Method: GET"
curl -s -I "http://<dominio>.cloudfront.net/"
```

**Esperado**: la primera llega al origen y devuelve las cabeceras de CORS; la segunda redirige a HTTPS
(a diferencia de `/v1/*`, que se rechaza).

## Registro de resultados

| Escenario | Resultado | Fecha | Persona |
|---|---|---|---|
| 0 Validación de plantilla | pendiente | | |
| 1 Intercambio híbrido | pendiente | | |
| 2 Equivalencia | pendiente | | |
| 3 Sin caché | pendiente | | |
| 4 Enrutamiento y errores | pendiente | | |
| 5 Rendimiento | pendiente | | |
| 6 Reversión | pendiente | | |
| 7 Pruebas negativas | pendiente | | |
| 8 `OPTIONS` y redirección SPA | pendiente | | |
