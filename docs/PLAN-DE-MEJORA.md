# Plan de mejora

Revisión del código al 9 de diciembre de 2026. Son mejoras **para después**: nada de esto bloquea el despliegue actual. Lo que sí estaba roto se corrigió en la misma revisión (ver el final).

Prioridad: **A** antes de usar datos reales · **B** próximo ciclo · **C** cuando haya tiempo.

## 1. Seguridad y operación

| Pri. | Qué pasa | Qué hacer |
|---|---|---|
| A | `AUTH_MODE=dev` deja entrar como cualquier usuario sin contraseña. Hoy solo avisa en el log. | Pasar a un modo real (oidc/Google) y, en producción, negarse a arrancar con `dev` salvo que se pida con una variable explícita (`PERMITIR_AUTH_DEV=true`). |
| A | El ingreso con Esculapio busca o crea usuarios por correo (`buscarOCrearEsculapio`). | Confirmar que el servicio real no puede crear usuarios con nombres o roles arbitrarios; crear siempre como solicitante. |
| A | Se compartieron claves de Neon y Supabase por chat y capturas. | Rotarlas (contraseña de Neon, `SECRET_KEY`) y no volver a pegarlas. |
| B | Prisma avisa que la clave `prisma` de `package.json` desaparece en Prisma 7. | Mover la configuración a `prisma.config.ts` antes de actualizar Prisma. |
| B | Las evidencias viajan en JSON + base64 (+33 % de tamaño) y por eso el límite de cuerpo es 8 MB para **toda** la API. | Subir con `multipart/form-data` solo en la ruta de adjuntos y volver al límite normal en el resto. |
| B | Las evidencias están en Postgres (`BYTEA`). Con Neon crece rápido. | Medir el tamaño de `adjuntos`; si pasa de unos cientos de MB, moverlas a un almacenamiento de objetos. |
| A | `ESCULAPIO_INSECURE_TLS` queda activo por defecto: la API **no verifica el certificado** de Esculapio (cualquiera en el camino podría suplantarlo). | Invertir el valor por defecto (verificar) y desactivar solo si el certificado del servidor no se puede arreglar; documentar la excepción. |
| B | El importador de inventario usa `xlsx` 0.18.5, la última versión del registro npm, que tiene fallos conocidos (contaminación de prototipos y ReDoS) corregidos solo en versiones fuera de npm. Hoy solo lo ve quien tiene `catalogos.editar`. | Cambiar a `exceljs` o instalar `xlsx` desde el sitio oficial de SheetJS, y mantener el límite de 8 MB. |
| C | El agente local de equipo (`instalar-agente-equipo-sis.ps1`) responde nombre y serial en `127.0.0.1:17345` con CORS `*`: cualquier página abierta en ese equipo puede leerlos. | Limitar `Access-Control-Allow-Origin` al dominio de la app. |
| C | La imagen final lleva dependencias de desarrollo (Prisma CLI, tsx) porque migra y siembra al arrancar. | Imagen en dos etapas y migraciones como paso previo al despliegue. Ahorra tamaño y tiempo de arranque. |

## 2. Serverless y rendimiento

| Pri. | Qué pasa | Qué hacer |
|---|---|---|
| B | Una pestaña abierta mantiene despierto el servicio: la web consulta `/health` cada 15 s y el socket envía latidos. | Decidir con el equipo: cerrar el socket tras N minutos con la pestaña oculta (se pierden avisos en segundo plano) o aceptar que «dormir» solo ocurre fuera de horario. |
| B ✅ | ~~La web salía en un solo archivo JS de ~1 MB.~~ **Hecho:** las pantallas se descargan al abrirlas (`React.lazy` por ruta). Falta, si se quiere, separar antd con `manualChunks` (el archivo principal sigue siendo ~1 MB por antd). | — |
| B | El primer ingreso tras dormir tarda segundos y a veces devuelve un 502 una vez. | Mostrar «despertando el sistema…» en la web y reintentar solo la primera consulta. |
| C | Un monitor externo o un healthcheck configurado en Railway lo mantendría despierto. | Dejarlo documentado (ya está en `docs/railway.md`) y no añadir uno. |

## 3. Redundancias y estilo

| Pri. | Qué pasa | Qué hacer |
|---|---|---|
| B | Archivos muy largos: `TicketDetallePage.tsx` (1 223 líneas), `tickets.service.ts` (1 116), `firma.service.ts` (588), `auth.service.ts` (553), `AppLayout.tsx` (410). | Partir por responsabilidad: chat, evidencias, escalamiento y acciones en la página de detalle; consultas y reglas en el servicio de tickets. |
| B | Varios `*.module.ts` traen controlador, servicio y DTO juntos (`actas` 310 líneas, `whatsapp` 211). El módulo de tickets ya los separa. | Seguir la misma convención en todos. |
| B | Variables de entorno leídas en varios sitios fuera de `config/entorno.ts` (`WHATSAPP_*`, `UPLOAD_DIR`, `STORAGE_DIR`, `DATABASE_URL` en la cola, reposo). | Centralizarlas en `entorno.ts` y pasarlas por inyección. Un solo lugar para validar y documentar. |
| B ✅ | ~~El manual existía en tres sitios.~~ **Hecho:** una sola fuente (`apps/web/src/pages/manual-datos.ts`), un manual por rol; `MANUAL_DE_USUARIO.md` se genera con `npm run manual` y una prueba falla si queda desactualizado. | — |
| C | `conectarTiempoReal()` está marcada `@deprecated` y sigue en el código. | Migrar las pantallas pendientes a `useTiempoReal()` y borrarla. |
| C | La raíz del repo tiene archivos de apoyo: `Login.zip`, el `.docx` de 5 MB, `Prompt_…md`, `Backlog_…md`, `Epicas.md`, `skills-lock.json`, `.agents`, `.cursor`. Por eso `.dockerignore` los excluye uno por uno. | Moverlos a `docs/archivo/` (o fuera del repo) y simplificar `.dockerignore`. |
| C | `UPLOAD_DIR` y la ruta `neon` conviven: los adjuntos nuevos van a la base y los antiguos a disco. | Cuando no queden adjuntos en disco, quitar `UPLOAD_DIR` y el código de ruta de archivo. |

## 4. Cosas que no cuadran

- La web tiene una sola prueba (`navigation.test.ts`, 3 casos). La API tiene 23 archivos de prueba. Faltan pruebas de evidencias (tamaño, tipo), enlaces de notificación y rutas protegidas.

- Los errores que ocurren en el navegador no llegan al log de Railway. Un endpoint corto que los reciba y los escriba con `registrar('error', …)` (con límite de frecuencia) lo resolvería.

## 5. CI

- Añadir un trabajo que construya la imagen de Docker: hoy un fallo del `Dockerfile` solo se ve al desplegar en Railway.
- Ejecutar `npm run migrate` ya se hace; añadir una comprobación de que `schema.prisma` y las migraciones no se desfasan (`prisma migrate diff --exit-code`).

## Corregido en las revisiones del 2 y el 9 de diciembre

1. `main.ts` quedó con el límite de 8 MB declarado dos veces tras unir cambios; se dejó una sola vez.
2. El filtro de excepciones tenía dos rutas distintas para «archivo demasiado grande»; se unificaron en una sola.
3. `pg` lo usan los scripts de arranque pero solo llegaba como dependencia indirecta de `pg-boss`; ahora está declarado en la API.
4. Se volvieron a aplicar los ajustes de despliegue que no venían en el último zip: modo reposo, `STORAGE_DIR`, `start.mjs` con comprobación de migraciones, límite y mensaje 413, vista del agente por rol y su prueba.
5. `/health` mostraba siempre `commit: local`: el `Dockerfile` fija `BUILD_COMMIT=local` y el servicio lo leía antes que `RAILWAY_GIT_COMMIT_SHA`. Ahora manda el commit de Railway, con prueba.
6. El tipo `Sesion` de la web no declaraba `sedeId` y el build de Railway (11:07) fallaba; ahora lo declara.
7. Log de Railway: eventos en JSON con nivel (`info`, `warn`, `error`), errores 5xx con causa y `requestId`, fallos fatales y de arranque con mensaje claro, y secretos ocultos. Guía en `docs/railway.md`.

