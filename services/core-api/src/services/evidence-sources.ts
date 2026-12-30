// The sources of evidence that exist, by product (ADR-0013). A product that joins adds its source here, and a row to the table of docs/119 §3.
import type { Deps } from '../modules/common';
import { createEvidence, type Evidences, type Source } from './evidence';
import { currentSource, findingSource } from './output-evidence';
import { visitSource } from './visit-evidence';

const made = new WeakMap<Deps, Evidences>();
export function evidenceOf(deps: Deps): Evidences {
  let e = made.get(deps);
  if (!e) made.set(deps, e = createEvidence(deps, [currentSource(deps), findingSource(deps), visitSource(deps)] as Source[]));
  return e;
}
