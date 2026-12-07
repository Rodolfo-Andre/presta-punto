// Ejecuta las pruebas con cobertura y el análisis de SonarQube Cloud.
// Uso: node scripts/sonar.mjs (desde la raíz del repositorio).
// El token se lee de SONAR_TOKEN, cargado desde un archivo de entorno local.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const lcovPath = join(repoRoot, 'web', 'coverage', 'lcov.info');
const propertiesPath = join(repoRoot, 'sonar-project.properties');

// Mismo archivo de entorno local que usa Playwright; `.env` en la raíz es la alternativa.
const envCandidates = [
  process.env.PP_QA_ENV_FILE,
  join(homedir(), '.config', 'prestapunto', '.env.qa'),
  join(repoRoot, '.env'),
]
  .filter(Boolean)
  .map((file) => resolve(repoRoot, file));
const envFile = envCandidates.find((file) => existsSync(file));

if (envFile) {
  process.loadEnvFile(envFile);
}

if (!process.env.SONAR_TOKEN) {
  console.error('Falta SONAR_TOKEN. Defínelo en el archivo de entorno local (ver docs/QUALITY.md).');
  process.exit(1);
}

if (!existsSync(propertiesPath)) {
  console.error('No se encontró sonar-project.properties en la raíz del repositorio.');
  process.exit(1);
}

if (/<[A-Z_]+>/.test(readFileSync(propertiesPath, 'utf8'))) {
  console.error('Completa sonar.organization y sonar.projectKey en sonar-project.properties.');
  process.exit(1);
}

function run(command) {
  const isWindows = process.platform === 'win32';
  const [file, args] = isWindows
    ? [process.env.ComSpec ?? 'cmd.exe', ['/d', '/s', '/c', command]]
    : ['sh', ['-c', command]];
  const result = spawnSync(file, args, { cwd: repoRoot, stdio: 'inherit' });

  if (result.error) {
    throw result.error;
  }

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

console.log('1/2 Pruebas unitarias con cobertura...');
run('npm --prefix web run test:coverage');

// Sonar resuelve las rutas del lcov desde la raíz del repositorio; Karma las
// genera relativas a web/ y con separadores de Windows.
if (existsSync(lcovPath)) {
  const content = readFileSync(lcovPath, 'utf8').replace(/^SF:(.*)$/gm, (_, file) => {
    const posix = file.trim().replace(/\\/g, '/');
    return `SF:${posix.startsWith('web/') ? posix : `web/${posix}`}`;
  });
  writeFileSync(lcovPath, content);
}

console.log('2/2 Análisis con SonarQube Cloud...');
run('npx --yes @sonar/scan@5.1.0');

console.log('Listo. Revisa los resultados en https://sonarcloud.io');
