# Manual de configuración · SIS Mesa de Ayuda

Cómo está armado el proyecto, qué variables usar y cómo se relacionan tickets, chat, evidencias y despliegue.

**Imágenes:** [`docs/manual/`](./manual/). Guía de uso: [`MANUAL-USUARIO.md`](./MANUAL-USUARIO.md). Despliegue detallado: [`railway.md`](./railway.md).

---

## 1. Arquitectura

![Arquitectura del proyecto](./manual/arquitectura.svg)

| Pieza | Tecnología | Rol |
|---|---|---|
| Web | React + Vite + Ant Design | UI, cookies de sesión, Socket.IO cliente |
| API | NestJS | REST `/api`, webhook WhatsApp, PDF de actas |
| Tiempo real | Socket.IO | Rooms por ticket y por usuario (toasts, chat, listas) |
| Base | Neon Postgres + Prisma | Tickets, mensajes, adjuntos (`BYTEA`), catálogos |
| Host | Railway (un servicio) | API + `dist/` de la web en el mismo dominio |
| Auth | `dev` / OIDC / Google | Sesión por cookie |

Monorepo aproximado:

```
apps/api   → NestJS + Prisma
apps/web   → React (Vite)
packages/  → tipos y utilidades compartidas
docs/      → manuales y guías
```

Remotos de trabajo:

| Remoto | Destino |
|---|---|
| `origin` | `Cartera-SNet/SIS-Tickets-Pro` → rama `main` |
| `ogaza` | `Ogaza-Jussef/SIS-Tickets` → rama `backup/pro` |

---

## 2. Flujo técnico de un ticket

![Ciclo de vida](./manual/ciclo-ticket.svg)

1. **Creación** → `POST` tickets; se emite evento de lista + toast.
2. **Chat** → mensajes (texto y/o multipart de evidencia) → sala del ticket + destinos del otro participante.
3. **Evidencias** → se guardan en Neon (`adjuntos.contenido`), no en disco efímero de Railway.
4. **Escalamiento** → valida nivel (N2→solo N3), motivo, acciones y `asignadoA`.
5. **Solución** → estado `RESUELTO`; vigilancia cierra a las 24 h si no hay respuesta.
6. **Confirmación / rechazo** → `CERRADO` o reabre.
7. **Acta** → PDF desde seguimiento con datos ya registrados del ticket.

---

## 3. Variables de entorno (mínimo)

Obligatorias en Railway:

| Variable | Para qué |
|---|---|
| `DATABASE_URL` | Cadena Neon (o Postgres de Railway). Al arrancar se limpia `channel_binding` y se ajusta el pooler para Prisma. |
| `SECRET_KEY` | Firma de sesión. Generar: `openssl rand -hex 32` |

Automáticas / opcionales:

| Variable | Nota |
|---|---|
| `WEB_ORIGIN` | En Railway se toma del dominio generado. Forzar si usas dominio propio. |
| `AUTH_MODE` | `dev` (demo clic) · `oidc` (producción). |
| `SESSION_TTL_HOURS` | Por defecto 8. |
| `SKIP_SEED` | `true` para no cargar usuarios demo en base vacía. |
| `UPLOAD_DIR` / `STORAGE_DIR` | Actas/PDF en disco; con volumen Railway en `/data` se resuelven solas. |
| `TRUST_PROXY_HOPS` | En Railway queda en 1. |

Integraciones (modo `mock` por defecto → `real` cuando haya credenciales):

| Prefijo | Uso |
|---|---|
| `WHATSAPP_*` | Agente N1 por WhatsApp |
| `LLM_*` | Modelo del asistente ASIS (`LLM_PROVIDER=anthropic` para Claude) |
| `GOOGLE_*` / OIDC Esculapio | Login real |
| `ESCULAPIO_*` | Directorio / identidad institucional |

Arranque (`scripts/start.mjs`): valida env → `prisma migrate deploy` → seed solo si no hay usuarios → levanta API.

---

## 4. Configuración dentro de la app (Administrador)

Pantalla **Configuración**:

| Área | Qué controla |
|---|---|
| Sedes / categorías / prioridades | Catálogos del formulario de ticket |
| Usuarios y roles | Quién ve qué en el menú. Las personas nuevas entran como Solicitante «sin rol asignado» y el administrador recibe el aviso `usuario_nuevo`; allí busca, filtra y asigna el rol. Al pasar a alguien a Técnico empieza con N1, N2 y N3 y el administrador le quita los que no apliquen |
| Matriz de notificaciones | Quién recibe avisos por evento (incluye `tecnico_solicitado` y `usuario_nuevo`) |
| Agente IA | Comportamiento y supervisión WhatsApp |
| Plantillas | Textos de actas / mensajes |

### ASIS en los tickets de solicitantes

Cuando un solicitante crea un ticket, ASIS lee primero el título, lo que escribió y «¿Cómo te afecta?» («Quién atiende: Asistente de IA»). No vuelve a preguntar el impacto. Con ITIL 4 distingue un incidente de una solicitud y, si hay un paso sencillo y seguro, lo da aunque la prioridad sea alta. Decide: si es algo sencillo da 3 pasos como máximo, sin comandos ni herramientas técnicas; si requiere técnico, avisa a la mesa y no intenta resolver. Si el caso se abre desde el chat, la prioridad sale de lo que la persona ya contó: si no dijo que no puede trabajar, no queda en alta. ASIS siempre se presenta en su primer mensaje. El solicitante puede tocar «Ya quedó» (cierra el caso) desde la primera respuesta, y «Pedir un técnico» aparece después de la segunda respuesta de ASIS (el administrador recibe el aviso `tecnico_solicitado`). Mientras no haya técnico asignado, «Quién atiende» muestra «Asistente de IA». Al asignarse un técnico, ASIS se retira y el solicitante recibe el aviso con su nombre. Sin modelo configurado (`LLM_*`), ASIS solo usa los artículos de la base de conocimiento; si no hay uno que sirva, el caso pasa a un técnico. Respeta los topes `tope_diario_agente` y `tope_mensual_agente`. Los tickets sin título (anteriores a este cambio) piden un título al solicitante al ingresar.

La persona puede adjuntar una foto del fallo (equipo, red, impresora o mensaje de error) al crear el ticket o en la conversación. Con el modelo encendido, ASIS mira esa foto. En el chat flotante, técnicos y administradores tienen el botón «Foto». «Mi pantalla» sigue aparte y solo aparece con `AGENTE_PANTALLA=si`.

Cambios de catálogo afectan el próximo ticket creado; no reescriben historial.

---

## 5. Tiempo real y notificaciones

![Chat / toasts](./manual/chat-whatsapp.svg)

- Un **único** Socket.IO por sesión (`TiempoRealProvider`). Se cierra al salir y solo deja escuchar los tickets que la persona puede ver (ver sección 36).
- Eventos típicos: nuevo ticket en bandeja, nuevo mensaje, cambio de estado, notificación.
- Toasts con timbre (Web Audio); clic → detalle del ticket en pestaña hilo.
- Las notificaciones del panel usan el mismo enlace a la conversación.

Si el chat no sincroniza: recargar una vez; si persiste, revisar que no haya varios sockets abiertos o un proxy cortando WebSocket.

---

## 6. Evidencias y límites

- Subida preferida: **multipart** (evita body JSON enorme).
- Límite de body en API ~ **8 MB** (Railway).
- Lectura: `GET` de adjuntos sirve desde Neon (BYTEA ↔ base64).
- Evidencias antiguas subidas solo a disco efímero pueden no abrirse tras redeploy; las nuevas viven en la base.

---

## 7. Escalamiento y cierre (reglas de negocio)

![Escalamiento](./manual/escalamiento.svg)

![Confirmación](./manual/confirmacion.svg)

| Regla | Detalle |
|---|---|
| Escalamiento | Motivo + acciones + asignado; sin bajar de nivel; N2→N3 |
| Solución | Técnico marca resuelto; solicitante confirma/rechaza |
| Auto-cierre | 24 h sin respuesta del solicitante |
| Acta | N2/N3 desde Seguimiento; verificación pública por código |

---

## 8. Despliegue rápido (Railway)

1. Conectar repo `main` a Railway (usa el `Dockerfile` raíz).
2. Variables: `DATABASE_URL`, `SECRET_KEY`.
3. (Opcional) Volumen `/data` para PDFs de actas.
4. Generate Domain → Redeploy si el dominio se creó después.
5. Healthcheck: `/health`.

Detalle paso a paso: [`docs/railway.md`](./railway.md).

**Producción real:** pasar `AUTH_MODE=oidc` (u otro no-dev) antes de cargar datos sensibles. Con `dev`, cualquiera con la URL entra sin contraseña.

---

## 9. Desarrollo local

```bash
# En la raíz del monorepo (ajusta según package manager del repo)
pnpm install   # o npm / yarn según el proyecto
# Configura .env con DATABASE_URL y SECRET_KEY (no subir .env)
pnpm dev       # API + web según scripts del package.json
```

No commits con `.env`, contraseñas ni cadenas de conexión. Respaldo local previo a cambios grandes: carpeta `backup/AAAA-MM-DD-HHMM-version-anterior/` (no se sube al remoto).

---

## 10. Checklist de puesta en marcha

- [ ] Neon / Postgres con `DATABASE_URL` válida  
- [ ] `SECRET_KEY` fuerte  
- [ ] Dominio Railway y `/health` en verde  
- [ ] Login demo OK (Ana / Luis / Marta) o auth real configurada  
- [ ] Crear ticket → aparece en bandeja sin F5  
- [ ] Chat bidireccional + toast con sonido  
- [ ] Adjuntar evidencia y verla al reabrir el ticket  
- [ ] Escalar con asignación  
- [ ] Marcar solucionado → confirmar / rechazar  
- [ ] (N2/N3) Generar acta desde seguimiento

## 11. Pantalla de inicio por rol y escala de la web

- **Inicio por rol:** cada rol ve su propio panel. Lo alimenta `GET /api/panel/mio` (cualquier usuario con sesión; devuelve solo lo que le corresponde a su rol). El técnico ve únicamente sus casos y los de sus niveles en su sede; el administrador ve toda la mesa. `GET /api/panel` (reportes) sigue pidiendo `reportes.ver`.
- **Base de conocimiento:** solo la ve el administrador (`kb.aprobar`).
- **Manual por rol:** textos en `apps/web/src/pages/manual-datos.ts`. Después de cambiarlos, ejecutar `npm run manual` para regenerar `MANUAL_DE_USUARIO.md`.
- **Escala:** el tamaño base de la web crece con el ancho de pantalla (entre 14 y 18 px) y todo se mide en `rem`, así se ve igual de proporcionado en cualquier resolución de PC. Los colores y medidas de antd se escalan desde `apps/web/src/ui/escala.ts`.

## 12. Informe en Excel (Reportes)

- **Ruta:** `GET /api/reportes/informe-excel?desde=AAAA-MM-DD&hasta=AAAA-MM-DD` (sin fechas = todo el historial). Pide el permiso `reportes.ver`, que hoy solo tiene el administrador; cuando exista el rol administrativo basta con darle ese permiso en `PERMISOS_POR_ROL` (`packages/shared`).
- **Código:** cuentas en `apps/api/src/modules/reportes/informe-datos.ts`, dibujo del libro en `informe-excel.ts`, fechas en `informe-fechas.ts` (días completos en hora de Colombia). Usa la librería `exceljs` y el logo de `apps/web/public/logos-empresas/sis.png`.
- **Hojas:** Resumen, Solicitudes (detalle, con filtros), Categorías, Áreas y sedes, Equipos, Técnicos, Distribución, Por mes y día, Preventivos y Cómo leerlo.
- **Límites:** el detalle trae hasta 20 000 solicitudes (las más recientes). Cada descarga queda en el log como `informe_excel_generado` (cantidad de filas y tamaño), sin datos personales.
- **Colores:** verde azulado y lima del logo para la estructura; verde, ámbar y rojo solo como semáforo; grises de apoyo.

## 13. Ingreso: servidor y empresa

- **Todas las personas, administradores incluidos,** ven usuario, contraseña y servidor, con el botón «Conectar»; después eligen la empresa y pulsan «Ingresar». Solo se consulta el servidor elegido.
- `POST /api/auth/esculapio/conectar` acepta `servidor` como dato opcional; la pantalla siempre lo envía. Sin él, el sistema usa los servidores donde la persona ya está registrada (y, si es nueva, todos).
- Cuando hay que consultar varios servidores se hace al mismo tiempo: tarda lo que tarde el más lento.
- Cada consulta deja en el log un evento `esculapio_ingreso` con los milisegundos totales y por servidor (ver `docs/railway.md`). Si ingresar tarda, esa línea dice si la demora es de Esculapio.
- Un fallo de contraseña cuenta como un solo intento aunque se hayan probado varios servidores. Si un servidor está caído se registra `esculapio_servidor_sin_respuesta` y se sigue con los demás.
- La empresa elegida define el servidor del usuario; dos servidores con el mismo código de empresa no se confunden.
- El rol de administrador se asigna en Configuración, «Usuarios y roles». La primera vez que alguien entra es solicitante.

### Usuarios únicos

- Un usuario de Esculapio existe **una sola vez**, sin importar mayúsculas, espacios ni servidor: `Victor.Yepes`, `victor.yepes` y ` VICTOR.YEPES ` son la misma persona.
- Lo garantiza la base de datos con el índice `usuarios_usuario_esculapio_unico` (migración `20261211210000_usuario_unico`). Si el usuario ya existe, el ingreso **carga el registro que ya estaba** (con su rol, sus tickets y su historial) y no crea otro. Al entrar se actualiza el servidor y la sede con los que ingresó.
- Si dos ingresos del mismo usuario nuevo coinciden, la base rechaza el segundo y el sistema usa el que quedó creado.
- Un usuario desactivado no vuelve a crearse: al intentar entrar ve «Este usuario está desactivado. Comunícate con el administrador.»
- La migración se detiene con un mensaje claro si en la tabla ya hubiera usuarios repetidos; en ese caso hay que unirlos antes de volver a desplegar. Al momento de escribir esto la base no tenía ninguno.
- Dos personas distintas con el mismo nombre de usuario en servidores distintos de Esculapio contarían como la misma. Por eso conviene que los nombres de usuario sean únicos entre servidores.


## 14. Empresas externas

Las empresas que no están en la API de Esculapio se crean en **Configuración → Empresas externas**.

- Cada empresa externa es una fila de `sedes` con `es_externa = true` (más `nit` y `contacto`). Su nombre siempre se guarda en MAYÚSCULAS y no se repite.
- Sus personas son usuarios con `externa = true`, de su propia empresa (no se pueden cambiar de empresa). Nacen como solicitantes, pero en **Usuarios, áreas y roles** se les puede dar cualquier rol (solicitante, técnico con sus niveles, o administrador): lo único distinto es el acceso. Entran por la pestaña «Empresa externa» del ingreso, con **correo o usuario y clave propia**. Nunca pasan por Esculapio ni usan servidores, y las cuentas del grupo no entran por ese formulario.
- La clave se guarda solo como huella (scrypt). El administrador nunca la ve. Dos formas de dar acceso: **enlace** de un solo uso que vence a las 48 horas (`/crear-clave?token=…`) o **clave temporal** que la persona cambia al entrar. El enlace se copia a mano: el sistema todavía no envía correos.
- «¿No puedes entrar?» en el ingreso avisa a los administradores (aviso «Pidieron un enlace nuevo»); ellos generan un enlace o clave nueva.
- Límite de intentos: 5 fallos en 10 minutos bloquean 15 minutos, por IP y por cuenta.
- El equipo técnico ve y atiende los casos de las empresas externas aunque sean de otra sede. La lista pública de empresas del ingreso no muestra las externas.
- Migración: `20261215190000_empresas_externas` (usa `IF NOT EXISTS`, se puede repetir sin daño).

## 15. Ingreso con Google por dominios

El ingreso con Google solo funciona para correos de los **dominios permitidos**. La lista está en la base de datos (tabla `dominios_permitidos`) y la administra quien tenga el permiso de administrar usuarios, en **Configuración → Dominios permitidos**.

- **Solo empresas externas:** las empresas del grupo ya **no** ingresan con Google (usan su usuario de Esculapio). El botón «Continuar con Google» solo sale en la pestaña «Empresa externa», y la API rechaza con 403 («Las empresas del grupo ingresan con su usuario de Esculapio.») cualquier correo cuyo dominio no sea de una empresa externa; `POST /api/auth/google/completar` (elegir empresa y área) ya siempre responde 403.
- **Dominios:** cada dominio va ligado a una empresa externa (obligatorio, p. ej. `@salud-net.com` → SALUD NET DE COLOMBIA SAS). La pantalla «Dominios permitidos» solo lista y crea dominios de empresas externas; las filas antiguas de dominios del grupo (`@clinicacampbell.com`, `@clinicacampbell.com.co`) quedan en la base pero no se muestran ni dan acceso.
- **Empresa por dominio:** quien se registra con un correo de ese dominio queda en esa empresa externa.
- **Rol:** quien se registra por primera vez es siempre solicitante. Si `gmail_requiere_aprobacion` no es `false` (por defecto, sí lo requiere), queda pendiente hasta que un administrador lo apruebe.
- **Correos no permitidos** (por ejemplo @gmail.com): no pueden ingresar ni registrarse, aunque ya estuvieran registrados con ese correo. La pantalla muestra «Este correo no tiene acceso».
- **Correos públicos** (Gmail, Outlook, Hotmail, Yahoo, iCloud…) no se pueden agregar a la lista.
- **Una cuenta por correo:** quien ya tiene cuenta de empresa externa con clave entra con Google a la misma cuenta; la clave sigue sirviendo. Un correo de una persona del grupo no puede usarse en una empresa externa.
- **Seguridad:** el dominio se revisa dos veces (al iniciar y al volver de Google, con el correo que Google confirma); solo se aceptan correos verificados por Google; las personas desactivadas no entran; tras 5 correos rechazados desde la misma IP se bloquea 15 minutos; quien ya tiene empresa no puede cambiarla desde este ingreso.
- **Variables en Railway:** `GOOGLE_AUTH_ACTIVO=si`, `GOOGLE_AUTH_MODE=real`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` y `GOOGLE_REDIRECT_URI` (idéntica a la registrada en Google Cloud). `GOOGLE_ALLOWED_DOMAINS` ya no se usa.

## 16. Servidores y empresas de Esculapio por persona

En **Configuración → Usuarios, áreas y roles** las columnas **Servidor** y **Empresa** definen a cuáles de Esculapio puede entrar cada persona.

- **Sin nada asignado** (la tabla dice «Todos» / «Todas»): entra a cualquier servidor y empresa, como antes.
- **Con servidores:** solo esos servidores y todas las empresas de ellos. **Con empresas:** solo esas (primero se elige el servidor; las empresas disponibles son las de los servidores elegidos). Pueden ser varios de cada uno.
- **No aplica** a administradores ni a personas de empresas externas (la tabla muestra «—»).
- **En el ingreso:** al escribir el usuario, la lista de servidores se acorta (`GET /api/auth/servidores?usuario=`). Al conectar, la clave solo se prueba en los servidores permitidos; un servidor no permitido responde «Tu usuario no tiene acceso a ese servidor» y sin empresas permitidas, «Tu usuario no tiene empresas asignadas». Se vuelve a revisar al elegir la empresa.
- **Origen de las empresas:** Esculapio solo entrega las empresas a quien ingresa con su clave, así que cada ingreso guarda las empresas que devolvió en la tabla `empresas_esculapio`, y de ahí elige el administrador. Una empresa aparece en la lista cuando alguien con acceso a ella ya ingresó una vez (el administrador que ve todo las llena al ingresar).
- **Tablas:** `usuarios_servidores`, `usuarios_empresas_esculapio` y `empresas_esculapio`; migración `20261215210000_accesos_esculapio` (usa `IF NOT EXISTS`, se puede repetir sin daño). Cada cambio queda en el historial y en el log (`accesos_esculapio_cambiados`).
- **Sesiones abiertas:** un cambio vale desde el próximo ingreso; no cierra la sesión que la persona ya tiene.

## 17. Tabla de usuarios: activar, desactivar y filtros

- La tabla muestra: nombre (con «Grupo» o «Externo» debajo), estado, rol, niveles, servidor, empresa y el **lápiz**. El área y la sede ya no se ven en la fila; siguen guardadas en la base y se leen en la ventana del lápiz.
- **Lápiz:** abre la ventana de la persona con «Activo» (interruptor) y «Jefe de área». Desactivar guarda `activo = false` y `deleted_at` (la persona no puede entrar y sus sesiones dejan de servir); activar quita ambos. Cambiar solo el rol **no** reactiva a nadie. Un administrador no puede desactivarse a sí mismo (403).
- **Filtros:** `GET /api/usuarios?estado=activos|inactivos|todos` (por defecto `activos`) y `sinRol=1`. Una persona con `deleted_at` se devuelve siempre como inactiva. La lista trae hasta 500 personas y la pantalla las pagina de 10 en 10.

## 18. Borrar tickets, asignar solo a técnicos y entrenamiento de ASIS

- **Reemplazado por «Cancelar ticket» (sección 42).** Lo que sigue queda como historia. **Borrar tickets:** permiso nuevo `tickets.borrar` (solo ADMINISTRADOR). `POST /api/tickets/borrar` con `{ ids, confirmacion }`; la confirmación debe ser «Confirmar» (sin importar mayúsculas). Es un borrado lógico: `deleted_at` y el nuevo `deleted_by_id` (quién lo borró); además se añade una fila `ticket_borrado` al historial con los datos previos, y el log trae `tickets_borrados` (actor, cantidad, números). Migración `20261215220000_tickets_borrado_por` (idempotente, se aplica sola al desplegar).
- **Asignación:** los tickets solo se asignan o escalan a técnicos activos (`rol = TECNICO`); la lista de la pantalla solo trae el nombre. «Carga del equipo» tampoco incluye administradores. Los tickets que ya estaban asignados a un administrador no se tocan.
- **Entrenamiento de ASIS:** `apps/api/src/modules/agente-ia/conocimiento-ti.ts` guarda guías cortas (impresoras, Wi-Fi/DNS, Outlook, lentitud, pantalla azul, OneDrive, Teams, VPN, cuentas, phishing, conceptos ITIL) y la guía de tono con frases de atención. En cada consulta solo se agregan los 1–2 temas que se parecen al texto de la persona. A quien no es técnico solo se le dan pasos sin comandos. Para ampliar: añade un tema a `TEMAS` (palabras, pasos sencillos, pasos técnicos). El modelo no navega en vivo: el conocimiento se carga aquí. Fuentes (paráfrasis, no copia): soporte de Microsoft (cola de impresión, Wi-Fi, Outlook, rendimiento, pantalla azul, OneDrive), guías de DNS y ITIL 4 (mesa de servicio, incidentes).
- Las búsquedas en la base de conocimiento publicada ahora usan hasta 4 palabras de la consulta, no solo la primera.

## 19. Inicio compacto, empresa del administrador y cuentas de Google

- **Inicio:** solo la pantalla de inicio se compactó (cifras en 3 columnas, avisos en franja, barra «Casos por nivel»); las demás pantallas no cambian. «Casos por nivel» cuenta solo casos abiertos.
- **Empresa:** el administrador ve «Todas las empresas» en el encabezado y puede filtrar el inicio con un selector. `GET /api/panel?sede=<id>` y `GET /api/panel/mio?sede=<id>` aceptan el filtro; solo se aplica a administradores y solo si el valor tiene formato de identificador (si no, se ignora).
- **Google:** solo empresas externas (ver §15). La dirección de autorización lleva `prompt=select_account`, así Google siempre muestra la lista de cuentas. El texto «Antes de usar…» de esa pantalla usa el nombre de la app configurado en Google Cloud → Branding.
- El logo «G» del botón verde «Continuar con Google» se ve blanco.

## 20. Alerta de errores que tumban el sitio (502)

- La causa del 502 que ya ocurrió: una migración con un carácter invisible (BOM) al inicio falló, Prisma la dejó marcada como fallida (P3009) y ya no aplicó ninguna más; la app no arrancó.
- **Guarda automática:** `scripts/verificar-migraciones.mjs` (`npm run verificar:migraciones`) revisa BOM, caracteres invisibles, espacios raros, comillas curvas, archivos vacíos y nombres inválidos. Corre en `npm run build` (el despliegue falla antes de publicar y la versión anterior sigue arriba), en `npm test`, en el CI y al arrancar (`scripts/start.mjs`, con línea `error` en el log).
- **Aviso para cualquier IA o persona:** `AGENTS.md`, `CLAUDE.md`, `.cursor/rules/migraciones.mdc`, `.github/copilot-instructions.md`, `apps/api/prisma/migrations/LEEME.md` y la primera línea de `schema.prisma` mandan a leer `docs/ERRORES-QUE-TUMBAN-EL-SITIO.md` y a avisar a la persona «Esto puede causar el error 502» antes de hacer un cambio riesgoso.
- Reparación y otros errores de arranque: `docs/ERRORES-QUE-TUMBAN-EL-SITIO.md`.

## 21. Permisos de los roles y empresas en la tabla de usuarios

- **Permisos:** viven en la tabla `roles_permisos`. Antes solo se cargaban con la base vacía (seed), por eso un permiso nuevo del código (como `tickets.borrar`) no le llegaba a un sistema ya en uso y el administrador no veía los botones de borrar. Ahora `sincronizarPermisos` (`apps/api/src/modules/auth/sincronizar-permisos.ts`) agrega al arrancar los permisos que falten, sin quitar ninguno; el log trae `permisos_sincronizados`. Si falla, sale un `warn` (`permisos_sincronizados_fallo`).
- **Regla:** un permiso nuevo se agrega en `packages/shared/src/index.ts` (`PERMISOS` y `PERMISOS_POR_ROL`); no hace falta migración.
- **Usuarios → columna Empresa:** la lista muestra el nombre completo con su código (`C30 - Fundacion Campbell`, y el servidor si hay varios) y ya elegida la persona ve el código (`C30`). El nombre sale tal como lo entrega Esculapio.
- **Accesos directos del inicio:** `/tickets?ver=vencidos` y `/tickets?ver=sin-asignar` abren la bandeja ya filtrada (con la barra «Mostrando solo… · Ver todos»); el filtro se aplica en la pantalla sobre los casos que el usuario puede ver. La lista de empresas de Usuarios usa filas compactas para verse completa sin barra de desplazamiento.

## 22. Catálogo completo de Esculapio, empresa exacta, Google sin correo y diseño final

- **Empresa exacta en el encabezado:** la sesión guarda la empresa elegida al ingresar (`sesiones.empresa_codigo`). `resolver` la busca en el catálogo (`empresas_esculapio`, con el servidor de la persona) y devuelve `sedeCodigo` y `empresaNombre`; el encabezado y «Sistema en vivo» muestran, por ejemplo, `CCSO - Fundacion Campbell`, no el código guardado de la sede (`C30`). El administrador del grupo sigue viendo «Todas las empresas»; el de una empresa externa ve la suya.
- **Catálogo completo (todos los servidores y empresas):** antes solo se guardaban las empresas que devolvía el ingreso de cada persona, así que quien tenía un solo servidor dejaba la lista incompleta. Ahora `AccesosEsculapioService.actualizarCatalogo` consulta **todos** los servidores con un usuario fijo de Esculapio que ve todo. Variables de Railway: `ESCULAPIO_CATALOGO_USUARIO` y `ESCULAPIO_CATALOGO_CLAVE`. Corre al arrancar y, al abrir Usuarios y roles, como mucho cada 15 minutos. Guarda las empresas en `empresas_esculapio` y crea la sede (con su ubicación «General») de cada empresa que aún no exista, para que el selector del inicio las muestre todas. Sin esas variables el sistema sigue como antes y el log trae un `aviso_configuracion`. Eventos del log: `catalogo_esculapio_actualizado` (info, cuántas empresas por servidor), `catalogo_esculapio_servidor_fallo` (warn, un servidor no respondió; los demás se guardan igual), `catalogo_esculapio_vacio` (warn, revisa usuario y clave), `catalogo_esculapio_fallo` (warn, Esculapio no entregó los servidores).
- **Varios servidores:** en Usuarios, la lista de empresas sale agrupada bajo el nombre de cada servidor cuando la persona tiene más de uno.
- **Carga del equipo (Asignación):** en vez de la sede muestra «Tipo» (Grupo o Externo) y «Rol». `GET /api/tickets/asignacion/carga` trae `externa` y `rol` por técnico.
- **Administrador de empresa externa:** `permisosSegunOrigen` (paquete compartido) le quita `kb.aprobar`, `configuracion.editar`, `catalogos.editar`, `usuarios.administrar` y `tickets.borrar`. Se aplica en `resolver`, así que vale para el menú, las rutas de la web y los controladores de la API. Para cambiar la lista edita `PERMISOS_SOLO_DEL_GRUPO` en `packages/shared/src/index.ts`.
- **Google sin escribir el correo:** `POST /api/auth/google/iniciar` acepta el cuerpo vacío. Google muestra su lista de cuentas (`prompt=select_account`) y, al volver, `callbackGoogle` revisa el dominio de la cuenta elegida (solo empresas externas; si la persona sí escribió un correo, debe ser el mismo). La pestaña «Empresa externa» del ingreso tiene el formulario de correo o usuario y clave, y debajo el botón «Continuar con Google».
- **Diseño:** `apps/web/src/diseno-final.css` se importa al final y unifica campos, buscadores, listas desplegables (también las etiquetas de varias opciones), casillas y botones en el tema claro y el oscuro; los grupos de botones de una fila miden lo mismo (`--acc-ancho`). El modal «Crea tu clave» se rediseñó (el estilo viejo de `.modal-nombre` aplastaba el campo de contraseña).
- **Encabezados de tabla:** barra con esquinas redondeadas y degradado, igual en todos los paneles (`.tabla-sis th` en `diseno-final.css`, variables `--th-*` para claro y oscuro).
- **Tablas en todos los paneles:** celdas de ANS, estado, nivel y canal siempre en una línea; la bandeja y Empresas externas caben sin barra horizontal a 1366 px; las tablas llegan al borde del cuadro (sin hueco a la derecha); «Solicitudes descartadas» pasó a filas con botón alineado; los estados de «Agente IA» son etiquetas compactas.

## 23. Respuestas cortas del asistente (ASIS)

- Las reglas viven en `apps/api/src/modules/agente-ia/agente-experto.ts` (`PROMPT_EXPERTO`) y `conocimiento-ti.ts` (`GUIA_DE_ATENCION`, `GUIA_DE_ATENCION_CASO`), y para los casos en `apps/api/src/modules/tickets/asis-ticket.ts` (`PROMPT_ASIS_TICKET`).
- Chat: 2 a 4 líneas, un paso o una pregunta por mensaje (máximo 3 pasos), sin saludos ni resúmenes, sin repetir lo que dijo la persona y solo extenderse si piden detalle. Si no está seguro, lo dice y recomienda abrir un caso; no inventa comandos ni causas.
- Casos: máximo 60 palabras y 3 pasos.
- Red de seguridad: el modelo Claude responde con `max_tokens` de 500 (antes 1024). Si algún día se necesitan respuestas más largas, súbelo en `adapters/proveedores.ts`.
- No requiere variables nuevas en Railway.

## 24. Técnicos ven solo lo suyo y desplegables completos

- **Alcance del técnico:** `dondeTickets` (`apps/api/src/modules/auth/reglas-acceso.ts`) deja ver al técnico solo los tickets donde es responsable o solicitante. Ya no ve los de su nivel ni los sin asignar: los reparte el administrador desde «Asignar tickets». La regla vale para la bandeja, el detalle, las actas y la auditoría. Si un técnico escala su ticket a otra persona, deja de verlo.
- **Desplegables:** `App.tsx` aplica `popupMatchSelectWidth={false}` y `virtual={false}` a todo el sistema: la lista se abre con el ancho de su opción más larga y sin scroll interno (hasta 24 rem). Estilos en `diseno-final.css`.
- **Asunto de la bandeja:** ocupa todo el espacio libre antes de «Categoría» (mínimo 11 rem) y solo se corta con «…» si de verdad no cabe; al pasar el cursor se ve completo.

## 25. Empresa externa limitada, bajas de técnicos, historial y bandeja nueva

- **Administrador de empresa externa:** `dondeTickets` le deja ver solo los tickets de su empresa (`sedeId`). El inicio (`panel.module.ts`) fuerza su empresa y oculta el selector. Pierde también «Reportes»: el permiso nuevo `reportes.globales` (solo del grupo, incluido en `PERMISOS_SOLO_DEL_GRUPO`) protege `/api/reportes` y la página. Inventario, Preventivo y Actas siguen con `reportes.ver` y todavía no filtran por empresa para un administrador externo.
- **Técnico dado de baja:** `UsuariosController.editar` llama a `liberarCasos` cuando un técnico se desactiva o cambia de rol. Sus tickets abiertos pasan a «sin responsable» (los `ASIGNADO` vuelven a `NUEVO`), cada uno deja una fila `liberacion` en `historial` y los administradores reciben el aviso `casos_liberados` (enlace a `/tickets/asignacion`).
- **Tickets sin asignar demasiado tiempo:** `TicketsService.revisarPlazos` (corre con la vigilancia) avisa a los administradores con el evento `sin_asignar_largo`, una vez por día por ticket. El plazo sale de la configuración `horas_sin_asignar` (4 por defecto). Ambos eventos están en la matriz de avisos (Configuración → Matriz).
- **Claves temporales:** al entregar una clave temporal se guarda una fila `clave_temporal` en `historial`; pasados `DIAS_CLAVE_TEMPORAL` (3) el ingreso responde «Tu clave temporal venció». El bloqueo por intentos ya existía (5 fallos = 15 minutos); ahora el quinto fallo deja una fila `bloqueo_acceso`. No hay migración: todo usa la tabla `historial`.
- **Historial de cambios:** `GET /api/usuarios/historial?tipo=` (permiso `configuracion.editar`, ver sección 42) junta `usuario`, `cancelacion`, `ticket_borrado`, `liberacion`, `clave_temporal` y `bloqueo_acceso`. Pantalla: Configuración → «Historial de cambios».
- **Servidor caído:** `AccesosEsculapioService.catalogo()` devuelve `avisos.servidoresCaidos` y `avisos.motivo`; `UsuariosPage` los muestra en una franja amarilla.
- **Bandeja:** botones «Todos / Mis tickets / Vencidos / Sin asignar» (con cifra), orden al pulsar el título de cada columna (`ui/orden.tsx` para las demás tablas), filtros y orden recordados por persona en `localStorage` (`sis-filtros-tickets`), «Limpiar», `PantallaVacia` (ícono + frase + botón) y `TablaCargando` mientras llega la lista.

## 26. Manual de desarrollador y regla de manuales

- Nuevo `MANUAL_DE_DESARROLLADOR.md` en la raíz: mapa del programa, reglas, permisos, patrones de diseño y **registro de cambios**. Se lee primero y se actualiza con cada cambio, de cualquier persona o IA.
- La regla está escrita en `AGENTS.md`, `CLAUDE.md`, `.cursorrules`, `.windsurfrules` y `.github/copilot-instructions.md` para que cualquier IA la lea.
- `npm run verificar:manuales` (`scripts/verificar-manuales.mjs`) falla si se cambia código sin tocar el manual de desarrollador; corre también en el CI. Aviso: si se cambia una pantalla sin tocar `manual-datos.ts`, pide revisarlo.
- Marca única «Necesita técnico» (antes también había «Pidió técnico»), ahora debajo del nombre en la columna Responsable. La tabla «Personas» de empresas externas junta correo y usuario en una celda para verse compacta.

## 27. Cierre de sesión por inactividad

- Quien no usa el programa por 24 horas debe volver a ingresar. **No aplica a administradores.** Regla: `sesionPorInactividad` (`auth/reglas-acceso.ts`), aplicada en `AuthService.resolver`.
- Nueva columna `sesiones.ultima_actividad` (migración `20261216100000_sesiones_ultima_actividad`, repetible y sin BOM). Se actualiza como máximo cada 5 minutos; la conexión de tiempo real no cuenta como uso.
- Log: `sesion_inactiva` (info) trae el `usuario` cuya sesión se cerró. La migración corre sola al desplegar.

## 28. Empresa del ticket al asignarlo

- Un técnico puede atender varias empresas (Configuración → Usuarios → Servidores y empresas). Al asignarle o escalarle un ticket, el sistema pregunta **para cuál empresa es**: ventana centrada con la lista de sus empresas. La empresa del ticket sale marcada si el técnico la atiende.
- No pregunta si el técnico tiene una sola empresa, si atiende todas (no tiene empresas marcadas) o si es de una empresa externa.
- Qué queda: el ticket muestra «Empresa a atender»; el técnico recibe la notificación «Tienes el ticket MA-0030 para C30 - Fundacion Campbell»; el historial lo anota; «Carga del equipo» lista las empresas de cada técnico.
- Nueva migración `20261216110000_tickets_empresa_atencion` (3 columnas en `tickets`, repetible y sin BOM). Corre sola al desplegar; no hay variables nuevas en Railway.

## 29. Notificaciones necesarias, empresa activa y empresa al crear el ticket

- **Notificaciones:** solo salen las que piden acción. Técnico: le asignan o escalan un ticket (con la empresa), el solicitante responde, un ticket suyo está por vencer. Solicitante: su ticket está listo para confirmar o hay un mensaje nuevo. Administrador: casos sin técnico por más de 4 horas, casos que ASIS deriva, casos liberados, actas y firmas. Ya no hay aviso por crear un ticket, por cambio de nivel, ni a administradores por cada mensaje o validación. Los mensajes seguidos de un ticket se juntan en un solo aviso. En Configuración → Matriz desaparecen «Ticket creado» y «Cambio de nivel».
- **Empresa activa:** junto al nombre (arriba) hay una lista para cambiar de empresa a quien tiene varias (administradores del grupo: todas; técnicos: las suyas). Filtra Inicio, Tickets, Asignación, Inventario, Mantenimiento preventivo, Actas y Reportes. En el celular la lista sale arriba de la pantalla. Se recuerda por persona.
- **Empresa al crear el ticket:** «Nuevo ticket» pregunta la empresa solo si la persona puede abrir tickets para más de una (administradores y técnicos del grupo: todas; solicitantes: la suya y las que tengan asignadas en Esculapio). No hay que asignarle servidores ni empresas a cada solicitante.
- **Asignar:** «Asignar a» muestra los técnicos del nivel que atienden la empresa del ticket (si ninguno la atiende, salen todos los del nivel y se pregunta la empresa). Si el técnico atiende la empresa del ticket, no se pregunta nada.
- Sin migraciones ni variables nuevas en Railway.

## 30. Cada empresa ve solo lo suyo (Inventario, Preventivo, Actas y Reportes)

- **Empresa externa:** el administrador o técnico de una empresa externa ve únicamente los equipos, planes, órdenes, calendario, cumplimiento, actas y reportes de su empresa. Lo limita el servidor, no solo la pantalla: si pide datos de otra empresa, no los recibe; si abre un acta u orden de otra, sale «No se encontró».
- **Administrador del grupo:** ve todo y puede acotar con la «Empresa activa» (junto al nombre). Esa elección también filtra Inventario, Mantenimiento preventivo, Actas y Reportes (incluido el informe de Excel).
- **Solicitante:** en Actas solo ve las de sus tickets o de equipos a su cargo.
- La generación automática de órdenes preventivas sigue siendo global (corre sola para todas las empresas).
- Sin migraciones ni variables nuevas en Railway.

## 31. Empresa activa por empresa de Esculapio (C30, CCSO…)

- **Por qué:** en Esculapio hay empresas con el mismo nombre pero código distinto (por ejemplo «C30 - Fundacion Campbell» y «CCSO - Fundacion Campbell»). En el sistema caen en la misma sede, así que ahora cada ticket guarda también su empresa (servidor + código).
- **Lista «Empresa activa»:** a un técnico le sale cada empresa que tiene asignada, por separado (si tiene dos, sale la lista; si tiene una sola, no hace falta). El administrador del grupo sigue viendo la lista de sedes.
- **Qué filtra:** Inicio, Tickets y Asignación muestran solo los tickets de esa empresa. Los tickets creados antes de este cambio no tienen empresa guardada: salen en todas las empresas de su sede.
- **Nuevo ticket:** si la persona tiene más de una empresa, elige para cuál; si no elige, queda la empresa con la que entró.
- **Despliegue:** hay una migración nueva (`20261216120000_tickets_empresa`, 3 columnas e índice en `tickets`); corre sola al desplegar. No hay variables nuevas en Railway.

## 32. «Nuevo ticket»: elegir la empresa del servidor

- Al entrar con Esculapio, el sistema guarda las empresas que la persona tiene en ese servidor. En «Nuevo ticket» sale la lista «Empresa» si tiene más de una; viene marcada la que usó para entrar.
- Si el administrador le asignó empresas a la persona, solo salen esas.
- Quien ya tenía la sesión abierta no ve la lista hasta que cierre sesión y vuelva a entrar.
- **Despliegue:** migración nueva `20261216140000_sesiones_empresas_esculapio` (una columna en `sesiones`); corre sola. No hay variables nuevas en Railway.

## 33. Avisos: ventana clara para solicitante, técnico y administrador

- **Solicitante:** cuando le asignan su ticket (o le cambian el técnico) le llega un aviso y sale la ventana «Tu solicitud ya fue asignada», con el número del ticket, el asunto y quién lo atiende. Antes solo se avisaba al técnico.
- **Técnico:** «Te asignaron un ticket», con el número, el asunto y la empresa.
- **Administrador:** «Un caso espera técnico», con el número, el asunto, quién lo pidió y qué hacer.
- Cada tipo de aviso tiene su icono, su color y un botón con lo que hace («Ver mi solicitud», «Abrir ticket», «Asignar técnico»). La lista de tipos está en `apps/web/src/ui/aviso-tipo.ts`.
- **Matriz de notificaciones:** hay un evento nuevo, `solicitud_asignada` (solo web por defecto). Una matriz ya guardada lo recibe sola.
- **Despliegue:** no hay migración ni variables nuevas en Railway.

## 34. Administrador de empresa externa: «Mi empresa»

- **Qué es:** el administrador de una empresa externa tiene un menú nuevo, «Mi empresa». Allí crea personas de SU empresa (solicitante o técnico, con los niveles si es técnico), cambia su rol entre esos dos, les da un enlace o clave temporal nueva y las desactiva. Lo limita el servidor: nunca ve ni toca personas de otra empresa, ni a otros administradores, ni a sí mismo, y no puede nombrar administradores.
- **Permiso nuevo:** `usuarios.empresa`. Solo lo tienen los administradores de empresas externas (el administrador del grupo lo usa con `usuarios.administrar`). Se agrega solo al arrancar (`sincronizarPermisos`). Rutas: `GET /api/mi-empresa`, `POST /api/mi-empresa/personas`, `PATCH /api/mi-empresa/personas/:id`, `POST /api/mi-empresa/personas/:id/acceso`.
- **Administrador del grupo:** en Configuración → Empresas externas, «Nueva persona» ahora pide el rol (solicitante, técnico o administrador) y, si es técnico, los niveles. Es el único que crea administradores de empresa.
- **Quien se registra con Google (dominio autorizado)** queda siempre como solicitante hasta que un administrador le asigne otro rol; el aviso «Nuevo usuario» le llega al administrador del grupo y al de esa empresa.
- **Avisos por empresa:** los administradores del grupo reciben todos los avisos de administrador; el administrador de una empresa externa solo los de su empresa (casos sin técnico, actas, usuario nuevo, casos liberados, enlace pedido). Antes recibía los de todas.
- **Asignación:** un técnico de una empresa externa solo atiende tickets de su empresa; el administrador externo solo asigna entre los técnicos de su empresa y solo tickets de su empresa. Si no se cumple, el servidor responde «Ese técnico solo atiende los casos de su empresa.» o «Solo puedes asignar a técnicos de tu empresa.».
- **Despliegue:** no hay migración ni variables nuevas en Railway. Quien ya tenía la sesión abierta debe cerrar sesión y volver a entrar para ver «Mi empresa».

## 35. Revisiones automáticas, «Resueltos por IA» y hora de Colombia

- **Revisiones programadas (nuevo):** `modules/tareas/tareas.service.ts` corre cada 10 minutos (y a los 60 s de arrancar o al despertar del reposo): `TicketsService.revisarPlazos()` (casos por vencer, cierre sin confirmación, «sigue sin técnico»), `PreventivoService.vencer()` (órdenes vencidas) y, una vez al día, `PreventivoService.generar()` (órdenes que tocan). Antes solo corrían si alguien llamaba a mano `POST /api/tickets/plazos` o `/api/preventivo/generar|vencer`; esos botones siguen funcionando. Todas son repetibles (no duplican avisos ni órdenes). Si una falla queda una línea `level: error` con `evento: tarea_fallo` y `tarea` en el log de Railway y las demás siguen.
- **«Resueltos por IA hoy» (inicio) y «Resueltos por IA» (Reportes):** ahora cuentan los tickets con `asis_estado = RESUELTO` (la persona pulsó «Ya quedó»). Antes miraban un dato del chat antiguo que ASIS ya no guarda al cerrar un ticket, por eso marcaban 0.
- **Hora de Colombia:** `config/zona-horaria.ts` fija `TZ=America/Bogota` al arrancar (si Railway ya trae una variable `TZ`, se respeta) y trae `inicioDelDia()`/`inicioDelMes()`. «Hoy», el mes del preventivo y el horario hábil del ANS (8:00 a 17:00) dejan de contarse en UTC.
- **Por empresa:** el inicio del administrador (actas pendientes, preventivos del mes, técnicos y su carga) y los avisos de órdenes vencidas se limitan a la empresa que se mira; el administrador de una empresa externa ya no ve nada de otras. Los avisos de «Nuevo usuario» y «Pidieron un enlace» llevan al administrador externo a «Mi empresa». Los fallos de WhatsApp solo los recibe el grupo.
- **Despliegue:** no hay migraciones ni variables nuevas en Railway.

## 36. Aislamiento entre empresas y usuarios

- **Bandeja:** el filtro `sedeId` de `GET /api/tickets` usa `sedeDeAlcance`. Una persona de empresa externa siempre ve la suya aunque pida otra. Un administrador externo sin empresa no ve tickets.
- **Crear ticket:** `ubicacionId` debe ser de una empresa para la que la persona puede crear, y `equipoId` debe ser de la empresa del ticket. Si no, responde 400. El área solo se guarda si es de esa empresa o general. El asistente solo usa ubicaciones de la empresa de la persona.
- **Tiempo real:** `ticket:unirse` vuelve a revisar la sesión y solo une a tickets que la persona puede ver. `ticket:creado` llega solo a quien creó el ticket y a los administradores que pueden verlo. Al cerrar sesión se corta la conexión en el navegador y en el servidor.
- **Conversaciones de IA:** `agente-ia/alcance-conversaciones.ts`. Administrador del grupo: todas. Administrador externo: las de su empresa. Técnico: las suyas y las de sus tickets. Solicitante: las suyas.
- **Correo de la cuenta:** `POST /api/auth/perfil` ya no cambia `correoNotificaciones`. En las cuentas externas ese correo lo registra el administrador y sirve para entrar. Google busca primero `correoGoogle` y, si no hay, una cuenta sin `correoGoogle` con ese correo; la cuenta debe ser de la misma empresa del dominio. Esculapio identifica por `usuarioEsculapio`; solo enlaza por correo una cuenta antigua del grupo que tenga ese `correoGoogle` y no tenga `usuarioEsculapio`.
- **Despliegue:** no hay migraciones ni variables nuevas en Railway.

## 37. Aprobar ingresos, empresa del ticket, plazo de ASIS y prioridad

- **Aprobar ingresos:** quien entra por primera vez con Google queda pendiente mientras `gmail_requiere_aprobacion` no sea `false`. El administrador del grupo lo aprueba o rechaza en Configuración → Usuarios; el administrador de la empresa externa, en «Mi empresa» (`POST /api/mi-empresa/personas/:id/aprobacion`). Arriba de la lista sale un aviso con «Revisar», y el estado «Por aprobar» o «Rechazado» también abre la ventana. Cada decisión queda en el Historial de cambios.
- **Empresa del ticket del administrador:** en «Nuevo ticket» el administrador del grupo ve las empresas de Esculapio conocidas de cada sede del grupo. El ticket guarda la elegida. Si una sede no tiene empresa en el catálogo, se muestra la sede y se guarda su código.
- **Plazo de ASIS:** si ASIS no responde en 10 minutos o la persona deja de contestar por 2 horas, el caso pasa a Asignación. La revisión corre cada 10 minutos. Si ASIS falla, el caso pasa de inmediato.
- **Prioridad:** «Nuevo ticket» pide «¿Cómo te afecta?». «Puedo seguir trabajando» = baja; «Afecta a varias personas, pero pueden trabajar» = media; «No puedo trabajar» = alta; «Toda el área está detenida» = crítica.
- **Despliegue:** no hay migraciones ni variables nuevas en Railway. Los casos que ya estaban esperando con ASIS pasan a Asignación en la primera revisión.

## 38. Bandeja por páginas, sin asignar y acciones según el estado

- **Bandeja:** muestra 20 tickets por página. La búsqueda (número, asunto, acta, categoría o responsable), «Mis tickets», «Vencidos», «Sin asignar» y el orden por columna se calculan en el servidor sobre todos los casos. Descartes también va por páginas.
- **Sin asignar:** es un caso abierto, sin responsable y que ASIS no está atendiendo. Inicio, la bandeja y Asignación usan esa misma regla, así que los casos liberados en proceso vuelven a aparecer en Asignación.
- **Técnico desactivado:** desde Usuarios, Mi empresa o Empresas externas, sus casos abiertos quedan sin responsable y se avisa a los administradores.
- **Acciones según el estado:** solo se escala un ticket en atención; un ticket cerrado no se asigna; «Gestión de la solución» solo ofrece los cambios permitidos. Las listas de técnicos del detalle muestran solo los del nivel y la empresa del caso.
- **Despliegue:** no hay migraciones ni variables nuevas en Railway.

## 39. Cierre, actas y firmas

- **Cuándo se genera el acta:** al terminar la atención de un caso N2 o N3 con técnico asignado, desde el detalle del ticket. La genera el técnico del caso o un administrador. El caso pasa a «Pendiente de firma». La pantalla «Actas de cierre» queda solo para consultar.
- **Confirmación:** un caso sin acta se cierra con la confirmación del solicitante, igual que antes. Si ya hay un acta pendiente, el caso espera la firma; si el solicitante lo reabre, esa acta queda rechazada.
- **Enlaces de firma:** solo sirve el último enlace creado. Al firmar, rechazar o vencer el acta, todos sus enlaces y códigos dejan de funcionar.
- **Versión nueva:** tras un rechazo, el técnico o un administrador usa «Crear versión nueva» en el acta o en el ticket. Conserva el número y sube la versión. En un preventivo rechazado, la orden vuelve a «En ejecución» y al ejecutarla de nuevo se crea la versión nueva.
- **Despliegue:** no hay migraciones ni variables nuevas en Railway. En la primera revisión, las actas pendientes antiguas se alinean con su caso: si el caso estaba en validación pasa a esperar la firma, y si ya estaba cerrado o borrado el acta se cierra sin firma.

## 40. Inventario, preventivo, avisos y reportes

- **Empresas de inventario:** al crear una empresa de inventario se eligen sus sedes. Se cambian después en la pestaña del esquema, en «Sedes de …». Una sede pertenece a una sola empresa de inventario.
- **Crear e importar equipos:** la sede, el área y la ubicación escritas en el Excel se reconocen por nombre o código. Si una fila no trae sede, se usa la «Sede de respaldo» elegida al importar o la única sede vinculada.
- **Responsable del equipo:** se elige al crear el equipo, en su detalle o en la orden preventiva. El Excel puede traer una columna «Responsable» con nombre, correo o usuario. Si no hay, se usa el jefe del área cuando es uno solo.
- **Preventivo:** para ejecutar una orden el equipo necesita responsable, que es quien firma el acta. Una orden ya ejecutada solo se repite si rechazaron su acta. La anticipación la cambia quien administra catálogos o configuración.
- **Ticket y equipo:** si el serial del computador coincide con un equipo del inventario, el ticket se enlaza solo. El técnico también puede enlazarlo en «Inventario», dentro de los datos del ticket.
- **Avisos:** cada aviso abre la pantalla que le corresponde: ticket, acta, preventivo o usuarios. El administrador de una empresa externa va a «Mi empresa».
- **Correo:** se activa con `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` y `SMTP_FROM`. Si el plan de Railway bloquea SMTP, usa `RESEND_API_KEY` junto con `SMTP_FROM`. Sin configuración, el envío queda como fallido.
- **Inicio y reportes:** cada contador del inicio abre exactamente los casos que cuenta. «Firmas rechazadas» muestra las actas que esperan una versión nueva. El cumplimiento del ANS se calcula igual en Reportes y en el Excel: cuenta los casos resueltos y los abiertos ya vencidos, y deja fuera cancelados y descartados. Un caso reabierto vuelve a contar como pendiente.
- **Despliegue:** la migración `20261229103000_notificaciones_enlace` agrega una columna opcional a los avisos. Las variables de correo son opcionales.

## 41. Lista oficial de empresas

- **Qué es:** las 37 empresas del mapeo de IPS (`docs/Mapeo_IPS_Empresas.xlsx`; C30, BNOA, SBLG y JM llevan además la sede CAMPBELL), cada una con su servidor, código, nombre y sede. Están en `empresas_esculapio` con `oficial = true`. En «Nuevo ticket» solo salen esas, por ejemplo «CCM - Fundacion Campbell (Malambo)».
- **Por qué servidor y código:** el código se repite. «CM» es Inversiones Medicas Baru en Baru, Fundación Maria Reina en Maria Reina e Inversiones Médicas Valle Salud en Valle Salud. Antes se buscaba solo por código y la persona o el ticket podía quedar en otra empresa.
- **Empresa del sistema:** `empresas_esculapio.sede_id` une cada una con su empresa (`sedes`). Varias pueden ser de la misma: C30, CCM, CCSO, BNOA, SBLG y JM son de Fundacion Campbell; CVO y TO, de Unidad Médica de Trauma del Valle (mismo NIT).
- **Fuera de la lista:** CM y SANI de Campbell, y TDSA de Maria Reina. No salen en «Nuevo ticket». Quien ingrese con una de ellas puede entrar y crear tickets para esa.
- **Quién ve qué:** el super administrador ve las 37 y cada administrador, las suyas (sección 42). Un técnico o solicitante con servidores o empresas asignados en «Usuarios, áreas y roles» ve solo esas, y el cambio vale de inmediato en «Nuevo ticket». Si dice «Todos» y «Todas», ve las que Esculapio le da en el servidor con el que ingresó.
- **Cómo se ven:** todas las listas de empresas salen separadas por servidor y ordenadas por código. «Maria Reina SNet» se muestra como «Maria Reina».
- **Agregar una empresa:** se hace con una migración nueva, igual a `20261229150000_empresas_oficiales`, y se actualiza también el Excel. El Excel es la referencia: cambiarlo solo no cambia la app. Si Esculapio devuelve una empresa nueva, se guarda, pero no sale en «Nuevo ticket» hasta agregarla.
- **Despliegue:** la migración corre sola y se puede repetir sin daño. Crea Fundación Maria Reina, que no existía. No hay variables nuevas en Railway.

## 42. Super administrador, administradores por sede y cancelar tickets

- **Super administrador:** solo `victor.yepes` y `jogaza`. La lista está en `apps/api/src/modules/auth/super-admin.ts` y se aplica en cada arranque. Para cambiarla se edita ese archivo y se publica. Desde la pantalla nadie da ni quita ese nivel, ni desactiva esas cuentas.
- **Solo el super administrador:** nombrar o quitar administradores, configuración general (ajustes, matriz de avisos, ASIS, plantillas), categorías, tiempos, logos, base de conocimiento, formularios del inventario, empresas externas, dominios e historial de cambios.
- **Administrador:** ve y maneja solo sus sedes (servidor + código) en tickets, asignación, actas, inicio, reportes, inventario, preventivo y usuarios. Sus sedes son las de «Empresa» en Usuarios; si solo tiene servidor, todas las de ese servidor; si no tiene nada, la empresa con la que entró. El cambio vale en la siguiente acción, sin volver a entrar.
- **Usuarios:** el administrador maneja a los técnicos y solicitantes de sus sedes y les asigna solo sus empresas. Las que la persona tenga con otro administrador no se tocan. No puede cambiarse a sí mismo ni a otro administrador.
- **De quién es una persona sin empresas asignadas:** de las sedes con las que ha entrado (`usuarios_empresas_ingreso`).
- **Nueva persona:** en Usuarios. Pide usuario de Esculapio, nombres, apellidos, rol y al menos una empresa. La clave sigue siendo la de Esculapio.
- **Avisos de administración:** llegan a los super administradores y al administrador de esa sede. Los de una empresa externa, a los super administradores y a su administrador.
- **Cancelar ticket:** reemplaza a «Borrar». Pide motivo, solo aplica a casos en curso y avisa al solicitante y al técnico. El ticket sale de las listas; los administradores lo encuentran con Estado → «Cancelado». En un ticket cancelado no se escribe ni se adjunta. No cuenta en el cumplimiento del ANS.
- **Inventario:** cada equipo guarda su sede. El Excel acepta «CCM» o «CCM - Fundacion Campbell». Una fila con una sede que el administrador no maneja no se importa.
- **Áreas:** las que ya existen son comunes a su empresa y las cambia el super administrador. Cada administrador agrega y quita las de sus sedes.
- **Despliegue:** la migración `20261229170000_super_admin_y_sedes` corre sola y se puede repetir sin daño. No hay variables nuevas en Railway. Si ya hay administradores nombrados que no son super, asígneles sus empresas en Usuarios; mientras tanto manejan solo aquella con la que entran.

## 43. Fotos de evidencia para ASIS

- Quienes usan la mesa son el personal de las IPS. Una foto sirve para mostrar el fallo de un equipo, la red, una impresora o un mensaje de error.
- Con `LLM_MODE=real`, el chat de ASIS muestra «Foto» y WhatsApp acepta una foto JPG o PNG. ASIS la mira y no la guarda.
- Una foto ya no se rechaza solo por ser foto. Si el texto habla de un paciente, la foto no se envía al modelo y ASIS pide contar el problema sin esos datos.
- «Mi pantalla» no cambia: sigue apagada salvo `AGENTE_PANTALLA=si`.
- Si WhatsApp no puede bajar la foto, el log trae `whatsapp_foto_no_leida` y ASIS pide la foto otra vez o que cuenten la falla.
- No hay migración ni variable nueva. Hace falta que el modelo acepte imágenes (`LLM_MODEL`).
