import test from 'node:test';
import assert from 'node:assert/strict';
import { canRate } from '../src/logic.js';
test('seul un participant (droit de lecture sur le message) peut noter', () => {
    const msg = { $permissions: ['read("user:alice")', 'read("user:vanessa")', 'update("user:vanessa")'] };
    assert.equal(canRate(msg, 'alice'), true);
    assert.equal(canRate(msg, 'bob'), false);
    assert.equal(canRate(msg, undefined), false);
    assert.equal(canRate({}, 'alice'), false);
});
