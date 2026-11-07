// Hall of Fame. Each award returns every tied record holder, plus
// `standings`: every player's own value for that award, best first.

import { RULES } from './rules.js';
import { fmtAvg, fmtInt, fmtSigned, gameList, gameRange, listNames, plural } from './fmt.js';

const EPS = 1e-9;

// Keep the items whose value is the best (max or min). Null values never win.
function best(items, dir = 'max') {
  const valid = items.filter((i) => i.value != null && Number.isFinite(i.value));
  if (!valid.length) return { value: null, items: [] };
  const value = dir === 'max' ? Math.max(...valid.map((i) => i.value)) : Math.min(...valid.map((i) => i.value));
  return { value, items: valid.filter((i) => Math.abs(i.value - value) < EPS) };
}

// Game-level records (one item per player per game) → one holder per player.
function groupByPlayer(items, describe) {
  const by = new Map();
  for (const it of items) {
    if (!by.has(it.player)) by.set(it.player, []);
    by.get(it.player).push(it);
  }
  return [...by.entries()].map(([player, its]) => ({ player, detail: describe(its) }));
}

const runsText = (runs) => runs.map((r) => gameRange(r.from, r.to)).join(' and ');

// Everyone's standing, best first. Equal values share a rank (1, 1, 3);
// players without a value come last, with `note` saying why.
function rank(rows, dir) {
  const has = (r) => r.value != null && Number.isFinite(r.value);
  const valid = rows.filter(has).sort((a, b) => (dir === 'max' ? b.value - a.value : a.value - b.value));
  const better = (a, b) => (dir === 'max' ? a - b > EPS : b - a > EPS);
  for (const r of valid) r.rank = 1 + valid.filter((o) => better(o.value, r.value)).length;
  return [...valid, ...rows.filter((r) => !has(r)).map((r) => ({ ...r, rank: null }))];
}

function award(def, result) {
  return { ...def, holders: [], value: null, valueText: '', ...result };
}

// `honours` (from periods.js) enables The Ring Chaser; leave it out for a
// single-season view, where season titles mean nothing.
export function computeAwards(stats, { honours = null } = {}) {
  const { players, games, perPlayer } = stats;
  const P = players.map((p) => perPlayer[p]);
  const out = [];

  // Player-level award helper. `notEligible(s)` explains a missing value.
  const playerAward = (def, valueOf, dir, { valueText, detail, minValue, eligible = () => true, notEligible = () => '' }) => {
    const standings = rank(
      P.map((s) => {
        const value = eligible(s) ? valueOf(s) : null;
        return value == null
          ? { player: s.player, value: null, note: notEligible(s) }
          : { player: s.player, value, valueText: valueText(value), detail: detail ? detail(s) : '' };
      }),
      dir,
    );
    const r = best(
      P.filter(eligible).map((s) => ({ player: s.player, value: valueOf(s), s })),
      dir,
    );
    if (r.value == null || (minValue != null && r.value < minValue)) return award(def, { standings });
    return award(def, {
      value: r.value,
      valueText: valueText(r.value),
      holders: r.items.map((i) => ({ player: i.player, detail: detail ? detail(i.s) : '' })),
      standings,
    });
  };

  // Standings for a game-level record: each player's own best (or worst)
  // among `items` ({ player, value, game }).
  const recordStandings = (items, dir, { valueText, detail, none }) =>
    rank(
      players.map((p) => {
        const mine = items.filter((i) => i.player === p);
        if (!mine.length) return { player: p, value: null, note: none };
        const v = dir === 'max' ? Math.max(...mine.map((i) => i.value)) : Math.min(...mine.map((i) => i.value));
        return { player: p, value: v, valueText: valueText(v), detail: detail(mine.filter((i) => i.value === v)) };
      }),
      dir,
    );
  const gamesText = (its) => gameList(its.map((i) => i.game.number));

  // Every (player, game) score with its placement, for game-level records.
  const entries = games.flatMap((g) =>
    g.results.map((e) => ({ player: e.player, score: e.score, place: e.place, game: g })),
  );

  // ─────────────── Records & Glory ───────────────

  out.push(
    playerAward(
      { id: 'emperor', category: 'glory', icon: '👑', name: 'The Emperor', definition: 'Most career wins (shared wins count).', unit: 'wins', empty: 'No wins recorded yet.' },
      (s) => s.wins,
      'max',
      {
        minValue: 1,
        valueText: (v) => plural(v, 'win'),
        detail: (s) => `${Math.round(s.winPct * 100)}% of ${plural(s.games, 'game')}`,
      },
    ),
  );

  out.push(
    playerAward(
      { id: 'sharpshooter', category: 'glory', icon: '🎯', name: 'The Sharpshooter', definition: 'Highest career average score.', unit: 'avg pts' },
      (s) => s.avg,
      'max',
      { valueText: (v) => `${fmtAvg(v)} avg`, detail: (s) => `over ${plural(s.games, 'game')}` },
    ),
  );

  {
    const def = { id: 'high-flyer', category: 'glory', icon: '🦅', name: 'The High Flyer', definition: 'Highest single-game score.' };
    const items = entries.map((e) => ({ ...e, value: e.score }));
    const r = best(items, 'max');
    const standings = recordStandings(items, 'max', { valueText: (v) => `${fmtInt(v)} pts`, detail: gamesText, none: 'no games yet' });
    out.push(
      r.value == null
        ? award(def, { standings })
        : award(def, {
            value: r.value,
            valueText: `${fmtInt(r.value)} pts`,
            holders: groupByPlayer(r.items, gamesText),
            standings,
          }),
    );
  }

  {
    const def = { id: 'destroyer', category: 'glory', icon: '💥', name: 'The Destroyer', definition: 'Largest winning margin over second place (tied and tiebreaker wins have no margin).', empty: 'Every game so far has been tied.' };
    const items = games.filter((g) => g.margin > 0).map((g) => ({ player: g.winners[0], value: g.margin, game: g }));
    const r = best(items, 'max');
    const describe = (its) => its.map((i) => `Game ${i.game.number}: ${i.game.results[0].score}–${i.game.results[1].score}`).join(', ');
    const standings = recordStandings(items, 'max', { valueText: (v) => `${fmtSigned(v)} pts`, detail: describe, none: 'no outright wins yet' });
    out.push(
      r.value == null
        ? award(def, { standings })
        : award(def, {
            value: r.value,
            valueText: `${fmtSigned(r.value)} pts`,
            holders: groupByPlayer(r.items, describe),
            standings,
          }),
    );
  }

  out.push(
    playerAward(
      {
        id: 'rock', category: 'glory', icon: '🧱', name: 'The Rock',
        definition: `Lowest standard deviation of scores. Requires ${RULES.minGamesForConsistency}+ games.`,
        empty: `Nobody has played ${RULES.minGamesForConsistency} games yet.`,
      },
      (s) => s.stdDev,
      'min',
      {
        eligible: (s) => s.games >= RULES.minGamesForConsistency,
        notEligible: (s) => `${s.games} of ${RULES.minGamesForConsistency} games needed`,
        valueText: (v) => `±${fmtAvg(v)} pts`,
        detail: (s) => `around a ${fmtAvg(s.avg)} average`,
      },
    ),
  );

  out.push(
    playerAward(
      {
        id: 'hot-hand', category: 'glory', icon: '🔥', name: 'The Hot Hand',
        definition: `Highest average score over the last ${RULES.hotHandWindow} games.`,
        empty: `Needs ${RULES.hotHandWindow} games.`,
      },
      (s) => s.last5.avg,
      'max',
      {
        eligible: (s) => s.last5.complete,
        notEligible: (s) => `${s.games} of ${RULES.hotHandWindow} games needed`,
        valueText: (v) => `${fmtAvg(v)} avg`,
        detail: (s) => `last ${RULES.hotHandWindow}: ${s.scores.slice(-RULES.hotHandWindow).join(', ')}`,
      },
    ),
  );

  {
    const n = RULES.risingStarWindow;
    const def = {
      id: 'rising-star', category: 'glory', icon: '📈', name: 'The Rising Star',
      definition: `Most improved lately: biggest rise in average score from the ${n} games before to the ${n} most recent. Both windows move with every game.`,
      empty: 'Nobody is trending up right now.',
    };
    const res = playerAward(def, (s) => s.improvement?.delta ?? null, 'max', {
      notEligible: () => `needs ${RULES.risingStarMinGames}+ games`,
      valueText: (v) => `${fmtSigned(v)} pts`,
      detail: (s) => `${fmtAvg(s.improvement.prior)} → ${fmtAvg(s.improvement.recent)}, last ${s.improvement.k} vs the ${s.improvement.k} before`,
    });
    if (res.value != null && res.value <= 0) {
      out.push(award(def, { standings: res.standings }));
    } else {
      if (res.holders.length) {
        const k = perPlayer[res.holders[0].player].improvement.k;
        res.provisional = k < RULES.risingStarSolidWindow
          ? `Early days: only ${plural(k, 'game')} in each comparison window.`
          : null;
      }
      if (games.length < RULES.risingStarMinGames) res.empty = `Needs ${RULES.risingStarMinGames} games.`;
      out.push(res);
    }
  }

  // 💍 Rings: one per finished season (calendar quarter) won. Needs the
  // honours board, so it's only included in the all-time view.
  if (honours) {
    const def = {
      id: 'ring-chaser', category: 'glory', icon: '💍', name: 'The Ring Chaser',
      definition: 'Most season championships: a ring for every finished season (calendar quarter) won. Ties go to whoever has more Player of the Month titles.',
    };
    const finished = (list) => list.filter((x) => !x.inProgress);
    const won = (list, p) => finished(list).filter((x) => x.champions.some((c) => c.player === p));
    const ringDetail = (rings, months) =>
      [rings.map((x) => x.label).join(', '), months ? `${months}× Player of the Month` : ''].filter(Boolean).join(' · ');
    const tally = players.map((p) => {
      const rings = won(honours.seasons, p);
      const months = won(honours.months, p).length;
      // Rings first; Player of the Month titles break ties.
      return { player: p, rings, months, value: rings.length * 1000 + months };
    });
    const standings = rank(
      tally.map((t) => ({ player: t.player, value: t.value, valueText: plural(t.rings.length, 'ring'), detail: ringDetail(t.rings, t.months) })),
      'max',
    );
    if (!finished(honours.seasons).length) {
      const current = honours.seasons.find((x) => x.inProgress);
      out.push(award({ ...def, empty: current ? `The first ring is handed out when ${current.label} ends.` : 'No seasons yet.' }, { standings }));
    } else {
      const r = best(tally.map((t) => ({ ...t, value: t.rings.length ? t.value : null })), 'max');
      out.push(
        award(def, {
          value: Math.floor(r.value / 1000),
          valueText: plural(Math.floor(r.value / 1000), 'ring'),
          holders: r.items.map((i) => ({ player: i.player, detail: ringDetail(i.rings, i.months) })),
          standings,
        }),
      );
    }
  }

  out.push(
    playerAward(
      { id: 'dynasty', category: 'glory', icon: '👑', name: 'The Dynasty', definition: 'Longest run of consecutive wins (shared wins count).', empty: 'No wins recorded yet.' },
      (s) => s.longestWinStreak,
      'max',
      { minValue: 1, valueText: (v) => plural(v, 'win'), detail: (s) => runsText(s.longestWinStreakRuns) },
    ),
  );

  out.push(
    playerAward(
      {
        id: 'apex-predator', category: 'glory', icon: '🦅', name: 'The Apex Predator',
        definition: `Most wins by ${RULES.blowoutMargin}+ points over second place.`,
        empty: `No ${RULES.blowoutMargin}+ point wins yet.`,
      },
      (s) => s.blowoutWins,
      'max',
      {
        minValue: 1,
        valueText: (v) => plural(v, 'blowout'),
        detail: (s) => gameList(games.filter((g) => g.isBlowout && g.winners[0] === s.player).map((g) => g.number)),
      },
    ),
  );

  out.push(
    playerAward(
      {
        id: 'club-120', category: 'glory', icon: '💯', name: `The ${RULES.clubScore} Club`,
        definition: `Most games scoring ${RULES.clubScore} or more.`,
        empty: `Nobody has scored ${RULES.clubScore}+ yet.`,
      },
      (s) => s.clubGames,
      'max',
      {
        minValue: 1,
        valueText: (v) => plural(v, 'game'),
        detail: (s) => gameList(games.filter((g) => g.scores[s.player] >= RULES.clubScore).map((g) => g.number)),
      },
    ),
  );

  {
    const def = {
      id: 'nemesis', category: 'glory', icon: '🎭', name: 'The Nemesis',
      definition: 'Most lopsided rivalry: head-to-head wins minus losses against one opponent (finishing ahead in the same game, whoever won overall).',
      empty: 'No rivalry has a leader yet.',
    };
    const h2h = stats.headToHead;
    const pairs = players.flatMap((a) =>
      players.filter((b) => b !== a).map((b) => ({ player: a, opp: b, r: h2h[a][b], value: h2h[a][b].wins - h2h[a][b].losses })),
    );
    const r = best(pairs, 'max');
    const record = (x) => `${x.r.wins}–${x.r.losses}${x.r.ties ? `, ${plural(x.r.ties, 'tie')}` : ''}`;
    // Each player's most lopsided rivalry (which may be a losing one).
    const standings = rank(
      players.map((p) => {
        const mine = pairs.filter((x) => x.player === p);
        if (!mine.length || !games.length) return { player: p, value: null, note: 'no games yet' };
        const top = Math.max(...mine.map((x) => x.value));
        const at = mine.filter((x) => x.value === top);
        return { player: p, value: top, valueText: `${fmtSigned(top)} net`, detail: at.map((x) => `${record(x)} ${x.value > 0 ? 'over' : 'vs'} ${x.opp}`).join(', ') };
      }),
      'max',
    );
    out.push(
      r.value == null || r.value < 1
        ? award(def, { standings })
        : award(def, {
            value: r.value,
            valueText: new Set(r.items.map(record)).size === 1 ? record(r.items[0]) : `+${r.value} net`,
            holders: groupByPlayer(r.items, (its) => its.map((i) => `${record(i)} over ${i.opp}`).join(', ')),
            standings,
          }),
    );
  }

  {
    const def = { id: 'underdog', category: 'glory', icon: '🐣', name: 'The Underdog', definition: 'Lowest winning score ever (shared wins count).' };
    const items = entries.filter((e) => e.place === 1).map((e) => ({ ...e, value: e.score }));
    const r = best(items, 'min');
    const describe = (its) => `won ${gamesText(its)}`;
    const standings = recordStandings(items, 'min', { valueText: (v) => `${fmtInt(v)} pts`, detail: describe, none: 'no wins yet' });
    out.push(
      r.value == null
        ? award(def, { standings })
        : award(def, {
            value: r.value,
            valueText: `${fmtInt(r.value)} pts`,
            holders: groupByPlayer(r.items, describe),
            standings,
          }),
    );
  }

  // ─────────────── Shame & Misfortune ───────────────

  {
    const def = { id: 'grounded-bird', category: 'shame', icon: '🪶', name: 'The Grounded Bird', definition: 'Lowest single-game score ever.' };
    const items = entries.map((e) => ({ ...e, value: e.score }));
    const r = best(items, 'min');
    const standings = recordStandings(items, 'min', { valueText: (v) => `${fmtInt(v)} pts`, detail: gamesText, none: 'no games yet' });
    out.push(
      r.value == null
        ? award(def, { standings })
        : award(def, {
            value: r.value,
            valueText: `${fmtInt(r.value)} pts`,
            holders: groupByPlayer(r.items, gamesText),
            standings,
          }),
    );
  }

  out.push(
    playerAward(
      { id: 'bridesmaid', category: 'shame', icon: '🥈', name: 'The Bridesmaid', definition: 'Most second-place finishes.', empty: 'No second places yet.' },
      (s) => s.silver,
      'max',
      { minValue: 1, valueText: (v) => plural(v, 'silver'), detail: (s) => `in ${plural(s.games, 'game')}` },
    ),
  );

  out.push(
    playerAward(
      { id: 'unlucky', category: 'shame', icon: '😭', name: 'The Unlucky One', definition: 'Highest average score in games they didn’t win.', empty: 'Nobody has lost yet.' },
      (s) => s.lossAvg,
      'max',
      { valueText: (v) => `${fmtAvg(v)} avg`, detail: (s) => `across ${plural(s.losses, 'loss', 'losses')}`, notEligible: () => 'hasn’t lost yet' },
    ),
  );

  {
    const def = { id: 'heartbreaker', category: 'shame', icon: '💔', name: 'The Heartbreaker', definition: 'Highest score that finished second.', empty: 'No second places yet.' };
    const items = entries.filter((e) => e.place === 2).map((e) => ({ ...e, value: e.score }));
    const r = best(items, 'max');
    const describe = (its) => its.map((i) => `Game ${i.game.number}, lost to ${listNames(i.game.winners)}’s ${i.game.topScore}`).join('; ');
    const standings = recordStandings(items, 'max', { valueText: (v) => `${fmtInt(v)} pts`, detail: describe, none: 'never finished 2nd' });
    out.push(
      r.value == null
        ? award(def, { standings })
        : award(def, {
            value: r.value,
            valueText: `${fmtInt(r.value)} pts`,
            holders: groupByPlayer(r.items, describe),
            standings,
          }),
    );
  }

  out.push(
    playerAward(
      {
        id: 'chaos-bird', category: 'shame', icon: '🎢', name: 'The Chaos Bird',
        definition: `Highest standard deviation of scores. Requires ${RULES.minGamesForConsistency}+ games.`,
        empty: `Nobody has played ${RULES.minGamesForConsistency} games yet.`,
      },
      (s) => s.stdDev,
      'max',
      {
        eligible: (s) => s.games >= RULES.minGamesForConsistency,
        notEligible: (s) => `${s.games} of ${RULES.minGamesForConsistency} games needed`,
        valueText: (v) => `±${fmtAvg(v)} pts`,
        detail: (s) => `ranging ${s.low}–${s.high}`,
      },
    ),
  );

  out.push(
    playerAward(
      { id: 'dodo', category: 'shame', icon: '🦤', name: 'The Dodo', definition: 'Longest run of consecutive games without a win.', empty: 'Everyone has won every game.' },
      (s) => s.longestDrought,
      'max',
      { minValue: 1, valueText: (v) => plural(v, 'game'), detail: (s) => runsText(s.longestDroughtRuns) },
    ),
  );

  return out;
}
