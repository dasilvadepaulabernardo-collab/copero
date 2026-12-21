import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSofaScoreAttributeOverview, parseExternalPlayerAttributeOverview, findExactExternalPlayerCandidate, isSofaScoreAttributeSnapshot, shouldLookupPublicPlayerAttributes, publicProfileMatchesRosterContext } from './sofascore';

test('SofaScore parser selects only current yearShift zero attributes', () => {
  const parsed = parseSofaScoreAttributeOverview({
    playerAttributeOverviews: [
      { yearShift: -1, position: 'F', attacking: 91, creativity: 80, defending: 20, technical: 90, tactical: 75 },
      { yearShift: 0, position: 'F', attacking: 86, creativity: 54, defending: 34, technical: 66, tactical: 76 },
    ],
    averageAttributeOverviews: [
      { yearShift: 0, position: 'F', attacking: 61, creativity: 45, defending: 32, technical: 54, tactical: 43 },
    ],
  });
  assert.deepEqual(parsed?.attributes, {
    kind: 'OUTFIELD', attacking: 86, creativity: 54, defending: 34, technical: 66, tactical: 76, stamina: 60,
  });
  assert.deepEqual(parsed?.positionAverage, {
    kind: 'OUTFIELD', attacking: 61, creativity: 45, defending: 32, technical: 54, tactical: 43, stamina: 60,
  });
});


test('SofaScore adapter accepts the new six attribute vocabulary', () => {
  const parsed = parseSofaScoreAttributeOverview({
    playerAttributeOverviews: [{
      yearShift: 0, position: 'M', shooting: 82, passing: 79,
      dribbling: 74, defending: 51, stamina: 68, intensity: 86,
    }],
  });
  assert.deepEqual(parsed?.attributes, {
    kind: 'OUTFIELD', attacking: 82, creativity: 79, defending: 51,
    technical: 74, tactical: 86, stamina: 68,
  });
});

test('SofaScore parser does not substitute a previous season or a position average when current player values are absent', () => {
  assert.equal(parseSofaScoreAttributeOverview({
    playerAttributeOverviews: [{ yearShift: -1, position: 'F', attacking: 90, creativity: 80, defending: 20, technical: 90, tactical: 75 }],
    averageAttributeOverviews: [{ yearShift: 0, position: 'F', attacking: 61, creativity: 45, defending: 32, technical: 54, tactical: 43 }],
  }), null);
});

test('SofaScore snapshot validator requires source metadata and six valid values', () => {
  assert.equal(isSofaScoreAttributeSnapshot({
    playerId: '839956', playerName: 'Erling Haaland', profileUrl: 'https://www.sofascore.com/football/player/erling-haaland/839956',
    retrievedAt: '2026-11-26T12:00:00Z',
    attributes: { kind: 'OUTFIELD', attacking: 86, creativity: 54, defending: 34, technical: 66, tactical: 76, stamina: 60 },
  }), true);
  assert.equal(isSofaScoreAttributeSnapshot({
    playerId: '839956', playerName: 'Erling Haaland', profileUrl: '', retrievedAt: '',
    attributes: { kind: 'OUTFIELD', attacking: 86, creativity: 54 },
  }), false);
});


test('SofaScore parser preserves goalkeeper-specific attribute categories', () => {
  const parsed = parseSofaScoreAttributeOverview({
    playerAttributeOverviews: [{
      yearShift: 0, position: 'G', saves: 88, anticipation: 82,
      ball_distribution: 79, aerial: 85, tactical: 77,
    }],
  });
  assert.deepEqual(parsed?.attributes, {
    kind: 'GOALKEEPER', saves: 88, anticipation: 82, ballDistribution: 79, aerial: 85, tactical: 77, stamina: 60,
  });
});


test('public profile lookup also runs for generated squad players, but never for the career player', () => {
  assert.equal(shouldLookupPublicPlayerAttributes({
    hasPlayer: true, isCareerPlayer: false, hasSavedAttributes: false, isGenerated: true,
  }), true);
  assert.equal(shouldLookupPublicPlayerAttributes({
    hasPlayer: true, isCareerPlayer: false, hasSavedAttributes: false, isGenerated: false,
  }), true);
  assert.equal(shouldLookupPublicPlayerAttributes({
    hasPlayer: true, isCareerPlayer: true, hasSavedAttributes: false,
  }), false);
  assert.equal(shouldLookupPublicPlayerAttributes({
    hasPlayer: true, isCareerPlayer: false, hasSavedAttributes: true,
  }), false);
  assert.equal(shouldLookupPublicPlayerAttributes({
    hasPlayer: false, isCareerPlayer: false, hasSavedAttributes: false,
  }), false);
});


test('generated squad names require matching public age and broad position before attaching attributes', () => {
  assert.equal(publicProfileMatchesRosterContext({ actualAge: 25, actualPosition: 'Midfielder', expectedAge: 25, expectedPosition: 'VOL' }), true);
  assert.equal(publicProfileMatchesRosterContext({ actualAge: 24, actualPosition: 'M', expectedAge: 25, expectedPosition: 'MEI' }), true);
  assert.equal(publicProfileMatchesRosterContext({ actualAge: 18, actualPosition: 'Defender', expectedAge: 25, expectedPosition: 'VOL' }), false);
  assert.equal(publicProfileMatchesRosterContext({ actualAge: 25, actualPosition: 'Defender', expectedAge: 25, expectedPosition: 'VOL' }), false);
  assert.equal(publicProfileMatchesRosterContext({ actualAge: null, actualPosition: 'Midfielder', expectedAge: 25, expectedPosition: 'VOL' }), false);
  assert.equal(publicProfileMatchesRosterContext({ actualAge: 25, actualPosition: null, expectedAge: 25, expectedPosition: 'VOL' }), false);
});


test('external player-data response maps its nested attribute overview without inventing values', () => {
  const parsed = parseExternalPlayerAttributeOverview({
    id: 934235,
    attribute_overviews: {
      playerAttributeOverviews: [
        { yearShift: 1, position: 'F', attacking: 80, technical: 70, tactical: 60, defending: 40, creativity: 75 },
        { yearShift: 0, position: 'F', attacking: 76, technical: 67, tactical: 59, defending: 46, creativity: 76 },
      ],
      averageAttributeOverviews: [
        { yearShift: 0, position: 'F', attacking: 61, technical: 54, tactical: 43, defending: 32, creativity: 45 },
      ],
    },
  });
  assert.deepEqual(parsed?.attributes, { kind: 'OUTFIELD', attacking: 76, technical: 67, tactical: 59, defending: 46, creativity: 76, stamina: 60 });
  assert.deepEqual(parsed?.positionAverage, { kind: 'OUTFIELD', attacking: 61, technical: 54, tactical: 43, defending: 32, creativity: 45, stamina: 60 });
});

test('external player search accepts one exact player only and rejects ambiguous names', () => {
  const unique = findExactExternalPlayerCandidate({ results: [
    { type: 'team', id: 1, name: 'Arthur Mendes' },
    { type: 'player', id: 23, name: 'Arthur Mendes', slug: 'arthur-mendes', entity: { id: 23, name: 'Arthur Mendes', slug: 'arthur-mendes' } },
    { type: 'player', id: 24, name: 'Arthur Mendez', entity: { id: 24, name: 'Arthur Mendez' } },
  ] }, 'Arthur Mendes');
  assert.deepEqual(unique, { id: '23', name: 'Arthur Mendes', slug: 'arthur-mendes' });

  const ambiguous = findExactExternalPlayerCandidate({ results: [
    { type: 'player', id: 23, name: 'Arthur Mendes' },
    { type: 'player', id: 25, name: 'Arthur Mendes' },
  ] }, 'Arthur Mendes');
  assert.equal(ambiguous, null);
});
