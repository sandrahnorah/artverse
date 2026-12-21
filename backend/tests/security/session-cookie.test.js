import test from 'node:test';
import assert from 'node:assert/strict';

import {
  sessionCookieClearOptionsFor,
  sessionCookieOptionsFor
} from '../../config/session-cookie.js';

test('production session cookies support cross-site HTTPS requests securely', () => {
  assert.deepEqual(sessionCookieOptionsFor('production'), {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    maxAge: 12 * 60 * 60 * 1000,
    path: '/'
  });
});

test('development session cookies remain secure against cross-site requests by default', () => {
  assert.deepEqual(sessionCookieOptionsFor('development'), {
    httpOnly: true,
    secure: false,
    sameSite: 'lax',
    maxAge: 12 * 60 * 60 * 1000,
    path: '/'
  });
});

test('logout clears production cookies using matching security attributes without max-age', () => {
  assert.deepEqual(sessionCookieClearOptionsFor('production'), {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/'
  });
});