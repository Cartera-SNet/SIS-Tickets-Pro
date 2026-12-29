import { Button, Input, Select } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { ErrorHttp, api } from '../api/http';
import { Link, useSearchParams } from 'react-router-dom';
import { mostrarAlerta } from '../ui/alerta';
import { useEmpresaActiva } from '../ui/empresa-activa';
import { PantallaVacia } from '../components/PantallaVacia';

type Acta = {
  id: string;
  numero: string;
  version: number;
  estado: string;
  sellada?: boolean;
  plazoRestanteHoras?: number | null;
  ticket: { numero: string } | null;
  orden: { numero: string } | null;
};

const ETIQUETA: Record<string, string> = {
  PENDIENTE_DE_FIRMA: 'Pendiente de firma',
  CERRADO_CON_ACTA: 'Cerrado con acta',
  CERRADO_SIN_FIRMA: 'Cerrado sin firma',
  FIRMA_RECHAZADA: 'Firma rechazada',
};

const VISTAS: Record<string, string> = {
  pendientes: 'Actas pendientes',
  'por-firmar': 'Actas por firmar',
  rechazadas: 'Firmas rechazadas por corregir',
};

function claseActa(estado: string): string {
  if (estado === 'CERRADO_CON_ACTA') return 'chip chip-ok';
  if (estado === 'PENDIENTE_DE_FIRMA') return 'chip chip-aviso';
  if (estado === 'FIRMA_RECHAZADA') return 'chip chip-peligro';
  return 'chip';
}

export function ActasPage() {
  const { sedeId: sedeActiva } = useEmpresaActiva();
  const [actas, setActas] = useState<Acta[]>([]);
  const [filtro, setFiltro] = useState<string>();
  const [busqueda, setBusqueda] = useState('');
  const [params, setParams] = useSearchParams();
  const verParam = params.get('ver');
  const ver = verParam && Object.hasOwn(VISTAS, verParam) ? verParam : null;

  function cargar(texto = busqueda) {
    const consulta = new URLSearchParams();
    const q = texto.trim();
    if (q) consulta.set('q', q);
    if (sedeActiva) consulta.set('sede', sedeActiva);
    if (ver) consulta.set('ver', ver);
    const qs = consulta.toString();
    api<Acta[]>(`/api/actas${qs ? `?${qs}` : ''}`)
      .then(setActas)
      .catch((error: unknown) => {
        void mostrarAlerta(error instanceof ErrorHttp ? error.message : 'No se cargaron las actas.', 'error');
      });
  }

  useEffect(() => {
    cargar();
  }, [sedeActiva, ver]);

  const visibles = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return actas.filter((acta) => {
      if (filtro && acta.estado !== filtro) return false;
      if (!q) return true;
      return (
        acta.numero.toLowerCase().includes(q) ||
        (acta.ticket?.numero ?? '').toLowerCase().includes(q) ||
        (acta.orden?.numero ?? '').toLowerCase().includes(q)
      );
    });
  }, [actas, filtro, busqueda]);

  const firmadas = actas.filter((a) => a.estado === 'CERRADO_CON_ACTA').length;
  const pendientes = actas.filter((a) => a.estado === 'PENDIENTE_DE_FIRMA').length;
  const sinFirma = actas.filter((a) => a.estado === 'CERRADO_SIN_FIRMA').length;
  const rechazadas = actas.filter((a) => a.estado === 'FIRMA_RECHAZADA').length;

  return (
    <section>
      <div className="pagina-cabecera">
        <div>
          <h1>Actas de cierre</h1>
          <p>Las actas se generan desde cada ticket N2 o N3, o al terminar un mantenimiento preventivo.</p>
        </div>
      </div>

      {ver && (
        <div className="filtros-rapidos" role="group" aria-label="Vista">
          <button type="button" className="filtro-chip" onClick={() => setParams({})}>
            Todas
          </button>
          <button type="button" className="filtro-chip filtro-chip-activo" aria-pressed>
            {VISTAS[ver]}
            <span className="filtro-chip-numero">{actas.length}</span>
          </button>
        </div>
      )}

      <div className="kpis kpis-cuatro">
        <article className="kpi verde">
          <span>Firmadas</span>
          <strong>{firmadas}</strong>
        </article>
        <article className="kpi ambar">
          <span>Pendientes de firma</span>
          <strong>{pendientes}</strong>
        </article>
        <article className="kpi">
          <span>Cerradas sin firma</span>
          <strong>{sinFirma}</strong>
        </article>
        <article className="kpi" style={{ borderLeftColor: 'var(--danger)' }}>
          <span>Rechazadas</span>
          <strong>{rechazadas}</strong>
        </article>
      </div>

      <div className="filtros-fila">
        <Input
          allowClear
          placeholder="Buscar por acta (AC-…) o ticket (MA-…)"
          style={{ maxWidth: 320 }}
          value={busqueda}
          onChange={(evento) => setBusqueda(evento.target.value)}
          onPressEnter={() => cargar(busqueda)}
        />
        <Select
          allowClear
          placeholder="Estado"
          style={{ width: 220 }}
          value={filtro}
          onChange={setFiltro}
          options={Object.entries(ETIQUETA).map(([value, label]) => ({ value, label }))}
        />
        <Button type="primary" onClick={() => cargar(busqueda)}>
          Buscar
        </Button>
      </div>

      <article className="tabla-caja" style={{ marginBottom: 16 }}>
        <table className="tabla-sis">
          <thead>
            <tr>
              <th>Acta</th>
              <th>Origen</th>
              <th>Estado</th>
              <th>Plazo</th>
              <th>PDF</th>
            </tr>
          </thead>
          <tbody>
            {visibles.map((acta) => (
              <tr key={acta.id}>
                <td>
                  <Link to={`/actas/${acta.id}`}>{acta.numero}</Link>
                  <span style={{ color: 'var(--text-muted)' }}> · v{acta.version}</span>
                </td>
                <td>{acta.ticket?.numero ?? acta.orden?.numero ?? '—'}</td>
                <td>
                  <span className={claseActa(acta.estado)}>{ETIQUETA[acta.estado] ?? acta.estado}</span>
                </td>
                <td>
                  {acta.estado === 'PENDIENTE_DE_FIRMA'
                    ? `${acta.plazoRestanteHoras ?? '—'} h`
                    : acta.estado === 'CERRADO_SIN_FIRMA'
                      ? 'Vencido'
                      : '—'}
                </td>
                <td>{acta.sellada ? 'Sellado' : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {visibles.length === 0 && <PantallaVacia titulo="No hay actas con este filtro." />}
      </article>

    </section>
  );
}
