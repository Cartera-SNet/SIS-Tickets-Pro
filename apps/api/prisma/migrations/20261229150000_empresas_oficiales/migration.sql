-- Lista oficial de empresas de Esculapio (mapeo de IPS): cada una se identifica por servidor + codigo.
-- El codigo solo no alcanza: CM existe en Baru, Campbell, Maria Reina y Valle Salud.
-- Se puede ejecutar mas de una vez sin danar nada.

ALTER TABLE "empresas_esculapio" ADD COLUMN IF NOT EXISTS "oficial" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "empresas_esculapio" ADD COLUMN IF NOT EXISTS "sede_id" UUID;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'empresas_esculapio_sede_id_fkey') THEN
        ALTER TABLE "empresas_esculapio"
            ADD CONSTRAINT "empresas_esculapio_sede_id_fkey"
            FOREIGN KEY ("sede_id") REFERENCES "sedes"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS "empresas_esculapio_sede_id_idx" ON "empresas_esculapio"("sede_id");

-- servidor, codigo, nombre, sede comercial, empresa (razon social) a la que pertenece
CREATE TEMP TABLE "_mapeo_empresas" (servidor TEXT, cod TEXT, nombre TEXT, sede TEXT, razon TEXT);
INSERT INTO "_mapeo_empresas" (servidor, cod, nombre, sede, razon) VALUES
    ('Bahia', 'BH', 'CLINICA BAHIA', 'INVERSIONES AZALUD', 'CLINICA BAHIA'),
    ('Bahia', 'CMB', 'CENTRO MEDICO Y DE REHABILITACION BAHIA', NULL, 'CENTRO MEDICO Y DE REHABILITACION BAHIA'),
    ('Bahia', 'CIB', 'CENTRO DE DIAGNOSTICO E IMAGEN BAHIA S.A.S', 'CENTRO DE DIAGNOSTICO E IMAGEN BAHIA', 'CENTRO DE DIAGNOSTICO E IMAGEN BAHIA S.A.S'),
    ('Bahia', 'RUCM', 'RUC MAGDALENA S.A.S', 'RUC Magdalena', 'RUC MAGDALENA S.A.S'),
    ('Valle Salud', 'CM', 'Inversiones Médicas Valle Salud S.A.S', NULL, 'Inversiones Médicas Valle Salud S.A.S'),
    ('Valle Salud', 'CMVS', 'Centro Medico y Rehabilitacion Valle Salud S.A.S.', NULL, 'Centro Medico y Rehabilitacion Valle Salud S.A.S.'),
    ('Valle Salud', 'CVS', 'Inversiones Médicas Valle Salud S.A.S', NULL, 'Inversiones Médicas Valle Salud S.A.S'),
    ('Valle Salud', 'ODT', 'ODONTOTRANS S.A.S', NULL, 'ODONTOTRANS S.A.S'),
    ('Valle Salud', 'STQ', 'ODONTOTRANS S.A.S', 'Santander de Quilichao', 'ODONTOTRANS S.A.S'),
    ('Valle Salud', 'ODTO', 'ODONTOTRANS S.A.S', NULL, 'ODONTOTRANS S.A.S'),
    ('Valle Salud', 'URSF', 'URGETRAUMA SAN FERNANDO S.A.S.', NULL, 'URGETRAUMA SAN FERNANDO S.A.S.'),
    ('Valle Salud', 'CVO', 'CVO UNIDAD MÉDICA DE TRAUMA DEL VALLE S.A.S.', 'CLINICA VALLE SALUD SEDE ORIENTE', 'UNIDAD MÉDICA DE TRAUMA DEL VALLE S.A.S.'),
    ('Valle Salud', 'TO', 'UNIDAD MÉDICA DE TRAUMA DEL VALLE S.A.S.', NULL, 'UNIDAD MÉDICA DE TRAUMA DEL VALLE S.A.S.'),
    ('Valle Salud', 'SFN', 'Clinica Valle Salud San Fernando S.A.S', NULL, 'Clinica Valle Salud San Fernando S.A.S'),
    ('Valle Salud', 'RUCP', 'RED DE URGENCIAS DE LA COSTA PACIFICA S.A.S.', NULL, 'RED DE URGENCIAS DE LA COSTA PACIFICA S.A.S.'),
    ('Valle Salud', 'CIS', 'ODONTOTRANS S.A.S', NULL, 'ODONTOTRANS S.A.S'),
    ('Valle Salud', 'ALVE', 'URGETRAUMA SAN FERNANDO S.A.S.', NULL, 'URGETRAUMA SAN FERNANDO S.A.S.'),
    ('Valle Salud', 'JAMU', 'CENTRO MEDICO SERVISALUD INTEGRAL IPS S.A.S.', NULL, 'CENTRO MEDICO SERVISALUD INTEGRAL IPS S.A.S.'),
    ('Valle Salud', 'CMO', 'Centro Medico y Rehabilitacion Valle Salud S.A.S.', NULL, 'Centro Medico y Rehabilitacion Valle Salud S.A.S.'),
    ('Valle Salud', 'TDV', 'TECNOLOGIA DIAGNOSTICA DEL VALLE S.A.S.', NULL, 'TECNOLOGIA DIAGNOSTICA DEL VALLE S.A.S.'),
    ('Valle Salud', 'CMQA', 'Clinica Medico Quirurgica Alvernia S.A.S.', NULL, 'Clinica Medico Quirurgica Alvernia S.A.S.'),
    ('Baru', 'CM', 'Inversiones Medicas Baru S.A.S.', 'Clinica Baru', 'Inversiones Medicas Baru S.A.S.'),
    ('Baru', 'CMBR', 'CENTRO MEDICO Y DE REHABILITACION BARU S.A.S', 'Centro Medico Baru', 'CENTRO MEDICO Y DE REHABILITACION BARU S.A.S'),
    ('Baru', 'SUMB', 'Servicio de Urgencia Movil de Bolivar S.A.S.', NULL, 'Servicio de Urgencia Movil de Bolivar S.A.S.'),
    ('Campbell', 'C30', 'Fundacion Campbell', 'CAMPBELL', 'Fundacion Campbell'),
    ('Campbell', 'CCM', 'Fundacion Campbell', 'MALAMBO', 'Fundacion Campbell'),
    ('Campbell', 'CCSO', 'Fundacion Campbell', 'SOLEDAD', 'Fundacion Campbell'),
    ('Campbell', 'BNOA', 'Fundacion Campbell', 'CAMPBELL', 'Fundacion Campbell'),
    ('Campbell', 'SBLG', 'Fundacion Campbell', 'CAMPBELL', 'Fundacion Campbell'),
    ('Campbell', 'MOVI', 'MOVID IPS S.A.S', NULL, 'MOVID IPS S.A.S'),
    ('Campbell', 'MAL', 'Fundacion Medica Campbell', 'MALAMBO', 'Fundacion Medica Campbell'),
    ('Campbell', 'FMC', 'Fundacion Medica Campbell', 'SOLEDAD', 'Fundacion Medica Campbell'),
    ('Campbell', 'RUC', 'RED DE URGENCIA DE LA COSTA', NULL, 'RED DE URGENCIA DE LA COSTA'),
    ('Campbell', 'RUCB', 'RED DE URGENCIA DE LA COSTA', NULL, 'RED DE URGENCIA DE LA COSTA'),
    ('Campbell', 'JM', 'Fundacion Campbell', 'CAMPBELL', 'Fundacion Campbell'),
    ('Maria Reina SNet', 'CM', 'Fundación Maria Reina', 'Sincelejo', 'Fundación Maria Reina'),
    ('Maria Reina SNet', 'OS', 'ORTOPSALUD IPS S.A.S.', 'OrtoSalud', 'ORTOPSALUD IPS S.A.S.');

-- Empresas que todavia no existian (por ejemplo, Fundacion Maria Reina).
INSERT INTO "sedes" ("id", "nombre", "codigo_esculapio", "updated_at")
SELECT gen_random_uuid(), m.razon, min(m.cod), CURRENT_TIMESTAMP
FROM "_mapeo_empresas" m
WHERE NOT EXISTS (
    SELECT 1 FROM "sedes" s
    WHERE s."deleted_at" IS NULL AND s."es_externa" = false AND lower(translate(trim(s."nombre"), 'ÁÉÍÓÚáéíóú', 'AEIOUaeiou')) = lower(translate(trim(m.razon), 'ÁÉÍÓÚáéíóú', 'AEIOUaeiou'))
)
GROUP BY m.razon;

INSERT INTO "ubicaciones" ("id", "nombre", "sede_id", "updated_at")
SELECT gen_random_uuid(), 'General', s."id", CURRENT_TIMESTAMP
FROM "sedes" s
WHERE s."nombre" IN (SELECT razon FROM "_mapeo_empresas")
  AND NOT EXISTS (SELECT 1 FROM "ubicaciones" u WHERE u."sede_id" = s."id");

INSERT INTO "empresas_esculapio" ("servidor", "cod", "nombre", "sede", "oficial")
SELECT servidor, cod, nombre, sede, true FROM "_mapeo_empresas"
ON CONFLICT ("servidor", "cod") DO UPDATE
SET "nombre" = EXCLUDED."nombre", "sede" = COALESCE(EXCLUDED."sede", "empresas_esculapio"."sede"), "oficial" = true;

UPDATE "empresas_esculapio" e
SET "sede_id" = s."id"
FROM "_mapeo_empresas" m, "sedes" s
WHERE e."servidor" = m.servidor AND e."cod" = m.cod
  AND s."deleted_at" IS NULL AND s."es_externa" = false AND lower(translate(trim(s."nombre"), 'ÁÉÍÓÚáéíóú', 'AEIOUaeiou')) = lower(translate(trim(m.razon), 'ÁÉÍÓÚáéíóú', 'AEIOUaeiou'));

-- Las que no estan en la lista tambien quedan unidas a la empresa que se llama igual.
UPDATE "empresas_esculapio" e
SET "sede_id" = s."id"
FROM "sedes" s
WHERE e."sede_id" IS NULL
  AND s."deleted_at" IS NULL AND s."es_externa" = false AND lower(translate(trim(s."nombre"), 'ÁÉÍÓÚáéíóú', 'AEIOUaeiou')) = lower(translate(trim(e."nombre"), 'ÁÉÍÓÚáéíóú', 'AEIOUaeiou'));

DROP TABLE "_mapeo_empresas";
