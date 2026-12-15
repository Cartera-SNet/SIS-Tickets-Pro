-- ASIS como primer atendedor del ticket, título propio del ticket y revisión de roles de usuarios nuevos.

CREATE TYPE "EstadoAsis" AS ENUM ('ATENDIENDO', 'TECNICO_SOLICITADO', 'DERIVADO', 'RESUELTO');

ALTER TABLE "tickets" ADD COLUMN "titulo_confirmado" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "tickets" ADD COLUMN "asis_estado" "EstadoAsis";
ALTER TABLE "tickets" ADD COLUMN "asis_iniciado_en" TIMESTAMPTZ(6);

ALTER TABLE "usuarios" ADD COLUMN "rol_asignado_en" TIMESTAMPTZ(6);
-- Quien ya existe antes de este cambio cuenta como revisado: solo los que lleguen después aparecen «sin rol».
UPDATE "usuarios" SET "rol_asignado_en" = now() WHERE "rol_asignado_en" IS NULL;

-- La descripción que escribió el solicitante pasa a ser el primer mensaje de la conversación
-- en los tickets web que todavía no tienen ninguno.
INSERT INTO "mensajes" ("id", "ticket_id", "autor_tipo", "autor_id", "canal", "contenido", "estado_entrega", "fecha")
SELECT gen_random_uuid(),
       t."id",
       'USUARIO',
       t."solicitante_id",
       t."canal_origen",
       btrim(regexp_replace(t."descripcion", '^Tipos: [^\n]*\n\n', '')),
       'ENTREGADO',
       t."fecha_creacion"
FROM "tickets" t
WHERE t."tipo" = 'CORRECTIVO'
  AND t."canal_origen" = 'WEB'
  AND t."deleted_at" IS NULL
  AND btrim(t."descripcion") <> ''
  AND NOT EXISTS (SELECT 1 FROM "mensajes" m WHERE m."ticket_id" = t."id");
