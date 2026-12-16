import {
  sesionPorInactividad,
  celularEstaPermitido,
  datosPreauthEsculapio,
  dondeTickets,
  empresaPermitida,
  servidoresAProbar,
  unirEmpresas,
  evaluarIntento,
  ipCliente,
  mensajeCredenciales,
  POLITICA_REINTENTO,
  puedeUsarLaMesa,
  registrarFallo,
} from './reglas-acceso';

describe('reglas de acceso', () => {
  const ahora = 1_000_000;

  it('al quinto fallo bloquea 15 minutos y avisa los restantes', () => {
    let estado = null;
    let restantes = 5;
    for (let i = 0; i < 5; i += 1) {
      const paso = registrarFallo(estado, ahora);
      estado = paso.siguiente;
      restantes = paso.restantes;
    }
    expect(restantes).toBe(0);
    expect(mensajeCredenciales(restantes)).toBe('Credenciales inválidas. 0 intento(s) restantes.');
    expect(evaluarIntento(estado, ahora + 1000).permitido).toBe(false);
    expect(evaluarIntento(estado, ahora + 15 * 60 * 1000 + 1).permitido).toBe(true);
  });

  it('no acepta una empresa que no vino de Esculapio', () => {
    expect(empresaPermitida([{ cod: '01' }], '01')).toBe(true);
    expect(empresaPermitida([{ cod: '01' }], '99')).toBe(false);
  });

  it('el solicitante solo ve sus tickets y el técnico solo los que le asignaron o creó', () => {
    expect(dondeTickets({ id: 'ana', rol: 'SOLICITANTE', sedeId: 'norte', niveles: [] })).toEqual({
      deletedAt: null,
      solicitanteId: 'ana',
    });
    const tecnico = dondeTickets({ id: 'luis', rol: 'TECNICO', sedeId: 'norte', niveles: ['N1', 'N2'] });
    expect(tecnico).toEqual({
      deletedAt: null,
      AND: [{ OR: [{ responsableId: 'luis' }, { solicitanteId: 'luis' }] }],
    });
    // Ya no ve los de su nivel ni los de su sede si no son suyos.
    expect(JSON.stringify(tecnico)).not.toContain('nivel');
    expect(JSON.stringify(tecnico)).not.toContain('sedeId');
    expect(dondeTickets({ id: 'marta', rol: 'ADMINISTRADOR', sedeId: null, niveles: [] })).toEqual({
      deletedAt: null,
    });
  });

  it('el administrador de una empresa externa solo ve los casos de su empresa', () => {
    expect(dondeTickets({ id: 'eva', rol: 'ADMINISTRADOR', sedeId: 'salud-net', niveles: [], externa: true })).toEqual({
      deletedAt: null,
      sedeId: 'salud-net',
    });
    expect(dondeTickets({ id: 'marta', rol: 'ADMINISTRADOR', sedeId: 'norte', niveles: [] })).toEqual({
      deletedAt: null,
    });
  });

  it('un área sin celular anula el permiso del tipo de personal', () => {
    expect(celularEstaPermitido(true, false)).toBe(false);
    expect(celularEstaPermitido(false, null)).toBe(false);
    expect(celularEstaPermitido(true, null)).toBe(true);
  });

  it('Gmail pendiente no entra a la mesa', () => {
    expect(puedeUsarLaMesa('PENDIENTE')).toBe(false);
    expect(puedeUsarLaMesa('APROBADO')).toBe(true);
  });

  it('ignora X-Forwarded-For si no viene del proxy propio', () => {
    expect(ipCliente('10.0.0.8', '1.2.3.4', '10.0.0.1')).toBe('10.0.0.8');
    expect(ipCliente('10.0.0.1', '1.2.3.4, 10.0.0.1', '10.0.0.1')).toBe('1.2.3.4');
  });

  it('la preautenticación no guarda la contraseña y la cola reintenta con espera', () => {
    const datos = datosPreauthEsculapio({
      usuario: 'ana',
      servidor: 'Servidor de prueba',
      empresas: [{ cod: '01', nombre: 'Clínica Ejemplo', sede: 'Sede Norte' }],
    });
    expect(datos).not.toHaveProperty('password');
    expect(POLITICA_REINTENTO).toEqual({ retryLimit: 5, retryDelay: 30, retryBackoff: true });
  });
});

describe('ingreso sin elegir servidor', () => {
  it('a un usuario conocido solo se le prueba en sus servidores; a uno nuevo, en todos', () => {
    expect(servidoresAProbar(['Campbell', 'Servidor de prueba'], ['Campbell'])).toEqual(['Campbell']);
    expect(servidoresAProbar(['Campbell', 'Servidor de prueba'], ['Servidor de prueba', 'Campbell'])).toEqual([
      'Campbell',
      'Servidor de prueba',
    ]);
    expect(servidoresAProbar(['Campbell', 'Servidor de prueba'], [])).toEqual(['Campbell', 'Servidor de prueba']);
    // un servidor que ya no existe en la lista no deja a la persona sin probar nada
    expect(servidoresAProbar(['Campbell'], ['Viejo'])).toEqual(['Campbell']);
  });

  it('junta las empresas de cada servidor y marca de cuál viene cada una', () => {
    const unidas = unirEmpresas([
      { servidor: 'Campbell', empresas: [{ cod: '01', nombre: 'A', sede: 'Norte' }] },
      { servidor: 'Servidor de prueba', empresas: [{ cod: '01', nombre: 'B', sede: 'Sur' }] },
    ]);
    expect(unidas.map((e) => `${e.servidor}:${e.cod}`)).toEqual(['Campbell:01', 'Servidor de prueba:01']);
  });

  it('con dos servidores que tienen el mismo código, la empresa se distingue por servidor', () => {
    const empresas = [
      { cod: '01', servidor: 'Campbell' },
      { cod: '01', servidor: 'Servidor de prueba' },
    ];
    expect(empresaPermitida(empresas, '01', 'Campbell')).toBe(true);
    expect(empresaPermitida(empresas, '01', 'Otro')).toBe(false);
    expect(empresaPermitida(empresas, '01')).toBe(true);
  });
});

describe('sesión por inactividad', () => {
  const HORA = 60 * 60 * 1000;
  it('se cierra a las 24 horas sin uso', () => {
    expect(sesionPorInactividad('TECNICO', 25 * HORA)).toBe(true);
    expect(sesionPorInactividad('SOLICITANTE', 25 * HORA)).toBe(true);
  });
  it('sigue abierta si hubo uso en las últimas 24 horas', () => {
    expect(sesionPorInactividad('TECNICO', 23 * HORA)).toBe(false);
  });
  it('a los administradores nunca se les cierra por inactividad', () => {
    expect(sesionPorInactividad('ADMINISTRADOR', 500 * HORA)).toBe(false);
  });
});
