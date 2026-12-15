-- Empresas externas (fuera de Esculapio) y sus cuentas con clave propia.
ALTER TYPE "MetodoAuth" ADD VALUE IF NOT EXISTS 'EXTERNA';

ALTER TABLE "sedes" ADD COLUMN IF NOT EXISTS "es_externa" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "sedes" ADD COLUMN IF NOT EXISTS "nit" TEXT;
ALTER TABLE "sedes" ADD COLUMN IF NOT EXISTS "contacto" TEXT;

ALTER TABLE "usuarios" ADD COLUMN IF NOT EXISTS "externa" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "usuarios" ADD COLUMN IF NOT EXISTS "usuario_local" TEXT;
ALTER TABLE "usuarios" ADD COLUMN IF NOT EXISTS "clave_hash" TEXT;
ALTER TABLE "usuarios" ADD COLUMN IF NOT EXISTS "debe_cambiar_clave" BOOLEAN NOT NULL DEFAULT false;

-- Usuario y correo de las cuentas externas no se repiten (sin importar mayúsculas).
CREATE UNIQUE INDEX IF NOT EXISTS "usuarios_usuario_local_unico"
  ON "usuarios" (lower("usuario_local"))
  WHERE "usuario_local" IS NOT NULL AND "deleted_at" IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "usuarios_correo_externa_unico"
  ON "usuarios" (lower("correo_notificaciones"))
  WHERE "externa" = true AND "correo_notificaciones" IS NOT NULL AND "deleted_at" IS NULL;

-- Los nombres de las empresas externas siempre van en mayúsculas.
CREATE UNIQUE INDEX IF NOT EXISTS "sedes_nombre_externa_unico"
  ON "sedes" (lower("nombre"))
  WHERE "es_externa" = true AND "deleted_at" IS NULL;

CREATE TABLE IF NOT EXISTS "invitaciones_cuenta" (
  "id" UUID NOT NULL,
  "usuario_id" UUID NOT NULL,
  "token_hash" TEXT NOT NULL,
  "expira" TIMESTAMPTZ(6) NOT NULL,
  "usado_en" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "invitaciones_cuenta_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "invitaciones_cuenta_token_hash_key" ON "invitaciones_cuenta"("token_hash");
CREATE INDEX IF NOT EXISTS "invitaciones_cuenta_usuario_id_idx" ON "invitaciones_cuenta"("usuario_id");
DO $$ BEGIN
  ALTER TABLE "invitaciones_cuenta"
    ADD CONSTRAINT "invitaciones_cuenta_usuario_id_fkey"
    FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
