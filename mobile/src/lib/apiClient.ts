import { authHeaders, clearToken } from '@/lib/session';

export const API_BASE = (process.env.EXPO_PUBLIC_ACTIVITY_API || 'http://127.0.0.1:8090/api').replace(/\/$/, '');
export const ADMIN_URL = (process.env.EXPO_PUBLIC_ADMIN_URL || 'https://admin.rununion.club').replace(/\/$/, '');

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export async function apiRequest<T>(path: string, init?: { method?: string; body?: string }): Promise<T> {
  let response: Response;
  try {
    response = await fetch(API_BASE + path, {
      method: init?.method ?? 'GET',
      headers: {
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...authHeaders(),
      },
      body: init?.body,
    });
  } catch {
    throw new ApiError(0, 'network', '连不上服务器，请检查网络后重试。');
  }

  const payload = (await response.json().catch(() => null)) as (T & { error?: string; code?: string }) | null;
  if (response.status === 401) clearToken();
  if (!response.ok) {
    throw new ApiError(response.status, payload?.code ?? 'bad_request', payload?.error ?? '服务器返回了错误。');
  }
  return payload as T;
}
