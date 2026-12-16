import { Button, Form, Input, InputNumber, Select, Switch } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { useAlerta } from '../ui/alerta';
import { useEmpresaActiva } from '../ui/empresa-activa';
import { Link, useOutletContext } from 'react-router-dom';
import { ErrorHttp, type Sesion, api } from '../api/http';
import { useAvisarEnVista } from '../ui/avisar';

type Empresa = { id: string; codigo: string; nombre: string; _count?: { esquemas: number; equipos: number } };
type Campo = {
  id?: string;
  clave: string;
  etiqueta: string;
  tipo: 'TEXTO' | 'NUMERO' | 'FECHA' | 'LISTA' | 'BOOLEANO';
  obligatorio: boolean;
  opciones?: string[] | null;
  rolSistema: string;
  orden: number;
  activo?: boolean;
};
type Esquema = {
  id: string;
  nombre: string;
  empresaId: string;
  mapeoExcel?: Record<string, string> | null;
  empresa: { id: string; codigo: string; nombre: string };
  campos: Campo[];
  _count?: { equipos: number };
};
type Equipo = {
  id: string;
  placa: string | null;
  serial: string | null;
  tipo: string;
  marca: string | null;
  modelo: string | null;
  estado: string;
  atributos: Record<string, unknown>;
  sede: { id: string; nombre: string } | null;
  empresa: { codigo: string; nombre: string } | null;
};

type Preview = {
  encabezados: string[];
  mapeoSugerido: Record<string, string>;
  campos: Campo[];
  camposSugeridos?: Campo[];
  totalFilas: number;
  muestra: Record<string, unknown>[];
  filas: Record<string, unknown>[];
  hojas?: string[];
  hojaUsada?: string;
  filaEncabezado?: number;
  esquemaReemplazado?: boolean;
};

const ROLES = [
  { value: 'NINGUNO', label: 'Sin rol de sistema' },
  { value: 'IDENTIFICADOR_PLACA', label: 'Identificador · placa' },
  { value: 'IDENTIFICADOR_SERIAL', label: 'Identificador · serial' },
  { value: 'TIPO_EQUIPO', label: 'Tipo de equipo (preventivo)' },
  { value: 'MARCA', label: 'Marca' },
  { value: 'MODELO', label: 'Modelo' },
  { value: 'ESTADO', label: 'Estado' },
  { value: 'SEDE', label: 'Sede' },
  { value: 'AREA', label: 'Área' },
  { value: 'UBICACION', label: 'Ubicación' },
];

type Vista = 'equipos' | 'esquema' | 'importar';

/** Arma «?empresaId=…&sede=…» con lo que haya elegido. */
function consultaInventario(empresaId?: string, sedeId?: string) {
  const partes = [empresaId ? `empresaId=${empresaId}` : '', sedeId ? `sede=${sedeId}` : ''].filter(Boolean);
  return partes.length ? `?${partes.join('&')}` : '';
}

export function InventarioPage() {
  const { sedeId: sedeActiva } = useEmpresaActiva();
  const sesion = useOutletContext<Sesion | null>();
  const avisar = useAvisarEnVista();
  const puedeEditar = Boolean(sesion?.permisos.includes('catalogos.editar'));
  const [vista, setVista] = useState<Vista>('equipos');
  const alertar = useAlerta();
  const [empresas, setEmpresas] = useState<Empresa[]>([]);
  const [esquemas, setEsquemas] = useState<Esquema[]>([]);
  const [equipos, setEquipos] = useState<Equipo[]>([]);
  const [empresaId, setEmpresaId] = useState<string>();
  const [esquemaId, setEsquemaId] = useState<string>();
  const [camposDraft, setCamposDraft] = useState<Campo[]>([]);
  const [guardando, setGuardando] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [mapeo, setMapeo] = useState<Record<string, string>>({});
  const [archivoExcel, setArchivoExcel] = useState<File | null>(null);
  const [hojaExcel, setHojaExcel] = useState<string>();
  const [equipoSeleccionado, setEquipoSeleccionado] = useState<Equipo | null>(null);
  const [formEquipo] = Form.useForm();
  const [formEmpresa] = Form.useForm();

  const esquemaActivo = useMemo(() => esquemas.find((item) => item.id === esquemaId) ?? null, [esquemas, esquemaId]);
  const camposVisibles = useMemo(
    () => (esquemaActivo?.campos ?? []).filter((campo) => campo.activo !== false).sort((a, b) => a.orden - b.orden),
    [esquemaActivo],
  );

  function valorCampo(equipo: Equipo, campo: Campo): string {
    const atributos = equipo.atributos ?? {};
    const crudo = atributos[campo.clave];
    if (crudo !== null && crudo !== undefined && String(crudo).trim() !== '') {
      return String(crudo);
    }
    switch (campo.rolSistema) {
      case 'IDENTIFICADOR_PLACA':
        return equipo.placa ?? '';
      case 'IDENTIFICADOR_SERIAL':
        return equipo.serial ?? '';
      case 'TIPO_EQUIPO':
        return equipo.tipo ?? '';
      case 'MARCA':
        return equipo.marca ?? '';
      case 'MODELO':
        return equipo.modelo ?? '';
      case 'ESTADO':
        return equipo.estado ?? '';
      case 'SEDE':
        return equipo.sede?.nombre ?? '';
      default:
        return '';
    }
  }

  async function cargar(empresaSeleccionada?: string) {
    try {
      const [listaEmpresas, listaEsquemas, listaEquipos] = await Promise.all([
        api<Empresa[]>(`/api/inventario/empresas${sedeActiva ? `?sede=${sedeActiva}` : ''}`),
        api<Esquema[]>(`/api/inventario/esquemas${consultaInventario(empresaSeleccionada, sedeActiva)}`),
        api<Equipo[]>(`/api/inventario/equipos${consultaInventario(empresaSeleccionada, sedeActiva)}`),
      ]);
      setEmpresas(listaEmpresas);
      setEsquemas(listaEsquemas);
      setEquipos(listaEquipos);
      const empresaActual = empresaSeleccionada || empresaId || listaEmpresas[0]?.id;
      if (empresaActual && empresaActual !== empresaId) {
        setEmpresaId(empresaActual);
      }
      const esquemaActual =
        listaEsquemas.find((item) => item.id === esquemaId)?.id ||
        listaEsquemas.find((item) => item.empresaId === empresaActual)?.id ||
        listaEsquemas[0]?.id;
      if (esquemaActual) {
        setEsquemaId(esquemaActual);
        const detalle = listaEsquemas.find((item) => item.id === esquemaActual);
        setCamposDraft(detalle?.campos ?? []);
      }
    } catch (error) {
      alertar(error instanceof ErrorHttp ? error.message : 'No se pudo cargar el inventario.');
    }
  }

  useEffect(() => {
    void cargar();
  }, [sedeActiva]);

  useEffect(() => {
    if (!esquemaActivo) return;
    setCamposDraft(
      esquemaActivo.campos.map((campo) => ({ ...campo, opciones: (campo.opciones as string[] | null) ?? [] })),
    );
  }, [esquemaActivo]);

  async function crearEmpresa(valores: { codigo: string; nombre: string }) {
    setGuardando(true);
    try {
      const cuerpo = await api<{ empresa: Empresa; esquema: Esquema }>('/api/inventario/empresas', {
        method: 'POST',
        body: valores,
      });
      avisar(`Empresa ${cuerpo.empresa.nombre} creada con esquema base.`);
      formEmpresa.resetFields();
      await cargar(cuerpo.empresa.id);
      setEsquemaId(cuerpo.esquema.id);
    } catch (error) {
      avisar(error instanceof ErrorHttp ? error.message : 'No se pudo crear la empresa.');
    } finally {
      setGuardando(false);
    }
  }

  async function guardarEsquema() {
    if (!esquemaId) return;
    setGuardando(true);
    try {
      await api(`/api/inventario/esquemas/${esquemaId}/campos`, {
        method: 'PUT',
        body: {
          campos: camposDraft.map((campo, indice) => ({
            ...campo,
            orden: indice + 1,
            opciones: campo.tipo === 'LISTA' ? (campo.opciones ?? []) : undefined,
          })),
        },
      });
      avisar('Esquema actualizado. El formulario y el Excel usarán esta estructura.');
      await cargar(empresaId);
    } catch (error) {
      avisar(error instanceof ErrorHttp ? error.message : 'No se pudo guardar el esquema.');
    } finally {
      setGuardando(false);
    }
  }

  async function crearEquipo(valores: Record<string, unknown>) {
    if (!esquemaId) {
      avisar('Elige un esquema.');
      return;
    }
    setGuardando(true);
    try {
      await api('/api/inventario/equipos', {
        method: 'POST',
        body: { esquemaId, valores },
      });
      avisar('Equipo registrado en el inventario.');
      formEquipo.resetFields();
      await cargar(empresaId);
      setVista('equipos');
    } catch (error) {
      avisar(error instanceof ErrorHttp ? error.message : 'No se pudo crear el equipo.');
    } finally {
      setGuardando(false);
    }
  }

  async function previsualizarExcel(archivo: File, opciones?: { hoja?: string; reemplazarEsquema?: boolean }) {
    if (!esquemaId) {
      avisar('Elige un esquema destino.');
      return;
    }
    const cuerpo = new FormData();
    cuerpo.append('archivo', archivo);
    cuerpo.append('esquemaId', esquemaId);
    if (opciones?.hoja) cuerpo.append('hoja', opciones.hoja);
    if (opciones?.reemplazarEsquema) cuerpo.append('reemplazarEsquema', 'true');
    const csrf = document.cookie.match(/(?:^|; )sis_csrf=([^;]*)/)?.[1];
    const headers: Record<string, string> = {};
    if (csrf) {
      headers['x-csrf-token'] = decodeURIComponent(csrf);
    }
    setGuardando(true);
    try {
      const respuesta = await fetch('/api/inventario/importar/preview', {
        method: 'POST',
        body: cuerpo,
        credentials: 'include',
        headers,
      });
      const json = (await respuesta.json()) as Preview & { error?: { message?: string } };
      if (!respuesta.ok) {
        throw new Error(json.error?.message ?? 'No se pudo leer el Excel.');
      }
      setArchivoExcel(archivo);
      setPreview(json);
      setHojaExcel(json.hojaUsada);
      setMapeo(json.mapeoSugerido ?? {});
      if (opciones?.reemplazarEsquema) {
        await cargar(empresaId);
      }
      avisar(
        opciones?.reemplazarEsquema
          ? `Esquema actualizado con columnas de "${json.hojaUsada}" (${json.totalFilas} filas).`
          : `Hoja "${json.hojaUsada}" · fila encabezado ${json.filaEncabezado} · ${json.totalFilas} filas.`,
      );
    } catch (error) {
      avisar(error instanceof Error ? error.message : 'No se pudo leer el Excel.');
    } finally {
      setGuardando(false);
    }
  }

  async function confirmarImportacion() {
    if (!preview || !esquemaId) return;
    setGuardando(true);
    try {
      const resultado = await api<{ creados: number; errores: { fila: number; mensaje: string }[] }>(
        '/api/inventario/importar/confirmar',
        {
          method: 'POST',
          body: {
            esquemaId,
            mapeo,
            filas: preview.filas,
            guardarMapeo: true,
          },
        },
      );
      avisar(
        resultado.errores.length
          ? `Importados ${resultado.creados}. Con observaciones: ${resultado.errores.length}.`
          : `Importados ${resultado.creados} equipos.`,
      );
      setPreview(null);
      await cargar(empresaId);
      setVista('equipos');
    } catch (error) {
      avisar(error instanceof ErrorHttp ? error.message : 'No se pudo importar.');
    } finally {
      setGuardando(false);
    }
  }

  function agregarCampo() {
    setCamposDraft((actual) => [
      ...actual,
      {
        clave: `campo_${actual.length + 1}`,
        etiqueta: `Campo ${actual.length + 1}`,
        tipo: 'TEXTO',
        obligatorio: false,
        opciones: [],
        rolSistema: 'NINGUNO',
        orden: actual.length + 1,
        activo: true,
      },
    ]);
  }

  return (
    <section>
      <div className="pagina-cabecera">
        <div>
          <h1>Inventario de equipos</h1>
          <p>
            Base obligatoria del mantenimiento preventivo (placa/serial, tipo, sede, área). El Excel solo sirve para
            cargar el inventario inicial; los planes y el calendario viven en{' '}
            <Link to="/preventivo">Mant. preventivo</Link>.
          </p>
        </div>
        <Link to="/preventivo">Ir a preventivo</Link>
      </div>

      <div className="filtros-fila" style={{ flexWrap: 'wrap', marginBottom: 16 }}>
        <Select
          style={{ minWidth: 240 }}
          placeholder="Empresa"
          value={empresaId}
          onChange={(valor) => {
            setEmpresaId(valor);
            void cargar(valor);
          }}
          options={empresas.map((item) => ({
            value: item.id,
            label: `${item.codigo} · ${item.nombre}`,
          }))}
        />
        <Select
          style={{ minWidth: 260 }}
          placeholder="Esquema"
          value={esquemaId}
          onChange={setEsquemaId}
          options={esquemas
            .filter((item) => !empresaId || item.empresaId === empresaId)
            .map((item) => ({ value: item.id, label: item.nombre }))}
        />
      </div>

      <div className="pestanas" style={{ marginBottom: 16 }}>
        <Button type={vista === 'equipos' ? 'primary' : 'default'} onClick={() => setVista('equipos')}>
          Equipos
        </Button>
        <Button type={vista === 'esquema' ? 'primary' : 'default'} onClick={() => setVista('esquema')}>
          Esquema / formulario
        </Button>
        <Button type={vista === 'importar' ? 'primary' : 'default'} onClick={() => setVista('importar')}>
          Importar Excel
        </Button>
      </div>

      {vista === 'equipos' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <article className="panel-tarjeta">
            <div className="pagina-cabecera" style={{ marginBottom: 8 }}>
              <h2 style={{ margin: 0 }}>Equipos ({equipos.length})</h2>
              <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>
                Haz clic en una fila para ver todos los campos del Excel / esquema
              </span>
            </div>
            <div className="tabla-scroll">
              <table className="tabla-sis">
                <thead>
                  <tr>
                    {camposVisibles.length > 0 ? (
                      camposVisibles.slice(0, 10).map((campo) => <th key={campo.clave}>{campo.etiqueta}</th>)
                    ) : (
                      <>
                        <th>Identificador</th>
                        <th>Tipo</th>
                        <th>Sede</th>
                        <th>Empresa</th>
                        <th>Estado</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {equipos.map((equipo) => (
                    <tr
                      key={equipo.id}
                      className="fila-click"
                      onClick={() => setEquipoSeleccionado(equipo)}
                      style={
                        equipoSeleccionado?.id === equipo.id
                          ? { outline: '1px solid var(--sis-acento, #2dd4bf)' }
                          : undefined
                      }
                    >
                      {camposVisibles.length > 0 ? (
                        camposVisibles
                          .slice(0, 10)
                          .map((campo) => <td key={campo.clave}>{valorCampo(equipo, campo) || '—'}</td>)
                      ) : (
                        <>
                          <td>{[equipo.placa, equipo.serial].filter(Boolean).join(' · ') || 'Sin ID'}</td>
                          <td>{equipo.tipo}</td>
                          <td>{equipo.sede?.nombre ?? '—'}</td>
                          <td>{equipo.empresa?.codigo ?? '—'}</td>
                          <td>{equipo.estado}</td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {equipos.length === 0 && (
              <p>
                Sin equipos. Importa el Excel en la pestaña{' '}
                <Button type="link" onClick={() => setVista('importar')}>
                  Importar Excel
                </Button>{' '}
                y confirma la carga, o usa el alta manual.
              </p>
            )}
            {equipos.length === 1 && equipos[0]?.serial === 'SN-EJEMPLO-1001' && (
              <div className="info-discreta">
                Solo aparece el equipo de ejemplo. Si subiste un Excel, ve a <strong>Importar Excel</strong>, revisa el
                mapeo y pulsa <strong>Confirmar importación</strong>.
              </div>
            )}
          </article>

          {equipoSeleccionado && (
            <article className="panel-tarjeta">
              <div className="pagina-cabecera" style={{ marginBottom: 8 }}>
                <h2 style={{ margin: 0 }}>
                  Detalle ·{' '}
                  {[equipoSeleccionado.placa, equipoSeleccionado.serial].filter(Boolean).join(' · ') || 'Equipo'}
                </h2>
                <div className="filtros-fila">
                  <Link to={`/preventivo/equipos/${equipoSeleccionado.id}`}>Historial preventivo</Link>
                  <Button onClick={() => setEquipoSeleccionado(null)}>Cerrar</Button>
                </div>
              </div>
              <p style={{ marginTop: 0, color: 'var(--text-muted)' }}>
                Información completa según el esquema (incluye lo importado del Excel).
              </p>
              <div className="tabla-scroll">
                <table className="tabla-sis">
                  <tbody>
                    {(camposVisibles.length
                      ? camposVisibles
                      : [
                          {
                            clave: 'placa',
                            etiqueta: 'Placa',
                            tipo: 'TEXTO' as const,
                            obligatorio: false,
                            rolSistema: 'IDENTIFICADOR_PLACA',
                            orden: 1,
                          },
                          {
                            clave: 'serial',
                            etiqueta: 'Serial',
                            tipo: 'TEXTO' as const,
                            obligatorio: false,
                            rolSistema: 'IDENTIFICADOR_SERIAL',
                            orden: 2,
                          },
                          {
                            clave: 'tipo',
                            etiqueta: 'Tipo',
                            tipo: 'TEXTO' as const,
                            obligatorio: false,
                            rolSistema: 'TIPO_EQUIPO',
                            orden: 3,
                          },
                        ]
                    ).map((campo) => (
                      <tr key={campo.clave}>
                        <th style={{ width: '32%', textAlign: 'left' }}>{campo.etiqueta}</th>
                        <td>{valorCampo(equipoSeleccionado, campo) || '—'}</td>
                      </tr>
                    ))}
                    <tr>
                      <th style={{ textAlign: 'left' }}>Empresa</th>
                      <td>
                        {equipoSeleccionado.empresa
                          ? `${equipoSeleccionado.empresa.codigo} · ${equipoSeleccionado.empresa.nombre}`
                          : '—'}
                      </td>
                    </tr>
                    <tr>
                      <th style={{ textAlign: 'left' }}>Sede</th>
                      <td>{equipoSeleccionado.sede?.nombre ?? '—'}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </article>
          )}

          <article className="panel-tarjeta">
            <h2>Alta manual</h2>
            {!esquemaActivo ? (
              <p>Elige o crea un esquema para armar el formulario.</p>
            ) : (
              <Form layout="vertical" form={formEquipo} onFinish={(valores) => void crearEquipo(valores)}>
                {camposVisibles.map((campo) => (
                  <Form.Item
                    key={campo.clave}
                    name={campo.clave}
                    label={campo.etiqueta}
                    rules={campo.obligatorio ? [{ required: true, message: `Completa ${campo.etiqueta}` }] : undefined}
                  >
                    {campo.tipo === 'LISTA' ? (
                      <Select
                        options={((campo.opciones as string[]) ?? []).map((opcion) => ({
                          value: opcion,
                          label: opcion,
                        }))}
                        allowClear
                      />
                    ) : campo.tipo === 'NUMERO' ? (
                      <InputNumber style={{ width: '100%' }} />
                    ) : campo.tipo === 'BOOLEANO' ? (
                      <Switch />
                    ) : (
                      <Input placeholder={campo.etiqueta} />
                    )}
                  </Form.Item>
                ))}
                <Button type="primary" htmlType="submit" loading={guardando}>
                  Guardar equipo
                </Button>
              </Form>
            )}
          </article>
        </div>
      )}

      {vista === 'esquema' && (
        <div className="panel-rejilla">
          {puedeEditar && (
            <article className="panel-tarjeta">
              <h2>Nueva empresa</h2>
              <p>Crea la empresa cliente y un esquema base editable.</p>
              <Form layout="vertical" form={formEmpresa} onFinish={(valores) => void crearEmpresa(valores)}>
                <Form.Item name="codigo" label="Código" rules={[{ required: true, min: 2 }]}>
                  <Input placeholder="CLINICA-X" />
                </Form.Item>
                <Form.Item name="nombre" label="Nombre" rules={[{ required: true, min: 2 }]}>
                  <Input placeholder="Clínica Ejemplo" />
                </Form.Item>
                <Button type="primary" htmlType="submit" loading={guardando}>
                  Crear empresa + esquema
                </Button>
              </Form>
            </article>
          )}

          <article className="panel-tarjeta" style={{ gridColumn: puedeEditar ? undefined : '1 / -1' }}>
            <h2>Campos del esquema {esquemaActivo?.nombre ?? ''}</h2>
            <p>Agrega, quita o renombra columnas. El formulario manual y el Excel se adaptan a esta lista.</p>
            {!puedeEditar && <p className="dona-nota">Solo lectura: necesitas permiso de catálogos para editar.</p>}
            <table className="tabla-sis">
              <thead>
                <tr>
                  <th>Etiqueta</th>
                  <th>Clave</th>
                  <th>Tipo</th>
                  <th>Obligatorio</th>
                  <th>Rol sistema</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {camposDraft.map((campo, indice) => (
                  <tr key={`${campo.clave}-${indice}`}>
                    <td>
                      <Input
                        value={campo.etiqueta}
                        disabled={!puedeEditar}
                        onChange={(evento) =>
                          setCamposDraft((actual) =>
                            actual.map((item, i) => (i === indice ? { ...item, etiqueta: evento.target.value } : item)),
                          )
                        }
                      />
                    </td>
                    <td>
                      <Input
                        value={campo.clave}
                        disabled={!puedeEditar}
                        onChange={(evento) =>
                          setCamposDraft((actual) =>
                            actual.map((item, i) => (i === indice ? { ...item, clave: evento.target.value } : item)),
                          )
                        }
                      />
                    </td>
                    <td>
                      <Select
                        style={{ minWidth: 120 }}
                        value={campo.tipo}
                        disabled={!puedeEditar}
                        onChange={(valor) =>
                          setCamposDraft((actual) =>
                            actual.map((item, i) => (i === indice ? { ...item, tipo: valor } : item)),
                          )
                        }
                        options={[
                          { value: 'TEXTO', label: 'Texto' },
                          { value: 'NUMERO', label: 'Número' },
                          { value: 'FECHA', label: 'Fecha' },
                          { value: 'LISTA', label: 'Lista' },
                          { value: 'BOOLEANO', label: 'Sí/No' },
                        ]}
                      />
                    </td>
                    <td>
                      <Switch
                        checked={campo.obligatorio}
                        disabled={!puedeEditar}
                        onChange={(valor) =>
                          setCamposDraft((actual) =>
                            actual.map((item, i) => (i === indice ? { ...item, obligatorio: valor } : item)),
                          )
                        }
                      />
                    </td>
                    <td>
                      <Select
                        style={{ minWidth: 180 }}
                        value={campo.rolSistema}
                        disabled={!puedeEditar}
                        onChange={(valor) =>
                          setCamposDraft((actual) =>
                            actual.map((item, i) => (i === indice ? { ...item, rolSistema: valor } : item)),
                          )
                        }
                        options={ROLES}
                      />
                    </td>
                    <td>
                      {puedeEditar && (
                        <Button
                          danger
                          onClick={() => setCamposDraft((actual) => actual.filter((_, i) => i !== indice))}
                        >
                          Quitar
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {puedeEditar && (
              <div className="config-acciones">
                <Button onClick={agregarCampo}>Agregar campo</Button>
                <Button type="primary" loading={guardando} onClick={() => void guardarEsquema()}>
                  Guardar esquema
                </Button>
              </div>
            )}
          </article>
        </div>
      )}

      {vista === 'importar' && (
        <article className="panel-tarjeta">
          <h2>Importar Excel</h2>
          <p>
            Prioriza la hoja <strong>Datos</strong> (inventario TI). Detecta la fila real de encabezados y propone el
            mapeo. Si el esquema no coincide, aplica las columnas del Excel al esquema de la empresa.
          </p>
          {!puedeEditar ? (
            <p>Necesitas permiso de catálogos para importar.</p>
          ) : (
            <>
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                aria-label="Archivo Excel de inventario"
                onChange={(evento) => {
                  const archivo = evento.target.files?.[0];
                  if (archivo) void previsualizarExcel(archivo);
                  evento.target.value = '';
                }}
              />
              {preview && (
                <>
                  <div className="filtros-fila" style={{ flexWrap: 'wrap', marginTop: 16 }}>
                    <Select
                      style={{ minWidth: 220 }}
                      value={hojaExcel || preview.hojaUsada}
                      placeholder="Hoja"
                      options={(preview.hojas ?? []).map((hoja) => ({ value: hoja, label: hoja }))}
                      onChange={(valor) => {
                        setHojaExcel(valor);
                        if (archivoExcel) void previsualizarExcel(archivoExcel, { hoja: valor });
                      }}
                    />
                    <Button
                      loading={guardando}
                      onClick={() => {
                        if (archivoExcel) {
                          void previsualizarExcel(archivoExcel, {
                            hoja: hojaExcel || preview.hojaUsada,
                            reemplazarEsquema: true,
                          });
                        }
                      }}
                    >
                      Aplicar columnas del Excel al esquema
                    </Button>
                  </div>
                  <p style={{ marginTop: 12 }}>
                    Hoja <strong>{preview.hojaUsada}</strong> · encabezados en fila {preview.filaEncabezado} ·{' '}
                    {preview.totalFilas} filas
                    {preview.esquemaReemplazado ? ' · esquema actualizado' : ''}
                  </p>
                  <table className="tabla-sis">
                    <thead>
                      <tr>
                        <th>Columna Excel</th>
                        <th>Campo del esquema</th>
                      </tr>
                    </thead>
                    <tbody>
                      {preview.encabezados.map((encabezado) => (
                        <tr key={encabezado}>
                          <td>{encabezado}</td>
                          <td>
                            <Select
                              style={{ minWidth: 260 }}
                              value={mapeo[encabezado] || '__ignorar'}
                              onChange={(valor) => setMapeo((actual) => ({ ...actual, [encabezado]: valor }))}
                              options={[
                                { value: '__ignorar', label: 'Ignorar' },
                                ...preview.campos.map((campo) => ({
                                  value: campo.clave,
                                  label: `${campo.etiqueta} (${campo.clave})`,
                                })),
                              ]}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <h3 style={{ marginTop: 16 }}>Muestra</h3>
                  <pre style={{ whiteSpace: 'pre-wrap', fontSize: 12 }}>{JSON.stringify(preview.muestra, null, 2)}</pre>
                  <Button type="primary" loading={guardando} onClick={() => void confirmarImportacion()}>
                    Confirmar importación
                  </Button>
                </>
              )}
            </>
          )}
        </article>
      )}
    </section>
  );
}
