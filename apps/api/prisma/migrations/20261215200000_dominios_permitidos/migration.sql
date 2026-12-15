-- Dominios de correo permitidos para ingresar o registrarse con Google.
-- Idempotente: se puede correr más de una vez.
CREATE TABLE IF NOT EXISTS "dominios_permitidos" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "dominio" TEXT NOT NULL,
  "sede_id" UUID,
  "activo" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "dominios_permitidos_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "dominios_permitidos_dominio_key" ON "dominios_permitidos"("dominio");
CREATE INDEX IF NOT EXISTS "dominios_permitidos_sede_id_idx" ON "dominios_permitidos"("sede_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'dominios_permitidos_sede_id_fkey') THEN
    ALTER TABLE "dominios_permitidos"
      ADD CONSTRAINT "dominios_permitidos_sede_id_fkey"
      FOREIGN KEY ("sede_id") REFERENCES "sedes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

-- Dominios iniciales. Los de Campbell quedan sin empresa fija (la persona elige entre las del grupo).
INSERT INTO "dominios_permitidos" ("dominio", "sede_id")
VALUES ('clinicacampbell.com', NULL), ('clinicacampbell.com.co', NULL)
ON CONFLICT ("dominio") DO NOTHING;

-- SALUD NET queda ligado a su empresa externa; si la empresa aún no existe, no se agrega.
INSERT INTO "dominios_permitidos" ("dominio", "sede_id")
SELECT 'salud-net.com', "id" FROM "sedes"
WHERE "es_externa" = true AND "deleted_at" IS NULL AND upper("nombre") = 'SALUD NET DE COLOMBIA SAS'
ORDER BY "created_at" LIMIT 1
ON CONFLICT ("dominio") DO NOTHING;
