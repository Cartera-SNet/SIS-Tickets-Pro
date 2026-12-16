-- Empresa para la que el técnico atiende el ticket (se elige al asignarlo). Se puede repetir sin daño.
ALTER TABLE "tickets" ADD COLUMN IF NOT EXISTS "empresa_atencion_servidor" TEXT;
ALTER TABLE "tickets" ADD COLUMN IF NOT EXISTS "empresa_atencion_cod" TEXT;
ALTER TABLE "tickets" ADD COLUMN IF NOT EXISTS "empresa_atencion_nombre" TEXT;
