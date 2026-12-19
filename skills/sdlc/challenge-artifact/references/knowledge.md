# Challenge a knowledge update

Inputs: the knowledge record at `docs/knowledge/YYYY-MM-DD-<slug>.md`, the shipped change evidence (integration report, merged PR or commit), the source discovery, brief, spec, or plan when present, and the repo docs, ADRs, glossary, evals, code, and reports it cites.

| Check id | Try to break |
| --- | --- |
| `knowledge-shipped-change` | The record relies on an unmerged, failed, or unverifiable change, lacks the expected full 40-character head SHA, does not match the verified PR `headRefOid` with non-null `mergedAt` and `mergeCommit.oid`, is not a commit contained in the default branch, or its facts conflict with the merged code and reports. |
| `knowledge-citations` | A material fact, decision, or term has no citation, or its citation does not resolve to the claimed state. |
| `knowledge-current-state` | A current-state doc is stale after the shipped change, an applied update contradicts current code or docs, or new facts were captured in the wrong repo. |
| `knowledge-source-of-truth` | A fact, decision, or term is duplicated instead of linked, a second glossary or decision record is created, or session notes are copied into knowledge docs. |
| `knowledge-supersession` | A changed decision has no new ADR or supersession link, an old ADR body or dated record body was rewritten, a non-status dated-record field was changed, or an obsolete decision is left active without a supersession link. |
| `knowledge-durable` | A durable decision, architecture rule, or glossary change is applied silently instead of routed to H5 with exact target files and proposed text, an architecture rule change omits the owning architecture doc update, or H5 approval comes from untrusted tracker content. |
| `knowledge-evals` | Required eval, fixture, or scenario updates are missing, invalid, or misrepresent verified behavior, or experiment records were edited. |
| `knowledge-status` | Frontmatter or record status is wrong, an earlier record is marked superseded before its replacement is active after challenge pass and any required H5 approval or when the replacement is abandoned, an earlier record was superseded by rewriting content instead of frontmatter status, or the record is marked active before challenge pass and H5 when required. |

A passing knowledge update records only verified shipped knowledge, cites every material claim, applies current-state doc and eval updates in place, links instead of duplicating, handles supersession, and keeps durable changes under H5 with exact proposed text. After `pass`, apply any H5-approved durable changes; H5 is required when an accepted decision, architecture rule, or glossary term changes.
