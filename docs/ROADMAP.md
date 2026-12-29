# Roadmap — PrestaPunto

Estados: Pendiente, Borrador, Aprobada, En implementación, Hecha.

| Spec | Funcionalidad | Estado |
|---|---|---|
| (preparación) | Documentación base, reglas de negocio, modelo de datos, guía de interfaz y agentes | Hecha |
| 001-auth-base | Proyecto Angular, Supabase, autenticación, layout y RLS base (tema y layout según `docs/UI_GUIDELINES.md`) | Hecha |
| 002-people | Gestión de personas | Hecha |
| 003-loans | Gestión de préstamos, interés fijo, saldo y estados | Hecha |
| 004-payments | Registro y anulación de pagos | Hecha |
| 005-reports-dashboard | Indicadores, filtros y gráficos | Hecha |
| 006-catalogs | Mantenimiento genérico de catálogos (tipos, metadatos y desactivación) | Hecha |
| 007-design-system | Sistema visual verde, estructura por feature y modo claro/oscuro | Hecha |
| 008-loan-terms | Tipo de interés (% o monto fijo), vencimiento opcional y modalidad única | Hecha |
| 009-interest-accrual | Interés mensual sobre capital pendiente, interés acumulado, alertas y reportes | Hecha |
| 010-loan-beneficiaries | Beneficiarios, reparto proporcional y reporte por beneficiario | Hecha |
| 011-optional-beneficiaries | Beneficiarios opcionales, deudor excluido y fila implícita en reportes | Hecha |
| 012-payment-type | Tipo de pago (capital o interés) con asignación estricta | Hecha |
| 013-ui-rule-labels | Limpieza de referencias RN-XX en la interfaz | Hecha |
| 014-beneficiary-capital-provider | Beneficiarios como aportantes de capital (corrige la semántica de 010/011) | Hecha |
| 015-initial-and-prepaid-interest | Interés inicial pendiente, prorrateo por días y prepago de interés | Hecha |
| 016-quick-interest-and-ordering | Pago rápido de interés del periodo, historial por acción y orden reciente por defecto | Hecha |
| 017-loan-soft-delete | Eliminación lógica de préstamos anulados | Hecha |
| 018-due-soon-period-interest | Alertas «por vencer» solo cuando hay interés del periodo pendiente | Hecha |
| 019-filters-navigation-payment-date | Filtros múltiples, beneficiario en Dashboard, navegación fija y fecha de pago del cronograma con edición auditada | Hecha |

**Orden de implementación:** 008 → 009 → 010 → 011 → 012 → 013 → 014 → 015 → 016 → 017 → 018 → 019. La 011 ajusta la semántica de la 010; la 012 depende de los saldos por componente de la 009 y la 011; la 013 es transversal y se aplica al final; la 014 corrige el significado de «beneficiario» (aportante de capital) y la fila implícita; la 015 cambia el reconocimiento del interés desde el inicio de cada periodo e incorpora el prepago; la 016 agrega el pago rápido de interés y los órdenes por acción/creación; la 017 agrega la eliminación lógica de préstamos anulados sobre el orden de la 016; la 018 condiciona las alertas y avisos «por vencer» a que exista interés pendiente del periodo; la 019 agrega filtros múltiples, beneficiario en Dashboard, navegación fija y la fecha de pago del cronograma con corrección auditada.

**Prerrequisitos de 001 (completados):** proyecto de desarrollo en Supabase, pgTAP habilitado y `psql` instalado. Monedas y tipos de documento decididos: solo PEN y solo DNI (PA-01 y PA-02 de la spec 001).

## Calidad (no funcional)

| Iniciativa | Estado |
|---|---|
| Automatización de QA de interfaz con Playwright (ADR 0009, `docs/QA_AUTOMATION.md`) | Hecha |
| Análisis estático manual con SonarQube Cloud y refactor de duplicación (`docs/QUALITY.md`) | Hecha |
| Riesgos de dependencias: 19 de 30 cerrados con actualizaciones compatibles; 11 de desarrollo pendientes de fix (`docs/QUALITY.md`) | Hecha |

## Después del MVP
Interés compuesto, interés moratorio, cronograma de cuotas, exportación de reportes y varios usuarios con roles.
