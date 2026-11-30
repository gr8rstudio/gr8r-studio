import { drizzleAdapter } from '@better-auth/drizzle-adapter';
import { betterAuth } from 'better-auth';
import { tanstackStartCookies } from 'better-auth/tanstack-start';
import * as schema from '../db/schema';
import { getDb } from './db.server';
import { requireEnv } from './env.server';

function createAuthInstance() {
  const baseURL = new URL(requireEnv('BETTER_AUTH_URL'));
  const secret = requireEnv('BETTER_AUTH_SECRET');
  if (secret.length < 32) {
    throw new Error('BETTER_AUTH_SECRET must contain at least 32 characters.');
  }

  return betterAuth({
    appName: 'Gr8r Studio',
    baseURL: baseURL.origin,
    secret,
    trustedOrigins: [baseURL.origin],
    database: drizzleAdapter(getDb(), {
      provider: 'pg',
      schema,
    }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 12,
      maxPasswordLength: 128,
    },
    plugins: [tanstackStartCookies()],
  });
}

type AuthInstance = ReturnType<typeof createAuthInstance>;
let authInstance: AuthInstance | undefined;

export function getAuth(): AuthInstance {
  authInstance ??= createAuthInstance();
  return authInstance;
}
