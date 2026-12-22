# Owner's standing development mandate

**Granted by:** the repository owner (@chrisjralexis), Renewable Energy Asset Performance Ltd. (REAP), in a development
session on **21 December 2026**. **Status:** in force until the owner revokes or replaces it. **To revoke:** say so in a
session, or change this line; no reason is needed, and work in progress then stops at the next safe point.

This page is a summary written by the development agent from the owner's instruction. It is not an independent review, an
acceptance test or a professional sign-off, and none of those is implied by anything merged under it.

## What it allows without asking each time

- Inspect the repository; implement roadmap items; fix defects and security issues.
- Create branches, commit, push, open and update pull requests.
- Run GitHub Actions on **standard free hosted runners**.
- **Squash-merge** a development pull request into `main` when every condition below holds.
- Update documentation, registers, compatibility and release-preparation records.
- Update a visual test baseline after inspecting the difference and confirming that it is intended.
- Continue with the next eligible milestone.

## Conditions for every merge

1. All **eight** jobs in [`release/required-checks.json`](../../release/required-checks.json) passed on the exact commit
   being merged. The live ruleset enforces the same eight since 22 December 2026 (OA-C9I-04); the check on the exact
   commit is still made before each merge.
2. The branch is up to date with `main`, and GitHub allows the merge through the normal pull-request route.
3. No material integrity or security defect is known and open in the change.
4. After the merge, the new `main` commit and its CI run are checked.

## What stays unchanged

No direct push to `main`, administrative bypass, force-push to a protected branch, deletion of a historical branch, or
move or deletion of a version tag. No test is disabled to obtain a green run. No result or approval is invented. Rulesets,
branch protection and security scanning are not weakened. If a human reviewer becomes required, that review is obtained.

## Reserved for the owner (not covered)

Real customer or employee data; external staging or production deployment; real manufacturer or equipment integrations;
equipment control; purchases, paid services or paid runners; live payments; app-store publication; external AI spending;
contact with customers, suppliers or institutions; the start of an employee trial; contracts and prices; professional,
legal, electrical-engineering or privacy sign-off; release tags and image publication; repository visibility and general
security policy.

A reserved decision blocks only the work that needs it. It is recorded in the
[owner action register](owner-action-register.md), and other work continues.
