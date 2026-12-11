import { useEffect, useState } from 'react';

type EntradaLogo = { logo: string; nombres: string[] };

export function normalizarNombre(nombre: string): string {
  return nombre
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\./g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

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

/** Ruta del logo de la empresa, o null si no tiene (la pantalla muestra entonces el nombre). */
export function useLogoEmpresa(nombre: string | null | undefined): string | null {
  const [ruta, setRuta] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true;
    setRuta(null);
    if (!nombre) {
      return;
    }
    fetch('/logos-empresas/empresas.json')
      .then((respuesta) => respuesta.json() as Promise<{ empresas?: EntradaLogo[] }>)
      .then((cuerpo) => {
        const archivo = elegirLogo(nombre, cuerpo.empresas ?? []);
        if (vigente && archivo) {
          setRuta(`/logos-empresas/${encodeURIComponent(archivo)}`);
        }
      })
      .catch(() => undefined);
    return () => {
      vigente = false;
    };
  }, [nombre]);

  return ruta;
}
