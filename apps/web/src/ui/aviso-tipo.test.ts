import { describe, expect, it } from 'vitest';
import { describirAviso } from './aviso-tipo';

describe('describirAviso', () => {
  it('al técnico le dice que le asignaron un ticket, con empresa y asunto', () => {
    const aviso = describirAviso({
      evento: 'asignado:022779c7-fb9e-4d52-a848-2332760f038b:c1:c1:1797447686998',
      titulo: 'Tienes el ticket MA-0023 para C30 - Fundacion Campbell',
      cuerpo: 'NO TENGO WIFI',
    });
    expect(aviso).toMatchObject({
      tipo: 'asignado',
      encabezado: 'Te asignaron un ticket',
      numero: 'MA-0023',
      asunto: 'NO TENGO WIFI',
      accion: 'Abrir ticket',
    });
    expect(aviso.filas).toEqual([{ etiqueta: 'Empresa', valor: 'C30 - Fundacion Campbell' }]);
  });

  it('al solicitante le dice que su solicitud ya fue asignada y quién la atiende', () => {
    const aviso = describirAviso({
      evento: 'solicitud_asignada:t1:u1:s1:1797447686998',
      titulo: 'Tu solicitud MA-0023 ya tiene técnico',
      cuerpo: 'Victor Franco la atenderá. NO TENGO WIFI',
    });
    expect(aviso).toMatchObject({
      tipo: 'solicitud_asignada',
      tono: 'verde',
      encabezado: 'Tu solicitud ya fue asignada',
      numero: 'MA-0023',
      asunto: 'NO TENGO WIFI',
      accion: 'Ver mi solicitud',
    });
    expect(aviso.filas).toEqual([{ etiqueta: 'Técnico', valor: 'Victor Franco' }]);
  });

  it('cuando cambia el técnico lo dice', () => {
    const aviso = describirAviso({
      evento: 'solicitud_asignada:t1:u2:s1:1',
      titulo: 'Cambió el técnico de tu solicitud MA-0023',
      cuerpo: 'Luis Angarita la atenderá. NO TENGO WIFI',
    });
    expect(aviso.encabezado).toBe('Cambió el técnico de tu solicitud');
    expect(aviso.filas[0]).toEqual({ etiqueta: 'Técnico', valor: 'Luis Angarita' });
  });

  it('al administrador le dice que un caso espera técnico y qué hacer', () => {
    const aviso = describirAviso({
      evento: 'tecnico:t1:a7:1797445083299',
      titulo: 'MA-0023: Wilson Sierra pide un técnico',
      cuerpo: 'NO TENGO WIFI. Asígnalo a un técnico.',
    });
    expect(aviso).toMatchObject({
      tipo: 'tecnico',
      tono: 'naranja',
      encabezado: 'Un caso espera técnico',
      asunto: 'NO TENGO WIFI',
      pista: 'Asígnalo a un técnico.',
      accion: 'Asignar técnico',
    });
    expect(aviso.filas).toEqual([{ etiqueta: 'Lo pidió', valor: 'Wilson Sierra' }]);
  });

  it('un aviso que no se conoce usa su propio título', () => {
    const aviso = describirAviso({ evento: 'otra_cosa:1', titulo: 'Algo pasó', cuerpo: 'Detalle' });
    expect(aviso).toMatchObject({ tipo: 'general', encabezado: 'Algo pasó', asunto: 'Detalle', numero: null });
  });
});
