import test from 'node:test';
import assert from 'node:assert/strict';
import { CLUBS } from './clubs';
import { getCurrentSquadPlayers, REAL_WORLD_PLAYERS_2026_27 } from './worldFootball';

test('all 20 Premier League clubs use real 2026/27 squad entries without synthetic fillers', () => {
  const premierLeagueClubs = CLUBS.filter((club) => club.leagueId === 'PREMIER_LEAGUE');
  assert.equal(premierLeagueClubs.length, 20);
  for (const club of premierLeagueClubs) {
    const squad = getCurrentSquadPlayers(club.id);
    assert.ok(squad.length >= 22, `${club.name} should have a full real squad`);
    assert.ok(squad.every((player) => player.source === 'official-squad-2026-27'), `${club.name} contains a generated reserve`);
    assert.equal(new Set(squad.map((player) => player.id)).size, squad.length, `${club.name} has duplicate player IDs`);
  }
});

test('Sunderland has its official 2026/27 named squad', () => {
  const names = new Set(getCurrentSquadPlayers('sunderland').map((player) => player.name));
  for (const name of ['Robin Roefs', 'Dan Ballard', 'Granit Xhaka', 'Enzo Le Fée', 'Brian Brobbey', 'Wilson Isidor']) {
    assert.ok(names.has(name), `missing Sunderland player ${name}`);
  }
});

test('Manchester City does not create synthetic Guilherme Ferreira reserves', () => {
  const squad = getCurrentSquadPlayers('manchester-city');
  assert.ok(squad.some((player) => player.name === 'Erling Haaland'));
  assert.ok(squad.some((player) => player.name === 'Rayan Cherki'));
  assert.ok(!squad.some((player) => player.name === 'Guilherme Ferreira'));
  assert.ok(squad.every((player) => player.source !== 'generated-reserve'));
});

test('every Premier League real player is assigned to one of the 20 league clubs', () => {
  const clubIds = new Set(CLUBS.filter((club) => club.leagueId === 'PREMIER_LEAGUE').map((club) => club.id));
  const leaguePlayers = REAL_WORLD_PLAYERS_2026_27.filter((player) => clubIds.has(player.clubId));
  assert.ok(leaguePlayers.length >= 500, `expected broad PL coverage, got ${leaguePlayers.length}`);
  assert.ok(leaguePlayers.every((player) => player.source === 'official-squad-2026-27'));
});
