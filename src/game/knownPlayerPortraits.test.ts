import test from 'node:test';
import assert from 'node:assert/strict';
import { getKnownPlayerPortraitUrl } from './knownPlayerPortraits';

test('Murillo uses the curated exact SofaScore player image source', () => {
  assert.equal(
    getKnownPlayerPortraitUrl('Murillo'),
    'https://img.sofascore.com/api/v1/player/1199282/image'
  );
  assert.equal(getKnownPlayerPortraitUrl('MURILLO'), 'https://img.sofascore.com/api/v1/player/1199282/image');
});

test('unknown players do not receive a guessed curated portrait', () => {
  assert.equal(getKnownPlayerPortraitUrl('Murillo Silva'), null);
});
