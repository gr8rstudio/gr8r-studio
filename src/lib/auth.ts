import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { db } from '../db/index.js';
import { accounts, sessions, users, verifications } from '../db/schema.js';

const devSecret = 'zyt-local-development-secret-change-before-deploy';
const appUrl = process.env.APP_URL || 'http://localhost:5173';
const authUrl = process.env.BETTER_AUTH_URL || appUrl;

if (
  process.env.NODE_ENV === 'production' &&
  (!process.env.BETTER_AUTH_SECRET || process.env.BETTER_AUTH_SECRET.length < 32 || process.env.BETTER_AUTH_SECRET.startsWith('replace-'))
) {
  throw new Error('Set BETTER_AUTH_SECRET to a private value of at least 32 characters in production.');
}

export const auth = betterAuth({
  appName: 'ZYT Workspace',
  baseURL: authUrl,
  secret: process.env.BETTER_AUTH_SECRET || devSecret,
  trustedOrigins: [...new Set([appUrl, authUrl, ...(process.env.NODE_ENV === 'production' ? [] : ['http://localhost:5173', 'http://localhost:3000'])])],
  database: drizzleAdapter(db, {
    provider: 'pg',
    schema: {
      user: users,
      session: sessions,
      account: accounts,
      verification: verifications,
    },
  }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 10,
  },
  advanced: {
    useSecureCookies: process.env.NODE_ENV === 'production',
  },
});
