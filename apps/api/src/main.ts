import './config/zona-horaria';
import './config/railway';
import { morir } from './common/log/errores-fatales';
import 'reflect-metadata';
import { config as cargarEnv } from 'dotenv';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { AppModule } from './app.module';
import { avisosProduccion, leerEntorno } from './config/entorno';
import { registrar } from './common/log/registro';
import { esSonda } from './modules/reposo/reposo';
import { ReposoService } from './modules/reposo/reposo.service';
import { FiltroExcepciones } from './common/filters/filtro-excepciones';
import { RegistroPeticionInterceptor } from './common/interceptors/registro-peticion';

cargarEnv({ path: resolve(__dirname, '../../../.env') });
cargarEnv({ path: resolve(process.cwd(), '.env') });

const RUTAS_DE_LA_API = ['/api', '/health', '/webhook', '/socket.io'];

async function bootstrap(): Promise<void> {
  const entorno = leerEntorno();
  for (const aviso of avisosProduccion(entorno)) {
    registrar('warn', aviso, { evento: 'aviso_configuracion' });
  }
  // bodyParser:false + useBodyParser: sube el límite (100 kb por defecto) porque las evidencias
  // suben en JSON + base64: 5 MB de archivo son ~6,7 MB de texto.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
    rawBody: true,
    bodyParser: false,
  });
  app.useBodyParser('json', { limit: '8mb' });
  app.useBodyParser('urlencoded', { limit: '8mb', extended: true });

  // Detrás del proxy de Railway la IP real llega en X-Forwarded-For.
  const saltos = Number(process.env.TRUST_PROXY_HOPS ?? (process.env.RAILWAY_ENVIRONMENT_NAME ? 1 : 0));
  if (Number.isInteger(saltos) && saltos > 0) {
    app.set('trust proxy', saltos);
  }

  // Cada petición real cuenta como uso; pasado un rato sin ninguna, el modo reposo suelta la base.
  const reposo = app.get(ReposoService);
  app.use((peticion: Request, _respuesta: Response, siguiente: NextFunction) => {
    if (!esSonda(peticion.path)) {
      reposo.registrarActividad();
    }
    siguiente();
  });

  app.enableShutdownHooks();
  app.useWebSocketAdapter(new IoAdapter(app));
  app.use(helmet());
  app.enableCors({
    origin: entorno.webOrigin,
    credentials: true,
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new FiltroExcepciones());
  app.useGlobalInterceptors(new RegistroPeticionInterceptor());

  // Un solo servicio: la API también entrega la web compilada (mismo origen, sin CORS).
  const carpetaWeb = resolve(process.env.WEB_DIST_DIR ?? join(__dirname, '../../web/dist'));
  const indiceWeb = join(carpetaWeb, 'index.html');
  if (existsSync(indiceWeb)) {
    app.useStaticAssets(carpetaWeb, {
      index: false,
      setHeaders: (respuesta, ruta) => {
        if (ruta.endsWith('index.html')) {
          respuesta.setHeader('Cache-Control', 'no-cache');
        } else if (/[\\/]assets[\\/]/.test(ruta)) {
          // Archivos con hash en el nombre: nunca cambian, se pueden guardar un año.
          respuesta.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        } else {
          // Logo, íconos y demás archivos públicos con nombre fijo: revalidar cada hora.
          respuesta.setHeader('Cache-Control', 'public, max-age=3600');
        }
      },
    });
    app.use((peticion: Request, respuesta: Response, siguiente: NextFunction) => {
      const esLectura = peticion.method === 'GET' || peticion.method === 'HEAD';
      const esDeLaApi = RUTAS_DE_LA_API.some((ruta) => peticion.path === ruta || peticion.path.startsWith(`${ruta}/`));
      const esNavegacion = (peticion.headers.accept ?? '').includes('text/html');
      if (!esLectura || esDeLaApi || !esNavegacion) {
        siguiente();
        return;
      }
      respuesta.setHeader('Cache-Control', 'no-cache');
      respuesta.sendFile(indiceWeb);
    });
  }

  await app.listen(entorno.port);
  registrar(
    'info',
    `La API quedó escuchando en el puerto ${entorno.port}. En Railway, el puerto del dominio debe ser el mismo.`,
    {
      evento: 'api_escuchando',
      puerto: entorno.port,
      portDefinidoALaMano: process.env.PORT !== undefined,
    },
  );
}

bootstrap().catch((error: unknown) => morir('No se pudo iniciar la API', error));
