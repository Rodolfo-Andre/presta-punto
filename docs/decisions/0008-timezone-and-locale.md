# ADR 0008: Zona horaria America/Lima y locale es-PE
**Estado:** Aceptada

**Contexto:** El estado "vencido" depende de la fecha actual, y la interfaz necesita un formato de fechas y montos.
**Decisión:** La zona horaria de negocio es `America/Lima` y se define solo en la función `today()`, implementada como `(now() at time zone 'America/Lima')::date`. El locale de la aplicación es `es-PE`, registrado una sola vez como `LOCALE_ID` de Angular.
**Consecuencias:** Una única fuente de la fecha actual, de modo que la base de datos y la interfaz coinciden en qué día es "hoy". Lima no usa horario de verano, así que el desfase con UTC es fijo. Si el negocio se opera desde otra zona, se cambia en un solo lugar mediante una migración.
