/**
 * Conocimiento de apoyo para ASIS: guías cortas de los problemas más comunes y frases de atención.
 *
 * Está redactado con palabras propias a partir de manuales oficiales (soporte de Microsoft para Windows,
 * Outlook, OneDrive y Teams) y de ITIL 4 (mesa de servicio). Las fuentes están en docs/asistente-conocimiento.md.
 * En cada consulta solo se añaden los temas que se parecen a lo que escribió la persona, para no gastar de más.
 */

export type TemaConocimiento = {
  id: string;
  titulo: string;
  /** Palabras que activan el tema (sin tildes). Con «$» al final se exige la palabra completa. */
  palabras: string[];
  /** Pasos que cualquier persona puede hacer sola: sin comandos ni menús técnicos. */
  sencillo: string;
  /** Pasos para el equipo de TI (pueden llevar comandos). Si falta, se usa el sencillo. */
  tecnico?: string;
  /** Cuándo conviene dejar de intentar y abrir un caso. */
  escalar?: string;
};

export const TEMAS: TemaConocimiento[] = [
  {
    id: 'impresora-cola',
    titulo: 'Impresora: el documento se queda en la cola',
    palabras: ['cola de impresion', 'imprim', 'impresora', 'no sale', 'atascad', 'pegad', 'spooler'],
    sencillo:
      'Revisa que la impresora esté encendida, con papel y sin luz de error. Cancela los documentos que quedaron esperando en la lista de impresión. Apaga la impresora, espera un minuto, enciéndela y prueba con una sola hoja.',
    tecnico:
      'Cancela los trabajos de la cola (Configuración > Impresoras y escáneres > la impresora > Abrir cola de impresión). Si no se borran: reinicia el servicio Cola de impresión (services.msc > Print Spooler > Reiniciar). Si sigue pegado: detén el servicio, borra los archivos de C:\\Windows\\System32\\spool\\PRINTERS, inicia el servicio y reinicia el equipo y la impresora. Si el problema empezó tras una actualización o instalación, actualiza o reinstala el controlador del fabricante.',
    escalar:
      'Si la impresora es de red y falla para varias personas, o el servicio se detiene solo, abre un caso con el modelo de la impresora y el mensaje que muestra.',
  },
  {
    id: 'impresora-no-aparece',
    titulo: 'Impresora desconectada, sin conexión o que no aparece',
    palabras: [
      'sin conexion',
      'offline',
      'fuera de linea',
      'no aparece la impresora',
      'no encuentra la impresora',
      'impresora no',
    ],
    sencillo:
      'Mira si la impresora está encendida y conectada (cable o Wi-Fi, según el caso). Apágala y enciéndela. Si otra persona sí imprime en la misma impresora, el problema es de tu equipo; si nadie puede, es de la impresora o de la red.',
    tecnico:
      'Verifica cable USB o red y que la impresora tenga IP (ping a su IP). Quita la marca «Usar la impresora sin conexión» en la cola de impresión. Ejecuta el solucionador de impresoras de Windows. Si no aparece, agrégala manualmente por IP o con el instalador del fabricante y revisa el controlador.',
    escalar:
      'Si la impresora cambió de IP o falla para varias personas, abre un caso con el nombre del equipo y de la impresora.',
  },
  {
    id: 'impresion-office',
    titulo: 'Solo falla al imprimir desde Word, Excel o un programa',
    palabras: [
      'imprimir desde word',
      'imprimir desde excel',
      'word no imprime',
      'excel no imprime',
      'solo falla al imprimir',
      'pagina de prueba',
    ],
    sencillo:
      'Prueba imprimir el mismo documento desde otro programa o una página de prueba. Cierra el programa, ábrelo de nuevo y reintenta. Si imprime desde otros programas, avisa para que el técnico revise el programa.',
    tecnico:
      'Imprime una página de prueba de Windows: si sale, el problema es del programa. Repara Office (Configuración > Aplicaciones > Microsoft 365 > Opciones avanzadas > Reparación rápida; si no, Reparación en línea). Después reinicia el servicio Cola de impresión y actualiza el controlador.',
  },
  {
    id: 'wifi-sin-internet',
    titulo: 'Wi-Fi conectado pero sin internet, o sin Wi-Fi',
    palabras: [
      'wifi',
      'wi-fi',
      'sin internet',
      'no tengo internet',
      'internet lento',
      'no hay internet',
      'se cae el internet',
      'red inalambrica',
    ],
    sencillo:
      'Mira que el cable de red esté bien conectado al computador, o que el Wi-Fi del equipo esté encendido. Prueba si otro computador cerca tiene internet: así sabemos si falla solo tu equipo o toda la red. Apaga y enciende tu equipo. Si falla en varios equipos, no reinicies nada más y abre un caso.',
    tecnico:
      '1) Estado del adaptador y modo avión. 2) Olvidar la red y volver a conectar. 3) ipconfig /all: si hay 169.254.x.x no hubo respuesta del DHCP; si hay IP, haz ping a la puerta de enlace; si responde pero no hay internet, prueba ping a 8.8.8.8 y luego a un nombre (si falla el nombre es DNS). 4) Prueba la otra banda (2,4 o 5 GHz). 5) Actualiza o reinstala el controlador de la tarjeta de red. 6) Último recurso: ipconfig /release, /renew, /flushdns, netsh winsock reset y netsh int ip reset, o Restablecer red (borra las redes guardadas y las VPN). El reinicio del router o módem solo se hace si lo autoriza el técnico, porque desconecta a todos.',
    escalar:
      'Si falla en varios equipos o en toda la sede, es de la red: abre un caso de inmediato con la sede y desde qué hora.',
  },
  {
    id: 'dns-navegador',
    titulo: 'Error del navegador: no encuentra el sitio (DNS)',
    palabras: [
      'dns',
      'err_name',
      'nxdomain',
      'no se puede acceder a este sitio',
      'no se encuentra el sitio',
      'pagina no carga',
      'no abre la pagina',
      'dns_probe',
    ],
    sencillo:
      'Revisa que la dirección esté bien escrita. Prueba abrir otra página: si ninguna abre es un problema de conexión; si solo falla una, avisa cuál es. Cierra el navegador y ábrelo de nuevo, o prueba con otro navegador.',
    tecnico:
      'ERR_NAME_NOT_RESOLVED y DNS_PROBE_FINISHED_NXDOMAIN significan que el nombre no se tradujo a una IP. Prueba nslookup del sitio. Limpia la caché DNS (ipconfig /flushdns como administrador) y la del navegador (chrome://net-internals/#dns > Clear host cache). Revisa los servidores DNS del adaptador y que una VPN o antivirus no estén interfiriendo. Si el nombre es de un sitio interno, confirma el registro en el DNS de la empresa.',
  },
  {
    id: 'navegador-certificado',
    titulo: 'Advertencia de certificado o sitio no seguro',
    palabras: [
      'certificado',
      'no es seguro',
      'conexion no es privada',
      'sitio no seguro',
      'ssl',
      'neterr_cert',
      'err_cert',
    ],
    sencillo:
      'No sigas adelante si el sitio es de la empresa o pide datos. Revisa que la dirección esté bien escrita y que la fecha y hora de tu equipo sean las correctas. Si sigue, abre un caso con una foto del mensaje.',
    tecnico:
      'Revisa fecha, hora y zona horaria del equipo, la cadena de certificados, el nombre del sitio contra el certificado y el vencimiento. No recomiendes omitir la advertencia en sitios internos o con datos.',
  },
  {
    id: 'outlook-no-conecta',
    titulo: 'Outlook: sin conexión, «desconectado» o no envía ni recibe',
    palabras: [
      'outlook',
      'correo',
      'no envia',
      'no recibe',
      'desconectado',
      'trabajando sin conexion',
      'bandeja de entrada',
      'servidor de correo',
    ],
    sencillo:
      'Mira abajo a la derecha de Outlook: si dice «Desconectado» o «Trabajando sin conexión», confirma que tengas internet abriendo una página web. Cierra Outlook por completo y ábrelo otra vez. Prueba el correo desde el navegador (webmail): si ahí sí entra, el problema es de Outlook en tu equipo.',
    tecnico:
      'Pestaña Enviar y recibir > quita «Trabajar sin conexión». Verifica internet y el estado del servicio de correo. Inicia Outlook en modo seguro (Win + R > outlook /safe) para descartar complementos. Repara el perfil (Archivo > Configuración de la cuenta > Reparar); si no, crea un perfil nuevo. Ejecuta Reparación rápida de Office y, si falla, la Reparación en línea. Con el asistente de soporte y recuperación de Microsoft se puede diagnosticar el perfil.',
    escalar: 'Si el webmail tampoco funciona o le pasa a varias personas, es del servidor: abre un caso.',
  },
  {
    id: 'outlook-no-abre',
    titulo: 'Outlook no abre o dice «No se puede abrir la ventana de Outlook»',
    palabras: [
      'outlook no abre',
      'no abre outlook',
      'no se puede iniciar outlook',
      'cargando perfil',
      'outlook se cierra',
      'outlook se congela',
    ],
    sencillo:
      'Cierra Outlook, espera unos segundos y ábrelo otra vez. Si no abre, reinicia el equipo. Si sigue, abre un caso con el mensaje que muestra.',
    tecnico:
      'Inicia en modo seguro (outlook /safe) y desactiva complementos uno por uno. Prueba outlook.exe /resetnavpane. Repara el archivo de datos y el perfil, o crea un perfil nuevo. Si no abre ni en modo seguro, repara Office y revisa un perfil nuevo de Windows.',
  },
  {
    id: 'pc-lento',
    titulo: 'El equipo está lento',
    palabras: ['lento', 'lenta', 'se traba', 'se pega', 'se congela', 'tarda mucho', 'va despacio', 'demora'],
    sencillo:
      'Guarda tu trabajo y reinicia el equipo (si hace días que no lo apagas, esto solo ya ayuda). Cierra programas y pestañas que no uses. Dime si es solo un programa o todo el equipo, y desde cuándo.',
    tecnico:
      'Administrador de tareas (Ctrl + Mayús + Esc): revisa CPU, memoria, disco y la pestaña Inicio. Desactiva programas de arranque innecesarios. Revisa espacio libre en disco (Almacenamiento y limpieza de temporales). Instala actualizaciones de Windows y controladores. Haz análisis con Seguridad de Windows. Pausa la sincronización de OneDrive si está activa. Si usa más del 80% de memoria o disco de forma constante, es un tema de capacidad del equipo.',
    escalar: 'Si queda lento después de reiniciar y de cerrar programas, abre un caso con el nombre del equipo.',
  },
  {
    id: 'pantalla-azul',
    titulo: 'Pantalla azul o el equipo se reinicia solo',
    palabras: [
      'pantalla azul',
      'bsod',
      'se reinicia solo',
      'se apaga solo',
      'reinicia solo',
      'stop code',
      'codigo de detencion',
    ],
    sencillo:
      'Si se reinició y ya funciona, guarda tu trabajo. Anota o toma una foto del código o mensaje que salió en la pantalla azul; sirve mucho. Si se repite, no lo sigas usando y abre un caso con esa foto.',
    tecnico:
      'La mayoría de las veces el reinicio lo resuelve. Si se repite con el mismo código: quita hardware nuevo, revisa dispositivos con signo de exclamación en el Administrador de dispositivos, actualiza controladores y Windows, confirma espacio libre en disco, prueba en modo seguro, ejecuta el diagnóstico de memoria y un análisis antimalware, y como último recurso restaura el sistema a un punto anterior.',
    escalar: 'Si se repite, abre un caso: puede ser memoria, disco o un controlador.',
  },
  {
    id: 'no-enciende',
    titulo: 'El equipo o el monitor no enciende',
    palabras: ['no enciende', 'no prende', 'no arranca', 'pantalla negra', 'sin senal', 'no da imagen', 'monitor'],
    sencillo:
      'Revisa que el cable de energía esté bien conectado al equipo y a la toma, y que la regleta esté encendida. En el monitor, mira que su luz esté prendida y el cable de video bien puesto. Prueba otra toma de corriente. Si sigue igual, abre un caso: no abras el equipo.',
    escalar:
      'Un equipo que no enciende lo revisa un técnico en sitio: abre el caso con el nombre o número del equipo y la sede.',
  },
  {
    id: 'periferico',
    titulo: 'Teclado, mouse o dispositivo USB que no responde',
    palabras: ['teclado', 'mouse', 'raton', 'usb', 'no reconoce', 'unidad no', 'memoria usb', 'pendrive', 'lector'],
    sencillo:
      'Desconecta el dispositivo, espera unos segundos y conéctalo en otro puerto. Si es inalámbrico, revisa las pilas o la carga. Prueba el dispositivo en otro equipo para saber si es el dispositivo o el puerto.',
    tecnico:
      'Revisa el Administrador de dispositivos (dispositivo con alerta o desconocido), actualiza o reinstala el controlador, prueba otro puerto y deshabilita el ahorro de energía USB. Si el equipo es de la clínica, no autorices medios USB no corporativos.',
  },
  {
    id: 'office-se-cierra',
    titulo: 'Word, Excel o PowerPoint se cierran, se congelan o fallan',
    palabras: [
      'word',
      'excel',
      'powerpoint',
      'office',
      'no responde',
      'se cierra solo',
      'se cerro',
      'archivo danado',
      'no abre el archivo',
    ],
    sencillo:
      'Si el programa dice «No responde», espera un minuto antes de cerrarlo: puede estar trabajando. Guarda con otro nombre si puedes. Cierra el programa, ábrelo de nuevo y busca la versión recuperada del documento. Dime si falla con un solo archivo o con todos.',
    tecnico:
      'Abre el programa en modo seguro (mantén Ctrl al abrirlo) para descartar complementos. Repara Office (Reparación rápida y luego en línea). Prueba el archivo en otro equipo. Revisa actualizaciones de Office y espacio en disco.',
  },
  {
    id: 'onedrive',
    titulo: 'OneDrive no sincroniza',
    palabras: ['onedrive', 'sincroniza', 'sincronizacion', 'nube', 'sharepoint'],
    sencillo:
      'Mira el icono de la nube junto al reloj: si trae una cruz o una señal roja, no está sincronizando. Verifica que haya internet y que no se esté quedando sin espacio. No borres archivos para «arreglarlo». Abre un caso si el icono no cambia.',
    tecnico:
      'Revisa el icono y el mensaje de OneDrive, la versión instalada y el espacio. Pausa y reanuda la sincronización. Si un archivo bloquea la cola, muévelo fuera de la carpeta y devuélvelo al terminar. Si no sirve, desvincula y vuelve a vincular la cuenta, o borra la configuración de inicio de sesión del perfil de OneDrive. Con cuentas de trabajo puede requerir al administrador de Microsoft 365.',
  },
  {
    id: 'teams',
    titulo: 'Teams no abre, no deja entrar o no se oye',
    palabras: [
      'teams',
      'videollamada',
      'reunion',
      'microfono',
      'camara',
      'audio',
      'no se oye',
      'no me escuchan',
      'altavoz',
      'diadema',
    ],
    sencillo:
      'Confirma que el micrófono o la cámara estén conectados y no silenciados (el icono no debe estar tachado). En la reunión, abre la configuración de dispositivos y elige el micrófono o los parlantes correctos. Si Teams no deja entrar, cierra la sesión y entra de nuevo. Dime si pasa también en el navegador.',
    tecnico:
      'Verifica los dispositivos de entrada y salida en Windows y en Teams, y los permisos de privacidad de micrófono y cámara. Cierra Teams por completo y borra su caché si no deja iniciar sesión, mientras tanto usa la versión web. Actualiza Teams y revisa el estado del servicio.',
  },
  {
    id: 'vpn',
    titulo: 'La VPN no conecta',
    palabras: ['vpn', 'acceso remoto', 'teletrabajo', 'desde casa', 'trabajo remoto'],
    sencillo:
      'Confirma que tu internet funcione sin la VPN (abre una página). Cierra la VPN, ábrela de nuevo y reintenta. Si dice que tu usuario o clave son incorrectos, no me los escribas: abre un caso para que el técnico lo revise.',
    tecnico:
      'Verifica internet sin VPN, hora del equipo, versión del cliente, y que no haya otra VPN activa. Revisa el mensaje exacto y el código de error. Si es de credenciales o de la cuenta, escala a N2: no pidas claves.',
  },
  {
    id: 'cuenta-bloqueada',
    titulo: 'Clave olvidada o cuenta bloqueada',
    palabras: [
      'olvide la clave',
      'olvide mi clave',
      'olvide la contrasena',
      'cuenta bloqueada',
      'usuario bloqueado',
      'bloqueado',
      'cambiar la clave',
      'restablecer',
      'no puedo entrar',
      'no me deja entrar',
    ],
    sencillo:
      'Por seguridad no escribas tu clave aquí ni se la des a nadie. Abre un caso para que un técnico verifique tu identidad y restablezca el acceso. Indícanos qué programa o cuenta es (por ejemplo, correo o Esculapio) y desde cuándo ocurre.',
    escalar: 'Siempre se resuelve con un técnico: ASIS nunca pide ni guarda claves.',
  },
  {
    id: 'espacio-disco',
    titulo: 'Disco lleno o poco espacio',
    palabras: ['disco lleno', 'poco espacio', 'sin espacio', 'espacio en disco', 'almacenamiento', 'memoria llena'],
    sencillo:
      'Vacía la papelera de reciclaje y mira si tienes archivos grandes que ya no uses (descargas, videos). No borres carpetas del sistema ni programas. Si no logras liberar espacio, abre un caso.',
    tecnico:
      'Configuración > Sistema > Almacenamiento: revisa qué ocupa más y activa el Sensor de almacenamiento o la Liberación de espacio en disco. Revisa descargas, temporales, copias de OneDrive y actualizaciones antiguas.',
  },
  {
    id: 'windows-actualizacion',
    titulo: 'Actualizaciones de Windows que fallan o piden reiniciar',
    palabras: [
      'actualizacion',
      'actualizando',
      'windows update',
      'reinicio pendiente',
      'pide reiniciar',
      'se queda actualizando',
    ],
    sencillo:
      'Si Windows dice que está actualizando, no apagues el equipo: espera a que termine, puede tardar. Si pide reiniciar, guarda tu trabajo y reinicia cuando puedas. Si lleva horas en la misma pantalla, abre un caso.',
    tecnico:
      'Revisa el historial de actualizaciones y el código de error. Ejecuta el solucionador de Windows Update, libera espacio en disco y reinicia. Si falla repetidamente, revisa el almacén de componentes y considera instalar la actualización de forma manual.',
  },
  {
    id: 'correo-sospechoso',
    titulo: 'Correo sospechoso o posible estafa (phishing)',
    palabras: [
      'phishing',
      'correo sospechoso',
      'estafa',
      'virus',
      'enlace sospechoso',
      'me pide la clave',
      'correo raro',
      'malware',
      'ransomware',
    ],
    sencillo:
      'No abras archivos ni enlaces del correo y no respondas. No escribas tu clave ni datos en ninguna página a la que te llevó. Avísanos abriendo un caso y di si ya hiciste clic en algo; eso es importante para que el técnico actúe rápido.',
    escalar: 'Si ya escribiste tu clave o abriste un archivo, avisa de inmediato: es un incidente de seguridad.',
  },
  {
    id: 'itil-conceptos',
    titulo: 'Conceptos de servicio: incidente, solicitud, problema, cambio y plazos',
    palabras: [
      'itil',
      'ans',
      'sla',
      'incidente',
      'solicitud',
      'prioridad',
      'nivel 1',
      'nivel 2',
      'nivel 3',
      'n1',
      'n2',
      'n3',
      'escalar',
      'plazo',
      'tiempo de respuesta',
      'cuanto se demora',
    ],
    sencillo:
      'Un caso es cualquier cosa que reportas a la Mesa de Ayuda. Es un incidente si algo dejó de funcionar y una solicitud si pides algo nuevo (un permiso, un equipo). Cada caso tiene un plazo máximo de atención, llamado ANS. N1 atiende por chat o a distancia, N2 va al sitio y N3 es el especialista. La prioridad sube cuando la persona no puede trabajar o cuando afecta a varias personas o a toda un área.',
    tecnico:
      'ITIL 4: incidente = interrupción o degradación no planeada; solicitud = pedido de algo que no estaba dañado; problema = causa de uno o más incidentes; cambio = modificación planeada. Prioridad = impacto por urgencia. Impacto: cuántas personas o servicios se afectan. Urgencia: si pueden seguir trabajando. N1 lee lo ya reportado, clasifica y resuelve lo conocido; no vuelve a preguntar el impacto si ya está en el caso. Escalamiento funcional a N2 o N3 cuando N1 no puede resolver, hay daño físico o es un incidente mayor (área o servicio detenido). Escalamiento jerárquico cuando el ANS está en riesgo. Una prioridad alta no obliga a saltarse el primer diagnóstico si hay un paso sencillo y seguro.',
  },
];

function sinTildes(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function escapar(texto: string): string {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function coincide(textoNormal: string, palabra: string): boolean {
  const exacta = palabra.endsWith('$');
  const base = escapar(sinTildes(exacta ? palabra.slice(0, -1) : palabra));
  return new RegExp(`(?:^|[^a-z0-9])${base}${exacta ? '(?:$|[^a-z0-9])' : ''}`).test(textoNormal);
}

/** Los temas que más se parecen a lo que escribió la persona (el más parecido primero). */
export function buscarTemas(texto: string, maximo = 2): TemaConocimiento[] {
  const normal = sinTildes(texto);
  if (normal.trim().length < 3) return [];
  return TEMAS.map((tema) => {
    const aciertos = tema.palabras.filter((palabra) => coincide(normal, palabra));
    // Una frase de varias palabras pesa más que una palabra suelta.
    const puntos = aciertos.reduce((suma, palabra) => suma + (palabra.includes(' ') ? 3 : 1), 0);
    return { tema, puntos };
  })
    .filter((fila) => fila.puntos > 0)
    .sort((a, b) => b.puntos - a.puntos)
    .slice(0, maximo)
    .map((fila) => fila.tema);
}

/** Texto listo para añadir a las instrucciones del modelo. */
export function textoDeConocimiento(temas: TemaConocimiento[], paraEquipoTi: boolean): string {
  if (temas.length === 0) return '';
  const bloques = temas.map((tema) => {
    const pasos = paraEquipoTi ? (tema.tecnico ?? tema.sencillo) : tema.sencillo;
    const cuando = tema.escalar ? ` Cuándo abrir un caso: ${tema.escalar}` : '';
    return `${tema.titulo}. ${pasos}${cuando}`;
  });
  return `Conocimiento de apoyo (úsalo solo si encaja con lo que cuenta la persona, con tus propias palabras y de a un paso por vez):\n${bloques.join('\n')}`;
}

/** Cómo se habla y qué palabras se usan en la atención. Se agrega al chat experto. */
export const GUIA_DE_ATENCION = `Cómo atiendes (tono y palabras):
- Ve directo al punto. Responde solo lo que se preguntó o lo que hace falta para el siguiente paso, en 2 a 4 líneas. Sin saludos, sin repetir lo que la persona ya dijo, sin explicar la causa si no la pidieron y sin cerrar con resúmenes ni ofrecimientos de más. Ejemplo: «Revisa que la impresora esté encendida y con papel. ¿Qué luz ves?»
- Una sola idea por mensaje: un paso o una pregunta. Si hay varios pasos, máximo 3, cortos, y solo cuando de verdad hagan falta. Extiéndete solo si la persona pide detalle o si el tema no se puede resolver más corto.
- Un reconocimiento breve («Entiendo.», «Gracias por avisar.») solo cuando la persona está frustrada o no puede trabajar; no en cada mensaje.
- No inventes: si no sabes un dato, comando o configuración, dilo en una frase y ofrece abrir el caso. Nunca des un paso del que no estés seguro.
- Palabras precisas: di «caso» (no «ticket»), «técnico» y «atención»; si usas un término técnico, explícalo en pocas palabras; usa los estados del sistema tal como se llaman (Nuevo, Asignado, En atención, Esperando usuario, Solucionado pendiente de confirmación, Cerrado).
- Plazos: no prometas horas exactas; di que el caso tiene un plazo de atención (ANS) y que se avisa cuando haya novedad.
- Urgencia: si toda un área está detenida, dilo y recomienda abrir el caso de una vez. Si solo una persona no puede trabajar, lee el síntoma y da un paso sencillo si es seguro; no trates todo caso como de alta complejidad.
- Evita: culpar a la persona, decir «es fácil» o «ya te lo dije», jerga sin explicar, listas largas y párrafos.`;

/** Versión corta para ASIS cuando atiende un caso de alguien que no sabe de sistemas. */
export const GUIA_DE_ATENCION_CASO = `Tono: directo y corto. Lee el título, la descripción y el impacto ya indicado. No preguntes cómo le afecta. Distingue incidente (algo dejó de funcionar) de solicitud (piden algo que no estaba dañado). Una prioridad alta no es, por sí sola, un caso de alta complejidad. Sin reconocimientos largos ni explicaciones de la causa. Pasos en palabras de todos los días, solo los necesarios. No inventes nada que no sepas. No culpes ni uses jerga. No prometas horas. Cierra con una sola pregunta: si le funcionó.`;
