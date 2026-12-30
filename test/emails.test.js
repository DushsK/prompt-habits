import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fillTemplate, keyOf, toTemplate } from '../src/index.js';

test('email addresses become {email}', () => {
  assert.equal(toTemplate('send the report to ali@example.com'), 'send the report to {email}');
  assert.equal(toTemplate('send the report to ayse@example.com'), 'send the report to {email}');
  assert.equal(toTemplate('mail first.last+tag@sub.example.co.uk now'), 'mail {email} now');
  assert.equal(keyOf('send the report to ali@example.com'), keyOf('send the report to ayse@example.com'));
});

test('package names and plain text are not emails', () => {
  assert.equal(toTemplate('install @types/node'), 'install @types/node');
  assert.equal(toTemplate('ask @ali about it'), 'ask @ali about it');
  assert.equal(toTemplate('explain foo@'), 'explain foo@');
  assert.equal(toTemplate('update lodash@4.17.21 now'), 'update lodash@{version} now');
  assert.equal(toTemplate('install @angular/core@17.0.1'), 'install @angular/core@{version}');
});

test('an address in quotes stays quoted text', () => {
  assert.equal(toTemplate('rename "a@b.com" to "foo"'), 'rename {text} to {text2}');
});

test('fillTemplate fills {email} and numbers later emails', () => {
  assert.equal(fillTemplate('send {email} and {email2}', { email: 'a@b.co', email2: 'c@d.co' }), 'send a@b.co and c@d.co');
});
