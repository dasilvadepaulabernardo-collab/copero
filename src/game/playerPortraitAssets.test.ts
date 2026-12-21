import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';
import { PLAYER_PORTRAIT_ASSETS } from './playerPortraitAssets';

test('every registered real-world player has a local PNG portrait asset', () => {
  assert.equal(Object.keys(PLAYER_PORTRAIT_ASSETS).length, 809);
  for (const [name, publicPath] of Object.entries(PLAYER_PORTRAIT_ASSETS)) {
    const filePath = resolve(process.cwd(), 'public', publicPath.replace(/^\//, ''));
    assert.ok(existsSync(filePath), `${name} is missing ${publicPath}`);
    const signature = readFileSync(filePath).subarray(0, 8);
    assert.deepEqual([...signature], [137, 80, 78, 71, 13, 10, 26, 10], `${publicPath} is not PNG`);
  }
});
