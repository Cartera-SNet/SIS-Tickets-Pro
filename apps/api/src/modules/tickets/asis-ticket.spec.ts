import {
  PROMPT_ASIS_TICKET,
  indicacionDeTurno,
  saludoDeAsis,
  descripcionDePersona,
  leerDecisionAsis,
  puedePedirTecnico,
  quienAtiende,
  requiereTecnicoDeEntrada,
  sugiereAlgoTecnico,
  tituloEnMayusculas,
} from './asis-ticket';

describe('decisión de ASIS', () => {
  it('ayuda cuando el modelo da pasos sencillos', () => {
    const decision = leerDecisionAsis(
      'DECISION: AYUDAR\n1. Recarga la página.\n2. Cierra sesión y entra de nuevo.\n¿Te funcionó?',
    );
    expect(decision.tipo).toBe('AYUDAR');
    expect(decision.tipo === 'AYUDAR' && decision.mensaje).toContain('Recarga la página');
  });

  it('manda a un técnico cuando el modelo lo decide', () => {
    expect(leerDecisionAsis('DECISION: TECNICO').tipo).toBe('TECNICO');
  });

  it('ante una respuesta sin formato, va a un técnico', () => {
    expect(leerDecisionAsis('Revisa el cable.').tipo).toBe('TECNICO');
    expect(leerDecisionAsis('').tipo).toBe('TECNICO');
  });

  it('nunca deja pasar pasos técnicos aunque el modelo los sugiera', () => {
    expect(leerDecisionAsis('DECISION: AYUDAR\n1. Abre el cmd y escribe ipconfig.\n¿Te funcionó?').tipo).toBe(
      'TECNICO',
    );
    expect(leerDecisionAsis('DECISION: AYUDAR\n1. Abre PowerShell como administrador.').tipo).toBe('TECNICO');
  });

  it('quita el formato que el chat no muestra', () => {
    const decision = leerDecisionAsis('DECISION: AYUDAR\n**1.** Recarga la página con calma.');
    expect(decision.tipo === 'AYUDAR' && decision.mensaje).not.toContain('*');
  });
});

describe('casos que van directo a un técnico', () => {
  it.each([
    'Solicitud de mantenimiento preventivo',
    'El equipo no enciende',
    'Necesito instalar un programa',
    'Se quemó el cargador',
  ])('%s', (texto) => expect(requiereTecnicoDeEntrada(texto)).toBe(true));

  it('deja pasar lo sencillo', () => {
    expect(requiereTecnicoDeEntrada('La página no carga bien')).toBe(false);
  });

  it('detecta lo técnico que ASIS no debe pedir', () => {
    expect(sugiereAlgoTecnico('Abre el símbolo del sistema')).toBe(true);
    expect(sugiereAlgoTecnico('Recarga la página y vuelve a entrar')).toBe(false);
  });
});

describe('título y quién atiende', () => {
  it('el título siempre queda en mayúsculas y sin espacios de más', () => {
    expect(tituloEnMayusculas('  no tengo   red en el pc ')).toBe('NO TENGO RED EN EL PC');
    expect(tituloEnMayusculas('Cámara dañada ñandú')).toBe('CÁMARA DAÑADA ÑANDÚ');
  });

  it('muestra al técnico cuando ya hay uno', () => {
    expect(quienAtiende({ responsable: 'Victor Yepes', asisEstado: null })).toBe('Victor Yepes');
  });

  it('muestra al asistente mientras atiende y la espera de técnico después', () => {
    expect(quienAtiende({ asisEstado: 'ATENDIENDO' })).toBe('Asistente de IA');
    expect(quienAtiende({ asisEstado: 'TECNICO_SOLICITADO' })).toBe('Asistente de IA');
    expect(quienAtiende({ asisEstado: 'DERIVADO' })).toBe('Asistente de IA');
    expect(quienAtiende({})).toBe('Aún sin asignar');
  });

  it('separa lo que escribió la persona del texto del sistema', () => {
    expect(descripcionDePersona('Tipos: Hardware · Otros\n\nNo prende el monitor')).toBe('No prende el monitor');
    expect(descripcionDePersona('No prende el monitor')).toBe('No prende el monitor');
  });
});

describe('saludo y turnos de ASIS', () => {
  it('se presenta con el primer nombre', () => {
    expect(saludoDeAsis('Victor Franco')).toBe('Hola Victor, soy ASIS, el asistente de TI.');
    expect(saludoDeAsis(null)).toBe('Hola, soy ASIS, el asistente de TI.');
  });
  it('el primer turno no menciona botones y los siguientes sí pueden', () => {
    expect(indicacionDeTurno(0)).not.toContain('Pedir un técnico');
    expect(indicacionDeTurno(1)).toContain('Pedir un técnico');
  });
});

describe('pedir técnico', () => {
  it('solo se puede desde la 2.ª respuesta de ASIS', () => {
    expect(puedePedirTecnico(0)).toBe(false);
    expect(puedePedirTecnico(1)).toBe(false);
    expect(puedePedirTecnico(2)).toBe(true);
    expect(puedePedirTecnico(5)).toBe(true);
  });
});

describe('ASIS no da soporte a celulares', () => {
  it('un mensaje que pide probar con el celular o el modo avión se deriva a un técnico', () => {
    expect(leerDecisionAsis('DECISION: AYUDAR\nPrueba si tu celular se conecta a la misma red. ¿Te funcionó?')).toEqual(
      {
        tipo: 'TECNICO',
      },
    );
    expect(leerDecisionAsis('DECISION: AYUDAR\nRevisa que el modo avión esté apagado. ¿Te funcionó?')).toEqual({
      tipo: 'TECNICO',
    });
  });

  it('los pasos sobre el computador y el cable siguen pasando', () => {
    expect(
      leerDecisionAsis('DECISION: AYUDAR\nRevisa que el cable de red esté bien conectado. ¿Te funcionó?').tipo,
    ).toBe('AYUDAR');
  });

  it('el prompt deja claro el campo de trabajo', () => {
    expect(PROMPT_ASIS_TICKET).toContain('NO das soporte a celulares');
    expect(PROMPT_ASIS_TICKET).toContain('switches');
    expect(PROMPT_ASIS_TICKET).toContain('ITIL 4');
    expect(PROMPT_ASIS_TICKET).toContain('No preguntes cómo le afecta');
    expect(PROMPT_ASIS_TICKET).toContain('Una prioridad alta no significa');
  });
});
