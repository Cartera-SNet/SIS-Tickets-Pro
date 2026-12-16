# Instrucciones para cualquier IA o persona que modifique este proyecto

## PRIMERO: lee `MANUAL_DE_DESARROLLADOR.md`

Antes de tocar código lee [`MANUAL_DE_DESARROLLADOR.md`](./MANUAL_DE_DESARROLLADOR.md): trae el mapa del programa, las reglas, los permisos y el registro de cambios. Vale para cualquier IA (Claude, Copilot, Cursor, ChatGPT, Gemini…) y para cualquier persona.

**Regla obligatoria, con cada cambio (tuyo o de otra persona):** actualiza en el mismo cambio (1) `MANUAL_DE_DESARROLLADOR.md` (sección que corresponda + una línea en «Registro de cambios»), (2) el manual de usuario (`apps/web/src/pages/manual-datos.ts` y luego `npm run manual`) y (3) el manual general `docs/MANUAL-CONFIGURACION.md` (y `docs/railway.md` si hay eventos de log nuevos). Corre `npm run verificar:manuales`. Un cambio sin sus manuales no está terminado.

Proyecto: SIS Tickets (mesa de ayuda TI). Se despliega en Railway con base en Neon (PostgreSQL + Prisma).

## ALERTA: migraciones de la base de datos → error 502

Un archivo `apps/api/prisma/migrations/*/migration.sql` dañado (BOM u otro carácter invisible al inicio, comillas curvas, espacios raros) **hace fallar la migración, Prisma queda en error P3009 y la web muestra ERROR 502** hasta que alguien repare la tabla `_prisma_migrations` a mano. Ya ocurrió una vez.

Si vas a crear o cambiar migraciones, el esquema (`schema.prisma`), el arranque (`scripts/start.mjs`) o las variables de Railway:

1. Lee `docs/ERRORES-QUE-TUMBAN-EL-SITIO.md`.
2. No edites migraciones ya aplicadas: crea una nueva (fecha posterior).
3. Guarda el `.sql` en UTF-8 **sin BOM**, con comillas rectas, y escríbelo repetible (`IF NOT EXISTS` / `IF EXISTS`).
4. Ejecuta `npm run verificar:migraciones` antes de entregar. El build, `npm test` y el CI también lo ejecutan.
5. Si la persona te pide algo que pueda causar el 502 (borrar columnas con datos, tocar una migración aplicada, cambiar `DATABASE_URL` al host `-pooler`, etc.), **avísale antes de hacerlo**: «Esto puede causar el error 502 (migración fallida, Prisma P3009)», explica el riesgo y ofrece la alternativa segura. Haz lo mismo con cualquier otro error técnico que sepas que tumba el sitio.

## Reglas permanentes del proyecto

- Respuestas y textos para el usuario final: español simple, cortos, sin jerga; modales al centro con el estilo de la página (nunca `confirm`/`alert` del navegador).
- Cada cambio actualiza el manual de desarrollador, el manual de usuario (`apps/web/src/pages/manual-datos.ts` y luego `npm run manual`) y la documentación en `docs/` (ver arriba).
- El log de Railway va en líneas JSON con `level` y `message` (ver `docs/railway.md`).
- Antes de entregar: `npm run lint`, `npm test`, `npm run build`.
