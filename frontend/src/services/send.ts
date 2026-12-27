/** Authenticated JSON request to the API. Throws an APIError-shaped Error on failure. */
export async function send<T = unknown>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const token = localStorage.getItem('token');
  const response = await fetch(`/api${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = undefined;
  }
  if (!response.ok || data === undefined) {
    throw Object.assign(new Error(data?.message || `Request failed with status ${response.status}`), {
      code: data?.error,
      details: data?.details,
      status: response.status,
    });
  }
  return data as T;
}
