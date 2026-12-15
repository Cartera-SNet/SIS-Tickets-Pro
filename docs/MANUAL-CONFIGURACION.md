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

Cuando un solicitante crea un ticket, ASIS lo lee primero («Quién atiende: Asistente de IA»). Decide: si es algo sencillo da 3 pasos como máximo, sin comandos ni herramientas técnicas; si requiere técnico, avisa a la mesa y no intenta resolver. ASIS siempre se presenta en su primer mensaje. El solicitante puede tocar «Ya quedó» (cierra el caso) desde la primera respuesta, y «Pedir un técnico» aparece después de la segunda respuesta de ASIS (el administrador recibe el aviso `tecnico_solicitado`). Mientras no haya técnico asignado, «Quién atiende» muestra «Asistente de IA». Al asignarse un técnico, ASIS se retira y el solicitante recibe el aviso con su nombre. Sin modelo configurado (`LLM_*`), ASIS solo usa los artículos de la base de conocimiento; si no hay uno que sirva, el caso pasa a un técnico. Respeta los topes `tope_diario_agente` y `tope_mensual_agente`. Los tickets sin título (anteriores a este cambio) piden un título al solicitante al ingresar.

Cambios de catálogo afectan el próximo ticket creado; no reescriben historial.

---

## 5. Tiempo real y notificaciones

![Chat / toasts](./manual/chat-whatsapp.svg)

- Un **único** Socket.IO por sesión (`TiempoRealProvider`).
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
- Sus personas son usuarios con `externa = true`, siempre **solicitantes** y de su propia empresa. Entran por la pestaña «Empresa externa» del ingreso, con **correo o usuario y clave propia**. Nunca pasan por Esculapio, y las cuentas del grupo no entran por ese formulario.
- La clave se guarda solo como huella (scrypt). El administrador nunca la ve. Dos formas de dar acceso: **enlace** de un solo uso que vence a las 48 horas (`/crear-clave?token=…`) o **clave temporal** que la persona cambia al entrar. El enlace se copia a mano: el sistema todavía no envía correos.
- «¿No puedes entrar?» en el ingreso avisa a los administradores (aviso «Pidieron un enlace nuevo»); ellos generan un enlace o clave nueva.
- Límite de intentos: 5 fallos en 10 minutos bloquean 15 minutos, por IP y por cuenta.
- El equipo técnico ve y atiende los casos de las empresas externas aunque sean de otra sede. La lista pública de empresas del ingreso no muestra las externas.
- Migración: `20261215190000_empresas_externas` (usa `IF NOT EXISTS`, se puede repetir sin daño).
