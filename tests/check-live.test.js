// tools/check-live.mjs against the local stack: all green when set up, and it notices open sign-ups.
import test from 'node:test';
import assert from 'node:assert/strict';
import { REAL, startStack } from './stack/stack.js';
import { checkProject } from '../tools/check-live.mjs';

for (const signupEnabled of [false, true]) {
  test(`setup check with sign-ups ${signupEnabled ? 'left open' : 'closed'}`, { skip: REAL && signupEnabled && 'needs the stand-in' }, async () => {
    const stack = await startStack({ signupEnabled });
    try {
      const results = await checkProject({ url: stack.url, key: stack.anonKey });
      const failed = results.filter((r) => !r.ok).map((r) => r.what);
      assert.equal(results.length, 11);
      assert.deepEqual(failed, signupEnabled ? ['sign-up is closed'] : []);
    } finally {
      await stack.close();
    }
  });
}
