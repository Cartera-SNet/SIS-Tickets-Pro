import { Button, Input, Select } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { useAlerta } from '../ui/alerta';
import { ConfigSubnav } from '../components/ConfigSubnav';
import { ErrorHttp, api } from '../api/http';
import { useAvisarEnVista } from '../ui/avisar';

type Usuario = {
  id: string;
  nombre: string;
  rol: string;
  activo: boolean;
  esJefeArea: boolean;
  celular: string | null;
  niveles?: { nivel: string }[];
  sede: { nombre: string } | null;
  area: { nombre: string } | null;
  usuarioEsculapio?: string | null;
  /** Persona de una empresa externa: siempre solicitante de su empresa. */
  externa?: boolean;
  createdAt?: string;
  /** Vacío mientras el administrador no le ha asignado un rol. */
  rolAsignadoEn?: string | null;
};

const SIETE_DIAS = 7 * 24 * 60 * 60 * 1000;

function esReciente(usuario: Usuario): boolean {
  return Boolean(usuario.createdAt && Date.now() - new Date(usuario.createdAt).getTime() < SIETE_DIAS);
}

const ROLES = [
  { value: 'SOLICITANTE', label: 'Solicitante' },
  { value: 'TECNICO', label: 'Técnico' },
  { value: 'ADMINISTRADOR', label: 'Administrador' },
];

export function UsuariosPage() {
  const avisar = useAvisarEnVista();
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const alertar = useAlerta();
  const [busqueda, setBusqueda] = useState('');
  const [soloSinRol, setSoloSinRol] = useState(false);
  const [sinRolTotal, setSinRolTotal] = useState(0);
  const primeraCarga = useRef(true);

  function cargar() {
    const parametros = new URLSearchParams();
    if (busqueda.trim()) parametros.set('q', busqueda.trim());
    if (soloSinRol) parametros.set('sinRol', '1');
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
  }

  // Al escribir en el buscador se espera un instante antes de consultar.
  useEffect(() => {
    const espera = window.setTimeout(cargar, primeraCarga.current ? 0 : 250);
    primeraCarga.current = false;
    return () => window.clearTimeout(espera);
  }, [busqueda, soloSinRol]);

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

  return (
    <section className="config-page">
      <ConfigSubnav actual="Usuarios y roles" />
      <div className="pagina-cabecera">
        <div>
          <h1>Usuarios, áreas y roles</h1>
          <p>Cada cambio de rol queda registrado en la auditoría del sistema.</p>
        </div>
        <span className="chip-suave">{usuarios.length} usuarios</span>
      </div>
      <div className="usuarios-barra">
        <Input.Search
          allowClear
          className="usuarios-buscador"
          placeholder="Buscar por nombre o usuario"
          value={busqueda}
          onChange={(evento) => setBusqueda(evento.target.value)}
        />
        <Button
          type={soloSinRol ? 'primary' : 'default'}
          onClick={() => setSoloSinRol((actual) => !actual)}
          aria-pressed={soloSinRol}
        >
          Sin rol asignado{sinRolTotal > 0 ? ` (${sinRolTotal})` : ''}
        </Button>
      </div>
      <article className="tabla-caja">
        {usuarios.length === 0 ? (
          <div className="vacio-caja">
            <strong>{busqueda || soloSinRol ? 'Sin resultados' : 'Sin usuarios'}</strong>
            <p>
              {busqueda || soloSinRol
                ? 'No hay usuarios con ese filtro.'
                : 'Cuando existan usuarios aparecerán aquí con sede, área y rol editable.'}
            </p>
          </div>
        ) : (
          <div className="tabla-scroll">
            <table className="tabla-sis tabla-usuarios tabla-usuarios-tarjetas">
              <thead>
                <tr>
                  <th>Nombre</th>
                  <th>Sede</th>
                  <th>Área</th>
                  <th>Contacto</th>
                  <th>Estado</th>
                  <th>Rol</th>
                  <th>Niveles de atención</th>
                </tr>
              </thead>
              <tbody>
                {usuarios.map((usuario) => (
                  <tr key={usuario.id} className={usuario.rolAsignadoEn ? undefined : 'fila-sin-rol'}>
                    <td>
                      <strong>{usuario.nombre}</strong>
                      {!usuario.rolAsignadoEn || esReciente(usuario) ? (
                        <span className="chip chip-info chip-aparte">Nuevo</span>
                      ) : null}
                      {usuario.externa ? (
                        <span className="chip chip-info chip-aparte" title="Entra con correo o usuario y clave propia">
                          Externa
                        </span>
                      ) : null}
                      {usuario.esJefeArea ? (
                        <span className="chip chip-ok" style={{ marginLeft: 8 }}>
                          Jefe de área
                        </span>
                      ) : null}
                    </td>
                    <td>{usuario.sede?.nombre ?? '—'}</td>
                    <td>{usuario.area?.nombre ?? '—'}</td>
                    <td>{usuario.celular ?? '—'}</td>
                    <td>
                      <span className={usuario.activo ? 'chip chip-ok' : 'chip chip-peligro'}>
                        {usuario.activo ? 'Activo' : 'Inactivo'}
                      </span>
                    </td>
                    <td>
                      <Select
                        aria-label={`Rol de ${usuario.nombre}`}
                        className="usuarios-select-rol"
                        status={usuario.rolAsignadoEn ? undefined : 'warning'}
                        placeholder="Asignar rol"
                        value={usuario.rolAsignadoEn ? usuario.rol : undefined}
                        disabled={usuario.externa === true}
                        options={ROLES}
                        onChange={(valor) => void cambiarRol(usuario.id, valor)}
                      />
                    </td>
                    <td
                      className={
                        usuario.rol === 'TECNICO' || usuario.rol === 'ADMINISTRADOR' ? undefined : 'celda-vacia'
                      }
                    >
                      {usuario.rol === 'TECNICO' ? (
                        <Select
                          mode="multiple"
                          aria-label={`Niveles de ${usuario.nombre}`}
                          className="usuarios-select-niveles"
                          status={(usuario.niveles ?? []).length === 0 ? 'warning' : undefined}
                          placeholder="Elegir niveles"
                          title="Sin nivel no recibe tickets: elige al menos uno"
                          optionLabelProp="value"
                          maxTagCount="responsive"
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
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </article>
    </section>
  );
}
