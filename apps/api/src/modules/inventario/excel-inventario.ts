import * as XLSX from 'xlsx';

export type CampoSugeridoExcel = {
  clave: string;
  etiqueta: string;
  tipo: 'TEXTO' | 'NUMERO' | 'FECHA' | 'LISTA' | 'BOOLEANO';
  obligatorio: boolean;
  rolSistema:
    | 'NINGUNO'
    | 'IDENTIFICADOR_PLACA'
    | 'IDENTIFICADOR_SERIAL'
    | 'TIPO_EQUIPO'
    | 'MARCA'
    | 'MODELO'
    | 'ESTADO'
    | 'SEDE'
    | 'AREA'
    | 'UBICACION';
  orden: number;
  opciones?: string[];
};

const HOJAS_PREFERIDAS = ['datos', 'inventario', 'equipos', 'activos'];

const MAPA_ROLES: Array<{ match: RegExp; rol: CampoSugeridoExcel['rolSistema']; obligatorio?: boolean }> = [
  { match: /activo\s*fijo|placa|codigo\s*interno|id\s*interno/i, rol: 'IDENTIFICADOR_PLACA', obligatorio: true },
  { match: /serial\s*equipo|^serial$|n[uú]mero\s*de\s*serie/i, rol: 'IDENTIFICADOR_SERIAL' },
  { match: /^equipo$|tipo\s*equipo|tipo\s*de\s*equipo|dispositivo/i, rol: 'TIPO_EQUIPO', obligatorio: true },
  { match: /departamento|area|área/i, rol: 'AREA' },
  { match: /^empresa$|sede|sucursal|clinica|clínica/i, rol: 'SEDE', obligatorio: true },
  { match: /marca\s*monitor|^marca$/i, rol: 'MARCA' },
  { match: /modelo/i, rol: 'MODELO' },
  { match: /estado|dado\s*de\s*baja/i, rol: 'ESTADO' },
  { match: /ubicaci[oó]n|piso|puesto/i, rol: 'UBICACION' },
];

export function slugifyInventario(texto: string) {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 60);
}

function celdaTexto(valor: unknown): string {
  if (valor == null) return '';
  if (typeof valor === 'string') return valor.trim();
  if (typeof valor === 'number' || typeof valor === 'boolean') return String(valor).trim();
  return '';
}

function puntajeFilaEncabezado(fila: unknown[]): number {
  const textos = fila.map(celdaTexto).filter(Boolean);
  if (textos.length < 3) return -1;
  let score = textos.length * 2;
  for (const texto of textos) {
    if (/activo|serial|equipo|empresa|departamento|licencia|sistema|office|ip|mac|glpi|sophos|factura|observ/i.test(texto)) {
      score += 5;
    }
    if (/^\d+(\.\d+)?$/.test(texto)) score -= 3;
    if (/^__EMPTY/i.test(texto)) score -= 5;
  }
  return score;
}

export function elegirHoja(nombres: string[], preferida?: string) {
  if (preferida && nombres.includes(preferida)) return preferida;
  const porNombre = nombres.find((nombre) => HOJAS_PREFERIDAS.includes(nombre.trim().toLowerCase()));
  return porNombre ?? nombres[0];
}

export function detectarFilaEncabezado(matriz: unknown[][]): number {
  let mejor = 0;
  let mejorScore = -1;
  const limite = Math.min(matriz.length, 15);
  for (let i = 0; i < limite; i += 1) {
    const score = puntajeFilaEncabezado(matriz[i] ?? []);
    if (score > mejorScore) {
      mejorScore = score;
      mejor = i;
    }
  }
  return mejor;
}

export function sugerirRol(etiqueta: string): { rol: CampoSugeridoExcel['rolSistema']; obligatorio: boolean } {
  for (const regla of MAPA_ROLES) {
    if (regla.match.test(etiqueta)) {
      return { rol: regla.rol, obligatorio: Boolean(regla.obligatorio) };
    }
  }
  return { rol: 'NINGUNO', obligatorio: false };
}

export function camposDesdeEncabezados(encabezados: string[]): CampoSugeridoExcel[] {
  const usados = new Set<string>();
  const rolesUsados = new Set<string>();
  const campos: CampoSugeridoExcel[] = [];
  encabezados.forEach((etiquetaRaw, indice) => {
    const etiqueta = etiquetaRaw.trim();
    if (!etiqueta || /^__EMPTY/i.test(etiqueta)) return;
    let clave = slugifyInventario(etiqueta) || `campo_${indice + 1}`;
    let intento = clave;
    let n = 2;
    while (usados.has(intento)) {
      intento = `${clave}_${n}`;
      n += 1;
    }
    clave = intento;
    usados.add(clave);
    let { rol, obligatorio } = sugerirRol(etiqueta);
    if (rol !== 'NINGUNO' && rolesUsados.has(rol)) {
      rol = 'NINGUNO';
      obligatorio = false;
    }
    if (rol !== 'NINGUNO') rolesUsados.add(rol);
    campos.push({
      clave,
      etiqueta,
      tipo: /fecha/i.test(etiqueta) ? 'FECHA' : 'TEXTO',
      obligatorio,
      rolSistema: rol,
      orden: campos.length + 1,
    });
  });
  return campos;
}

/** Lee catálogos de una hoja tipo Parametros (encabezados en fila 2 típica SaludNet). */
export function leerCatalogosParametros(hoja: XLSX.WorkSheet): Record<string, string[]> {
  const matriz = XLSX.utils.sheet_to_json<unknown[]>(hoja, { header: 1, defval: '', raw: false });
  if (matriz.length < 2) return {};
  const filaEncabezado = detectarFilaEncabezado(matriz);
  const encabezados = (matriz[filaEncabezado] ?? []).map(celdaTexto);
  const catalogos: Record<string, string[]> = {};
  encabezados.forEach((encabezado, col) => {
    if (!encabezado) return;
    const valores = new Set<string>();
    for (let r = filaEncabezado + 1; r < matriz.length; r += 1) {
      const valor = celdaTexto((matriz[r] ?? [])[col]);
      if (valor) valores.add(valor);
    }
    if (valores.size) {
      catalogos[slugifyInventario(encabezado)] = [...valores];
      catalogos[encabezado.trim().toUpperCase()] = [...valores];
    }
  });
  return catalogos;
}

export function aplicarOpcionesCatalogo(campos: CampoSugeridoExcel[], catalogos: Record<string, string[]>) {
  return campos.map((campo) => {
    const porClave = catalogos[campo.clave];
    const porEtiqueta = catalogos[campo.etiqueta.trim().toUpperCase()];
    const porSlugEtiqueta = catalogos[slugifyInventario(campo.etiqueta)];
    const opciones = porClave || porEtiqueta || porSlugEtiqueta;
    if (!opciones?.length) return campo;
    // Map common SaludNet parameter names onto inventory fields
    return { ...campo, tipo: 'LISTA' as const, opciones };
  });
}

export function leerInventarioExcel(buffer: Buffer, hojaPreferida?: string) {
  const libro = XLSX.read(buffer, { type: 'buffer', cellDates: true });
  const hojas = libro.SheetNames;
  if (!hojas.length) {
    throw new Error('El Excel no tiene hojas.');
  }
  const hojaNombre = elegirHoja(hojas, hojaPreferida);
  const hoja = libro.Sheets[hojaNombre];
  const matriz = XLSX.utils.sheet_to_json<unknown[]>(hoja, { header: 1, defval: '', raw: false });
  if (!matriz.length) {
    throw new Error(`La hoja "${hojaNombre}" está vacía.`);
  }
  const filaEncabezado = detectarFilaEncabezado(matriz);
  const encabezadosRaw = (matriz[filaEncabezado] ?? []).map(celdaTexto);
  const encabezados: string[] = [];
  const indiceColumna: number[] = [];
  encabezadosRaw.forEach((texto, indice) => {
    if (!texto || /^__EMPTY/i.test(texto)) return;
    // Evita tomar la fila de conteos de Parametros (solo números)
    if (/^\d+$/.test(texto) && encabezadosRaw.filter((t) => /^\d+$/.test(t)).length >= 3) return;
    let nombre = texto;
    let n = 2;
    while (encabezados.includes(nombre)) {
      nombre = `${texto}_${n}`;
      n += 1;
    }
    encabezados.push(nombre);
    indiceColumna.push(indice);
  });
  if (encabezados.length < 2) {
    throw new Error(
      `No se detectaron encabezados útiles en "${hojaNombre}". Elige la hoja Datos o indica la hoja correcta.`,
    );
  }

  const filas: Record<string, unknown>[] = [];
  for (let r = filaEncabezado + 1; r < matriz.length; r += 1) {
    const filaRaw = matriz[r] ?? [];
    const fila: Record<string, unknown> = {};
    let tieneDato = false;
    encabezados.forEach((encabezado, i) => {
      const valor = celdaTexto(filaRaw[indiceColumna[i]]);
      fila[encabezado] = valor;
      if (valor) tieneDato = true;
    });
    if (tieneDato) filas.push(fila);
  }

  const catalogos =
    hojas.includes('Parametros') && hojaNombre !== 'Parametros'
      ? leerCatalogosParametros(libro.Sheets.Parametros)
      : {};

  let camposSugeridos = camposDesdeEncabezados(encabezados);
  if (Object.keys(catalogos).length) {
    // Enrich list fields from Parametros when names align (EMPRESA/EMPRESAS, EQUIPO, etc.)
    camposSugeridos = camposSugeridos.map((campo) => {
      const candidatos = [
        catalogos[campo.clave],
        catalogos[slugifyInventario(campo.etiqueta)],
        catalogos[campo.etiqueta.toUpperCase()],
        campo.rolSistema === 'SEDE' ? catalogos.empresas || catalogos.empresa : undefined,
        campo.rolSistema === 'AREA' ? catalogos.departamentos || catalogos.departamento_area : undefined,
        campo.rolSistema === 'TIPO_EQUIPO' ? catalogos.equipo || catalogos.equipos : undefined,
      ].find((lista) => Array.isArray(lista) && lista.length);
      if (!candidatos) return campo;
      return { ...campo, tipo: 'LISTA' as const, opciones: candidatos };
    });
  }

  return {
    hojas,
    hojaUsada: hojaNombre,
    filaEncabezado: filaEncabezado + 1,
    encabezados,
    filas,
    muestra: filas.slice(0, 5),
    totalFilas: filas.length,
    camposSugeridos,
    catalogosDisponibles: Object.keys(catalogos),
  };
}

export function esquemaMesaAyudaTi(): CampoSugeridoExcel[] {
  return [
    { clave: 'activo_fijo_interno', etiqueta: 'Activo fijo interno', tipo: 'TEXTO', obligatorio: true, rolSistema: 'IDENTIFICADOR_PLACA', orden: 1 },
    { clave: 'empresa', etiqueta: 'Empresa', tipo: 'TEXTO', obligatorio: true, rolSistema: 'SEDE', orden: 2 },
    { clave: 'departamento_area', etiqueta: 'Departamento/Área', tipo: 'TEXTO', obligatorio: false, rolSistema: 'AREA', orden: 3 },
    { clave: 'equipo', etiqueta: 'Equipo', tipo: 'TEXTO', obligatorio: true, rolSistema: 'TIPO_EQUIPO', orden: 4 },
    { clave: 'serial_equipo', etiqueta: 'Serial equipo', tipo: 'TEXTO', obligatorio: false, rolSistema: 'IDENTIFICADOR_SERIAL', orden: 5 },
    { clave: 'marca_monitor', etiqueta: 'Marca monitor', tipo: 'TEXTO', obligatorio: false, rolSistema: 'MARCA', orden: 6 },
    { clave: 'serial_monitor', etiqueta: 'Serial monitor', tipo: 'TEXTO', obligatorio: false, rolSistema: 'NINGUNO', orden: 7 },
    { clave: 'ip', etiqueta: 'IP', tipo: 'TEXTO', obligatorio: false, rolSistema: 'NINGUNO', orden: 8 },
    { clave: 'glpi', etiqueta: 'GLPI', tipo: 'TEXTO', obligatorio: false, rolSistema: 'NINGUNO', orden: 9 },
    { clave: 'sophos', etiqueta: 'Sophos', tipo: 'TEXTO', obligatorio: false, rolSistema: 'NINGUNO', orden: 10 },
    { clave: 'regulador', etiqueta: 'Regulador', tipo: 'TEXTO', obligatorio: false, rolSistema: 'NINGUNO', orden: 11 },
    { clave: 'direccion_mac', etiqueta: 'Dirección MAC', tipo: 'TEXTO', obligatorio: false, rolSistema: 'NINGUNO', orden: 12 },
    { clave: 'licencia', etiqueta: 'Licencia', tipo: 'TEXTO', obligatorio: false, rolSistema: 'NINGUNO', orden: 13 },
    { clave: 'tipo_licencia', etiqueta: 'Tipo licencia', tipo: 'TEXTO', obligatorio: false, rolSistema: 'NINGUNO', orden: 14 },
    { clave: 'sistema_operativo_instalado', etiqueta: 'Sistema operativo instalado', tipo: 'TEXTO', obligatorio: false, rolSistema: 'NINGUNO', orden: 15 },
    { clave: 'serial_licencia_windows', etiqueta: 'Serial licencia Windows', tipo: 'TEXTO', obligatorio: false, rolSistema: 'NINGUNO', orden: 16 },
    { clave: 'licencia_de_office', etiqueta: 'Licencia de Office', tipo: 'TEXTO', obligatorio: false, rolSistema: 'NINGUNO', orden: 17 },
    { clave: 'office_instalado', etiqueta: 'Office instalado', tipo: 'TEXTO', obligatorio: false, rolSistema: 'NINGUNO', orden: 18 },
    { clave: 'serial_licencia_office', etiqueta: 'Serial licencia Office', tipo: 'TEXTO', obligatorio: false, rolSistema: 'NINGUNO', orden: 19 },
    { clave: 'referencia_impresora', etiqueta: 'Referencia impresora', tipo: 'TEXTO', obligatorio: false, rolSistema: 'NINGUNO', orden: 20 },
    { clave: 'factura', etiqueta: 'Factura', tipo: 'TEXTO', obligatorio: false, rolSistema: 'NINGUNO', orden: 21 },
    { clave: 'observaciones', etiqueta: 'Observaciones', tipo: 'TEXTO', obligatorio: false, rolSistema: 'NINGUNO', orden: 22 },
  ];
}
