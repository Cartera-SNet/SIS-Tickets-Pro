import { MATRIZ_DEFECTO, canalesPara, completarMatriz, matrizValida } from './matriz';

describe('matriz de avisos', () => {
  it('trae los eventos de la sección 9, el aviso de firma rechazada y los de técnico y usuario nuevo', () => {
    expect(MATRIZ_DEFECTO).toHaveLength(20);
    expect(MATRIZ_DEFECTO.map((fila) => fila.evento)).toEqual(
      expect.arrayContaining(['tecnico_solicitado', 'solicitud_asignada', 'usuario_nuevo', 'ticket_cancelado']),
    );
    expect(MATRIZ_DEFECTO.map((fila) => fila.evento)).toContain('firma_rechazada');
    expect(MATRIZ_DEFECTO.map((fila) => fila.evento)).toContain('whatsapp_fallo');
  });

  it('pasa a correo y web cuando no hay celular verificado', () => {
    const fila = MATRIZ_DEFECTO.find((item) => item.evento === 'ticket_resuelto')!;
    expect(canalesPara(fila, { celularVerificado: false, correo: 'ana@example.com', conectado: false })).toEqual({
      web: true,
      whatsapp: false,
      correo: true,
    });
  });

  it('no reenvía por WhatsApp un mensaje si la persona está conectada', () => {
    const fila = MATRIZ_DEFECTO.find((item) => item.evento === 'nuevo_mensaje')!;
    expect(canalesPara(fila, { celularVerificado: true, correo: null, conectado: true }).whatsapp).toBe(false);
  });

  it('rechaza una matriz incompleta', () => {
    expect(matrizValida(MATRIZ_DEFECTO)).toBe(true);
    expect(matrizValida(MATRIZ_DEFECTO.slice(0, 12))).toBe(false);
  });

  it('acepta una matriz guardada antes del aviso de firma rechazada y la completa', () => {
    const antigua = MATRIZ_DEFECTO.filter((fila) => fila.evento !== 'firma_rechazada');
    expect(matrizValida(antigua)).toBe(true);
    const completa = completarMatriz(antigua);
    expect(completa).toHaveLength(MATRIZ_DEFECTO.length);
    expect(completa.find((fila) => fila.evento === 'firma_rechazada')?.web).toBe('si');
  });

  it('acepta una matriz guardada antes de los avisos de técnico solicitado y usuario nuevo', () => {
    const antigua = MATRIZ_DEFECTO.filter(
      (fila) => !['tecnico_solicitado', 'solicitud_asignada', 'usuario_nuevo', 'ticket_cancelado'].includes(fila.evento),
    );
    expect(matrizValida(antigua)).toBe(true);
    const completa = completarMatriz(antigua);
    expect(completa.find((fila) => fila.evento === 'tecnico_solicitado')?.web).toBe('si');
    expect(completa.find((fila) => fila.evento === 'usuario_nuevo')?.whatsapp).toBe('no');
  });

  it('ya no trae «ticket creado» ni «cambio de nivel», y una matriz guardada con ellos sigue valiendo', () => {
    const eventos = MATRIZ_DEFECTO.map((fila) => fila.evento);
    expect(eventos).not.toContain('ticket_creado');
    expect(eventos).not.toContain('cambio_nivel');
    const guardada = [
      ...MATRIZ_DEFECTO,
      { evento: 'ticket_creado', web: 'si', whatsapp: 'si', correo: 'no' },
      { evento: 'cambio_nivel', web: 'si', whatsapp: 'si', correo: 'no' },
    ] as typeof MATRIZ_DEFECTO;
    expect(matrizValida(guardada)).toBe(true);
    expect(completarMatriz(guardada).map((fila) => fila.evento)).toEqual(eventos);
  });
});
