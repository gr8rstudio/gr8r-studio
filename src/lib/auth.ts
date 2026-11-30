import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { db } from '@/db';
import { authSchema } from '@/db/schema';

function createAuth() {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error('BETTER_AUTH_SECRET must be set to at least 32 characters before serving auth.');
  }

  const appUrl = process.env.APP_URL ?? 'http://localhost:3000';
  return betterAuth({
    appName: 'ZYT Autopilot',
    baseURL: process.env.BETTER_AUTH_URL ?? appUrl,
    secret,
    trustedOrigins: [appUrl],
    database: drizzleAdapter(db, {
      provider: 'pg',
      schema: authSchema,
    }),
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false,
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
    },
  });
}

let authInstance: ReturnType<typeof createAuth> | undefined;

/** Create Better Auth only on a request, so production builds do not need runtime secrets. */
export function getAuth() {
  return (authInstance ??= createAuth());
}
