# 0029. Private notebooks and public excerpts

**Status** Accepted for private notebooks and hosted service planning. Public sharing remains optional. Word limits and detection rules remain open.

## Context

A reader may need several paragraphs to compare two translations. A collection of short passages can also reproduce a chapter when arranged in sequence. A fixed word count would interrupt ordinary study and miss some substantial uses of short works.

US law distinguishes [copying from public display](https://www.law.cornell.edu/uscode/text/17/106). Privacy reduces exposure but does not grant permission to copy. [Fair use](https://www.copyright.gov/fair-use/) depends on purpose, the nature of the work, the amount and importance taken, and market effects. Neither attribution nor a word count settles it.

## Decision

### Private notebooks

Preserve exact passages, notes and highlights through offline saves, sync, personal search and export. Apply no copyright length cap or routine warning. Only an exceptionally long individual passage, comparable to a whole chapter, may prompt a dismissible reminder. It must never block or truncate a save. Accumulated highlights do not trigger it.

A subscription gives access to personal tools. Hosting, subscribing and matching a shared edition never publish notebook entries. Keep retrieval, indexes and model evidence scoped to the authorized reader. Never assemble a shared text from private passages or use them to answer another account's questions.

### If public sharing ships

Publish only a separately approved essay snapshot and the exact excerpts the writer approves for that version. Keep source records, surrounding text and private notes inaccessible. Let the writer omit an excerpt and retain a reference. Writer approval alone cannot establish copyright permission.

Review quoted text in the body as well as citation cards. Consider commentary, necessity, the importance of a passage, short works, rights in the specific edition and whether the result replaces reading the source. Check cumulative public exposure across essays and accounts, including sequential excerpts and repeated searches. Never offer a book assembled from those results. Hold questionable publication for review while preserving private work. Allow a writer to explain a use or document permission, licensing or public domain status.

Set the review, withdrawal and takedown rules before a public pilot. Leave numeric thresholds open. Apply withdrawals to public pages, listings, search and controlled caches. Prevent stale retries or restores from republishing withdrawn material.

## Hosted terms and operations

Before accepting hosted uploads, have counsel review detailed terms and operating procedures for each launch jurisdiction, even if all notebooks stay private. Cover the following.

- **Rights and responsibilities.** Distinguish readers' own writing from third-party text. Explain lawful grounds for quoting, attribution, edition and translation rights, prohibited unauthorized copying and redistribution, and how to report misuse.
- **Service permissions.** Specify the limited rights needed for storage, backups, sync, indexing, export and any separately approved publication. Explain who can access content and why, optional AI processing, provider retention, training restrictions, deletion, backup expiry and what ends on account closure.
- **Publication and disputes.** Explain what becomes visible, how to withdraw it, how to identify disputed material without exposing a notebook, how the service contacts affected readers, and routes for challenge, restoration and appeal.
- **US hosting.** Assess [Section 512](https://www.law.cornell.edu/uscode/text/17/512) eligibility separately from fair use. Address designated agent registration, renewal and published contacts, valid notices, prompt action on knowledge or apparent infringement, counter-notices, statutory restoration timing and litigation exceptions. Communicate and reasonably enforce a repeat-infringer termination policy. Address standard technical measures, control and direct financial benefit. See the [Copyright Office guidance](https://www.copyright.gov/512/).
- **Operations.** Assign reviewers, restrict access to reports and retain minimal evidence of decisions and deadlines. Rehearse a targeted restriction, a mistaken claim and a contested restoration. Distinguish removing a public excerpt from action required on a hosted copy. Record terms versions and acceptance.

## Consequences

Readers can keep detailed notebooks. Public review costs time and may delay publication. We forgo pooled quotation discovery. In [Authors Guild v. Google](https://law.justia.com/cases/federal/appellate-courts/ca2/13-4829/13-4829-2015-10-16.html), search served a distinct purpose and fragmented results limited substitution. See the [research brief](../wiki/copyright.md) for the safeguards the court considered. The ruling gives no general permission to republish uploads. Revisit before adding shared search, new model uses, licensed collections or launch territories.

## Verification

Run [private library cases](../test-suites/02-library-and-imports.md) LIB-04 and COPY-01 and [public cases](../test-suites/08-public-sharing.md) P-01 through P-04, COPY-02 and O-06 when implemented. Review terms against observed data flows and rehearse complaint handling before hosting. These checks are planned.
