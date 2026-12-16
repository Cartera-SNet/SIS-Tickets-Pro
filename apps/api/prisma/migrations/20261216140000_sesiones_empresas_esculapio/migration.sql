-- Empresas de Esculapio que la persona tiene en su servidor, guardadas al ingresar. Se puede repetir sin daño.
ALTER TABLE "sesiones" ADD COLUMN IF NOT EXISTS "empresas_esculapio" JSONB;
