# Arquitectura — PrestaPunto

**Estado:** Aprobado

## Principios
1. La lógica financiera vive en la base de datos (vistas y funciones RPC); el frontend solo presenta.
2. Saldos y estados financieros se derivan, nunca se guardan.
3. Seguridad por diseño: RLS en todas las tablas.
4. Componentes pequeños y una carpeta por funcionalidad.
5. Evitar sobreingeniería: solo lo que pide el MVP.

## Stack y versiones
Versiones reales instaladas en `web/package.json` (verificadas el 8 de diciembre de 2026). Volver a comprobar al actualizar dependencias.

| Componente | Versión | Observación |
|---|---|---|
| Node.js | v26.13.1 | Angular 22.3 acepta `^22.22.3 \|\| ^24.15.0 \|\| >=26.0.0` |
| Angular y Angular CLI | 22.2.5 / 22.3.0 | `@angular/core` 22.2.5; `@angular/cli` y `@angular/build` 22.3.0 |
| TypeScript | 6.0.x | `6.0.3`; `@angular/build` 22.3.0 exige `>=6.0 <6.1` |
| PrimeNG | 22.1.4 | Requiere Angular, CDK, forms y router `^22.1.0`; exige clave de licencia PrimeUI (Community gratuita, renovación anual) |
| @angular/cdk | 22.2.6 | Dependencia de PrimeNG |
| @primeuix/themes | 3.1.0 | Temas de PrimeNG (preset Aura) |
| zone.js | 0.15.1 | Cambio de detección basado en zonas |
| Tailwind CSS y @tailwindcss/postcss | 4.3.5 | Con `.postcssrc.json` |
| tailwindcss-primeui | 0.6.1 | Integra la paleta de PrimeNG como utilidades |
| @supabase/supabase-js | 2.119.0 | |
| Supabase CLI | vía `npx supabase` | No es dependencia del repo; el flujo actual aplica migraciones en el SQL Editor |
| Playwright (`@playwright/test`) | 1.65.2 | Suite e2e en `web/e2e/` (CP-31 a CP-41, CP-63 a CP-68, CP-71 a CP-85 y CP-86 a CP-100) |
| SonarQube Cloud | vía `scripts/sonar.mjs` | Análisis manual y cobertura; ver `docs/QUALITY.md` |
| PostgreSQL (Supabase) | 15 o superior | Necesario para `security_invoker` y `nulls not distinct` |

### Comprobar antes de instalar
```
node --version
npm view @angular/core version engines
npm view @angular/build peerDependencies.typescript
npm view primeng version peerDependencies
npm view tailwindcss version
```
Tras `ng new`, ejecutar `ng version` y registrar las versiones reales en `docs/CHANGELOG.md`. Evitar `--force` en `npm install` salvo conflicto documentado.

## Entornos
- **Desarrollo:** un proyecto de Supabase en la nube. No hay Docker ni stack local (ADR 0007).
- **Producción:** por definir; será un proyecto separado y nada se aplica sin aprobación.

## Vista de alto nivel
```
Angular (web/)  ──supabase-js──>  Supabase Cloud
  PrimeNG + Tailwind                ├─ Auth (un usuario)
  servicios por feature             ├─ PostgreSQL: tablas, vistas, RPC
                                    └─ RLS por owner_id
```

## Backend
Detalle en `docs/DATA_MODEL.md`. Resumen: tablas `catalogs`, `catalog_types`, `people`, `loans`, `loan_beneficiaries` y `payments`; vistas `v_loan_balances`, `v_loan_movements`, `v_loans_overview`, `v_loan_interest_periods`, `v_loan_alerts`, `v_loan_beneficiary_balances`, `v_report_loans`, `v_report_beneficiaries` y `v_report_currencies`; funciones `create_loan`, `update_loan`, `register_payment`, `void_payment`, `void_loan`, `get_report_summary`, `get_catalog_usage`, `fn_loan_interest_core`, `fn_loan_interest_ledger`, `fn_loan_payment_allocations`, `fn_loan_interest_summary`, `fn_loan_balance_at`, `fn_loan_beneficiaries_replace` y `today()`.

## Frontend
- Componentes standalone, estado con signals, RxJS solo cuando aporte. Angular 22 usa `OnPush` por defecto; no se declara `ChangeDetectionStrategy` salvo que haga falta `Eager`.
- Un servicio de datos por feature que encapsula `supabase-js`.
- Cada feature agrupa `components`, `models`, `services` y `validators`; añade `utils` (formato y apoyo) y `testing` (datos de prueba) solo cuando tiene archivos. No se crean carpetas vacías ni barriles de exportación.
- Una feature puede reutilizar modelos y utilidades de otra (pagos y reportes usan `loans/models` y `loans/utils`); no se duplican tipos ni formatos.
- Tipos generados desde el esquema de Supabase.
- Tailwind para layout y espaciado; PrimeNG para componentes (tablas, formularios, gráficos).
- Tema, orden de capas CSS, tokens y patrones visuales: ver `docs/UI_GUIDELINES.md`.
- PrimeNG 22 exige una licencia PrimeUI. La clave Community se lee de `environment.primeuiLicense`; el archivo `environment.ts` no se versiona y `environment.production.ts` lleva un placeholder. Sin clave válida, PrimeNG muestra un aviso “Invalid PrimeUI License”.

## Estructura del repositorio
```
prestapunto/
├── AGENTS.md
├── README.md
├── .env.qa.example        # Plantilla de credenciales externas de QA y Sonar
├── .agents/
│   ├── agents/            # subagentes
│   ├── skills/            # skills instaladas
│   └── mcp_config.example.json  # ejemplo versionado; el real está ignorado
├── docs/                  # documentación y decisions/
├── specs/                 # una carpeta por funcionalidad
├── scripts/
│   └── sonar.mjs          # análisis manual de SonarQube Cloud
├── sonar-project.properties
├── supabase/
│   ├── migrations/        # 001 a 019
│   ├── tests/             # pgTAP
│   ├── seed/              # dataset de QA y limpieza de datos de negocio
│   └── README.md
└── web/
    ├── e2e/               # Playwright Test
    ├── public/            # favicon y fuentes
    ├── src/app/
    │   ├── core/          # auth, forms, cliente Supabase, layout, tema y utilidades
    │   ├── features/      # una carpeta por funcionalidad
    │   │   └── <feature>/
    │   │       ├── components/   # pantallas y diálogos
    │   │       ├── models/       # interfaces y tipos
    │   │       ├── services/     # acceso a datos y stores
    │   │       ├── utils/        # formato y apoyo (si aplica)
    │   │       ├── validators/   # validación de formularios (si aplica)
    │   │       └── testing/      # datos de prueba compartidos (si aplica)
    │   └── shared/        # componentes y lógica de formularios reutilizable
    ├── package.json
    ├── playwright.config.ts
    └── karma.conf.js
```

## Decisiones
Registradas en `docs/decisions/` (ADR 0001 a 0010).
