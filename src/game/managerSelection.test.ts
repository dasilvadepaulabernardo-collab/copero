import test from 'node:test';
import assert from 'node:assert/strict';
import { getManagerSelectionScore } from './managerSelection';

test('manager selection balances ability with age, form, energy and availability', () => {
  const established = getManagerSelectionScore({ overall: 88, age: 25, position: 'ATA', recentFormRating: 7.4, energy: 90 });
  const youngProspect = getManagerSelectionScore({ overall: 88, age: 18, position: 'ATA', recentFormRating: 6.4, energy: 90 }, 2);
  assert.ok(established > youngProspect);
  const inFormYoungster = getManagerSelectionScore({ overall: 88, age: 19, position: 'ATA', recentFormRating: 9.2, energy: 95 }, 1);
  assert.ok(inFormYoungster > youngProspect, 'excellent form should help a young player earn a place');
  assert.equal(getManagerSelectionScore({ overall: 99, age: 25, position: 'ATA', injuredDays: 12 }), Number.NEGATIVE_INFINITY);
});
