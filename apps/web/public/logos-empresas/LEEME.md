# Logos de las empresas

El acta y la barra de arriba muestran el logo de la empresa que la persona eligió al entrar.

Para agregar una empresa:

1. Copia su logo en esta carpeta (formato **PNG o JPG**; ideal PNG con fondo transparente).
2. Agrega una línea en `empresas.json` con el nombre del archivo y el nombre de la empresa
   tal como aparece al elegirla en el ingreso:

```json
{ "logo": "mi-empresa.png", "nombres": ["CLINICA EJEMPLO S.A.S", "Clínica Ejemplo"] }
```

No importan las mayúsculas, las tildes ni los puntos. Si una empresa no tiene logo,
sale su nombre escrito (nunca el logo de otra).
