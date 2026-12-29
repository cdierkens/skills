# Rationalizations

Test each finding against the excuses below. A rationalization describes why the cost feels acceptable; the finding survives when concrete evidence shows the cost is real and the fix direction is specific. Drop a finding that cannot survive its rebuttal.

| Rationalization | Reality |
| --- | --- |
| "It works, so it's good enough." | Working code that is unreadable, insecure, or architecturally wrong creates debt that compounds. Cite the concrete hazard or coupling. |
| "We'll clean it up later." | Later rarely comes on its own. That is what the recurring audit is for. Pick the cheapest high-impact slice and record the rest as ranked candidates. |
| "Each project is different." | Different is fine when it is intentional and recorded. Unexplained duplication and drift are not. Show both paths and the cost of keeping them. |
| "It's only a small copy." | Small copies multiply. Cite both locations, the divergence risk, and the change cost when one side changes. |
| "The tests pass." | Tests are necessary, not sufficient. They do not catch architecture, security, or readability problems unless a test explicitly covers them. |
| "That's the framework's convention." | A convention is evidence. Cite the framework doc or the observed pattern; adapt the check. Do not drop the check merely because it is inconvenient. |
| "We don't have time for architecture work now." | The audit exists so the decision is explicit. Rank small reversible slices first and record the ones deferred and why. |
| "It's just a version bump." | A bump is a behavior change you did not write. Read the changelog; semver does not guarantee no breakage. One dependency per change keeps the cause and the revert clean. |
| "The existing pattern is fine for this size." | Maybe, but name the threshold and the trigger that would change it. An unstated threshold drifts invisibly. |
| "Nobody asked for it." | An audit surfaces what people do not know to ask for. That is the point of a periodic check. Keep the finding evidence-backed so selection stays a human decision. |

Also drop any finding that:

- Restates a preference with no consequence.
- Names a tool or style the repo does not use and cannot adopt cheaply.
- Repeats another finding with the same root cause. Merge them.
- Has no location or observable evidence.

Record every dropped finding and excluded already-solved or duplicate item under `## Dropped and already-solved` in the audit with a one-line reason and its evidence.
