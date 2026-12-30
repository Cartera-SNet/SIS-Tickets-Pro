# Despliegue en Railway

Un solo servicio (la API NestJS, que también entrega la web compilada) más una base PostgreSQL. Todo queda en el mismo dominio, así que no hay CORS ni problemas de cookies.

El repositorio trae un `Dockerfile` en la raíz. Railway lo detecta solo y lo usa. No hay `railway.json`: Railway lo marcó como obsoleto y los servicios nuevos ya no pueden usarlo.

## Pasos

1. **Sube el repositorio a GitHub** (rama `main`).
2. En Railway: **New Project → Deploy from GitHub repo** y elige el repositorio.
3. En el servicio de la app, pestaña **Variables**, agrega solo estas dos:

   | Variable | Valor |
   |---|---|
   | `DATABASE_URL` | La cadena de Neon (con o sin pooler y `channel_binding`). Al arrancar se quita `channel_binding` y, si el host es el pooler, se usa el host directo para que Prisma no falle. También sirve `${{Postgres.DATABASE_URL}}` si la base es la de Railway. |
   | `SECRET_KEY` | un texto largo y aleatorio. Para generarlo: `openssl rand -hex 32` |

4. **Volumen** (opcional, para actas en PDF u otros archivos de disco): en el servicio, **Settings → Volumes → Add Volume**, ruta de montaje `/data`. La app lo detecta sola (`RAILWAY_VOLUME_MOUNT_PATH`). Las **evidencias de tickets** se guardan en Neon (`adjuntos.contenido` BYTEA) y ya no dependen del volumen.
5. **Settings → Networking → Generate Domain**. La app toma ese dominio sola para `WEB_ORIGIN` (enlaces de firma y verificación de actas). Si generas el dominio después del primer despliegue, haz **Redeploy** para que la app lo tome.
6. Para que el servicio duerma cuando nadie lo usa, activa **Settings → Deploy → Serverless** y deja **Healthcheck Path** vacío. Detalle en la sección «Que duerma cuando no se usa».

Con eso el despliegue arranca. No hace falta ejecutar nada a mano.

## Qué pasa al arrancar

`scripts/start.mjs` hace, en orden:

1. Verifica que existan `DATABASE_URL` y `SECRET_KEY`. Si falta alguna, se detiene y lo dice en el log.
2. Aplica las migraciones (`prisma migrate deploy`). Antes comprueba en ~40 ms si la base ya las tiene todas y, si es así, las omite (así el servicio despierta más rápido). Reintenta hasta 6 veces por si la base tarda en aceptar conexiones.
3. Si la base no tiene ningún usuario, carga los datos base y los usuarios de demostración. En los despliegues siguientes **no** vuelve a cargar nada (el seed pisaría prioridades y catálogos editados). `SKIP_SEED=true` desactiva este paso.
4. Levanta la API.

## Que duerma cuando no se usa (Serverless)

Con **Settings → Deploy → Serverless** activo, Railway apaga el contenedor cuando pasan unos 10 minutos sin tráfico saliente, y no cobra cómputo mientras duerme. Ojo: para Railway una consulta a la base de datos **cuenta como tráfico saliente**. La cola de trabajos y el temporizador de recordatorios de firma consultan la base sin parar, así que sin ayuda el servicio nunca dormiría.

Por eso, en Railway la app arranca con el **modo reposo** activo (`MODO_REPOSO=true` por defecto):

1. Cada petición real (abrir la web, usar la API, un mensaje de WhatsApp) cuenta como uso. `/health` no cuenta.
2. Tras `REPOSO_MINUTOS` (3 por defecto) sin uso, la app detiene la cola y cierra las conexiones a la base.
3. Sin tráfico saliente, Railway duerme el servicio unos 10 minutos después. En total, **unos 13 minutos tras el último uso**.
4. La siguiente petición lo despierta. La primera tarda unos segundos y puede mostrar un 502 una vez: recarga y entra.

Qué esperar:

- **Una pestaña abierta mantiene el servicio despierto**, porque el navegador mantiene una conexión en tiempo real. Ciérrala si quieres que descanse.
- Cualquier cosa que llame a tu URL (monitores, pings, rastreadores) también lo mantiene despierto.
- Mientras duerme no corren los recordatorios de firma de actas ni el cierre automático por plazo; al despertar se ponen al día. Los envíos de WhatsApp pendientes se procesan al despertar.
- Si usas WhatsApp real y necesitas recordatorios puntuales de madrugada, no uses Serverless: pon `MODO_REPOSO=false` y desactiva el interruptor en Railway.
- Neon también suspende su cómputo tras unos minutos sin consultas, así que se ahorra en los dos lados. La primera consulta tras una pausa puede tardar un segundo más.

## Entrar en modo demostración

Con las variables por defecto los adaptadores están en `mock` y `AUTH_MODE=dev`. La pantalla de ingreso lista los usuarios de prueba y se entra con un clic:

| Usuario | Rol |
|---|---|
| Ana Gómez | Solicitante |
| Luis Pérez | Técnico |
| Marta Ruiz | Administradora |

> **Seguridad.** `AUTH_MODE=dev` permite entrar como cualquier usuario **sin contraseña**. Con una URL pública, cualquiera que la conozca entra como administrador. Úsalo solo con datos ficticios. La API lo recuerda en el log al arrancar en producción.

## Pasar a datos reales

No cargues pacientes ni datos reales hasta cambiar esto:

| Variable | Valor |
|---|---|
| `AUTH_MODE` | `oidc` (desactiva el ingreso sin contraseña) |
| `ESCULAPIO_MODE` | `real` (necesita que `ESCULAPIO_BASE_URL` sea alcanzable desde Railway) |
| `GOOGLE_AUTH_MODE` | `real`, con `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` y `GOOGLE_REDIRECT_URI=https://<tu-dominio>/auth/google/callback` |
| `WHATSAPP_MODE` | `real`, con `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET` y un `WHATSAPP_VERIFY_TOKEN` propio |
| `LLM_MODE` | `real`, con `LLM_PROVIDER=anthropic`, `LLM_API_KEY` y `LLM_MODEL` (o, con otro proveedor, `LLM_BASE_URL`, `LLM_API_KEY` y `LLM_MODEL`) |
| `SMTP_HOST` | Servidor de correo de los avisos, con `SMTP_PORT` (587), `SMTP_USER`, `SMTP_PASSWORD` y `SMTP_FROM`. Sin correo configurado, los envíos quedan fallidos. |
| `RESEND_API_KEY` | Alternativa por HTTPS si el plan bloquea SMTP. Usa `SMTP_FROM` como remitente. |

El webhook de WhatsApp queda en `https://<tu-dominio>/webhook/whatsapp`.

Con `AUTH_MODE=oidc` no hay ingreso de demostración. Antes de cambiarlo, deja definidos los usuarios reales (ingreso por Esculapio o Google, o `SKIP_SEED=true` y carga directa en la base).

## Ingreso con Google (Gmail)

Esculapio sigue siendo la **vía principal** de ingreso. El correo (Google) es la **segunda vía**, solo para empresas externas: la persona toca «Continuar con Google», elige su cuenta en la lista de Google y entra; no se escribe el correo ni se pide contraseña (Google confirma la identidad).

El ingreso con correo está **apagado por defecto**: el botón no aparece y sus rutas responden «no disponible». Para encenderlo pon `GOOGLE_AUTH_ACTIVO=si` y sigue los pasos de abajo (con `GOOGLE_AUTH_MODE=real` para cuentas reales). Para apagarlo de nuevo, quita la variable o ponla en `no`; no se pierde nada del código.

1. En [Google Cloud Console](https://console.cloud.google.com/) crea (o abre) un proyecto, entra a **APIs y servicios → Pantalla de consentimiento de OAuth** y configúrala (tipo *Externo* si los usuarios no son de un solo dominio). Los permisos que se piden son solo `openid`, `email` y `profile`.
2. En **Credenciales → Crear credenciales → ID de cliente de OAuth**, tipo **Aplicación web**. En *URI de redireccionamiento autorizados* agrega **exactamente** `https://<tu-dominio>/auth/google/callback` (con `https`, sin barra final).
3. En Railway → Variables del servicio de la API:

| Variable | Valor |
|---|---|
| `GOOGLE_AUTH_ACTIVO` | `si` (sin esta variable el ingreso con correo queda apagado) |
| `GOOGLE_AUTH_MODE` | `real` |
| `GOOGLE_CLIENT_ID` | el ID de cliente de Google |
| `GOOGLE_CLIENT_SECRET` | el secreto de cliente (solo en Railway, nunca en el código ni en el chat) |
| `GOOGLE_REDIRECT_URI` | `https://<tu-dominio>/auth/google/callback`, idéntica a la del paso 2 |
| `GOOGLE_ALLOWED_DOMAINS` | **ya no se usa.** Los dominios permitidos se administran en la app: Configuración → Dominios permitidos (guardados en la base de datos) |

4. Redeploy y prueba: Ingreso → pestaña «Empresa externa» → **Continuar con Google** → elige una cuenta de un dominio permitido → vuelve a la mesa y entra directo (si es la primera vez, se crea su cuenta en la empresa del dominio). Un correo de otro dominio (por ejemplo @gmail.com) recibe el aviso «Este correo no tiene acceso».

Si la pantalla de consentimiento está en modo *Pruebas*, solo entran los correos agregados como *usuarios de prueba*; para abrirlo a todos hay que publicarla.

Solo se aceptan correos que Google marca como verificados. En `mock` se usa el correo escrito en la pantalla (sin cuenta real de Google).

## Variables opcionales

| Variable | Para qué |
|---|---|
| `WEB_ORIGIN` | Si usas un dominio propio en vez del de Railway. |
| `UPLOAD_DIR`, `STORAGE_DIR` | Carpetas de adjuntos y actas. Con volumen se resuelven solas. |
| `SESSION_TTL_HOURS` | Duración de la sesión (8 por defecto). |
| `TRUST_PROXY_HOPS` | Saltos de proxy de confianza. En Railway queda en 1 sin configurar. |
| `SKIP_SEED` | `true` para no cargar datos base en una base vacía. |
| `ESCULAPIO_MODE` | `real` para consultar Esculapio; `mock` (por defecto) usa un servidor de prueba. |
| `ESCULAPIO_API_KEY` | Clave que Esculapio exige en el header `X-Api-Key`. Obligatoria con `ESCULAPIO_MODE=real`; sin ella, los servidores no cargan. Guárdala solo en Variables de Railway. |
| `ESCULAPIO_CATALOGO_USUARIO`, `ESCULAPIO_CATALOGO_CLAVE` | Usuario de Esculapio que ve **todos** los servidores y empresas. Con él se arma la lista completa de servidores y empresas (Usuarios y roles, selector del inicio). Sin ellos solo se guardan las empresas vistas en los ingresos. |
| `ESCULAPIO_INSECURE_TLS` | `true` (por defecto) no verifica el certificado de Esculapio. Ponlo en `false` cuando el certificado sea válido. |
| `MODO_REPOSO` | En Railway queda en `true`. Ponlo en `false` si no usas Serverless o necesitas tareas en segundo plano las 24 horas. |
| `REPOSO_MINUTOS` | Minutos sin uso antes de soltar la base (3 por defecto). |

## Verificar que el deploy es el commit nuevo

1. En GitHub, copia los primeros 7–12 caracteres del último commit de `main`.
2. Abre `https://<tu-dominio>/health`. Debe responder algo como:
   `{"estado":"ok","commit":"73b8aa5…","construidoEn":"…"}`.
3. Si `commit` no coincide (o `/api/preventivo/tipos` da 404), Railway **no** está sirviendo ese `main`.
4. En el servicio: **Settings → Source** (repo `Cartera-SNet/SIS-Tickets-Pro`, rama `main`, auto-deploy ON) → pestaña **Deployments** → **Redeploy** del último o **Deploy** manual. Si el deploy falla, abre los logs del build.

## Asistente con inteligencia artificial

Sin estas variables el asistente (ASIS) funciona como antes. Para encenderlo con inteligencia artificial, en Variables del servicio:

**Con Claude (Anthropic) — la opción recomendada:**

| Variable | Valor |
|---|---|
| `LLM_MODE` | `real` |
| `LLM_PROVIDER` | `anthropic` |
| `LLM_API_KEY` | La clave de la cuenta de Anthropic (se paga por uso). Solo en Variables de Railway; nunca en el repositorio ni en el chat |
| `LLM_MODEL` | Nombre del modelo de Claude. Por ejemplo `claude-sonnet-5-5` (mejor calidad) o `claude-haiku-5-5` (más económico y rápido). Acepta imágenes |
| `AGENTE_PANTALLA` | `si` para mostrar el botón «Mostrar mi pantalla». Vacío o `no`: apagado |

`LLM_BASE_URL` no hace falta con Anthropic (usa `https://api.anthropic.com/v1/`).

**Con otro proveedor** que use el formato «chat completions»: deja `LLM_PROVIDER` vacío y pon `LLM_BASE_URL` (con su `/v1` si lo usa), `LLM_API_KEY` y `LLM_MODEL`.

Si el asistente no responde, mira el log: la línea `agente_ia_sin_respuesta` trae lo que contestó Anthropic (`401` clave mala o sin permiso, `404` modelo que no existe, `429` demasiadas consultas o sin saldo).

Con `LLM_MODE=real`, el chat de ASIS deja adjuntar una foto del fallo de TI. Esa foto sí se envía al modelo y no se guarda en la base ni en el log. «Mi pantalla» sigue siendo aparte: **antes de poner `AGENTE_PANTALLA=si`**, quien responde por los datos debe autorizarlo, porque la captura puede mostrar lo que haya abierto en el equipo. El texto de las consultas también sale hacia el proveedor.

El tope de consultas diario y mensual se cambia en Configuración → Agente IA.

WhatsApp también acepta una foto JPG o PNG del fallo y se la pasa a ASIS cuando el modelo está encendido. Si no puede bajarla, el log trae `whatsapp_foto_no_leida`.

En `docs/variables-railway.example.env` está la lista completa de variables, con los secretos como «pega aquí».

## Cómo leer el log

Cada evento importante sale como una línea de JSON con `level` (`info`, `warn` o `error`) y `message`; Railway muestra ese nivel. En **Deploy Logs** puedes filtrar con `level:error` o buscar por `evento`:

| `evento` | Qué significa |
|---|---|
| `arranque_variables_faltantes` | Falta `DATABASE_URL` o `SECRET_KEY`. El mensaje dice cuáles. |
| `arranque_migraciones_fallidas` | No se pudieron aplicar las migraciones. El motivo está en las líneas de Prisma justo arriba. |
| `arranque_seed_fallido` | Falló la carga de datos base. |
| `arranque_api_fallida` / `error_fatal` | La API no pudo iniciar o cayó por un error sin capturar. Trae el tipo de error y las primeras líneas de la pila. |
| `error_en_peticion` | Una petición respondió 500 o más. Trae `requestId`, `method`, `route`, `status`, `usuarioId` y la causa. El `requestId` también le llega a quien vio el error en pantalla. |
| `arranque_migracion_danada` | Un archivo de migración tiene un carácter invisible, BOM o comillas curvas. Si se aplicara, Prisma quedaría en P3009 y la web en 502. El arranque se detiene antes de tocar la base; `problemas` dice qué archivo y qué línea. |
| `arranque_migracion_fallida_p3009` | Prisma tiene una migración marcada como fallida y no aplica más. Es la causa del 502. Ver `docs/ERRORES-QUE-TUMBAN-EL-SITIO.md`. |
| `api_escuchando` | Informativo: la API arrancó. `puerto` es el puerto en el que escucha. Si la web da «Application failed to respond» (502), en **Settings → Networking** el puerto del dominio debe ser ese; si el dominio apunta al 3000, define `PORT=3000` en Variables; si no definiste `PORT`, Railway asigna otro y el dominio no lo encuentra. |
| `aviso_configuracion` | Aviso de configuración (por ejemplo `ESCULAPIO_MODE=mock`). No es un fallo. |
| `esculapio_no_disponible` | Esculapio no respondió o rechazó la consulta. |
| `esculapio_ingreso` | (info) Una consulta de ingreso a Esculapio terminó. Trae `ruta`, `ms` en total y, por servidor, cuántos milisegundos tardó y si respondió. Sirve para saber si la lentitud al ingresar viene de Esculapio. |
| `esculapio_servidor_sin_respuesta` | (warn) Un servidor de Esculapio no respondió durante el ingreso; el campo `servidor` dice cuál y `causa` el motivo. Si otro servidor acepta la clave, la persona entra igual. |
| `google_ingreso_fallido` | Aviso: Google no confirmó el ingreso. `causa` trae lo que respondió Google: `invalid_grant` (código vencido o repetido, normalmente un reintento), `invalid_client` (`GOOGLE_CLIENT_ID` o `GOOGLE_CLIENT_SECRET` mal puestos) o `redirect_uri_mismatch` (la URI de Railway no es idéntica a la de Google Cloud). La persona ve «No pudimos confirmar tu cuenta de Google». |
| `catalogo_esculapio_actualizado` | (info) La lista de servidores y empresas se actualizó. Trae cuántas empresas dio cada servidor. |
| `catalogo_esculapio_servidor_fallo` | (warn) Un servidor no respondió al armar la lista; los demás se guardan igual. `servidor` y `causa` dicen cuál y por qué. |
| `catalogo_esculapio_vacio` | (warn) Ningún servidor devolvió empresas: revisa `ESCULAPIO_CATALOGO_USUARIO` y `ESCULAPIO_CATALOGO_CLAVE`. |
| `sesion_inactiva` | (info) Se cerró la sesión de una persona (no administradora) por 24 horas sin usar el programa. Trae `usuario`. |
| `casos_liberados` | (info) Un técnico se desactivó o dejó de ser técnico y sus casos abiertos quedaron sin responsable. Trae `persona` y `cantidad`. |
| `aviso_casos_liberados_fallo` | (warn) No se pudo avisar a los administradores de los casos liberados; `causa` dice por qué. |
| `google_dominio_rechazado` | Info: alguien intentó ingresar con Google con un correo cuyo dominio no está permitido (por ejemplo `gmail.com`). Trae `dominio`, nunca el correo. Si es una persona del grupo, agrega su dominio en Configuración → Dominios permitidos. |
| `dominio_agregado` / `dominio_cambiado` / `dominio_quitado` | Info: un administrador cambió la lista de dominios permitidos. Trae `dominio` y `actor` (id de quien lo hizo). |
| `accesos_esculapio_cambiados` | Info: un administrador cambió los servidores o empresas de Esculapio de una persona. Trae `usuarioId`, `actor`, y cuántos servidores y empresas quedaron. |
| `catalogo_empresas_error` | Aviso: no se pudo guardar la lista de empresas que devolvió Esculapio. El ingreso sigue; revisa la base (`causa`). |
| `agente_ia_sin_respuesta` | Aviso: el asistente no pudo consultar el modelo. `causa` trae lo que respondió el proveedor (clave mala, sin saldo, modelo que no existe o no acepta imágenes). Revisa `LLM_PROVIDER`, `LLM_API_KEY` y `LLM_MODEL` (y `LLM_BASE_URL` si no usas Anthropic). |
| `whatsapp_foto_no_leida` | Aviso: llegó una foto por WhatsApp y no se pudo bajar de Meta, o no era JPG/PNG de hasta 2,5 MB. ASIS pide la foto otra vez o que cuenten la falla. |
| `asis_ticket_sin_respuesta` | (warn) ASIS no pudo consultar el modelo al atender un ticket de un solicitante; el caso pasa a un técnico. `causa` trae lo que respondió el proveedor. Revisa `LLM_*`. |
| `asis_ticket_error` | (error) Falló la atención de ASIS en un ticket. Trae `ticketId` y la causa; el caso queda para un técnico. Sin `ticketId`, falló la revisión de casos que esperan a ASIS. |
| `aviso_usuario_nuevo_fallo` | (warn) No se pudo avisar a los administradores que entró un usuario nuevo. La persona entra igual. `causa` trae el motivo. |
| `correo_enviado` | (info) Salió un correo de aviso. `proveedor` dice `smtp` o `resend`. |
| `correo_fallido` | (warn) El servicio de correo rechazó o no respondió. La cola lo reintenta. |
| `correo_sin_configurar` | (warn) Había un correo en la cola pero falta configurar SMTP o Resend. |
| `tickets_cancelados` | Informativo: un administrador canceló `cantidad` tickets (`numeros`). El motivo queda en cada ticket. |
| `super_administradores` | Informativo: al arrancar, la marca de super administrador se igualó a la lista del código. `marcados` y `quitados` dicen cuántas cuentas cambiaron. |
| `super_administradores_fallo` | Aviso: no se pudo revisar esa lista al arrancar (normalmente la base aún no respondía). Se reintenta en el próximo arranque. `causa` trae el motivo. |
| `ingreso_sede_fallo` | Aviso: no se anotó la sede con la que entró una persona. Entra igual; su administrador podría no verla en Usuarios hasta su próximo ingreso. |
| `nombres_normalizados` | Informativo: al arrancar, se corrigieron las mayúsculas de `cambiados` nombres de personas ya guardados («ANIBAL CASTRO» → «Anibal Castro»). Aparece una vez y no se repite. |
| `nombres_normalizados_fallo` | Aviso: no se pudo revisar los nombres al arrancar (normalmente la base aún no respondía). No afecta el servicio; se reintenta en el próximo arranque. `causa` trae el motivo. |
| `acta_logo_no_disponible` | Aviso: no se pudo leer el logo de la empresa para el acta. El acta se genera igual, con el nombre escrito. Revisa `apps/web/public/logos-empresas/empresas.json`. |

Las contraseñas de la base y los parámetros secretos se reemplazan por `***` antes de escribir el log. Los errores de **build** (compilación) salen en **Build Logs**, no en Deploy Logs: la línea con `error TS…` indica el archivo y la línea exacta. Los errores que ocurren en el navegador no llegan a este log.

## Si algo falla

| Síntoma en el log | Causa y arreglo |
|---|---|
| La web no muestra Crear plan / preventivo nuevo | El contenedor quedó en un commit viejo. Revisa `/health` y haz Redeploy (arriba). |
| `Faltan variables obligatorias: ...` | Falta `DATABASE_URL` o `SECRET_KEY` en el servicio. |
| `No se pudieron aplicar las migraciones` | `DATABASE_URL` mal escrita o la base no está activa. Revisa que la referencia apunte al servicio de PostgreSQL. |
| El servicio nunca pasa a «Sleeping» | Revisa que Serverless esté activo y que no haya una pestaña abierta ni un monitor llamando a la URL. En el log debe aparecer «Sin actividad: se detienen la cola y las conexiones a la base» unos minutos después del último uso. Si no aparece, comprueba que `MODO_REPOSO` no esté en `false`. |
| `/health/ready` responde 503 | La app vive pero no alcanza la base. `/health` solo dice que el proceso está vivo. |
| Las evidencias antiguas (antes de Neon) no abren | Se subieron a disco efímero; pídelas de nuevo. Las nuevas viven en `adjuntos.contenido`. |
| Las actas en PDF desaparecen tras desplegar | Falta el volumen en `/data` (las evidencias de tickets ya van a Neon). |
| Error de Prisma con `libssl` | La imagen ya instala OpenSSL. Si cambias el `Dockerfile`, conserva ese paso. |

## Probar la imagen en tu equipo

```bash
docker build -t sis-tickets .
docker run --rm -p 3000:3000 \
  -e DATABASE_URL="postgresql://sis:sis@host.docker.internal:5432/sis_tickets" \
  -e SECRET_KEY=prueba sis-tickets
```

## 502 por migración fallida (P3009)

Si la web da 502 y el log trae `arranque_migracion_danada` o `arranque_migracion_fallida_p3009`, sigue `docs/ERRORES-QUE-TUMBAN-EL-SITIO.md`: explica la causa (archivo de migración con carácter invisible), cómo repararlo en Neon y cómo evitarlo.

