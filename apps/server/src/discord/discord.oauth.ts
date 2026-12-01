/**
 * Discord OAuth2: построение ссылки авторизации, обмен code → token,
 * получение профиля и списка гильдий пользователя.
 */

export interface DiscordTokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  scope: string;
}

export interface DiscordUser {
  id: string;
  username: string;
  global_name?: string | null;
}

export interface DiscordGuild {
  id: string;
  name: string;
}

const DISCORD_API = 'https://discord.com/api';

export function discordAuthUrl(
  clientId: string,
  redirectUri: string,
  state: string,
): string {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'identify guilds',
    state,
    prompt: 'consent',
  });
  return `https://discord.com/api/oauth2/authorize?${params}`;
}

export async function exchangeDiscordCode(args: {
  code: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}): Promise<DiscordTokenResponse> {
  const body = new URLSearchParams({
    client_id: args.clientId,
    client_secret: args.clientSecret,
    grant_type: 'authorization_code',
    code: args.code,
    redirect_uri: args.redirectUri,
  });
  const res = await fetch(`${DISCORD_API}/oauth2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Обмен code не удался: HTTP ${res.status} ${text.slice(0, 200)}`);
  }
  return (await res.json()) as DiscordTokenResponse;
}

export async function fetchDiscordUser(
  accessToken: string,
): Promise<DiscordUser> {
  const res = await fetch(`${DISCORD_API}/users/@me`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error(`Discord /users/@me: HTTP ${res.status}`);
  }
  return (await res.json()) as DiscordUser;
}

export async function fetchDiscordGuilds(
  accessToken: string,
): Promise<DiscordGuild[]> {
  const res = await fetch(`${DISCORD_API}/users/@me/guilds`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 401) {
    throw new Error('Токен Discord истёк — переподключите аккаунт');
  }
  if (!res.ok) {
    throw new Error(`Discord /users/@me/guilds: HTTP ${res.status}`);
  }
  const data = (await res.json()) as Array<{ id: string; name: string }>;
  return data.map(({ id, name }) => ({ id, name }));
}
