# Calidad — SonarQube Cloud

Análisis estático y cobertura de la aplicación Angular en SonarQube Cloud (instancia EU,
`https://sonarcloud.io`). Es manual: no hay CI/CD ni análisis automático.

## Alcance

- Se analiza solo `web/src` (aplicación Angular).
- Se excluye `environment.ts` local, `web/e2e`, `web/dist` y los artefactos de cobertura.
- La cobertura se calcula con Karma y se publica desde `web/coverage/lcov.info`.
- El análisis de SonarQube Cloud debe estar en modo **CI-based** (ver [Automatic analysis](#automatic-analysis)).

## Requisitos

| Requisito | Detalle |
|---|---|
| Node.js | 22.12 o superior (el proyecto usa 26.x). |
| Chrome | Instalado; las pruebas usan `ChromeHeadless`. |
| Token de SonarQube Cloud | Token de organización; requiere el parámetro `organization` en la API. |
| `sonar.projectKey` y `sonar.organization` | `Rodolfo-Andre_presta-punto` y `rodolfo-andre`, en `sonar-project.properties` (raíz). |

## Token

El token **nunca** se versiona ni se pasa por parámetro. `scripts/sonar.mjs` lo lee de
`SONAR_TOKEN` y busca el valor, por este orden:

1. `PP_QA_ENV_FILE` (ruta explícita).
2. `%USERPROFILE%\.config\prestapunto\.env.qa` (mismo archivo que usa Playwright).
3. `.env` en la raíz del repositorio (ignorado por Git).

```
SONAR_TOKEN=tu-token-personal
```

La plantilla está en `.env.qa.example`. No pegues el token en el chat, en issues ni en el código.

## Ejecución

Desde la raíz del repositorio:

```powershell
node scripts/sonar.mjs
```

El comando:

1. Ejecuta `npm --prefix web run test:coverage` (pruebas unitarias, sin watch, con cobertura).
2. Ajusta las rutas del `lcov.info` a la raíz del repositorio.
3. Ejecuta `npx --yes @sonar/scan@5.1.0` y sube el análisis.

El scanner usa Java auto-provisionado; no hace falta instalar nada global. La primera
ejecución descarga el scanner y, si hace falta, el JRE.

## Dashboard

- Proyecto: `https://sonarcloud.io/project/overview?id=Rodolfo-Andre_presta-punto`
- Organización: `rodolfo-andre`.
- Revisa **Overall Code**, **New Code**, cobertura y quality gate.
- Para volver a analizar tras corregir: repite `node scripts/sonar.mjs`.

## Automatic analysis

SonarQube Cloud no permite convivir con un análisis basado en CI: si *Automatic Analysis*
está activo, el scanner falla. Desactívalo en **Administration → Analysis Method** del
proyecto (o con `POST /api/autoscan/activation?projectKey=<key>&enable=false`).

## Corrección de issues

1. Obtén los issues abiertos con la Web API v1 (token en la cabecera, nunca en la URL).
   Para consultas manuales, define `SONAR_TOKEN` en la sesión de PowerShell a partir del
   archivo de entorno (no lo pegues en la conversación):

```powershell
$token = $env:SONAR_TOKEN
Invoke-RestMethod -Headers @{ Authorization = "Bearer $token" } `
  -Uri 'https://sonarcloud.io/api/issues/search?organization=rodolfo-andre&componentKeys=Rodolfo-Andre_presta-punto&resolved=false&issueStatuses=OPEN,CONFIRMED&ps=500&additionalFields=rules&s=FILE_LINE'
```

2. Agrupa por archivo y prioriza por impacto (`BLOCKER`/`HIGH` primero). Los parámetros
   `types` y `severities` están obsoletos; usa `impactSeverities` e `impactSoftwareQualities`.
3. Corrige con cambios mínimos, sin refactors grandes ni cambios de lógica de negocio.
4. Verifica antes de cerrar: `npm --prefix web run build`, `npm --prefix web run lint` y
   `npm --prefix web run test:coverage`.
5. No marques falsos positivos ni issues riesgosos: repórtalos para decidir juntos.
6. Vuelve a ejecutar el análisis para confirmar que los issues desaparecen.

## Duplicaciones

El análisis informa la duplicación bajo **Overall Code → Duplications**. Para revisar
los bloques concretos hace falta un token **personal** (`SONAR_API_TOKEN`), porque el de
organización no tiene permiso de lectura de código:

```powershell
$token = $env:SONAR_API_TOKEN
Invoke-RestMethod -Headers @{ Authorization = "Bearer $token" } `
  -Uri 'https://sonarcloud.io/api/measures/component?component=Rodolfo-Andre_presta-punto&metricKeys=duplicated_lines_density,duplicated_lines,duplicated_blocks'
```

`api/duplications/show` devuelve los bloques de un componente; la clave va codificada en
la URL (`web/...`):

```powershell
$key = [uri]::EscapeDataString('Rodolfo-Andre_presta-punto:web/src/app/features/reports/components/reports.component.ts')
Invoke-RestMethod -Headers @{ Authorization = "Bearer $token" } `
  -Uri "https://sonarcloud.io/api/duplications/show?key=$key"
```

La API repite bloques solapados del mismo archivo: agrupa por combinación de archivo y
rango antes de refactorizar. Los cambios de refactor deben pasar `build`, `lint` y
`test:coverage` antes de volver a analizar.

## Dependency risks

Los riesgos de dependencias (SCA) se consultan con el token **personal** en la API v2,
no en la Web API v1:

```powershell
$token = $env:SONAR_API_TOKEN
Invoke-RestMethod -Headers @{ Authorization = "Bearer $token" } `
  -Uri 'https://api.sonarcloud.io/sca/issues-releases?projectKey=Rodolfo-Andre_presta-punto&branch=main&pageSize=200'
```

Cada elemento trae `severity`, `cvssScore`, `fixLevel`, el paquete (`release.packageName`),
su cadena de dependencias y las versiones corregidas (`versionOptions`). El detalle
(`/sca/issues-releases/{id}`) añade CVE, EPSS, `knownExploited` y descripción.

Estado tras la revisión: **19 de 30 riesgos cerrados** con actualizaciones compatibles
(`npm update` y un bump de tooling de ESLint) y **11 abiertos**, todos de desarrollo y
sin versión corregida asequible:

| Grupo | Riesgos | Motivo de no resolver |
|---|---|---|
| `uri-js`, `picomatch` (4.0.7 y 2.3.2), `braces` | 8 | Sin versión corregida publicada. |
| `minimatch@3`, `glob@7` | 2 | Solo se corrigen con majors que rompen Karma; requiere migrar a Vitest. |
| `msgpackr@1` | 1 | Fix en `2.x`, fuera del rango de `lmdb`; exigiría un `override` mayor. |

No se usa `npm audit fix --force`: introduce majors fuera de rango y no distingue el
alcance de desarrollo. Cualquier actualización debe pasar `build`, `lint` y
`test:coverage` y volver a analizar.

## Decisiones y notas

- El proyecto usa la instancia EU; no se define `sonar.region`.
- `web/package-lock.json` se versiona para que `npm ci` sea reproducible. Al versionarlo,
  Sonar cerró el issue `text:S8564` (dependencias impredecibles sin lockfile).
- El informe de cobertura se genera solo con las pruebas unitarias; los flujos E2E de
  Playwright no se incluyen.
- La rama de referencia es `main`.
- Tras el refactor de duplicación (utilidades compartidas en `web/src/app/core` y
  `web/src/app/shared`), el proyecto quedó con 0 líneas duplicadas y 0 issues abiertos.
- Los 19 Dependency risks resueltos eran transitivos de desarrollo (`eslint`, `karma`,
  `@angular/build`); no afectaban al bundle de producción.
