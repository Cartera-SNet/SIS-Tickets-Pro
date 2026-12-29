# Índice de la documentación

| Documento | Para quién | Qué trae |
|---|---|---|
| [`MANUAL_DE_DESARROLLADOR.md`](../MANUAL_DE_DESARROLLADOR.md) | **Desarrolladores y cualquier IA (se lee primero)** | Mapa del programa, reglas, permisos, patrones de diseño y registro de cambios. Se actualiza con cada cambio. |
| [`MANUAL_DE_USUARIO.md`](../MANUAL_DE_USUARIO.md) | Solicitante, técnico y administrador | Un manual por rol. Es el mismo texto del menú **Manual** de la app; se escribe en `apps/web/src/pages/manual-datos.ts` y se genera con `npm run manual`. |
| [`MANUAL-USUARIO.md`](./MANUAL-USUARIO.md) | Todos | Explica dónde está el manual de usuario y cómo se mantiene. |
| [`MANUAL-CONFIGURACION.md`](./MANUAL-CONFIGURACION.md) | Desarrollo y administración técnica | Variables, ingreso (Esculapio, empresas externas, Google), usuarios, super administrador, administradores por sede, cancelar tickets, ASIS, inicio, alerta de 502. |
| [`ERRORES-QUE-TUMBAN-EL-SITIO.md`](./ERRORES-QUE-TUMBAN-EL-SITIO.md) | Toda persona o IA que cambie la base o el arranque | Error 502 por migración dañada (Prisma P3009), cómo evitarlo y repararlo, y otros errores de arranque. |
| [`railway.md`](./railway.md) | Despliegue | Pasos en Railway, variables y «Cómo leer el log». |
| [`Mapeo_IPS_Empresas.xlsx`](./Mapeo_IPS_Empresas.xlsx) | Desarrollo y administración | Lista oficial de las 37 empresas: código, nombre, sede, NIT y servidor. |
| [`asistente-conocimiento.md`](./asistente-conocimiento.md) | Desarrollo | Cómo se entrena a ASIS. |
| [`despliegue-proxy.md`](./despliegue-proxy.md) | Despliegue | Proxy y staging. |
| [`PENDIENTES.md`](./PENDIENTES.md), [`PLAN-DE-MEJORA.md`](./PLAN-DE-MEJORA.md) | Gestión | Lo que falta y mejoras futuras. |
| [`../AGENTS.md`](../AGENTS.md) | IA y personas | Reglas del proyecto y alerta de migraciones (`CLAUDE.md` es una copia). |

**Regla:** cada cambio actualiza el manual de desarrollador (siempre), el manual de usuario de los tres roles (si cambia lo que ven) y el manual de configuración (si cambia cómo funciona o se despliega). `npm run verificar:manuales` lo revisa.
