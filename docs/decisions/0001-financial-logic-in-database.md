# ADR 0001: La lógica financiera vive en la base de datos
**Estado:** Aceptada

**Contexto:** Los cálculos de saldo, interés y estados deben ser consistentes y no depender del navegador.
**Decisión:** Se implementan en vistas y funciones RPC transaccionales de PostgreSQL. El frontend solo muestra los resultados.
**Consecuencias:** Una única fuente de verdad y menos riesgo de manipulación; requiere pruebas de base de datos (pgTAP).
