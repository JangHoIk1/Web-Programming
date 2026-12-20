/* Skywatch — VALORANT scouting desk
 * Works on either dataset file: window.SKYWATCH_LIVE (local GRID build, stays local)
 * or window.SKYWATCH_DEMO (synthetic demo data for the public site).
 */
(function () {
  'use strict';

  const DS = window.SKYWATCH_LIVE || window.SKYWATCH_DEMO;
  if (!DS || !DS.meta) {
    document.body.insertAdjacentHTML('beforeend',
      '<div style="padding:40px;color:#e9eff9;font-family:sans-serif">Dataset not found. Build one with <code>python -m skywatch.build_live</code> or use the demo dataset.</div>');
    return;
  }

  const META = DS.meta;
  const maps = META.maps;
  const mapIndex = {};
  maps.forEach((m, i) => { mapIndex[m.id] = i; });
  const agents = META.agents;
  const agentIndexById = {};
  agents.forEach((a, i) => { agentIndexById[a.id] = i; });
  const abilities = META.abilities;
  const abIndex = {};
  abilities.forEach((a, i) => { abIndex[a.id] = i; });
  const CAT_LABELS = { setup: 'Setup & traps', recon: 'Recon', smoke: 'Smokes & walls', damage: 'Area denial', flash: 'Flash' };
  const CAT_VERB = { setup: 'anchors', recon: 'opens with', smoke: 'sets', damage: 'burns down', flash: 'flashes' };
  const PHASE_NAMES = ['Setup (buy)', '0–20s', '20–40s', '40s+'];
  const PHASE_SHORT = ['Setup', '0–20s', '20–40s', '40s+'];

  const AGENT_COLORS = {
    cypher: '#94a3b8', killjoy: '#facc15', vyse: '#c084fc', chamber: '#d8b45a', deadlock: '#a5b4fc',
    sage: '#5eead4', tejo: '#fb923c', harbor: '#38bdf8', sova: '#60a5fa', fade: '#8b5cf6',
    omen: '#818cf8', brimstone: '#f97316', viper: '#22c55e', jett: '#93c5fd', clove: '#f472b6',
    astra: '#a78bfa', neon: '#38bdf8', breach: '#f59e0b', raze: '#fb7185', 'kay/o': '#cbd5e1',
    skye: '#86efac', gekko: '#a3e635', phoenix: '#fdba74', yoru: '#3b82f6', reyna: '#c084fc',
    iso: '#cbd5e1', waylay: '#f0abfc', miks: '#fde68a', veto: '#fca5a5', reyna2: '#c084fc'
  };

  const games = DS.games;
  const players = DS.players;
  games.forEach((g, i) => {
    g._i = i;
    g._map = g.m;
    g._agents = [new Set(g.ag[0]), new Set(g.ag[1])];
    g._pt = {};
    g.ln[0].forEach(p => { g._pt[p] = 0; });
    g.ln[1].forEach(p => { g._pt[p] = 1; });
  });

  const roundsByKey = new Map();
  const roundsByTeamMapSide = new Map();
  const roundsPerGame = new Array(games.length).fill(0);
  DS.rounds.rows.forEach(rr => {
    const key = rr[0] * 100 + rr[1];
    roundsByKey.set(key, rr);
    roundsPerGame[rr[0]]++;
    const g = games[rr[0]];
    const t0def = rr[2] === 1;
    for (let ti = 0; ti < 2; ti++) {
      const team = g.t[ti];
      const side = (t0def === (ti === 0)) ? 1 : 0;
      const k = team + '|' + rr[10] + '|' + side;
      let arr = roundsByTeamMapSide.get(k);
      if (!arr) { arr = []; roundsByTeamMapSide.set(k, arr); }
      arr.push({ rr, ti });
    }
  });

  const teamGames = new Map();
  games.forEach(g => {
    for (let ti = 0; ti < 2; ti++) {
      const t = g.t[ti];
      if (!teamGames.has(t)) teamGames.set(t, []);
      teamGames.get(t).push(g._i);
    }
  });

  // operator holders grouped by team|map|side
  const opHoldersBy = new Map();
  (DS.opHolders ? DS.opHolders.rows : []).forEach(h => {
    const g = games[h[0]];
    const rr = roundsByKey.get(h[0] * 100 + h[1]);
    if (!rr) return;
    const team = g.t[h[3]];
    const side = ((rr[2] === 1) === (h[3] === 0)) ? 1 : 0;
    const k = team + '|' + g._map + '|' + side;
    let arr = opHoldersBy.get(k);
    if (!arr) { arr = []; opHoldersBy.set(k, arr); }
    arr.push(h);
  });

  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pct = x => Math.round(x * 100) + '%';
  const pct1 = x => (Math.round(x * 1000) / 10) + '%';
  const abName = i => abilities[i] ? abilities[i].n : '';
  const agentName = i => agents[i] ? agents[i].n : '—';
  const agentNameById = id => { const i = agentIndexById[id]; return i === undefined ? id : agents[i].n; };
  const agentColor = id => AGENT_COLORS[id] || '#64748b';
  const sideLabel = s => (s === 1 ? 'defense' : 'attack');
  const sideTitle = s => (s === 1 ? 'Defense' : 'Attack');
  const mapCalloutName = (mapId, z) => maps[mapIndex[mapId]].callouts[z] ? maps[mapIndex[mapId]].callouts[z].n : '—';

  const DEFAULTS_LIVE = {
    utility: { team: 'G2 Esports', map: 'ascent', side: 1, ability: 'razorvine' },
    self: { team: 'Cloud9', map: 'icebox', side: 1, ability: 'turret' }
  };
  const DEF = META.defaults || DEFAULTS_LIVE;

  const state = {
    tab: 'utility',
    team: DEF.utility.team,
    teamOpp: DEF.utility.team,
    teamSelf: DEF.self.team,
    map: DEF.utility.map,
    side: DEF.utility.side,
    patch: -1,
    phases: new Set([0]),
    ability: DEF.utility.ability,
    player: -1,
    zone: -1,
    hl: null,
    showAim: true,
    showDots: true,
    opZone: -1,
    opDots: true
  };

  // pick sensible defaults if the dataset differs (e.g. demo teams)
  const teamNameSet = new Set(META.teams.map(t => t.n));
  if (!teamNameSet.has(state.team)) state.team = META.teams.find(t => t.g === 'VCT Americas' && !t.c9)?.n || META.teams[0].n;
  if (!teamNameSet.has(state.teamSelf)) state.teamSelf = (META.teams.find(t => t.c9) || META.teams[0]).n;
  if (!maps.some(m => m.id === state.map)) state.map = maps[0].id;
  if (!abIndex.hasOwnProperty(state.ability) || !abilities[abIndex[state.ability]]) state.ability = 'trapwire';
  state.teamOpp = state.team;

  // ------------------------------------------------------------------ data helpers
  const caches = { board: new Map(), stats: new Map(), roster: new Map(), boardKey: '' };

  function boardKey() { return state.team + '|' + state.map + '|' + state.side + '|' + state.patch + '|' + state.player; }

  function computeBoard() {
    const key = boardKey();
    if (caches.boardKey === key) return caches.board.get(key);
    const mIdx = mapIndex[state.map];
    const res = { counts: new Int32Array(abilities.length), byAbility: new Map() };
    const rows = DS.casts.rows;
    const team = state.team, side = state.side, patch = state.patch, player = state.player;
    for (let i = 0; i < rows.length; i++) {
      const c = rows[i];
      const g = games[c[0]];
      if (g._map !== mIdx) continue;
      if (patch >= 0 && g.pa !== patch) continue;
      const ti = g._pt[c[2]];
      if (ti === undefined) continue;
      if (g.t[ti] !== team) continue;
      if (player >= 0 && c[2] !== player) continue;
      const rr = roundsByKey.get(c[0] * 100 + c[1]);
      if (!rr) continue;
      const isDef = (rr[2] === 1) === (ti === 0);
      if ((isDef ? 1 : 0) !== side) continue;
      const ab = c[3];
      res.counts[ab]++;
      let entry = res.byAbility.get(ab);
      if (!entry) {
        entry = { phases: [0, 0, 0, 0], pz: [{}, {}, {}, {}] };
        res.byAbility.set(ab, entry);
      }
      entry.phases[c[4]]++;
      const z = c[10];
      let zb = entry.pz[c[4]][z];
      if (!zb) { zb = { rows: [], rounds: new Set() }; entry.pz[c[4]][z] = zb; }
      zb.rows.push(c);
      zb.rounds.add(c[0] * 100 + c[1]);
    }
    caches.boardKey = key;
    caches.board.set(key, res);
    return res;
  }

  function mergeZones(entry, phaseSet) {
    const zones = new Map();
    if (!entry) return [];
    for (const ph of phaseSet) {
      const pz = entry.pz[ph];
      for (const z in pz) {
        let acc = zones.get(+z);
        if (!acc) { acc = { z: +z, rows: [], rounds: new Set() }; zones.set(+z, acc); }
        const src = pz[z];
        for (const r of src.rows) acc.rows.push(r);
        for (const rk of src.rounds) acc.rounds.add(rk);
      }
    }
    const out = [...zones.values()];
    out.forEach(o => { o.castCount = o.rows.length; o.roundCount = o.rounds.size; });
    out.sort((a, b) => b.roundCount - a.roundCount || b.castCount - a.castCount);
    return out;
  }

  function statsFor(team, mapId, side, patch) {
    const key = team + '|' + mapId + '|' + side + '|' + patch;
    if (caches.stats.has(key)) return caches.stats.get(key);
    const mIdx = mapIndex[mapId];
    const items = roundsByTeamMapSide.get(team + '|' + mIdx + '|' + side) || [];
    const agentRounds = new Map();
    const series = new Set();
    const gameSet = new Set();
    let opRounds = 0, sideRounds = 0;
    for (const o of items) {
      const g = games[o.rr[0]];
      if (patch >= 0 && g.pa !== patch) continue;
      sideRounds++;
      series.add(g.s);
      gameSet.add(g._i);
      for (const ai of g._agents[o.ti]) agentRounds.set(ai, (agentRounds.get(ai) || 0) + 1);
      const op = o.ti === 0 ? o.rr[4] : o.rr[5];
      if (op) opRounds++;
    }
    const opPlayers = new Map();
    const opRoundKeys = new Set();
    const holders = opHoldersBy.get(team + '|' + mIdx + '|' + side) || [];
    for (const h of holders) {
      if (patch >= 0 && games[h[0]].pa !== patch) continue;
      opPlayers.set(h[2], (opPlayers.get(h[2]) || 0) + 1);
      opRoundKeys.add(h[0] * 100 + h[1]);
    }
    const out = { sideRounds, opRounds, series: series.size, games: gameSet.size, agentRounds, opPlayers, opRoundKeys };
    caches.stats.set(key, out);
    return out;
  }

  function rosterOnMap(team, mapId) {
    const key = team + '|' + mapId;
    if (caches.roster.has(key)) return caches.roster.get(key);
    const mIdx = mapIndex[mapId];
    const seen = new Map();
    for (const gi of (teamGames.get(team) || [])) {
      const g = games[gi];
      if (g._map !== mIdx) continue;
      const ti = g.t[0] === team ? 0 : 1;
      g.ln[ti].forEach((p, k) => {
        if (!seen.has(p)) seen.set(p, { idx: p, name: players[p], agent: agentName(g.ag[ti][k]) });
      });
    }
    const list = [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
    caches.roster.set(key, list);
    return list;
  }

  function selectedAnalysis() {
    const board = computeBoard();
    const ai = abIndex[state.ability];
    const entry = board.byAbility.get(ai);
    const zones = mergeZones(entry, state.phases);
    return { board, ai, entry, zones };
  }

  // ------------------------------------------------------------------ insight builders
  function zoneKind(name) {
    if (/Site$/.test(name)) return 'site';
    if (/(Main|Long|Lobby|Sewer|Bend)$/.test(name)) return 'main';
    if (/^Mid/.test(name)) return 'mid';
    if (/Spawn$/.test(name)) return 'spawn';
    return 'other';
  }

  const COUNTER = {
    trapwire: [
      'Break it before you swing: clear {zone} with a Sova Shock Bolt, Raze Boom Bot or KAY/O FRAG/Ment — one utility charge saves the entry duel.',
      'Bait the re-arm: tap the wire with a flash or a drone, step back, then re-hit {zone} before it re-arms.'
    ],
    'cyber-cage': [
      'Do not challenge the one-way: break the cage with one bullet or smoke the far side, then play the open angle.',
      'If {zone} is caged every round, the anchor is stalling for a rotate — hit the other site and save the duel.'
    ],
    alarmbot: [
      'Kill the bot from max range (Shock Bolt or a classic tap) before committing — the defender behind {zone} is usually alone.',
      'Trigger it on purpose, fall back 5 metres and re-hit {zone} while the anchor waits for the light.'
    ],
    turret: [
      'Peek the turret with a jiggle or break it from cover; the turret at {zone} marks the anchor, so rotate-hit the other site.',
      'If the turret lands at {zone} every round, your first contact there costs a full ability — open somewhere else.'
    ],
    'arc-rose': [
      'Poke the flash from cover or turn away; {zone} is their anchor, so take map control on the opposite side while the rotate is locked.',
      'The rose only fires where it sees you — bait it with a shoulder peek, count the blind, then swing.'
    ],
    razorvine: [
      'Shoot the vine out or wait it out — if it sits at {zone} every round, pressure the other site first and return late.',
      'Trigger the vine on a rotate and leave it: the anchor at {zone} loses his only area denial for 30 seconds.'
    ],
    trademark: [
      'Break the trap from cover or wait out the range; their Chamber is anchored to {zone}, so expect the TP angle right behind it.',
      'If the trap sits at {zone} every round, the Chamber has no other default — trade the first peek and force the reposition.'
    ],
    shear: [
      'Do not walk through the walled gap — rotate or break it with utility; {zone} is their anchor point.',
      'The wall costs them a full cooldown: fake {zone}, pull the wall, then hit the same site on the other half of the round.'
    ],
    'sonic-sensor': [
      'Destroy the sensor before the hit — its ping gives away the entry at {zone}.',
      'If the sensor sits at {zone} every round, enter silently from the other side and shoot it on the way in.'
    ],
    'barrier-mesh': [
      'Blast the barrier or wait it out — if it lands at {zone} every round, the hit on the other side is under-supported.',
      'Bait the mesh at {zone} then swing the exposed angle with a flash.'
    ],
    'barrier-orb': [
      'Wait out or break the orb — the Sage at {zone} has no second wall for the hit.',
      'Fake {zone}, pull the wall, then hit the same site from the other entrance.'
    ],
    cove: [
      'Do not enter the cove blind — spray it, or rotate to the other side of {zone}.',
      'The cove only covers one lane at {zone}: clear it with a recon or a flash before walking in.'
    ],
    default: [
      'Clear {zone} with a recon or drone before the entry — the defender behind it is anchoring alone.',
      'If it lands at {zone} every round, your first contact there costs an ability; open elsewhere and rotate back.'
    ]
  };

  function buildSetupInsight(ctx) {
    const { team, mapId, side, abilityId, phases, mode } = ctx;
    const { entry, zones } = selectedAnalysis();
    const ab = abilities[abIndex[abilityId]];
    if (!ab) return { empty: true, text: 'Pick an ability.' };
    const agentI = agentIndexById[ab.a];
    const stats = statsFor(team, mapId, side, state.patch);
    const agentRounds = stats.agentRounds.get(agentI) || 0;
    if (!entry || !zones.length) {
      return {
        empty: true,
        text: `No ${ab.n} casts for ${team} on ${maps[mapIndex[mapId]].name} ${sideLabel(side)} with the current filters. Try another phase, player or ability.`
      };
    }
    const top = zones[0];
    const zName = mapCalloutName(mapId, top.z);
    const share = agentRounds ? top.roundCount / agentRounds : 0;
    const shareOfCasts = top.castCount ? top.roundCount / top.roundCount : 0;
    const gameSet = new Set(), seriesSet = new Set();
    top.rows.forEach(r => { gameSet.add(r[0]); seriesSet.add(games[r[0]].s); });
    const second = zones[1];
    const last = zones[zones.length - 1];
    const z2Name = second ? mapCalloutName(mapId, second.z) : '';
    const activeRounds = agentRounds;

    // round coverage across all zones for this ability in the selected phases
    const allRoundSet = new Set();
    zones.forEach(z => { for (const rk of z.rounds) allRoundSet.add(rk); });

    let conf = 'LOW';
    if (agentRounds >= 18 && share >= 0.55) conf = 'HIGH';
    else if (agentRounds >= 8) conf = 'MEDIUM';

    const otherRounds = Math.max(0, agentRounds - top.roundCount);
    const restRounds = otherRounds;
    const verb = CAT_VERB[ab.c] || 'uses';
    let headline, claim;
    if (mode === 'self') {
      headline = `Your ${sideLabel(side)} ${ab.n} repeats at <em>${esc(zName)}</em> in ${pct(share)} of rounds`;
      claim = `<b>${top.roundCount} of ${agentRounds}</b> ${sideLabel(side)} rounds with ${esc(agentName(agentI))} place ${ab.n} in <b>${esc(zName)}</b> (${top.castCount} casts, ${gameSet.size} games).` +
        (second ? ` Next most frequent: <b>${esc(z2Name)}</b> — ${second.roundCount} round${second.roundCount === 1 ? '' : 's'} (${pct(agentRounds ? second.roundCount / agentRounds : 0)}).` : '');
    } else {
      headline = `${esc(team)} ${verb} ${ab.n} at <em>${esc(zName)}</em>`;
      claim = `<b>${top.roundCount} of ${agentRounds}</b> ${sideLabel(side)} rounds with ${esc(agentName(agentI))} (${pct(share)}) put ${ab.n} in <b>${esc(zName)}</b> — ${top.castCount} casts across ${gameSet.size} games.` +
        (second ? ` Next most common: <b>${esc(z2Name)}</b> (${second.roundCount} rounds, ${pct(agentRounds ? second.roundCount / agentRounds : 0)}).` : '');
    }

    // anti-strat / advice bullets
    const bullets = [];
    if (mode === 'self') {
      bullets.push(`You repeat <b>${esc(zName)}</b> in ${pct(share)} of your ${sideLabel(side)} ${esc(agentName(agentI))} rounds — coaches will clear it with pre-round utility. Script at least one different setup per half from <b>${esc(second ? z2Name : zName)}</b>${second ? '' : ''}.`);
      if (last && last.z !== top.z) bullets.push(`Your least-used zone is <b>${esc(mapCalloutName(mapId, last.z))}</b> (${last.roundCount} round${last.roundCount === 1 ? '' : 's'}). Moving one anchor there forces the enemy to respect two setups.`);
      bullets.push(`Keep the strength, hide the tell: the ${esc(zName)} anchor is strong, so pair it with an earlier rotate from the other site so the same spot stops being a free read.`);
    } else {
      const tpl = COUNTER[ab.id] || COUNTER.default;
      bullets.push(tpl[0].replace(/\{zone\}/g, esc(zName)));
      bullets.push(tpl[1].replace(/\{zone\}/g, esc(zName)));
      if (restRounds <= Math.max(2, agentRounds * 0.25) && last) {
        bullets.push(`Weak side: only ${restRounds} of ${agentRounds} rounds put it anywhere else — a fast hit on the least-used spot (<b>${esc(mapCalloutName(mapId, last.z))}</b>) should find it bare.`);
      } else if (second) {
        bullets.push(`Secondary read: <b>${esc(z2Name)}</b> takes ${second.roundCount} more rounds — clear both before committing to ${esc(zName)}.`);
      }
      if (zoneKind(zName) === 'site') bullets.push(`Site take note: ${esc(zName)} is their anchor — open with utility onto the site, not the main, and force the rotate from the other side.`);
      else if (zoneKind(zName) === 'main') bullets.push(`${esc(zName)} is the choke they set up first — spend one drone/recon there before your duelist swings.`);
    }

    return {
      empty: false,
      mode,
      conf,
      headline,
      claim,
      share,
      roundCount: top.roundCount,
      castCount: top.castCount,
      agentRounds,
      agentName: agentName(agentI),
      agentId: ab.a,
      agentIdx: agentI,
      games: gameSet.size,
      series: seriesSet.size,
      ability: ab,
      mapId,
      side,
      team,
      zoneId: top.z,
      zoneName: zName,
      zones,
      bullets,
      activeRounds,
      allRounds: allRoundSet.size
    };
  }

  // ------------------------------------------------------------------ operator profiler
  function computeOperator() {
    const team = state.team, mapId = state.map, side = state.side, patch = state.patch;
    const mIdx = mapIndex[mapId];
    const stats = statsFor(team, mapId, side, patch);
    const kills = [];
    const rows = DS.opKills.rows;
    for (let i = 0; i < rows.length; i++) {
      const k = rows[i];
      const g = games[k[0]];
      if (g._map !== mIdx) continue;
      if (patch >= 0 && g.pa !== patch) continue;
      const ti = g._pt[k[2]];
      if (ti === undefined || g.t[ti] !== team) continue;
      const rr = roundsByKey.get(k[0] * 100 + k[1]);
      if (!rr) continue;
      const isDef = (rr[2] === 1) === (ti === 0);
      if ((isDef ? 1 : 0) !== side) continue;
      kills.push(k);
    }
    return { stats, kills, mapId, side, team };
  }

  function aggression(map, side, u, v) {
    const cs = map.callouts;
    const atk = cs.find(c => c.s === 'Attacker Side' && c.r === 'Spawn');
    const def = cs.find(c => c.s === 'Defender Side' && c.r === 'Spawn');
    if (!atk || !def) return null;
    const ax = atk.u - def.u, ay = atk.v - def.v;
    const d2 = ax * ax + ay * ay || 1;
    let adv;
    if (side === 1) adv = ((u - def.u) * ax + (v - def.v) * ay) / d2;
    else adv = ((u - atk.u) * -ax + (v - atk.v) * -ay) / d2;
    return adv;
  }

  function buildOperatorInsight(op) {
    const map = maps[mapIndex[op.mapId]];
    const stats = op.stats;
    const side = op.side;
    const team = op.team;
    const sideRounds = stats.sideRounds;
    if (sideRounds === 0) return { empty: true, text: 'No rounds for this team on this map and side.' };
    const opRounds = stats.opRounds;
    const opShare = opRounds / sideRounds;
    const kills = op.kills;
    const playerRounds = [...stats.opPlayers.entries()].sort((a, b) => b[1] - a[1]);
    const primary = playerRounds.length ? playerRounds[0] : (() => {
      const bk = new Map();
      kills.forEach(k => bk.set(k[2], (bk.get(k[2]) || 0) + 1));
      const top = [...bk.entries()].sort((a, b) => b[1] - a[1])[0];
      return top ? [top[0], 0] : null;
    })();
    const byPlayerKills = new Map();
    kills.forEach(k => byPlayerKills.set(k[2], (byPlayerKills.get(k[2]) || 0) + 1));
    const early20 = kills.filter(k => k[3] < 20).length;
    const times = kills.map(k => k[3]).sort((a, b) => a - b);
    const median = times.length ? times[Math.floor(times.length / 2)] : null;
    const firstKills = kills.filter(k => k[7]).length;

    // kill spots + aggression
    const zoneCounts = new Map();
    const advs = [];
    kills.forEach(k => {
      zoneCounts.set(k[6], (zoneCounts.get(k[6]) || 0) + 1);
      const a = aggression(map, side, k[4], k[5]);
      if (a !== null) advs.push(a);
    });
    advs.sort((a, b) => a - b);
    const avgAdv = advs.length ? advs.reduce((s, x) => s + x, 0) / advs.length : null;
    const medAdv = advs.length ? advs[Math.floor(advs.length / 2)] : null;
    const topZones = [...zoneCounts.entries()].sort((a, b) => b[1] - a[1]);

    let conf = 'LOW';
    if (sideRounds >= 25 && (opRounds >= 8 || opRounds === 0)) conf = 'MEDIUM';
    if (sideRounds >= 40 && opRounds >= 12) conf = 'HIGH';

    let headline, claim, bullets = [];
    if (opRounds === 0) {
      headline = `${esc(team)} does not buy the Operator on ${esc(map.name)} ${sideLabel(side)}`;
      claim = `${sideRounds} ${sideLabel(side)} rounds analysed — <b>0 Operator rounds</b> in the post-buy loadout snapshot. Expect rifles (Vandal/Phantom) or an Outlaw; your own Operator has free reign.`;
      bullets = [
        `Test the default: no Operator means no long-range punishment — take the long angle first and make them adjust.`,
        `Watch the eco pivot: if a player saves on the first gun round, an Operator can appear later — re-check this tab per half.`
      ];
    } else {
      const pName = primary ? players[primary[0]] : '—';
      const pKills = primary ? (byPlayerKills.get(primary[0]) || 0) : 0;
      const pRounds = primary ? primary[1] : 0;
      const pShare = pRounds ? pRounds / opRounds : (kills.length ? pKills / kills.length : 0);
      headline = `${esc(team)}'s ${sideLabel(side)} Operator is <em>${esc(pName)}</em> — ${pct(pShare)} of ${pRounds ? 'Op rounds' : 'Op kills'}`;
      claim = `<b>${opRounds} of ${sideRounds}</b> ${sideLabel(side)} rounds have an Operator (${pct(opShare)}); <b>${esc(pName)}</b> ${pRounds ? `carries ${pRounds} of them` : `takes ${pKills} of the ${kills.length} Operator kills`}. ` +
        `<b>${kills.length}</b> Operator kills — ${pct(kills.length ? early20 / kills.length : 0)} inside 0:20, median ${median === null ? '—' : median + 's'}.` +
        (medAdv !== null ? ` Kill depth: <b>${Math.round(medAdv * 100)}%</b> of the way to ${side === 1 ? 'your' : 'their'} spawn.` : '');
      const aggressive = medAdv !== null && medAdv >= 0.45;
      const early = kills.length && early20 / kills.length >= 0.55;
      if (early || aggressive) {
        bullets.push(`Respect the early Op: do not dry-peek long angles before 0:20 — clear <b>${esc(mapCalloutName(op.mapId, topZones[0] ? topZones[0][0] : 0))}</b> with a flash or drone first.`);
        bullets.push(`Force the reposition: one smoke or flash on ${esc(pName)}'s first angle makes the Operator fall back — re-take the space on the same round.`);
      } else {
        bullets.push(`The Op is a late-round tool here — win the map control early and make ${esc(pName)} rotate before the Operator finds an angle.`);
        bullets.push(`Top Op kill spot: <b>${esc(mapCalloutName(op.mapId, topZones[0] ? topZones[0][0] : 0))}</b> (${topZones[0] ? topZones[0][1] : 0} kills) — clear it first with utility.`);
      }
      if (playerRounds.length > 1) bullets.push(`Swap risk: ${playerRounds.length} players have held the Operator for ${esc(team)} on this map — the gun can move in eco rounds.`);
      else bullets.push(`Single carrier: only ${esc(pName)} has held the Operator for ${esc(team)} on ${esc(map.name)} ${sideLabel(side)} — a double peek on him is cheap.`);
    }

    return {
      empty: false, conf, headline, claim, bullets, sideRounds, opRounds, opShare,
      kills: kills.length, early20, median, firstKills, avgAdv, medAdv, topZones,
      playerRounds, byPlayerKills, primary, mapId: op.mapId, side, team
    };
  }

  // ------------------------------------------------------------------ rendering: controls
  const $ = id => document.getElementById(id);
  const teamSel = $('teamSel'), mapChips = $('mapChips'), sideSeg = $('sideSeg'),
    patchSel = $('patchSel'), phaseChips = $('phaseChips'), phaseCtl = $('phaseCtl'),
    playerSel = $('playerSel'), playerCtl = $('playerCtl'), tabsEl = $('tabs');

  function renderTeamSelect() {
    const teams = META.teams;
    let list = teams;
    if (state.tab === 'self') list = teams.filter(t => t.c9);
    if (!list.length) list = teams.slice(0, 12);
    const groups = [...new Set(list.map(t => t.g))];
    teamSel.innerHTML = groups.map(gr =>
      `<optgroup label="${esc(gr)}">` + list.filter(t => t.g === gr).map(t =>
        `<option value="${esc(t.n)}" ${t.n === state.team ? 'selected' : ''}>${esc(t.n)} · ${t.games} maps</option>`).join('') + '</optgroup>').join('');
  }

  function renderMapChips() {
    mapChips.innerHTML = maps.map(m =>
      `<button class="chip ${m.id === state.map ? 'active' : ''}" data-map="${esc(m.id)}">${esc(m.name)}<span class="n">${m.games}</span></button>`).join('');
  }

  function renderSideSeg() {
    sideSeg.querySelectorAll('button').forEach(b => b.classList.toggle('active', +b.dataset.side === state.side));
  }

  function renderPatchSelect() {
    patchSel.innerHTML = `<option value="-1" ${state.patch === -1 ? 'selected' : ''}>All patches</option>` +
      META.patches.map((p, i) => `<option value="${i}" ${state.patch === i ? 'selected' : ''}>${esc(p)}</option>`).join('');
  }

  function renderPhaseChips() {
    phaseChips.innerHTML = PHASE_SHORT.map((n, i) =>
      `<button class="chip ${state.phases.has(i) ? 'active' : ''}" data-ph="${i}">${n}</button>`).join('');
  }

  function renderPlayerSelect() {
    const roster = rosterOnMap(state.team, state.map);
    playerSel.innerHTML = `<option value="-1" ${state.player === -1 ? 'selected' : ''}>All players</option>` +
      roster.map(p => `<option value="${p.idx}" ${state.player === p.idx ? 'selected' : ''}>${esc(p.name)} · ${esc(p.agent)}</option>`).join('');
    if (state.player >= 0 && !roster.some(p => p.idx === state.player)) state.player = -1;
  }

  // ------------------------------------------------------------------ rendering: ability rail
  function renderRail() {
    const board = computeBoard();
    const rail = $('abilityRail');
    const cats = META.categories || ['setup', 'recon', 'smoke', 'damage', 'flash'];
    rail.innerHTML = cats.map(cat => {
      const items = abilities.map((a, i) => ({ a, i })).filter(o => o.a.c === cat);
      if (!items.length) return '';
      return `<div class="rail-cat"><h3>${esc(CAT_LABELS[cat] || cat)}</h3>` + items.map(({ a, i }) => {
        const n = board.counts[i] || 0;
        const agId = a.a;
        return `<button class="abil ${a.id === state.ability ? 'active' : ''} ${n === 0 ? 'zero' : ''}" data-ab="${esc(a.id)}" ${n === 0 ? 'disabled' : ''}>
          <span class="agent-badge" style="--agent:${agentColor(agId)}">${esc(agentNameById(agId).slice(0, 2).toUpperCase())}</span>
          <span><span class="ab-name">${esc(a.n)}</span><br><span class="ab-agent">${esc(agentNameById(agId))}</span></span>
          <span class="ab-n">${n}</span></button>`;
      }).join('') + '</div>';
    }).join('');
    const total = board.counts.reduce((s, x) => s + x, 0);
    $('railHint').textContent = total + ' casts';
  }

  // ------------------------------------------------------------------ canvas drawing
  let plateImgs = {};
  function plateImg(map) {
    if (!plateImgs[map.id]) {
      const img = new Image();
      img.src = map.plate;
      img.onload = () => { if (state.tab === 'operator') drawOpBoard(); else drawBoard(); };
      plateImgs[map.id] = img;
    }
    return plateImgs[map.id];
  }

  let hitZones = [];
  let pointerPos = null;

  function setupCanvas(canvas) {
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const W = Math.max(50, rect.width), H = Math.max(50, rect.height);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, W, H };
  }

  function viewTransform(W, H, map, pad) {
    const [u0, v0, u1, v1] = map.view;
    const scale = Math.min((W - 2 * pad) / (u1 - u0), (H - 2 * pad) / (v1 - v0));
    const ox = (W - (u1 - u0) * scale) / 2 - u0 * scale;
    const oy = (H - (v1 - v0) * scale) / 2 - v0 * scale;
    return { scale, ox, oy, u2x: u => ox + u * scale, v2y: v => oy + v * scale };
  }

  function heatColor(t) {
    const stops = [
      [0.0, [40, 130, 210]],
      [0.3, [56, 189, 248]],
      [0.55, [250, 204, 21]],
      [0.78, [249, 115, 22]],
      [1.0, [244, 63, 94]]
    ];
    t = Math.max(0, Math.min(1, t));
    for (let i = 1; i < stops.length; i++) {
      if (t <= stops[i][0]) {
        const [t0, c0] = stops[i - 1], [t1, c1] = stops[i];
        const k = (t - t0) / (t1 - t0 || 1);
        return [Math.round(c0[0] + (c1[0] - c0[0]) * k), Math.round(c0[1] + (c1[1] - c0[1]) * k), Math.round(c0[2] + (c1[2] - c0[2]) * k)];
      }
    }
    return stops[stops.length - 1][1];
  }

  function drawPlate(ctx, T, map, W, H) {
    const img = plateImg(map);
    if (!img.complete || !img.naturalWidth) return;
    const [u0, v0, u1, v1] = map.view;
    const sx = u0 / 1000 * 256, sy = v0 / 1000 * 256, sw = (u1 - u0) / 1000 * 256, sh = (v1 - v0) / 1000 * 256;
    const dx = T.u2x(u0), dy = T.v2y(v0), dw = (u1 - u0) * T.scale, dh = (v1 - v0) * T.scale;
    ctx.save();
    ctx.globalAlpha = 0.92;
    ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
    ctx.restore();
  }

  function drawHeat(ctx, T, map, pts) {
    if (!pts.length) return;
    const [u0, v0, u1, v1] = map.view;
    const G = 64;
    const grid = new Float32Array(G * G);
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const ci = Math.floor((p.u - u0) / (u1 - u0) * G);
      const cj = Math.floor((p.v - v0) / (v1 - v0) * G);
      if (ci < 0 || ci >= G || cj < 0 || cj >= G) continue;
      grid[cj * G + ci]++;
    }
    let max = 0;
    for (let k = 0; k < grid.length; k++) if (grid[k] > max) max = grid[k];
    if (!max) return;
    const off = document.createElement('canvas');
    off.width = G; off.height = G;
    const octx = off.getContext('2d');
    const img = octx.createImageData(G, G);
    for (let k = 0; k < grid.length; k++) {
      const v = grid[k];
      if (!v) continue;
      const t = Math.min(1, Math.pow(v / max, 0.55));
      const c = heatColor(t);
      img.data[k * 4] = c[0]; img.data[k * 4 + 1] = c[1]; img.data[k * 4 + 2] = c[2];
      img.data[k * 4 + 3] = Math.round(135 + 120 * t);
    }
    octx.putImageData(img, 0, 0);
    const dx = T.u2x(u0), dy = T.v2y(v0), dw = (u1 - u0) * T.scale, dh = (v1 - v0) * T.scale;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.imageSmoothingEnabled = true;
    ctx.filter = 'blur(15px)';
    ctx.globalAlpha = 0.85;
    ctx.drawImage(off, dx, dy, dw, dh);
    ctx.filter = 'blur(4px)';
    ctx.globalAlpha = 0.5;
    ctx.drawImage(off, dx, dy, dw, dh);
    ctx.restore();
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawSpawns(ctx, T, map) {
    map.callouts.forEach(c => {
      if (c.r === 'Spawn' && (c.s === 'Attacker Side' || c.s === 'Defender Side')) {
        const x = T.u2x(c.u), y = T.v2y(c.v);
        const label = c.s === 'Attacker Side' ? 'ATK SPAWN' : 'DEF SPAWN';
        ctx.save();
        ctx.font = '600 10px "JetBrains Mono", monospace';
        ctx.fillStyle = c.s === 'Attacker Side' ? 'rgba(252,165,165,0.75)' : 'rgba(125,211,252,0.75)';
        ctx.textAlign = 'center';
        ctx.fillText(label, x, y);
        ctx.restore();
      }
    });
  }

  function drawZoneMarkers(ctx, T, map, zones, selectedZ, cap, total, W, H) {
    // zones: [{z, roundCount, castCount}]
    const list = zones.slice(0, cap);
    hitZones = [];
    const drawn = new Set(list.map(o => o.z));
    if (selectedZ >= 0 && !drawn.has(selectedZ)) {
      const extra = zones.find(o => o.z === selectedZ);
      if (extra) list.push(extra);
    }
    // draw non-selected first, selected last
    list.sort((a, b) => (a.z === selectedZ ? 1 : 0) - (b.z === selectedZ ? 1 : 0));
    list.forEach((o, li) => {
      const c = map.callouts[o.z];
      if (!c) return;
      const x = T.u2x(c.u), y = T.v2y(c.v);
      const isSel = o.z === selectedZ;
      const share = total ? o.roundCount / total : 0;
      const r = isSel ? 30 : Math.max(13, Math.min(24, 11 + share * 40));
      hitZones.push({ z: o.z, x, y, r: Math.max(r, 18), o, c });
      ctx.save();
      if (isSel) {
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(251,191,36,0.12)'; ctx.fill();
        ctx.lineWidth = 2.4; ctx.strokeStyle = '#fbbf24'; ctx.stroke();
        ctx.beginPath(); ctx.arc(x, y, r + 5, 0, Math.PI * 2);
        ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(251,191,36,0.35)'; ctx.stroke();
      } else {
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.lineWidth = 1.4; ctx.strokeStyle = 'rgba(233,239,249,0.55)';
        ctx.fillStyle = 'rgba(8,12,22,0.25)'; ctx.fill(); ctx.stroke();
      }
      // label pill (alternate above / below to reduce collisions)
      const main = `${c.n}`;
      const sub = isSel ? ` · ${pct(share)}` : ` · ${o.roundCount}`;
      ctx.font = (isSel ? '800 12px ' : '600 11px ') + '"Inter", sans-serif';
      const tw = ctx.measureText(main).width;
      ctx.font = '700 11px "JetBrains Mono", monospace';
      const sw = ctx.measureText(sub).width;
      const w = tw + sw + 16, h = 22;
      let lx = x - w / 2, ly = (li % 2 === 1 && !isSel) ? y + r + 8 : y - r - h - 9;
      if (ly + h > H - 4) ly = y - r - h - 9;
      if (ly < 4) ly = y + r + 8;
      lx = Math.max(4, Math.min(W - w - 4, lx));
      roundRect(ctx, lx, ly, w, h, 7);
      ctx.fillStyle = isSel ? 'rgba(40,30,8,0.92)' : 'rgba(8,12,22,0.82)';
      ctx.fill();
      ctx.lineWidth = 1; ctx.strokeStyle = isSel ? 'rgba(251,191,36,0.9)' : 'rgba(42,58,89,0.9)'; ctx.stroke();
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.font = (isSel ? '800 12px ' : '600 11px ') + '"Inter", sans-serif';
      ctx.fillStyle = isSel ? '#fde68a' : '#e9eff9';
      ctx.fillText(main, lx + 8, ly + h / 2 + 0.5);
      ctx.font = '700 11px "JetBrains Mono", monospace';
      ctx.fillStyle = isSel ? '#fbbf24' : '#9fb0c9';
      ctx.fillText(sub, lx + 8 + tw, ly + h / 2 + 0.5);
      ctx.restore();
    });
  }

  // ------------------------------------------------------------------ utility board draw
  function drawBoard() {
    const canvas = $('board');
    if (!canvas || canvas.offsetWidth === 0) return;
    const map = maps[mapIndex[state.map]];
    const { ctx, W, H } = setupCanvas(canvas);
    ctx.clearRect(0, 0, W, H);
    const T = viewTransform(W, H, map, 12);
    drawPlate(ctx, T, map, W, H);

    const { zones } = selectedAnalysis();
    const stats = statsFor(state.team, state.map, state.side, state.patch);
    const ab = abilities[abIndex[state.ability]];
    const agentI = ab ? agentIndexById[ab.a] : -1;
    const total = stats.agentRounds.get(agentI) || 0;
    const zoneSel = state.zone >= 0 && zones.some(z => z.z === state.zone) ? state.zone : (zones[0] ? zones[0].z : -1);
    if (state.zone !== zoneSel) state.zone = zoneSel;

    // heat points
    const heatPts = [];
    let allRows = [];
    zones.forEach(z => { for (const r of z.rows) { heatPts.push({ u: r[6], v: r[7] }); allRows.push(r); } });
    drawHeat(ctx, T, map, heatPts);

    // aim ticks + cast dots
    const maxDots = 1400;
    const stride = Math.max(1, Math.ceil(allRows.length / maxDots));
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < allRows.length; i += stride) {
      const r = allRows[i];
      const x = T.u2x(r[6]), y = T.v2y(r[7]);
      if (state.showAim && r[8] >= 0) {
        const rad = r[8] * Math.PI / 180;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.cos(rad) * 11, y + Math.sin(rad) * 11);
        ctx.strokeStyle = 'rgba(125,211,252,0.5)';
        ctx.lineWidth = 1.1;
        ctx.stroke();
      }
    }
    if (state.showDots) {
      for (let i = 0; i < allRows.length; i += stride) {
        const r = allRows[i];
        ctx.beginPath();
        ctx.arc(T.u2x(r[6]), T.v2y(r[7]), 1.9, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.62)';
        ctx.fill();
      }
    }
    ctx.restore();

    // highlight round
    if (state.hl && state.hl.g !== undefined) {
      const z = zones.find(zz => zz.rounds.has(state.hl.key));
      if (z) {
        const row = z.rows.find(r => r[0] * 100 + r[1] === state.hl.key);
        if (row) {
          const x = T.u2x(row[6]), y = T.v2y(row[7]);
          ctx.save();
          ctx.beginPath(); ctx.arc(x, y, 15, 0, Math.PI * 2);
          ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 2.4; ctx.stroke();
          ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2);
          ctx.fillStyle = '#fbbf24'; ctx.fill();
          ctx.restore();
        }
      }
    }

    drawSpawns(ctx, T, map);
    drawZoneMarkers(ctx, T, map, zones, zoneSel, 6, total, W, H);
  }

  function drawOpBoard() {
    const canvas = $('opBoard');
    if (!canvas || canvas.offsetWidth === 0) return;
    const map = maps[mapIndex[state.map]];
    const { ctx, W, H } = setupCanvas(canvas);
    ctx.clearRect(0, 0, W, H);
    const T = viewTransform(W, H, map, 12);
    drawPlate(ctx, T, map, W, H);
    const op = computeOperator();
    const pts = op.kills.map(k => ({ u: k[4], v: k[5] }));
    drawHeat(ctx, T, map, pts);
    if (state.opDots) {
      ctx.save();
      op.kills.forEach(k => {
        const x = T.u2x(k[4]), y = T.v2y(k[5]);
        ctx.beginPath(); ctx.arc(x, y, k[7] ? 4.2 : 3, 0, Math.PI * 2);
        ctx.fillStyle = k[7] ? '#fbbf24' : 'rgba(255,255,255,0.8)';
        ctx.fill();
        if (k[7]) { ctx.strokeStyle = 'rgba(251,191,36,0.6)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x, y, 7.5, 0, Math.PI * 2); ctx.stroke(); }
      });
      ctx.restore();
    }
    // zone counts
    const zc = new Map();
    op.kills.forEach(k => zc.set(k[6], (zc.get(k[6]) || 0) + 1));
    const zones = [...zc.entries()].map(([z, n]) => ({ z, roundCount: n, castCount: n })).sort((a, b) => b.roundCount - a.roundCount);
    if (state.opZone < 0 || !zones.some(z => z.z === state.opZone)) state.opZone = zones[0] ? zones[0].z : -1;
    drawSpawns(ctx, T, map);
    drawZoneMarkers(ctx, T, map, zones, state.opZone, 5, Math.max(1, op.kills.length), W, H);
  }

  // ------------------------------------------------------------------ rendering: insight panels
  function renderInsight() {
    const map = maps[mapIndex[state.map]];
    const selfMode = state.tab === 'self';
    const ins = buildSetupInsight({
      team: state.team, mapId: state.map, side: state.side, abilityId: state.ability,
      phases: state.phases, mode: selfMode ? 'self' : 'scout'
    });
    $('boardMap').textContent = map.name;
    $('boardSub').textContent = `· ${state.team} · ${sideTitle(state.side)} ${selfMode ? '· self-scout' : 'setup'}`;

    const card = $('insightCard');
    if (ins.empty) {
      card.innerHTML = `<div class="eyebrow">${selfMode ? 'SELF-SCOUT' : 'SCOUT'}</div><div class="empty">${esc(ins.text)}</div>`;
      return;
    }
    const zones = ins.zones.slice(0, 5);
    const selZ = state.zone >= 0 ? state.zone : ins.zoneId;
    const selZone = ins.zones.find(z => z.z === selZ) || ins.zones[0];
    const selIsTop = selZone.z === ins.zoneId;
    const selShare = ins.agentRounds ? selZone.roundCount / ins.agentRounds : 0;

    // evidence rows for the selected zone
    const byRound = new Map();
    for (const r of selZone.rows) {
      const k = r[0] * 100 + r[1];
      if (!byRound.has(k)) byRound.set(k, r);
    }
    const evRows = [...byRound.entries()].map(([k, r]) => ({ k, r }));
    evRows.sort((a, b) => (games[b.r[0]].d || '').localeCompare(games[a.r[0]].d || '') || (a.r[1] - b.r[1]));
    const shown = evRows.slice(0, 10);

    const confClass = ins.conf === 'HIGH' ? 'high' : '';
    const label = selfMode ? 'SELF-SCOUT' : (ins.conf === 'HIGH' ? 'TENDENCY' : ins.conf === 'MEDIUM' ? 'PATTERN' : 'EARLY READ');

    card.innerHTML = `
      <div class="eyebrow ${selfMode ? 'self' : confClass}">${label} <span class="pill">${ins.conf} CONFIDENCE</span></div>
      <h2 class="headline">${ins.headline}</h2>
      <p class="claim">${ins.claim}</p>
      <div class="evidence">
        <span class="ev"><b>${ins.roundCount}</b>/${ins.agentRounds} rounds</span>
        <span class="ev"><b>${pct(ins.share)}</b> of ${esc(ins.agentName)} ${sideLabel(ins.side)} rounds</span>
        <span class="ev"><b>${ins.castCount}</b> casts</span>
        <span class="ev"><b>${ins.games}</b> games · ${ins.series} series</span>
      </div>
      <div class="section-label">${selfMode ? 'How to break your own tell' : 'How to play it'}</div>
      <ul class="antistrat ${selfMode ? 'self' : ''}">${ins.bullets.map(b => `<li>${b}</li>`).join('')}</ul>
      <div class="section-label">All spots · ${esc(ins.ability.n)}</div>
      <div class="zone-tabs">
        ${zones.map(z => `<button class="zone-tab ${z.z === selZ ? 'active' : ''}" data-zone="${z.z}">${esc(mapCalloutName(ins.mapId, z.z))}<span class="n">${z.roundCount}</span></button>`).join('')}
      </div>
      <div class="section-label">Evidence rounds · ${esc(mapCalloutName(ins.mapId, selZone.z))} ${selIsTop ? '' : `(${pct(selShare)} of ${ins.agentRounds})`}</div>
      <div class="evidence-list">
        ${shown.length ? shown.map(({ k, r }) => {
          const g = games[r[0]];
          const player = players[r[2]];
          const ab = abilities[ins.ability ? abIndex[ins.ability.id] : 0];
          const ag = agentNameById(ins.agentId);
          return `<button class="ev-row ${state.hl && state.hl.key === k ? 'hl' : ''}" data-ev="${k}">
            <span class="ev-date">${esc(g.d)}</span>
            <span class="ev-main"><b>${esc(g.t[0])} ${g.sc[0]}–${g.sc[1]} ${esc(g.t[1])}</b> · R${r[1]} · ${esc(player)} (${esc(ag)})</span>
            <span class="ev-zone">${esc(mapCalloutName(ins.mapId, r[10]))}</span>
          </button>`;
        }).join('') : '<div class="empty">No rounds in this zone with the current filters.</div>'}
      </div>
      ${evRows.length > shown.length ? `<div class="hint" style="margin-top:6px">Showing ${shown.length} of ${evRows.length} rounds</div>` : ''}
    `;
    card._ins = ins;
  }

  function renderSelfList() {
    if (state.tab !== 'self') { $('selfList').classList.add('hidden'); return; }
    const el = $('selfList');
    el.classList.remove('hidden');
    const board = computeBoard();
    const stats = statsFor(state.team, state.map, state.side, state.patch);
    const items = [];
    board.byAbility.forEach((entry, ai) => {
      const ab = abilities[ai];
      if (!ab || ab.c !== 'setup') return;
      const agentI = agentIndexById[ab.a];
      const agentRounds = stats.agentRounds.get(agentI) || 0;
      if (agentRounds < 6) return;
      const zones = mergeZones(entry, state.phases);
      if (!zones.length) return;
      let totalCasts = 0;
      zones.forEach(z => { totalCasts += z.castCount; });
      if (totalCasts < 5) return;
      const top = zones[0];
      const share = top.roundCount / agentRounds;
      items.push({ ai, ab, share, rounds: top.roundCount, agentRounds, zone: mapCalloutName(state.map, top.z), score: share * Math.sqrt(top.roundCount) });
    });
    items.sort((a, b) => b.score - a.score);
    const top = items.slice(0, 4);
    el.innerHTML = `<div class="section-label">Your most repeatable setups · ${esc(maps[mapIndex[state.map]].name)} ${sideTitle(state.side)}</div>
      <div class="self-list">` + top.map(o =>
      `<button class="self-row" data-selfab="${esc(o.ab.id)}">
        <span><span class="sr-t">${esc(o.ab.n)} · ${esc(o.zone)}</span><br><span class="sr-s">${o.ab.n} by ${esc(agentNameById(o.ab.a))} · ${o.rounds}/${o.agentRounds} rounds</span></span>
        <span class="sr-p">${pct(o.share)}</span>
        <span class="bar"><i style="width:${Math.round(o.share * 100)}%"></i></span>
      </button>`).join('') + '</div>';
  }

  // ------------------------------------------------------------------ operator panel
  function renderOperator() {
    const map = maps[mapIndex[state.map]];
    const op = computeOperator();
    const ins = buildOperatorInsight(op);
    $('opBoardMap').textContent = map.name;
    $('opBoardSub').textContent = `· ${state.team} · ${sideTitle(state.side)} · Operator kills`;
    const kpis = $('opKpis');
    const kills = op.kills;
    if (ins.empty) {
      kpis.innerHTML = '';
      $('opInsight').innerHTML = `<div class="empty">${esc(ins.text)}</div>`;
      $('opPlayers').innerHTML = '';
      $('opHist').innerHTML = '';
      drawOpBoard();
      return;
    }
    const primaryName = ins.primary ? players[ins.primary[0]] : '—';
    const primaryShare = ins.primary ? ins.primary[1] / Math.max(1, ins.opRounds) : 0;
    kpis.innerHTML = `
      <div class="kpi"><div class="k-label">Operator round share</div><div class="k-val blue">${pct(ins.opShare)}</div><div class="k-sub">${ins.opRounds} of ${ins.sideRounds} ${sideLabel(ins.side)} rounds</div></div>
      <div class="kpi"><div class="k-label">Primary carrier</div><div class="k-val gold">${esc(primaryName)}</div><div class="k-sub">${ins.primary ? `${ins.primary[1]} Op rounds · ${pct(primaryShare)}${ins.primary[1] ? '' : ''}` : 'no Operator rounds'}</div></div>
      <div class="kpi"><div class="k-label">Operator kills</div><div class="k-val hot">${ins.kills}</div><div class="k-sub">${ins.firstKills} opening kills · ${ins.opRounds ? (ins.kills / ins.opRounds).toFixed(2) : '0'} per Op round</div></div>
      <div class="kpi"><div class="k-label">Kill timing</div><div class="k-val">${ins.median === null ? '—' : ins.median + 's'}</div><div class="k-sub">median · ${pct(kills.length ? ins.early20 / kills.length : 0)} inside 0:20</div></div>
    `;

    $('opInsight').innerHTML = `
      <div class="eyebrow ${ins.conf === 'HIGH' ? 'high' : ''}">OPERATOR READ <span class="pill">${ins.conf} CONFIDENCE</span></div>
      <h2 class="headline">${ins.headline}</h2>
      <p class="claim">${ins.claim}</p>
      <div class="evidence">
        <span class="ev"><b>${ins.sideRounds}</b> ${sideLabel(ins.side)} rounds</span>
        <span class="ev"><b>${ins.opRounds}</b> Op rounds</span>
        <span class="ev"><b>${ins.kills}</b> Op kills</span>
        ${ins.medAdv !== null ? `<span class="ev">depth <b>${Math.round(ins.medAdv * 100)}%</b> to spawn</span>` : ''}
      </div>
      <div class="section-label">How to play against it</div>
      <ul class="antistrat">${ins.bullets.map(b => `<li>${b}</li>`).join('')}</ul>
    `;

    // players table
    const rowsP = new Map();
    ins.playerRounds.forEach(([pid, n]) => {
      rowsP.set(pid, { pid, opRounds: n, kills: ins.byPlayerKills.get(pid) || 0 });
    });
    ins.byPlayerKills.forEach((k, pid) => {
      if (!rowsP.has(pid)) rowsP.set(pid, { pid, opRounds: 0, kills: k });
    });
    const roster = rosterOnMap(state.team, state.map);
    const agByPlayer = new Map(roster.map(p => [p.idx, p.agent]));
    const plist = [...rowsP.values()].sort((a, b) => b.opRounds - a.opRounds || b.kills - a.kills);
    // per player kill timing/zones
    const pStats = new Map();
    kills.forEach(k => {
      let o = pStats.get(k[2]); if (!o) { o = { times: [], zones: new Map() }; pStats.set(k[2], o); }
      o.times.push(k[3]); o.zones.set(k[6], (o.zones.get(k[6]) || 0) + 1);
    });
    $('opPlayers').innerHTML = `<table class="player-table"><thead><tr><th>Player</th><th>Op rounds</th><th>Share</th><th style="text-align:right">Kills</th><th>Median</th><th>Top spot</th></tr></thead><tbody>` +
      (plist.length ? plist.map(p => {
        const st = pStats.get(p.pid);
        const med = st && st.times.length ? st.times.sort((a, b) => a - b)[Math.floor(st.times.length / 2)] + 's' : '—';
        const tz = st ? [...st.zones.entries()].sort((a, b) => b[1] - a[1])[0] : null;
        return `<tr>
          <td><span class="p-name">${esc(players[p.pid])}</span> <span class="p-agent">${esc(agByPlayer.get(p.pid) || '')}</span></td>
          <td class="num">${p.opRounds}</td>
          <td class="num">${p.opRounds ? pct(p.opRounds / Math.max(1, ins.opRounds)) : '—'}</td>
          <td class="num">${p.kills}</td>
          <td class="num">${med}</td>
          <td>${tz ? esc(mapCalloutName(state.map, tz[0])) : '—'}</td>
        </tr>`;
      }).join('') : '<tr><td colspan="6" class="empty">No Operator rounds or kills with these filters.</td></tr>') +
      '</tbody></table>';

    // histogram
    const buckets = [0, 10, 20, 30, 40];
    const counts = [0, 0, 0, 0, 0];
    kills.forEach(k => {
      const t = k[3];
      const b = t < 10 ? 0 : t < 20 ? 1 : t < 30 ? 2 : t < 40 ? 3 : 4;
      counts[b]++;
    });
    const mx = Math.max(1, ...counts);
    $('opHist').innerHTML = buckets.map((b, i) =>
      `<div class="h-col"><span class="h-n">${counts[i]}</span><div class="h-bar" style="height:${Math.max(3, Math.round(counts[i] / mx * 82))}%"></div><span class="h-l">${b}–${i === 4 ? '' : b + 10}${i === 4 ? 's+' : 's'}</span></div>`).join('');

    drawOpBoard();
  }

  // ------------------------------------------------------------------ tooltips + events
  function bindCanvas(canvas, tooltip) {
    canvas.addEventListener('mousemove', e => {
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left, my = e.clientY - rect.top;
      let best = null, bd = 1e9;
      for (const h of hitZones) {
        const d = Math.hypot(h.x - mx, h.y - my);
        if (d < h.r + 8 && d < bd) { bd = d; best = h; }
      }
      if (!best) { tooltip.style.opacity = 0; return; }
      const map = maps[mapIndex[state.map]];
      const stats = statsFor(state.team, state.map, state.side, state.patch);
      let sub;
      if (state.tab === 'operator') {
        sub = `${best.o.roundCount} Operator kill${best.o.roundCount === 1 ? '' : 's'} here`;
      } else {
        const ab = abilities[abIndex[state.ability]];
        const agentI = ab ? agentIndexById[ab.a] : -1;
        const total = stats.agentRounds.get(agentI) || 0;
        sub = `${best.o.castCount} casts · ${best.o.roundCount} round${best.o.roundCount === 1 ? '' : 's'}${total ? ' · ' + pct(best.o.roundCount / total) : ''}`;
      }
      tooltip.innerHTML = `<b>${esc(best.c.n)}</b><span class="t-mono">${esc(sub)}</span>`;
      tooltip.style.left = Math.min(rect.width - 170, Math.max(4, mx + 14)) + 'px';
      tooltip.style.top = Math.max(4, my - 12) + 'px';
      tooltip.style.opacity = 1;
    });
    canvas.addEventListener('mouseleave', () => { tooltip.style.opacity = 0; });
    canvas.addEventListener('click', e => {
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left, my = e.clientY - rect.top;
      let best = null, bd = 1e9;
      for (const h of hitZones) {
        const d = Math.hypot(h.x - mx, h.y - my);
        if (d < h.r + 10 && d < bd) { bd = d; best = h; }
      }
      if (!best) return;
      if (state.tab === 'operator') { state.opZone = best.z; drawOpBoard(); }
      else { state.zone = best.z; state.hl = null; renderInsight(); drawBoard(); }
    });
  }
  bindCanvas($('board'), $('tooltip'));
  bindCanvas($('opBoard'), $('opTooltip'));

  // ------------------------------------------------------------------ refresh / events
  function refresh() {
    // toggle visibility
    const isOp = state.tab === 'operator';
    $('boardLayout').classList.toggle('hidden', isOp);
    $('opLayout').classList.toggle('hidden', !isOp);
    $('boardLayout').classList.toggle('board-layout', !isOp);
    phaseCtl.style.display = isOp ? 'none' : '';
    playerCtl.style.display = isOp ? 'none' : '';
    tabsEl.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.tab === state.tab));
    $('copyBtn').style.display = isOp ? 'none' : '';
    const badge = $('dataBadge');
    const live = META.kind === 'live';
    badge.className = 'data-badge ' + (live ? '' : 'demo');
    badge.innerHTML = `<span class="dot"></span>${live ? 'GRID DATA · LOCAL' : 'DEMO DATA · SIMULATED'}`;
    badge.title = live
      ? `Licensed GRID hackathon dataset (${META.counts.series} series · ${META.counts.games} maps · ${META.counts.rounds} rounds). Stays on this machine.`
      : `Synthetic demo dataset for the public site (${META.counts.games} maps · ${META.counts.rounds} rounds). Run locally against the GRID data for real scouting.`;

    renderTeamSelect();
    renderMapChips();
    renderSideSeg();
    renderPatchSelect();
    renderPhaseChips();
    renderPlayerSelect();

    if (isOp) {
      state.team = state.tab === 'self' ? state.teamSelf : state.teamOpp;
      renderOperator();
    } else {
      state.team = state.tab === 'self' ? state.teamSelf : state.teamOpp;
      renderPlayerSelect();
      renderRail();
      renderSelfList();
      // if selected ability has zero casts, fall back to the strongest available setup ability
      const board = computeBoard();
      if (!board.counts[abIndex[state.ability]]) {
        let best = -1, bestN = -1;
        abilities.forEach((a, i) => {
          if (a.c === 'setup' && board.counts[i] > bestN) { bestN = board.counts[i]; best = i; }
        });
        if (best >= 0 && bestN > 0) state.ability = abilities[best].id;
      }
      state.zone = -1;
      state.hl = null;
      renderInsight();
      // set zone to top after insight
      const ins = $('insightCard')._ins;
      if (ins && !ins.empty) state.zone = ins.zoneId;
      drawBoard();
    }
    $('footer').innerHTML = `<b>Skywatch</b> · ${metaFooter()}`;
  }

  function metaFooter() {
    const c = META.counts;
    const live = META.kind === 'live';
    return live
      ? `${esc(META.subtitle)} — ${c.series} series · ${c.games} maps · ${c.rounds.toLocaleString()} rounds · ${c.casts.toLocaleString()} ability casts · ${c.opKills.toLocaleString()} Operator kills. Map plates are drawn from where players actually stood — no Riot artwork. Callout names from valorant-api.com. Data © GRID / Cloud9, used under the hackathon licence and never published.`
      : `Synthetic demo dataset (${c.games} simulated maps · ${c.rounds} rounds · ${c.casts.toLocaleString()} casts) with fictional teams, built to show the product without redistributing licensed GRID data. Map plates are data-derived occupancy charts. Callout names from valorant-api.com.`;
  }

  function selectAbility(id) {
    const ab = abilities[abIndex[id]];
    if (!ab) return;
    const prev = abilities[abIndex[state.ability]];
    if (prev && (prev.c === 'setup') !== (ab.c === 'setup')) {
      state.phases = ab.c === 'setup' ? new Set([0]) : new Set([1, 2, 3]);
      renderPhaseChips();
    }
    state.ability = id;
    state.zone = -1;
    state.hl = null;
    renderRail();
    renderInsight();
    const ins = $('insightCard')._ins;
    if (ins && !ins.empty) state.zone = ins.zoneId;
    drawBoard();
  }

  // tabs
  tabsEl.addEventListener('click', e => {
    const b = e.target.closest('.tab'); if (!b) return;
    const tab = b.dataset.tab;
    if (tab === state.tab) return;
    if (state.tab === 'self') {
      state.teamOpp = state.teamOpp || state.team;
    } else {
      state.teamOpp = state.team;
    }
    state.tab = tab;
    if (tab === 'self') {
      const prevAb = state.ability;
      state.team = state.teamSelf;
      if (DEF.self && state.map === DEF.utility.map && state.ability === DEF.utility.ability) {
        state.map = DEF.self.map; state.ability = DEF.self.ability; state.side = DEF.self.side; state.phases = new Set([0]);
      } else {
        state.ability = prevAb;
      }
    } else {
      state.team = state.teamOpp || state.team;
    }
    state.player = -1; state.zone = -1; state.hl = null;
    refresh();
  });

  teamSel.addEventListener('change', () => {
    state.team = teamSel.value;
    if (state.tab === 'self') state.teamSelf = state.team; else state.teamOpp = state.team;
    state.player = -1; state.zone = -1; state.hl = null;
    refresh();
  });

  mapChips.addEventListener('click', e => {
    const b = e.target.closest('.chip'); if (!b) return;
    state.map = b.dataset.map; state.player = -1; state.zone = -1; state.hl = null;
    refresh();
  });

  sideSeg.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    state.side = +b.dataset.side; state.zone = -1; state.hl = null;
    refresh();
  });

  patchSel.addEventListener('change', () => {
    state.patch = +patchSel.value; state.zone = -1; state.hl = null;
    refresh();
  });

  phaseChips.addEventListener('click', e => {
    const b = e.target.closest('.chip'); if (!b) return;
    const ph = +b.dataset.ph;
    if (state.phases.has(ph)) { if (state.phases.size === 1) return; state.phases.delete(ph); }
    else state.phases.add(ph);
    state.zone = -1; state.hl = null;
    renderPhaseChips();
    renderInsight();
    const ins = $('insightCard')._ins;
    if (ins && !ins.empty) state.zone = ins.zoneId;
    drawBoard();
  });

  playerSel.addEventListener('change', () => {
    state.player = +playerSel.value; state.zone = -1; state.hl = null;
    renderPlayerSelect();
    renderRail();
    renderInsight();
    const ins = $('insightCard')._ins;
    if (ins && !ins.empty) state.zone = ins.zoneId;
    drawBoard();
  });

  $('abilityRail').addEventListener('click', e => {
    const b = e.target.closest('.abil'); if (!b || b.disabled) return;
    selectAbility(b.dataset.ab);
  });

  $('selfList').addEventListener('click', e => {
    const b = e.target.closest('.self-row'); if (!b) return;
    selectAbility(b.dataset.selfab);
    renderSelfList();
  });

  $('insightCard').addEventListener('click', e => {
    const z = e.target.closest('.zone-tab');
    if (z) { state.zone = +z.dataset.zone; state.hl = null; renderInsight(); drawBoard(); return; }
    const row = e.target.closest('.ev-row');
    if (row) {
      const k = +row.dataset.ev;
      state.hl = state.hl && state.hl.key === k ? null : { key: k, g: Math.floor(k / 100) };
      // make sure the highlighted round belongs to the selected zone
      const ins = $('insightCard')._ins;
      if (state.hl && ins && !ins.empty) {
        const z0 = ins.zones.find(zz => zz.z === state.zone);
        if (z0 && z0.rounds.has(k)) { /* ok */ }
      }
      renderInsight();
      const ins2 = $('insightCard')._ins;
      if (ins2 && !ins2.empty) state.zone = state.zone;
      drawBoard();
    }
  });

  $('aimToggle').addEventListener('click', () => {
    state.showAim = !state.showAim; $('aimToggle').classList.toggle('on', state.showAim); drawBoard();
  });
  $('dotsToggle').addEventListener('click', () => {
    state.showDots = !state.showDots; $('dotsToggle').classList.toggle('on', state.showDots); drawBoard();
  });
  $('opDotsToggle').addEventListener('click', () => {
    state.opDots = !state.opDots; $('opDotsToggle').classList.toggle('on', state.opDots); drawOpBoard();
  });

  // copy report
  function toast(msg) {
    const t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 1800);
  }
  $('copyBtn').addEventListener('click', () => {
    const ins = $('insightCard')._ins;
    if (!ins || ins.empty) { toast('Nothing to copy for this filter'); return; }
    const strip = s => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
    const md = [
      `# Skywatch scout — ${state.team} · ${maps[mapIndex[state.map]].name} · ${sideTitle(state.side)}`,
      '',
      `**${strip(ins.headline)}**`,
      '',
      strip(ins.claim),
      '',
      `Evidence: ${ins.roundCount}/${ins.agentRounds} rounds · ${pct(ins.share)} · ${ins.castCount} casts · ${ins.games} games (${ins.series} series).`,
      '',
      `## How to play it`,
      ...ins.bullets.map(b => '- ' + strip(b)),
      '',
      `Dataset: ${META.title || 'Skywatch'} (${META.counts.series || 'demo'} series · ${META.counts.games} maps · ${META.counts.rounds} rounds)`
    ].join('\n');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(md).then(() => toast('Scout report copied to clipboard')).catch(() => fallbackCopy(md));
    } else fallbackCopy(md);
  });
  function fallbackCopy(text) {
    const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); toast('Scout report copied to clipboard'); } catch (e) { toast('Copy blocked by the browser'); }
    ta.remove();
  }

  // resize
  let raf = null;
  const ro = new ResizeObserver(() => {
    if (raf) cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => { if (state.tab === 'operator') drawOpBoard(); else drawBoard(); });
  });
  ro.observe($('canvasWrap'));
  ro.observe($('opCanvasWrap'));

  // boot
  refresh();
  window.__skywatch = { state, refresh, computeBoard, statsFor, mergeZones, buildSetupInsight, computeOperator, buildOperatorInsight, DS, META };
})();
