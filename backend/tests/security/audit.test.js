import test from 'node:test';
import assert from 'node:assert/strict';

import {
  sanitizeAuditMetadata
} from '../../services/audit.service.js';

test('audit metadata redacts passwords', () => {
  const result = sanitizeAuditMetadata({
    username: 'artist',
    password: 'do-not-store'
  });

  assert.equal(result.username, 'artist');
  assert.equal(result.password, '[REDACTED]');
});

test('audit metadata redacts tokens and API keys', () => {
  const result = sanitizeAuditMetadata({
    accessToken: 'private-token',
    apiKey: 'private-key',
    action: 'artwork.publish'
  });

  assert.equal(result.accessToken, '[REDACTED]');
  assert.equal(result.apiKey, '[REDACTED]');
  assert.equal(result.action, 'artwork.publish');
});

test('audit metadata sanitizes nested objects', () => {
  const result = sanitizeAuditMetadata({
    user: {
      email: 'artist@example.com',
      sessionSecret: 'private'
    }
  });

  assert.equal(result.user.email, 'artist@example.com');
  assert.equal(result.user.sessionSecret, '[REDACTED]');
});

test('audit metadata limits excessive nesting', () => {
  const result = sanitizeAuditMetadata({
    a: { b: { c: { d: { e: { f: 'deep' } } } } }
  });

  assert.equal(result.a.b.c.d.e, '[MAX_DEPTH]');
});

test('audit metadata limits array size', () => {
  const result = sanitizeAuditMetadata(
    Array.from({ length: 50 }, (_, index) => index)
  );

  assert.equal(result.length, 30);
});

test('audit metadata limits string length', () => {
  const result = sanitizeAuditMetadata({
    description: 'x'.repeat(1500)
  });

  assert.equal(result.description.length, 1000);
});
