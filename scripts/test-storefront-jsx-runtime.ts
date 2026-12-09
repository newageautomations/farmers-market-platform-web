import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dev } from 'astro';

const root = fileURLToPath(new URL('../', import.meta.url));
const storefront = resolve(root, 'apps/storefront');
const sharedFlow = resolve(
  root,
  'packages/ui/src/ApplicationFlow.tsx',
).replaceAll('\\', '/');
process.chdir(storefront);
process.argv.push('dev');
process.env.APP_ENV = 'dev';
process.env.NODE_ENV = 'development';
process.env.DEPLOYMENT_ENV = 'development';
process.env.ASTRO_TELEMETRY_DISABLED = '1';
process.env.ASTRO_DISABLE_UPDATE_CHECK = 'true';

const server = await dev({
  root: storefront,
  logLevel: 'error',
  server: { host: '127.0.0.1', port: 0 },
});
const origin = `http://127.0.0.1:${server.address.port}`;
const paths = [
  '/src/components/MarketCartLink.tsx',
  '/src/components/MarketApplication.tsx',
  `/@fs/${sharedFlow}`,
];

async function fetchModule(path: string) {
  const response = await fetch(new URL(path, origin));
  assert.equal(response.status, 200, path);
  return response.text();
}

async function runtimeFor(path: string) {
  const code = await fetchModule(path);
  const imported = code.match(
    /["']([^"']*\/react_jsx-dev-runtime\.js\?v=[^"']+)["']/,
  )?.[1];
  assert.ok(
    imported,
    `Expected a Vite development JSX runtime import in ${path}`,
  );
  return imported;
}

async function assertRuntime(path: string, stage: string) {
  const served = await fetchModule(path);
  assert.doesNotMatch(served, /jsxDEV\s*=\s*(void 0|undefined)/, stage);
  const file = resolve(storefront, '.' + new URL(path, origin).pathname);
  const { default: runtime } = await import(
    pathToFileURL(file).href + `?stage=${stage}`
  );
  assert.equal(typeof runtime?.jsxDEV, 'function', stage);
  assert.equal(
    runtime.jsxDEV('span', { children: 'Works' }, undefined, false).type,
    'span',
    stage,
  );
}

try {
  const runtimes = new Set(await Promise.all(paths.map(runtimeFor)));
  assert.equal(
    runtimes.size,
    1,
    'Storefront islands and shared UI should use one runtime',
  );
  const [runtime] = runtimes;
  assert.ok(runtime);
  await assertRuntime(runtime, 'before-build');
  const buildEnv = { ...process.env };
  delete buildEnv.NODE_ENV;
  execFileSync(
    process.execPath,
    [
      '--import',
      new URL('./frontend-build-environment.mjs', import.meta.url).href,
      resolve(root, 'node_modules/astro/bin/astro.mjs'),
      'build',
    ],
    { cwd: storefront, env: buildEnv, stdio: 'inherit' },
  );
  await assertRuntime(runtime, 'after-build');
  console.log(
    'Cart and application TSX use a callable development JSX runtime before and after a storefront build.',
  );
} finally {
  await server.stop();
}
