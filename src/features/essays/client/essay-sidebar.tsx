"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import type { LinkedPage } from "@/features/connections/shared/connections";
import { TagEditor } from "@/features/library/client/tags";
import { messageOf } from "@/ui/api";
import { Button, Field, Message, Tabs } from "@/ui/controls";
import { Paged } from "@/ui/paged";
import { rescueFocus } from "@/ui/rescue-focus";
import { useResource } from "@/ui/use-resource";
import type { CitationState, LooseReference } from "../shared/citations";
import type { QuoteItem, QuotePage } from "@/features/notes/shared/notes";
import { type Essay, ESSAY_TYPES } from "../shared/essays";
import { SourceCard } from "./source-card";
import { type EssayText, WordTools } from "./word-tools";

interface SidebarProps {
  essay: Essay;
  wordCount: number;
  citations: CitationState[];
  readOnly: boolean;
  text: EssayText;
  onCite: (quote: QuoteItem) => Promise<void>;
  findLoose: (quotes: QuoteItem[]) => LooseReference[];
  onRelink: (reference: LooseReference) => Promise<void>;
  onChange: (change: { type?: string | null; mini?: boolean }) => Promise<void>;
  onTags: (tags: Essay["tags"]) => void;
  onAction: (action: "unlock" | "complete" | "draft") => Promise<void>;
}

export function EssaySidebar(props: SidebarProps) {
  const [tab, setTab] = useState<"sources" | "words" | "essay">("sources");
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
          { value: "words", label: "Words" },
          { value: "essay", label: "This essay" },
        ]}
      >
        <div ref={message} tabIndex={-1} className="focus-target">
          {notice && <Message tone={notice.tone}>{notice.text}</Message>}
        </div>
        {tab === "sources" && <Sources {...props} attempt={attempt} />}
        {tab === "words" && <WordTools essay={props.text} readOnly={props.readOnly} />}
        {tab === "essay" && <Details {...props} attempt={attempt} />}
      </Tabs>
    </aside>
  );
}

type Attempt = (work: () => Promise<void>, done?: string) => Promise<void>;

function Sources(props: SidebarProps & { attempt: Attempt }) {
  const { citations, readOnly, onCite, findLoose, onRelink, attempt } = props;
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<string>("");
  // Subjects the writer linked to this essay are places to look as well.
  const links = useResource<LinkedPage>(`/linked/essay/${props.essay.id}`);
  const subjects = links.data?.links.filter((item) => item.kind === "subject") ?? [];
  const where: Record<string, Record<string, string>> = {
    books: { essay: props.essay.id, from: "books" },
    links: { essay: props.essay.id, from: "links" },
  };
  const filters = new URLSearchParams({ q: query, ...(scope && (where[scope] ?? { subject: scope })) });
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
                {citation.saved === "changed" && (
                  <p>You changed the saved Quote after citing it. Open it to compare.</p>
                )}
                {citation.saved === "gone" ? (
                  <p className="quiet">The saved Quote is in Trash or deleted.</p>
                ) : (
                  <p>
                    <Link href={`/notes/${citation.noteId}`} aria-label={`Open the Quote behind ${label}`}>
                      Open the Quote
                    </Link>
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
        <Field label="Look in">
          {(control) => (
            <select {...control} value={scope} onChange={(event) => setScope(event.target.value)}>
              <option value="">All quotes</option>
              <option value="books">Books in this essay</option>
              <option value="links">Quotes linked to this essay</option>
              {subjects.map((item) => (
                <option key={item.id} value={item.recordId}>
                  Subject: {item.title}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Paged<QuotePage> path={`/quotes?${filters}`} what="Quotes">
          {(data) =>
            data.quotes.length ? (
              <ul className="stack-tight">
                {data.quotes.map((quote) => (
                  <li key={quote.id} className="card">
                    <SourceCard
                      quote={quote}
                      readOnly={readOnly}
                      onInsert={(part) => void attempt(() => onCite(part), "Quote added with its source.")}
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="quiet">
                {query
                  ? scope
                    ? "No Quote matches that here. Try All quotes."
                    : "No Quote matches that."
                  : scope
                    ? "No saved Quote is linked here yet."
                    : "Quotes you save from your books appear here."}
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
