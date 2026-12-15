# Errores que tumban el sitio (error 502) y cómo evitarlos

> Si eres una persona o una IA (Claude, ChatGPT, Gemini, Grok, Copilot, Cursor, Codex…) y vas a tocar la base de datos, las migraciones, las variables de Railway o el arranque: **lee esto primero**. Un cambio mal hecho aquí hace que la web muestre **502** hasta que alguien lo repare a mano.

## 1. Migración dañada → Prisma P3009 → error 502 (ya pasó)

**Qué pasó.** Un archivo `migration.sql` llegó con un carácter invisible al inicio (la marca BOM, que añaden algunos editores y herramientas externas). Postgres rechazó la sentencia y la migración `20261215180000_sede_logo_archivo` falló.

**Por qué da 502.**
1. Al arrancar, Railway aplica las migraciones pendientes (`prisma migrate deploy`).
2. La migración falló y Prisma dejó en Neon la fila «esta migración falló» (tabla `_prisma_migrations`, con `finished_at` vacío y `rolled_back_at` vacío).
3. Mientras esa fila siga así, Prisma **se niega a aplicar cualquier migración más** (error **P3009**).
4. Railway reintenta 6 veces, se rinde, la app nunca arranca y la web muestra **502 / Application failed to respond**.

**Cómo se evita (ya automático).**
- `npm run build` (y por tanto el despliegue en Railway) ejecuta primero `scripts/verificar-migraciones.mjs`. Si una migración tiene BOM, caracteres invisibles, espacios raros, comillas curvas, está vacía o tiene nombre inválido, **el build falla** y la versión anterior sigue publicada: es mucho mejor que un 502.
- `npm test` y el CI de GitHub corren la misma revisión (`scripts/verificar-migraciones.test.mjs`).
- Al arrancar, `scripts/start.mjs` repite la revisión y deja en el log una línea `error` que dice que eso causaría un 502. Si ya existe una migración marcada como fallida, el log lo dice con su nombre (`evento: arranque_migracion_fallida_p3009`).
- `.editorconfig` y `.gitattributes` piden UTF-8 sin BOM y saltos de línea LF para los `.sql`.

**Cómo se repara si ya ocurrió.**
1. Corrige el archivo `migration.sql` (UTF-8 **sin BOM**, sin caracteres invisibles) o crea una migración nueva.
2. En Neon (SQL Editor) marca la fila fallida como revertida. Solo toca esa fila, no los datos:
   ```sql
   UPDATE _prisma_migrations
      SET rolled_back_at = now()
    WHERE migration_name = '<nombre_de_la_migracion>'
      AND finished_at IS NULL AND rolled_back_at IS NULL;
   ```
3. Vuelve a desplegar (push a GitHub o **Redeploy** en Railway). Prisma volverá a ejecutar esa migración con el archivo corregido.
4. Si la migración alcanzó a cambiar algo a medias, escríbela con `IF NOT EXISTS` / `IF EXISTS` para que se pueda repetir sin error (ver la regla 3 de abajo).

## 2. Reglas para cualquier persona o IA que toque la base

1. **Nunca edites una migración que ya se aplicó** (ni siquiera «para arreglar algo»). Crea una migración nueva con fecha posterior: `apps/api/prisma/migrations/AAAAMMDDHHMMSS_nombre/migration.sql`.
2. Guarda siempre el `.sql` como **UTF-8 sin BOM**, con comillas rectas (`'` y `"`), sin copiar y pegar desde Word, chats o páginas web sin revisar.
3. Escribe SQL **que se pueda repetir**: `ADD COLUMN IF NOT EXISTS`, `CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, `DROP ... IF EXISTS`. Así, si falla a medias, repetirla no da error.
4. Antes de entregar o subir cualquier cambio en `prisma/` ejecuta `npm run verificar:migraciones`.
5. No borres columnas, tablas ni datos en una migración sin avisar claramente a la persona: se pierde información y no se puede deshacer.
6. No cambies el tipo de una columna con datos ni agregues `NOT NULL` sin valor por defecto: la migración falla con datos reales y deja el P3009.
7. En Neon, `DATABASE_URL` debe ser el host **directo** (sin `-pooler`); con el pooler las migraciones fallan.
8. Si la persona te pide algo que rompa estas reglas, **avísale con estas palabras**: «Esto puede causar el error 502 (migración fallida, Prisma P3009)», explica el riesgo y propón la alternativa segura.

## 3. Otros errores que dejan el sitio en 502 (o sin arrancar)

| Síntoma en el log de Railway | Causa | Qué hacer |
|---|---|---|
| `arranque_variables_faltantes` | Falta `DATABASE_URL` o `SECRET_KEY` | Defínelas en Railway → Variables y despliega de nuevo |
| `arranque_migracion_danada` | Archivo de migración con BOM/caracteres invisibles | Corrige el archivo (sección 1) |
| `arranque_migracion_fallida_p3009` | Prisma tiene una migración marcada como fallida | Reversión en Neon y redeploy (sección 1) |
| `arranque_migraciones_fallidas` | Base inalcanzable, host `-pooler` o base dormida | Revisa `DATABASE_URL` (host directo) y que la base esté activa |
| `api_escuchando` con otro puerto | El dominio de Railway apunta a un puerto distinto | En Settings → Networking usa el mismo puerto, o define `PORT=3000` |
| `arranque_api_fallida` | Error al cargar la API (código, variable mal escrita) | Lee la causa en la línea del log y corrige |
| 502 una sola vez al despertar | El servicio dormía | Recarga; es normal la primera vez |

Más detalle del log en `docs/railway.md` → «Cómo leer el log».
