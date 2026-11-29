const TOKEN_KEY = 'qingrun.mobile.token.v1';

let memoryToken = '';

function storage(): Storage | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
}

export function getToken(): string {
  if (memoryToken) return memoryToken;
  const saved = storage()?.getItem(TOKEN_KEY) || '';
  memoryToken = saved;
  return saved;
}

export function setToken(token: string): void {
  memoryToken = token;
  storage()?.setItem(TOKEN_KEY, token);
}

export function clearToken(): void {
  memoryToken = '';
  storage()?.removeItem(TOKEN_KEY);
}

export function authHeaders(): Record<string, string> {
  const token = getToken();
  return token ? { Authorization: 'Bearer ' + token } : {};
}
