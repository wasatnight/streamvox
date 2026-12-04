const endpoint = 'http://127.0.0.1:4783/v1';

export async function localRequest(path: string, init?: RequestInit) {
  const headers = new Headers(init?.headers);
  headers.set('X-StreamVox', 'local');
  const response = await fetch(endpoint + path, {
    ...init, headers, signal: init?.signal ?? AbortSignal.timeout(3000), credentials: 'omit',
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw Error(typeof body.detail === 'string' ? body.detail : 'request_failed');
  }
  return response;
}

export async function postLocal<T>(path: string, payload?: object, signal?: AbortSignal): Promise<T> {
  const response = await localRequest(path, {
    method: 'POST', body: payload ? JSON.stringify(payload) : undefined,
    headers: payload ? { 'Content-Type': 'application/json' } : undefined, signal,
  });
  return response.json();
}
