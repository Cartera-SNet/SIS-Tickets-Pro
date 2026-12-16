import { ConfigProvider, theme } from 'antd';
import esES from 'antd/locale/es_ES';
import { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { RequireSession } from './auth/RequireSession';
import { AppLayout } from './layout/AppLayout';
import { ToastProvider } from './ui/Toasts';
import { AvisoModalProvider } from './ui/AvisoModal';
import { AccesoPage } from './pages/AccesoPage';
import { InicioPage } from './pages/InicioPage';
import { LoginPage } from './pages/LoginPage';
import { NuevoTicketPage } from './pages/NuevoTicketPage';
import { TicketsPage } from './pages/TicketsPage';
import { px, useEscala } from './ui/escala';
import { useTemaColor } from './ui/tema-color';

/** Las pantallas que no son de entrada se descargan cuando se abren: la primera carga es mucho más liviana. */
const ConfiguracionPage = lazy(() =>
  import('./pages/ConfiguracionPage').then((modulo) => ({ default: modulo.ConfiguracionPage })),
);
const ManualPage = lazy(() => import('./pages/ManualPage').then((modulo) => ({ default: modulo.ManualPage })));
const CatalogosPage = lazy(() => import('./pages/CatalogosPage').then((modulo) => ({ default: modulo.CatalogosPage })));
const AsignacionPage = lazy(() =>
  import('./pages/AsignacionPage').then((modulo) => ({ default: modulo.AsignacionPage })),
);
const ActasPage = lazy(() => import('./pages/ActasPage').then((modulo) => ({ default: modulo.ActasPage })));
const ActaDetallePage = lazy(() =>
  import('./pages/ActaDetallePage').then((modulo) => ({ default: modulo.ActaDetallePage })),
);
const FirmarPage = lazy(() => import('./pages/FirmarPage').then((modulo) => ({ default: modulo.FirmarPage })));
const VerificarPage = lazy(() => import('./pages/VerificarPage').then((modulo) => ({ default: modulo.VerificarPage })));
const AgenteConfigPage = lazy(() =>
  import('./pages/AgenteConfigPage').then((modulo) => ({ default: modulo.AgenteConfigPage })),
);
const MatrizPage = lazy(() => import('./pages/MatrizPage').then((modulo) => ({ default: modulo.MatrizPage })));
const NotificacionesPage = lazy(() =>
  import('./pages/NotificacionesPage').then((modulo) => ({ default: modulo.NotificacionesPage })),
);
const ReportesPage = lazy(() => import('./pages/ReportesPage').then((modulo) => ({ default: modulo.ReportesPage })));
const ConocimientoPage = lazy(() =>
  import('./pages/ConocimientoPage').then((modulo) => ({ default: modulo.ConocimientoPage })),
);
const HistorialPage = lazy(() => import('./pages/HistorialPage').then((modulo) => ({ default: modulo.HistorialPage })));
const DescartesPage = lazy(() => import('./pages/DescartesPage').then((modulo) => ({ default: modulo.DescartesPage })));
const EquipoHistorialPage = lazy(() =>
  import('./pages/EquipoHistorialPage').then((modulo) => ({ default: modulo.EquipoHistorialPage })),
);
const InventarioPage = lazy(() =>
  import('./pages/InventarioPage').then((modulo) => ({ default: modulo.InventarioPage })),
);
const OrdenPreventivaPage = lazy(() =>
  import('./pages/OrdenPreventivaPage').then((modulo) => ({ default: modulo.OrdenPreventivaPage })),
);
const PlantillasPage = lazy(() =>
  import('./pages/PlantillasPage').then((modulo) => ({ default: modulo.PlantillasPage })),
);
const PreventivoPage = lazy(() =>
  import('./pages/PreventivoPage').then((modulo) => ({ default: modulo.PreventivoPage })),
);
const TicketDetallePage = lazy(() =>
  import('./pages/TicketDetallePage').then((modulo) => ({ default: modulo.TicketDetallePage })),
);
const UsuariosPage = lazy(() => import('./pages/UsuariosPage').then((modulo) => ({ default: modulo.UsuariosPage })));
const CrearClavePage = lazy(() =>
  import('./pages/CrearClavePage').then((modulo) => ({ default: modulo.CrearClavePage })),
);
const MiEmpresaPage = lazy(() => import('./pages/MiEmpresaPage').then((modulo) => ({ default: modulo.MiEmpresaPage })));
const EmpresasExternasPage = lazy(() =>
  import('./pages/EmpresasExternasPage').then((modulo) => ({ default: modulo.EmpresasExternasPage })),
);
const DominiosPage = lazy(() => import('./pages/DominiosPage').then((modulo) => ({ default: modulo.DominiosPage })));
const GoogleRetornoPage = lazy(() =>
  import('./pages/GoogleRetornoPage').then((modulo) => ({ default: modulo.GoogleRetornoPage })),
);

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
  const escala = useEscala();
  const e = (valor: number) => px(valor, escala);
  return (
    <ConfigProvider
      locale={esES}
      virtual={false}
      popupMatchSelectWidth={false}
      theme={{
        algorithm: claro ? theme.defaultAlgorithm : theme.darkAlgorithm,
        token: {
          ...(claro ? COLORES_CLAROS : COLORES_OSCUROS),
          fontFamily: '"Plus Jakarta Sans", "Segoe UI", sans-serif',
          borderRadius: e(10),
          fontSize: e(14),
          controlHeight: e(36),
          controlHeightLG: e(40),
          controlHeightSM: e(30),
          paddingContentHorizontal: e(14),
          paddingContentVertical: e(10),
          marginXS: e(6),
          marginSM: e(10),
          marginMD: e(14),
          lineHeight: 1.5,
          // Sin recuadro de foco al seleccionar u oprimir un control.
          lineWidthFocus: 0,
          controlOutlineWidth: 0,
          controlOutline: 'transparent',
        },
        components: {
          Button: {
            paddingInline: e(16),
            controlHeight: e(36),
            fontWeight: 600,
          },
          Table: {
            ...(claro ? { headerBg: '#11597f', headerColor: '#ffffff' } : {}),
            cellPaddingBlock: e(9),
            cellPaddingInline: e(12),
          },
          Form: {
            itemMarginBottom: e(14),
            verticalLabelPadding: `0 0 ${e(5)}px`,
          },
          Input: {
            paddingBlock: e(7),
            paddingInline: e(12),
          },
          Card: {
            paddingLG: e(16),
          },
        },
      }}
    >
      <BrowserRouter>
        <ToastProvider>
          <AvisoModalProvider>
            <Suspense fallback={<div className="cargando-pantalla" role="status" aria-label="Cargando" />}>
              <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route path="/acceso" element={<AccesoPage />} />
                <Route path="/crear-clave" element={<CrearClavePage />} />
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
                    <Route path="mi-empresa" element={<MiEmpresaPage />} />
                    <Route path="configuracion/empresas-externas" element={<EmpresasExternasPage />} />
                    <Route path="configuracion/historial" element={<HistorialPage />} />
                    <Route path="configuracion/dominios" element={<DominiosPage />} />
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
            </Suspense>
          </AvisoModalProvider>
        </ToastProvider>
      </BrowserRouter>
    </ConfigProvider>
  );
}
