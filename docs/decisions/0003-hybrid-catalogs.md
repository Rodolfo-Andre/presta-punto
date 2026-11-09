# ADR 0003: Tabla de catálogos híbrida
**Estado:** Aceptada

**Contexto:** Se pidió una tabla maestra para estados, desplegables y otra información.
**Decisión:** La tabla `catalogs` guarda desplegables informativos (`currency`, `payment_modality`, `document_type`) con clave foránea compuesta para validar el tipo. Los estados con lógica financiera son valores fijos (`CHECK`).
**Consecuencias:** Flexibilidad donde es inofensiva e integridad donde importa.
