import { readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { describirError, registrar } from '../../common/log/registro';

type EntradaLogo = { logo: string; nombres: string[] };

/** Sin tildes, mayúsculas ni puntuación: "Clínica X S.A.S." y "CLINICA X SAS" se comparan igual. */
export function normalizarNombre(nombre: string): string {
  return nombre
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\./g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Devuelve el archivo del logo de la empresa; gana la coincidencia más larga. */
export function elegirLogo(nombre: string, empresas: EntradaLogo[]): string | null {
  const buscado = ` ${normalizarNombre(nombre)} `;
  let mejor: { logo: string; largo: number } | null = null;
  for (const empresa of empresas) {
    for (const alias of empresa.nombres) {
      const limpio = normalizarNombre(alias);
      if (limpio && buscado.includes(` ${limpio} `) && limpio.length > (mejor?.largo ?? 0)) {
        mejor = { logo: empresa.logo, largo: limpio.length };
      }
    }
  }
  return mejor?.logo ?? null;
}

function carpetas(): string[] {
  const upload = resolve(process.env.UPLOAD_DIR ?? './uploads', 'logos-empresas');
  const web = resolve(process.env.WEB_DIST_DIR ?? join(__dirname, '../../../../web/dist'));
  return [upload, join(web, 'logos-empresas'), resolve(__dirname, '../../../../web/public/logos-empresas')];
}

/**
 * Un logo que falte o esté mal escrito nunca impide sellar el acta: se avisa en el log y sale el nombre.
 * Si la empresa aún no tiene logo propio se usa el «porDefecto» de empresas.json (hoy el de SIS).
 */
export function leerLogoEmpresa(nombre: string): Buffer | null {
  let fallo: unknown = null;
  for (const carpeta of carpetas()) {
    try {
      const lista = JSON.parse(readFileSync(join(carpeta, 'empresas.json'), 'utf8')) as {
        porDefecto?: string;
        empresas?: EntradaLogo[];
      };
      const archivo = elegirLogo(nombre, lista.empresas ?? []) ?? lista.porDefecto ?? null;
      return archivo ? readFileSync(join(carpeta, basename(archivo))) : null;
    } catch (error) {
      fallo = error;
    }
  }
  registrar('warn', 'No se pudo leer el logo de la empresa para el acta. Revisa logos-empresas/empresas.json.', {
    evento: 'acta_logo_no_disponible',
    empresa: nombre,
    causa: describirError(fallo).mensaje,
  });
  return null;
}

/** Símbolo de SIS para el sello de la mesa de ayuda; si falta, el sello sale solo con las letras. */
export function leerSimboloSis(): Buffer | null {
  for (const carpeta of carpetas()) {
    try {
      return readFileSync(join(carpeta, 'sis-icono.png'));
    } catch {
      continue;
    }
  }
  return null;
}
