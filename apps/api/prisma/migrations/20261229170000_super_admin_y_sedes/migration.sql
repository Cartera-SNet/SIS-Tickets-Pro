-- Super administrador, datos por sede de Esculapio (servidor + codigo) y cancelacion de tickets con motivo.
-- Se puede ejecutar mas de una vez sin danar nada.

ALTER TABLE "usuarios" ADD COLUMN IF NOT EXISTS "super_admin" BOOLEAN NOT NULL DEFAULT false;
UPDATE "usuarios"
SET "super_admin" = true
WHERE "externa" = false AND "rol" = 'ADMINISTRADOR' AND lower("usuario_esculapio") IN ('victor.yepes', 'jogaza');

ALTER TABLE "equipos" ADD COLUMN IF NOT EXISTS "empresa_servidor" TEXT;
ALTER TABLE "equipos" ADD COLUMN IF NOT EXISTS "empresa_cod" TEXT;
CREATE INDEX IF NOT EXISTS "equipos_empresa_servidor_empresa_cod_idx" ON "equipos"("empresa_servidor", "empresa_cod");

ALTER TABLE "areas" ADD COLUMN IF NOT EXISTS "empresa_servidor" TEXT;
ALTER TABLE "areas" ADD COLUMN IF NOT EXISTS "empresa_cod" TEXT;

ALTER TABLE "tickets" ADD COLUMN IF NOT EXISTS "motivo_cancelacion" TEXT;

CREATE TABLE IF NOT EXISTS "usuarios_empresas_ingreso" (
    "usuario_id" UUID NOT NULL,
    "servidor" TEXT NOT NULL,
    "cod" TEXT NOT NULL,
    "ultimo" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "usuarios_empresas_ingreso_pkey" PRIMARY KEY ("usuario_id", "servidor", "cod")
);
CREATE INDEX IF NOT EXISTS "usuarios_empresas_ingreso_servidor_cod_idx" ON "usuarios_empresas_ingreso"("servidor", "cod");

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'usuarios_empresas_ingreso_usuario_id_fkey') THEN
        ALTER TABLE "usuarios_empresas_ingreso"
            ADD CONSTRAINT "usuarios_empresas_ingreso_usuario_id_fkey"
            FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

-- Punto de partida: la sede con la que cada persona tiene su sesion o su ultimo ticket.
INSERT INTO "usuarios_empresas_ingreso" ("usuario_id", "servidor", "cod", "ultimo")
SELECT s."usuario_id", u."servidor_esculapio", s."empresa_codigo", max(s."created_at")
FROM "sesiones" s
JOIN "usuarios" u ON u."id" = s."usuario_id"
WHERE u."externa" = false AND u."servidor_esculapio" IS NOT NULL AND s."empresa_codigo" IS NOT NULL
GROUP BY s."usuario_id", u."servidor_esculapio", s."empresa_codigo"
ON CONFLICT DO NOTHING;

INSERT INTO "usuarios_empresas_ingreso" ("usuario_id", "servidor", "cod", "ultimo")
SELECT t."solicitante_id", t."empresa_servidor", t."empresa_cod", max(t."fecha_creacion")
FROM "tickets" t
JOIN "usuarios" u ON u."id" = t."solicitante_id"
WHERE u."externa" = false AND t."empresa_servidor" IS NOT NULL AND t."empresa_cod" IS NOT NULL
GROUP BY t."solicitante_id", t."empresa_servidor", t."empresa_cod"
ON CONFLICT DO NOTHING;

-- El permiso de borrar tickets se reemplazo por el de cancelar.
DELETE FROM "roles_permisos" WHERE "permiso" = 'tickets.borrar';
