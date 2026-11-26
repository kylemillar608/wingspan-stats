import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveSource } from '../js/source.js';
import { CONFIG } from '../js/config.js';
import { LoadError } from '../js/loader.js';

const ID = '2PACX-1vRyDjPZ6U7BpBzXtLuh7TCDPEns6BEso8E4c1jOIFcJ6CDlIOFlzaR1IfIHbsDQUqrkhNgzWPA8n18Q';

test('no ?sheet= uses our sheet from config', () => {
  for (const search of ['', '?demo', '?sheet=']) {
    const s = resolveSource(search);
    assert.equal(s.isDefault, true);
    assert.equal(s.csvUrl, CONFIG.csvUrl);
    assert.equal(s.sheetUrl, CONFIG.sheetUrl);
    assert.equal(s.query, '');
  }
});

test('?sheet= builds the published CSV and view links', () => {
  const s = resolveSource(`?sheet=${ID}`);
  assert.equal(s.isDefault, false);
  assert.equal(s.error, null);
  assert.equal(s.csvUrl, `https://docs.google.com/spreadsheets/d/e/${ID}/pub?gid=0&single=true&output=csv`);
  assert.equal(s.sheetUrl, `https://docs.google.com/spreadsheets/d/e/${ID}/pubhtml?gid=0&single=true`);
  assert.equal(s.query, `sheet=${ID}`);
});

test('&gid= picks another tab and is kept on links', () => {
  const s = resolveSource(`?sheet=${ID}&gid=12345`);
  assert.match(s.csvUrl, /pub\?gid=12345&single=true&output=csv$/);
  assert.equal(s.query, `sheet=${ID}&gid=12345`);
});

test('anything other than a bare published ID is refused', () => {
  for (const bad of [
    'https://evil.example/x.csv',
    '1pz7voYnfaIormEAxs-dY9fVCyrMU4At46eDB5UH03GM', // edit ID, not the published one
    `${ID}/pub`,
    `${ID}?x=1`,
    '2PACX-short',
  ]) {
    const s = resolveSource(`?sheet=${encodeURIComponent(bad)}`);
    assert.equal(s.csvUrl, null, bad);
    assert.ok(s.error instanceof LoadError, bad);
  }
  assert.ok(resolveSource(`?sheet=${ID}&gid=abc`).error instanceof LoadError);
});
