import {
  DownOutlined,
  EditOutlined,
  FilterOutlined,
  SearchOutlined,
  TeamOutlined,
  UserAddOutlined,
} from '@ant-design/icons';
import { Button, Input, Modal, Pagination, Popover, Radio, Select, Switch } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { etiquetaEmpresaConSede } from '../ui/empresa';
import { useAlerta } from '../ui/alerta';
import { useOrdenTabla } from '../ui/orden';
import {
  ChipAprobacion,
  FranjaPendientes,
  useAprobacionIngreso,
  type EstadoAprobacion,
  type PersonaPorAprobar,
} from '../components/AprobacionIngreso';
import { PantallaVacia } from '../components/PantallaVacia';
import { ConfigSubnav } from '../components/ConfigSubnav';
import { NuevaPersonaModal } from '../components/NuevaPersonaModal';
import { ErrorHttp, type Sesion, api } from '../api/http';
import { useAvisarEnVista } from '../ui/avisar';

type Usuario = {
  id: string;
  nombre: string;
  rol: string;
  /** Su cuenta no se cambia desde esta pantalla. */
  superAdmin?: boolean;
  activo: boolean;
  esJefeArea: boolean;
  celular: string | null;
  niveles?: { nivel: string }[];
  /** Servidores y empresas de Esculapio que puede usar. Vacío = todos. */
  servidoresAsignados?: { servidor: string }[];
  empresasAsignadas?: { servidor: string; empresaCod: string }[];
  sede: { nombre: string } | null;
  area: { nombre: string } | null;
  usuarioEsculapio?: string | null;
  /** Persona de una empresa externa: entra con clave propia, sin servidores de Esculapio. */
  externa?: boolean;
  createdAt?: string;
  /** Vacío mientras el administrador no le ha asignado un rol. */
  rolAsignadoEn?: string | null;
  estadoAprobacion?: EstadoAprobacion;
  correoGoogle?: string | null;
};

const porAprobar = (usuario: Usuario): PersonaPorAprobar => ({
  id: usuario.id,
  nombre: usuario.nombre,
  correo: usuario.correoGoogle,
  empresa: usuario.sede?.nombre,
});

type CatalogoEsculapio = {
  servidores: string[];
  empresas: { servidor: string; cod: string; nombre: string; sede?: string | null }[];
};

type OpcionEmpresa = { value: string; label: string; corto: string; title: string };

const POR_PAGINA = 10;

type EstadoFiltro = 'activos' | 'inactivos' | 'todos';

const ROLES = [
  { value: 'SOLICITANTE', label: 'Solicitante' },
  { value: 'TECNICO', label: 'Técnico' },
  { value: 'ADMINISTRADOR', label: 'Administrador' },
];

export function UsuariosPage() {
  const avisar = useAvisarEnVista();
  const sesion = useOutletContext<Sesion | null>();
  // Solo el super administrador nombra administradores y da servidores completos.
  const esSuper = Boolean(sesion?.superAdmin);
  const roles = esSuper ? ROLES : ROLES.filter((rol) => rol.value !== 'ADMINISTRADOR');
  const [creando, setCreando] = useState(false);
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const alertar = useAlerta();
  const [busqueda, setBusqueda] = useState('');
  const [soloSinRol, setSoloSinRol] = useState(false);
  const [estado, setEstado] = useState<EstadoFiltro>('activos');
  const [pagina, setPagina] = useState(1);
  const [edicion, setEdicion] = useState<{ usuario: Usuario; activo: boolean; esJefeArea: boolean } | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [sinRolTotal, setSinRolTotal] = useState(0);
  const [pendientes, setPendientes] = useState<PersonaPorAprobar[]>([]);
  const aprobacion = useAprobacionIngreso(
    (id) => `/api/usuarios/${id}/aprobacion`,
    () => cargar(),
  );
  const primeraCarga = useRef(true);
  const [catalogo, setCatalogo] = useState<CatalogoEsculapio>({ servidores: [], empresas: [] });

  useEffect(() => {
    api<CatalogoEsculapio>('/api/usuarios/catalogo-esculapio')
      .then(setCatalogo)
      .catch(() => undefined);
  }, []);

  function cargar() {
    const parametros = new URLSearchParams();
    if (busqueda.trim()) parametros.set('q', busqueda.trim());
    if (soloSinRol) parametros.set('sinRol', '1');
    if (estado !== 'activos') parametros.set('estado', estado);
    const consulta = parametros.toString();
    api<Usuario[]>(`/api/usuarios${consulta ? `?${consulta}` : ''}`)
      .then(setUsuarios)
      .catch((error: unknown) =>
        alertar(error instanceof ErrorHttp ? error.message : 'No se pudieron cargar los usuarios.'),
      );
    // Cuántas personas esperan rol (se cuenta aparte para que el número no cambie al buscar).
    api<Usuario[]>('/api/usuarios?sinRol=1')
      .then((lista) => setSinRolTotal(lista.length))
      .catch(() => undefined);
    api<Usuario[]>('/api/usuarios?pendientes=1')
      .then((lista) => setPendientes(lista.map(porAprobar)))
      .catch(() => undefined);
  }

  // Al escribir en el buscador se espera un instante antes de consultar.
  useEffect(() => {
    const espera = window.setTimeout(cargar, primeraCarga.current ? 0 : 250);
    primeraCarga.current = false;
    return () => window.clearTimeout(espera);
    setPagina(1);
  }, [busqueda, soloSinRol, estado]);

  async function guardarEdicion() {
    if (!edicion) return;
    const { usuario, activo, esJefeArea } = edicion;
    const cuerpo: { activo?: boolean; esJefeArea?: boolean } = {};
    if (activo !== usuario.activo) cuerpo.activo = activo;
    if (esJefeArea !== usuario.esJefeArea) cuerpo.esJefeArea = esJefeArea;
    if (Object.keys(cuerpo).length === 0) {
      setEdicion(null);
      return;
    }
    setGuardando(true);
    try {
      await api(`/api/usuarios/${usuario.id}`, { method: 'PATCH', body: cuerpo });
      avisar('Cambios guardados.');
      setEdicion(null);
      cargar();
    } catch (error) {
      avisar(error instanceof ErrorHttp ? error.message : 'No se pudo guardar.');
    } finally {
      setGuardando(false);
    }
  }

  async function cambiarRol(id: string, rol: string) {
    try {
      await api(`/api/usuarios/${id}`, { method: 'PATCH', body: { rol } });
      avisar('Rol asignado.');
      cargar();
    } catch (error) {
      avisar(error instanceof ErrorHttp ? error.message : 'No se pudo cambiar el rol.');
    }
  }

  async function cambiarNiveles(id: string, niveles: string[]) {
    try {
      await api(`/api/usuarios/${id}`, { method: 'PATCH', body: { niveles } });
      avisar('Niveles actualizados. Desde ahora solo recibirá tickets de esos niveles.');
      cargar();
    } catch (error) {
      avisar(error instanceof ErrorHttp ? error.message : 'No se pudieron cambiar los niveles.');
    }
  }

  async function cambiarAccesos(
    id: string,
    cuerpo: { servidores?: string[]; empresas?: { servidor: string; cod: string }[] },
  ) {
    try {
      await api(`/api/usuarios/${id}`, { method: 'PATCH', body: cuerpo });
      avisar('Accesos actualizados.');
      cargar();
    } catch (error) {
      avisar(error instanceof ErrorHttp ? error.message : 'No se pudieron cambiar los accesos.');
    }
  }

  /** Servidor y empresa no se definen para un super administrador ni para una empresa externa. */
  function aplicaAccesos(usuario: Usuario): boolean {
    return !usuario.externa && !usuario.superAdmin;
  }

  function celdaServidor(usuario: Usuario) {
    if (!aplicaAccesos(usuario)) return <span className="chip-suave">{usuario.superAdmin ? 'Todos' : '—'}</span>;
    // Quien maneja algunas sedes elige empresas; el servidor sale de ellas.
    if (!esSuper) {
      const suyos = (usuario.servidoresAsignados ?? []).map((fila) => fila.servidor);
      return <span className="chip-suave">{suyos.join(', ') || 'Todos'}</span>;
    }
    return (
      <Select
        mode="multiple"
        disabled={!usuario.activo}
        aria-label={`Servidores de ${usuario.nombre}`}
        size="small"
        className="usuarios-select-acceso"
        placeholder={usuario.rol === 'ADMINISTRADOR' ? 'Elegir' : 'Todos'}
        maxTagCount={1}
        maxTagTextLength={9}
        maxTagPlaceholder={(omitidos) => `+${omitidos.length}`}
        value={(usuario.servidoresAsignados ?? []).map((fila) => fila.servidor)}
        options={catalogo.servidores.map((servidor) => ({ value: servidor, label: servidor }))}
        notFoundContent="Sin servidores"
        onChange={(valores) => void cambiarAccesos(usuario.id, { servidores: valores })}
      />
    );
  }

  function celdaEmpresa(usuario: Usuario) {
    if (!aplicaAccesos(usuario)) return <span className="chip-suave">{usuario.superAdmin ? 'Todas' : '—'}</span>;
    const servidores = esSuper
      ? (usuario.servidoresAsignados ?? []).map((fila) => fila.servidor)
      : catalogo.servidores;
    const variosServidores = servidores.length > 1;
    const disponibles = catalogo.empresas.filter((empresa) => servidores.includes(empresa.servidor));
    // En la lista sale completo («C30 - Fundacion Campbell»); ya elegida, la etiqueta corta es el código.
    const completa = (empresa: { nombre: string; cod: string; sede?: string | null }) =>
      etiquetaEmpresaConSede({ nombre: empresa.nombre, codigoEsculapio: empresa.cod, sedeComercial: empresa.sede });
    const opcion = (empresa: CatalogoEsculapio['empresas'][number]): OpcionEmpresa => ({
      value: `${empresa.servidor}|${empresa.cod}`,
      label: completa(empresa),
      corto: empresa.cod,
      title: `${completa(empresa)} · ${empresa.servidor}`,
    });
    // Con varios servidores, las empresas salen agrupadas bajo el nombre de cada servidor.
    const opciones: (OpcionEmpresa | { label: string; options: OpcionEmpresa[] })[] = variosServidores
      ? servidores
          .filter((servidor) => disponibles.some((empresa) => empresa.servidor === servidor))
          .map((servidor) => ({
            label: servidor,
            options: disponibles.filter((empresa) => empresa.servidor === servidor).map(opcion),
          }))
      : disponibles.map(opcion);
    return (
      <Select
        mode="multiple"
        aria-label={`Empresas de ${usuario.nombre}`}
        size="small"
        className="usuarios-select-acceso"
        placeholder={usuario.rol === 'ADMINISTRADOR' && servidores.length === 0 ? 'Con la que entra' : 'Todas'}
        maxTagCount={1}
        maxTagPlaceholder={(omitidos) => `+${omitidos.length}`}
        popupMatchSelectWidth={false}
        popupClassName="usuarios-popup-empresas"
        listHeight={420}
        styles={{ popup: { root: { minWidth: '22rem' } } }}
        optionLabelProp="corto"
        disabled={!usuario.activo || servidores.length === 0}
        title={servidores.length === 0 ? 'Primero elige el servidor' : undefined}
        value={(usuario.empresasAsignadas ?? [])
          .filter((fila) => esSuper || disponibles.some((e) => e.servidor === fila.servidor && e.cod === fila.empresaCod))
          .map((fila) => `${fila.servidor}|${fila.empresaCod}`)}
        options={opciones}
        notFoundContent="Sin empresas en este servidor"
        onChange={(valores) =>
          void cambiarAccesos(usuario.id, {
            empresas: valores.flatMap((valor) => {
              const empresa = disponibles.find((fila) => `${fila.servidor}|${fila.cod}` === valor);
              return empresa ? [{ servidor: empresa.servidor, cod: empresa.cod }] : [];
            }),
          })
        }
      />
    );
  }

  const filtrosActivos = (soloSinRol ? 1 : 0) + (estado !== 'activos' ? 1 : 0);
  const desde = (pagina - 1) * POR_PAGINA;
  const { ordenadas, titulo: tituloOrden } = useOrdenTabla(usuarios, {
    usuario: (fila) => fila.nombre,
    estado: (fila) => (fila.activo ? 0 : 1),
    rol: (fila) => fila.rol,
    servidor: (fila) => (fila.servidoresAsignados ?? []).map((item) => item.servidor).join(', '),
    empresa: (fila) => fila.sede?.nombre ?? '',
  });
  const visibles = ordenadas.slice(desde, desde + POR_PAGINA);

  const panelFiltros = (
    <div className="usuarios-filtros">
      <div className="modal-form-grupo">
        <span>Estado</span>
        <Radio.Group value={estado} onChange={(evento) => setEstado(evento.target.value as EstadoFiltro)}>
          <Radio value="activos">Activos</Radio>
          <Radio value="inactivos">Inactivos</Radio>
          <Radio value="todos">Todos</Radio>
        </Radio.Group>
      </div>
      <label className="usuarios-filtro-switch">
        <Switch size="small" checked={soloSinRol} onChange={setSoloSinRol} />
        <span>Sin rol asignado{sinRolTotal > 0 ? ` (${sinRolTotal})` : ''}</span>
      </label>
    </div>
  );

  return (
    <section className="config-page">
      <ConfigSubnav actual="Usuarios y roles" />
      <div className="pagina-cabecera usuarios-cabecera">
        <TeamOutlined className="usuarios-icono" aria-hidden />
        <div>
          <h1>Usuarios, áreas y roles</h1>
          <p>Gestiona el acceso y los permisos del sistema.</p>
        </div>
      </div>
      <div className="usuarios-barra">
        <Input
          allowClear
          prefix={<SearchOutlined />}
          className="usuarios-buscador"
          placeholder="Buscar por nombre o usuario"
          value={busqueda}
          onChange={(evento) => setBusqueda(evento.target.value)}
        />
        <div className="usuarios-botones">
          <Popover trigger="click" placement="bottomRight" content={panelFiltros}>
            <Button className="usuarios-boton-filtros" icon={<FilterOutlined />} aria-label="Filtros">
              Filtros{filtrosActivos > 0 ? ` (${filtrosActivos})` : ''} <DownOutlined />
            </Button>
          </Popover>
          <Button type="primary" icon={<UserAddOutlined />} onClick={() => setCreando(true)}>
            Nueva persona
          </Button>
        </div>
      </div>
      <FranjaPendientes pendientes={pendientes} alRevisar={aprobacion.revisar} />
      <article className="tabla-caja">
        {usuarios.length === 0 ? (
          <PantallaVacia
            titulo={busqueda || filtrosActivos > 0 ? 'Sin resultados' : 'Sin usuarios'}
            texto={
              busqueda || filtrosActivos > 0
                ? 'No hay usuarios con ese filtro.'
                : 'Cuando existan usuarios aparecerán aquí.'
            }
            icono={<TeamOutlined />}
          />
        ) : (
          <>
            <div className="tabla-scroll">
              <table className="tabla-sis tabla-usuarios tabla-usuarios-tarjetas">
                <thead>
                  <tr>
                    {tituloOrden('usuario', 'Usuario')}
                    {tituloOrden('estado', 'Estado')}
                    {tituloOrden('rol', 'Rol')}
                    <th>Niveles de atención</th>
                    {tituloOrden('servidor', 'Servidor')}
                    {tituloOrden('empresa', 'Empresa')}
                    <th className="celda-lapiz">
                      <span className="solo-lector">Acciones</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {visibles.map((usuario) => (
                    <tr
                      key={usuario.id}
                      className={[usuario.rolAsignadoEn ? '' : 'fila-sin-rol', usuario.activo ? '' : 'fila-inactiva']
                        .filter(Boolean)
                        .join(' ')}
                    >
                      <td className="celda-usuario">
                        <strong>{usuario.nombre}</strong>
                        <div className="usuario-sede">{usuario.externa ? 'Externo' : 'Grupo'}</div>
                      </td>
                      <td>
                        {usuario.activo && usuario.estadoAprobacion && usuario.estadoAprobacion !== 'APROBADO' ? (
                          <ChipAprobacion
                            estado={usuario.estadoAprobacion}
                            alRevisar={() => aprobacion.revisar(porAprobar(usuario))}
                          />
                        ) : (
                          <span
                            className={usuario.activo ? 'chip chip-ok chip-estado' : 'chip chip-peligro chip-estado'}
                          >
                            {usuario.activo ? 'Activo' : 'Inactivo'}
                          </span>
                        )}
                      </td>
                      <td data-etiqueta="Rol">
                        {usuario.superAdmin ? (
                          <span className="chip chip-info">Super administrador</span>
                        ) : (
                          <Select
                            aria-label={`Rol de ${usuario.nombre}`}
                            size="small"
                            className="usuarios-select-rol"
                            disabled={!usuario.activo}
                            status={usuario.rolAsignadoEn ? undefined : 'warning'}
                            placeholder="Asignar rol"
                            value={usuario.rolAsignadoEn ? usuario.rol : undefined}
                            options={roles}
                            onChange={(valor) => void cambiarRol(usuario.id, valor)}
                          />
                        )}
                      </td>
                      <td
                        data-etiqueta="Niveles"
                        className={
                          usuario.rol === 'TECNICO' || usuario.rol === 'ADMINISTRADOR' ? undefined : 'celda-vacia'
                        }
                      >
                        {usuario.rol === 'TECNICO' ? (
                          <Select
                            mode="multiple"
                            aria-label={`Niveles de ${usuario.nombre}`}
                            size="small"
                            className="usuarios-select-niveles"
                            disabled={!usuario.activo}
                            status={(usuario.niveles ?? []).length === 0 ? 'warning' : undefined}
                            placeholder="Elegir niveles"
                            title="Sin nivel no recibe tickets: elige al menos uno"
                            optionLabelProp="value"
                            maxTagCount={3}
                            value={(usuario.niveles ?? []).map((fila) => fila.nivel)}
                            options={[
                              { value: 'N1', label: 'N1 · remoto' },
                              { value: 'N2', label: 'N2 · en sitio' },
                              { value: 'N3', label: 'N3 · especialista' },
                            ]}
                            onChange={(valores) => void cambiarNiveles(usuario.id, valores)}
                          />
                        ) : (
                          <span className="chip-suave">{usuario.rol === 'ADMINISTRADOR' ? 'Todos' : '—'}</span>
                        )}
                      </td>
                      <td className="celda-acceso" data-etiqueta="Servidor">
                        {celdaServidor(usuario)}
                      </td>
                      <td className="celda-acceso" data-etiqueta="Empresa">
                        {celdaEmpresa(usuario)}
                      </td>
                      <td className="celda-lapiz">
                        {!usuario.superAdmin && (
                          <Button
                            className="boton-lapiz"
                            icon={<EditOutlined />}
                            aria-label={`Editar a ${usuario.nombre}`}
                            title="Editar"
                            onClick={() =>
                              setEdicion({ usuario, activo: usuario.activo, esJefeArea: usuario.esJefeArea })
                            }
                          />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="usuarios-pie">
              <span>
                Mostrando {desde + 1} - {Math.min(desde + POR_PAGINA, usuarios.length)} de {usuarios.length}{' '}
                {usuarios.length === 1 ? 'registro' : 'registros'}
              </span>
              <Pagination
                current={pagina}
                pageSize={POR_PAGINA}
                total={usuarios.length}
                showSizeChanger={false}
                hideOnSinglePage={false}
                onChange={setPagina}
              />
            </div>
          </>
        )}
      </article>

      {aprobacion.modal}

      <NuevaPersonaModal
        abierto={creando}
        roles={esSuper ? ['SOLICITANTE', 'TECNICO', 'ADMINISTRADOR'] : ['SOLICITANTE', 'TECNICO']}
        empresas={catalogo.empresas}
        alCerrar={() => setCreando(false)}
        alCrear={() => {
          setCreando(false);
          cargar();
        }}
      />

      <Modal
        open={edicion !== null}
        centered
        title={edicion?.usuario.nombre}
        okText="Guardar"
        cancelText="Cancelar"
        confirmLoading={guardando}
        onOk={() => void guardarEdicion()}
        onCancel={() => setEdicion(null)}
        destroyOnHidden
      >
        {edicion && (
          <div className="modal-form">
            {edicion.usuario.sede || edicion.usuario.area ? (
              <p className="usuarios-modal-datos">
                {[edicion.usuario.sede?.nombre, edicion.usuario.area?.nombre].filter(Boolean).join(' · ')}
              </p>
            ) : null}
            <label className="usuarios-modal-fila">
              <span>Activo</span>
              <Switch
                checked={edicion.activo}
                onChange={(activo) => setEdicion({ ...edicion, activo })}
                aria-label="Activo"
              />
            </label>
            {edicion.activo ? null : <p className="modal-nombre-error">No podrá entrar al sistema.</p>}
            {edicion.usuario.externa ? null : (
              <label className="usuarios-modal-fila">
                <span>Jefe de área</span>
                <Switch
                  checked={edicion.esJefeArea}
                  onChange={(esJefeArea) => setEdicion({ ...edicion, esJefeArea })}
                  aria-label="Jefe de área"
                />
              </label>
            )}
          </div>
        )}
      </Modal>
    </section>
  );
}
