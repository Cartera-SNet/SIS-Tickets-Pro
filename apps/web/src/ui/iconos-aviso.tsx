import type { ReactNode } from 'react';
import {
  BellFilled,
  CalendarFilled,
  CheckCircleFilled,
  ClockCircleFilled,
  CloseCircleFilled,
  FileTextFilled,
  MessageFilled,
  ToolFilled,
  UserAddOutlined,
} from '@ant-design/icons';
import type { TipoAviso } from './aviso-tipo';

export const ICONOS_AVISO: Record<TipoAviso, ReactNode> = {
  asignado: <UserAddOutlined />,
  solicitud_asignada: <CheckCircleFilled />,
  tecnico: <ToolFilled />,
  resuelto: <CheckCircleFilled />,
  mensaje: <MessageFilled />,
  acta: <FileTextFilled />,
  firma_rechazada: <CloseCircleFilled />,
  preventivo: <CalendarFilled />,
  sin_tecnico: <ClockCircleFilled />,
  usuario: <UserAddOutlined />,
  general: <BellFilled />,
};
