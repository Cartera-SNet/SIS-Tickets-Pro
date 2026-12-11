# Manual de usuario · SIS Mesa de Ayuda

Guía práctica para crear, atender y cerrar tickets. La misma información está en la app (menú **Manual**) y en este archivo.

**Imágenes:** carpeta [`docs/manual/`](./manual/) (también servidas en la app como `/manual/*.svg`).

---

## Ingresar a la mesa de ayuda

- **Con usuario de Esculapio:** escriba usuario y contraseña, elija el servidor y toque **Conectar**. Después elija la empresa y toque **Ingresar**. Con **Cambiar** vuelve al primer paso.
- **Ingreso con Google:** por ahora está apagado, así que el botón no aparece. Entre siempre con su usuario de Esculapio.

## 1. Vista rápida del ciclo

![Ciclo de vida del ticket](./manual/ciclo-ticket.svg)

1. El **solicitante** crea el ticket (descripción, sede, categoría, evidencias).
2. El caso entra a la bandeja (asignación automática o por mesa).
3. El técnico atiende por **chat en vivo** y sube evidencias de avance.
4. Si hace falta, **escala** a N2 o N3 (con asignación obligatoria).
5. El técnico marca **solucionado**; el solicitante **confirma o rechaza**.
6. El ticket queda **cerrado** (confirmación, rechazo→reabre, o cierre automático a las 24 h). N2/N3 pueden emitir el **acta** desde Seguimiento.

---

## 2. Roles

![Roles del sistema](./manual/roles.svg)

| Rol | Qué hace |
|---|---|
| **Solicitante** | Crea tickets, chatea, ve evidencias, confirma o rechaza la solución, usa el Agente IA. |
| **Técnico N1 / N2 / N3** | Atiende bandeja, escala, avisa solución, preventivo, conocimiento. N2/N3 generan actas. |
| **Administrador** | Todo lo anterior + usuarios, catálogos, matriz, reportes, configuración del agente. |

Usuarios de demostración (solo con `AUTH_MODE=dev`):

| Usuario | Rol |
|---|---|
| Ana Gómez | Solicitante |
| Luis Pérez | Técnico |
| Marta Ruiz | Administradora |

---

## 3. Crear un ticket

1. Entra a **Nuevo ticket**.
2. Completa título/descripción, sede, categoría y prioridad.
3. **Equipo** (opcional): puedes precargar nombre y serial con el script Windows:
   - Descarga `/scripts/obtener-equipo-sis.ps1` desde la pantalla.
   - Ejecútalo en PowerShell; abre el formulario con `?equipo=` y `?serial=`.
   - Detalle en [`docs/equipo-script-windows.md`](./equipo-script-windows.md).
4. Adjunta evidencias (imagen, PDF o texto) si las tienes.
5. Envía. Recibirás el número de ticket y la bandeja se actualiza **en vivo** (toasts + lista).

---

## 4. Conversación (estilo WhatsApp / Telegram)

![Chat y toasts en vivo](./manual/chat-whatsapp.svg)

- Abre el ticket → pestaña de **conversación / hilo**.
- **Tus mensajes** aparecen a la derecha; los del otro lado, a la izquierda.
- Puedes enviar **texto**, **evidencia** o ambos (botón adjuntar + Enviar).
- No hace falta refrescar: Socket.IO entrega el mensaje al instante a solicitante y técnico.
- Un **toast con timbre** avisa mensajes nuevos; al hacer clic abres el chat del ticket (`?tab=hilo`).
- Las notificaciones del listado también llevan a la conversación.

---

## 5. Escalamiento

![Escalamiento N1 → N2 → N3](./manual/escalamiento.svg)

- Solo se escala **hacia arriba** (no hay devolución de nivel).
- Campos obligatorios: **Motivo**, **Acción realizada** y **asignar** a un técnico o al administrador.
- Desde **N2** solo se puede escalar a **N3**.
- N1 puede ir a N2 o directo a N3 según el caso.

---

## 6. Solución y confirmación

![Confirmación de solución](./manual/confirmacion.svg)

1. El técnico marca el ticket como **solucionado** (con comentario).
2. El solicitante recibe aviso y puede:
   - **Confirmar** → estado **Cerrado**.
   - **Rechazar** (con comentario) → el ticket se **reabre**.
3. Si no responde en **24 horas**, el sistema cierra automáticamente.
4. El solicitante ve el **avance y las evidencias** del técnico en el detalle.
5. N2/N3 generan el **acta de cierre** desde **Seguimiento**: el PDF toma ID, solicitante, equipo, fechas, solución, evidencias y confirmación.

---

## 7. Otras pantallas

| Pantalla | Quién | Para qué |
|---|---|---|
| **Inicio** | Todos | Resumen del día y accesos rápidos. |
| **Asignación / Descartes** | Técnico / Admin | Repartir carga y revisar descartados. |
| **Asistente ASIS** | Todos (botón del robot) | Consultas de equipo, red o apps. Con IA conectada: experto en TI, «Abrir un caso» y, si se activó, «Mostrar mi pantalla» (ver MANUAL_DE_USUARIO.md). Técnicos ven supervisión WhatsApp. |
| **Mant. preventivo** | Técnico / Admin | Órdenes, checklist e historial por equipo. |
| **Actas / Verificar** | Todos (verificar) | Emitir o validar un acta con código. |
| **Notificaciones** | Todos | Respuestas, estados y vencimientos. |
| **Base de conocimiento** | Técnico / Admin | Artículos que también usa el agente. |
| **Reportes** | Admin | Estados, tiempos y ANS. |
| **Configuración** | Admin | Sedes, categorías, usuarios, matriz, agente, plantillas. |
| **Manual** | Todos | Esta guía dentro de la app. |

---

### Su nombre (primer ingreso)

La primera vez que entra, aparece una ventana en el centro: **Asignar nombre**. Escriba sus **Nombres** y sus **Apellidos**; las dos casillas son obligatorias y puede poner uno o varios. No importa si escribe en mayúsculas o minúsculas: el sistema siempre lo guarda con la primera letra de cada nombre y apellido en mayúscula (por ejemplo, «ANIBAL CASTRO» queda «Anibal Castro»). Ese es el nombre que verá en sus tickets y en las actas. Toque **Guardar y continuar**.

## Avisos con ventana y sonido

Cada vez que llega una notificación nueva (le asignaron un ticket, le respondieron, un caso se solucionó, hay un acta por firmar…) aparece **al instante una ventana en el centro** y suena un timbre. Toque **Abrir** (o **Responder**, si es un mensaje) para ir al ticket, o **Cerrar** para seguir con lo que hacía. Si llegan varias a la vez, se muestran una tras otra, y con **Cerrar todas** las despeja. Si ya está mirando el chat de ese ticket, no lo interrumpe.

- El botón del **altavoz** (arriba, junto a la luna) silencia o activa el sonido. La ventana sigue saliendo aunque silencie el sonido.
- Algunos navegadores solo dejan sonar el timbre después de que usted toque la página una vez.
- **Administradores:** además de los tickets nuevos, reciben aviso cuando un caso se escala de nivel, pasa a validación, un acta queda firmada o el solicitante **rechaza una firma**.
- **Técnicos:** si el solicitante rechaza una firma, reciben el aviso con el motivo y el caso vuelve a «En sitio».

## Asignar por nivel (administrador)

Al asignar un ticket, la lista solo muestra a los técnicos del **mismo nivel** del ticket (un ticket N2 va a un técnico N2) y a los administradores, que atienden todos los niveles. Junto a cada nombre verá sus niveles, su sede y cuántos tickets abiertos tiene.

Para que un técnico reciba tickets, primero asígnele sus niveles en **Configuración → Usuarios, áreas y roles → Niveles de atención** (N1 remoto, N2 en sitio, N3 especialista). Un técnico sin nivel no aparece en la lista de asignar.

## Modo claro y modo oscuro

La página abre en modo claro; el botón de la luna (arriba, junto a la campana) pasa a modo oscuro y el del sol vuelve al claro. La elección se recuerda en ese equipo.

## 8. Consejos rápidos

- Describe el problema con **qué pasó**, **dónde** y **desde cuándo**.
- Adjunta capturas: aceleran N1.
- No cierres el chat hasta confirmar la solución.
- Si el toast no suena, revisa que el navegador no esté silenciado.
- Ante dudas de configuración o despliegue, usa el [Manual de configuración](./MANUAL-CONFIGURACION.md).
