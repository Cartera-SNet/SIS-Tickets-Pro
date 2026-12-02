import { Select } from 'antd';
import { useEffect, useState } from 'react';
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
  sede: { nombre: string } | null;
  area: { nombre: string } | null;
};

const ROLES = [
  { value: 'SOLICITANTE', label: 'Solicitante' },
  { value: 'TECNICO', label: 'Técnico' },
  { value: 'ADMINISTRADOR', label: 'Administrador' },
];

function chipRol(rol: string): string {
  if (rol === 'ADMINISTRADOR') return 'chip chip-ia';
  if (rol === 'TECNICO') return 'chip chip-n2';
  return 'chip chip-info';
}

export function UsuariosPage() {
  const avisar = useAvisarEnVista();
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [aviso, setAviso] = useState('');

  function cargar() {
    api<Usuario[]>('/api/usuarios')
      .then(setUsuarios)
      .catch((error: unknown) => setAviso(error instanceof ErrorHttp ? error.message : 'No se pudieron cargar los usuarios.'));
  }

  useEffect(() => {
    cargar();
  }, []);

  async function cambiarRol(id: string, rol: string) {
    try {
      await api(`/api/usuarios/${id}`, { method: 'PATCH', body: { rol } });
      avisar('Rol actualizado. El cambio quedó en la auditoría.');
      cargar();
    } catch (error) {
      avisar(error instanceof ErrorHttp ? error.message : 'No se pudo cambiar el rol.');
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
      {aviso && <p className="aviso-db">{aviso}</p>}

      <article className="tabla-caja">
        {usuarios.length === 0 && !aviso ? (
          <div className="vacio-caja">
            <strong>Sin usuarios</strong>
            <p>Cuando existan usuarios aparecerán aquí con sede, área y rol editable.</p>
          </div>
        ) : (
          <div className="tabla-scroll">
            <table className="tabla-sis">
              <thead>
                <tr>
                  <th>Nombre</th>
                  <th>Sede</th>
                  <th>Área</th>
                  <th>Contacto</th>
                  <th>Estado</th>
                  <th>Rol</th>
                </tr>
              </thead>
              <tbody>
                {usuarios.map((usuario) => (
                  <tr key={usuario.id}>
                    <td>
                      <strong>{usuario.nombre}</strong>
                      {usuario.esJefeArea ? <span className="chip chip-ok" style={{ marginLeft: 8 }}>Jefe de área</span> : null}
                    </td>
                    <td>{usuario.sede?.nombre ?? 'Sin sede'}</td>
                    <td>{usuario.area?.nombre ?? 'Sin área'}</td>
                    <td>{usuario.celular ?? 'Sin correo / celular'}</td>
                    <td>
                      <span className={usuario.activo ? 'chip chip-ok' : 'chip chip-peligro'}>
                        {usuario.activo ? 'Activo' : 'Inactivo'}
                      </span>
                    </td>
                    <td>
                      <div className="config-rol-celda">
                        <span className={chipRol(usuario.rol)}>{usuario.rol}</span>
                        <Select
                          aria-label={`Rol de ${usuario.nombre}`}
                          style={{ minWidth: 160 }}
                          value={usuario.rol}
                          options={ROLES}
                          onChange={(valor) => void cambiarRol(usuario.id, valor)}
                        />
                      </div>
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
