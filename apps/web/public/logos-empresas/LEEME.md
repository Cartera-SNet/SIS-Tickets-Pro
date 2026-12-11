# Logos de las empresas

El acta y la barra de arriba muestran el logo de la empresa que la persona eligió al entrar.

Para agregar una empresa:

1. Copia su logo en esta carpeta (formato **PNG o JPG**; ideal PNG con fondo transparente).
2. Agrega una línea en `empresas.json` con el nombre del archivo y el nombre de la empresa
   tal como aparece al elegirla en el ingreso:

```json
{ "logo": "mi-empresa.png", "nombres": ["CLINICA EJEMPLO S.A.S", "Clínica Ejemplo"] }
```

No importan las mayúsculas, las tildes ni los puntos.

**Cómo sabe el programa qué logo poner:** compara el nombre de la empresa que la persona eligió al
entrar con los nombres de este archivo y usa el logo de la que coincida (la coincidencia más larga gana).

**Empresa sin logo todavía:** sale el logo que diga `"porDefecto"` en `empresas.json` (hoy `sis.png`).
Cuando tengas el logo de una empresa, solo agrégala a la lista y, si ya todas lo tienen,
borra la línea `"porDefecto"` para que, si falta alguno, salga el nombre escrito en lugar de un logo ajeno.
