# Reglas del proyecto SIS Tickets

Lee primero `MANUAL_DE_DESARROLLADOR.md` (mapa, reglas, permisos y registro de cambios) y `AGENTS.md`.

Con CADA cambio, tuyo o de otra persona, actualiza en el mismo cambio:
1. `MANUAL_DE_DESARROLLADOR.md` (sección que corresponda + línea en «Registro de cambios»).
2. El manual de usuario: edita `apps/web/src/pages/manual-datos.ts` y corre `npm run manual`.
3. El manual general `docs/MANUAL-CONFIGURACION.md` (y `docs/railway.md` si hay eventos de log nuevos).
Luego corre `npm run verificar:manuales`, `npm run lint`, `npm test` y `npm run build`.

Reglas clave: textos cortos y simples para el usuario final; modales al centro (nunca confirm/alert del navegador); diseño alineado y centrado, claro y oscuro; migraciones sin BOM y repetibles (ver `AGENTS.md`); logs de Railway en JSON con `level` y `message`.
