const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');

const file = path.join(__dirname, '../src/features/trips/utils/savedTripDeletion.ts');
const compiled = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;
const exported = {};
new Function('exports', compiled)(exported);
const { savedTripDeleteDialog, deleteSavedTrip, withoutSavedTrip } = exported;

test('cancel does not request deletion and confirmation does', () => {
  let calls = 0;
  const dialog = savedTripDeleteDialog(() => calls++, () => {});
  dialog.buttons[0].onPress();
  assert.equal(calls, 0);
  dialog.buttons[1].onPress();
  assert.equal(calls, 1);
});

test('only successful requests remove the card', async () => {
  let page = [{ id: 'a' }, { id: 'b' }];
  const update = () => { page = withoutSavedTrip(page, 'a'); };
  await assert.rejects(deleteSavedTrip(async () => { throw new Error('offline'); }, update));
  assert.deepEqual(page.map(t => t.id), ['a', 'b']);
  await deleteSavedTrip(async () => {}, update);
  assert.deepEqual(page.map(t => t.id), ['b']);
});
