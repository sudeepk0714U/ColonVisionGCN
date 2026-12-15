export async function api(path, body, method = body ? 'POST' : 'GET') {
  const token = document.cookie
    .split('; ')
    .find((c) => c.startsWith('csrftoken='))
    ?.split('=')[1]
  const response = await fetch('/api/' + path, {
    method,
    body,
    headers: token ? { 'X-CSRFToken': token } : {},
    cache: 'no-store',
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    if (response.status === 401 && !path.startsWith('auth')) window.location.reload()
    throw new Error(data.error || 'Unable to complete the request. Please try again.')
  }
  return data
}
