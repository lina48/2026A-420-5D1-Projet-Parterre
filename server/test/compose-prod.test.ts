import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const required = ['JWT_SECRET', 'INITIAL_ADMIN_PASSWORD', 'DEMO_SPECTATOR_PASSWORD'];
// Des valeurs bidon, seulement pour le test.
const fake = Object.fromEntries(required.map((name) => [name, `valeur-de-test-${name}`]));

/** Lance `docker compose config` en production avec un .env temporaire (jamais le vrai .env). */
function prodConfig(values: Record<string, string>) {
  const folder = mkdtempSync(join(tmpdir(), 'parterre-'));
  const envFile = join(folder, 'test.env');
  writeFileSync(envFile, Object.entries(values).map(([name, value]) => `${name}=${value}`).join('\n'));
  // Les variables du terminal passeraient avant le fichier : on les retire.
  const env = { ...process.env };
  for (const name of required) delete env[name];
  const result = spawnSync(
    'docker',
    ['compose', '--env-file', envFile, '-f', 'docker-compose.yml', '-f', 'deploy/compose.prod.yml', 'config', '--quiet'],
    { env, encoding: 'utf8' },
  );
  rmSync(folder, { recursive: true, force: true });
  return result;
}

test('la configuration de production passe quand les trois secrets sont là', () => {
  const result = prodConfig(fake);
  assert.equal(result.status, 0, result.stderr);
});

for (const name of required) {
  test(`la configuration de production refuse ${name} absent`, () => {
    const values = { ...fake };
    delete values[name];
    const result = prodConfig(values);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, new RegExp(name));
  });

  test(`la configuration de production refuse ${name} vide`, () => {
    const result = prodConfig({ ...fake, [name]: '' });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, new RegExp(name));
  });
}