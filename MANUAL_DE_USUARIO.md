# Manual de usuario · SIS Mesa de Ayuda

> Este archivo se genera desde `apps/web/src/pages/manual-datos.ts`, el mismo texto que muestra el menú **Manual** de la app.
> No lo edite a mano: cambie ese archivo y ejecute `npm run manual`.

Hay un manual para cada rol. En la app cada persona ve solo el suyo; el administrador puede leer los tres.

- [Manual del solicitante](#manual-del-solicitante)
- [Manual del técnico](#manual-del-técnico)
- [Manual del administrador](#manual-del-administrador)

Guías para quien administra el sistema: [`docs/MANUAL-CONFIGURACION.md`](docs/MANUAL-CONFIGURACION.md) (variables y arquitectura) y [`docs/railway.md`](docs/railway.md) (despliegue y lectura del log).

---

## Manual del solicitante

Cómo pedir ayuda, seguir sus casos y confirmar cuando se los solucionan.

### Ingresar

- Escriba su usuario y contraseña de Esculapio, elija el servidor y toque «Conectar». Después elija la empresa y toque «Ingresar». Todas las personas, administradores incluidos, eligen servidor y empresa. Si el administrador le asignó servidores o empresas, solo verá esos.
- Si se equivocó de usuario, toque «Cambiar» para volver al primer paso.
- Si su empresa es externa (no usa Esculapio), toque «Empresa externa», escriba su correo o usuario y su contraseña. La primera vez use el enlace que le dio el administrador para crear su contraseña. Si no puede entrar, toque «¿No puedes entrar?» y se avisa al administrador.
- Las empresas del grupo ingresan solo con su usuario de Esculapio. Las empresas externas también pueden tocar «Continuar con Google»: se abre la lista de sus cuentas de Google, elige la de su empresa y entra, sin escribir el correo. Solo entran los correos de los dominios autorizados; con otro correo (por ejemplo, uno personal) aparece un aviso y no se puede ingresar ni registrarse.
- Arriba, junto a su nombre, siempre ve su rol y la empresa con la que ingresó, con su código tal como la eligió al entrar (por ejemplo, si eligió «CCSO - Fundacion Campbell», eso es lo que ve). Si necesita otra empresa, toque «Salir» y vuelva a ingresar.
- La primera vez aparece la ventana «Asignar nombre»: escriba sus nombres y sus apellidos y toque «Guardar y continuar». Ese nombre es el que verán en los tickets y en las actas.
- En el celular, las listas largas se ven como tarjetas compactas: toque una tarjeta para ver sus botones.
- Si pasa 24 horas sin usar el programa, la sesión se cierra y debe ingresar de nuevo. A los administradores no se les cierra.
- Al tocar «Salir» se cierra su sesión por completo. Si otra persona entra en el mismo navegador, solo recibe sus propios avisos.
- En las empresas externas, el correo de la cuenta lo registra el administrador al crearla.

### Inicio

- Es su resumen: cuántos tickets tiene abiertos, cuántos esperan su confirmación y sus últimos tickets con el estado de cada uno.
- Toque una cifra para ver solo esos tickets. Toque un ticket para abrirlo. Desde aquí también puede crear un ticket nuevo.

### Crear un ticket

- Entre a «Nuevo ticket». Escriba un título corto (sale siempre en mayúsculas) y cuente qué está pasando: qué falló y en qué equipo o lugar.
- Si tiene más de una empresa en su servidor, elija para cuál es el ticket en «Empresa» (sale marcada la que usó para entrar, cada una con su código y su sede, por ejemplo «CCM - Fundacion Campbell (Malambo)»). Si son de varios servidores, salen separadas por servidor. Si el administrador le asignó empresas, solo salen esas. Si solo tiene una, no se le pregunta.
- En «¿Cómo te afecta?» elija la opción que mejor describa el problema. Con eso se define la prioridad del caso.
- Si quiere, elija su área (es opcional; hay empresas sin áreas). También puede adjuntar fotos, capturas o un PDF (hasta 5 archivos).
- Toque «Enviar caso». Le damos un número de ticket y ASIS empieza a atenderlo en la conversación.
- El nombre y el serial del equipo se llenan solos cuando el computador tiene instalado el script de SIS; si no, puede continuar igual.

![Diagrama del ciclo de vida del ticket](docs/manual/ciclo-ticket.svg) 
*Nuevo → atención → escalamiento opcional → solucionado → cerrado*

### Seguir sus tickets

- En «Tickets» ve todos sus casos. La lista se actualiza sola cuando algo cambia.
- Abra un ticket para conversar con el técnico. Sus mensajes salen a la derecha y los del técnico a la izquierda. Puede escribir, subir evidencias o las dos cosas.
- La barra de buscar, arriba, encuentra sus tickets por número o por título.
- Si tiene tickets anteriores sin título, al ingresar le pedimos uno para cada uno.

![Chat del ticket con burbujas](docs/manual/chat-whatsapp.svg) 
*La conversación con el técnico, en vivo*

### Confirmar la solución

- Cuando el técnico termina, el ticket pasa a «Validación» y le avisamos: ábralo y confirme si quedó resuelto.
- Si confirma, el caso se cierra. Si todavía tiene el problema, diga que aún no está solucionado y escriba qué pasa: el caso se reabre.
- Si no responde en 24 horas, el caso se cierra solo.

![Confirmación o rechazo de la solución](docs/manual/confirmacion.svg) 
*Confirmar cierra; rechazar reabre; 24 h sin respuesta cierra solo*

### Firmar el acta

- En algunos casos el técnico deja un acta de cierre. Primero firma el técnico y luego usted.
- Usted firma dibujando en el recuadro: ahí mismo, en el equipo del técnico con el código que le llega, o desde un enlace que recibe en su propio equipo.
- Si un administrador cancela su ticket, le llega un aviso con el motivo. Ábralo desde el aviso para leerlo; ya no sale en su lista.
- Si no está de acuerdo, puede rechazar la firma y escribir el motivo; el técnico y el administrador reciben el aviso.
- Cuando el caso tiene acta, se cierra con su firma. El enlace deja de servir apenas el acta se firma, se rechaza o vence.

### Avisos con ventana y sonido

- Cuando le llega un aviso nuevo aparece una ventana en el centro de la pantalla y suena un timbre.
- Toque el botón del aviso («Abrir ticket», «Abrir acta», «Responder»…) para ir a esa pantalla, o «Cerrar» para seguir con lo suyo. Si llegan varios, salen uno tras otro; «Cerrar todas» los despeja.
- Si al ingresar tiene avisos sin leer, salen juntos en una sola ventana, una fila por aviso con su icono de color, el número del ticket y cuándo llegó. «Cerrar» los deja sin leer; «Marcar todas como leídas» los despeja; «Ver todas» abre el centro de notificaciones.
- Los avisos más importantes también llegan a su correo, con un botón para abrirlos.
- El botón del altavoz, arriba, silencia o activa el sonido. La ventana sigue saliendo aunque silencie el timbre.
- Algunos navegadores solo dejan sonar el timbre después de que usted toque la página una vez.
- La campana, arriba, lleva al centro de notificaciones. Abre en «Sin leer»: allí solo ve lo pendiente y, cuando abre un aviso, pasa a leído. En «Todas» están los leídos y los no leídos juntos. Cada aviso sale en una ventana con su icono y lo que pasó: por ejemplo, al solicitante «Tu solicitud ya fue asignada» (con el técnico que la atiende), al técnico «Te asignaron un ticket» y al administrador «Un caso espera técnico». El número rojo de la campana se pone al día solo; si un aviso le llegó mientras la pantalla estaba sin conexión, sale en la ventana apenas vuelve.
- Solo le avisamos de lo que de verdad necesita: un caso que le asignan, una respuesta en un ticket suyo, un caso por vencer o una solución para confirmar. Los mensajes seguidos de un mismo ticket llegan como un solo aviso («Mensajes nuevos en MA-0030»). No hay aviso por haber creado un ticket, por quién lo atiende ni por cambios de nivel: eso lo ve dentro del ticket.
- Si tiene varias empresas, junto a su nombre (arriba) puede elegir la «Empresa activa». Cada empresa sale con su código, por ejemplo «C30 - Fundacion Campbell» y «CCSO - Fundacion Campbell»: aunque se llamen parecido, son empresas distintas. Inicio, Tickets, Asignación, Inventario, Mantenimiento preventivo, Actas y Reportes muestran solo lo de esa empresa; «Todas» las muestra todas. En el celular la lista sale arriba de la pantalla. La opción se recuerda. Los administradores no necesitan elegir: siempre ven todas las empresas.

### ASIS en su ticket

- Apenas crea un ticket, ASIS lee lo que usted escribió y cómo le afecta, y es el primero en atenderlo. No le vuelve a preguntar eso. En «Quién atiende» verá «Asistente de IA».
- Si es algo sencillo, ASIS le da unos pasos fáciles por la conversación del ticket. Puede responderle, enviar una foto del fallo o pegar una captura con Ctrl+V.
- ASIS siempre se presenta en su primer mensaje. Si ya quedó, toque «Ya quedó» y cerramos su solicitud.
- Si no se resuelve, cuéntele a ASIS cómo le fue. Cuando ASIS le responde por segunda vez aparece «Pedir un técnico»: avisamos a la mesa de ayuda.
- ASIS atiende computadores, redes, telecomunicaciones, servidores y equipos de comunicaciones (routers, switches y similares). No da soporte a celulares ni tabletas.
- Si el caso necesita a un técnico, ASIS se lo dice y no intenta resolverlo. Cuando un técnico lo toma, le avisamos quién es.
- Si ASIS no responde o usted deja de contestar por unas dos horas, su caso pasa a un técnico.
- Antes de enviar una foto, revise que se vea el fallo y que no aparezcan datos de pacientes, contraseñas o documentos privados.

### Modo claro y modo oscuro

- La página abre en modo claro. Si la pantalla le cansa la vista, toque la luna, arriba junto a la campana, para pasar a modo oscuro.
- Para volver al modo claro toque el sol. La página recuerda su elección en este equipo.

---

## Manual del técnico

Cómo atender los casos que te asignan, escalarlos, cerrarlos con acta y llevar el mantenimiento preventivo.

### Ingresar

- Escriba su usuario y contraseña de Esculapio, elija el servidor y toque «Conectar». Después elija la empresa y toque «Ingresar». Todas las personas, administradores incluidos, eligen servidor y empresa. Si el administrador le asignó servidores o empresas, solo verá esos.
- Si se equivocó de usuario, toque «Cambiar» para volver al primer paso.
- Si su empresa es externa (no usa Esculapio), toque «Empresa externa», escriba su correo o usuario y su contraseña. La primera vez use el enlace que le dio el administrador para crear su contraseña. Si no puede entrar, toque «¿No puedes entrar?» y se avisa al administrador.
- Las empresas del grupo ingresan solo con su usuario de Esculapio. Las empresas externas también pueden tocar «Continuar con Google»: se abre la lista de sus cuentas de Google, elige la de su empresa y entra, sin escribir el correo. Solo entran los correos de los dominios autorizados; con otro correo (por ejemplo, uno personal) aparece un aviso y no se puede ingresar ni registrarse.
- Arriba, junto a su nombre, siempre ve su rol y la empresa con la que ingresó, con su código tal como la eligió al entrar (por ejemplo, si eligió «CCSO - Fundacion Campbell», eso es lo que ve). Si necesita otra empresa, toque «Salir» y vuelva a ingresar.
- La primera vez aparece la ventana «Asignar nombre»: escriba sus nombres y sus apellidos y toque «Guardar y continuar». Ese nombre es el que verán en los tickets y en las actas.
- En el celular, las listas largas se ven como tarjetas compactas: toque una tarjeta para ver sus botones.
- Si pasa 24 horas sin usar el programa, la sesión se cierra y debe ingresar de nuevo. A los administradores no se les cierra.
- Al tocar «Salir» se cierra su sesión por completo. Si otra persona entra en el mismo navegador, solo recibe sus propios avisos.
- En las empresas externas, el correo de la cuenta lo registra el administrador al crearla.

### Inicio

- Es su resumen: casos asignados a usted, vencidos, los que vencen en las próximas 24 horas y las actas por firmar. Toque una cifra para ver solo esos casos; «Todos» vuelve a la lista completa.
- «Qué atender primero» ordena sus casos del más urgente al menos urgente. Debajo ve su mantenimiento preventivo de los próximos 7 días.

### Bandeja de tickets

- En «Tickets» ve solo los casos que le asignaron (y los que usted mismo crea). Los casos sin asignar los reparte el administrador. Si escala un caso a otra persona, deja de verlo. La lista se actualiza sola.
- Use la barra de arriba para buscar por número de ticket, acta, asunto, categoría o responsable, y los filtros de estado, nivel y canal.
- En la columna ANS ve cuánto tiempo le queda a cada caso; en rojo, los vencidos.
- Arriba de la lista están los botones «Todos», «Mis tickets», «Vencidos» y «Sin asignar», cada uno con su cifra. Toque el título de una columna para ordenar la lista; toque otra vez para invertirla y una tercera para volver al orden normal. La pantalla recuerda sus filtros y su orden; «Limpiar» los quita.
- La lista muestra 20 casos por página. Use los números de abajo para pasar a la siguiente. La búsqueda, los botones y el orden cubren todos los casos.

![Diagrama del ciclo de vida del ticket](docs/manual/ciclo-ticket.svg) 
*Nuevo → atención → escalamiento opcional → solucionado → cerrado*

### Atender un ticket

- Abra el ticket y converse con el solicitante en el chat: puede enviar texto, fotos o archivos.
- En «Gestión de la solución» deje el caso «En atención» mientras trabaja. Cuando termine, elija «Validación (avisar al solicitante)», escriba qué hizo y toque «Registrar gestión».
- Solo aparecen los cambios que el caso permite en ese momento.
- En los datos del ticket, «Inventario» enlaza el caso con el equipo. Toque el nombre del equipo para ver su historial.
- El solicitante confirma o dice que aún no está solucionado. Si no responde en 24 horas, el caso se cierra solo.

![Chat del ticket con burbujas](docs/manual/chat-whatsapp.svg) 
*Conversación en vivo, evidencias y avisos con sonido*

![Confirmación o rechazo de la solución](docs/manual/confirmacion.svg) 
*Confirmar cierra; rechazar reabre; 24 h sin respuesta cierra solo*

### Escalar un caso

- Si el caso necesita a alguien con más experiencia, use «Escalar»: solo se sube de nivel (N1 a N2, N2 a N3).
- «Escalar» solo aparece mientras el caso está en atención.
- Al escalar debe elegir a quién se lo pasa. Verá solo a las personas del nivel que corresponde, con cuántos casos abiertos tiene cada una. La observación es opcional.

![Escalamiento N1 a N2 a N3](docs/manual/escalamiento.svg) 
*Solo hacia arriba y con responsable obligatorio*

### Actas de cierre y firmas

- En los casos de nivel 2 y 3 que usted atiende, toque «Acta de cierre» al terminar el trabajo. Revise los datos y toque «Generar acta»: el caso queda esperando la firma.
- La hoja lleva el logo de la empresa con la que ingresó. Si esa empresa todavía no tiene logo propio, sale el de SIS.
- Firma primero usted, dentro del recuadro. Después firma el solicitante (o el jefe de área, en un preventivo): ahí mismo con el código que le llega, o desde un enlace en su equipo.
- Las dos firmas se ven en la pantalla del acta, sin fondo blanco, y salen igual en el PDF. El PDF se descarga cuando las dos personas firmaron.
- Solo sirve el último enlace que envíe. Cuando el acta termina, sus enlaces dejan de funcionar.
- Si el solicitante rechaza la firma, le llega un aviso con el motivo. Corrija lo pedido y toque «Crear versión nueva» en el acta o en el ticket.
- En «Actas de cierre» ve todas las actas y su estado.
- Cualquier persona puede comprobar que un acta es auténtica en la página «Verificar» con su código.

### Inventario

- Es la lista de equipos de cada empresa: placa, serial, tipo, área y los demás datos. Toque una fila para ver todos los campos.
- Al registrar un equipo elija su sede y su responsable. También puede cambiar el responsable al abrir el equipo.
- El inventario es la base del mantenimiento preventivo: si un equipo no está aquí, no se puede programar.
- Puede consultar la lista de equipos, registrar uno nuevo y cargar equipos desde un Excel en la pestaña «Importar Excel» (elija el archivo, revise cómo se emparejan las columnas y toque «Confirmar importación»). El esquema del formulario y el cambio de sus columnas los maneja el administrador.

### Mantenimiento preventivo

- En «Mant. preventivo» ve el calendario de órdenes y el historial de cada equipo.
- Abra una orden para llenar la lista de revisión (checklist). Los ítems obligatorios deben quedar completos para poder generar el acta.
- El equipo necesita un responsable para poder cerrar la orden. Si no tiene, elíjalo en la misma orden.
- Al cerrar la orden se genera el acta, que firman usted y el responsable del equipo. Una orden terminada solo se repite si rechazaron su acta.

### Avisos con ventana y sonido

- Cuando le llega un aviso nuevo aparece una ventana en el centro de la pantalla y suena un timbre.
- Toque el botón del aviso («Abrir ticket», «Abrir acta», «Responder»…) para ir a esa pantalla, o «Cerrar» para seguir con lo suyo. Si llegan varios, salen uno tras otro; «Cerrar todas» los despeja.
- Si al ingresar tiene avisos sin leer, salen juntos en una sola ventana, una fila por aviso con su icono de color, el número del ticket y cuándo llegó. «Cerrar» los deja sin leer; «Marcar todas como leídas» los despeja; «Ver todas» abre el centro de notificaciones.
- Los avisos más importantes también llegan a su correo, con un botón para abrirlos.
- El botón del altavoz, arriba, silencia o activa el sonido. La ventana sigue saliendo aunque silencie el timbre.
- Algunos navegadores solo dejan sonar el timbre después de que usted toque la página una vez.
- La campana, arriba, lleva al centro de notificaciones. Abre en «Sin leer»: allí solo ve lo pendiente y, cuando abre un aviso, pasa a leído. En «Todas» están los leídos y los no leídos juntos. Cada aviso sale en una ventana con su icono y lo que pasó: por ejemplo, al solicitante «Tu solicitud ya fue asignada» (con el técnico que la atiende), al técnico «Te asignaron un ticket» y al administrador «Un caso espera técnico». El número rojo de la campana se pone al día solo; si un aviso le llegó mientras la pantalla estaba sin conexión, sale en la ventana apenas vuelve.
- Solo le avisamos de lo que de verdad necesita: un caso que le asignan, una respuesta en un ticket suyo, un caso por vencer o una solución para confirmar. Los mensajes seguidos de un mismo ticket llegan como un solo aviso («Mensajes nuevos en MA-0030»). No hay aviso por haber creado un ticket, por quién lo atiende ni por cambios de nivel: eso lo ve dentro del ticket.
- Si tiene varias empresas, junto a su nombre (arriba) puede elegir la «Empresa activa». Cada empresa sale con su código, por ejemplo «C30 - Fundacion Campbell» y «CCSO - Fundacion Campbell»: aunque se llamen parecido, son empresas distintas. Inicio, Tickets, Asignación, Inventario, Mantenimiento preventivo, Actas y Reportes muestran solo lo de esa empresa; «Todas» las muestra todas. En el celular la lista sale arriba de la pantalla. La opción se recuerda. Los administradores no necesitan elegir: siempre ven todas las empresas.

### ASIS, su asistente de TI

- Es el ícono del robot, abajo a la derecha, disponible en cualquier pantalla. Al entrar le da la bienvenida con un mensaje.
- Pregúntele por su computador, la red, el internet, la impresora o las aplicaciones. Le explica qué revisar, paso a paso.
- ASIS responde con guías de manuales oficiales (Windows, Office, Outlook, OneDrive, Teams) y buenas prácticas de mesa de servicio: primero le dice que entendió, luego un paso a la vez y cómo sabrá si funcionó.
- Si no logra resolverlo, toque «Abrir caso»: ASIS crea el ticket con lo que usted le contó, toma de ahí si puede seguir trabajando, y un técnico lo atiende.
- Puede tocar «Foto» y elegir una foto del fallo: el equipo, la impresora, un cable o el mensaje de error.
- «Mi pantalla» (solo si la mesa lo activó y desde un computador): usted elige qué mostrar, se toma una sola foto y la revisa antes de enviarla. No queda grabando ni maneja su equipo.
- Antes de enviar una foto, revise que se vea el fallo y que no aparezcan datos de pacientes, contraseñas o documentos privados.

### Modo claro y modo oscuro

- La página abre en modo claro. Si la pantalla le cansa la vista, toque la luna, arriba junto a la campana, para pasar a modo oscuro.
- Para volver al modo claro toque el sol. La página recuerda su elección en este equipo.

---

## Manual del administrador

Cómo repartir los casos, vigilar los tiempos y administrar usuarios, catálogos y configuración.

### Qué administrador es usted

- Debajo de su nombre, arriba, dice «Super administrador» o «Administrador», y las empresas que maneja.
- Super administrador: ve las 37 empresas y sus sedes. Es el único que nombra o quita administradores y que cambia lo que es igual para todos: tiempos, categorías, avisos, ASIS, base de conocimiento, empresas externas y dominios.
- Administrador: ve y maneja solo las empresas y sedes que le asignaron, en tickets, inicio, inventario, preventivo, actas, reportes y usuarios. Asigna casos, crea y administra a sus técnicos y solicitantes, cancela tickets y agrega áreas de sus sedes. Si no le asignaron ninguna, maneja la empresa con la que entró.
- Si le quitan una empresa, deja de verla de inmediato.

### Ingresar

- Escriba su usuario y contraseña de Esculapio, elija el servidor y toque «Conectar». Después elija la empresa y toque «Ingresar». Todas las personas, administradores incluidos, eligen servidor y empresa. Si el administrador le asignó servidores o empresas, solo verá esos.
- Si se equivocó de usuario, toque «Cambiar» para volver al primer paso.
- Si su empresa es externa (no usa Esculapio), toque «Empresa externa», escriba su correo o usuario y su contraseña. La primera vez use el enlace que le dio el administrador para crear su contraseña. Si no puede entrar, toque «¿No puedes entrar?» y se avisa al administrador.
- Las empresas del grupo ingresan solo con su usuario de Esculapio. Las empresas externas también pueden tocar «Continuar con Google»: se abre la lista de sus cuentas de Google, elige la de su empresa y entra, sin escribir el correo. Solo entran los correos de los dominios autorizados; con otro correo (por ejemplo, uno personal) aparece un aviso y no se puede ingresar ni registrarse.
- Arriba, junto a su nombre, siempre ve su rol y la empresa con la que ingresó, con su código tal como la eligió al entrar (por ejemplo, si eligió «CCSO - Fundacion Campbell», eso es lo que ve). Si necesita otra empresa, toque «Salir» y vuelva a ingresar.
- La primera vez aparece la ventana «Asignar nombre»: escriba sus nombres y sus apellidos y toque «Guardar y continuar». Ese nombre es el que verán en los tickets y en las actas.
- En el celular, las listas largas se ven como tarjetas compactas: toque una tarjeta para ver sus botones.
- Si pasa 24 horas sin usar el programa, la sesión se cierra y debe ingresar de nuevo. A los administradores no se les cierra.
- Al tocar «Salir» se cierra su sesión por completo. Si otra persona entra en el mismo navegador, solo recibe sus propios avisos.
- En las empresas externas, el correo de la cuenta lo registra el administrador al crearla.

### Inicio

- Es el resumen de la mesa. Arriba, las cifras que piden acción: tickets sin asignar, vencidos, en N2 y N3, actas pendientes, resueltos por la IA hoy y cumplimiento del preventivo. Toque una cifra para ir a esa lista.
- «Tickets sin asignar» muestra los más antiguos y de mayor nivel; «Carga de cada técnico» cuántos casos abiertos tiene cada uno.
- El cuadro «Requiere atención» avisa de los casos que esperan un técnico, tickets vencidos, tickets sin asignar, firmas rechazadas, técnicos sin niveles y casos descartados por revisar, con un botón de acceso directo en cada uno (cada botón abre solo esos casos; en la lista, «Todos» quita ese filtro). Las cifras de arriba también son botones. «Sin asignar» no cuenta los casos que ASIS todavía está atendiendo. «Carga de cada técnico» muestra solo a las personas activas. Los casos donde la persona pidió técnico (o ASIS lo derivó) llevan la marca «Necesita técnico» en el inicio, en la bandeja y en Asignación, y en Asignación aparecen primero.
- Más abajo, los tickets por categoría de los últimos 30 días y la barra «Casos por nivel» (solo casos abiertos).
- Arriba, junto a «Asignar tickets», elija una empresa para ver las cifras solo de esa empresa. Con «Todas las empresas» ve el total. Su nombre, arriba a la derecha, también dice «Todas las empresas».

### Asignar tickets y niveles

- En «Tickets» toque «Asignar tickets» (o la cifra «Sin asignar» del inicio). En la lista de cada ticket solo salen técnicos de su mismo nivel que atienden la empresa del ticket, con su nombre. Los administradores no reciben tickets. Si el técnico atiende varias empresas y ninguna es la del ticket, sale una ventana «¿Para qué empresa es este ticket?»: elija la empresa y pulse «Asignar»; la ventana sale igual al escalar o asignar desde el ticket. Si atiende una sola o todas, se asigna directo. Al técnico le llega el aviso «Tienes el ticket … para (empresa)», y en el ticket aparece «Empresa a atender». Abajo, «Carga del equipo» dice de cada persona si es del grupo o externa, su rol, sus niveles, sus empresas y cuántos casos abiertos tiene.
- Para que un técnico reciba casos, primero asígnele sus niveles en Configuración → Usuarios, áreas y roles → «Niveles de atención»: N1 remoto, N2 en sitio, N3 especialista. Un técnico sin nivel no aparece en la lista.
- El técnico recibe el aviso en cuanto asigna («Tienes el ticket … para (empresa)»). El solicitante también recibe un aviso con el nombre de quien atenderá su solicitud (y otro si cambia el técnico).
- Si un técnico se desactiva o deja de ser técnico, sus casos abiertos quedan sin asignar y los administradores reciben un aviso para repartirlos. Si un caso lleva más de 4 horas sin responsable, también les llega un aviso (una vez al día).
- Cancelar tickets: marque los casos con la casilla de la izquierda y toque «Cancelar seleccionados», o abra un ticket y toque «Cancelar ticket». Escriba el motivo: le llega al solicitante y al técnico. Solo se cancelan casos en curso; los que ya se cerraron o esperan confirmación o firma no se tocan. Lo mismo vale en «Tickets».
- Un ticket cancelado deja de verse en Inicio, Tickets y Asignación. Para consultarlo, en «Tickets» filtre por Estado → «Cancelado»: cada administrador ve los de sus empresas. Conserva su número, el motivo y quién lo canceló.

### Tickets, escalamiento y ciclo del caso

- Usted ve todos los tickets de la mesa. Puede atenderlos, escalarlos (solo hacia arriba y con responsable) y reasignarlos.
- La bandeja va por páginas de 20. «Sin asignar» cuenta lo mismo en Inicio, en la bandeja y en Asignación.
- Si desactiva a un técnico desde Usuarios, Empresas externas o Mi empresa, sus casos abiertos vuelven a Asignación.
- Un caso cerrado no se puede asignar, escalar ni gestionar.
- El técnico pasa el caso a validación, el solicitante confirma o rechaza, y sin respuesta en 24 horas el caso se cierra solo.
- Cuando llega un caso de un software que la mesa no atiende, el sistema lo descarta y lo envía a «Descartes».
- «Resueltos por IA hoy» (en el inicio) cuenta los casos que ASIS cerró hoy porque la persona confirmó que le quedó. «Hoy» y el horario de atención se cuentan en hora de Colombia.
- El sistema revisa solo, cada 10 minutos, los plazos: avisa de los casos por vencer y de los que siguen sin técnico, cierra los que nadie confirmó, marca las órdenes preventivas vencidas y crea las órdenes que tocan (una vez al día). No hace falta pulsar nada.

![Diagrama del ciclo de vida del ticket](docs/manual/ciclo-ticket.svg) 
*Nuevo → atención → escalamiento opcional → solucionado → cerrado*

![Escalamiento N1 a N2 a N3](docs/manual/escalamiento.svg) 
*Solo hacia arriba y con responsable obligatorio*

### Descartes

- En «Tickets» toque «Descartes»: son los casos que el sistema descartó por ser de software ajeno a la mesa, con el motivo.
- Revíselos: si el descarte es correcto, déjelo; si no, atienda el caso.

### Actas de cierre

- En «Actas de cierre» ve todas las actas, su estado (pendiente de firma, cerrada, firma rechazada) y puede abrirlas y descargar el PDF.
- El acta se genera desde el ticket. Solo pueden hacerlo el técnico del caso o un administrador.
- Si una firma fue rechazada, abra el acta y toque «Crear versión nueva» para volver a firmarla.
- Cada acta lleva el logo de la empresa con la que ingresó la persona. Mientras una empresa no tenga logo propio, sale el de SIS; la guía para agregarlos está en la carpeta de logos (LEEME.md).
- Cuando un solicitante rechaza una firma, usted y el técnico reciben el aviso con el motivo.

### Inventario por empresa

- En «Inventario» el super administrador crea la empresa cliente y elige sus empresas del sistema en «Sedes de …»; el esquema base ya viene pensado para mesa de ayuda TI. Cada administrador ve, registra e importa solo los equipos de sus sedes.
- Importe el Excel (prioriza la hoja «Datos»; si hace falta elija la hoja), revise cómo se emparejan las columnas y toque «Confirmar importación». En la columna de sede puede escribir el código («CCM») o el código con el nombre («CCM - Fundacion Campbell»). Si una fila no trae sede, se usa la «Sede de respaldo». Si trae una sede que usted no maneja, esa fila no se importa y se le avisa.
- Cada equipo debe tener un responsable: es quien firma sus actas preventivas. El Excel puede traer una columna «Responsable» con el nombre, correo o usuario.
- El alta manual usa el mismo esquema: activo fijo, serial, IP, licencias, área, etc. En «Sede» elija la sede exacta del equipo, por ejemplo «C30 - Fundacion Campbell (Campbell)»; si solo maneja una, ya sale puesta.
- Marque los campos de sistema (identificador, tipo, área o sede) para que el preventivo funcione.
- Para que el nombre y el serial del equipo se llenen solos al crear un ticket, instale el script de Windows en los computadores (guía: docs/equipo-script-windows.md).

### Mantenimiento preventivo

- Primero el inventario: sin equipos no hay mantenimiento. Luego, en «Mant. preventivo», cree los planes: tipo de equipo, frecuencia, lista de revisión (checklist) y alcance.
- El sistema genera las órdenes con anticipación y las muestra en el calendario. El técnico las ejecuta y cada orden cerrada genera su acta, que firman el técnico y el responsable del equipo.
- El cumplimiento del mes (órdenes con acta cerrada sobre las programadas) se ve en el inicio.

### Mi empresa

- Solo la ven los administradores de una empresa externa. Muestra las personas de su empresa y nadie más.
- Con «Nueva persona» escriba nombres, apellidos y el correo o el usuario (al menos uno de los dos; puede poner ambos), elija si es solicitante o técnico (el técnico además lleva sus niveles) y cómo le da el acceso: «Enlace» (ella crea su clave) o «Clave temporal» (usted se la da). Copie lo que aparezca: no se vuelve a mostrar.
- En la lista cambie el rol entre solicitante y técnico, ajuste los niveles de un técnico, dé un enlace o una clave temporal nueva, o desactive a la persona. Un técnico que se desactiva o deja de serlo deja sus casos sin técnico y le llega el aviso para asignarlos.
- No puede crear ni cambiar administradores, ni cambiarse a sí mismo: eso lo hace el super administrador.
- Quien entra con un correo de un dominio autorizado queda como solicitante. Le llega un aviso para que le asigne el rol; hasta entonces solo puede pedir tickets.
- Si alguien espera aprobación para entrar, toque «Revisar» arriba de la lista (o «Por aprobar» en su fila) y elija «Aprobar» o «Rechazar».
- Los técnicos de su empresa solo atienden los tickets de su empresa, y usted solo asigna entre ellos.

### Base de conocimiento

- Solo la ve el super administrador. Son los artículos con soluciones a los casos más frecuentes: el asistente los usa para responder.
- Revise y apruebe los artículos nuevos; solo los publicados se usan.

### Reportes

- Solo lo ven los administradores del grupo (los de empresas externas no), y cada uno con los datos de sus empresas. Cifras de atención: tickets por estado, atenciones por técnico (solo personas con rol de técnico, no administradores), tiempos y cumplimiento de los plazos (ANS), y la trazabilidad de cada ticket. Los tickets cancelados no cuentan en el cumplimiento.
- Informe en Excel: arriba de la pantalla elija el periodo (este mes, mes pasado, últimos 3 meses, este año, todo el historial o fechas a su gusto) y pulse «Descargar Excel». Trae todas las solicitudes y los mantenimientos preventivos, con lo más pedido por categoría, área, sede y equipo, los tiempos, el cumplimiento y la satisfacción.
- El cumplimiento del ANS se calcula igual en la pantalla y en el Excel. Un caso reabierto cuenta como pendiente.
- La lista de equipos con más casos muestra los equipos del inventario enlazados a los tickets.
- La hoja «Cómo leerlo» del Excel explica cada hoja, los colores y cómo se calcula cada cifra. Es una foto del momento: si algo cambia, descargue uno nuevo.

### Configuración

- Catálogos: el super administrador maneja las categorías, los tiempos de respuesta, los logos y todas las áreas. Los demás administradores solo agregan y quitan las áreas de sus sedes; las comunes de la empresa las ven, pero no las cambian.
- Usuarios, áreas y roles: el super administrador ve a todas las personas. Los demás administradores ven a los técnicos y solicitantes de sus empresas. Cuando alguien entra por primera vez, a quien administra su empresa le llega un aviso con «Asignar rol». Busque por nombre, use «Filtros» para ver solo «Sin rol asignado» (o las personas inactivas), elija el rol y los niveles de atención. Quien pasa a Técnico empieza con los niveles N1, N2 y N3; quite los que no correspondan.
- Nueva persona: deja lista a una persona de Esculapio antes de que entre por primera vez. Escriba su usuario de Esculapio, nombres y apellidos, elija el rol y al menos una empresa. Después ella entra con su usuario y su clave de Esculapio de siempre.
- Columnas «Servidor» y «Empresa»: dicen a cuáles de Esculapio puede entrar la persona. Un técnico o solicitante con «Todos» y «Todas» entra a cualquiera. El super administrador elige primero el servidor y después sus empresas; los demás administradores eligen solo entre las suyas y deben dejar al menos una. En un administrador, esas columnas dicen qué empresas maneja: si no tiene ninguna, maneja solo aquella con la que entra. El cambio vale de inmediato. Si un servidor no responde, arriba de la tabla sale un aviso con su nombre.
- El lápiz de cada fila activa o desactiva a la persona (una inactiva no puede entrar; para volver a verla use «Filtros» → «Inactivos») y marca si es jefe de área. Nadie se desactiva a sí mismo, y las cuentas de super administrador no se cambian desde aquí.
- Empresas externas (super administrador): allí crea las empresas que no están en Esculapio (el nombre siempre queda en mayúsculas) y sus personas. Al crear una persona elija su rol (solicitante, técnico o administrador; si es técnico, los niveles que atiende) y «Enlace» (ella crea su contraseña; sirve una vez y vence en 48 horas) o «Clave temporal» (usted se la da y la cambia al entrar). Copie el enlace o la clave: no se vuelve a mostrar. Si alguien olvida su contraseña, use «Enlace nuevo» o «Clave temporal» en su fila. Las personas externas aparecen en «Usuarios, áreas y roles» como todas las demás y puede darles cualquier rol (solicitante, técnico o administrador). Lo único distinto es cómo entran: con correo o usuario y clave propia, sin servidor de Esculapio. Una persona externa con rol administrador no ve «Base de conocimiento», «Configuración» ni «Reportes» y solo ve los tickets de su propia empresa, que también puede cancelar. Esa persona maneja a la gente de su empresa desde «Mi empresa» (solo ella puede nombrar administradores de empresa: usted, desde aquí o desde «Usuarios, áreas y roles»). Quien entra con un correo de un dominio autorizado queda como solicitante hasta que un administrador le dé otro rol. La clave temporal vale 3 días: pasado ese tiempo hay que darle otra. Después de 5 intentos fallidos el ingreso se bloquea 15 minutos y queda anotado en el historial.
- Dominios permitidos (super administrador): lista de los dominios de correo de empresas externas que pueden ingresar con Google (las empresas del grupo no usan Google). Con «Nuevo dominio» escriba el dominio y elija la empresa externa: quienes se registren con ese correo quedan en ella. «Desactivar» detiene el ingreso de ese dominio sin borrarlo y «Quitar» lo borra. Los correos públicos (como Gmail u Outlook) no se pueden agregar. Quienes se registran por primera vez entran como solicitantes y, según el ajuste de aprobación, un administrador debe aprobarlos.
- Aprobar un ingreso: en «Usuarios, áreas y roles» sale un aviso cuando alguien espera aprobación. Toque «Revisar» (o «Por aprobar» en su fila) y elija «Aprobar» o «Rechazar». Si se arrepiente, toque «Rechazado» y apruébelo.
- Al crear un ticket, elija la empresa de Esculapio en «Empresa» y el ticket queda a nombre de esa empresa. La lista sale separada por servidor (Bahía, Barú, Campbell, Maria Reina y Valle Salud); puede escribir el código, el nombre, la sede o el servidor para encontrarla. El super administrador ve las 37 de la lista oficial y los demás administradores, solo las suyas, con su código y su sede, por ejemplo «CCM - Fundacion Campbell (Malambo)» y «CCSO - Fundacion Campbell (Soledad)». Fíjese en el nombre, no solo en el código: «CM» es una empresa distinta en Baru, en Maria Reina y en Valle Salud. Si falta una empresa, pida que la agreguen a la lista.
- Historial de cambios (super administrador): lo último que se cambió en cuentas (rol, activar o desactivar), claves temporales entregadas, bloqueos de ingreso y tickets cancelados, con quién lo hizo y cuándo. Use los botones de arriba para ver solo un tipo.
- Matriz de notificaciones (super administrador): quién recibe cada aviso. Los administradores reciben, solo de sus empresas, los casos sin técnico por más de 4 horas, los casos que ASIS deriva a un técnico, los casos liberados, las actas firmadas y las firmas rechazadas; no reciben un aviso por cada ticket nuevo ni por cada mensaje. Los eventos «Ticket creado» y «Cambio de nivel» ya no existen.
- Agente IA y plantillas de WhatsApp (super administrador): cómo responde ASIS y los mensajes automáticos.
- El despliegue, las variables y la arquitectura están en docs/MANUAL-CONFIGURACION.md y docs/railway.md.

![Roles Solicitante, Técnico y Administrador](docs/manual/roles.svg) 
*Qué puede hacer cada rol*

![Arquitectura Railway, API, web y Neon](docs/manual/arquitectura.svg) 
*Un servicio en Railway y Neon Postgres para los datos y las evidencias*

### Avisos con ventana y sonido

- Cuando le llega un aviso nuevo aparece una ventana en el centro de la pantalla y suena un timbre.
- Toque el botón del aviso («Abrir ticket», «Abrir acta», «Responder»…) para ir a esa pantalla, o «Cerrar» para seguir con lo suyo. Si llegan varios, salen uno tras otro; «Cerrar todas» los despeja.
- Si al ingresar tiene avisos sin leer, salen juntos en una sola ventana, una fila por aviso con su icono de color, el número del ticket y cuándo llegó. «Cerrar» los deja sin leer; «Marcar todas como leídas» los despeja; «Ver todas» abre el centro de notificaciones.
- Los avisos más importantes también llegan a su correo, con un botón para abrirlos.
- El botón del altavoz, arriba, silencia o activa el sonido. La ventana sigue saliendo aunque silencie el timbre.
- Algunos navegadores solo dejan sonar el timbre después de que usted toque la página una vez.
- La campana, arriba, lleva al centro de notificaciones. Abre en «Sin leer»: allí solo ve lo pendiente y, cuando abre un aviso, pasa a leído. En «Todas» están los leídos y los no leídos juntos. Cada aviso sale en una ventana con su icono y lo que pasó: por ejemplo, al solicitante «Tu solicitud ya fue asignada» (con el técnico que la atiende), al técnico «Te asignaron un ticket» y al administrador «Un caso espera técnico». El número rojo de la campana se pone al día solo; si un aviso le llegó mientras la pantalla estaba sin conexión, sale en la ventana apenas vuelve.
- Solo le avisamos de lo que de verdad necesita: un caso que le asignan, una respuesta en un ticket suyo, un caso por vencer o una solución para confirmar. Los mensajes seguidos de un mismo ticket llegan como un solo aviso («Mensajes nuevos en MA-0030»). No hay aviso por haber creado un ticket, por quién lo atiende ni por cambios de nivel: eso lo ve dentro del ticket.
- Si tiene varias empresas, junto a su nombre (arriba) puede elegir la «Empresa activa». Cada empresa sale con su código, por ejemplo «C30 - Fundacion Campbell» y «CCSO - Fundacion Campbell»: aunque se llamen parecido, son empresas distintas. Inicio, Tickets, Asignación, Inventario, Mantenimiento preventivo, Actas y Reportes muestran solo lo de esa empresa; «Todas» las muestra todas. En el celular la lista sale arriba de la pantalla. La opción se recuerda. Los administradores no necesitan elegir: siempre ven todas las empresas.

### ASIS, su asistente de TI

- Es el ícono del robot, abajo a la derecha, disponible en cualquier pantalla. Al entrar le da la bienvenida con un mensaje.
- Pregúntele por su computador, la red, el internet, la impresora o las aplicaciones. Le explica qué revisar, paso a paso.
- ASIS responde con guías de manuales oficiales (Windows, Office, Outlook, OneDrive, Teams) y buenas prácticas de mesa de servicio: primero le dice que entendió, luego un paso a la vez y cómo sabrá si funcionó.
- Si no logra resolverlo, toque «Abrir caso»: ASIS crea el ticket con lo que usted le contó, toma de ahí si puede seguir trabajando, y un técnico lo atiende.
- Puede tocar «Foto» y elegir una foto del fallo: el equipo, la impresora, un cable o el mensaje de error.
- «Mi pantalla» (solo si la mesa lo activó y desde un computador): usted elige qué mostrar, se toma una sola foto y la revisa antes de enviarla. No queda grabando ni maneja su equipo.
- Antes de enviar una foto, revise que se vea el fallo y que no aparezcan datos de pacientes, contraseñas o documentos privados.

### Modo claro y modo oscuro

- La página abre en modo claro. Si la pantalla le cansa la vista, toque la luna, arriba junto a la campana, para pasar a modo oscuro.
- Para volver al modo claro toque el sol. La página recuerda su elección en este equipo.
