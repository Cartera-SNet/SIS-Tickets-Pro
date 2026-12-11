# Manual de usuario · SIS Mesa de Ayuda

El manual de usuario está en [`MANUAL_DE_USUARIO.md`](../MANUAL_DE_USUARIO.md), con **un manual para cada rol**: solicitante, técnico y administrador.

Es el mismo texto que muestra la app en el menú **Manual** (cada persona ve solo el de su rol; el administrador puede leer los tres). Se escribe en un único lugar, `apps/web/src/pages/manual-datos.ts`, y el archivo Markdown se genera con `npm run manual`. Una prueba automática avisa si el archivo se quedó desactualizado.

Imágenes de los diagramas: [`docs/manual/`](./manual/). Variables y arquitectura: [`MANUAL-CONFIGURACION.md`](./MANUAL-CONFIGURACION.md). Despliegue: [`railway.md`](./railway.md).
