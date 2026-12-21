
let accessToken = null

export function getAccessToken() {
  return accessToken
}

export function setAccessToken(token) {
  if (
    typeof token !== 'string' ||
    token.trim().length === 0
  ) {
    throw new TypeError(
      'Access token must be a non-empty string.'
    )
  }

  accessToken = token
}

export function clearAccessToken() {
  accessToken = null
}

export function hasAccessToken() {
  return accessToken !== null
}
