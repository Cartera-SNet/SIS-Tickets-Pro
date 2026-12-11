// Manual de usuario dentro de la app. Mantenerlo al día cuando cambie una pantalla o función.
type Figura = { src: string; alt: string; pie: string };
type Seccion = { titulo: string; quien: string; pasos: string[]; figuras?: Figura[] };

const SECCIONES: Seccion[] = [
  {
    titulo: 'Ciclo del ticket',
    quien: 'Todos',
    pasos: [
      'El solicitante crea el caso; la bandeja se actualiza en vivo.',
      'El técnico atiende por chat, sube evidencias y, si hace falta, escala con asignación.',
      'Al marcar solucionado, el solicitante confirma o rechaza. Sin respuesta en 24 h se cierra.',
      'N2/N3 pueden emitir el acta desde Seguimiento con los datos del ticket.',
    ],
    figuras: [
      {
        src: '/manual/ciclo-ticket.svg',
        alt: 'Diagrama del ciclo de vida del ticket',
        pie: 'Nuevo → atención → escalamiento opcional → solucionado → cerrado',
      },
    ],
  },
  {
    titulo: 'Roles',
    quien: 'Todos',
    pasos: [
      'El menú solo muestra las pantallas que tu rol permite.',
      'Solicitante: crear, chatear, ver evidencias y confirmar la solución.',
      'Técnico: bandeja, escalar, avisar solución, preventivo y actas (N2/N3).',
      'Administrador: catálogos, usuarios, matriz, reportes y configuración del agente.',
    ],
    figuras: [
      {
        src: '/manual/roles.svg',
        alt: 'Roles Solicitante, Técnico y Administrador',
        pie: 'Permisos por rol en la mesa de ayuda',
      },
    ],
  },
  {
    titulo: 'Ingresar a la mesa de ayuda',
    quien: 'Todos',
    pasos: [
      'Si tiene usuario de Esculapio: escriba el usuario y la contraseña, elija el servidor y toque «Conectar». Después elija la empresa y toque «Ingresar».',
      'Si se equivocó de usuario, toque «Cambiar» para volver al primer paso.',
      'El ingreso con Google está apagado por ahora: entre siempre con su usuario de Esculapio.',
    ],
  },
  {
    titulo: 'Su nombre (primer ingreso)',
    quien: 'Todos',
    pasos: [
      'La primera vez que entra aparece una ventana en el centro: «Asignar nombre».',
      'Escriba sus Nombres y sus Apellidos. Las dos casillas son obligatorias y puede poner uno o varios.',
      'No importa si escribe en mayúsculas o minúsculas: el sistema lo guarda siempre con la primera letra de cada nombre y apellido en mayúscula («ANIBAL CASTRO» queda «Anibal Castro»).',
      'Toque «Guardar y continuar». Ese es el nombre que verá en sus tickets y en las actas.',
    ],
  },
  {
    titulo: 'Avisos con ventana y sonido',
    quien: 'Todos',
    pasos: [
      'Cuando llega una notificación nueva (le asignaron un ticket, le respondieron, un caso se solucionó, hay un acta por firmar) aparece al instante una ventana en el centro y suena un timbre.',
      'Toque «Abrir» (o «Responder» si es un mensaje) para ir al ticket, o «Cerrar» para seguir con lo que hacía. Si llegan varias, salen una tras otra; con «Cerrar todas» las despeja.',
      'El botón del altavoz (arriba, junto a la luna) silencia o activa el sonido. La ventana sigue saliendo aunque silencie el sonido.',
      'Algunos navegadores solo dejan sonar el timbre después de que usted toque la página una vez.',
      'Administradores: además de los tickets nuevos, reciben aviso cuando un caso se escala, pasa a validación, un acta queda firmada o el solicitante rechaza una firma. Los técnicos también reciben el aviso del rechazo, con el motivo.',
    ],
  },
  {
    titulo: 'Asignar por nivel y niveles de cada técnico',
    quien: 'Administrador',
    pasos: [
      'En «Asignación», la lista de cada ticket muestra solo a los técnicos de su mismo nivel (un ticket N2 va a un técnico N2) y a los administradores, que atienden todos los niveles. Verá sus niveles, su sede y cuántos tickets abiertos tienen.',
      'Para que un técnico reciba tickets, primero asígnele sus niveles en Configuración → Usuarios, áreas y roles → «Niveles de atención» (N1 remoto, N2 en sitio, N3 especialista).',
      'Un técnico sin nivel no aparece en la lista de asignar.',
    ],
  },
  {
    titulo: 'Modo claro y modo oscuro',
    quien: 'Todos',
    pasos: [
      'La página abre en modo claro (fondo azul muy suave y menú verde).',
      'Si la pantalla le cansa la vista, toque el botón de la luna, arriba junto a la campana: cambia a modo oscuro.',
      'Para volver al modo claro toque el botón del sol. La página recuerda su elección en este equipo.',
    ],
  },
  {
    titulo: 'Inicio',
    quien: 'Todos',
    pasos: ['Es el resumen del día: casos abiertos, vencimientos y accesos rápidos.', 'Desde aquí puedes ir a tus tickets o crear uno nuevo.'],
  },
  {
    titulo: 'Nuevo ticket',
    quien: 'Solicitante',
    pasos: [
      'Describe el problema con claridad: qué pasó y en qué equipo o sede.',
      'El campo Equipo puede precargarse con el script Windows «Obtener datos del equipo» (nombre y serial). Sigue siendo editable.',
      'Puedes adjuntar evidencias (imágenes, PDF o texto) al crearlo.',
      'Al enviar, recibes un número de ticket; la lista y los toasts se actualizan sin refrescar.',
    ],
  },
  {
    titulo: 'Tickets y conversación',
    quien: 'Todos',
    pasos: [
      'La bandeja se actualiza en vivo al crear o cambiar un caso.',
      'El chat es estilo WhatsApp/Telegram: tus mensajes a la derecha, los del otro a la izquierda.',
      'Puedes enviar texto, evidencia o ambos. Ambos lados ven el mensaje al instante.',
      'Los toasts con timbre y las notificaciones abren la conversación (?tab=hilo).',
      'Escalar exige asignar un técnico o al administrador (desde N2 solo a N3). La observación es opcional.',
      'El técnico avisa la solución; el solicitante confirma o indica que aún no está solucionada.',
      'El acta de cierre (N2/N3) se genera desde la pestaña Seguimiento.',
    ],
    figuras: [
      {
        src: '/manual/chat-whatsapp.svg',
        alt: 'Chat del ticket con burbujas y toast',
        pie: 'Conversación en vivo, evidencias y avisos con sonido',
      },
      {
        src: '/manual/escalamiento.svg',
        alt: 'Escalamiento N1 a N2 a N3',
        pie: 'Solo hacia arriba y con asignación obligatoria',
      },
      {
        src: '/manual/confirmacion.svg',
        alt: 'Confirmación o rechazo de la solución',
        pie: 'Confirmar cierra; rechazar reabre; 24 h sin respuesta cierra solo',
      },
    ],
  },
  {
    titulo: 'Asignación y descartes',
    quien: 'Técnico / Administrador',
    pasos: ['Asignación: reparte los casos entre técnicos según su nivel y carga.', 'Descartes: revisa casos que se descartaron y por qué.'],
  },
  {
    titulo: 'Asistente (flotante)',
    quien: 'Todos',
    pasos: [
      'No hay un módulo aparte: usa el ícono flotante del asistente abajo a la derecha.',
      'Al entrar sale un saludo junto al ícono: «Hola, soy ASIS, tu asistente de TI. ¿En qué te puedo ayudar?». Aparece una vez por sesión, se esconde solo y, si lo toca, abre el chat.',
      'Consultas de equipo, red o apps básicas desde cualquier pantalla.',
      'Si la inteligencia artificial está conectada, ASIS responde como experto en TI: soporte de equipos, redes, cableado, enlaces, HTTP y HTTPS y buenas prácticas ITIL.',
      '«Abrir un caso»: crea el ticket con lo que le contaste y lo atiende un técnico.',
      '«Mostrar mi pantalla» (solo si la mesa lo activó, y desde un computador): eliges qué mostrar, se toma una sola foto y la revisas antes de enviarla. No queda grabando ni puede manejar tu equipo.',
      'Antes de enviar una foto, cierra todo lo que tenga datos de pacientes, contraseñas o documentos.',
    ],
  },
  {
    titulo: 'Mantenimiento preventivo',
    quien: 'Técnico / Administrador',
    pasos: ['Lista las órdenes de mantenimiento programadas y el historial de cada equipo.', 'Abre una orden para llenar el checklist y cerrarla.'],
  },
  {
    titulo: 'Actas de cierre',
    quien: 'Técnico / Administrador',
    pasos: [
      'Genera el acta desde el seguimiento del ticket: incluye ID/consecutivo, equipo, fechas, solución, evidencias y confirmación.',
      'La hoja lleva el logo de la empresa que se eligió al entrar. Mientras esa empresa no tenga logo propio, sale el de SIS.',
      'Firma primero el técnico, dentro del recuadro. Luego el solicitante (o el jefe de área en un preventivo): ahí mismo, con el código que le llega, o desde un enlace en su propio equipo.',
      'Las dos firmas se ven en la pantalla del acta, tanto para el técnico como para el solicitante, sin fondo blanco, y salen igual en el PDF.',
      'El PDF se puede descargar cuando las dos personas han firmado.',
      'Cualquier persona puede verificar un acta en la página «Verificar» con su código.',
    ],
  },
  {
    titulo: 'Inventario dinámico por empresa',
    quien: 'Administrador / TI',
    pasos: [
      'En Inventario crea la empresa cliente; el esquema base ya viene orientado a mesa de ayuda TI.',
      'Importa Excel priorizando la hoja Datos; elige hoja si hace falta y aplica columnas al esquema.',
      'El alta manual usa el mismo esquema (activo fijo, serial, IP, licencias, área, etc.).',
      'Marca roles de sistema (identificador, tipo, área/sede) para que el preventivo funcione.',
    ],
  },
  {
    titulo: 'Script Windows · datos del equipo',
    quien: 'Solicitante / TI',
    pasos: [
      'En Nuevo ticket el campo Equipo es solo lectura y se completa solo.',
      'Opción rápida: descarga y ejecuta /scripts/obtener-equipo-sis.ps1 (abre el formulario con nombre y serial).',
      'Opción permanente: ejecuta /scripts/instalar-agente-equipo-sis.ps1 una vez; el agente local detecta el equipo al crear tickets.',
      'Documentación: docs/equipo-script-windows.md',
    ],
  },
  {
    titulo: 'Notificaciones',
    quien: 'Todos',
    pasos: [
      'Avisos de tus casos (respuestas, cambios de estado, vencimientos).',
      'Al abrir una notificación de mensaje vas directo a la conversación del ticket.',
    ],
  },
  {
    titulo: 'Base de conocimiento',
    quien: 'Técnico / Administrador',
    pasos: ['Artículos con soluciones frecuentes; el agente los usa para responder.'],
  },
  {
    titulo: 'Reportes',
    quien: 'Administrador',
    pasos: ['Cifras de atención: casos por estado, tiempos y cumplimiento de ANS.'],
  },
  {
    titulo: 'Configuración',
    quien: 'Administrador',
    pasos: [
      'Catálogos (sedes, prioridades), usuarios y permisos, matriz de notificaciones, parámetros del agente y plantillas.',
      'La arquitectura, variables de entorno y despliegue están en docs/MANUAL-CONFIGURACION.md y docs/railway.md.',
    ],
    figuras: [
      {
        src: '/manual/arquitectura.svg',
        alt: 'Arquitectura Railway, API, web y Neon',
        pie: 'Un servicio en Railway + Neon Postgres para datos y evidencias',
      },
    ],
  },
];

export function ManualPage() {
  return (
    <section className="manual-page">
      <h1>Manual de usuario</h1>
      <p>
        Qué hace cada pantalla y cómo usarla. Solo verás en el menú las que tu rol permite. La guía completa con
        diagramas también está en <code>docs/MANUAL-USUARIO.md</code>; la de despliegue y variables en{' '}
        <code>docs/MANUAL-CONFIGURACION.md</code>.
      </p>
      {SECCIONES.map((seccion) => (
        <article className="panel-tarjeta" key={seccion.titulo}>
          <h2>{seccion.titulo}</h2>
          <p>
            <strong>Quién la usa:</strong> {seccion.quien}
          </p>
          <ul>
            {seccion.pasos.map((paso) => (
              <li key={paso}>{paso}</li>
            ))}
          </ul>
          {seccion.figuras?.map((figura) => (
            <figure className="manual-figura" key={figura.src}>
              <img src={figura.src} alt={figura.alt} loading="lazy" />
              <figcaption>{figura.pie}</figcaption>
            </figure>
          ))}
        </article>
      ))}
    </section>
  );
}
