-- Empresa de Esculapio (servidor + código) a la que pertenece el ticket (por ejemplo C30 o CCSO). Se puede repetir sin daño.
ALTER TABLE "tickets" ADD COLUMN IF NOT EXISTS "empresa_servidor" TEXT;
ALTER TABLE "tickets" ADD COLUMN IF NOT EXISTS "empresa_cod" TEXT;
ALTER TABLE "tickets" ADD COLUMN IF NOT EXISTS "empresa_nombre" TEXT;
CREATE INDEX IF NOT EXISTS "tickets_empresa_cod_idx" ON "tickets" ("empresa_cod");
