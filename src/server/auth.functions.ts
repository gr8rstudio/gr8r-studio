import { createServerFn } from '@tanstack/react-start';
import { getRequestHeaders } from '@tanstack/react-start/server';
import { getAuth } from './auth.server';

export const getCurrentSession = createServerFn({ method: 'GET' }).handler(async () => {
  return getAuth().api.getSession({ headers: getRequestHeaders() });
});

export const signOut = createServerFn({ method: 'POST' }).handler(async () => {
  return getAuth().api.signOut({ headers: getRequestHeaders() });
});
