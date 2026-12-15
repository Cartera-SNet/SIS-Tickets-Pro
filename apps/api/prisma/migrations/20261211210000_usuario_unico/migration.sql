-- Un usuario de Esculapio solo puede existir una vez, sin importar mayúsculas, espacios ni servidor.
-- Si ya hubiera repetidos, se detiene aquí con un mensaje claro (hay que unirlos antes de seguir).
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "usuarios"
    WHERE "usuario_esculapio" IS NOT NULL
    GROUP BY lower(btrim("usuario_esculapio"))
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Hay usuarios de Esculapio repetidos en la tabla usuarios; únelos antes de aplicar esta migración.';
  END IF;
END $$;

-- La regla anterior permitía el mismo usuario en dos servidores y distinguía mayúsculas.
DROP INDEX IF EXISTS "usuarios_usuario_esculapio_servidor_esculapio_key";

CREATE UNIQUE INDEX IF NOT EXISTS "usuarios_usuario_esculapio_unico"
  ON "usuarios" (lower(btrim("usuario_esculapio")))
  WHERE "usuario_esculapio" IS NOT NULL;
