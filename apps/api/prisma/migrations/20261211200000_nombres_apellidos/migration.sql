-- Nombres y apellidos por separado, y marca de «nombre confirmado» para el modal del primer ingreso.
ALTER TABLE "usuarios" ADD COLUMN "nombres" TEXT;
ALTER TABLE "usuarios" ADD COLUMN "apellidos" TEXT;
ALTER TABLE "usuarios" ADD COLUMN "nombre_confirmado" BOOLEAN NOT NULL DEFAULT false;
