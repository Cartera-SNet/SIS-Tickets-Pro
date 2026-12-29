import { Button, Input, InputNumber, Modal, Select } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router-dom';
import { ESTADO_ACTA } from '../ui/acta';
import { useCancelarTickets } from '../components/CancelarTicketsModal';
import { EquipoDelTicket } from '../components/EquipoDelTicket';
import { consultarEvidenciaBase64, descargarEvidenciaBase64, subirEvidenciaBase64 } from '../api/evidencias';
import { ErrorHttp, type Sesion, api } from '../api/http';
import { useAlerta } from '../ui/alerta';
import { useTiempoReal } from '../api/tiempo-real';
import { quienAtiende } from '../ui/asis';
import { claseAns, claseEstado, claseNivel, restanteAns } from '../ui/etiquetas';
import { detalleEventoTrazabilidad, etiquetaEventoTrazabilidad } from '../ui/trazabilidad';
import { useAvisarEnVista } from '../ui/avisar';
import { useToasts } from '../ui/Toasts';
import { ZonaArchivos } from '../ui/ZonaArchivos';
import { Cargando, CargandoOError } from '../ui/Cargando';
import { type EmpresaOpcion, etiquetaEmpresa, useElegirEmpresa } from '../components/EmpresaAsignarModal';
import {
  type ActaDelTicket,
  type Gestion,
  accionDeActa,
  estaCerrado,
  estaEnAtencion,
  gestionesPosibles,
  pasosDeGestion,
  tecnicosValidos,
} from '../ui/gestion-ticket';

type Tecnico = {
  id: string;
  nombre: string;
  niveles: string[];
  empresas?: EmpresaOpcion[];
  externa?: boolean;
  sedeId?: string | null;
};

type Adjunto = {
  id: string;
  nombre: string;
  tamano: number;
  mime?: string;
  subidoPorId?: string | null;
};

type Mensaje = {
  id: string;
  canal: string;
  autorTipo: string;
  autorId?: string | null;
  autor: string;
  contenido: string;
  fecha: string;
  adjuntoId?: string | null;
  adjunto?: Adjunto | null;
};

type Detalle = {
  id: string;
  numero: string;
  titulo: string;
  descripcion: string;
  estado: string;
  estadoNombre: string;
  nivel: string;
  canal?: string;
  porVencer: boolean;
  fechaCreacion?: string;
  fechaObjetivoSolucion: string | null;
  fechaResolucion?: string | null;
  fechaCierre?: string | null;
  solucionAplicada: string | null;
  motivoCancelacion?: string | null;
  solicitante: { id: string; nombre: string };
  prioridad: { nombre: string; codigo?: string } | null;
  sedeId?: string | null;
  sede: { nombre: string; codigoEsculapio?: string | null } | null;
  empresaAtencionServidor?: string | null;
  empresaAtencionCod?: string | null;
  empresaAtencionNombre?: string | null;
  empresaCod?: string | null;
  empresaNombre?: string | null;
  ubicacion: { nombre: string; piso?: string | null } | null;
  categoria?: { nombre: string } | null;
  subcategoria?: { nombre: string } | null;
  equipo?: { id?: string; tipo?: string; placa?: string | null; nombre?: string | null; serial?: string | null } | null;
  equipoNombre?: string | null;
  equipoSerial?: string | null;
  responsable?: { id?: string; nombre: string } | null;
  asisEstado?: string | null;
  asisIniciadoEn?: string | null;
  mensajes: Mensaje[];
  adjuntos: Adjunto[];
  historial: { id: string; tipo: string; fecha: string; datosNuevos: unknown }[];
  acta?: ActaDelTicket | null;
};

function esImagenArchivo(adjunto: Pick<Adjunto, 'nombre' | 'mime'>) {
  return Boolean(adjunto.mime?.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(adjunto.nombre));
}

function esPdfArchivo(adjunto: Pick<Adjunto, 'nombre' | 'mime'>) {
  return Boolean(adjunto.mime === 'application/pdf' || /\.pdf$/i.test(adjunto.nombre));
}

export function TicketDetallePage() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const sesion = useOutletContext<Sesion | null>();
  const { mostrar } = useToasts();
  const avisarEnVista = useAvisarEnVista();
  const { on, unirseTicket, salirTicket, marcarChatEnFoco, socket } = useTiempoReal();
  const [ticket, setTicket] = useState<Detalle | null>(null);
  const alertar = useAlerta();
  const [errorCarga, setErrorCarga] = useState('');
  const [texto, setTexto] = useState('');
  const [archivoRespuesta, setArchivoRespuesta] = useState<File | null>(null);
  const [previewAdjunto, setPreviewAdjunto] = useState('');
  const [enviandoChat, setEnviandoChat] = useState(false);
  const [calificacion, setCalificacion] = useState<number>(5);
  const [comentarioRechazo, setComentarioRechazo] = useState('');
  const [tecnicos, setTecnicos] = useState<Tecnico[]>([]);
  const { elegir: elegirEmpresa, ventana: ventanaEmpresa } = useElegirEmpresa();
  const { pedirCancelar, ventana: ventanaCancelar } = useCancelarTickets(() => cargar());
  const hiloRef = useRef<HTMLDivElement | null>(null);
  const actaRef = useRef<HTMLElement | null>(null);
  const pestanaRef = useRef<'info' | 'hilo' | 'evidencias' | 'seguimiento'>('info');
  const [escribiendo, setEscribiendo] = useState(false);
  const [pestana, setPestana] = useState<'info' | 'hilo' | 'evidencias' | 'seguimiento'>(() =>
    params.get('tab') === 'hilo' || params.get('tab') === 'conversacion' ? 'hilo' : 'info',
  );
  const [linea, setLinea] = useState<{ fecha: string; tipo: string; quien: string; detalle: unknown }[]>([]);
  const [visor, setVisor] = useState<Adjunto | null>(null);
  const [urlVisor, setUrlVisor] = useState('');
  const [errorVisor, setErrorVisor] = useState('');
  const [miniaturas, setMiniaturas] = useState<Record<string, string>>({});
  const [fallosMiniatura, setFallosMiniatura] = useState<Record<string, string>>({});
  const miniaturasPedidas = useRef<Set<string>>(new Set());
  const [escalaNivel, setEscalaNivel] = useState('N2');
  const [escalaObservacion, setEscalaObservacion] = useState('');
  const [escalaResponsable, setEscalaResponsable] = useState('');
  const [actaDiagnostico, setActaDiagnostico] = useState('');
  const [actaActividades, setActaActividades] = useState('');
  const [actaEstadoFinal, setActaEstadoFinal] = useState('Operativo');
  const [actaRepuestos, setActaRepuestos] = useState('');
  const [generandoActa, setGenerandoActa] = useState(false);
  const [asignarResponsableId, setAsignarResponsableId] = useState('');
  const [gestionEstado, setGestionEstado] = useState<Gestion>('VALIDACION');
  const [gestionObservacion, setGestionObservacion] = useState('');
  const [guardandoGestion, setGuardandoGestion] = useState(false);
  const [arrastrando, setArrastrando] = useState(false);
  const [asisPensando, setAsisPensando] = useState(false);
  const [confirmaResuelto, setConfirmaResuelto] = useState(false);
  const [enviandoAsis, setEnviandoAsis] = useState(false);
  const asisArrancado = useRef(false);
  pestanaRef.current = pestana;

  function cargar() {
    api<Detalle>(`/api/tickets/${id}`)
      .then((detalle) => {
        setTicket(detalle);
        const anterior = detalle.acta?.trabajo;
        if (!actaDiagnostico) {
          setActaDiagnostico(anterior?.diagnostico || detalle.descripcion);
          if (anterior?.estadoFinal) setActaEstadoFinal(anterior.estadoFinal);
          if (anterior?.repuestos) setActaRepuestos(anterior.repuestos);
        }
        const actividades = anterior?.actividades || detalle.solucionAplicada;
        if (!actaActividades && actividades) {
          setActaActividades(actividades);
        }
      })
      .catch((error: unknown) => {
        const mensaje = error instanceof ErrorHttp ? error.message : 'No se encontró el caso.';
        setErrorCarga(mensaje);
        alertar(mensaje, 'error');
      });
  }

  useEffect(() => {
    if (params.get('tab') === 'hilo' || params.get('tab') === 'conversacion') {
      setPestana('hilo');
    }
  }, [params]);

  useEffect(() => {
    cargar();
    if (sesion?.permisos.includes('tickets.escalar') || sesion?.permisos.includes('tickets.asignar')) {
      api<{ tecnicos: Tecnico[] }>('/api/tickets/asignacion/carga')
        .then((cuerpo) => setTecnicos(cuerpo.tecnicos))
        .catch(() => setTecnicos([]));
    }
  }, [id]);

  useEffect(() => {
    if (!id) {
      return;
    }
    unirseTicket(id);
    const offEscribiendo = on('escribiendo', ((payload: { ticketId?: string }) => {
      if (payload?.ticketId && payload.ticketId !== id) {
        return;
      }
      setEscribiendo(true);
      window.setTimeout(() => setEscribiendo(false), 2000);
    }) as (...args: never[]) => void);
    const offMensaje = on('ticket:mensaje', ((mensaje: Mensaje & { ticketId?: string; fecha?: string | Date }) => {
      if (mensaje.ticketId && mensaje.ticketId !== id) {
        return;
      }
      const normalizado: Mensaje = {
        ...mensaje,
        fecha: typeof mensaje.fecha === 'string' ? mensaje.fecha : new Date(mensaje.fecha ?? Date.now()).toISOString(),
      };
      setTicket((actual) => {
        if (!actual) {
          return actual;
        }
        if (actual.mensajes.some((item) => item.id === normalizado.id)) {
          return actual;
        }
        return { ...actual, mensajes: [...actual.mensajes, normalizado] };
      });
      if (normalizado.autorTipo === 'AGENTE_IA') {
        setAsisPensando(false);
      }
      if (normalizado.adjunto) {
        miniaturasPedidas.current.delete(normalizado.adjunto.id);
      }
      // Si no está en la pestaña Conversación, avisar con toast (AppLayout también lo hace si el chat no está en foco).
      if (pestanaRef.current !== 'hilo') {
        setPestana('hilo');
      }
    }) as (...args: never[]) => void);
    const offAdjunto = on('ticket:adjunto', ((
      evento: Adjunto & { ticketId?: string; accion: 'agregado' | 'eliminado' },
    ) => {
      if (evento.ticketId && evento.ticketId !== id) {
        return;
      }
      setTicket((actual) => {
        if (!actual) {
          return actual;
        }
        if (evento.accion === 'eliminado') {
          return { ...actual, adjuntos: actual.adjuntos.filter((item) => item.id !== evento.id) };
        }
        if (actual.adjuntos.some((item) => item.id === evento.id)) {
          return actual;
        }
        return {
          ...actual,
          adjuntos: [
            ...actual.adjuntos,
            {
              id: evento.id,
              nombre: evento.nombre,
              tamano: evento.tamano,
              mime: evento.mime,
              subidoPorId: evento.subidoPorId,
            },
          ],
        };
      });
    }) as (...args: never[]) => void);
    const offEstado = on('ticket:estado', ((evento: {
      ticketId?: string;
      estado?: string;
      estadoNombre?: string;
      nivel?: string;
      asisEstado?: string | null;
      responsableId?: string | null;
      responsableNombre?: string | null;
    }) => {
      if (evento.ticketId && evento.ticketId !== id) {
        return;
      }
      setTicket((actual) => {
        if (!actual) {
          return actual;
        }
        return {
          ...actual,
          estado: evento.estado ?? actual.estado,
          estadoNombre: evento.estadoNombre ?? actual.estadoNombre,
          nivel: evento.nivel ?? actual.nivel,
          asisEstado: evento.asisEstado === undefined ? actual.asisEstado : evento.asisEstado,
          responsable:
            evento.responsableNombre === undefined
              ? actual.responsable
              : evento.responsableNombre
                ? { id: evento.responsableId ?? undefined, nombre: evento.responsableNombre }
                : null,
        };
      });
      // El acta cambia junto con estos estados: se vuelve a leer.
      if (['PENDIENTE_DE_FIRMA', 'FIRMA_RECHAZADA', 'CERRADO_CON_ACTA', 'CERRADO_SIN_FIRMA', 'EN_SITIO'].includes(evento.estado ?? '')) {
        api<Detalle>(`/api/tickets/${id}`)
          .then((detalle) => setTicket((actual) => (actual ? { ...actual, acta: detalle.acta } : actual)))
          .catch(() => undefined);
      }
    }) as (...args: never[]) => void);
    return () => {
      offEscribiendo();
      offMensaje();
      offAdjunto();
      offEstado();
      salirTicket(id);
      marcarChatEnFoco(null);
    };
  }, [id, on, unirseTicket, salirTicket, marcarChatEnFoco]);

  useEffect(() => {
    if (pestana === 'hilo' && document.visibilityState === 'visible') {
      marcarChatEnFoco(id);
    } else {
      marcarChatEnFoco(null);
    }
    const onVis = () => {
      if (pestanaRef.current === 'hilo' && document.visibilityState === 'visible') {
        marcarChatEnFoco(id);
      } else {
        marcarChatEnFoco(null);
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [pestana, id, marcarChatEnFoco]);

  useEffect(() => {
    if (pestana !== 'seguimiento' && pestana !== 'info') {
      return;
    }
    api<{ linea: { fecha: string; tipo: string; quien: string; detalle: unknown }[] }>(`/api/auditoria/tickets/${id}`)
      .then((cuerpo) => setLinea(cuerpo.linea))
      .catch(() => setLinea([]));
  }, [pestana, id]);

  useEffect(() => {
    const caja = hiloRef.current;
    if (caja) {
      caja.scrollTop = caja.scrollHeight;
    }
  }, [ticket?.mensajes.length, pestana]);

  useEffect(() => {
    let cancelado = false;
    async function abrirVisor() {
      setErrorVisor('');
      setUrlVisor('');
      if (!visor || !ticket) {
        return;
      }
      try {
        const evidencia = await consultarEvidenciaBase64(ticket.id, visor.id);
        if (cancelado) {
          return;
        }
        setUrlVisor(evidencia.dataUrl);
      } catch (error) {
        if (!cancelado) {
          const mensaje = error instanceof ErrorHttp ? error.message : 'No se pudo abrir la evidencia.';
          setErrorVisor(mensaje);
          alertar(mensaje, 'error');
        }
      }
    }
    void abrirVisor();
    return () => {
      cancelado = true;
    };
  }, [visor, ticket?.id]);

  const idsAdjuntos = ticket?.adjuntos.map((item) => item.id).join(',') ?? '';

  useEffect(() => {
    if (!ticket || (pestana !== 'evidencias' && pestana !== 'hilo')) {
      return;
    }
    let cancelado = false;
    const delChat =
      pestana === 'hilo'
        ? ticket.mensajes.map((mensaje) => mensaje.adjunto).filter((adjunto): adjunto is Adjunto => Boolean(adjunto))
        : [];
    const fuente = pestana === 'hilo' ? [...ticket.adjuntos, ...delChat] : ticket.adjuntos;
    const vistos = new Set<string>();
    const pendientes = fuente.filter((adjunto) => {
      if (!esImagenArchivo(adjunto) || miniaturasPedidas.current.has(adjunto.id) || vistos.has(adjunto.id)) {
        return false;
      }
      vistos.add(adjunto.id);
      return true;
    });
    for (const adjunto of pendientes) {
      miniaturasPedidas.current.add(adjunto.id);
    }
    void (async () => {
      for (const adjunto of pendientes) {
        if (cancelado) {
          return;
        }
        try {
          const evidencia = await consultarEvidenciaBase64(ticket.id, adjunto.id);
          if (cancelado) {
            return;
          }
          setMiniaturas((actual) => ({ ...actual, [adjunto.id]: evidencia.dataUrl }));
        } catch (error) {
          if (!cancelado) {
            setFallosMiniatura((actual) => ({
              ...actual,
              [adjunto.id]: error instanceof ErrorHttp ? error.message : 'Archivo no disponible',
            }));
          }
        }
      }
    })();
    return () => {
      cancelado = true;
    };
  }, [idsAdjuntos, pestana, ticket]);

  // Si el caso quedó con ASIS pero no alcanzó a arrancar (por ejemplo, se cerró la página), arranca al abrirlo.
  useEffect(() => {
    if (!ticket || asisArrancado.current) return;
    if (ticket.asisEstado === 'ATENDIENDO' && !ticket.asisIniciadoEn && sesion?.id === ticket.solicitante.id) {
      asisArrancado.current = true;
      setAsisPensando(true);
      void api(`/api/tickets/${ticket.id}/asis/iniciar`, { method: 'POST' }).catch(() => setAsisPensando(false));
    }
  }, [ticket, sesion?.id]);

  useEffect(() => {
    if (!asisPensando) return undefined;
    const espera = window.setTimeout(() => setAsisPensando(false), 60000);
    return () => window.clearTimeout(espera);
  }, [asisPensando]);

  function incorporarMensajeConAdjunto(cuerpo: Adjunto & { mensaje?: Mensaje }) {
    setTicket((actual) => {
      if (!actual) {
        return actual;
      }
      const adjuntos = actual.adjuntos.some((item) => item.id === cuerpo.id)
        ? actual.adjuntos
        : [
            ...actual.adjuntos,
            {
              id: cuerpo.id,
              nombre: cuerpo.nombre,
              tamano: cuerpo.tamano,
              mime: cuerpo.mime,
              subidoPorId: cuerpo.subidoPorId,
            },
          ];
      const mensajes =
        cuerpo.mensaje && !actual.mensajes.some((item) => item.id === cuerpo.mensaje?.id)
          ? [...actual.mensajes, cuerpo.mensaje]
          : actual.mensajes;
      return { ...actual, adjuntos, mensajes };
    });
    miniaturasPedidas.current.delete(cuerpo.id);
  }

  function esMioSolicitante() {
    return Boolean(ticket && sesion?.id === ticket.solicitante.id);
  }

  async function pedirTecnico() {
    setEnviandoAsis(true);
    try {
      await api(`/api/tickets/${id}/asis/pedir-tecnico`, { method: 'POST' });
      setAsisPensando(false);
      cargar();
    } catch (error) {
      alertar(error instanceof ErrorHttp ? error.message : 'No se pudo enviar la solicitud.');
    } finally {
      setEnviandoAsis(false);
    }
  }

  async function marcarResuelto() {
    setEnviandoAsis(true);
    try {
      await api(`/api/tickets/${id}/asis/resuelto`, { method: 'POST' });
      setConfirmaResuelto(false);
      setAsisPensando(false);
      cargar();
    } catch (error) {
      alertar(error instanceof ErrorHttp ? error.message : 'No se pudo cerrar el caso.');
    } finally {
      setEnviandoAsis(false);
    }
  }

  /** Foto pegada (Ctrl+V) o arrastrada: queda lista para enviar en el chat. */
  function recibirArchivosChat(archivos: File[]) {
    const archivo = archivos.find(
      (item) => /^image\/(png|jpe?g|webp)$/.test(item.type) || /\.(pdf|txt)$/i.test(item.name),
    );
    if (!archivo) {
      alertar('Solo se pueden enviar imágenes (PNG, JPG o WEBP), PDF o TXT.');
      return;
    }
    if (archivo.size > 5 * 1024 * 1024) {
      alertar('El archivo pesa más de 5 MB.');
      return;
    }
    if (/^image\//.test(archivo.type) && (!archivo.name || /^image\.\w+$/i.test(archivo.name))) {
      const ahora = new Date();
      const hora = `${String(ahora.getHours()).padStart(2, '0')}${String(ahora.getMinutes()).padStart(2, '0')}`;
      const extension = archivo.type === 'image/jpeg' ? 'jpg' : archivo.type.split('/')[1];
      elegirArchivoChat(new File([archivo], `captura-${hora}.${extension}`, { type: archivo.type }));
      return;
    }
    elegirArchivoChat(archivo);
  }

  async function enviarMensaje() {
    const contenido = texto.trim();
    const archivo = archivoRespuesta;
    if (!contenido && !archivo) {
      return;
    }
    if (enviandoChat) {
      return;
    }
    setEnviandoChat(true);
    if (ticket?.asisEstado === 'ATENDIENDO' && esMioSolicitante()) {
      setAsisPensando(true);
    }
    setTexto('');
    setArchivoRespuesta(null);
    setPreviewAdjunto('');
    try {
      if (archivo) {
        const cuerpo = (await subirEvidenciaBase64(id, archivo, contenido || undefined)) as Adjunto & {
          mensaje?: Mensaje;
        };
        incorporarMensajeConAdjunto(cuerpo);
        return;
      }
      const mensaje = await api<Mensaje>(`/api/tickets/${id}/mensajes`, {
        method: 'POST',
        body: { contenido },
      });
      setTicket((actual) => {
        if (!actual) {
          return actual;
        }
        if (actual.mensajes.some((item) => item.id === mensaje.id)) {
          return actual;
        }
        return { ...actual, mensajes: [...actual.mensajes, mensaje] };
      });
    } catch (error) {
      setTexto(contenido);
      setArchivoRespuesta(archivo);
      alertar(error instanceof ErrorHttp ? error.message : 'No se pudo enviar el mensaje.');
    } finally {
      setEnviandoChat(false);
    }
  }

  function elegirArchivoChat(archivo: File | null) {
    setArchivoRespuesta(archivo);
    setPreviewAdjunto((previa) => {
      if (previa) {
        URL.revokeObjectURL(previa);
      }
      return '';
    });
    if (archivo && archivo.type.startsWith('image/')) {
      setPreviewAdjunto(URL.createObjectURL(archivo));
    }
  }

  const [subiendoEvidencias, setSubiendoEvidencias] = useState(false);

  async function subirEvidenciaSolicitante(archivo: File) {
    try {
      const cuerpo = (await subirEvidenciaBase64(id, archivo)) as Adjunto & { mensaje?: Mensaje };
      incorporarMensajeConAdjunto(cuerpo);
    } catch (error) {
      alertar(error instanceof ErrorHttp ? error.message : 'No se pudo adjuntar.');
    }
  }

  async function eliminarEvidencia(adjuntoId: string) {
    try {
      await api(`/api/tickets/${id}/adjuntos/${adjuntoId}`, { method: 'DELETE' });
      setTicket((actual) =>
        actual ? { ...actual, adjuntos: actual.adjuntos.filter((item) => item.id !== adjuntoId) } : actual,
      );
      if (visor?.id === adjuntoId) {
        setVisor(null);
      }
    } catch (error) {
      alertar(error instanceof ErrorHttp ? error.message : 'No se pudo eliminar la evidencia.');
    }
  }

  async function confirmar(acepta: boolean) {
    try {
      if (!acepta && comentarioRechazo.trim().length < 4) {
        avisarEnVista('Indica por qué la solicitud aún no está solucionada.', 'comentario-rechazo');
        return;
      }
      const resultado = await api<{ estado?: string }>(`/api/tickets/${id}/confirmacion`, {
        method: 'POST',
        body: {
          confirmar: acepta,
          calificacion: acepta ? calificacion : undefined,
          comentario: acepta ? undefined : comentarioRechazo.trim(),
        },
      });
      setComentarioRechazo('');
      if (resultado?.estado === 'PENDIENTE_DE_FIRMA') {
        mostrar({ titulo: 'Falta tu firma', cuerpo: 'El caso se cierra cuando firmes el acta.' });
      } else if (acepta) {
        navigate('/');
        return;
      }
      cargar();
    } catch (error) {
      avisarEnVista(error instanceof ErrorHttp ? error.message : 'No se pudo confirmar.');
    }
  }

  async function asignarResponsable(directo?: string) {
    const responsableId = directo || asignarResponsableId;
    if (!responsableId) {
      avisarEnVista('Elige el técnico responsable.', 'asignar-responsable');
      return;
    }
    const tecnico = tecnicos.find((fila) => fila.id === responsableId);
    const empresa = await elegirEmpresa({
      ticket: ticket?.numero ?? 'este ticket',
      tecnico: tecnico?.nombre ?? 'El técnico',
      empresas: tecnico?.empresas ?? [],
      sugerida: ticket?.empresaCod ?? ticket?.sede?.codigoEsculapio ?? null,
    });
    if (!empresa) return;
    try {
      await api(`/api/tickets/${id}/asignar`, {
        method: 'POST',
        body: { responsableId, ...empresa },
      });
      setAsignarResponsableId('');
      avisarEnVista(
        directo
          ? 'Tomaste el caso. El solicitante recibe una alerta.'
          : 'Ticket asignado. El solicitante recibe una alerta.',
      );
      cargar();
    } catch (error) {
      avisarEnVista(error instanceof ErrorHttp ? error.message : 'No se pudo asignar.');
    }
  }

  async function guardarGestionSolucion() {
    const origen = ticket?.estado;
    if (!origen) {
      return;
    }
    const pasos = pasosDeGestion(origen, gestionEstado);
    const destino = pasos.at(-1);
    if (!destino) {
      avisarEnVista('Ese cambio no está disponible para este ticket.');
      return;
    }
    const observacion = gestionObservacion.trim();
    setGuardandoGestion(true);
    try {
      for (const paso of pasos.slice(0, -1)) {
        await api(`/api/tickets/${id}/estado`, { method: 'POST', body: { estado: paso } });
      }
      await api(`/api/tickets/${id}/estado`, {
        method: 'POST',
        body: {
          estado: destino,
          solucionAplicada:
            destino === 'VALIDACION' ? observacion || 'Gestión registrada por el técnico.' : observacion || undefined,
        },
      });
      if (observacion) {
        setActaActividades(observacion);
      }
      avisarEnVista(
        destino === 'VALIDACION'
          ? 'Caso en validación. Si el solicitante no tiene inconvenientes, se cierra en 24 horas.'
          : 'El ticket quedó en atención.',
      );
      setGestionObservacion('');
      cargar();
    } catch (error) {
      avisarEnVista(error instanceof ErrorHttp ? error.message : 'No se pudo registrar la gestión.');
      cargar();
    } finally {
      setGuardandoGestion(false);
    }
  }

  async function registrarEscala(nivelDestino: string, responsableId: string) {
    if (!responsableId) {
      avisarEnVista('Asigna un técnico para escalar.', 'escala-responsable');
      return;
    }
    const observacion = escalaObservacion.trim();
    const tecnicoEscala = tecnicos.find((fila) => fila.id === responsableId);
    const empresaEscala = await elegirEmpresa({
      ticket: ticket?.numero ?? 'este ticket',
      tecnico: tecnicoEscala?.nombre ?? 'El técnico',
      empresas: tecnicoEscala?.empresas ?? [],
      sugerida: ticket?.empresaCod ?? ticket?.sede?.codigoEsculapio ?? null,
    });
    if (!empresaEscala) return;
    try {
      await api(`/api/tickets/${id}/escalar`, {
        method: 'POST',
        body: {
          nivelDestino,
          observacion: observacion || undefined,
          responsableId,
          ...empresaEscala,
        },
      });
      setEscalaObservacion('');
      if (observacion) {
        setActaDiagnostico((actual) => actual || observacion);
      }
      cargar();
    } catch (error) {
      avisarEnVista(error instanceof ErrorHttp ? error.message : 'No se pudo escalar.');
    }
  }

  async function generarActaDesdeSeguimiento() {
    if (!ticket) {
      return;
    }
    const diagnostico = (actaDiagnostico || escalaObservacion || ticket.descripcion).trim().slice(0, 2000);
    const actividades = (actaActividades || ticket.solucionAplicada || '').trim().slice(0, 2000);
    if (diagnostico.length < 4 || actividades.length < 4) {
      const ancla = diagnostico.length < 4 ? 'acta-diagnostico' : 'acta-acciones';
      setPestana('info');
      window.setTimeout(() => {
        avisarEnVista('Completa motivo/diagnóstico y acciones realizadas antes de generar el acta.', ancla);
      }, 40);
      return;
    }
    setGenerandoActa(true);
    try {
      const acta = await api<{ id: string; numero: string }>('/api/actas', {
        method: 'POST',
        body: {
          ticketId: ticket.id,
          diagnostico,
          actividades,
          repuestos: actaRepuestos.trim() || undefined,
          estadoFinal: actaEstadoFinal.trim() || 'Operativo',
          observaciones: `Evidencias: ${ticket.adjuntos.map((item) => item.nombre).join(', ') || 'ninguna'}`.slice(
            0,
            2000,
          ),
          nuevaVersion: ticket.acta ? true : undefined,
        },
      });
      mostrar({
        titulo: `Acta ${acta.numero} generada`,
        cuerpo: `Ticket ${ticket.numero}`,
        href: `/actas/${acta.id}`,
      });
      navigate(`/actas/${acta.id}`);
    } catch (error) {
      avisarEnVista(error instanceof ErrorHttp ? error.message : 'No se pudo generar el acta.', 'acta-formulario');
    } finally {
      setGenerandoActa(false);
    }
  }

  if (!ticket) {
    return <CargandoOError error={errorCarga} texto="Cargando el caso…" />;
  }

  const ticketId = ticket.id;
  // Copia ya validada: dentro de funciones internas TypeScript pierde la comprobación de nulo.
  const ticketActual: Detalle = ticket;
  const esMio = sesion?.id === ticket.solicitante.id;
  const esEquipo = sesion?.rol === 'TECNICO' || sesion?.rol === 'ADMINISTRADOR';
  const esTecnico = esEquipo || Boolean(sesion?.permisos?.includes('tickets.ver_sede'));
  const puedeAdjuntarRespuesta = esEquipo || Boolean(sesion?.permisos?.includes('tickets.resolver'));
  const nivelesSesion = sesion?.niveles ?? [];
  const puedeVerDatosGenerales =
    sesion?.rol === 'ADMINISTRADOR' || nivelesSesion.includes('N2') || nivelesSesion.includes('N3');
  const puedeEscalar =
    Boolean(sesion?.permisos.includes('tickets.escalar')) && ticket.nivel !== 'N3' && estaEnAtencion(ticket.estado);
  const gestiones = gestionesPosibles(ticket.estado);
  const puedeAsignar =
    Boolean(sesion?.permisos.includes('tickets.asignar')) &&
    !estaCerrado(ticket.estado) &&
    (estaEnAtencion(ticket.estado) || !ticket.responsable);
  const puedeCancelar = Boolean(sesion?.permisos.includes('tickets.cancelar')) && estaEnAtencion(ticket.estado);
  const puedeEnlazarEquipo =
    Boolean(sesion?.permisos.includes('tickets.resolver')) &&
    !estaCerrado(ticket.estado) &&
    ticket.estado !== 'PENDIENTE_DE_FIRMA';
  const accionActa = accionDeActa(sesion, ticket);
  const acta = ticket.acta ?? null;
  const verActa = Boolean(acta) && esEquipo;
  const nombreEquipo = ticket.equipoNombre || ticket.equipo?.placa || ticket.equipo?.nombre || '';
  const serialEquipo = ticket.equipoSerial || ticket.equipo?.serial || '';
  const etiquetaEquipo =
    !nombreEquipo && !serialEquipo
      ? '—'
      : [nombreEquipo, serialEquipo ? `Serial: ${serialEquipo}` : ''].filter(Boolean).join(' · ');
  const nivelesEscala =
    ticket.nivel === 'N1'
      ? [
          { value: 'N2', label: 'N2' },
          ...(ticket.prioridad?.codigo === 'CRITICA' ? [{ value: 'N3', label: 'N3' }] : []),
        ]
      : ticket.nivel === 'N2'
        ? [{ value: 'N3', label: 'N3' }]
        : [];
  const nivelEscalaEfectivo = nivelesEscala.some((opcion) => opcion.value === escalaNivel)
    ? escalaNivel
    : (nivelesEscala[0]?.value ?? '');
  const tecnicosFiltrados = tecnicosValidos(tecnicos, nivelEscalaEfectivo, ticket.sedeId);
  const responsableEscala = tecnicosFiltrados.some((tecnico) => tecnico.id === escalaResponsable)
    ? escalaResponsable
    : (tecnicosFiltrados[0]?.id ?? '');
  const asignables = tecnicosValidos(tecnicos, ticket.nivel, ticket.sedeId);
  // Quien administra o atiende también puede tomar el caso: se muestra aparte de la lista de otras personas.
  const puedeTomar = asignables.some((tecnico) => tecnico.id === sesion?.id) && ticket.responsable?.id !== sesion?.id;
  const otrosTecnicos = asignables.filter((tecnico) => tecnico.id !== sesion?.id);
  // «Pedir un técnico» aparece cuando ASIS ya respondió dos veces: primero se intenta resolver con ASIS.
  const respuestasDeAsis = ticket.mensajes.filter((mensaje) => mensaje.autorTipo === 'AGENTE_IA').length;
  const prioridadAlta =
    (ticket.prioridad?.nombre ?? '').toLowerCase().includes('alta') ||
    (ticket.prioridad?.nombre ?? '').toLowerCase().includes('crítica') ||
    (ticket.prioridad?.nombre ?? '').toLowerCase().includes('critica');

  function descargarAdjunto(adjunto: Adjunto) {
    void descargarEvidenciaBase64(ticketId, adjunto.id, adjunto.nombre).catch((error: unknown) => {
      alertar(error instanceof ErrorHttp ? error.message : 'No se pudo descargar la evidencia.');
    });
  }

  function etiquetaAutor(mensaje: Mensaje) {
    if (mensaje.autorTipo === 'AGENTE_IA') {
      return 'ASIS';
    }
    if (mensaje.autorTipo === 'TECNICO' || mensaje.autorTipo === 'SISTEMA') {
      return `Soporte · ${mensaje.autor}`;
    }
    return mensaje.autor;
  }

  function burbuja(mensaje: Mensaje) {
    // WhatsApp/Telegram: mis mensajes a la derecha; los del otro lado a la izquierda.
    const esMioMensaje =
      Boolean(sesion?.id && mensaje.autorId && mensaje.autorId === sesion.id) ||
      (!mensaje.autorId &&
        ((esEquipo && (mensaje.autorTipo === 'TECNICO' || mensaje.autorTipo === 'SISTEMA')) ||
          (esMio && mensaje.autorTipo === 'USUARIO')));
    const adjunto = mensaje.adjunto;
    const esSoloCaptionArchivo =
      adjunto &&
      (mensaje.contenido === `Evidencia: ${adjunto.nombre}` ||
        mensaje.contenido === `📎 ${adjunto.nombre}` ||
        mensaje.contenido === adjunto.nombre);
    const hora = new Date(mensaje.fecha).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' });
    return (
      <div className={`wa-burbuja ${esMioMensaje ? 'mia' : 'suya'}`} key={mensaje.id}>
        {!esMioMensaje ? <div className="wa-autor">{etiquetaAutor(mensaje)}</div> : null}
        {adjunto && esImagenArchivo(adjunto) && miniaturas[adjunto.id] ? (
          <button
            type="button"
            className="hilo-media"
            onClick={() => setVisor(adjunto)}
            aria-label={`Ver ${adjunto.nombre}`}
          >
            <img src={miniaturas[adjunto.id]} alt={adjunto.nombre} />
          </button>
        ) : null}
        {adjunto && !esImagenArchivo(adjunto) ? (
          <button type="button" className="hilo-adjunto" onClick={() => setVisor(adjunto)}>
            {esPdfArchivo(adjunto) ? 'PDF' : 'Archivo'}: {adjunto.nombre}
          </button>
        ) : null}
        {adjunto && esImagenArchivo(adjunto) && !miniaturas[adjunto.id] ? (
          <button type="button" className="hilo-adjunto" onClick={() => setVisor(adjunto)}>
            Ver imagen: {adjunto.nombre}
          </button>
        ) : null}
        {!esSoloCaptionArchivo &&
        mensaje.contenido &&
        mensaje.contenido !== `Evidencia: ${adjunto?.nombre ?? ''}` &&
        mensaje.contenido !== `📎 ${adjunto?.nombre ?? ''}` ? (
          <div className="hilo-texto">{mensaje.contenido}</div>
        ) : null}
        <time className="wa-hora">{hora}</time>
      </div>
    );
  }

  function composer() {
    const puedeAdjuntarChat = puedeAdjuntarRespuesta || esMio;
    const puedeEnviar = Boolean(texto.trim() || archivoRespuesta) && !enviandoChat;
    return (
      <div
        className={`hilo-composer ${puedeAdjuntarChat ? 'hilo-composer-equipo' : ''} ${arrastrando ? 'arrastrando' : ''}`}
        onDragOver={
          puedeAdjuntarChat
            ? (evento) => {
                evento.preventDefault();
                setArrastrando(true);
              }
            : undefined
        }
        onDragLeave={() => setArrastrando(false)}
        onDrop={
          puedeAdjuntarChat
            ? (evento) => {
                evento.preventDefault();
                setArrastrando(false);
                recibirArchivosChat(Array.from(evento.dataTransfer.files));
              }
            : undefined
        }
      >
        {archivoRespuesta && (
          <div className="hilo-adjunto-pendiente">
            {previewAdjunto ? (
              <img src={previewAdjunto} alt="" className="hilo-adjunto-preview" />
            ) : (
              <span className="hilo-adjunto-badge">{archivoRespuesta.name}</span>
            )}
            <div>
              <strong>{archivoRespuesta.name}</strong>
              <small>{Math.max(1, Math.round(archivoRespuesta.size / 1024))} KB · listo para enviar al chat</small>
              <button
                type="button"
                className="hilo-quitar-archivo"
                onClick={() => {
                  elegirArchivoChat(null);
                }}
              >
                Quitar
              </button>
            </div>
          </div>
        )}
        <div className="hilo-composer-fila">
          {puedeAdjuntarChat ? (
            <label className="boton-clip" title="Adjuntar evidencia al chat">
              📎
              <input
                type="file"
                aria-label="Adjuntar evidencia al chat"
                accept=".png,.jpg,.jpeg,.pdf,.txt,.webp"
                onChange={(evento) => {
                  elegirArchivoChat(evento.target.files?.[0] ?? null);
                  evento.target.value = '';
                }}
              />
            </label>
          ) : null}
          <Input.TextArea
            value={texto}
            onChange={(evento) => {
              setTexto(evento.target.value);
              socket?.emit('escribiendo', id);
            }}
            onPressEnter={(evento) => {
              if (!evento.shiftKey) {
                evento.preventDefault();
                void enviarMensaje();
              }
            }}
            rows={2}
            onPaste={
              puedeAdjuntarChat
                ? (evento) => {
                    const pegados = Array.from(evento.clipboardData.files);
                    if (pegados.length > 0) {
                      evento.preventDefault();
                      recibirArchivosChat(pegados);
                    }
                  }
                : undefined
            }
            placeholder={
              archivoRespuesta
                ? 'Añade un mensaje (opcional) y envía la evidencia…'
                : puedeAdjuntarRespuesta
                  ? 'Escribe o adjunta una evidencia para el solicitante…'
                  : 'Escribe o adjunta una evidencia…'
            }
          />
          <Button type="primary" onClick={() => void enviarMensaje()} disabled={!puedeEnviar} loading={enviandoChat}>
            Enviar
          </Button>
        </div>
        {puedeAdjuntarChat ? (
          <p className="hilo-composer-ayuda">
            {esMio
              ? 'Adjunta, arrastra o pega (Ctrl+V) una foto.'
              : 'Adjunta una evidencia para el solicitante; el texto es opcional.'}
          </p>
        ) : null}
      </div>
    );
  }

  function tarjetaSeguimiento() {
    const mensajesSoporte = ticketActual.mensajes.filter(
      (mensaje) => mensaje.autorTipo === 'TECNICO' || mensaje.autorTipo === 'AGENTE_IA',
    );
    const ultimoSoporte = mensajesSoporte[mensajesSoporte.length - 1];
    return (
      <article className="panel-tarjeta seguimiento-tarjeta">
        <h2>{esMio ? 'Seguimiento de tu caso' : 'Seguimiento'}</h2>
        <div className="dato-fila">
          <span>Quién atiende</span>
          <span>
            {quienAtiende({ responsable: ticketActual.responsable?.nombre, asisEstado: ticketActual.asisEstado })}
          </span>
        </div>
        <div className="dato-fila">
          <span>Estado</span>
          <span>
            {ticketActual.estadoNombre} · Nivel {ticketActual.nivel.replace('N', '')}
          </span>
        </div>
        <div className="dato-fila">
          <span>Última respuesta</span>
          <span className="dato-recortado">
            {ultimoSoporte
              ? `${ultimoSoporte.autorTipo === 'AGENTE_IA' ? 'ASIS' : ultimoSoporte.autor}: ${ultimoSoporte.contenido}`
              : 'Soporte aún no ha respondido en el chat'}
          </span>
        </div>
        {ticketActual.fechaObjetivoSolucion && ticketActual.estado !== 'CANCELADO' && (
          <div className="dato-fila">
            <span>ANS</span>
            <span>Vence en {restanteAns(ticketActual.fechaObjetivoSolucion)}</span>
          </div>
        )}
        <div className="seguimiento-acciones">
          <Button type="primary" onClick={() => setPestana('hilo')}>
            Ver conversación
          </Button>
          <Button onClick={() => setPestana('seguimiento')}>Ver historial</Button>
        </div>
      </article>
    );
  }

  const esImagen = visor ? esImagenArchivo(visor) : false;
  const esPdf = visor ? esPdfArchivo(visor) : false;

  return (
    <section>
      <div className="detalle-cabecera">
        <div>
          <h1>
            {ticket.numero} · {ticket.titulo}
          </h1>
          <p>
            {ticket.canal === 'WHATSAPP' ? 'Creado por WhatsApp' : 'Creado por la web'}
            {ticket.mensajes[0] ? ` · ${new Date(ticket.mensajes[0].fecha).toLocaleString('es-CO')}` : ''}
          </p>
          <div className="detalle-chips">
            <span className={claseNivel(ticket.nivel)}>Nivel {ticket.nivel.replace('N', '')}</span>
            <span className={claseEstado(ticket.estado)}>{ticket.estadoNombre}</span>
            {ticket.prioridad && (
              <span className={prioridadAlta ? 'chip chip-peligro' : 'chip chip-info'}>{ticket.prioridad.nombre}</span>
            )}
            {ticket.fechaObjetivoSolucion && ticket.estado !== 'CANCELADO' && (
              <span className={`chip ans-badge ${claseAns(ticket.fechaObjetivoSolucion)}`}>
                ANS · vence en {restanteAns(ticket.fechaObjetivoSolucion)}
              </span>
            )}
          </div>
        </div>
        <div className="detalle-acciones">
          {puedeCancelar && (
            <Button danger onClick={() => pedirCancelar([ticket.id])}>
              Cancelar ticket
            </Button>
          )}
          {puedeAsignar && <Button onClick={() => setPestana('info')}>Asignar</Button>}
          {puedeEscalar && <Button onClick={() => setPestana('info')}>Escalar</Button>}
          {accionActa && (
            <Button
              onClick={() => {
                setPestana('info');
                window.setTimeout(() => actaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 40);
              }}
            >
              {accionActa === 'nueva-version' ? 'Nueva versión del acta' : 'Acta de cierre'}
            </Button>
          )}
          {verActa && acta?.estado === 'PENDIENTE_DE_FIRMA' && (
            <Button type="primary" onClick={() => navigate(`/actas/${acta.id}`)}>
              Ver acta
            </Button>
          )}
          {sesion?.permisos.includes('tickets.resolver') && gestiones.length > 0 && (
              <Button type="primary" onClick={() => setPestana('info')}>
                Gestión de solución
              </Button>
            )}
        </div>
      </div>

      {ticket.estado === 'CANCELADO' && ticket.motivoCancelacion && (
        <article className="panel-tarjeta">
          <h2>Ticket cancelado</h2>
          <p style={{ whiteSpace: 'pre-wrap' }}>{ticket.motivoCancelacion}</p>
        </article>
      )}

      <div className="pestanas">
        {(
          [
            ['info', 'Información'],
            ['hilo', 'Conversación'],
            ['evidencias', `Evidencias (${ticket.adjuntos.length})`],
            ['seguimiento', esMio ? 'Seguimiento' : 'Historial'],
          ] as const
        ).map(([clave, etiqueta]) => (
          <Button key={clave} type={pestana === clave ? 'primary' : 'default'} onClick={() => setPestana(clave)}>
            {etiqueta}
          </Button>
        ))}
      </div>

      {pestana === 'info' && (
        <div className="detalle-dos">
          {tarjetaSeguimiento()}
          {puedeVerDatosGenerales && (
            <article className="panel-tarjeta">
              <h2>Datos generales</h2>
              <p className="dona-nota">Visible para soporte N2/N3 (y administración).</p>
              <div className="dato-fila">
                <span>Solicitante</span>
                <span>{ticket.solicitante.nombre}</span>
              </div>
              <div className="dato-fila">
                <span>Ubicación</span>
                <span>
                  {[
                    ticket.sede?.nombre,
                    ticket.ubicacion?.piso ? `Piso ${ticket.ubicacion.piso}` : null,
                    ticket.ubicacion?.nombre,
                  ]
                    .filter(Boolean)
                    .join(' · ') || '—'}
                </span>
              </div>
              <div className="dato-fila">
                <span>Categoría</span>
                <span>
                  {[ticket.categoria?.nombre, ticket.subcategoria?.nombre].filter(Boolean).join(' · ') || '—'}
                </span>
              </div>
              <div className="dato-fila">
                <span>Equipo</span>
                <span>
                  {ticket.equipo?.id ? (
                    <Link to={`/preventivo/equipos/${ticket.equipo.id}`}>{etiquetaEquipo}</Link>
                  ) : (
                    etiquetaEquipo
                  )}
                </span>
              </div>
              {puedeEnlazarEquipo && (
                <div className="dato-fila">
                  <span>Inventario</span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <EquipoDelTicket
                      ticketId={ticket.id}
                      actual={ticket.equipo?.id ? { ...ticket.equipo, id: ticket.equipo.id } : null}
                      alCambiar={cargar}
                    />
                  </span>
                </div>
              )}
              <div className="dato-fila">
                <span>Responsable</span>
                <span>{quienAtiende({ responsable: ticket.responsable?.nombre, asisEstado: ticket.asisEstado })}</span>
              </div>
              {ticket.empresaCod && (
                <div className="dato-fila">
                  <span>Empresa</span>
                  <span>
                    {etiquetaEmpresa({ cod: ticket.empresaCod, nombre: ticket.empresaNombre ?? ticket.empresaCod })}
                  </span>
                </div>
              )}
              {ticket.empresaAtencionCod && (
                <div className="dato-fila">
                  <span>Empresa a atender</span>
                  <span className="empresa-atencion">
                    {etiquetaEmpresa({
                      cod: ticket.empresaAtencionCod,
                      nombre: ticket.empresaAtencionNombre ?? ticket.empresaAtencionCod,
                    })}
                  </span>
                </div>
              )}
              <div className="dato-fila">
                <span>Canal de origen</span>
                <span>{ticket.canal === 'WHATSAPP' ? 'WhatsApp · agente IA' : 'Web'}</span>
              </div>
              <div className="dato-fila">
                <span>Descripción</span>
                <span style={{ whiteSpace: 'pre-wrap' }}>{ticket.descripcion}</span>
              </div>
              {ticket.solucionAplicada && (
                <div className="dato-fila">
                  <span>Solución</span>
                  <span>{ticket.solucionAplicada}</span>
                </div>
              )}
            </article>
          )}

          {puedeAsignar && (
              <article className="panel-tarjeta asignar-tarjeta" style={{ gridColumn: '1 / -1' }}>
                <h2>Asignar responsable</h2>
                <div className="asignar-fila">
                  {puedeTomar && (
                    <Button type="primary" onClick={() => void asignarResponsable(sesion?.id)}>
                      Tomar el caso
                    </Button>
                  )}
                  <Select
                    id="asignar-responsable"
                    aria-label="Asignar a otra persona"
                    className="asignar-select"
                    value={asignarResponsableId || undefined}
                    onChange={setAsignarResponsableId}
                    placeholder={
                      otrosTecnicos.length === 0
                        ? `No hay técnicos de ${ticket.nivel} disponibles`
                        : puedeTomar
                          ? 'O asígnalo a otra persona'
                          : 'Elige un técnico'
                    }
                    options={otrosTecnicos.map((tecnico) => ({ value: tecnico.id, label: tecnico.nombre }))}
                  />
                  <Button type={puedeTomar ? 'default' : 'primary'} onClick={() => void asignarResponsable()}>
                    Asignar
                  </Button>
                </div>
              </article>
            )}

          {Boolean(sesion?.permisos.includes('tickets.resolver')) && gestiones.length > 0 && (
              <article className="panel-tarjeta" style={{ gridColumn: '1 / -1' }}>
                <h2>Gestión de la solución</h2>
                <p>
                  Indica si el caso está en atención o en validación. En validación, si el usuario no reporta
                  inconvenientes, el ticket se cierra en 24 horas. La observación es opcional.
                </p>
                <div className="config-form-grid" style={{ maxWidth: '100%' }}>
                  <label>
                    Estado de gestión
                    <Select
                      value={gestionEstado}
                      onChange={setGestionEstado}
                      options={gestiones.map((value) => ({
                        value,
                        label: value === 'EN_PROCESO' ? 'En atención' : 'Validación (avisar al solicitante)',
                      }))}
                    />
                  </label>
                  <div />
                  <label style={{ gridColumn: '1 / -1' }}>
                    Observación (opcional)
                    <Input.TextArea
                      id="gestion-observacion"
                      rows={3}
                      value={gestionObservacion}
                      onChange={(evento) => setGestionObservacion(evento.target.value)}
                      placeholder="Detalle de la gestión o solución, si aplica…"
                    />
                  </label>
                </div>
                <div className="config-acciones">
                  <Button type="primary" loading={guardandoGestion} onClick={() => void guardarGestionSolucion()}>
                    Registrar gestión
                  </Button>
                </div>
              </article>
            )}

          {(accionActa || acta) && (
            <article ref={actaRef} id="acta-formulario" className="panel-tarjeta" style={{ gridColumn: '1 / -1' }}>
              <h2>Acta de cierre</h2>
              {acta && (
                <p>
                  {verActa ? <Link to={`/actas/${acta.id}`}>{acta.numero}</Link> : acta.numero} · versión {acta.version}{' '}
                  · {ESTADO_ACTA[acta.estado] ?? acta.estado}
                </p>
              )}
              {acta?.estado === 'FIRMA_RECHAZADA' && acta.motivoRechazo && (
                <p>Motivo del rechazo: {acta.motivoRechazo}</p>
              )}
              {acta?.estado === 'PENDIENTE_DE_FIRMA' && !esEquipo && (
                <p>El caso se cierra cuando firmes el acta con el técnico o desde el enlace que te envíe.</p>
              )}
              {accionActa && (
                <>
                  <p>
                    {accionActa === 'nueva-version'
                      ? 'Corrige lo necesario y crea una versión nueva. El caso volverá a esperar la firma.'
                      : 'Genérala al terminar la atención. El caso quedará esperando la firma.'}
                  </p>
                  <div className="config-form-grid" style={{ maxWidth: '100%' }}>
                    <label style={{ gridColumn: '1 / -1' }}>
                      Motivo / diagnóstico
                      <Input.TextArea
                        id="acta-diagnostico"
                        rows={2}
                        maxLength={2000}
                        value={actaDiagnostico}
                        onChange={(evento) => setActaDiagnostico(evento.target.value)}
                      />
                    </label>
                    <label style={{ gridColumn: '1 / -1' }}>
                      Acciones / solución aplicada
                      <Input.TextArea
                        id="acta-acciones"
                        rows={2}
                        maxLength={2000}
                        value={actaActividades}
                        onChange={(evento) => setActaActividades(evento.target.value)}
                      />
                    </label>
                    <label>
                      Estado final
                      <Input
                        maxLength={200}
                        value={actaEstadoFinal}
                        onChange={(evento) => setActaEstadoFinal(evento.target.value)}
                      />
                    </label>
                    <label>
                      Repuestos (opcional)
                      <Input
                        maxLength={500}
                        value={actaRepuestos}
                        onChange={(evento) => setActaRepuestos(evento.target.value)}
                      />
                    </label>
                  </div>
                  <div className="config-acciones">
                    <Button type="primary" loading={generandoActa} onClick={() => void generarActaDesdeSeguimiento()}>
                      {accionActa === 'nueva-version' ? 'Crear versión nueva' : 'Generar acta'}
                    </Button>
                  </div>
                </>
              )}
            </article>
          )}

          {puedeEscalar && nivelesEscala.length > 0 && (
            <article className="panel-tarjeta" style={{ gridColumn: '1 / -1' }}>
              <h2>Escalar</h2>
              <p>
                Solo se escala a un nivel superior. Debes asignar un técnico; el caso no entra en atención hasta tener
                responsable.
              </p>
              <div className="filtros-fila" style={{ flexWrap: 'wrap' }}>
                <Select
                  aria-label="Nivel destino"
                  style={{ width: 220 }}
                  value={nivelEscalaEfectivo}
                  onChange={setEscalaNivel}
                  options={nivelesEscala}
                  disabled={nivelesEscala.length === 1}
                />
                <Select
                  id="escala-responsable"
                  aria-label="Asignar a"
                  style={{ minWidth: 220, flex: 1 }}
                  value={responsableEscala || undefined}
                  onChange={setEscalaResponsable}
                  placeholder={
                    tecnicosFiltrados.length === 0 ? `No hay técnicos de ${nivelEscalaEfectivo}` : 'Elige un técnico'
                  }
                  options={tecnicosFiltrados.map((tecnico) => ({ value: tecnico.id, label: tecnico.nombre }))}
                />
                <Button type="primary" onClick={() => void registrarEscala(nivelEscalaEfectivo, responsableEscala)}>
                  Escalar y asignar
                </Button>
              </div>
              <label style={{ display: 'grid', gap: 6, marginTop: 12 }}>
                Observación (opcional)
                <Input.TextArea
                  id="escala-observacion"
                  rows={2}
                  value={escalaObservacion}
                  onChange={(evento) => setEscalaObservacion(evento.target.value)}
                  placeholder="Detalle adicional del escalamiento, si aplica…"
                />
              </label>
            </article>
          )}

          {esMio && (ticket.estado === 'VALIDACION' || ticket.estado === 'RESUELTO') && (
            <article className="panel-tarjeta" style={{ gridColumn: '1 / -1' }}>
              <h2>Validación de la solución</h2>
              <p>
                El técnico dejó tu caso en validación. Confirma para cerrarlo, o indica si aún tienes inconvenientes (se
                reabre con tu comentario). Si no respondes a tiempo, el caso se cierra automáticamente.
              </p>
              <div className="filtros-fila" style={{ flexWrap: 'wrap' }}>
                <InputNumber
                  min={1}
                  max={5}
                  value={calificacion}
                  onChange={(valor) => setCalificacion(Number(valor ?? 5))}
                />
                <Button type="primary" onClick={() => void confirmar(true)}>
                  Confirmar solución
                </Button>
              </div>
              <Input.TextArea
                id="comentario-rechazo"
                style={{ marginTop: 12 }}
                rows={2}
                value={comentarioRechazo}
                onChange={(evento) => setComentarioRechazo(evento.target.value)}
                placeholder="Si aún no está solucionada, escribe el motivo…"
              />
              <Button style={{ marginTop: 8 }} onClick={() => void confirmar(false)}>
                Aún no está solucionada
              </Button>
            </article>
          )}
        </div>
      )}

      {pestana === 'hilo' && (
        <article className="panel-tarjeta wa-panel">
          <header className="wa-cabeza">
            <span className="wa-avatar" aria-hidden="true">
              {(() => {
                const quien = esMio
                  ? quienAtiende({ responsable: ticket.responsable?.nombre, asisEstado: ticket.asisEstado })
                  : ticket.solicitante.nombre;
                if (quien === 'Asistente de IA') return 'IA';
                return quien
                  .split(' ')
                  .slice(0, 2)
                  .map((p) => p[0])
                  .join('')
                  .toUpperCase();
              })()}
            </span>
            <div>
              <strong>
                {esMio
                  ? quienAtiende({ responsable: ticket.responsable?.nombre, asisEstado: ticket.asisEstado })
                  : ticket.solicitante.nombre}
              </strong>
              <small>
                {esMio ? 'Soporte TI' : 'Solicitante'} · {ticket.numero}
              </small>
            </div>
            {esMio && ticket.asisEstado === 'ATENDIENDO' && respuestasDeAsis >= 1 && (
              <div className="asis-acciones">
                <Button size="small" onClick={() => setConfirmaResuelto(true)}>
                  Ya quedó
                </Button>
                {respuestasDeAsis >= 2 && (
                  <Button size="small" type="primary" loading={enviandoAsis} onClick={() => void pedirTecnico()}>
                    Pedir un técnico
                  </Button>
                )}
              </div>
            )}
            {esMio && (ticket.asisEstado === 'TECNICO_SOLICITADO' || ticket.asisEstado === 'DERIVADO') && (
              <span className="chip chip-info">Esperando técnico</span>
            )}
          </header>
          <div className="wa-hilo" ref={hiloRef}>
            {[...ticket.mensajes]
              .sort((a, b) => new Date(a.fecha).getTime() - new Date(b.fecha).getTime())
              .map(burbuja)}
            {ticket.mensajes.length === 0 && <p className="wa-vacio">Sin mensajes todavía. Escribe el primero.</p>}
            {escribiendo && <p className="hilo-escribiendo">Escribiendo…</p>}
            {asisPensando && ticket.asisEstado === 'ATENDIENDO' && (
              <div className="wa-burbuja suya asis-pensando" aria-live="polite">
                <div className="wa-autor">ASIS</div>
                <span className="puntos-escribiendo" aria-label="ASIS está escribiendo">
                  <i />
                  <i />
                  <i />
                </span>
              </div>
            )}
          </div>
          {ticket.estado !== 'CANCELADO' && <div className="wa-composer">{composer()}</div>}
        </article>
      )}

      {pestana === 'evidencias' && (
        <article className="panel-tarjeta">
          <div className="evidencias-subir">
            {ticket.estado === 'CANCELADO' ? null : esMio ? (
              <>
                <ZonaArchivos
                  compacta
                  ocupado={subiendoEvidencias}
                  alElegir={(archivos) => {
                    setSubiendoEvidencias(true);
                    void (async () => {
                      for (const archivo of archivos) await subirEvidenciaSolicitante(archivo);
                      setSubiendoEvidencias(false);
                    })();
                  }}
                />
              </>
            ) : (
              <p>
                Aquí ves las evidencias del caso. Si eres del equipo, adjunta archivos solo al{' '}
                <button type="button" className="enlace-inline" onClick={() => setPestana('hilo')}>
                  responder en Conversación
                </button>
                .
              </p>
            )}
          </div>
          <div className="evidencias-rejilla">
            {ticket.adjuntos.map((adjunto) => {
              const puedeBorrar =
                esTecnico || adjunto.subidoPorId === sesion?.id || ticket.solicitante.id === sesion?.id;
              const previsualizable = esImagenArchivo(adjunto) || esPdfArchivo(adjunto);
              return (
                <div className="evidencia-card" key={adjunto.id}>
                  <button
                    type="button"
                    className="evidencia-preview"
                    onClick={() => setVisor(adjunto)}
                    aria-label={`Ver ${adjunto.nombre}`}
                  >
                    {esImagenArchivo(adjunto) && miniaturas[adjunto.id] ? (
                      <img src={miniaturas[adjunto.id]} alt="" />
                    ) : esImagenArchivo(adjunto) && fallosMiniatura[adjunto.id] ? (
                      <span className="evidencia-pdf-badge">SIN ARCHIVO</span>
                    ) : esPdfArchivo(adjunto) ? (
                      <span className="evidencia-pdf-badge">PDF</span>
                    ) : (
                      <span className="evidencia-pdf-badge">ARCHIVO</span>
                    )}
                  </button>
                  <strong title={adjunto.nombre}>{adjunto.nombre}</strong>
                  <span>{Math.max(1, Math.round(adjunto.tamano / 1024))} KB</span>
                  {fallosMiniatura[adjunto.id] && (
                    <span className="evidencia-aviso" title={fallosMiniatura[adjunto.id]}>
                      Archivo no disponible en el servidor
                    </span>
                  )}
                  <div className="evidencia-acciones">
                    <Button size="small" type="primary" onClick={() => setVisor(adjunto)}>
                      {previsualizable ? 'Ver' : 'Abrir'}
                    </Button>
                    <Button size="small" onClick={() => descargarAdjunto(adjunto)}>
                      Descargar
                    </Button>
                    {puedeBorrar && (
                      <Button size="small" danger onClick={() => void eliminarEvidencia(adjunto.id)}>
                        Eliminar
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          {ticket.adjuntos.length === 0 && <p className="vacio-suave">Sin evidencias todavía.</p>}
        </article>
      )}

      {pestana === 'seguimiento' && (
        <div className="detalle-dos">
          {tarjetaSeguimiento()}
          <article className="panel-tarjeta panel-scroll">
            <h2>{esMio ? 'Historial de tu caso' : 'Historial'}</h2>
            <p className="seguimiento-intro">
              {esMio
                ? 'Aquí ves qué ha hecho el equipo de soporte con tu solicitud: asignación, cambios de estado, evidencias y respuestas.'
                : 'Registro auditable de estados, responsables y movimientos del ticket.'}
            </p>
            <div className="panel-scroll-cuerpo">
              {(esMio || esTecnico) && ticket.adjuntos.length > 0 && (
                <div className="seguimiento-evidencias">
                  <strong>Evidencias de avance</strong>
                  <ul>
                    {ticket.adjuntos.map((adjunto) => (
                      <li key={adjunto.id}>
                        <button type="button" className="enlace-inline" onClick={() => setVisor(adjunto)}>
                          {adjunto.nombre}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <ol className="linea-tiempo">
                {linea.map((fila, indice) => {
                  const detalle = detalleEventoTrazabilidad(fila.tipo, fila.detalle);
                  return (
                    <li key={`${fila.fecha}-${indice}`}>
                      <time>{new Date(fila.fecha).toLocaleString('es-CO')}</time>
                      <strong>{etiquetaEventoTrazabilidad(fila.tipo)}</strong>
                      <span>
                        {fila.quien}
                        {detalle ? ` — ${detalle}` : ''}
                      </span>
                    </li>
                  );
                })}
                {ticket.mensajes
                  .filter((mensaje) => mensaje.autorTipo === 'TECNICO' || mensaje.autorTipo === 'AGENTE_IA')
                  .map((mensaje) => (
                    <li key={`msg-${mensaje.id}`}>
                      <time>{new Date(mensaje.fecha).toLocaleString('es-CO')}</time>
                      <strong>Respuesta al solicitante</strong>
                      <span>
                        {mensaje.autor}: {mensaje.contenido}
                      </span>
                    </li>
                  ))}
                {linea.length === 0 && ticket.mensajes.every((mensaje) => mensaje.autorTipo === 'USUARIO') && (
                  <li className="sin-punto">Todavía no hay movimientos de soporte.</li>
                )}
              </ol>
            </div>
          </article>
        </div>
      )}

      <Modal
        open={Boolean(visor)}
        title={visor?.nombre ?? 'Evidencia'}
        onCancel={() => setVisor(null)}
        footer={[
          <Button key="cerrar" onClick={() => setVisor(null)}>
            Cerrar
          </Button>,
          visor && !errorVisor ? (
            <Button key="descargar" onClick={() => descargarAdjunto(visor)}>
              Descargar
            </Button>
          ) : null,
        ]}
        width={960}
        destroyOnClose
        className="modal-visor-evidencia"
      >
        {errorVisor && <p className="vacio-suave">{errorVisor}</p>}
        {!errorVisor && !urlVisor && <Cargando texto="Cargando evidencia…" />}
        {visor && esImagen && urlVisor && <img className="visor-evidencia" src={urlVisor} alt={visor.nombre} />}
        {visor && esPdf && urlVisor && <iframe className="visor-evidencia-pdf" title={visor.nombre} src={urlVisor} />}
        {visor && !esImagen && !esPdf && !errorVisor && urlVisor && (
          <p>
            Este tipo de archivo no tiene vista previa.{' '}
            <button type="button" className="enlace-inline" onClick={() => descargarAdjunto(visor)}>
              Descárgalo aquí
            </button>
            .
          </p>
        )}
      </Modal>

      <Modal
        open={confirmaResuelto}
        centered
        width={400}
        title="¿Ya quedó solucionado?"
        onCancel={() => setConfirmaResuelto(false)}
        footer={[
          <Button key="no" onClick={() => setConfirmaResuelto(false)}>
            Todavía no
          </Button>,
          <Button key="si" type="primary" loading={enviandoAsis} onClick={() => void marcarResuelto()}>
            Sí, ya quedó
          </Button>,
        ]}
      >
        <p style={{ margin: 0 }}>Si ya quedó, cerramos tu solicitud.</p>
      </Modal>
      {ventanaEmpresa}
      {ventanaCancelar}
    </section>
  );
}
