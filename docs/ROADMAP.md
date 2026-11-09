# Roadmap — PrestaPunto

Estados: Pendiente, Borrador, Aprobada, En implementación, Hecha.

| Spec | Funcionalidad | Estado |
|---|---|---|
| (preparación) | Documentación base, reglas de negocio, modelo de datos, guía de interfaz y agentes | Hecha |
| 001-auth-base | Proyecto Angular, Supabase, autenticación, layout y RLS base (tema y layout según `docs/UI_GUIDELINES.md`) | Hecha |
| 002-people | Gestión de personas | Pendiente |
| 003-loans | Gestión de préstamos, interés fijo, saldo y estados | Pendiente |
| 004-payments | Registro y anulación de pagos | Pendiente |
| 005-reports-dashboard | Indicadores, filtros y gráficos | Pendiente |

**Prerrequisitos de 001 (completados):** proyecto de desarrollo en Supabase, pgTAP habilitado y `psql` instalado. Monedas y tipos de documento decididos: solo PEN y solo DNI (PA-01 y PA-02 de la spec 001).

## Después del MVP
Interés compuesto, interés moratorio, cronograma de cuotas, exportación de reportes.
