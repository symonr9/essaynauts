"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Essay } from "@/features/essays/shared/essays";
import { bookLabel, BookPicker, type PickedBook } from "@/features/library/client/book-picker";
import { api, messageOf } from "@/ui/api";
import { Button, ChoiceGroup, Field, Message, Notice, Tabs } from "@/ui/controls";
import { focusRow, Paged } from "@/ui/paged";
import { rescueFocus } from "@/ui/rescue-focus";
import { useKept } from "@/ui/use-kept";
import type { Offer, Prompt, SavedPromptPage, Selection } from "../shared/prompts";

type Scope = "any" | "books" | "period";
/** Linking a whole year of reading to one draft helps nobody. */
const MAX_LINKED = 12;

export function PromptsPage() {
  const [view, setView] = useKept<"find" | "saved">("prompts:view", "find");
  return (
    <>
      <div className="row row-between">
        <h1>Prompts</h1>
        <Link className="button" href="/essays/new">
          Start a blank essay
        </Link>
      </div>
      <p className="quiet">A question or a small exercise to begin with. You never need one to write.</p>
      <Tabs
        label="Prompts"
        value={view}
        onChange={setView}
        options={[
          { value: "find", label: "Find a prompt" },
          { value: "saved", label: "Saved" },
        ]}
      >
        {view === "find" ? <Find /> : <Saved />}
      </Tabs>
    </>
  );
}

function Find() {
  const [scope, setScope] = useKept<Scope>("prompts:scope", "any");
  const [books, setBooks] = useKept<PickedBook[]>("prompts:books", []);
  const [from, setFrom] = useKept("prompts:from", "");
  const [to, setTo] = useKept("prompts:to", "");
  const [offer, setOffer] = useKept<(Offer & { linked: PickedBook[] }) | null>("prompts:offer", null);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [aside, setAside] = useState<string | null>(null);
  const card = useRef<HTMLElement>(null);
  const arrived = useRef(false);
  useEffect(() => {
    // Move to a prompt the reader just asked for, never to one kept from an earlier visit.
    if (arrived.current) card.current?.focus();
    arrived.current = false;
  }, [offer]);

  const selection: Selection = {
    books: scope === "books" ? books.map((book) => book.id) : [],
    period: scope === "period" ? { from, to } : null,
  };
  /** A new selection makes the prompt on screen about something else. */
  const reset = () => {
    setOffer(null);
    setNotice(null);
    setError(null);
  };
  const ask = async (again = false) => {
    setError(null);
    setNotice(null);
    if (scope === "books" && !books.length) return setError("Choose at least one book first.");
    if (scope === "period" && !(from && to)) return setError("Choose the first and last day of the period.");
    setBusy(true);
    try {
      const next = await api<Offer>("POST", "/prompts/next", { selection, again });
      setOffer({ ...next, linked: scope === "any" ? [] : (next.prompt?.books ?? []) });
      arrived.current = true;
    } catch (reason) {
      setError(messageOf(reason));
    }
    setBusy(false);
  };
  const attempt = async (work: () => Promise<void>) => {
    setError(null);
    setNotice(null);
    try {
      await work();
    } catch (reason) {
      setError(messageOf(reason));
    }
  };
  const prompt = offer?.prompt;
  const linked = offer?.linked ?? [];
  const tooMany = scope === "period" && linked.length > MAX_LINKED;
  const toLink = tooMany ? [] : linked;
  return (
    <>
      <form
        className="panel stack"
        aria-label="What the prompt is about"
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy) void ask();
        }}
      >
        <ChoiceGroup<Scope>
          legend="What should it be about?"
          name="prompt-scope"
          value={scope}
          onChange={(next) => {
            setScope(next);
            reset();
          }}
          options={[
            { value: "any", label: "Anything", hint: "Any book you have begun, or no book at all." },
            { value: "books", label: "Books I choose" },
            { value: "period", label: "A reading period" },
          ]}
        />
        {scope === "books" && (
          <div className="row">
            {books.map((book) => (
              <span key={book.id} className="badge">
                <bdi>{bookLabel(book)}</bdi>
              </span>
            ))}
            <Button icon="plus" onClick={() => setPicking(true)}>
              {books.length ? "Change books" : "Choose books"}
            </Button>
          </div>
        )}
        {scope === "period" && (
          <fieldset className="stack-tight">
            <legend className="small quiet">
              A book counts by the day you finished it, or the day you started if you have not finished. Both
              days below are included.
            </legend>
            <div className="row row-end">
              <Field label="First day">
                {(control) => (
                  <input
                    {...control}
                    type="date"
                    value={from}
                    max={to || undefined}
                    onChange={(event) => {
                      setFrom(event.target.value);
                      reset();
                    }}
                  />
                )}
              </Field>
              <Field label="Last day">
                {(control) => (
                  <input
                    {...control}
                    type="date"
                    value={to}
                    min={from || undefined}
                    onChange={(event) => {
                      setTo(event.target.value);
                      reset();
                    }}
                  />
                )}
              </Field>
            </div>
          </fieldset>
        )}
        <div>
          <Button type="submit" kind={prompt ? undefined : "primary"} busy={busy}>
            {prompt ? "Show another" : "Show a prompt"}
          </Button>
        </div>
      </form>
      <BookPicker
        title="Choose books"
        open={picking}
        picked={books}
        onClose={() => setPicking(false)}
        onPick={(next) => {
          setBooks(next);
          reset();
        }}
      />
      {error && <Message tone="bad">{error}</Message>}
      <Notice>{notice}</Notice>
      {aside && notice && (
        <div>
          <Button
            onClick={() =>
              void attempt(async () => {
                await api("PATCH", `/prompts/${aside}`, { dismissed: false });
                setAside(null);
                setNotice("It can come up again.");
              })
            }
          >
            Undo
          </Button>
        </div>
      )}
      {offer && (
        <section className="panel stack focus-target" aria-label="Your prompt" ref={card} tabIndex={-1}>
          {prompt ? (
            <>
              <PromptWords prompt={prompt} />
              <p className="small quiet">{describe(offer, scope)}</p>
              {linked.length > 0 && (
                <p className="small quiet">
                  {tooMany
                    ? `Your draft starts without books, because the period has ${offer.books}. Add the ones you use.`
                    : `Your draft will be linked to ${toLink.length === 1 ? "this book" : "these books"}: ${toLink.map((book) => book.title).join(", ")}.`}
                </p>
              )}
              <div className="row">
                <StartButton prompt={prompt} books={toLink} onError={setError} />
                <Button
                  onClick={() =>
                    void attempt(async () => {
                      await api("POST", "/prompts/saved", {
                        key: prompt.key,
                        noteId: prompt.quote?.noteId ?? null,
                        books: toLink.map((book) => book.id),
                      });
                      setNotice("Saved. Find it under Saved.");
                    })
                  }
                >
                  Save for later
                </Button>
                <Button
                  onClick={() =>
                    void attempt(async () => {
                      await api("PATCH", `/prompts/${prompt.key}`, { dismissed: true });
                      setOffer(null);
                      setAside(prompt.key);
                      setNotice("That prompt will not come up again.");
                    })
                  }
                >
                  Do not show this again
                </Button>
              </div>
            </>
          ) : (
            <>
              <p>
                {offer.canRepeat
                  ? "You have seen every prompt that fits. You can go through them again, choose other books or start with a blank page."
                  : "No prompt fits this choice. Choose other books or start with a blank page."}
              </p>
              <div className="row">
                {offer.canRepeat && (
                  <Button busy={busy} onClick={() => void ask(true)}>
                    Go through them again
                  </Button>
                )}
                <Link className="button" data-kind="primary" href="/essays/new">
                  Start a blank essay
                </Link>
              </div>
            </>
          )}
        </section>
      )}
    </>
  );
}

const count = (total: number, one: string) => `${total} ${one}${total === 1 ? "" : "s"}`;

/** What the prompt had to work with, so an open question never looks like knowledge of a book. */
function describe({ books, quotes, undated }: Offer, scope: Scope): string {
  if (scope === "any" && !books && !quotes) return "This one needs no book.";
  const within =
    scope === "any"
      ? "From everything you have begun"
      : scope === "books"
        ? "From the books you chose"
        : "From this period";
  const parts = [`${within}: ${count(books, "book")} and ${count(quotes, "saved Quote")}.`];
  if (undated) {
    parts.push(`${count(undated, "book")} without reading dates ${undated === 1 ? "is" : "are"} left out.`);
  }
  return parts.join(" ");
}

function PromptWords({ prompt }: { prompt: Prompt }) {
  return (
    <>
      <p className="row">
        <span className="badge">{prompt.form}</span>
        {prompt.invented && <span className="small quiet">You make this one up</span>}
      </p>
      <p className="serif prose quote-text">{prompt.text}</p>
      {prompt.quote && (
        <figure className="card">
          <blockquote className="serif prose" dir="auto">
            {prompt.quote.text}
          </blockquote>
          <figcaption className="small quiet">
            <bdi>{prompt.quote.source || "Source not recorded"}</bdi>{" "}
            <Link href={`/notes/${prompt.quote.noteId}`}>Open the Quote</Link>
          </figcaption>
        </figure>
      )}
    </>
  );
}

interface StartProps {
  prompt: Prompt;
  books: PickedBook[];
  onError: (message: string | null) => void;
}

/** Begin an essay with no text in it. The prompt stays beside the essay. */
function StartButton({ prompt, books, onError }: StartProps) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const start = async () => {
    onError(null);
    setBusy(true);
    try {
      const essay = await api<Essay>("POST", "/essays", {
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
    <Button kind="primary" busy={busy} onClick={() => void start()}>
      Start a draft
    </Button>
  );
}

function Saved() {
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const rest = useRef<HTMLDivElement>(null);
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
                    <StartButton prompt={prompt} books={prompt.books} onError={setError} />
                    <Button
                      aria-label={`Remove: ${prompt.text}`}
                      onClick={() =>
                        void (async () => {
                          setError(null);
                          try {
                            await api("DELETE", `/prompts/saved/${prompt.id}`);
                            await reload();
                            setNotice("Removed. Essays that began from it are unchanged.");
                            if (prompts.length > 1) focusRow(list.current, position);
                            else rescueFocus(() => rest.current);
                          } catch (reason) {
                            setError(messageOf(reason));
                          }
                        })()
                      }
                    >
                      Remove
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty quiet">Prompts you save for later appear here.</p>
          )
        }
      </Paged>
    </div>
  );
}
