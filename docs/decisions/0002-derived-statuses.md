# ADR 0002: Estados financieros y saldo derivados
**Estado:** Aceptada

**Contexto:** Guardar saldo y estados genera riesgo de desincronización.
**Decisión:** Solo se guarda `active`/`voided` en `loans` y en `payments`. El saldo y el estado financiero (`current`, `overdue`, `paid`, `voided`) se calculan en `v_loan_balances`.
**Consecuencias:** Siempre consistente; cada consulta calcula, lo cual es aceptable para el volumen del MVP.
