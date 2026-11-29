export async function authRequest(path, body) {
  let response;
  try {
    response = await fetch(`/api/auth/${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      credentials: 'same-origin',
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error('Cannot reach the server. Please try again.');
  }
  const data = response.status === 204 ? {} : await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.message || 'The server is unavailable. Please try again.');
    error.status = response.status;
    throw error;
  }
  // These answer with a message instead of a signed-in user.
  const noUser = ['logout', 'forgot-password', 'reset-password', 'verify-email', 'resend-verification', 'delete-account'].includes(path);
  if (!noUser && (!data.user || !Number.isInteger(data.user.id))) {
    throw new Error('The server returned an invalid response. Please try again.');
  }
  return data;
}
