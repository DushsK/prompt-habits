import assert from 'node:assert/strict';
import { appendFile, mkdir, mkdtemp, rename, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { loadHistory, parseHistory } from '../src/index.js';

const isKept = (text) => parseHistory(JSON.stringify({ text, time: 1 }), (line) => line).length === 1;

test('skips prompts that contain a credential', () => {
  // Joined here so that secret scanners don't mistake these made-up values for real ones.
  const fake = (prefix) => prefix + 'abcdefghij'.repeat(3) + '1234567890';
  for (const text of [
    'connect to postgres://admin:hunter2@db.example.com/app',
    'use redis://:hunter2@localhost:6379',
    `curl -H "Authorization: Bearer ${fake('')}"`,
    `use ${fake('glpat-')}`,
    `use ${fake('hf_')}`,
    `use ${fake('npm_')}`,
    `use ${fake('ghp_')}`,
    `use ${fake('sk-')}`,
    'deploy with token=abc123secret',
  ]) {
    assert.ok(!isKept(text), text);
  }
});

test('keeps prompts that only look a little like one', () => {
  for (const text of [
    'summarize https://example.com:8080/a@b',
    'connect to postgres://localhost:5432/app',
    'add bearer authentication-middleware to the server',
    'run npm_config_registry',
    'explain how the token refresh works',
  ]) {
    assert.ok(isKept(text), text);
  }
});

test('skips a history file it cannot read and uses the rest', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'prompt-habits-'));
  t.after(() => rm(home, { recursive: true }));
  // A folder in place of the file: reading it fails for every user, root included.
  await mkdir(join(home, '.claude', 'history.jsonl'), { recursive: true });
  await mkdir(join(home, '.codex'));
  await writeFile(join(home, '.codex', 'history.jsonl'), JSON.stringify({ text: 'run the tests', ts: 1 }));
  const warn = t.mock.method(console, 'error', () => {});

  const entries = await loadHistory({ home });

  assert.deepEqual(entries.map((entry) => entry.text), ['run the tests']);
  assert.equal(warn.mock.callCount(), 1);
  assert.ok(warn.mock.calls[0].arguments[0].includes(join(home, '.claude', 'history.jsonl')));
});

test('an explicit home ignores history directories from the environment', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'prompt-habits-'));
  t.after(() => rm(home, { recursive: true }));
  await writeFile(join(home, 'history.jsonl'), JSON.stringify({
    text: 'run the tests', ts: 1, display: 'review the tests', timestamp: 1000,
  }));
  for (const key of ['CLAUDE_CONFIG_DIR', 'CODEX_HOME']) {
    const previous = process.env[key];
    t.after(() => {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    });
    process.env[key] = home;
  }
  assert.deepEqual(await loadHistory({ home }), []);
});

test('says nothing about a history file that does not exist', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'prompt-habits-'));
  t.after(() => rm(home, { recursive: true }));
  const warn = t.mock.method(console, 'error', () => {});

  assert.deepEqual(await loadHistory({ home }), []);
  assert.equal(warn.mock.callCount(), 0);
});


test('reuses parsed entries only while the history file is unchanged', async (t) => {
  const { createHistoryLoader } = await import('../src/history.js');
  const home = await mkdtemp(join(tmpdir(), 'prompt-habits-cache-'));
  t.after(() => rm(home, { recursive: true }));
  await mkdir(join(home, '.claude'));
  await mkdir(join(home, '.codex'));
  const claude = join(home, '.claude', 'history.jsonl');
  const codex = join(home, '.codex', 'history.jsonl');
  const line = (display) => JSON.stringify({ display, timestamp: 1000 }) + '\n';
  await writeFile(claude, line('review the tests') + line('deploy with token=abc123secret'));
  await writeFile(codex, JSON.stringify({ text: 'run the tests', ts: 1 }));
  const load = createHistoryLoader({ home });

  const first = await load();
  const second = await load();
  assert.deepEqual(second.map((entry) => entry.text), ['review the tests', 'run the tests']);
  assert.equal(second[0], first[0]);
  assert.equal(second[1], first[1]);

  await appendFile(claude, line('check formatting'));
  const appended = await load();
  assert.deepEqual(appended.map((entry) => entry.text), ['review the tests', 'check formatting', 'run the tests']);
  assert.notEqual(appended[0], first[0]);
  assert.equal(appended[2], first[1]);

  const oldTime = new Date('2020-01-01');
  await writeFile(claude, line('review the tests'));
  await utimes(claude, oldTime, oldTime);
  const beforeReplacement = await load();
  const replacement = join(home, '.claude', 'replacement');
  // Same byte length and modification time, but a different file.
  await writeFile(replacement, line('review the files'));
  await utimes(replacement, oldTime, oldTime);
  await rename(replacement, claude);
  const replaced = await load();
  assert.equal(replaced[0].text, 'review the files');
  assert.notEqual(replaced[0], beforeReplacement[0]);

  await rm(claude);
  assert.deepEqual((await load()).map((entry) => entry.text), ['run the tests']);
  await mkdir(claude);
  const warn = t.mock.method(console, 'error', () => {});
  assert.deepEqual((await load()).map((entry) => entry.text), ['run the tests']);
  assert.equal(warn.mock.callCount(), 1);
  await rm(claude, { recursive: true });
  await writeFile(claude, line('review the files'));
  const recreated = await load();
  assert.equal(recreated[0].text, 'review the files');
  assert.notEqual(recreated[0], replaced[0]);
  assert.equal(recreated[1], first[1]);
});

test('a colon after token needs a value that looks like a credential', () => {
  for (const text of [
    'fix the token: refresh bug',
    'explain the api key: rotation policy',
  ]) {
    assert.ok(isKept(text), text);
  }
  const fake = (prefix) => prefix + 'abcdefghij'.repeat(2) + '1234567890';
  for (const text of [
    'set token: abc123secret',
    'use password: hunter2',
    'update the password: reset flow docs',
    'my password: qwerty',
    'set password: letmein',
    'set token: longsecretvalue',
    'set token: qwerty',
    'api key: 9f8e7d6c5b4a',
    `use token: ${fake('')}`,
  ]) {
    assert.ok(!isKept(text), text);
  }
  // An equals sign stays a credential even when the value looks harmless.
  assert.ok(!isKept('set token=refresh'));
});
