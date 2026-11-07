import { test } from 'node:test';
import assert from 'node:assert/strict';
import { interpretCsv } from '../js/data.js';
import { computeStats } from '../js/stats.js';
import { computeAwards } from '../js/awards.js';
import { honours } from '../js/periods.js';
import { LOG, STRICT, TODAY } from './fixtures.js';

const data = interpretCsv(LOG, STRICT);
const awards = computeAwards(computeStats(data), { honours: honours(data, TODAY) });
const byId = Object.fromEntries(awards.map((a) => [a.id, a]));
const rows = (id) => byId[id].standings.map((r) => [r.rank, r.player, r.valueText, r.detail]);

test('every award ranks all three players, and 1st place matches the holders', () => {
  for (const a of awards) {
    assert.deepEqual(a.standings.map((r) => r.player).sort(), ['Alex', 'Connor', 'Jen'], a.id);
    if (a.holders.length) {
      assert.deepEqual(a.standings.filter((r) => r.rank === 1).map((r) => r.player).sort(), a.holders.map((h) => h.player).sort(), a.id);
    }
  }
});

test('Ring Chaser standings: rings, then Player of the Month titles', () => {
  assert.deepEqual(rows('ring-chaser'), [
    [1, 'Connor', '1 ring', 'Q3 2026 · 2× Player of the Month'],
    [2, 'Jen', '0 rings', '1× Player of the Month'],
    [3, 'Alex', '0 rings', ''],
  ]);
});

test('game records rank each player’s own best or worst', () => {
  assert.deepEqual(rows('high-flyer'), [[1, 'Connor', '137 pts', 'Game 4'], [2, 'Alex', '123 pts', 'Game 7'], [3, 'Jen', '118 pts', 'Game 9']]);
  assert.deepEqual(rows('grounded-bird'), [[1, 'Alex', '78 pts', 'Game 17'], [2, 'Jen', '83 pts', 'Game 11'], [3, 'Connor', '98 pts', 'Games 1 & 6']]);
  assert.deepEqual(rows('nemesis'), [
    [1, 'Connor', '+12 net', '16–4 over Alex'],
    [2, 'Jen', '+4 net', '11–7, 2 ties over Alex'],
    [3, 'Alex', '−4 net', '7–11, 2 ties vs Jen'],
  ]);
});

test('ties share a rank (1, 1, 3) and zero counts have no empty detail', () => {
  assert.deepEqual(rows('dynasty').map((r) => r[0]), [1, 1, 3]);
  assert.deepEqual(rows('apex-predator'), [[1, 'Connor', '2 blowouts', 'Games 10 & 13'], [2, 'Jen', '0 blowouts', ''], [2, 'Alex', '0 blowouts', '']]);
});

test('players who can’t qualify yet are listed last with the reason', () => {
  const d = interpretCsv('Date,A,B,C,Winner\n1/5/2026,100,90,80,A\n1/12/2026,110,95,85,A\n1/19/2026,120,99,89,A\n', STRICT);
  const a = Object.fromEntries(computeAwards(computeStats(d)).map((x) => [x.id, x]));
  assert.deepEqual(a.rock.standings.map((r) => [r.rank, r.note]), [[null, '3 of 5 games needed'], [null, '3 of 5 games needed'], [null, '3 of 5 games needed']]);
  assert.deepEqual(a.unlucky.standings.map((r) => [r.rank, r.player, r.note]), [[1, 'B', undefined], [2, 'C', undefined], [null, 'A', 'hasn’t lost yet']]);
  assert.deepEqual(a.underdog.standings.map((r) => [r.player, r.note]), [['A', undefined], ['B', 'no wins yet'], ['C', 'no wins yet']]);
  assert.deepEqual(a.destroyer.standings.map((r) => [r.rank, r.player]), [[1, 'A'], [null, 'B'], [null, 'C']]);
});
