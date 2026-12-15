-- Quién borró cada ticket (el ticket queda guardado, solo deja de verse). Se puede repetir sin daño.
ALTER TABLE "tickets" ADD COLUMN IF NOT EXISTS "deleted_by_id" UUID;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tickets_deleted_by_id_fkey') THEN
    ALTER TABLE "tickets" ADD CONSTRAINT "tickets_deleted_by_id_fkey" FOREIGN KEY ("deleted_by_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
