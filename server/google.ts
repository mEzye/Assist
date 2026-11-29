import { createRemoteJWKSet, jwtVerify } from 'jose';
const base = 'https://oauth2.googleapis.com/token';
const client = () => process.env.GOOGLE_CLIENT_ID || '';
export const appOrigin = new URL(process.env.APP_URL || `http://localhost:${process.env.PORT || 3000}`);
export const googleCallbackPath = '/auth/google/callback';
const redirect = () => new URL(googleCallbackPath, appOrigin).href;
export const authUrl = (state: string) => {
  const u = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  u.search = new URLSearchParams({
    client_id: client(),
    redirect_uri: redirect(),
    response_type: 'code',
    scope: 'openid email profile',
    state,
    access_type: 'online',
    prompt: 'select_account',
    include_granted_scopes: 'false',
  }).toString();
  return u.toString();
};
async function token(params: Record<string, string>) {
  const r = await fetch(base, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      ...params,
      client_id: client(),
      client_secret: process.env.GOOGLE_CLIENT_SECRET || '',
    }),
  });
  const j: any = await r.json();
  if (!r.ok) throw new Error(j.error || 'Google token error');
  return j;
}
export async function exchange(code: string) {
  const t = await token({
    code,
    redirect_uri: redirect(),
    grant_type: 'authorization_code',
  });
  const { payload } = await jwtVerify(
    t.id_token,
    createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs')),
    {
      issuer: ['https://accounts.google.com', 'accounts.google.com'],
      audience: client(),
    },
  );
  if (!payload.email_verified || !payload.sub)
    throw new Error('Google email not verified');
  return {
    subject: payload.sub,
    name: String(payload.name || payload.email || ''),
    email: String(payload.email || ''),
  };
}
