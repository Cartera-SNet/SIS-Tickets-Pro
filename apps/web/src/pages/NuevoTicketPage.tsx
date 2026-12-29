import { PaperClipOutlined } from '@ant-design/icons';
import { Button, Form, Input, Select } from 'antd';
import { useEffect, useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { subirEvidenciaBase64 } from '../api/evidencias';
import { ErrorHttp, type Sesion, api } from '../api/http';
import { capturarEquipoLocal } from '../lib/capturar-equipo';
import { useAlerta } from '../ui/alerta';
import { enMayusculas } from '../ui/asis';
import { useAvisarEnVista } from '../ui/avisar';
import { ListaArchivosElegidos, MAX_ARCHIVOS, ZonaArchivos } from '../ui/ZonaArchivos';
import { etiquetaEmpresa, etiquetaEmpresaConSede } from '../ui/empresa';
import { LISTA_EMPRESAS, empresasPorServidor } from '../ui/empresas-por-servidor';
import { IMPACTOS, datosDeImpacto, type Impacto } from '../ui/impacto';

type EmpresaCrear = {
  clave: string;
  sedeId: string;
  nombre: string;
  servidor: string | null;
  cod: string | null;
  codigoEsculapio?: string | null;
  sedeComercial?: string | null;
  porDefecto: boolean;
};

type Area = { id: string; nombre: string; sede?: { id: string; nombre: string } | null };

export function NuevoTicketPage() {
  const sesion = useOutletContext<Sesion | null>();
  const navigate = useNavigate();
  const [form] = Form.useForm();
  const avisarEnVista = useAvisarEnVista();
  const [areas, setAreas] = useState<Area[]>([]);
  const [evidencias, setEvidencias] = useState<File[]>([]);
  const alertar = useAlerta();
  const [enviando, setEnviando] = useState(false);
  // Empresas para las que puede abrir el ticket. Si solo tiene una, no se le pregunta.
  const [empresas, setEmpresas] = useState<EmpresaCrear[]>([]);
  const claveElegida = Form.useWatch('empresaClave', form) as string | undefined;
  const unica = empresas.length === 1 ? empresas[0] : undefined;
  const empresaParaAreas = unica ?? empresas.find((fila) => fila.clave === claveElegida);
  const sedeParaAreas = empresaParaAreas?.sedeId || sesion?.sedeId || '';
  const servidorParaAreas = empresaParaAreas?.cod ? (empresaParaAreas.servidor ?? '') : '';
  const codParaAreas = empresaParaAreas?.cod ?? '';

  useEffect(() => {
    api<EmpresaCrear[]>('/api/tickets/empresas-para-crear')
      .then((lista) => {
        setEmpresas(lista);
        if (lista.length > 1)
          form.setFieldValue('empresaClave', (lista.find((fila) => fila.porDefecto) ?? lista[0])?.clave);
      })
      .catch(() => setEmpresas([]));
  }, [form]);

  useEffect(() => {
    const consulta = new URLSearchParams();
    if (sedeParaAreas) consulta.set('sedeId', sedeParaAreas);
    // Con la sede de Esculapio salen también las áreas propias de esa sede.
    if (servidorParaAreas && codParaAreas) {
      consulta.set('servidor', servidorParaAreas);
      consulta.set('cod', codParaAreas);
    }
    const qs = consulta.size ? `?${consulta.toString()}` : '';
    form.setFieldValue('areaId', undefined);
    api<Area[]>(`/api/catalogos/areas${qs}`)
      .then(setAreas)
      .catch((error: unknown) => alertar(error instanceof ErrorHttp ? error.message : 'No se cargaron las áreas.'));
  }, [sedeParaAreas, servidorParaAreas, codParaAreas, alertar, form]);

  async function enviar(valores: {
    titulo: string;
    descripcion: string;
    areaId?: string;
    empresaClave?: string;
    impacto?: Impacto;
  }) {
    setEnviando(true);
    try {
      const empresa = empresas.length > 1 ? empresas.find((fila) => fila.clave === valores.empresaClave) : undefined;
      // Captura silenciosa para el equipo de soporte (N2/N3); el solicitante no diligencia estos datos.
      const local = await capturarEquipoLocal();
      const creado = await api<{ id: string; numero: string; prioridad: string }>('/api/tickets', {
        method: 'POST',
        body: {
          descripcion: valores.descripcion,
          areaId: valores.areaId || undefined,
          sedeId: empresa && !empresa.cod ? empresa.sedeId : undefined,
          empresaServidor: empresa?.cod ? (empresa.servidor ?? undefined) : undefined,
          empresaCod: empresa?.cod ?? undefined,
          equipoNombre: local?.nombre || undefined,
          equipoSerial: local?.serial || undefined,
          titulo: valores.titulo.trim(),
          ...datosDeImpacto(valores.impacto),
        },
      });
      // Cuando termina de subir las fotos, ASIS lee la solicitud (así también ve las imágenes).
      const llamarAsis = () =>
        sesion?.rol === 'SOLICITANTE'
          ? api(`/api/tickets/${creado.id}/asis/iniciar`, { method: 'POST' }).catch(() => undefined)
          : Promise.resolve(undefined);
      for (const archivo of evidencias) {
        try {
          await subirEvidenciaBase64(creado.id, archivo);
        } catch (error) {
          alertar(
            error instanceof ErrorHttp
              ? `${error.message} El caso ${creado.numero} quedó creado; completa las evidencias en el detalle.`
              : `El caso ${creado.numero} se creó, pero no se pudo subir ${archivo.name}. Súbelo en Evidencias.`,
          );
          await llamarAsis();
          navigate(`/tickets/${creado.id}?tab=hilo`);
          return;
        }
      }
      await llamarAsis();
      navigate(`/tickets/${creado.id}?tab=hilo`);
    } catch (error) {
      alertar(error instanceof ErrorHttp ? error.message : 'No se pudo crear el caso.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <section>
      <div className="pagina-cabecera">
        <div>
          <h1>Nuevo ticket</h1>
          <p>
            Ponle un título, cuéntanos qué pasa y elige tu área.
            {sesion?.sedeNombre && empresas.length < 2 ? (
              <>
                {' '}
                Sede capturada: <strong>{unica ? etiquetaEmpresaConSede(unica) : etiquetaEmpresa(sesion)}</strong>.
              </>
            ) : null}
          </p>
        </div>
      </div>
      <Form
        className="panel-tarjeta"
        layout="vertical"
        form={form}
        onFinish={(valores) => void enviar(valores)}
        onFinishFailed={() => avisarEnVista('Completa los campos obligatorios del formulario.')}
      >
        {empresas.length > 1 && (
          <Form.Item name="empresaClave" label="Empresa" rules={[{ required: true, message: 'Elige la empresa' }]}>
            <Select
              {...LISTA_EMPRESAS}
              placeholder="Elige la empresa"
              options={empresasPorServidor(
                empresas.map((fila) => ({
                  value: fila.clave,
                  servidor: fila.servidor,
                  cod: fila.codigoEsculapio ?? fila.cod,
                  nombre: fila.nombre,
                  sede: fila.sedeComercial,
                })),
              )}
            />
          </Form.Item>
        )}

        <Form.Item
          name="titulo"
          label="Título"
          normalize={(valor: string | undefined) => enMayusculas(valor ?? '')}
          rules={[
            { required: true, whitespace: true, message: 'Escribe un título corto' },
            { min: 4, message: 'Escribe un título corto' },
          ]}
        >
          <Input maxLength={60} placeholder="Título corto del problema" className="campo-mayusculas" />
        </Form.Item>

        <Form.Item
          name="descripcion"
          label="Qué está pasando"
          rules={[{ required: true, min: 8, message: 'Cuéntanos un poco más' }]}
        >
          <Input.TextArea rows={3} placeholder="Describe el problema o la solicitud…" />
        </Form.Item>

        <Form.Item
          name="impacto"
          label="¿Cómo te afecta?"
          rules={[{ required: true, message: 'Elige cómo te afecta' }]}
        >
          <Select
            placeholder="Elige una opción"
            options={IMPACTOS.map(({ value, label }) => ({ value, label }))}
          />
        </Form.Item>

        <Form.Item name="areaId" label="Área (opcional)">
          <Select
            allowClear
            disabled={areas.length === 0}
            options={areas.map((item) => ({ value: item.id, label: item.nombre }))}
            placeholder={areas.length > 0 ? 'Elige tu área' : 'Esta empresa no tiene áreas'}
            notFoundContent={null}
          />
        </Form.Item>

        <div className="evidencias-alta">
          <div className="campo-titulo">
            <PaperClipOutlined />
            <strong>Adjuntar evidencias</strong>
            <span className="etiqueta-opcional">Opcional</span>
          </div>
          <ZonaArchivos
            ocupado={enviando}
            cupo={MAX_ARCHIVOS - evidencias.length}
            alElegir={(nuevos) => setEvidencias((actual) => [...actual, ...nuevos].slice(0, MAX_ARCHIVOS))}
          />
          <ListaArchivosElegidos
            archivos={evidencias}
            alQuitar={(indice) => setEvidencias((actual) => actual.filter((_, i) => i !== indice))}
          />
        </div>

        <Button type="primary" htmlType="submit" loading={enviando} block>
          Enviar caso
        </Button>
      </Form>
    </section>
  );
}
