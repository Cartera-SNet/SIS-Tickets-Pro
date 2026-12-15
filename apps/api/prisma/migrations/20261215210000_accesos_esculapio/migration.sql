-- Servidores y empresas de Esculapio por persona. Vacío = puede entrar a todos.
-- Se puede ejecutar más de una vez sin dañar nada.

CREATE TABLE IF NOT EXISTS "usuarios_servidores" (
    "usuario_id" UUID NOT NULL,
    "servidor" TEXT NOT NULL,
    CONSTRAINT "usuarios_servidores_pkey" PRIMARY KEY ("usuario_id", "servidor")
);

CREATE TABLE IF NOT EXISTS "usuarios_empresas_esculapio" (
    "usuario_id" UUID NOT NULL,
    "servidor" TEXT NOT NULL,
    "empresa_cod" TEXT NOT NULL,
    CONSTRAINT "usuarios_empresas_esculapio_pkey" PRIMARY KEY ("usuario_id", "servidor", "empresa_cod")
);

CREATE TABLE IF NOT EXISTS "empresas_esculapio" (
    "servidor" TEXT NOT NULL,
    "cod" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "sede" TEXT,
    "visto_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "empresas_esculapio_pkey" PRIMARY KEY ("servidor", "cod")
);

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'usuarios_servidores_usuario_id_fkey') THEN
        ALTER TABLE "usuarios_servidores"
            ADD CONSTRAINT "usuarios_servidores_usuario_id_fkey"
            FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'usuarios_empresas_esculapio_usuario_id_fkey') THEN
        ALTER TABLE "usuarios_empresas_esculapio"
            ADD CONSTRAINT "usuarios_empresas_esculapio_usuario_id_fkey"
            FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;
