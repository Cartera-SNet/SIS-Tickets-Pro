import { ConfigProvider, theme } from 'antd';
import esES from 'antd/locale/es_ES';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { RequireSession } from './auth/RequireSession';
import { AppLayout } from './layout/AppLayout';
import { ToastProvider } from './ui/Toasts';
import { AvisoModalProvider } from './ui/AvisoModal';
import { AccesoPage } from './pages/AccesoPage';
import { ConfiguracionPage } from './pages/ConfiguracionPage';
import { InicioPage } from './pages/InicioPage';
import { LoginPage } from './pages/LoginPage';
import { ManualPage } from './pages/ManualPage';
import { NuevoTicketPage } from './pages/NuevoTicketPage';
import { CatalogosPage } from './pages/CatalogosPage';
import { AsignacionPage } from './pages/AsignacionPage';
import { ActasPage } from './pages/ActasPage';
import { ActaDetallePage } from './pages/ActaDetallePage';
import { FirmarPage } from './pages/FirmarPage';
import { VerificarPage } from './pages/VerificarPage';
import { AgenteConfigPage } from './pages/AgenteConfigPage';
import { MatrizPage } from './pages/MatrizPage';
import { NotificacionesPage } from './pages/NotificacionesPage';
import { ReportesPage } from './pages/ReportesPage';
import { ConocimientoPage } from './pages/ConocimientoPage';
import { DescartesPage } from './pages/DescartesPage';
import { EquipoHistorialPage } from './pages/EquipoHistorialPage';
import { InventarioPage } from './pages/InventarioPage';
import { OrdenPreventivaPage } from './pages/OrdenPreventivaPage';
import { PlantillasPage } from './pages/PlantillasPage';
import { PreventivoPage } from './pages/PreventivoPage';
import { TicketDetallePage } from './pages/TicketDetallePage';
import { TicketsPage } from './pages/TicketsPage';
import { UsuariosPage } from './pages/UsuariosPage';
import { GoogleRetornoPage } from './pages/GoogleRetornoPage';
import { useTemaColor } from './ui/tema-color';

const COLORES_OSCUROS = {
  colorPrimary: '#14a3a3',
  colorInfo: '#7fb2ff',
  colorSuccess: '#3ccf8e',
  colorWarning: '#e0a100',
  colorError: '#e0413c',
  colorBgBase: '#0b141c',
  colorTextBase: '#e6eef5',
  colorBorder: '#1e3040',
  colorTextSecondary: '#9eb2c3',
};

/** Los mismos colores de tema-claro.css, para los componentes de antd. */
const COLORES_CLAROS = {
  colorPrimary: '#1e9e4a',
  colorInfo: '#0c8dfc',
  colorSuccess: '#1d9a46',
  colorWarning: '#fb9d12',
  colorError: '#d6402f',
  colorBgBase: '#ffffff',
  colorTextBase: '#0b2a5b',
  colorBorder: '#d5dfec',
  colorTextSecondary: '#5f7088',
};

export function App() {
  const claro = useTemaColor() === 'claro';
  return (
    <ConfigProvider
      locale={esES}
      theme={{
        algorithm: claro ? theme.defaultAlgorithm : theme.darkAlgorithm,
        token: {
          ...(claro ? COLORES_CLAROS : COLORES_OSCUROS),
          fontFamily: '"Plus Jakarta Sans", "Segoe UI", sans-serif',
          borderRadius: 12,
          fontSize: 15,
          controlHeight: 42,
          controlHeightLG: 46,
          paddingContentHorizontal: 16,
          paddingContentVertical: 12,
          marginXS: 8,
          marginSM: 12,
          marginMD: 18,
          lineHeight: 1.55,
        },
        components: {
          Button: {
            paddingInline: 18,
            controlHeight: 42,
            fontWeight: 600,
          },
          Table: {
            ...(claro ? { headerBg: '#11597f', headerColor: '#ffffff' } : {}),
            cellPaddingBlock: 14,
            cellPaddingInline: 14,
          },
          Form: {
            itemMarginBottom: 18,
            verticalLabelPadding: '0 0 8px',
          },
          Input: {
            paddingBlock: 10,
            paddingInline: 14,
          },
          Card: {
            paddingLG: 20,
          },
        },
      }}
    >
      <BrowserRouter>
        <ToastProvider>
        <AvisoModalProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/acceso" element={<AccesoPage />} />
          <Route path="/auth/google/callback" element={<GoogleRetornoPage />} />
          <Route path="/firmar/:token" element={<FirmarPage />} />
          <Route path="/verificar" element={<VerificarPage />} />
          <Route element={<RequireSession />}>
            <Route element={<AppLayout />}>
              <Route index element={<InicioPage />} />
              <Route path="tickets" element={<TicketsPage />} />
              <Route path="tickets/nuevo" element={<NuevoTicketPage />} />
              <Route path="tickets/asignacion" element={<AsignacionPage />} />
              <Route path="tickets/descartes" element={<DescartesPage />} />
              <Route path="tickets/:id" element={<TicketDetallePage />} />
              <Route path="configuracion/catalogos" element={<CatalogosPage />} />
              <Route path="configuracion/usuarios" element={<UsuariosPage />} />
              <Route path="agente" element={<Navigate to="/" replace />} />
              <Route path="inventario" element={<InventarioPage />} />
              <Route path="preventivo" element={<PreventivoPage />} />
              <Route path="preventivo/ordenes/:id" element={<OrdenPreventivaPage />} />
              <Route path="preventivo/equipos/:id" element={<EquipoHistorialPage />} />
              <Route path="actas" element={<ActasPage />} />
              <Route path="actas/:id" element={<ActaDetallePage />} />
              <Route path="notificaciones" element={<NotificacionesPage />} />
              <Route path="conocimiento" element={<ConocimientoPage />} />
              <Route path="reportes" element={<ReportesPage />} />
              <Route path="configuracion/matriz" element={<MatrizPage />} />
              <Route path="configuracion/agente" element={<AgenteConfigPage />} />
              <Route path="configuracion/plantillas" element={<PlantillasPage />} />
              <Route path="configuracion" element={<ConfiguracionPage />} />
              <Route path="manual" element={<ManualPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Route>
        </Routes>
        </AvisoModalProvider>
        </ToastProvider>
      </BrowserRouter>
    </ConfigProvider>
  );
}
