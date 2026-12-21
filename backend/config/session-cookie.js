export function sessionCookieOptionsFor(nodeEnv) {
  const production = nodeEnv === 'production';

  return {
    httpOnly: true,
    secure: production,
    sameSite: production ? 'none' : 'lax',
    maxAge: 12 * 60 * 60 * 1000,
    path: '/'
  };
}

export function sessionCookieClearOptionsFor(nodeEnv) {
  const { maxAge: _maxAge, ...options } = sessionCookieOptionsFor(nodeEnv);
  return options;
}