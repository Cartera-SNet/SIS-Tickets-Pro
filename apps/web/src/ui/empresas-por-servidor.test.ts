import { describe, expect, it } from 'vitest';
import { buscarEmpresa, empresasPorServidor, nombreServidor } from './empresas-por-servidor';

const fila = (servidor: string | null, cod: string | null, nombre: string, sede?: string) => ({
  value: `${servidor}|${cod}`,
  servidor,
  cod,
  nombre,
  sede,
});
const EMPRESAS = [
  fila('Valle Salud', 'CM', 'Inversiones Médicas Valle Salud S.A.S'),
  fila('Campbell', 'CCM', 'Fundacion Campbell', 'MALAMBO'),
  fila(null, null, 'EXTERNA SAS'),
  fila('Baru', 'CM', 'Inversiones Medicas Baru S.A.S.', 'Clinica Baru'),
  fila('Campbell', 'BNOA', 'Fundacion Campbell', 'CAMPBELL'),
];

describe('empresas por servidor', () => {
  it('separa por servidor en orden alfabético, por código, y deja al final las que no tienen', () => {
    const grupos = empresasPorServidor(EMPRESAS) as { servidor: string; options: { label: string }[] }[];
    expect(grupos.map((grupo) => grupo.servidor)).toEqual(['Barú', 'Campbell', 'Valle Salud', 'Otras empresas']);
    expect(grupos[1]!.options.map((opcion) => opcion.label)).toEqual([
      'BNOA - Fundacion Campbell (Campbell)',
      'CCM - Fundacion Campbell (Malambo)',
    ]);
  });

  it('no pierde ninguna empresa', () => {
    const grupos = empresasPorServidor(EMPRESAS) as { options: { value: string }[] }[];
    expect(grupos.flatMap((grupo) => grupo.options.map((opcion) => opcion.value)).sort()).toEqual(
      EMPRESAS.map((empresa) => empresa.value).sort(),
    );
  });

  it('con un solo servidor no pone títulos', () => {
    const lista = empresasPorServidor(EMPRESAS.filter((empresa) => empresa.servidor === 'Campbell'));
    expect(lista.every((opcion) => 'value' in opcion)).toBe(true);
  });

  it('busca por servidor, código o sede, sin importar las tildes', () => {
    const [baru] = empresasPorServidor([EMPRESAS[3]!]);
    for (const texto of ['Barú', 'baru', 'cm', 'clinica baru']) expect(buscarEmpresa(texto, baru)).toBe(true);
    expect(buscarEmpresa('campbell', baru)).toBe(false);
  });

  it('muestra el nombre del servidor como lo conoce la gente', () => {
    expect(nombreServidor('Maria Reina SNet')).toBe('Maria Reina');
    expect(nombreServidor('Valle Salud')).toBe('Valle Salud');
  });
});
