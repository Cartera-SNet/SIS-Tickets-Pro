import { Input, Modal, Select, type SelectProps } from 'antd';
import { useEffect, useState } from 'react';
import { ErrorHttp, api } from '../api/http';
import { useAvisarEnVista } from '../ui/avisar';
import { etiquetaEmpresaConSede } from '../ui/empresa';
import { CamposRolPersona, type RolPersona } from './CamposRolPersona';

type Empresa = { servidor: string; cod: string; nombre: string; sede?: string | null };

const claveDe = (empresa: Empresa) => `${empresa.servidor}|${empresa.cod}`;

const VACIA = {
  usuario: '',
  nombres: '',
  apellidos: '',
  rol: 'SOLICITANTE' as RolPersona,
  niveles: [] as string[],
  empresas: [] as string[],
};

/** Deja lista a una persona de Esculapio, con su rol y sus empresas, antes de que entre por primera vez. */
export function NuevaPersonaModal({
  abierto,
  roles,
  empresas,
  alCerrar,
  alCrear,
}: {
  abierto: boolean;
  roles: readonly RolPersona[];
  empresas: Empresa[];
  alCerrar: () => void;
  alCrear: () => void;
}) {
  const avisar = useAvisarEnVista();
  const [form, setForm] = useState(VACIA);
  const [error, setError] = useState('');
  const [intento, setIntento] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const unica = empresas.length === 1 ? claveDe(empresas[0]!) : undefined;

  useEffect(() => {
    if (!abierto) return;
    // Con una sola empresa no hay nada que elegir: ya queda puesta.
    setForm({ ...VACIA, empresas: unica ? [unica] : [] });
    setError('');
    setIntento(false);
  }, [abierto, unica]);

  async function guardar() {
    setIntento(true);
    if (!form.usuario.trim()) return setError('Escribe el usuario de Esculapio.');
    if (!form.nombres.trim() || !form.apellidos.trim()) return setError('Escribe nombres y apellidos.');
    if (form.rol === 'TECNICO' && form.niveles.length === 0) return setError('Elige al menos un nivel.');
    if (form.empresas.length === 0) return setError('Elige al menos una empresa.');
    setError('');
    setOcupado(true);
    try {
      await api('/api/usuarios', {
        method: 'POST',
        body: {
          usuario: form.usuario.trim(),
          nombres: form.nombres,
          apellidos: form.apellidos,
          rol: form.rol,
          niveles: form.rol === 'TECNICO' ? form.niveles : undefined,
          empresas: empresas
            .filter((empresa) => form.empresas.includes(claveDe(empresa)))
            .map(({ servidor, cod }) => ({ servidor, cod })),
        },
      });
      avisar('Persona creada. Ya puede entrar con su usuario y clave de Esculapio.');
      alCrear();
    } catch (fallo) {
      setError(fallo instanceof ErrorHttp ? fallo.message : 'No se pudo crear la persona.');
    } finally {
      setOcupado(false);
    }
  }

  const servidores = [...new Set(empresas.map((empresa) => empresa.servidor))];
  const opcionesDe = (servidor: string) =>
    empresas
      .filter((empresa) => empresa.servidor === servidor)
      .map((empresa) => ({
        value: claveDe(empresa),
        label: etiquetaEmpresaConSede({
          nombre: empresa.nombre,
          codigoEsculapio: empresa.cod,
          sedeComercial: empresa.sede,
        }),
      }));
  // Con varios servidores, las empresas salen agrupadas bajo el nombre de cada uno.
  const opciones: SelectProps['options'] =
    servidores.length > 1
      ? servidores.map((servidor) => ({ label: servidor, options: opcionesDe(servidor) }))
      : opcionesDe(servidores[0] ?? '');
  const marcar = (vacio: boolean) => (intento && vacio ? 'error' : undefined);

  return (
    <Modal
      open={abierto}
      centered
      title="Nueva persona"
      okText="Guardar"
      cancelText="Cancelar"
      confirmLoading={ocupado}
      onOk={() => void guardar()}
      onCancel={alCerrar}
      maskClosable={false}
      destroyOnHidden
    >
      <div className="modal-form">
        <label>
          <span>Usuario de Esculapio</span>
          <Input
            autoFocus
            autoComplete="off"
            status={marcar(!form.usuario.trim())}
            maxLength={80}
            value={form.usuario}
            onChange={(evento) => setForm({ ...form, usuario: evento.target.value })}
          />
        </label>
        <label>
          <span>Nombres</span>
          <Input
            status={marcar(!form.nombres.trim())}
            maxLength={80}
            value={form.nombres}
            onChange={(evento) => setForm({ ...form, nombres: evento.target.value })}
          />
        </label>
        <label>
          <span>Apellidos</span>
          <Input
            status={marcar(!form.apellidos.trim())}
            maxLength={80}
            value={form.apellidos}
            onChange={(evento) => setForm({ ...form, apellidos: evento.target.value })}
          />
        </label>
        <CamposRolPersona
          roles={roles}
          rol={form.rol}
          niveles={form.niveles}
          alCambiar={(cambio) => setForm({ ...form, ...cambio })}
        />
        <label>
          <span>Empresas</span>
          <Select
            mode="multiple"
            showSearch
            optionFilterProp="label"
            placeholder="Elige al menos una"
            status={marcar(form.empresas.length === 0)}
            value={form.empresas}
            onChange={(valores: string[]) => setForm({ ...form, empresas: valores })}
            options={opciones}
            notFoundContent="Sin empresas"
          />
        </label>
        {error && <p className="modal-nombre-error">{error}</p>}
      </div>
    </Modal>
  );
}
