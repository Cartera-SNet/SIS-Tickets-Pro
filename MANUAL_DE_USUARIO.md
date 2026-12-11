# Manual de usuario – SIS Mesa de Ayuda

Este manual también está dentro de la app, en el menú **Manual**. Si cambias una pantalla, actualiza ambos.

Guías completas con diagramas:

- [`docs/MANUAL-USUARIO.md`](docs/MANUAL-USUARIO.md) — uso diario de tickets, chat, escalamiento y cierre  
- [`docs/MANUAL-CONFIGURACION.md`](docs/MANUAL-CONFIGURACION.md) — arquitectura, variables, Railway y reglas de negocio  
- Imágenes: [`docs/manual/`](docs/manual/) (también en `/manual/*.svg` dentro de la app)

## Resumen rápido

- **Inicio**: resumen del día y accesos rápidos.
- **Nuevo ticket** (solicitante): describe el problema, adjunta evidencias (imagen, PDF o texto) y envía. Opcional: script Windows para nombre/serial del equipo.
- **Tickets**: bandeja en vivo; detalle con conversación estilo WhatsApp, evidencias e historial. El solicitante confirma o rechaza la solución (24 h → cierre automático).
- **Escalamiento**: motivo + acciones + asignación; N2 solo a N3.
- **Asignación / Descartes** (técnico, administrador): repartir casos y revisar descartados.
- **Asistente (botón del robot)**: para todos los roles; ver «Asistente ASIS». Los técnicos ven además la supervisión de WhatsApp.
- **Mant. preventivo**: órdenes programadas, checklists e historial por equipo.
- **Actas de cierre**: generar desde Seguimiento (N2/N3) y verificar con código.
- **Notificaciones**, **Base de conocimiento**, **Reportes**, **Configuración**.

## Ingresar a la mesa de ayuda

- **Con usuario de Esculapio:** escriba usuario y contraseña, elija el servidor y toque **Conectar**. Después elija la empresa y toque **Ingresar**. Con **Cambiar** vuelve al primer paso.
- **Ingreso con Google:** por ahora está apagado, así que el botón no aparece. Entre siempre con su usuario de Esculapio.

## Su nombre (primer ingreso)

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

La página abre en **modo claro**. Con el botón de la **luna** (arriba, junto a la campana) pasa a **modo oscuro**, y con el del **sol** vuelve al claro. La elección se recuerda en ese equipo y navegador.

## Acta de cierre

- **Logo:** la hoja y la barra de arriba muestran el logo de la empresa que elegiste al entrar. Mientras una empresa no tenga logo propio, sale el de SIS.
- **Cómo se firma:** primero el técnico, dentro del recuadro. Después el solicitante (o el jefe de área en un mantenimiento preventivo): en el mismo equipo, escribiendo el código que le llega, o desde un enlace en su celular o computador.
- **Firmas visibles:** el técnico y el solicitante ven las dos firmas en la pantalla del acta, sin fondo blanco, y también salen así en el PDF.
- **PDF:** aparece el botón «Descargar PDF» cuando las dos personas ya firmaron.
- **Agregar el logo de una empresa:** ver `apps/web/public/logos-empresas/LEEME.md`.

## Asistente ASIS

Al entrar, junto al botón del asistente (abajo a la derecha) aparece un saludo: «Hola, soy ASIS, tu asistente de TI. ¿En qué te puedo ayudar?». Sale una vez por sesión, se esconde solo a los pocos segundos y, si lo toca, abre el chat.

Se abre con el botón del robot, abajo a la derecha. Sin inteligencia artificial conectada funciona como siempre («ASIS», nivel 1): reconoce palabras, guía con artículos y abre casos.

El asistente se llama **ASIS**. Con la inteligencia artificial conectada responde como experto en TI:

- **Pregunta lo que necesites** sobre equipos, redes, cableado, enlaces, HTTP y HTTPS o ITIL.
- **Abrir un caso:** crea el ticket con lo que le contaste.
- **Mostrar mi pantalla:** solo aparece si se activó, y en computador. El navegador pregunta qué quieres mostrar, se toma **una sola foto**, la ves antes de enviarla y puedes quitarla. No queda grabando ni maneja el equipo.
- **Cuidado:** no muestres ni escribas datos de pacientes, contraseñas ni documentos. El asistente puede equivocarse; para cambios delicados pide un técnico.

Cómo conectarlo: ver `docs/railway.md`, sección «Asistente con inteligencia artificial».
