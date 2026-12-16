import 'express';

declare module 'express-serve-static-core' {
  interface Request {
    requestId?: string;
    usuario?: {
      id: string;
      nombre: string;
      rol: string;
      sedeId: string | null;
      sedeNombre: string | null;
      sedeCodigo?: string | null;
      empresaNombre?: string | null;
      empresaCodigo?: string | null;
      empresaServidor?: string | null;
      empresasDisponibles?: { servidor: string; cod: string; nombre: string }[];
      externa?: boolean;
      debeCambiarClave?: boolean;
      permisos: string[];
      estadoAprobacion: string;
      niveles: string[];
      faltaPerfil: boolean;
      puedeEntrar?: boolean;
    };
  }
}
