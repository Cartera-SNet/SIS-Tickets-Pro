import { PNG } from 'pngjs';
import { quitarFondoBlanco } from './firma-imagen';

function firmaDeEjemplo(): Buffer {
  const png = new PNG({ width: 4, height: 1 });
  const pixeles = [
    [255, 255, 255, 255], // fondo blanco
    [17, 17, 17, 255], // trazo
    [136, 136, 136, 255], // borde suave del trazo
    [250, 250, 250, 255], // casi blanco
  ];
  pixeles.forEach((pixel, i) => png.data.set(pixel, i * 4));
  return PNG.sync.write(png);
}

describe('firma sin fondo blanco', () => {
  it('vuelve transparente el blanco y deja el trazo, con borde suave', () => {
    const limpia = PNG.sync.read(quitarFondoBlanco(firmaDeEjemplo()));
    const alfa = (i: number) => limpia.data[i * 4 + 3]!;
    expect(alfa(0)).toBe(0);
    expect(alfa(1)).toBe(255);
    expect(alfa(2)).toBeGreaterThan(100);
    expect(alfa(2)).toBeLessThan(160);
    expect(alfa(3)).toBe(0);
    expect(limpia.data[4]).toBe(17);
  });

  it('se puede aplicar dos veces y queda igual', () => {
    const una = quitarFondoBlanco(firmaDeEjemplo());
    const dos = quitarFondoBlanco(una);
    expect(PNG.sync.read(dos).data).toEqual(PNG.sync.read(una).data);
  });

  it('si la imagen no se puede leer, devuelve la misma', () => {
    const roto = Buffer.from('no es una imagen');
    expect(quitarFondoBlanco(roto)).toBe(roto);
  });
});
