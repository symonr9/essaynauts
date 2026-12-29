"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Essay } from "@/features/essays/shared/essays";
import { bookLabel, BookPicker, type PickedBook } from "@/features/library/client/book-picker";
import { BookCover } from "@/features/library/client/cover";
import { wordsFor } from "@/features/library/shared/media";
import { statusLabel } from "@/features/library/shared/library";
import { Globe } from "@/features/worlds/client/art";
import { LateGlobe } from "@/features/worlds/client/essay-worlds";
import { climateLabel } from "@/features/worlds/shared/planet";
import type { WorldBook } from "@/features/worlds/shared/worlds";
import { api, messageOf } from "@/ui/api";
import { IconLink } from "@/ui/icon-link";
import { Button, ChoiceGroup, Confirm, Field, Message, Notice } from "@/ui/controls";
import { Icon } from "@/ui/icon";
import { focusRow, Paged } from "@/ui/paged";
import { Stars } from "@/ui/rating";
import { rescueFocus } from "@/ui/rescue-focus";
import { useCreate } from "@/ui/use-create";
import { keptAt, leaveFor, useKept } from "@/ui/use-kept";
import type { OfferPage, Prompt, SavedPromptPage, Selection } from "../shared/prompts";

type Scope = "any" | "books" | "period" | "none";
interface Choice {
  scope: Scope;
  books: PickedBook[];
  from: string;
  to: string;
}
const ANYTHING: Choice = { scope: "any", books: [], from: "", to: "" };
const selectionOf = ({ scope, books, from, to }: Choice): Selection => ({
  bookless: scope === "none",
  books: scope === "books" ? books.map((book) => book.id) : [],
  period: scope === "period" ? { from, to } : null,
});

/** What stays on screen when another prompt or book is drawn. */
interface Keep {
  book?: string;
  prompt?: string;
  not?: string;
}

/** The offer that the small card hands over, so the page opens with the same prompt. */
const HANDED = "prompts:handed";

/** A prompt at once, beside the book it is about. Either can be drawn again, and Custom narrows the choice. */
export function NewPrompt() {
  const [choice, setChoice] = useKept<Choice>("prompts:choice", ANYTHING);
  /** What the form under Custom holds. It counts only once it is complete. */
  const [custom, setCustom] = useState(choice);
  const [customizing, setCustomizing] = useState(false);
  const [picking, setPicking] = useState(false);
  // Never kept after leaving the page, because its Quote could be moved to Trash meanwhile.
  const [handed] = useState(() => keptAt<OfferPage | null>(HANDED) ?? null);
  const [offer, setOffer] = useState<OfferPage | null>(handed);
  /** The prompt on screen when it was saved. The next one starts unsaved, however late the answer comes. */
  const [kept, setKept] = useState<Prompt | null>(null);
  const [busy, setBusy] = useState(handed === null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  /** The prompt just set aside, while that can be undone. */
  const [aside, setAside] = useState<string | null>(null);
  const actions = useRef<HTMLDivElement>(null);
  const latest = useRef(0);

  const draw = useCallback(async (from: Choice, keep: Keep = {}) => {
    const turn = ++latest.current;
    setBusy(true);
    setError(null);
    try {
      const next = await api<OfferPage>("POST", "/prompts/next", { selection: selectionOf(from), ...keep });
      if (turn !== latest.current) return;
      setOffer(next);
    } catch (reason) {
      if (turn === latest.current) setError(messageOf(reason));
    }
    if (turn === latest.current) setBusy(false);
  }, []);
  const first = useRef(choice);
  useEffect(() => {
    leaveFor(HANDED, null);
    if (handed) return;
    // After this render, so the page and its place for the prompt come first. Leaving at once asks for nothing.
    const soon = setTimeout(() => void draw(first.current));
    return () => clearTimeout(soon);
  }, [draw, handed]);

  const again = (keep: Keep) => {
    setNotice(null);
    setAside(null);
    void draw(choice, keep);
  };
  const choose = (next: Choice, keep: Keep = {}) => {
    setChoice(next);
    setCustom(next);
    setNotice(null);
    setAside(null);
    void draw(next, keep);
  };
  const attempt = async (work: () => Promise<void>) => {
    setError(null);
    setNotice(null);
    setAside(null);
    try {
      await work();
    } catch (reason) {
      setError(messageOf(reason));
    }
  };
  const prompt = offer?.prompt;
  const saved = prompt !== null && prompt !== undefined && kept === prompt;
  const about = prompt?.books[0];
  return (
    <>
      <div className="row row-between">
        <p className="quiet">Not sure where to start? Try a prompt.</p>
        <Button
          icon="adjust"
          aria-expanded={customizing}
          aria-controls={customizing ? "prompt-custom" : undefined}
          onClick={() => setCustomizing(!customizing)}
        >
          Custom
        </Button>
      </div>
      {customizing && (
        <Custom
          choice={custom}
          busy={busy}
          onPick={() => setPicking(true)}
          onChange={setCustom}
          onApply={choose}
        />
      )}
      <BookPicker
        title="Choose works"
        open={picking}
        picked={custom.scope === "books" ? custom.books : []}
        onClose={() => setPicking(false)}
        onPick={(books) =>
          // The question stays when it suits the new book.
          choose({ ...choice, scope: books.length ? "books" : "any", books }, { prompt: prompt?.key })
        }
      />
      {error && <Message tone="bad">{error}</Message>}
      {!offer && !error && (
        <p className="quiet" role="status">
          Finding a prompt…
        </p>
      )}
      {!offer && error && (
        <div>
          <Button onClick={() => void draw(choice)}>Try again</Button>
        </div>
      )}
      {offer && (
        <section className="prompt-offer" aria-label="Your prompt">
          <div className="stack-tight prompt-books">
            {offer.cards.length > 0 && (
              <div className="prompt-book-row">
                {offer.cards.map((book) => (
                  <BookCard key={book.id} book={book} />
                ))}
              </div>
            )}
            {!offer.cards.length && choice.scope !== "none" && (
              <p className="small quiet">
                Nothing here yet. Start something in your library, or choose a work to write about.
              </p>
            )}
            <div className="row">
              {about && (offer.books > 1 || choice.scope === "books") && (
                <Button
                  icon="random"
                  busy={busy}
                  onClick={() => {
                    const keep = { prompt: prompt.key, not: about.id };
                    // One chosen book leaves nothing to draw from, so any book may come next.
                    if (offer.books > 1) again(keep);
                    else choose(ANYTHING, keep);
                  }}
                >
                  Random work
                </Button>
              )}
              <Button icon="library" onClick={() => setPicking(true)}>
                {about ? "Change work" : "Choose a work"}
              </Button>
            </div>
          </div>
          <div className="panel stack prompt-card">
            {/* Pressing a button for another prompt keeps the focus on it, so the new words are announced. */}
            <div className="stack" aria-live="polite" aria-busy={busy}>
              {prompt ? (
                <PromptWords prompt={prompt} />
              ) : (
                <p>
                  {offer.aside > 0
                    ? "You’ve hidden every prompt that fits."
                    : "No prompts fit. Choose Custom to try something else."}
                </p>
              )}
              {offer.undated > 0 && (
                <p className="small quiet">
                  {offer.undated === 1
                    ? "1 work has no dates, so it isn’t included."
                    : `${offer.undated} works have no dates, so they aren’t included.`}
                </p>
              )}
            </div>
            <div className="row" ref={actions}>
              {prompt ? (
                <>
                  <StartButton prompt={prompt} books={prompt.books} onError={setError} />
                  <Button icon="random" busy={busy} onClick={() => again(about ? { book: about.id } : {})}>
                    New prompt
                  </Button>
                  <span className="row prompt-tools">
                    <Button
                      kind="quiet"
                      icon={saved ? "saved" : "save"}
                      iconOnly={saved ? "Saved for later" : "Save for later"}
                      aria-disabled={saved || undefined}
                      onClick={() =>
                        void attempt(async () => {
                          await api("POST", "/prompts/saved", {
                            key: prompt.key,
                            noteId: prompt.quote?.noteId ?? null,
                            books: prompt.books.map((book) => book.id),
                          });
                          setKept(prompt);
                          setNotice("Saved. You’ll find it under Saved prompts.");
                        })
                      }
                    />
                    <Button
                      kind="quiet"
                      icon="never"
                      iconOnly="Don’t show this again"
                      onClick={() =>
                        void attempt(async () => {
                          await api("PATCH", `/prompts/${prompt.key}`, { dismissed: true });
                          setAside(prompt.key);
                          setNotice("We won’t show that prompt again.");
                          await draw(choice, about ? { book: about.id } : {});
                        })
                      }
                    />
                  </span>
                </>
              ) : (
                offer.aside > 0 && (
                  <Button
                    onClick={() =>
                      void attempt(async () => {
                        await api("DELETE", "/prompts/aside");
                        await draw(choice);
                        setNotice("All prompts are back.");
                        rescueFocus(() => actions.current?.querySelector("button"));
                      })
                    }
                  >
                    Bring back hidden prompts
                  </Button>
                )
              )}
            </div>
            {/* Below the buttons, so none of them moves away from the pointer. */}
            <Notice>{notice}</Notice>
            {aside && (
              <div>
                <Button
                  onClick={() =>
                    void attempt(async () => {
                      await api("PATCH", `/prompts/${aside}`, { dismissed: false });
                      setNotice("Prompt restored.");
                      rescueFocus(() => actions.current?.querySelector("button"));
                    })
                  }
                >
                  Undo
                </Button>
              </div>
            )}
          </div>
        </section>
      )}
    </>
  );
}

/** One prompt in small, for the essays page. It keeps its question while the app stays open. */
export function PromptCard({ hidden }: { hidden: boolean }) {
  const [kept, setKept] = useKept<Keep>("prompts:card", {});
  const [offer, setOffer] = useState<OfferPage | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);
  const draw = async (keep: Keep) => {
    const turn = ++latest.current;
    setBusy(true);
    setError(null);
    try {
      const selection = selectionOf(keptAt<Choice>("prompts:choice") ?? ANYTHING);
      const next = await api<OfferPage>("POST", "/prompts/next", { selection, ...keep });
      if (turn !== latest.current) return;
      setOffer(next);
      setKept(next.prompt ? { prompt: next.prompt.key, book: next.prompt.books[0]?.id } : {});
    } catch (reason) {
      if (turn === latest.current) setError(messageOf(reason));
    }
    if (turn === latest.current) setBusy(false);
  };
  const first = useRef(() => draw(kept));
  useEffect(() => {
    const soon = setTimeout(() => void first.current());
    return () => clearTimeout(soon);
  }, []);
  const prompt = offer?.prompt;
  return (
    <section className="card prompt-small" aria-label="Writing prompt" hidden={hidden}>
      <div className="card-head">
        <h2 className="small quiet">Writing prompt</h2>
        <Button icon="random" iconOnly="Another prompt" busy={busy} onClick={() => void draw({})} />
      </div>
      <div className="stack-tight prompt-small-words" aria-live="polite" aria-busy={busy}>
        {prompt ? (
          <>
            <p className="serif">{prompt.text}</p>
            {prompt.quote && (
              <blockquote className="serif small quiet clamp" dir="auto">
                {prompt.quote.text}
              </blockquote>
            )}
            {prompt.books.length > 0 && (
              <p className="small quiet">About {prompt.books.map((book) => book.title).join(" and ")}</p>
            )}
          </>
        ) : (
          offer && <p className="small quiet">No prompts fit. Open the prompt page to try something else.</p>
        )}
      </div>
      {error && (
        <p className="small field-error" role="alert">
          {error}
        </p>
      )}
      <div className="row row-between prompt-small-foot">
        {prompt ? <StartButton prompt={prompt} books={prompt.books} onError={setError} /> : <span />}
        <IconLink
          icon="next"
          label="Open the prompt page"
          href="/essays?tab=prompt"
          onClick={(event) => {
            // A new tab or window draws its own.
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            leaveFor(HANDED, prompt ? offer : null);
          }}
        />
      </div>
    </section>
  );
}

/** The book a prompt is about, with its world and how the reading went. */
function BookCard({ book }: { book: WorldBook }) {
  const { id, medium, title, author, cover, coverCrop, status, rating, world } = book;
  return (
    <article className="card prompt-book" aria-label={title}>
      <span className="sky book-art">
        <BookCover id={id} cover={cover} crop={coverCrop} size="tiny" medium={medium} />
        {world?.recipe ? (
          <Globe
            recipe={world.recipe}
            stage={world.stage}
            moons={world.moons}
            influence={world.influence}
            size="small"
          />
        ) : (
          <LateGlobe bookId={id} size="small" />
        )}
      </span>
      <div className="stack-tight">
        <h2 className="serif prompt-book-title">{title}</h2>
        <p className="small quiet">{author || `${wordsFor(medium).creator} not recorded`}</p>
        <p className="row small">
          <span className="badge">{statusLabel(status, medium)}</span>
          <Stars rating={rating} />
        </p>
        {world?.recipe && <p className="small quiet">{climateLabel(world.recipe.climate)}</p>}
        <p>
          <Link className="button" href={`/library/${id}`} aria-label={`View ${title}`}>
            <Icon name="library" />
            View {wordsFor(medium).noun}
          </Link>
        </p>
      </div>
    </article>
  );
}

interface CustomProps {
  choice: Choice;
  busy: boolean;
  onPick: () => void;
  onChange: (choice: Choice) => void;
  onApply: (choice: Choice) => void;
}

/** Narrow what the prompt is about. Books and the open choices apply at once, and a period once both days are set. */
function Custom({ choice, busy, onPick, onChange, onApply }: CustomProps) {
  const { scope, books, from, to } = choice;
  return (
    <form
      id="prompt-custom"
      className="panel stack"
      aria-label="What the prompt is about"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy) onApply(choice);
      }}
    >
      <ChoiceGroup<Scope>
        legend="What should it be about?"
        name="prompt-scope"
        value={scope}
        onChange={(next) => {
          const isReady = next === "any" || next === "none" || (next === "books" && books.length > 0);
          (isReady ? onApply : onChange)({ ...choice, scope: next });
        }}
        options={[
          { value: "any", label: "Anything", hint: "Something you’ve started or saved a quote from." },
          { value: "books", label: "Works I choose" },
          { value: "period", label: "A time period" },
          { value: "none", label: "Not about my library" },
        ]}
      />
      {scope === "books" && (
        <div className="row">
          {books.map((book) => (
            <span key={book.id} className="badge">
              <bdi>{bookLabel(book)}</bdi>
            </span>
          ))}
          <Button icon="plus" onClick={onPick}>
            {books.length ? "Change works" : "Choose works"}
          </Button>
        </div>
      )}
      {scope === "period" && (
        <fieldset className="stack-tight">
          <legend className="small quiet">
            We’ll include what you finished in this period, or started if you haven’t finished it.
          </legend>
          <div className="row row-end">
            <Field label="First day">
              {(control) => (
                <input
                  {...control}
                  required
                  type="date"
                  value={from}
                  max={to || undefined}
                  onChange={(event) => onChange({ ...choice, from: event.target.value })}
                />
              )}
            </Field>
            <Field label="Last day">
              {(control) => (
                <input
                  {...control}
                  required
                  type="date"
                  value={to}
                  min={from || undefined}
                  onChange={(event) => onChange({ ...choice, to: event.target.value })}
                />
              )}
            </Field>
            <Button type="submit" kind="primary">
              Use these dates
            </Button>
          </div>
        </fieldset>
      )}
    </form>
  );
}

function PromptWords({ prompt }: { prompt: Prompt }) {
  return (
    <>
      <p>
        <span className="badge">{prompt.form}</span>
      </p>
      <p className="serif prose quote-text">{prompt.text}</p>
      {prompt.quote && (
        <figure className="card">
          <blockquote className="serif prose" dir="auto">
            {prompt.quote.text}
          </blockquote>
          <figcaption className="small quiet">
            <bdi>{prompt.quote.source || "Source not recorded"}</bdi>{" "}
            <Link href={`/notes/${prompt.quote.noteId}`}>Open the quote</Link>
          </figcaption>
        </figure>
      )}
    </>
  );
}

interface StartProps {
  /** Tells one Start a draft from another in a list. */
  label?: string;
  prompt: Prompt;
  books: PickedBook[];
  onError: (message: string | null) => void;
}

/** Begin an essay with no text in it. The prompt stays beside the essay. */
function StartButton({ prompt, books, label, onError }: StartProps) {
  const create = useCreate();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const start = async () => {
    onError(null);
    setBusy(true);
    try {
      const essay = await create<Essay>("/essays", {
        prompt: { key: prompt.key, noteId: prompt.quote?.noteId ?? null },
        books: books.map((book) => book.id),
      });
      router.push(`/essays/${essay.id}`);
    } catch (reason) {
      onError(messageOf(reason));
      setBusy(false);
    }
  };
  return (
    <Button kind="primary" icon="essay" busy={busy} aria-label={label} onClick={() => void start()}>
      Start a draft
    </Button>
  );
}

/** Prompts kept for later, newest first. */
export function SavedPrompts() {
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const rest = useRef<HTMLDivElement>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  return (
    <div ref={rest} tabIndex={-1} className="stack focus-target">
      {error && <Message tone="bad">{error}</Message>}
      <Notice>{notice}</Notice>
      <Paged<SavedPromptPage> path="/prompts/saved" what="prompts">
        {({ prompts }, { reload }) =>
          prompts.length ? (
            <ul className="grid focus-target" ref={list} tabIndex={-1} aria-label="Saved prompts">
              {prompts.map((prompt, position) => (
                <li key={prompt.id} className="card stack-tight">
                  <PromptWords prompt={prompt} />
                  {prompt.books.length > 0 && (
                    <p className="small quiet">About {prompt.books.map((book) => book.title).join(", ")}</p>
                  )}
                  <div className="row">
                    <StartButton
                      prompt={prompt}
                      books={prompt.books}
                      label={`Start a draft: ${prompt.text}`}
                      onError={setError}
                    />
                    <Button
                      icon="trash"
                      iconOnly={`Remove: ${prompt.text}`}
                      data-tip="Remove"
                      onClick={() => setRemoving(prompt.id)}
                    />
                    <Confirm
                      title="Remove this prompt?"
                      open={removing === prompt.id}
                      action="Remove prompt"
                      onClose={() => setRemoving(null)}
                      onConfirm={() =>
                        void (async () => {
                          setRemoving(null);
                          setError(null);
                          try {
                            await api("DELETE", `/prompts/saved/${prompt.id}`);
                            await reload();
                            setNotice("Prompt removed.");
                            if (prompts.length > 1) focusRow(list.current, position);
                            else rescueFocus(() => rest.current);
                          } catch (reason) {
                            setError(messageOf(reason));
                          }
                        })()
                      }
                    >
                      <p>Your essays won’t change.</p>
                    </Confirm>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty quiet">No saved prompts yet.</p>
          )
        }
      </Paged>
    </div>
  );
}
