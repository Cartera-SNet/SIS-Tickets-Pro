-- Ruta de la pantalla que abre cada aviso. Se puede repetir sin dano.
ALTER TABLE "notificaciones" ADD COLUMN IF NOT EXISTS "enlace" TEXT;
