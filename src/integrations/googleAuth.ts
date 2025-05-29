// Resolves Google API authentication via Service Account JSON or OAuth2 refresh token credentials.
import fs from 'node:fs/promises';
import { google } from 'googleapis';

interface ServiceAccountJson {
  client_email?: string;
  private_key?: string;
}

export function hasGoogleCredentialsConfigured(): boolean {
  const hasServiceAccount = Boolean(process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim());
  const hasOAuth = Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() &&
      process.env.GOOGLE_CLIENT_SECRET?.trim() &&
      process.env.GOOGLE_REFRESH_TOKEN?.trim(),
  );
  return hasServiceAccount || hasOAuth;
}

export async function resolveGoogleAuth(scopes: string[]) {
  const rawServiceAccount = process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim();
  if (rawServiceAccount) {
    const credentials: ServiceAccountJson = rawServiceAccount.startsWith('{')
      ? (JSON.parse(rawServiceAccount) as ServiceAccountJson)
      : (JSON.parse(await fs.readFile(rawServiceAccount, 'utf8')) as ServiceAccountJson);

    if (!credentials.client_email || !credentials.private_key) {
      throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON must contain client_email and private_key');
    }

    return new google.auth.JWT({
      email: credentials.client_email,
      key: credentials.private_key,
      scopes,
    });
  }

  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  const refreshToken = process.env.GOOGLE_REFRESH_TOKEN?.trim();

  if (clientId && clientSecret && refreshToken) {
    const oauth2 = new google.auth.OAuth2(clientId, clientSecret);
    oauth2.setCredentials({ refresh_token: refreshToken });
    return oauth2;
  }

  throw new Error(
    'Google API credentials are not configured. Set GOOGLE_SERVICE_ACCOUNT_JSON or GOOGLE_CLIENT_ID/GOOGLE_CLIENT_SECRET/GOOGLE_REFRESH_TOKEN.',
  );
}
