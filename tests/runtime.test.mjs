import { test, expect } from 'vitest';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
const { parseRuntime } = createRequire(import.meta.url)(
  '../.server/server/runtime.js',
);
test('production refuses to listen without persistent storage even with a valid JWT secret', () => {
  const JWT_SECRET = randomUUID();
  const child = spawnSync(process.execPath, ['.server/server/main.js'], {
    env: { NODE_ENV: 'production', PORT: '0', JWT_SECRET },
    encoding: 'utf8',
    timeout: 12000,
  });
  expect(child.error).toBeUndefined();
  expect(child.status).toBe(1);
  expect(child.stderr).toContain('MONGO_URL');
  expect(child.stderr).not.toContain(JWT_SECRET);
}, 15000);
test('validate runtime modes, secrets, MongoDB URL, port and trusted proxy', () => {
  const prod = {
    NODE_ENV: 'production',
    JWT_SECRET: randomUUID(),
    MONGO_URL: 'mongodb://localhost:27017/explorer',
  };
  for (const NODE_ENV of ['development', 'test'])
    expect(parseRuntime({ NODE_ENV }).MONGO_URL).toBeUndefined();
  for (const invalid of [
    { JWT_SECRET: 'short' },
    { MONGO_URL: '  ' },
    { MONGO_URL: 'http://localhost/db' },
    { TRUSTED_PROXY: 'true' },
    { PORT: '65536' },
    { ADMIN_EMAIL: 'demo@example.test' },
    { REDIS_URL: 'not-redis' },
    { DEPLOY_TARGET: 'ec2', TRUSTED_PROXY: '172.30.0.2' },
  ])
    expect(() => parseRuntime({ ...prod, ...invalid })).toThrow(
      /Invalid runtime configuration/,
    );
  expect(parseRuntime(prod).NODE_ENV).toBe('production');
});
