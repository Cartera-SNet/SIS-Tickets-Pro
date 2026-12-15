import { esNombrePersonaValido, nombreCompleto, normalizarNombre } from '@sis/shared';
import { normalizarNombresExistentes } from './modules/auth/nombres-existentes';

describe('nombres de personas', () => {
  it('deja cada nombre y apellido con inicial mayúscula y el resto en minúscula', () => {
    expect(normalizarNombre('juan perez')).toBe('Juan Perez');
    expect(normalizarNombre('ANIBAL CASTRO')).toBe('Anibal Castro');
    expect(normalizarNombre('JuAn AngunLO')).toBe('Juan Angunlo');
    expect(normalizarNombre('  maría   josé  GÓMEZ ')).toBe('María José Gómez');
    expect(normalizarNombre('ÑANDÚ ÁLVAREZ')).toBe('Ñandú Álvarez');
  });

  it('respeta lo que viene después de un guion o un apóstrofe', () => {
    expect(normalizarNombre('ana-maría')).toBe('Ana-María');
    expect(normalizarNombre("o'BRIEN")).toBe("O'Brien");
  });

  it('une nombres y apellidos ya normalizados', () => {
    expect(nombreCompleto('juan CARLOS', 'pérez gómez')).toBe('Juan Carlos Pérez Gómez');
  });

  it('acepta un solo nombre y un solo apellido, y rechaza lo que no es un nombre', () => {
    expect(esNombrePersonaValido('Ana')).toBe(true);
    expect(esNombrePersonaValido('De La Cruz')).toBe(true);
    expect(esNombrePersonaValido('')).toBe(false);
    expect(esNombrePersonaValido('A')).toBe(true);
    expect(esNombrePersonaValido('J4')).toBe(false);
    expect(esNombrePersonaValido('Juan123')).toBe(false);
    expect(esNombrePersonaValido('12345')).toBe(false);
    expect(esNombrePersonaValido('-Juan')).toBe(false);
  });

  it('corrige los nombres ya guardados y no toca los que ya están bien', async () => {
    const filas = [
      { id: '1', nombre: 'vyepes', nombres: null, apellidos: null },
      { id: '2', nombre: 'Ana Gómez', nombres: 'Ana', apellidos: 'Gómez' },
      { id: '3', nombre: 'LUIS PÉREZ', nombres: 'LUIS', apellidos: 'PÉREZ' },
    ];
    const cambios: { id: string; data: Record<string, string> }[] = [];
    const base = {
      usuario: {
        findMany: jest.fn().mockResolvedValue(filas),
        update: jest.fn().mockImplementation(({ where, data }: { where: { id: string }; data: Record<string, string> }) => {
          cambios.push({ id: where.id, data });
          return Promise.resolve({});
        }),
      },
    };
    const total = await normalizarNombresExistentes(base as never);
    expect(total).toBe(2);
    expect(cambios).toEqual([
      { id: '1', data: { nombre: 'Vyepes' } },
      { id: '3', data: { nombre: 'Luis Pérez', nombres: 'Luis', apellidos: 'Pérez' } },
    ]);
  });
});
