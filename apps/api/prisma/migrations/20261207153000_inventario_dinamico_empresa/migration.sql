-- Empresa e inventario dinámico por esquema.
CREATE TABLE IF NOT EXISTS "empresas" (
    "id" UUID NOT NULL,
    "codigo" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "deleted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "empresas_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "empresas_codigo_key" ON "empresas"("codigo");

ALTER TABLE "sedes" ADD COLUMN IF NOT EXISTS "empresa_id" UUID;
CREATE INDEX IF NOT EXISTS "sedes_empresa_id_idx" ON "sedes"("empresa_id");

DO $$ BEGIN
  ALTER TABLE "sedes" ADD CONSTRAINT "sedes_empresa_id_fkey"
    FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "InventarioCampoTipo" AS ENUM ('TEXTO', 'NUMERO', 'FECHA', 'LISTA', 'BOOLEANO');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "InventarioRolSistema" AS ENUM (
    'NINGUNO',
    'IDENTIFICADOR_PLACA',
    'IDENTIFICADOR_SERIAL',
    'TIPO_EQUIPO',
    'MARCA',
    'MODELO',
    'ESTADO',
    'SEDE',
    'AREA',
    'UBICACION'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "inventario_esquemas" (
    "id" UUID NOT NULL,
    "empresa_id" UUID NOT NULL,
    "nombre" TEXT NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "mapeo_excel" JSONB,
    "deleted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "inventario_esquemas_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "inventario_esquemas_empresa_id_idx" ON "inventario_esquemas"("empresa_id");

DO $$ BEGIN
  ALTER TABLE "inventario_esquemas" ADD CONSTRAINT "inventario_esquemas_empresa_id_fkey"
    FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "inventario_campos" (
    "id" UUID NOT NULL,
    "esquema_id" UUID NOT NULL,
    "clave" TEXT NOT NULL,
    "etiqueta" TEXT NOT NULL,
    "tipo" "InventarioCampoTipo" NOT NULL DEFAULT 'TEXTO',
    "obligatorio" BOOLEAN NOT NULL DEFAULT false,
    "opciones" JSONB,
    "rol_sistema" "InventarioRolSistema" NOT NULL DEFAULT 'NINGUNO',
    "orden" INTEGER NOT NULL DEFAULT 0,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "inventario_campos_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "inventario_campos_esquema_id_clave_key" ON "inventario_campos"("esquema_id", "clave");
CREATE INDEX IF NOT EXISTS "inventario_campos_esquema_id_idx" ON "inventario_campos"("esquema_id");

DO $$ BEGIN
  ALTER TABLE "inventario_campos" ADD CONSTRAINT "inventario_campos_esquema_id_fkey"
    FOREIGN KEY ("esquema_id") REFERENCES "inventario_esquemas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "equipos" ADD COLUMN IF NOT EXISTS "empresa_id" UUID;
ALTER TABLE "equipos" ADD COLUMN IF NOT EXISTS "esquema_id" UUID;
ALTER TABLE "equipos" ADD COLUMN IF NOT EXISTS "atributos" JSONB NOT NULL DEFAULT '{}';

CREATE INDEX IF NOT EXISTS "equipos_empresa_id_idx" ON "equipos"("empresa_id");
CREATE INDEX IF NOT EXISTS "equipos_esquema_id_idx" ON "equipos"("esquema_id");

DO $$ BEGIN
  ALTER TABLE "equipos" ADD CONSTRAINT "equipos_empresa_id_fkey"
    FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "equipos" ADD CONSTRAINT "equipos_esquema_id_fkey"
    FOREIGN KEY ("esquema_id") REFERENCES "inventario_esquemas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
