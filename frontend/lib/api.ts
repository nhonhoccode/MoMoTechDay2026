import { deleteAssistantSessions } from './assistant-sessions';

export const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL || '/api/v1';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export function authHeaders(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  const token = window.localStorage.getItem('trustlens_token');
  const headers: Record<string,string> = token ? { Authorization: `Bearer ${token}` } : {};
  const match = window.location.pathname.match(/^\/verification\/([^/]+)/);
  const guest = match && window.sessionStorage.getItem(`antam_guest_${match[1]}`);
  if (guest) headers['X-Session-Guest'] = guest;
  return headers;
}

async function handle<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const body = await res.json();
      detail = body?.detail
        ? typeof body.detail === 'string'
          ? body.detail
          : JSON.stringify(body.detail)
        : detail;
    } catch {
      /* non-JSON error body */
    }
    throw new ApiError(detail, res.status);
  }
  return (await res.json()) as T;
}

export async function apiGet<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    cache: 'no-store',
    credentials: 'include',
    headers: { ...authHeaders(), ...(init?.headers || {}) },
  });
  return handle<T>(res);
}

export async function apiPost<T>(path: string, body: unknown, init?: Pick<RequestInit, 'signal'>): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    method: 'POST',
    cache: 'no-store',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify(body),
  });
  return handle<T>(res);
}

export async function apiPatch<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    method: 'PATCH',
    cache: 'no-store',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify(body),
  });
  return handle<T>(res);
}

export async function apiUpload<T>(path: string, file: File): Promise<T> {
  const form = new FormData();
  form.append('file', file);
  const res = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    cache: 'no-store',
    credentials: 'include',
    headers: { ...authHeaders() },
    body: form,
  });
  return handle<T>(res);
}

export function saveSession(token: string, user: any) {
  window.localStorage.setItem('trustlens_token', token);
  window.localStorage.setItem('trustlens_user', JSON.stringify(user));
}

export function clearSession() {
  window.localStorage.removeItem('trustlens_token');
  window.localStorage.removeItem('trustlens_user');
}

/** Signing out on purpose: take the on-device chat history with it.
 *
 * Those chats describe situations the user was worried about, and they sit in
 * localStorage unencrypted. On a shared browser, leaving them behind after an
 * explicit sign-out hands them to the next person. Passive token expiry keeps
 * them on purpose — the same person is still there and will sign back in. */
export function logout() {
  try {
    const raw = window.localStorage.getItem('trustlens_user');
    const id = raw ? JSON.parse(raw)?.id : null;
    if (typeof id === 'string') deleteAssistantSessions(id);
  } catch {
    /* signing out proceeds even when the cached account is unreadable */
  }
  clearSession();
}

export function currentUser(): any | null {
  if (typeof window === 'undefined') return null;
  try {
    const token = window.localStorage.getItem('trustlens_token');
    const raw = window.localStorage.getItem('trustlens_user');
    if (!token || !raw) return null;

    // The user cache can outlive a token (for example, after browser storage
    // was only partially cleared). Do not show an authenticated UI in that case.
    const parts = token.split('.');
    if (parts.length !== 3) {
      clearSession();
      return null;
    }
    const encodedPayload = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(
      window.atob(encodedPayload.padEnd(Math.ceil(encodedPayload.length / 4) * 4, '=')),
    );
    if (typeof payload.exp !== 'number' || payload.exp * 1000 <= Date.now()) {
      clearSession();
      return null;
    }

    const user = JSON.parse(raw);
    return user && typeof user.id === 'string' ? user : null;
  } catch { return null; }
}

export async function apiDelete(path: string): Promise<void> {
  const res = await fetch(`${API_BASE}${path}`, { method:'DELETE', credentials:'include', headers:authHeaders() });
  if (!res.ok) await handle(res);
}
export async function invitationQr(id:string, token:string): Promise<string> {
  const res=await fetch(`${API_BASE}/sessions/${id}/qr`, {method:'POST',credentials:'include',headers:{'Content-Type':'application/json',...authHeaders()},body:JSON.stringify({token})});
  if(!res.ok) await handle(res);
  return URL.createObjectURL(await res.blob());
}
