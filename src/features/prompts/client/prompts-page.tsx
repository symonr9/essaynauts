"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { iconFor } from "@/app/shell/destinations";
import type { Essay } from "@/features/essays/shared/essays";
import { bookLabel, BookPicker, type PickedBook } from "@/features/library/client/book-picker";
import { api, messageOf } from "@/ui/api";
import { useCreate } from "@/ui/use-create";
import { Button, ChoiceGroup, Field, Message, Notice, Tabs } from "@/ui/controls";
import { PageHeader } from "@/features/help/client/page-header";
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
      <PageHeader
        title="Prompts"
        icon={iconFor("/prompts")}
        help="prompts"
        lead="A question or a small exercise to begin with. You never need one to write."
        actions={
          <Link className="button" href="/essays/new">
            Start a blank essay
          </Link>
        }
      />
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
  // Never kept after leaving the page, because its Quote could be moved to Trash meanwhile.
  const [offer, setOffer] = useState<(Offer & { linked: PickedBook[] }) | null>(null);
  const [again, setAgain] = useState(false);
  const [saved, setSaved] = useState(false);
  const submit = useRef<HTMLDivElement>(null);
  const undo = useRef<HTMLDivElement>(null);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [aside, setAside] = useState<string | null>(null);
  const card = useRef<HTMLElement>(null);
  const arrived = useRef(false);
  useEffect(() => {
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
    setAgain(false);
    setAside(null);
    setNotice(null);
    setError(null);
  };
  const ask = async (repeat = again) => {
    setError(null);
    setNotice(null);
    setAside(null);
    if (scope === "books" && !books.length) return setError("Choose at least one book first.");
    if (scope === "period" && !(from && to)) return setError("Choose the first and last day of the period.");
    setBusy(true);
    try {
      const next = await api<Offer>("POST", "/prompts/next", { selection, again: repeat });
      setOffer({ ...next, linked: scope === "any" ? [] : (next.prompt?.books ?? []) });
      setAgain(repeat);
      setSaved(false);
      arrived.current = true;
    } catch (reason) {
      setError(messageOf(reason));
    }
    setBusy(false);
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
        {!prompt && (
          <div ref={submit}>
            <Button type="submit" kind="primary" busy={busy}>
              Show a prompt
            </Button>
          </div>
        )}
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
      {!prompt && error && <Message tone="bad">{error}</Message>}
      {!prompt && <Notice>{notice}</Notice>}
      {aside && (
        <div ref={undo}>
          <Button
            onClick={() =>
              void attempt(async () => {
                await api("PATCH", `/prompts/${aside}`, { dismissed: false });
                setNotice("It can come up again.");
                rescueFocus(() => submit.current?.querySelector("button"));
              })
            }
          >
            Undo: allow that prompt again
          </Button>
        </div>
      )}
      {offer && (
        <section
          className="panel stack focus-target"
          aria-label="Your prompt"
          aria-describedby="prompt-words"
          ref={card}
          tabIndex={-1}
        >
          {prompt ? (
            <>
              <PromptWords prompt={prompt} id="prompt-words" />
              <p className="small quiet">{describe(offer, scope)}</p>
              {linked.length > 0 && (
                <p className="small quiet">
                  {tooMany
                    ? `Your draft starts without books, because the period has ${offer.books}. Add the ones you use.`
                    : `Your draft will be linked to ${toLink.length === 1 ? "this book" : "these books"}: ${toLink.map((book) => book.title).join(", ")}.`}
                </p>
              )}
              {error && <Message tone="bad">{error}</Message>}
              <Notice>{notice}</Notice>
              <div className="row">
                <StartButton prompt={prompt} books={toLink} onError={setError} />
                <Button busy={busy} onClick={() => void ask()}>
                  Show another
                </Button>
                <Button
                  aria-disabled={saved || undefined}
                  onClick={() =>
                    void attempt(async () => {
                      await api("POST", "/prompts/saved", {
                        key: prompt.key,
                        noteId: prompt.quote?.noteId ?? null,
                        books: toLink.map((book) => book.id),
                      });
                      setSaved(true);
                      setNotice("Saved. Find it under Saved.");
                    })
                  }
                >
                  {saved ? "Saved" : "Save for later"}
                </Button>
                <Button
                  onClick={() =>
                    void attempt(async () => {
                      await api("PATCH", `/prompts/${prompt.key}`, { dismissed: true });
                      setOffer(null);
                      setAside(prompt.key);
                      setNotice("That prompt will not come up again.");
                      rescueFocus(() => undo.current?.querySelector("button"));
                    })
                  }
                >
                  Do not show this again
                </Button>
              </div>
            </>
          ) : (
            <>
              <p id="prompt-words">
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
                {offer.aside > 0 && (
                  <Button
                    onClick={() =>
                      void attempt(async () => {
                        await api("DELETE", "/prompts/aside");
                        setOffer(null);
                        setNotice("Every prompt can come up again.");
                        rescueFocus(() => submit.current?.querySelector("button"));
                      })
                    }
                  >
                    Allow the {count(offer.aside, "prompt")} I set aside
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

function PromptWords({ prompt, id }: { prompt: Prompt; id?: string }) {
  return (
    <>
      <p className="row">
        <span className="badge">{prompt.form}</span>
        {prompt.invented && <span className="small quiet">You make this one up</span>}
      </p>
      <p id={id} className="serif prose quote-text">
        {prompt.text}
      </p>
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
    <Button kind="primary" busy={busy} aria-label={label} onClick={() => void start()}>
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
                    <StartButton
                      prompt={prompt}
                      books={prompt.books}
                      label={`Start a draft: ${prompt.text}`}
                      onError={setError}
                    />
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
