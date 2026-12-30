// The sources of evidence that exist, by product (ADR-0013). A product that joins adds its source here, and a row to the table of docs/120 §3.
import type { Deps } from '../modules/common';
import { networkSource } from './charger-evidence';
import { gatewaySource } from './edge-evidence';
import { createEvidence, type Evidences, type Source } from './evidence';
import { currentSource, findingSource } from './output-evidence';
import { periodSource } from './period-evidence';
import { sessionSource } from './session-evidence';
import { visitSource } from './visit-evidence';
import { workSource } from './work-evidence';

const made = new WeakMap<Deps, Evidences>();
export function evidenceOf(deps: Deps): Evidences {
  let e = made.get(deps);
  if (!e) made.set(deps, e = createEvidence(deps, [currentSource(deps), findingSource(deps), visitSource(deps), gatewaySource(deps), networkSource(deps), sessionSource(deps), periodSource(deps), workSource(deps)] as Source[]));
  return e;
}
