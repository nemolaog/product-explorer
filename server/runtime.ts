import { z } from 'zod';
import { isIP } from 'node:net';
import { readFileSync } from 'node:fs';

const optional = (schema: z.ZodType<string>) =>
  z.preprocess(
    (value) => (value === '' ? undefined : value),
    schema.optional(),
  );
const schema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    HOST: z.string().min(1).default('127.0.0.1'),
    PORT: z.coerce.number().int().min(0).max(65535).default(3000),
    JWT_SECRET: optional(z.string().trim().min(32)),
    MONGO_URL: optional(
      z.string().regex(/^mongodb(?:\+srv)?:\/\/[^\s/]+\/[^\s/?]+(?:\?\S*)?$/),
    ),
    REDIS_URL: optional(z.string().regex(/^rediss?:\/\/[^\s/]+(?:\/\d*)?$/)),
    ADMIN_EMAIL: optional(z.email()),
    ADMIN_PASSWORD: optional(z.string().min(10).max(128)),
    TRUSTED_PROXY: optional(z.string().refine((value) => isIP(value) !== 0)),
    DEPLOY_TARGET: z.enum(['local', 'ec2']).default('local'),
  })
  .superRefine((env, ctx) => {
    const invalid = (name: string) =>
      ctx.addIssue({
        code: 'custom',
        path: [name],
        message: 'Invalid configuration',
      });
    if (env.NODE_ENV === 'production') {
      if (!env.MONGO_URL) invalid('MONGO_URL');
      if (!env.JWT_SECRET) invalid('JWT_SECRET');
    }
    if (env.DEPLOY_TARGET === 'ec2') {
      if (env.NODE_ENV !== 'production') invalid('NODE_ENV');
      if (!env.TRUSTED_PROXY) invalid('TRUSTED_PROXY');
      if (!env.MONGO_URL?.match(/^mongodb(?:\+srv)?:\/\/[^:@/]+:[^@/]+@/))
        invalid('MONGO_URL');
    }
    if (Boolean(env.ADMIN_EMAIL) !== Boolean(env.ADMIN_PASSWORD))
      invalid('ADMIN_EMAIL/ADMIN_PASSWORD');
  });
export function parseRuntime(env: NodeJS.ProcessEnv) {
  const values = { ...env };
  for (const key of ['MONGO_URL', 'JWT_SECRET']) {
    const path = env[key + '_FILE'];
    if (!path) continue;
    if (env[key]) throw Error('Conflicting sources for ' + key);
    try {
      values[key] = readFileSync(path, 'utf8').trim();
    } catch {
      throw Error('Cannot load ' + key + '_FILE');
    }
  }
  const result = schema.safeParse(values);
  if (!result.success)
    throw Error(
      'Invalid runtime configuration: ' +
        result.error.issues.map((i) => i.path.join('.')).join(', '),
    );
  return result.data;
}
export const runtime = parseRuntime(process.env);
