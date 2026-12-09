import { BadRequestException, HttpException } from '@nestjs/common';
import type { ArgumentsHost } from '@nestjs/common';
import { FiltroExcepciones } from './filtro-excepciones';

function hostCon(body: { status: jest.Mock; json: jest.Mock }, requestId = 'req-1'): ArgumentsHost {
  return {
    switchToHttp: () => ({
      getResponse: () => body,
      getRequest: () => ({ requestId }),
    }),
  } as unknown as ArgumentsHost;
}

describe('FiltroExcepciones', () => {
  it('no devuelve el detalle interno ni secretos de la URL', () => {
    const json = jest.fn();
    const status = jest.fn().mockReturnValue({ json });
    const filtro = new FiltroExcepciones();
    filtro.catch(new Error('fallo PasswordUsu=clave-real'), hostCon({ status, json }));
    expect(status).toHaveBeenCalledWith(500);
    const cuerpo = json.mock.calls[0][0] as { error: { code: string; message: string } };
    expect(cuerpo.error.code).toBe('internal_error');
    expect(cuerpo.error.message).not.toContain('clave-real');
    expect(JSON.stringify(cuerpo)).not.toContain('clave-real');
  });

  it('deja en el log una línea de error con la causa de cada fallo 5xx, sin secretos', () => {
    const escrito: string[] = [];
    const espia = jest.spyOn(process.stdout, 'write').mockImplementation((texto: string | Uint8Array) => {
      escrito.push(String(texto));
      return true;
    });
    try {
      const json = jest.fn();
      const status = jest.fn().mockReturnValue({ json });
      new FiltroExcepciones().catch(
        new Error('no conecta a postgresql://u:clave-real@host/db'),
        hostCon({ status, json }, 'req-9'),
      );
    } finally {
      espia.mockRestore();
    }
    const linea = JSON.parse(escrito.join('').trim()) as Record<string, unknown>;
    expect(linea).toMatchObject({ level: 'error', evento: 'error_en_peticion', requestId: 'req-9', status: 500 });
    expect(String(linea.message)).toContain('no conecta a');
    expect(JSON.stringify(linea)).not.toContain('clave-real');
  });

  it('no escribe en el log los errores del cliente (4xx)', () => {
    const espia = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
    try {
      const json = jest.fn();
      const status = jest.fn().mockReturnValue({ json });
      new FiltroExcepciones().catch(new BadRequestException('mal'), hostCon({ status, json }));
      expect(espia).not.toHaveBeenCalled();
    } finally {
      espia.mockRestore();
    }
  });

  it('traduce una validación a 400', () => {
    const json = jest.fn();
    const status = jest.fn().mockReturnValue({ json });
    const filtro = new FiltroExcepciones();
    const excepcion = new BadRequestException({ message: ['titulo es obligatorio'], error: 'Bad Request' });
    filtro.catch(excepcion, hostCon({ status, json }));
    expect(status).toHaveBeenCalledWith(400);
    expect(json.mock.calls[0][0].error.code).toBe('validation_error');
    expect(json.mock.calls[0][0].error.details).toEqual([
      { field: 'general', reason: 'titulo es obligatorio' },
    ]);
  });

  it('responde 413 claro cuando el cuerpo supera el límite', () => {
    const json = jest.fn();
    const status = jest.fn().mockReturnValue({ json });
    const excedido = Object.assign(new Error('request entity too large'), { type: 'entity.too.large' });
    new FiltroExcepciones().catch(excedido, hostCon({ status, json }));
    expect(status).toHaveBeenCalledWith(413);
    expect(json.mock.calls[0][0].error.code).toBe('validation_error');
    expect(json.mock.calls[0][0].error.message).toContain('5 MB');
  });

  it('responde 400 cuando el JSON llega malformado', () => {
    const json = jest.fn();
    const status = jest.fn().mockReturnValue({ json });
    const roto = Object.assign(new SyntaxError('Unexpected token'), { type: 'entity.parse.failed' });
    new FiltroExcepciones().catch(roto, hostCon({ status, json }));
    expect(status).toHaveBeenCalledWith(400);
    expect(json.mock.calls[0][0].error.message).not.toContain('Unexpected token');
  });

  it('mapea 403 a forbidden', () => {
    const json = jest.fn();
    const status = jest.fn().mockReturnValue({ json });
    new FiltroExcepciones().catch(new HttpException('no', 403), hostCon({ status, json }));
    expect(json.mock.calls[0][0].error.code).toBe('forbidden');
    expect(json.mock.calls[0][0].error.message).toBe('No tienes permiso para esta acción.');
  });
});
