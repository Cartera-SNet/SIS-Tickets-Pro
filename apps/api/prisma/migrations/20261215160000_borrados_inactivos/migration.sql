-- Las personas dadas de baja (con fecha de borrado) quedan también como inactivas.
UPDATE "usuarios" SET "activo" = false WHERE "deleted_at" IS NOT NULL AND "activo" = true;
