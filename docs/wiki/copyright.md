# What does Google Books tell us about searching saved passages?

Search can help a reader locate a discussion without giving them a substitute for the book. The important design question is what a person can recover over many searches, including through different accounts.

## Case and holding

In [Authors Guild v. Google, Inc., 804 F.3d 202 (2d Cir. 2015)](https://law.justia.com/cases/federal/appellate-courts/ca2/13-4829/13-4829-2015-10-16.html), decided October 16, 2015, the US Court of Appeals for the Second Circuit affirmed summary judgment for Google. The court found fair use for digitizing books to support full-text search and showing limited snippets under the design in evidence. See also the [Copyright Office summary](https://www.copyright.gov/fair-use/summaries/authorsguild-google-2dcir2015.pdf).

## Why the result depended on the design

Read parts II and III of the opinion alongside the [four statutory factors](https://www.law.cornell.edu/uscode/text/17/107).

1. **Purpose.** Search identified books containing a term and showed enough context to assess relevance. That informational purpose differed from reading the original. Google's commercial motivation did not outweigh it.
2. **Nature.** The books in dispute were nonfiction. This factor carried little independent weight because search supplied information about the works, a function also useful for fiction.
3. **Amount.** Indexing every occurrence required copying the full text. The court separately considered how much protected expression a searcher could actually obtain.
4. **Market.** A snippet might occasionally answer a question and cost a sale. The fragmented results were unlikely to satisfy substantial demand for the author's expression. Finding a fact is different from obtaining the author's account of it. The court also rejected the asserted exclusive right to license this particular search function.

### Repeated searches

See the factual background and the discussion around slip opinion pages 31–35. A typical snippet covered an eighth of a page. A term returned at most three snippets from separate pages. Repeating the query on another computer yielded the same selections. Different queries could uncover more, but Google withheld one snippet per page and every tenth page. It disabled snippets for works such as dictionaries where one result might satisfy the need. These were facts about Google Books. None sets an Essaynauts limit.

### Security and library copies

In parts IV and V the court considered evidence of safeguards against theft. Speculative leakage did not establish likely market harm on that record. A participating library could receive copies of books it supplied under agreements requiring lawful use and security. The court found no basis on that record to hold Google liable for hypothetical downstream misuse.

## Application to Essaynauts

The case did not decide private SaaS uploads, public essay quotations, generative AI training or [hosting safe harbors](https://www.law.cornell.edu/uscode/text/17/512). A user may still need permission to copy privately. A public critique may justify quoting text. Assess each use separately.

Try two accounts saving adjacent scenes from a synthetic novel. Each reader should find their own scene in full. Publishing one sentence must never make the next scene available via search, a citation link or a model answer. If many authors publish adjacent sentences, examine what a visitor can assemble across all public surfaces.

## Evidence and status

This US case study informs [Decision 0029](../decisions/0029-copyright.md). At revision `3251022`, [COPY-01 and COPY-02](../test-suites/automation.md) describe planned checks. No application behavior has been verified. Revisit the comparison if controlling law changes, search begins pooling sources, results expose more context or the service enters another jurisdiction.
