"use client";

import Link from "next/link";
import { useId, type ReactNode, useMemo, useRef, useState } from "react";
import { LinkedWriting } from "@/features/connections/client/linked-writing";
import { Reflections, type Start } from "@/features/connections/client/reflections";
import type { Challenge as Question, Material } from "@/features/connections/shared/challenges";
import type { LinkedPage } from "@/features/connections/shared/connections";
import { TagEditor } from "@/features/library/client/tags";
import { PresetChoice } from "@/features/worlds/client/design-line";
import { EssayCreature, EssayEvent, Residents } from "@/features/worlds/client/essay-worlds";
import type { EssayWorlds } from "@/features/worlds/shared/worlds";
import { messageOf } from "@/ui/api";
import { Button, Field, Message, Notice, Tabs } from "@/ui/controls";
import { ActionMenu } from "@/ui/menu";
import { Paged } from "@/ui/paged";
import { SearchBox } from "@/ui/search-box";
import { rescueFocus } from "@/ui/rescue-focus";
import { useKept } from "@/ui/use-kept";
import { useProblem } from "@/ui/use-problem";
import { useResource } from "@/ui/use-resource";
import type { CitationState, LooseReference } from "../shared/citations";
import type { QuoteItem, QuotePage } from "@/features/notes/shared/notes";
import { type Essay, type EssayBook, ESSAY_TYPES } from "../shared/essays";
import { ForParagraph, useQuotes, useWritingSources } from "./as-you-write";
import { EssayBooks } from "./essay-books";
import { LibraryFind } from "./library-find";
import { SourceCard } from "./source-card";
import { type EssayText, WordTools } from "./word-tools";

interface SidebarProps {
  essay: Essay;
  tab: SidebarTab;
  onTab: (tab: SidebarTab) => void;
  /** The open reflection, kept by the editor so selected words can start one. */
  reflecting: Start | null;
  /** The question shown under Challenge. */
  asked: Question | null;
  onAsk: (asked: Question | null) => void;
  onReflect: (start: Start | null) => void;
  wordCount: number;
  citations: CitationState[];
  readOnly: boolean;
  text: EssayText;
  onCite: (quote: QuoteItem) => Promise<void>;
  findLoose: (quotes: QuoteItem[]) => LooseReference[];
  /** Goes up when the links of this essay change. */
  linked: number;
  /** Changes when the saved essay is about other works. */
  savedWorks: number;
  onLinked: () => void;
  onRelink: (reference: LooseReference) => Promise<void>;
  onChange: (change: { type?: string | null; mini?: boolean }) => Promise<void>;
  onTags: (tags: Essay["tags"]) => void;
  onBooks: (books: EssayBook[]) => void;
  onAction: (action: "unlock" | "complete" | "draft") => Promise<void>;
  /** Art for the books and the creature this essay keeps hidden until it is unlocked. */
  worlds: EssayWorlds | null;
  isArtBusy: boolean;
  /** Shows a failure that arrives after the sidebar was hidden. */
  onLate: (text: string) => void;
}

export type SidebarTab = "sources" | "words" | "challenge" | "essay";

export function EssaySidebar(props: SidebarProps) {
  const { tab, onTab } = props;
  const [done, setDone] = useState<string | null>(null);
  const [problem, setProblem] = useProblem(props.onLate);
  /** A part of a tab failed after the writer left that tab. */
  const late = (text: string) => {
    setDone(null);
    setProblem(text);
  };
  const message = useRef<HTMLDivElement>(null);
  const attempt = async (work: () => Promise<void>, text?: string) => {
    setDone(null);
    setProblem(null);
    try {
      await work();
      if (text) setDone(text);
    } catch (error) {
      setProblem(messageOf(error));
    }
    rescueFocus(() => message.current);
  };
  return (
    <aside id="essay-sidebar" className="panel stack essay-sidebar" aria-label="Writing sidebar">
      <div className="narrow-only">
        <Button
          icon="back"
          onClick={() =>
            document.querySelector<HTMLElement>(".essay-source, .essay-paper .essay-text")?.focus()
          }
        >
          Back to essay
        </Button>
      </div>
      <Tabs
        label="Writing sidebar"
        value={tab}
        onChange={onTab}
        options={[
          { value: "essay", label: "Properties", icon: "adjust" },
          { value: "sources", label: "Sources", icon: "quote" },
          { value: "words", label: "Dictionary", icon: "dictionary" },
          { value: "challenge", label: "Challenge", icon: "challenge" },
        ]}
      >
        <div ref={message} tabIndex={-1} className="focus-target sidebar-notice">
          <Notice>{done}</Notice>
          {problem && <Message tone="bad">{problem}</Message>}
        </div>
        {tab === "sources" && <Sources {...props} attempt={attempt} />}
        {tab === "words" && <WordTools essay={props.text} readOnly={props.readOnly} />}
        {tab === "challenge" && <Challenge {...props} />}
        {tab === "essay" && <Details {...props} attempt={attempt} onLate={late} />}
      </Tabs>
    </aside>
  );
}

type Attempt = (work: () => Promise<void>, done?: string) => Promise<void>;

function Sources(props: SidebarProps & { attempt: Attempt }) {
  const { citations, readOnly, onCite, findLoose, onRelink, attempt } = props;
  // Kept while the writer looks at another tab or hides the sidebar.
  const [search, setSearch] = useKept(`quotes:${props.essay.id}:typed`, "");
  const [query, setQuery] = useKept(`quotes:${props.essay.id}:search`, "");
  const [chosen, setScope] = useKept(`quotes:${props.essay.id}:scope`, "");
  // Subjects the writer linked to this essay are places to look as well.
  const links = useResource<LinkedPage>(`/linked/essay/${props.essay.id}?seen=${props.linked}`);
  const subjects = links.data?.links.filter((item) => item.kind === "subject") ?? [];
  const where: Record<string, Record<string, string>> = {
    books: { essay: props.essay.id, from: "books" },
    links: { essay: props.essay.id, from: "links" },
  };
  // A subject that was unlinked meanwhile is no longer a place to look.
  const isGone =
    chosen &&
    chosen !== "quotes" &&
    !where[chosen] &&
    links.data &&
    !subjects.some(({ recordId }) => recordId === chosen);
  const scope = isGone ? "" : chosen;
  // Everything is searched by words and meaning. The other places list Quotes that hold the exact words.
  const isEverything = !scope;
  const places = [
    { value: "", label: "Everything you saved" },
    { value: "quotes", label: "All quotes" },
    { value: "books", label: "Works in this essay" },
    { value: "links", label: "Quotes linked to this essay" },
    ...subjects.map((item) => ({ value: item.recordId, label: `Subject: ${item.title}` })),
  ];
  const place = places.find(({ value }) => value === scope)?.label ?? "Subject";
  const isFiltered = Boolean(scope || query);
  const sources = useWritingSources();
  const asking = useQuotes(props.essay.id, props.text);
  /** One list at a time. What fits the paragraph takes the place of the list of Quotes. */
  const showsList =
    isFiltered ||
    (!asking.found && sources.isKnown && (readOnly || !sources.isOn || sources.model?.state !== "ready"));
  const filters = new URLSearchParams({ q: query });
  if (scope && scope !== "quotes") {
    for (const [name, value] of Object.entries(where[scope] ?? { subject: scope })) filters.set(name, value);
    // The server ignores this. A new address makes the list load again when what the scope rests on changes.
    filters.set("seen", `${props.linked}-${props.savedWorks}`);
  }
  /** Says what the list shows, with the way back to the paragraph. */
  const placeLine = (count?: ReactNode) => (
    <div className="row line-end">
      <div className="row">
        <p className="small" dir="auto">
          {query ? `“${query}” in ${place}` : place}
        </p>
        {count}
      </div>
      <Button
        icon="close"
        iconOnly="Back to this paragraph"
        onClick={() => {
          setSearch("");
          setQuery("");
          setScope("");
          document.querySelector<HTMLElement>("#essay-sidebar .search-box input")?.focus();
        }}
      />
    </div>
  );
  const quotes = useResource<QuotePage>("/quotes");
  const loose = useMemo(
    () => (quotes.data ? findLoose(quotes.data.quotes.filter((quote) => !quote.highlighted)) : []),
    [quotes.data, findLoose],
  );
  const insert = (quote: QuoteItem) => void attempt(() => onCite(quote), "Quote added.");
  const toCheck = citations.filter(
    ({ state, citation }) => state === "changed" || citation.saved !== "same",
  ).length;
  return (
    <>
      {citations.length > 0 && (
        <details className="card">
          <summary>
            Quotes in this essay: {citations.length}
            {toCheck > 0 && `, ${toCheck} to check`}
          </summary>
          <ul className="stack-tight">
            {citations.map(({ label, state, citation }, index) => (
              <li key={`${label}-${index}`} className="card small">
                <span className="badge">
                  {state === "changed"
                    ? "Words changed"
                    : citation.saved === "same"
                      ? "Matches its source"
                      : "Matches what you cited"}
                </span>
                <p dir="auto">{citation.source}</p>
                {state === "changed" && (
                  <p>
                    Your essay no longer matches the saved quote: <q dir="auto">{citation.text}</q>
                  </p>
                )}
                {citation.saved !== "same" && (
                  <p>
                    {citation.saved === "gone"
                      ? "The saved quote was deleted or is in Trash."
                      : "The saved quote has been edited since."}
                    {state === "verified" && " Your essay hasn’t changed."}
                  </p>
                )}
                {citation.saved !== "gone" && (
                  <p>
                    <Link href={`/notes/${citation.noteId}`} aria-label={`Open the quote behind ${label}`}>
                      Open the quote
                    </Link>
                  </p>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
      {loose.length > 0 && (
        <section className="stack-tight" aria-label="Quotes without a source">
          <h2 className="small">Not linked to a source</h2>
          <ul className="stack-tight">
            {loose.map((reference) => (
              <li key={reference.label} className="card small">
                <p>
                  The text at [{reference.label}] matches a saved quote:{" "}
                  <q dir="auto">{quotes.data!.quotes.find((quote) => quote.id === reference.noteId)?.text}</q>
                </p>
                <div>
                  <Button
                    icon="link"
                    aria-label={`Link ${reference.label} to its source`}
                    aria-disabled={readOnly}
                    onClick={() => !readOnly && void attempt(() => onRelink(reference), "Source linked.")}
                  >
                    Link source
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="stack-tight" aria-label="Find a source">
        <form
          className="row line-end"
          onSubmit={(event) => {
            event.preventDefault();
            setQuery(search.trim());
          }}
        >
          <SearchBox
            label={isEverything ? "Search your library" : "Search saved quotes"}
            value={search}
            onChange={setSearch}
          />
          <ActionMenu
            label={`Look in: ${place}`}
            icon="filter"
            items={places.map(({ value, label }) => ({
              label,
              checked: value === scope,
              onSelect: () => setScope(value),
            }))}
          />
        </form>
        {!isFiltered && (
          <ForParagraph
            sources={sources}
            asking={asking}
            essayId={props.essay.id}
            text={props.text}
            citations={citations}
            readOnly={readOnly}
            onInsert={insert}
            onBrowse={() => setScope("quotes")}
          />
        )}
        {isEverything && query ? (
          <>
            {placeLine()}
            <LibraryFind essayId={props.essay.id} query={query} readOnly={readOnly} onInsert={insert} />
          </>
        ) : showsList ? (
          <Paged<QuotePage>
            path={`/quotes?${filters}`}
            what="quotes"
            line={isFiltered ? placeLine : undefined}
          >
            {(data) =>
              data.quotes.length ? (
                <ul className="stack-tight">
                  {data.quotes.map((quote) => (
                    <li key={quote.id} className="card">
                      <SourceCard quote={quote} readOnly={readOnly} onInsert={insert} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="quiet">{emptyText(query, scope)}</p>
              )
            }
          </Paged>
        ) : null}
      </section>
    </>
  );
}

/** What a question can be about: the selected words, or any sentence of the essay. */
export const essayMaterial = (text: EssayText): Material => ({
  selected: text.passage(),
  texts: text.ownWords(),
});

/** Test the writing beside the essay. Nothing here changes the essay. */
function Challenge({ essay, text, reflecting, onReflect, asked, onAsk }: SidebarProps) {
  return (
    <section className="stack-tight" aria-label="Challenge my thinking">
      <Reflections
        from={{ kind: "essay", id: essay.id }}
        form={[reflecting, onReflect]}
        asked={[asked, onAsk]}
        hint="Get a question about your writing. Select some text to choose which part."
        material={() => essayMaterial(text)}
      />
    </section>
  );
}

function emptyText(query: string, scope: string): string {
  if (query)
    return scope !== "quotes"
      ? "No matching quotes here. Try Everything you saved."
      : "No quotes found. Try different words.";
  if (!scope || scope === "quotes") return "Quotes you save will show up here.";
  if (scope === "books") {
    return "No quotes from the works in this essay yet. Add a work, or try All quotes.";
  }
  if (scope === "links") return "No quotes linked to this essay yet. You can link one under Properties.";
  return "No quotes linked to this subject yet.";
}

function Details(props: SidebarProps & { attempt: Attempt }) {
  const { essay, wordCount, readOnly, onChange, onAction, attempt, worlds, isArtBusy } = props;
  const short = essay.minimum - wordCount;
  const rest = useId();
  const isUnfinished = essay.state === "draft" || !essay.unlocked;
  const needs =
    short > 0 &&
    isUnfinished &&
    `${short} more ${short === 1 ? "word" : "words"} before you can ${[
      !essay.unlocked && "unlock Fauna",
      essay.state === "draft" && "mark it complete",
    ]
      .filter(Boolean)
      .join(" or ")}.`;
  const act = (action: "unlock" | "complete" | "draft", done: string) => () => {
    if (!readOnly) void attempt(() => onAction(action), done);
  };
  return (
    <>
      <section className="stack-tight" aria-label="Progress">
        <Field label="Essay type">
          {(control) => (
            <select
              {...control}
              value={essay.type ?? ""}
              disabled={readOnly}
              onChange={(event) => void attempt(() => onChange({ type: event.target.value || null }))}
            >
              <option value="">No essay type</option>
              {ESSAY_TYPES.map((type) => (
                <option key={type.value} value={type.value}>
                  {type.label}
                </option>
              ))}
            </select>
          )}
        </Field>
        <div className="row line-end">
          <p>
            <span className="badge">{essay.state === "complete" ? "Complete" : "Draft"}</span>
          </p>
          {essay.state === "draft" ? (
            <Button
              kind="primary"
              aria-describedby={needs ? rest : undefined}
              aria-disabled={readOnly || short > 0}
              onClick={short > 0 ? undefined : act("complete", "Essay complete. Nice work!")}
            >
              Mark complete
            </Button>
          ) : (
            <Button
              icon="restore"
              iconOnly="Back to draft"
              aria-disabled={readOnly}
              onClick={act("draft", "Back to draft.")}
            />
          )}
        </div>
        {needs && (
          <p id={rest} className="small quiet">
            {needs}
          </p>
        )}
      </section>
      <section className="card stack-tight" aria-label="Flora and Fauna">
        {worlds ? (
          <EssayCreature
            essayId={essay.id}
            creature={worlds.creature}
            unlocked={essay.unlocked}
            busy={isArtBusy}
            announce
          />
        ) : (
          isArtBusy && (
            // Keep the creature's place, so its arrival never moves something the writer is about to press.
            <div className="essay-creature" aria-hidden="true">
              <span className="sky">
                <span className="art-sprite-medium" />
              </span>
            </div>
          )
        )}
        {/* It happens once and stays, so it is named in words. */}
        {!essay.unlocked && (
          <div>
            <Button
              icon="fauna"
              aria-describedby={needs ? rest : undefined}
              aria-disabled={readOnly || short > 0}
              onClick={short > 0 ? undefined : act("unlock", "You unlocked a new creature!")}
            >
              Unlock Fauna
            </Button>
          </div>
        )}
        {!essay.unlocked && worlds?.creature?.isDynamic && (
          <PresetChoice essayId={essay.id} isPreset={worlds.creature.isPreset} />
        )}
        <EssayEvent event={worlds?.event ?? null} />
        {worlds && <Residents worlds={worlds.worlds} except={worlds.creature?.found?.id} />}
      </section>
      <EssayBooks
        essayId={essay.id}
        books={essay.books}
        startedFrom={essay.startedFrom}
        readOnly={readOnly}
        onChange={props.onBooks}
        worlds={worlds}
        onLate={props.onLate}
      />
      <details className="card essay-links">
        <summary>
          <strong>Linked writing</strong>
        </summary>
        <LinkedWriting
          kind="essay"
          id={essay.id}
          readOnly={readOnly}
          onChange={props.onLinked}
          onLate={props.onLate}
        />
      </details>
      <section className="row line-end" aria-label="Word target">
        <p className="small">
          {essay.wordTarget ? (
            `Mini-essay: ${wordCount} of ${essay.wordTarget} words`
          ) : (
            <span className="quiet">No word target</span>
          )}
        </p>
        <Button
          icon={essay.wordTarget ? "close" : "target"}
          iconOnly={essay.wordTarget ? "Remove the word target" : "Set a 500-word target"}
          aria-disabled={readOnly}
          onClick={() =>
            void attempt(
              () => onChange({ mini: !essay.wordTarget }),
              essay.wordTarget ? "Word target removed." : "Word target set to 500.",
            )
          }
        />
      </section>
      <TagEditor
        kind="essays"
        id={essay.id}
        tags={essay.tags}
        readOnly={readOnly}
        onChange={props.onTags}
        onLate={props.onLate}
      />
      <p className="small quiet">Last changed {new Date(essay.modifiedAt).toLocaleString()}</p>
    </>
  );
}
