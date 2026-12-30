import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const CLI = fileURLToPath(new URL('../src/cli.js', import.meta.url));

const prefix = 'a'.repeat(58) + '👩🏽‍💻';
const saved = {
  review: 'fix the bug\r\n\r\n  then run the tests {number}',
  exact: 'a'.repeat(59) + '🚀',
  long: prefix + ' review the diff',
};
const client = new Client({ name: 'test', version: '1.0.0' });
let home;
let titles;

before(async () => {
  home = await mkdtemp(join(tmpdir(), 'prompt-habits-title-'));
  await mkdir(join(home, '.prompt-habits'));
  await writeFile(join(home, '.prompt-habits', 'store.json'), JSON.stringify({ saved }));
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  delete env.CLAUDE_CONFIG_DIR;
  delete env.CODEX_HOME;
  delete env.GEMINI_CLI_HOME;
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [CLI, 'mcp'], env }));
  const { prompts } = await client.listPrompts();
  titles = Object.fromEntries(prompts.map(({ name, title }) => [name, title]));
});

after(async () => {
  await client.close();
  await rm(home, { recursive: true, force: true });
});

test('the title fits on one line and the prompt keeps its line breaks', async () => {
  assert.equal(titles.review, 'fix the bug then run the tests {number}');
  const prompt = await client.getPrompt({ name: 'review', arguments: { number: '42' } });
  assert.equal(prompt.messages[0].content.text, saved.review.replace('{number}', '42'));
});

test('a title of exactly 60 characters keeps its final emoji', () => {
  assert.equal(titles.exact, saved.exact);
});

test('a long title ends in an ellipsis without splitting a joined emoji', async () => {
  assert.equal(titles.long, prefix + '…');
  assert.equal((await client.getPrompt({ name: 'long' })).messages[0].content.text, saved.long);
});
