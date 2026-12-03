# Script Windows: nombre y serial del equipo

El navegador no puede leer el serial del BIOS por sí solo. Por eso se entregan lanzadores PowerShell.

## Captura puntual

1. Lee el nombre: `$env:COMPUTERNAME` (o hostname).
2. Lee el serial: `Get-CimInstance Win32_BIOS` y, si falla, `wmic bios get serialnumber`.
3. Abre `/tickets/nuevo?equipo=...&serial=...` en el navegador.

Archivo: `/scripts/obtener-equipo-sis.ps1`

## Agente local (recomendado)

Instala una vez `/scripts/instalar-agente-equipo-sis.ps1`. Deja un servicio liviano en `http://127.0.0.1:17345/equipo` que el formulario de Nuevo ticket consulta al abrir y al enviar.

El campo Equipo en el formulario es solo lectura: lo ve el solicitante y el técnico lo recibe con el ticket.

## Despliegue

Tras el build/deploy de Railway, las rutas quedan disponibles en el dominio público.
El área de TI puede copiar los `.ps1` a una carpeta compartida o un acceso directo en el escritorio.

Variable opcional: `SIS_TICKETS_URL` (sin barra final) para apuntar a otro entorno.
