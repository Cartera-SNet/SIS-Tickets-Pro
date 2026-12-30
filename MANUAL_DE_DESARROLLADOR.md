# Manual de desarrollador · SIS Tickets (Mesa de Ayuda TI)

> **Para cualquier persona o IA que vaya a cambiar este proyecto: lee este manual completo antes de tocar código.**
> Aquí están el mapa del programa, las reglas y lo que se ha ido cambiando. Si eres una IA, tu primera acción es leer este archivo.

## ⚠️ REGLA DE ORO: este manual se actualiza con cada cambio

Quien cambie algo (una persona o una IA, sea cual sea) **debe, en el mismo cambio y antes de entregar**:

1. Actualizar **este manual** (`MANUAL_DE_DESARROLLADOR.md`): la sección que corresponda y una línea nueva en el **Registro de cambios** (§12), con fecha, qué cambió y por qué.
2. Actualizar el **manual de usuario** si cambia lo que ve o hace alguien en la app: `apps/web/src/pages/manual-datos.ts` y luego `npm run manual` (regenera `MANUAL_DE_USUARIO.md`).
3. Actualizar el **manual general/de configuración** `docs/MANUAL-CONFIGURACION.md` (cómo funciona, variables, despliegue) y, si hay eventos de log nuevos, `docs/railway.md`.
4. Correr `npm run verificar:manuales` (revisa que el manual de usuario esté al día y que este manual tenga el registro de hoy si hubo cambios de código).

Un cambio sin sus manuales **no está terminado**.

---

## 1. Qué es

Mesa de ayuda de TI de SIS: solicitantes crean tickets (web o WhatsApp), el asistente de IA (ASIS) los atiende primero, y técnicos/administradores los resuelven con niveles N1/N2/N3, ANS (tiempos de solución), actas de cierre con firma, inventario y mantenimiento preventivo.

Roles: **SOLICITANTE**, **TECNICO**, **ADMINISTRADOR**. Hay personas «del grupo» (entran por Esculapio) y de **empresas externas** (entran con correo/usuario y clave propia, o con Google si su dominio está permitido).

## 2. Arquitectura y carpetas

| Pieza | Tecnología | Dónde |
|---|---|---|
| 2026-12-16 | Notificaciones solo las necesarias: se retiran `ticket_creado` y `cambio_nivel`, se quitan avisos a administradores por cada validación/mensaje y a solicitantes por asignación; los mensajes seguidos se agrupan (`agrupar`). |
| 2026-12-16 | Empresa activa junto al nombre (`ui/empresa-activa.tsx`, `GET /api/catalogos/empresas-activas`, `sedeId` en pendientes de Asignación, `?sede=` en el panel del técnico). |
| 2026-12-16 | Empresa al crear el ticket (`sedeId` en `POST /api/tickets`, `GET /api/tickets/empresas-para-crear`) y «Asignar a» filtrado por la empresa del ticket. |
| 2026-12-16 | Empresa de atención al asignar/escalar: migración `20261216110000_tickets_empresa_atencion`, regla `tickets/empresa-atencion.ts`, ventana `EmpresaAsignarModal`, aviso «Tienes el ticket X para (empresa)», «Empresa a atender» en el ticket y columna «Empresas» en Carga del equipo. |
| API | NestJS 11 + Prisma 6 (PostgreSQL en Neon) | `apps/api` |
| Web | React 19 + Vite + Ant Design 5 | `apps/web` |
| Compartido | Permisos, roles y utilidades | `packages/shared` (se compila a `dist`: `npm run build -w @sis/shared`) |
| Host | Railway, un solo servicio (API + `dist` de la web) | `Dockerfile`, `scripts/start.mjs` |
| Tiempo real | Socket.IO | `apps/api/src/modules/notificaciones` |
| Documentación | Markdown | `docs/`, `MANUAL_DE_USUARIO.md`, este archivo |

Módulos de la API (`apps/api/src/modules/`): `auth` (ingreso, sesiones, usuarios, dominios, permisos, `reglas-acceso.ts`), `externas` (empresas y personas externas), `tickets`, `agente-ia` (ASIS), `notificaciones` (avisos, matriz, tiempo real), `actas`, `preventivo`, `inventario`, `catalogos`, `configuracion`, `panel` (inicio), `reportes`, `auditoria`, `base-conocimiento`, `whatsapp`, `cola`, `reposo`, `niveles`, `administracion`.

Web (`apps/web/src/`): `pages/` (una pantalla por archivo; `pages/inicio/` el inicio por rol), `components/`, `ui/` (utilidades: etiquetas, alertas, `orden.tsx`), `layout/`, `navigation.ts` (qué ruta pide qué permiso), estilos en `styles.css` → `tema-claro.css` → `diseno-final.css` (este último se importa al final y gana).

## 3. Cómo se corre y se prueba

```
npm install
npm run migrate && npm run seed        # base local
npm run dev:api   |   npm run dev:web
npm run lint
npm test                                # shared + api (jest) + web (vitest) + scripts
npm run build                           # empieza verificando las migraciones
npm run manual                          # regenera MANUAL_DE_USUARIO.md
npm run verificar:manuales
```

Antes de entregar: lint, tests, build y manuales al día.

## 4. Reglas permanentes del proyecto

- **Migraciones:** un `migration.sql` dañado (BOM, comillas curvas) tumba el sitio con 502 (Prisma P3009). Sin BOM, repetibles (`IF NOT EXISTS`), nunca editar una ya aplicada, correr `npm run verificar:migraciones`. Leer `docs/ERRORES-QUE-TUMBAN-EL-SITIO.md`. Preferir no tocar el esquema cuando se pueda resolver con tablas existentes (por ejemplo `historial`).
- **Textos al usuario final:** español simple, cortos, sin jerga, sin explicaciones de más. Modales y avisos al centro con el estilo de la página; **nunca** `confirm`/`alert` del navegador.
- **Diseño:** todo centrado y alineado; los botones de un mismo grupo miden lo mismo; compacto sin obligar a hacer scroll; se ve bien en modo claro, oscuro y celular. Los desplegables muestran sus opciones completas.
- **Logs de Railway:** una línea JSON por evento con `level` y `message`; los 5xx llevan método, ruta, estado, requestId, usuario y causa real, sin claves. Eventos documentados en `docs/railway.md` («Cómo leer el log»).
- **Si publicas con `.exe` o Worker:** ver las reglas de actualización automática y de volver a publicar el Worker (indicarlas siempre).
- **Cada release en GitHub:** al entregar cambios, dar el tag nuevo y el enlace `releases/new?tag=…&title=…&body=…`.
- **Seguridad básica:** no subir secretos al repositorio; las claves van en variables de Railway (se pueden «sellar»). No desactivar la verificación TLS.

## 5. Permisos y alcance de cada rol

Los permisos viven en `packages/shared/src/index.ts` (`PERMISOS`, `PERMISOS_POR_ROL`, `PERMISOS_SOLO_DEL_GRUPO`, `permisosSegunOrigen`) y se sincronizan a la tabla `roles_permisos` al arrancar (`sincronizar-permisos.ts`; el administrador siempre tiene todos).

- **Quién ve qué ticket:** `dondeTickets(principal)` en `auth/reglas-acceso.ts`. Se usa en la bandeja, el detalle, las actas y la auditoría. Solicitante: los suyos. **Técnico: solo donde es responsable o solicitante** (los sin asignar los reparte el administrador). Super administrador: todos. Administrador del grupo: los de sus sedes (`principal.alcance`). **Administrador de empresa externa: solo los de su empresa (`sedeId`).**
- **Administrador externo pierde** (`PERMISOS_SOLO_DEL_GRUPO`): `kb.aprobar`, `configuracion.editar`, `catalogos.editar`, `areas.editar`, `externas.administrar`, `usuarios.administrar`, `reportes.globales`. Sí puede cancelar tickets de su empresa.
- **Super administrador:** lista fija en `auth/super-admin.ts` (`victor.yepes`, `jogaza`). `usuarios.super_admin` se iguala a esa lista en cada arranque; nadie lo cambia desde la pantalla. Es el único con `PERMISOS_SOLO_SUPER`: `kb.aprobar`, `configuracion.editar`, `catalogos.editar`, `externas.administrar`.
- **Administrador del grupo limitado a sus sedes:** `alcanceDeAdministrador` (`auth/alcance-empresa.ts`) devuelve la lista servidor + código: empresas asignadas; si no, todas las de sus servidores; si no, la del ingreso; nunca todas. `AuthService.resolver` la calcula en cada petición y la deja en `peticion.usuario.alcance` (`null` = sin límite). `sedeDeAlcance` devuelve un `Ambito` (id de una empresa o lista de sedes) y `auth/ambito.ts` lo convierte en filtro de cada tabla: `deTicket`, `deEquipo`, `deOrden`, `deActa`, `deSede`, `deArea`, `dePersona`. **Toda consulta nueva de administrador pasa por ahí.** Un `OR` vacío en Prisma se ignora y devuelve todo: las listas de sedes pasan por `paraFiltro`.
- **Personas:** `auth/personas.service.ts` decide a quién puede cambiar cada administrador y crea personas de Esculapio (`POST /api/usuarios`). `usuarios_empresas_ingreso` guarda con qué sedes ha entrado cada persona; así se sabe de qué sede es quien no tiene nada asignado.
- `reportes.globales` protege `/api/reportes` y la página de Reportes. Inventario, Preventivo y Actas se limitan por empresa con `sedeDeAlcance` (ver §11).
- **Filtros:** un filtro pedido por el cliente nunca reemplaza el alcance. La bandeja combina `dondeTickets` con `sedeDeAlcance`. Un administrador externo sin `sedeId` no ve nada.
- **Conversaciones de IA:** `dondeConversaciones` en `agente-ia/alcance-conversaciones.ts` (lista y `tomar`).
- **Tiempo real:** `TiempoRealGateway.unirse` revisa la sesión y `dondeTickets` antes de unir a la sala de un ticket. `ticket:creado` va solo al creador y a los administradores con acceso.
- Rutas de la web y su permiso: `apps/web/src/navigation.ts` (hay prueba en `navigation.test.ts`).

## 6. Ingreso y sesiones

- Grupo: Esculapio (servidor + empresa elegidos al ingresar; cada persona puede tener servidores/empresas asignados). El catálogo completo de servidores y empresas se arma con el usuario de catálogo (`ESCULAPIO_CATALOGO_USUARIO` / `ESCULAPIO_CATALOGO_CLAVE`) en `auth/accesos-esculapio.service.ts`; `catalogo()` devuelve también `avisos.servidoresCaidos` para mostrar el aviso amarillo en Usuarios.
- **Una empresa de Esculapio se identifica por servidor + código, nunca solo por código** («CM» existe en Baru, Campbell, Maria Reina y Valle Salud). `empresas_esculapio.sede_id` la une a su empresa del sistema (`sedes`) y `oficial` dice si sale en «Nuevo ticket». Usa siempre `sedeDeEmpresa` (`tickets/empresa-atencion.ts`): enlace, luego nombre sin tildes, y código solo si no se conoce el nombre. Para agregar una empresa a la lista oficial, crea una migración como `20261229150000_empresas_oficiales`.
- Externas: `externas/acceso-externo.service.ts` (correo o usuario + clave, o enlace de un solo uso de 48 h). **Clave temporal: vale 3 días** (`DIAS_CLAVE_TEMPORAL`); **5 intentos fallidos bloquean 15 minutos** y dejan fila `bloqueo_acceso` en `historial`.
- Google: solo para dominios permitidos de empresas externas (`dominios.service.ts`); «Continuar con Google» no pide el correo antes. `cuentaDeGoogle` busca por `correoGoogle` y, si no hay, por `correoNotificaciones` en cuentas sin `correoGoogle`. La cuenta debe ser de la misma empresa del dominio.
- **Aprobación de ingreso:** una cuenta nueva de Google queda `PENDIENTE` salvo que `gmail_requiere_aprobacion` sea `false`. `AuthService.cambiarAprobacion` aprueba o rechaza y lo anota en `historial` (`usuario`). Rutas: `POST /api/usuarios/:id/aprobacion` (`usuarios.administrar`) y `POST /api/mi-empresa/personas/:id/aprobacion` (`usuarios.empresa`, solo su empresa). `GET /api/usuarios?pendientes=1` lista las pendientes. En la web: `components/AprobacionIngreso.tsx` (franja, chip y ventana) en Usuarios y Mi empresa.
- **Correo de la cuenta:** `correoNotificaciones` identifica a las cuentas externas y solo lo define el administrador al crearlas. `guardarPerfil` no lo cambia. Esculapio busca por `usuarioEsculapio`; el único enlace por correo es una cuenta del grupo con ese `correoGoogle` y sin `usuarioEsculapio`.
- **Salir:** `AuthService.salir` llama `alSalir` para cortar los sockets de esa sesión, y `TiempoRealProvider` desconecta el socket al desmontarse.
- Sesión: tabla `sesiones`, cookie; duración fija `SESSION_TTL_HOURS`. **Cierre por inactividad:** sin usar el programa por 24 horas la sesión se cierra, salvo administradores (`sesionPorInactividad` en `reglas-acceso.ts`; se aplica en `AuthService.resolver`). La columna `sesiones.ultima_actividad` se actualiza cada 5 minutos como máximo; el tiempo real (socket) no cuenta como actividad. Log: `sesion_inactiva`.

## 7. Tickets

- Estados y transiciones: `tickets/maquina-estados.ts`. ANS: `tickets/ans.ts`. Escalamiento N1→N2→N3: `escalamiento.ts`. Vigilancia de plazos: `TicketsService.revisarPlazos` (por vencer, cierre automático, **aviso a administradores de tickets sin asignar más de 4 h**, configuración `horas_sin_asignar`).
- Asignar: solo a técnicos con el nivel del ticket; un ticket `NUEVO/ESCALADO/REABIERTO` pasa a `ASIGNADO`. Un ticket cerrado no se asigna (409).
- **Reglas de la bandeja (`tickets/bandeja.ts`):** `dondeSinAsignar` (abierto, sin responsable y sin ASIS atendiendo) es la única regla de Inicio, bandeja, Asignación y el aviso `sin_asignar_largo`. `dondeVencidos` y `dondeMios` completan los filtros rápidos. `GET /api/tickets?pagina=N&ver=mios|vencidos|sin-asignar&orden=&sentido=` devuelve `total`, `pagina` y `conteos`. Sin `pagina` sigue el cursor anterior. `GET asignacion/carga?sedeId=` trae hasta 500 pendientes.
- **Acciones según el estado:** `ESTADOS_EN_ATENCION` define dónde se puede escalar. `POST :id/estado` solo acepta casos en atención (o `FIRMA_RECHAZADA`); cerrar y reabrir van por confirmación y descartes. La web usa `ui/gestion-ticket.ts` para ofrecer solo pasos válidos y técnicos del nivel y la empresa.
- **Técnico que se desactiva o deja de ser técnico:** `auth/liberar-casos.ts` deja sus tickets abiertos sin responsable (`ASIGNADO`→`NUEVO`), anota `liberacion` en `historial` y avisa a los administradores (`casos_liberados`). Lo usan Usuarios, Mi empresa, Empresas externas y el rechazo de ingreso.
- **Empresa de atención:** al asignar (`asignar`) o escalar (`escalar`) a un técnico se guarda la empresa para la que atiende (`tickets.empresa_atencion_servidor/cod/nombre`, migración `20261216110000_tickets_empresa_atencion`). La regla vive en `tickets/empresa-atencion.ts` (`empresasDeAtencion`, `elegirEmpresa`): opciones = empresas asignadas al técnico (o todas las de sus servidores); sin nada asignado o externo = no hay que elegir; con una sola se usa sin preguntar; con varias, si no llega elección se usa la empresa del propio ticket y, si no coincide, responde 400 «Elige la empresa de este ticket.». `GET asignacion/carga` devuelve `empresas` por técnico y `sedeCodigo` por ticket; los endpoints `POST :id/asignar` y `:id/escalar` aceptan `empresaServidor` y `empresaCod`. El aviso al técnico dice «Tienes el ticket X para C30 - Nombre» y el historial guarda `empresa`.
- **Empresa del ticket (servidor + código de Esculapio, p. ej. `Campbell|CCSO`):** varias empresas de Esculapio con el mismo nombre (C30, CCSO…) caen en una sola sede, así que el ticket guarda además `empresaServidor/empresaCod/empresaNombre` (migración `20261216120000_tickets_empresa`). `POST /api/tickets` acepta `sedeId` (sede sin código) o `empresaServidor`+`empresaCod`; solo vale si está en `GET /api/tickets/empresas-para-crear` (`TicketsService.empresasPermitidasParaCrear`, regla pura `empresasParaCrear`: externo = la suya, sin elegir; administrador = empresas de Esculapio del catálogo de cada sede del grupo, o la sede si no tiene ninguna; técnico/solicitante = la empresa con la que entró + las asignadas). Si llega solo `sedeId`, `empresaDelTicket` usa una empresa de esa sede. Si no se elige, queda la empresa de la sesión (`empresaCodigo` y `empresaServidor` en `peticion.usuario`). «Empresa activa» filtra por `?empresaCod=` (`dondeEmpresaCod`: los tickets viejos sin empresa salen en todas las de su sede). «Nuevo ticket» solo pregunta la empresa si hay más de una. Al asignar, la lista «Asignar a» muestra técnicos que atienden la empresa del ticket y, si el técnico la atiende, no se pregunta nada (la ventana `EmpresaAsignarModal` queda de respaldo).
- **Ubicación y equipo al crear:** `ubicacionId` debe pertenecer a una empresa permitida para la persona (o a la elegida) y `equipoId` a la sede del ticket; si no, 400.
- **Prioridad al crear:** «Nuevo ticket» pregunta «¿Cómo te afecta?» (`ui/impacto.ts`) y envía `puedeTrabajar`, `personas` y `areaCompleta`; `prioridadPorImpacto` calcula BAJA, MEDIA, ALTA o CRITICA.
- **Actas y firmas (`actas/ciclo-acta.ts`):** `POST /api/actas` solo para el técnico responsable o un administrador, en un caso N2/N3 en atención o en validación. Crear el acta y pasar el ticket a `PENDIENTE_DE_FIRMA` van en una transacción. `confirmar` cierra sin acta si no hay ninguna; si hay una pendiente, deja el caso en `PENDIENTE_DE_FIRMA`, y si se reabre la marca `FIRMA_RECHAZADA`. `actaAdmiteFirma` revisa acta y ticket en cada firma y en los enlaces públicos; `invalidarFirmas` anula enlaces y códigos al cerrar o rechazar. `nuevaVersion: true` crea la siguiente versión de un acta rechazada. `GET /api/tickets/:id` devuelve `acta`; `GET /api/actas/:id` devuelve `admiteFirma`, `motivoRechazo`, `versionSiguiente` y `puedeNuevaVersion`. La web usa `accionDeActa` (`ui/gestion-ticket.ts`).
- **Equipo del inventario (`tickets/equipo-ticket.ts`):** al crear, si el serial o la placa detectados coinciden con un solo equipo de la sede, se enlaza solo. `GET /api/tickets/:id/equipos?q=` y `POST /api/tickets/:id/equipo {equipoId}` (permiso `tickets.resolver`) lo enlazan a mano y anotan `equipo` en `historial`. Web: `components/EquipoDelTicket.tsx`.
- **Inventario (`inventario/coincidencias.ts`):** cada empresa de inventario se vincula a sedes (`GET /api/inventario/sedes`, `PUT empresas/:id/sedes`). Al crear o importar, sede, área y ubicación se buscan por nombre o código; un área o ubicación desconocida queda solo en `atributos`. El responsable sale del Excel, de la elección de la pantalla o del jefe único del área (`GET responsables?sede=`, `PATCH equipos/:id/responsable`, `components/ResponsableEquipo.tsx`).
- **Preventivo:** una orden ejecutada no se repite salvo que su última acta esté `FIRMA_RECHAZADA`, y exige responsable del equipo. `PATCH parametros` solo para `catalogos.editar` o `configuracion.editar`.
- **Inicio y reportes:** cada contador abre la lista con la misma regla: `dondeVista` en `tickets/bandeja.ts` (`?ver=abiertos|escalados|piden-tecnico|confirmar|asignados|asignados-vencidos|asignados-por-vencer|proximos`) y `dondeVistaActa` en `actas/alcance-actas.ts` (`GET /api/actas?ver=pendientes|por-firmar|rechazadas`). `medirSolicitud` (`reportes/informe-datos.ts`) calcula solución y ANS para el resumen y el Excel. Al volver un caso a atención se borra `fechaResolucion`.
- **Cancelar tickets:** `POST /api/tickets/cancelar` con `{ ids, motivo }` (`tickets.cancelar`, administradores). Solo casos en atención; deja estado `CANCELADO`, `motivo_cancelacion`, `cancelacion` en `historial` y el aviso `ticket_cancelado` a solicitante y técnico. La bandeja los oculta salvo a un administrador que filtre por ese estado. Ya no se borran tickets; las filas `ticket_borrado` antiguas siguen en el historial.
- **Equipos y áreas por sede:** `equipos` y `areas` guardan `empresa_servidor` y `empresa_cod`. Un área sin código es común a la empresa y solo la cambia el super administrador.
- La lista `GET /api/tickets` devuelve `responsableId` y `solicitanteId` (para el filtro «Mis tickets»).
- Marca para el administrador de casos que esperan técnico: una sola, **«Necesita técnico»** (`ui/asis.ts → marcaTecnicoPedido`), cuando ASIS derivó o la persona pidió técnico.

## 8. ASIS (asistente de IA)

`agente-ia/` y `tickets/asis-ticket*`. Debe ir directo al punto: máximo 60 palabras y 3 pasos en el chat del ticket, sin inventar; los textos base están en `agente-experto.ts` (`PROMPT_EXPERTO`), `conocimiento-ti.ts` y `asis-ticket.ts`. Los proveedores limitan `max_tokens` (`proveedores.ts`). Entrenamiento: `docs/asistente-conocimiento.md`.

**Lectura e ITIL:** ASIS lee el título, la descripción y el impacto ya indicado («¿Cómo te afecta?» o lo que la persona contó en el chat). No vuelve a preguntar el impacto. Con modelo, lee el caso antes de mandarlo a un técnico; una prioridad alta no lo trata sola como alta complejidad. Si abre el caso desde el chat, `impactoDesdeTexto` (`tickets/ans.ts`) saca el impacto de la conversación: si no se dice que no puede trabajar, queda baja. Sin modelo, un pedido de mantenimiento u otro caso de la lista `requiereTecnicoDeEntrada` sigue yendo directo a un técnico.

**Fotos de evidencia:** el personal de la IPS puede enviar una foto del fallo (equipo, red, impresora o mensaje de error) en el ticket, en el chat de ASIS (botón «Foto», con el modelo encendido) y por WhatsApp. ASIS la mira si hay modelo. «Mi pantalla» sigue pidiendo `AGENTE_PANTALLA=si`. Si el texto nombra datos de pacientes, la foto no se envía al modelo. La foto del chat y la de WhatsApp no se guardan; la del ticket sí, como evidencia. JPG o PNG, hasta 2,5 MB en WhatsApp.

**Plazo de ASIS:** `AsisTicketService.vencerEsperas` corre dentro de `revisarPlazos`. Si ASIS no responde en 10 minutos (`MINUTOS_ESPERA_ASIS`) o la persona no contesta en 2 horas (`MINUTOS_ESPERA_PERSONA`), el caso pasa a `DERIVADO` y aparece en Asignación. Un error inesperado de ASIS también lo deriva. `derivar` solo cambia casos que siguen en `ATENDIENDO` y sin responsable.

## 9. Avisos y notificaciones

**Regla: solo se avisa lo necesario** (2026-12-16). Técnico: le asignan/escalan un ticket (con la empresa), el solicitante responde, un ticket suyo por vencer. Solicitante: su ticket pasó a validación, o hay un mensaje en su ticket. Administrador: `sin_asignar_largo`, `tecnico_solicitado`, `casos_liberados`, actas y firmas; **no** por cada ticket nuevo, mensaje ni validación. Se retiraron los eventos `ticket_creado` y `cambio_nivel` (`EVENTOS_RETIRADOS` en `matriz.ts`: una matriz guardada que los traiga sigue siendo válida y se ignoran). `AvisosService.avisar` acepta `agrupar: { prefijo, titulo }`: si la persona aún no leyó un aviso con ese prefijo se actualiza ese en vez de crear otro (así los mensajes seguidos de un ticket son un solo aviso). Quien se asigna un ticket a sí mismo no recibe aviso. Antes de agregar un aviso nuevo, pregúntate: ¿alguien tiene que actuar?

`notificaciones/avisos.service.ts` + matriz (`matriz.ts`, editable en Configuración → Matriz). Cada evento nuevo se agrega a `MATRIZ_DEFECTO` y a `EVENTOS_NUEVOS`, y se actualiza la prueba `matriz.spec.ts` (hoy 20 eventos). Los ganchos que dependen de `AuthService` viven en `aviso-usuario-nuevo.ts`. Eventos recientes: `casos_liberados`, `sin_asignar_largo`.

**Enlace y correo:** `AvisosService.avisar` guarda la ruta en `notificaciones.enlace` (migración `20261229103000_notificaciones_enlace`). Si quien avisa no pasa `enlace`, `notificaciones/enlace-aviso.ts` la calcula según la clave y el rol; los avisos antiguos se calculan al leerlos. Un aviso nuevo con prefijo propio debe agregarse ahí. El correo sale por la cola `correo` (`cola/correo.ts`, nodemailer o Resend) y la entrega pasa de `PENDIENTE` a `ENVIADO` o `FALLIDO` según el resultado.

## 10. Historial de cambios (auditoría)

Todo va a la tabla `historial` (sin migración): `usuario` (creación/rol/activo/niveles), `cancelacion`, `ticket_borrado` (antiguos), `liberacion`, `clave_temporal`, `bloqueo_acceso`. Se lee con `GET /api/usuarios/historial?tipo=` (permiso `configuracion.editar`) y se ve en Configuración → «Historial de cambios» (`HistorialPage.tsx`).

## 11. Web: patrones de diseño reutilizables

- `components/PantallaVacia.tsx`: pantalla sin datos (ícono + frase corta + botón de acción). Úsala en vez de textos sueltos.
- `components/TablaCargando.tsx`: filas de relleno mientras carga una tabla.
- `ui/orden.tsx` (`useOrdenTabla`): ordenar una tabla al pulsar el título de columna (asc → desc → original).
- Bandeja (`TicketsPage.tsx`): páginas de 20 (`components/PiePaginas.tsx`), filtros rápidos (Todos / Mis tickets / Vencidos / Sin asignar, con cifra) y orden por columna, todo en el servidor, y filtros recordados por persona en `localStorage` (`sis-filtros-tickets`).
- Estilos de estos patrones: final de `diseno-final.css` (`.filtro-chip`, `.th-orden`, `.pantalla-vacia`, `.esqueleto`, `.franja-aviso`, `.celda-sub`).
- ConfigProvider (`App.tsx`): `virtual={false}` y `popupMatchSelectWidth={false}` para que las listas se vean completas.
- **Empresa activa** (`ui/empresa-activa.tsx`, `EmpresaActivaProvider` en `AppLayout`): filtro de vista guardado por persona en `localStorage` (`sis-empresa-activa:<id>`). Opciones desde `GET /api/catalogos/empresas-activas` (administrador del grupo: todas; técnico: sus empresas asignadas o las de sus tickets; el resto no tiene lista). La lista sale junto al nombre (escritorio) o arriba del contenido (celular, `.empresa-movil`). Se aplica en Inicio (`?sede=` del panel, también para técnicos), Tickets (`sedeId`), Asignación (filtra pendientes por `sedeId`), Inventario, Preventivo, Actas y Reportes (`?sede=`). **Aislamiento en el servidor:** `modules/auth/alcance-empresa.ts` (`sedeDeAlcance`): una persona de empresa externa queda siempre en su `sedeId` aunque pida otra; el grupo puede elegir. Inventario y Preventivo filtran por `equipo.sedeId` (los esquemas por `empresa.sedes`), Actas por `ticket.sedeId`/`orden.equipo.sedeId` (`actas/alcance-actas.ts`, y `FirmaService.asegurarEmpresa` para detalle, PDF y firmas), Reportes por `ticket.sedeId`. Pruebas: `alcance-empresa.spec`, `inventario-empresa.spec`, `preventivo-empresa.spec`, `alcance-actas.spec`, `firma-empresa.spec`, `reportes-empresa.spec`.
- `components/EmpresaAsignarModal.tsx` (`useElegirEmpresa`): ventana centrada para elegir la empresa del ticket; devuelve `{}` si no hay nada que elegir, la elección, o `null` si se cancela. Se usa en Asignación y en el detalle del ticket (asignar, tomar y escalar).
- Tablas de datos de personas externas: la de «Personas» junta correo y usuario en una celda (`.celda-sub`) para verse compacta.

**Listas de empresas:** toda lista para elegir empresas de Esculapio usa `empresasPorServidor` y `{...LISTA_EMPRESAS}` de `ui/empresas-por-servidor.tsx`. El nombre visible de cada servidor se ajusta en `NOMBRES`.

## 12. Registro de cambios (lo más nuevo arriba)

| Fecha | Cambio |
|---|---|
| 2026-12-30 | ASIS lee el caso y el impacto ya indicado, no pregunta «cómo te afecta» y no marca alta la prioridad de un caso abierto desde el chat si la persona puede seguir. Usa ITIL 4 para clasificar y dar el primer paso. Sin migración. |
| 2026-12-30 | ASIS acepta fotos de evidencia del fallo de TI en el chat web y por WhatsApp. Una foto ya no se trata como dato de paciente; si el texto nombra un paciente, no se envía al modelo. Sin migración. |
| 2026-12-29 | Las listas de empresas (Nuevo ticket, Usuarios, Nueva persona, Áreas e Inventario) salen separadas por servidor, con el servidor fijo arriba y buscador sin tildes (`ui/empresas-por-servidor.tsx`). Marcar dos veces seguidas un aviso como leído ya no da error 500. |
| 2026-12-29 | Super administrador y administradores por sede: `victor.yepes` y `jogaza` ven todo; los demás administradores solo sus sedes (servidor + código) en todas las pantallas; «Cancelar ticket» con motivo reemplaza a «Borrar»; «Nueva persona» en Usuarios; inventario y áreas por sede. Migración `20261229170000_super_admin_y_sedes`. |
| 2026-12-29 | Empresas por servidor + código: «Nuevo ticket» muestra solo las 37 empresas de la lista oficial, con su sede; «CM - Fundación Campbell» ya no guarda el ticket en Baru y vuelven a salir Maria Reina y Valle Salud; el ingreso, la empresa activa, la asignación y el Excel de inventario dejan de confundir empresas con el mismo código (`sedeDeEmpresa`, `sedeDelIngreso`, `buscarSede`). Migración `20261229150000_empresas_oficiales`. |
| 2026-12-29 | Inventario, preventivo, avisos y reportes: crear e importar equipos reconoce sedes y áreas por nombre; empresas de inventario vinculadas a sedes; responsable por equipo; ticket enlazado al inventario; cada aviso guarda su enlace; correo real por SMTP o Resend; contadores del inicio y ANS iguales a las listas y al Excel. Migración `20261229103000_notificaciones_enlace`. |
| 2026-12-29 | Cierre, actas y firmas: el acta la genera el técnico del caso o un administrador al terminar la atención y deja el caso en `PENDIENTE_DE_FIRMA`; confirmar ya no deja actas pendientes; los enlaces de firma se anulan al terminar el acta; «Crear versión nueva» tras un rechazo (`actas/ciclo-acta.ts`). Sin migraciones. |
| 2026-12-29 | Bandeja, asignación y atención: bandeja y descartes por páginas con filtros y orden en el servidor; una sola regla de «sin asignar» (`tickets/bandeja.ts`); Empresas externas libera los casos del técnico desactivado; escalar, asignar y gestionar solo en estados válidos (`ui/gestion-ticket.ts`). Sin migraciones. |
| 2026-12-29 | Ingreso y creación: aprobar o rechazar cuentas nuevas de Google en Usuarios y Mi empresa (`AprobacionIngreso.tsx`, `POST /api/mi-empresa/personas/:id/aprobacion`); el administrador elige la empresa de Esculapio y el ticket la guarda; plazo de ASIS (`vencerEsperas`); «¿Cómo te afecta?» define la prioridad. Sin migraciones. |
| 2026-12-29 | Aislamiento entre empresas y usuarios: el filtro `sedeId` de la bandeja ya no amplía el alcance; ubicación y equipo validados al crear el ticket; tiempo real revisa permisos por ticket y se corta al salir; `ticket:creado` solo a quien puede verlo; conversaciones de IA con alcance (`alcance-conversaciones.ts`); el correo de la cuenta no se cambia desde el perfil y Google exige la misma empresa del dominio. Sin migraciones. |
| 2026-12-16 | Cabos sueltos: `modules/tareas/tareas.service.ts` programa `revisarPlazos`, `vencer` y `generar` (antes solo manuales); «Resueltos por IA» cuenta tickets con `asisEstado = RESUELTO` (panel y reportes); `config/zona-horaria.ts` fija la zona de Colombia y da `inicioDelDia/Mes`; panel por empresa (actas, preventivos, técnicos); avisos de órdenes vencidas por empresa; `usuario_nuevo`/enlace pedido llevan al administrador externo a `/mi-empresa`; `whatsapp_fallo` solo al grupo. Sin migraciones. |
| 2026-12-16 | Empresas externas con administración propia: permiso `usuarios.empresa` (solo externas, `PERMISOS_SOLO_EXTERNAS`), módulo `externas/mi-empresa.service.ts` + `MiEmpresaController` (`api/mi-empresa`), `crearCuenta` acepta `rol`/`niveles`, `liberarCasosDe` extraído a `auth/liberar-casos.ts`, `AvisosService.idsAdministradores(excluir, sedeId)` limita avisos de administrador por empresa, `exigirTecnicoDeAlcance` en `asignar`/`escalar`, pantalla `MiEmpresaPage` y campo Rol en `EmpresasExternasPage`. Sin migraciones. |
| 2026-12-16 | «Nuevo ticket»: el campo Área ahora es siempre opcional (antes era obligatorio si la empresa tenía áreas); si la empresa no tiene áreas, el campo sale desactivado con «Esta empresa no tiene áreas». |
| 2026-12-16 | La ventana con varios avisos (`ui/AvisosIngreso.tsx`) usa el mismo diseño: encabezado con campana y una fila por aviso con icono de color, frase clara (`describirAviso`), ticket y hora. Los iconos viven en `ui/iconos-aviso.tsx`. |
| 2026-12-16 | Aviso al solicitante cuando se asigna o cambia el técnico de su ticket (evento nuevo `solicitud_asignada` en la matriz; `avisarSolicitanteAsignacion` en `tickets.service.ts`). El modal de avisos se rediseña (`ui/AvisoModal.tsx` + `ui/aviso-tipo.ts`): icono, etiqueta, título claro, ticket, datos y botón según el tipo; el aviso en vivo ahora lleva `evento`. |
| 2026-12-16 | Campana y modal de avisos se sincronizan con el servidor (`GET /api/notificaciones/sin-leer`): al ingresar, al reconectar el tiempo real, al volver a la pestaña, cada minuto y al cambiar de pantalla; un aviso que llegó con la pantalla desconectada ya no se pierde. El saludo de ASIS queda «Hola X, soy ASIS, el asistente de TI.». |
| 2026-12-16 | ASIS acotado a infraestructura de TI (computadores, redes, telecomunicaciones, servidores y equipos de comunicaciones): se quita el celular y el modo avión de sus guías (`conocimiento-ti.ts`), los prompts (`PROMPT_ASIS_TICKET`, `PROMPT_EXPERTO`) dicen que no da soporte a celulares y `sugiereAlgoTecnico` deriva a un técnico cualquier respuesta que pida usar el celular. |
| 2026-12-16 | «Nuevo ticket» ofrece las empresas que la persona tiene en su servidor: al entrar con Esculapio se guardan en `sesiones.empresas_esculapio` (migración `20261216140000_sesiones_empresas_esculapio`), se exponen como `peticion.usuario.empresasDisponibles` y entran en `empresasParaCrear` (sesión primero, luego las del servidor, luego las asignadas). Las sesiones abiertas antes del cambio no las tienen: al volver a entrar quedan. Además, la hora de los mensajes cortos del chat ya no se monta sobre el texto (`.wa-burbuja` con ancho mínimo). |
| 2026-12-16 | Inventario: el técnico también puede importar Excel. `POST /api/inventario/importar/preview` y `/confirmar` aceptan `catalogos.editar` o `preventivo.ejecutar`; cambiar las columnas del esquema (`reemplazarEsquema`) y guardar el mapeo siguen siendo solo de `catalogos.editar` (el técnico recibe 403 / se ignora); las empresas externas solo importan a su empresa. La pestaña «Esquema / formulario» sigue solo para `catalogos.editar`. |
| 2026-12-16 | Formularios «Nueva persona» (Mi empresa y Empresas externas): nombres y apellidos obligatorios con asterisco rojo, textos de ayuda dentro de cada campo, borde rojo en los campos que faltan tras tocar «Crear». Bandeja de tickets: la columna «Empresa» muestra el mismo texto (sin etiqueta) para empresas externas y del grupo. |
| 2026-12-16 | Personas de empresas externas: el correo y el usuario son opcionales, pero hace falta al menos uno (`ExternasService.crearCuenta` rechaza con 400 si no hay ninguno; `correoNotificaciones` puede quedar vacío). Aplica a «Mi empresa» y a «Empresas externas». |
| 2026-12-16 | Bandeja de tickets: el personal del grupo (no el de una empresa externa) ve la columna «Empresa»; `GET /api/tickets` devuelve `empresa` (nombre de la empresa externa, o la empresa de Esculapio del caso, o la sede) y `empresaExterna`. |
| 2026-12-16 | Botones al final de cada fila (`.acciones-caja`): ancho igual (8rem), 1.5rem de aire hacia el borde del cuadro en todas las `.tabla-sis`, y apilados en vertical entre 761 y 1250 px para no empujar la tabla. Corrección: «Todas las empresas» y la ausencia de selector aplican solo al administrador del grupo, no al de una empresa externa. |
| 2026-12-16 | El administrador ya no tiene selector de «Empresa activa»: `EmpresaActivaProvider` no carga opciones para `ADMINISTRADOR` (siempre «todas») y la cabecera muestra «Todas las empresas». El técnico no cambia. |
| 2026-12-16 | Interfaz: sin recuadro de foco verde en ningún control (tokens de antd en `App.tsx` + capa final de `diseno-final.css`); cabecera rediseñada (más aire arriba/abajo, chip de usuario compacto, numerito de la campana que no toca el borde; `100dvh` y body fijo); `ui/BotonArchivo.tsx` (clase `selector-archivo`) reemplaza los `<input type=file>` nativos (Inventario→Importar Excel y foto del preventivo) y `::file-selector-button` de respaldo; se quitó el aviso «Estos servidores no respondieron» de Usuarios; en Inventario las pestañas «Esquema / formulario» e «Importar Excel» solo se muestran con `catalogos.editar` (el técnico solo ve la lista de equipos). Sin cambios de API ni migraciones. |
| 2026-12-16 | «Empresa activa» por empresa de Esculapio (C30, CCSO…): el ticket guarda su empresa (migración `20261216120000_tickets_empresa`), `GET /api/catalogos/empresas-activas` devuelve `sedeId` + `cod` + `servidor`, filtros `?empresaCod=` / `?empresa=` en Tickets, panel del técnico y Asignación, y «Nuevo ticket» elige por empresa. |
| 2026-12-16 | Inventario, Preventivo, Actas y Reportes limitados por empresa en el servidor (`?sede=` con la «Empresa activa» para el grupo; la empresa externa queda siempre en la suya) y pruebas de aislamiento. Sin migraciones ni variables. |
| 2026-12-16 | Cierre de sesión tras 24 h sin uso (no aplica a administradores): migración `20261216100000_sesiones_ultima_actividad`, regla en `resolver`, evento de log `sesion_inactiva`. |
| 2026-12-16 | Pantallas vacías con `PantallaVacia` en todas las pantallas de lista (Asignación, Dominios, Empresas externas, Descartes, Actas, Notificaciones, Conocimiento, Plantillas, Matriz, Agente). |
| 2026-12-16 | Se crea este manual y su regla (`AGENTS.md`, `CLAUDE.md`, `.cursorrules`, `.github/copilot-instructions.md`, `npm run verificar:manuales`). Marca única «Necesita técnico»; la marca va debajo del nombre en el cuadro Responsable. Tabla de Personas externas compacta (correo y usuario en una celda). |
| 2026-12-16 | Administrador de empresa externa limitado a su empresa y sin Reportes (`reportes.globales`). Técnico dado de baja libera sus casos y avisa. Aviso de tickets sin asignar > 4 h. Clave temporal vence a los 3 días; bloqueo de ingreso queda en historial. Pantalla «Historial de cambios». Aviso de servidor de Esculapio caído en Usuarios. Bandeja con filtros rápidos, orden por columna, filtros recordados, pantallas vacías y carga. |
| 2026-12-16 | El técnico solo ve los tickets que tiene asignados o que creó. Desplegables con opciones completas. Asunto de la bandeja con más espacio. Respuestas cortas de ASIS. |
| 2026-12-16 | Catálogo completo de Esculapio con usuario de catálogo, empresa exacta en la cabecera, empresas agrupadas por servidor, «Continuar con Google» sin escribir correo, rediseño de tablas y botones (`diseno-final.css`). |

(Cambios anteriores: ver `docs/MANUAL-CONFIGURACION.md`, secciones 13 a 25.)

## 13. Dónde está cada documento

| Documento | Para qué |
|---|---|
| `MANUAL_DE_DESARROLLADOR.md` (este) | Mapa, reglas y registro de cambios. Primero que se lee. |
| `MANUAL_DE_USUARIO.md` | Manual por rol (solicitante, técnico, administrador). Se genera desde `manual-datos.ts`. |
| `docs/MANUAL-CONFIGURACION.md` | Manual general: arquitectura, variables, ingreso, despliegue, detalle por tema. |
| `docs/railway.md` | Despliegue y «Cómo leer el log». |
| `docs/ERRORES-QUE-TUMBAN-EL-SITIO.md` | Error 502 y otros fallos de arranque. |
| `docs/INDICE.md` | Índice de todo. |
