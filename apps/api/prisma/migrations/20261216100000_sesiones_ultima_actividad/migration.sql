-- Última vez que la persona usó el programa (para cerrar la sesión tras 24 horas sin uso). Se puede repetir sin daño.
ALTER TABLE "sesiones" ADD COLUMN IF NOT EXISTS "ultima_actividad" TIMESTAMPTZ(6) NOT NULL DEFAULT now();
