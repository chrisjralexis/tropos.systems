// C.9.2.2: vulnerability exceptions need a justification, a risk owner, a REAP approval and a short, unexpired expiry.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validate } from '../check-exceptions.mjs';

const entry = (o = {}) => {
  const e = { id: 'CVE-2026-136270', statement: '"Justification: not reachable; risk owner: REAP technical lead; approval: OA-32 (2026-12-10)"', expired_at: '2027-02-01', ...o };
  return `vulnerabilities:\n  - id: ${e.id}\n    statement: ${e.statement}\n    expired_at: ${e.expired_at}\n`;
};

test('the committed file is valid (and currently empty: nothing is accepted)', () => {
  const r = validate(readFileSync(new URL('../../deploy/trivyignore.yaml', import.meta.url), 'utf8'), '2026-12-09');
  assert.deepEqual(r, { entries: 0, problems: [] });
});
test('a complete, approved, unexpired entry is valid', () => {
  assert.deepEqual(validate(entry(), '2026-12-09'), { entries: 1, problems: [] });
});
test('missing justification, owner, approval or expiry is refused', () => {
  assert.match(validate(entry({ statement: '"risk owner: x; approval: OA-32"' }), '2026-12-09').problems.join(), /Justification/);
  assert.match(validate(entry({ statement: '"Justification: y; approval: OA-32"' }), '2026-12-09').problems.join(), /risk owner/);
  assert.match(validate(entry({ statement: '"Justification: y; risk owner: x"' }), '2026-12-09').problems.join(), /approval/);
  assert.match(validate('vulnerabilities:\n  - id: CVE-2026-1\n    statement: "Justification: y; risk owner: x; approval: OA-1"\n', '2026-12-09').problems.join(), /expired_at/);
});
test('an expired entry, or one valid for more than 90 days, is refused', () => {
  assert.match(validate(entry({ expired_at: '2026-12-01' }), '2026-12-09').problems.join(), /expired on/);
  assert.match(validate(entry({ expired_at: '2027-06-01' }), '2026-12-09').problems.join(), /more than 90 days/);
});
test('unexpected structure is refused rather than ignored', () => {
  assert.match(validate('vulnerabilities:\n  - id: CVE-2026-1\n      paths: [x]\n', '2026-12-09').problems.join(), /unsupported line/);
  assert.match(validate('foo: []\n', '2026-12-09').problems.join(), /first key/);
});
