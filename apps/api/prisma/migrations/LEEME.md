# ALERTA antes de tocar esta carpeta

Un `migration.sql` con BOM o caracteres invisibles deja a Prisma en **P3009** y la web en **error 502**.

- No edites migraciones ya aplicadas: crea una nueva con fecha posterior.
- UTF-8 sin BOM, comillas rectas, SQL repetible (`IF NOT EXISTS`).
- Ejecuta `npm run verificar:migraciones`.
- Guía completa y reparación: `docs/ERRORES-QUE-TUMBAN-EL-SITIO.md`.
