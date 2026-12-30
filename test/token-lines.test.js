import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseHistory } from '../src/index.js';

const isKept = (text) => parseHistory(JSON.stringify({ text, time: 1 }), (line) => line).length === 1;

test('a token on its own line or at the end of a line is skipped', () => {
  for (const text of ['token:\nabc123', 'use this token: qwerty\nthen run the tests', 'api key:\nqwerty', 'tokenı: qwerty']) {
    assert.ok(!isKept(text), text);
  }
});
