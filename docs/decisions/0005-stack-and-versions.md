# ADR 0005: Stack y política de versiones
**Estado:** Aceptada

**Contexto:** Se requiere la última versión estable compatible de cada tecnología, sin inventar versiones.
**Decisión:** Angular 22.2.x, PrimeNG 22.1.4, Tailwind CSS 4.3.5 con `tailwindcss-primeui`, Supabase. Las versiones se verificaron en el registro de npm el 7 de noviembre de 2026 y se vuelven a comprobar al crear el proyecto. TypeScript se fija en 6.0.x porque `@angular/build` exige `>=6.0 <6.1`, aunque la última de npm sea 7.x.
**Consecuencias:** Node debe cumplir `^22.22.3 || ^24.15.0 || >=26`; PrimeNG exige además `@angular/cdk` 22.1 o superior. No se actualiza TypeScript hasta que Angular lo permita.
