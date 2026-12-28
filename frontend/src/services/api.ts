const API_BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '');

/** Typed wrapper around the REST API (proxied to FastAPI by Vite, or configured via VITE_API_URL). */
export async function api<T>(path: string, init?: { method?: string; body?: unknown; signal?: AbortSignal }): Promise<T> {
  let response: Response;
  const body = init?.body;
  try {
    response = await fetch(`${API_BASE}/api${path}`, {
      method: init?.method ?? (body ? 'POST' : 'GET'),
      signal: init?.signal,
      headers: body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : undefined,
      body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
    });
  } catch (error) {
    if ((error as Error).name === 'AbortError') throw error;
    throw new Error('Cannot reach the backend. Is it running on port 8000?');
  }
  if (!response.ok) {
    const detail = await response.json().then((j) => j.detail).catch(() => null);
    throw new Error(typeof detail === 'string' ? detail : `Request failed (${response.status}). Is the backend running?`);
  }
  if (response.status === 204) return undefined as T;
  if (response.headers.get('content-type')?.includes('application/pdf')) return (await response.arrayBuffer()) as T;
  return (await response.json()) as T;
}
