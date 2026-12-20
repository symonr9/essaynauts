"use client";

import { useRef, useState } from "react";
import { TagEditor } from "@/features/library/client/tags";
import { messageOf } from "@/ui/api";
import { Button, Field, Message, Tabs } from "@/ui/controls";
import { Paged } from "@/ui/paged";
import { rescueFocus } from "@/ui/rescue-focus";
import { useResource } from "@/ui/use-resource";
import type { CitationState, LooseReference } from "../shared/citations";
import type { QuoteItem, QuotePage } from "@/features/notes/shared/notes";
import { type Essay, ESSAY_TYPES } from "../shared/essays";

interface SidebarProps {
  essay: Essay;
  wordCount: number;
  citations: CitationState[];
  readOnly: boolean;
  onCite: (quote: QuoteItem) => Promise<void>;
  findLoose: (quotes: QuoteItem[]) => LooseReference[];
  onRelink: (reference: LooseReference) => Promise<void>;
  onChange: (change: { type?: string | null; mini?: boolean }) => Promise<void>;
  onTags: (tags: Essay["tags"]) => void;
  onAction: (action: "unlock" | "complete" | "draft") => Promise<void>;
}

export function EssaySidebar(props: SidebarProps) {
  const [tab, setTab] = useState<"sources" | "essay">("sources");
  const [notice, setNotice] = useState<{ tone: "good" | "bad"; text: string } | null>(null);
  const message = useRef<HTMLDivElement>(null);
  const attempt = async (work: () => Promise<void>, done?: string) => {
    setNotice(null);
    try {
      await work();
      if (done) setNotice({ tone: "good", text: done });
    } catch (error) {
      setNotice({ tone: "bad", text: messageOf(error) });
    }
    rescueFocus(() => message.current);
  };
  return (
    <aside className="panel stack essay-sidebar" aria-label="Writing sidebar">
      <Tabs
        label="Writing sidebar"
        value={tab}
        onChange={setTab}
        options={[
          { value: "sources", label: "Sources" },
          { value: "essay", label: "This essay" },
        ]}
      >
        <div ref={message} tabIndex={-1} className="focus-target">
          {notice && <Message tone={notice.tone}>{notice.text}</Message>}
        </div>
        {tab === "sources" ? (
          <Sources {...props} attempt={attempt} />
        ) : (
          <Details {...props} attempt={attempt} />
        )}
      </Tabs>
    </aside>
  );
}

type Attempt = (work: () => Promise<void>, done?: string) => Promise<void>;

function Sources(props: SidebarProps & { attempt: Attempt }) {
  const { citations, readOnly, onCite, findLoose, onRelink, attempt } = props;
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const quotes = useResource<QuotePage>("/quotes");
  const loose = quotes.data ? findLoose(quotes.data.quotes.filter((quote) => !quote.highlighted)) : [];
  return (
    <>
      {citations.length > 0 && (
        <section className="stack-tight" aria-label="Quotations in this essay">
          <h2 className="small">In this essay</h2>
          <ul className="stack-tight">
            {citations.map(({ label, state, citation }, index) => (
              <li key={`${label}-${index}`} className="card small">
                <span className="badge">{state === "verified" ? "Matches its source" : "Words changed"}</span>
                <p>{citation.source}</p>
                {state === "changed" && (
                  <p>
                    The essay no longer quotes the saved words: <q>{citation.text}</q>
                  </p>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {loose.length > 0 && (
        <section className="stack-tight" aria-label="Quotations without a source link">
          <h2 className="small">Not linked to a source</h2>
          <ul className="stack-tight">
            {loose.map((reference) => (
              <li key={reference.label} className="card small">
                <p>
                  The words at [{reference.label}] match a saved Quote:{" "}
                  <q>{quotes.data!.quotes.find((quote) => quote.id === reference.noteId)?.text}</q>
                </p>
                <div>
                  <Button
                    icon="link"
                    aria-label={`Link ${reference.label} to its source`}
                    aria-disabled={readOnly}
                    onClick={() =>
                      !readOnly && void attempt(() => onRelink(reference), "Linked to its source.")
                    }
                  >
                    Link to its source
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="stack-tight" aria-label="Saved Quotes">
        <h2 className="small">Saved Quotes</h2>
        <form
          className="row row-end"
          onSubmit={(event) => {
            event.preventDefault();
            setQuery(search);
          }}
        >
          <Field label="Find a Quote">
            {(control) => (
              <input
                {...control}
                type="search"
                autoComplete="off"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            )}
          </Field>
          <Button type="submit" icon="search">
            Search
          </Button>
        </form>
        <Paged<QuotePage> path={`/quotes?q=${encodeURIComponent(query)}`} what="Quotes">
          {(data) =>
            data.quotes.length ? (
              <ul className="stack-tight">
                {data.quotes.map((quote) => (
                  <li key={quote.id} className="card">
                    <blockquote className="serif">“{quote.text}”</blockquote>
                    <p className="small quiet">
                      {[quote.book?.title ?? quote.attribution, quote.place].filter(Boolean).join(", ") ||
                        "Source not recorded"}
                      {quote.highlighted && " · Highlight"}
                    </p>
                    <div>
                      <Button
                        icon="quote"
                        aria-disabled={readOnly}
                        onClick={() =>
                          !readOnly && void attempt(() => onCite(quote), "Quote added with its source.")
                        }
                      >
                        Insert Quote
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="quiet">
                {query ? "No Quote matches that." : "Quotes you save from your books appear here."}
              </p>
            )
          }
        </Paged>
      </section>
    </>
  );
}

function Details(props: SidebarProps & { attempt: Attempt }) {
  const { essay, wordCount, readOnly, onChange, onAction, attempt } = props;
  const short = essay.minimum - wordCount;
  const act = (action: "unlock" | "complete" | "draft", done: string) => () => {
    if (!readOnly) void attempt(() => onAction(action), done);
  };
  return (
    <>
      <div className="field">
        <label htmlFor="essay-type">Essay type</label>
        <select
          id="essay-type"
          value={essay.type ?? ""}
          disabled={readOnly}
          onChange={(event) => void attempt(() => onChange({ type: event.target.value || null }))}
        >
          <option value="">No type</option>
          {ESSAY_TYPES.map((type) => (
            <option key={type.value} value={type.value}>
              {type.label}
            </option>
          ))}
        </select>
      </div>
      <section className="stack-tight" aria-label="Word target">
        {essay.wordTarget ? (
          <>
            <p>
              Mini-essay: {wordCount} of {essay.wordTarget} words. You can keep writing past the target.
            </p>
            <div>
              <Button aria-disabled={readOnly} onClick={() => void attempt(() => onChange({ mini: false }))}>
                Expand to essay
              </Button>
            </div>
          </>
        ) : (
          <div>
            <Button aria-disabled={readOnly} onClick={() => void attempt(() => onChange({ mini: true }))}>
              Set a 500-word target
            </Button>
          </div>
        )}
      </section>
      <section className="stack-tight" aria-label="Progress">
        <p>
          <span className="badge">{essay.state === "complete" ? "Complete" : "Draft"}</span>
        </p>
        {short > 0 && (essay.state === "draft" || !essay.unlocked) && (
          <p className="small quiet">
            {short} more {short === 1 ? "word" : "words"} to reach your minimum of {essay.minimum}. Saving and
            downloading always work.
          </p>
        )}
        <div className="row">
          {!essay.unlocked && (
            <Button
              aria-disabled={readOnly || short > 0}
              onClick={
                short > 0 ? undefined : act("unlock", "Fauna unlocked. This essay is still yours to edit.")
              }
            >
              Unlock Fauna
            </Button>
          )}
          {essay.state === "draft" ? (
            <Button
              aria-disabled={readOnly || short > 0}
              onClick={short > 0 ? undefined : act("complete", "Marked complete.")}
            >
              Mark complete
            </Button>
          ) : (
            <Button aria-disabled={readOnly} onClick={act("draft", "Returned to Draft.")}>
              Return to Draft
            </Button>
          )}
        </div>
      </section>
      <TagEditor kind="essays" id={essay.id} tags={essay.tags} readOnly={readOnly} onChange={props.onTags} />
      <p className="small quiet">Last changed {new Date(essay.modifiedAt).toLocaleString()}</p>
    </>
  );
}
