const API_BASE = ((import.meta.env.VITE_ACTIVITY_API as string | undefined) || 'http://127.0.0.1:8090/api').replace(/\/$/, '');
const TOKEN_KEY = 'qingrun.admin.token.v1';

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code = 'bad_request') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export function getToken(): string {
  try {
    return localStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setToken(token: string): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // 隐私模式下无法写入时，至少保证当前会话能继续使用内存里的 token。
  }
}

export function clearToken(): void {
  setToken('');
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers || {});
  if (init.body !== undefined && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  const token = getToken();
  if (token) headers.set('Authorization', 'Bearer ' + token);

  let response: Response;
  try {
    response = await fetch(API_BASE + path, { ...init, headers });
  } catch {
    throw new ApiError('连不上服务器，请检查网络后重试。', 0, 'network_error');
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401) clearToken();
    throw new ApiError(body.error || '请求失败，请稍后再试。', response.status, body.code);
  }
  return body as T;
}

export function apiGet<T>(path: string): Promise<T> {
  return apiRequest<T>(path, { method: 'GET' });
}

export function apiPost<T>(path: string, payload?: unknown): Promise<T> {
  return apiRequest<T>(path, { method: 'POST', body: payload === undefined ? '{}' : JSON.stringify(payload) });
}

export function apiPatch<T>(path: string, payload?: unknown): Promise<T> {
  return apiRequest<T>(path, { method: 'PATCH', body: payload === undefined ? '{}' : JSON.stringify(payload) });
}

export function apiDelete<T>(path: string): Promise<T> {
  return apiRequest<T>(path, { method: 'DELETE' });
}

export async function apiLogout(): Promise<void> {
  try {
    if (getToken()) await apiPost('/auth/logout');
  } catch {
    // 退出登录以本地清理为准，网络失败不阻塞。
  } finally {
    clearToken();
  }
}
