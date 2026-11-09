# ADR 0004: Solo interés fijo en el MVP
**Estado:** Aceptada

**Contexto:** No todos los préstamos usan el mismo método de interés; el usuario definió el caso inicial.
**Decisión:** El MVP admite únicamente interés fijo (`amount × interest_rate / 100`, calculado una vez). `interest_type` se restringe con `CHECK (interest_type = 'fixed')` y se amplía con una migración cuando se agreguen más tipos.
**Consecuencias:** Cálculo simple y verificable; interés compuesto y moratorio quedan fuera.
