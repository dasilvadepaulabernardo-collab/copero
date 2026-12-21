import test from 'node:test';
import assert from 'node:assert/strict';
import { CLUBS, CONTINENTAL_RIVALS, DERIVED_COMPETITIONS, getDerivedCompetitionsForLeague } from './clubs';
import { getSportsDbSearchProfile, getStaticClubCrestUrl, hasDynamicClubCrestLookup } from './clubLogos';

test('every playable club has a real badge source or a resolvable dynamic badge lookup', () => {
  const clubs = [...CLUBS, ...CONTINENTAL_RIVALS];
  assert.equal(clubs.length, 158);
  for (const club of clubs) {
    assert.ok(
      getStaticClubCrestUrl(club.id) || hasDynamicClubCrestLookup(club.id),
      `Missing badge source for ${club.name} (${club.id})`
    );
    const profile = getSportsDbSearchProfile(club);
    assert.ok(profile.query.trim(), `Missing crest search query for ${club.name}`);
    assert.ok(profile.countries.length > 0, `Missing crest country for ${club.name}`);
  }
});

test('local European country labels are translated to TheSportsDB country names', () => {
  const expected: Record<string, string> = {
    'bournemouth': 'England',
    'bologna': 'Italy',
    'angers': 'France',
    'alaves': 'Spain',
    'augsburg': 'Germany',
  };
  for (const [clubId, country] of Object.entries(expected)) {
    const club = CLUBS.find((entry) => entry.id === clubId);
    assert.ok(club, `Missing club ${clubId}`);
    assert.ok(getSportsDbSearchProfile(club).countries.includes(country), `${clubId} should query ${country}`);
  }
});

test('clubs with ambiguous or localized names use explicit crest search aliases', () => {
  const expected: Record<string, string> = {
    'coventry-city': 'Coventry City',
    'le-mans': 'Le Mans FC',
    'koln': '1. FC Koln',
    'paris-fc': 'Paris FC',
  };
  for (const [clubId, query] of Object.entries(expected)) {
    const club = CLUBS.find((entry) => entry.id === clubId);
    assert.ok(club, `Missing club ${clubId}`);
    assert.equal(getSportsDbSearchProfile(club).query, query);
  }
});


test('Barra-SC and Operário-PR use explicit crest URLs instead of badge-less TheSportsDB lookups', () => {
  assert.equal(
    getStaticClubCrestUrl('barra-sc'),
    'https://www.footylogos.com/dls/logo/barra.png'
  );
  assert.equal(
    getStaticClubCrestUrl('operario-pr'),
    'https://www.footylogos.com/dls/logo/operario-ferroviario.png'
  );
});


test('derived competition catalogue includes the requested domestic, continental and international cups', () => {
  const names = new Set(DERIVED_COMPETITIONS.map((competition) => competition.name));
  for (const name of ['Copa do Brasil', 'Copa do Mundo', 'UEFA Champions League', 'Copa Libertadores', 'Coupe de France', 'Copa del Rey', 'Coppa Italia', 'Mundial de Clubes', 'Supercopa do Brasil', 'UEFA Europa League', 'UEFA Conference League', 'UEFA Super Cup', 'UEFA Nations League', 'International Friendly Games']) {
    assert.ok(names.has(name), `Missing competition ${name}`);
  }
  assert.ok(getDerivedCompetitionsForLeague('BRASILEIRAO_A').some((competition) => competition.id === 'SUPERCOPA_DO_BRASIL'));
  assert.ok(getDerivedCompetitionsForLeague('LIGUE_1').some((competition) => competition.id === 'COUPE_DE_FRANCE'));
});


test('Nottingham Forest uses the explicit official Premier League crest asset', () => {
  assert.equal(
    getStaticClubCrestUrl('nottingham-forest'),
    'https://resources.premierleague.com/premierleague25/badges-alt/17.svg'
  );
});
