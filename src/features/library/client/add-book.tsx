"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useSettings } from "@/features/settings/client/settings-context";
import { type Found, type FoundDetails, sourceFor } from "@/features/lookup/shared/lookup";
import { api, messageOf } from "@/ui/api";
import { Button, ChoiceGroup, Confirm, Dialog, Field, Message } from "@/ui/controls";
import { rescueFocus } from "@/ui/rescue-focus";
import { Icon } from "@/ui/icon";
import { useCreate } from "@/ui/use-create";
import { useDraft } from "@/ui/use-draft";
import {
  clear,
  clearSpecial,
  type Fact,
  type Facts,
  fillDetails,
  type Filled,
  fillFrom,
  fillSpecial,
  NO_FACTS,
  typedOver,
} from "../shared/fill";
import { type Book, cleanTag } from "../shared/library";
import { factsFrom, type Medium, MEDIUM_OPTIONS, wordsFor } from "../shared/media";
import { BookSearch } from "./book-search";
import { CoverChoices } from "./cover-choices";
import { COVER_TYPE_ERROR, COVER_TYPES, FoundCover, isCoverType, noteCoverMissed, saveCover } from "./cover";
import { CoverTools, pictureIn } from "./cover-tools";
import { FactFields } from "./fact-fields";
import { EditionFields, editionValues, type EditionValues, NO_EDITION } from "./edition-fields";
import { NO_READING, ReadingFields, readingValues } from "./reading-fields";
import { TagChips } from "./tags";

const NEW_BOOK = {
  medium: "book" as Medium,
  /** Details that only this medium has. */
  special: {} as Record<string, string>,
  specialFrom: {} as Record<string, string>,
  facts: NO_FACTS,
  tags: [] as string[],
  from: { facts: {}, tags: [] } as Filled["from"],
  /** A tag typed and not added yet. */
  tag: "",
  ...NO_READING,
  /** The works in an anthology. No search result says. */
  contents: "",
  /** The Open Library work the details came from, if the reader chose a search result. */
  lookupKey: null as string | null,
  /** The description and the rest take a moment longer than the result itself. */
  details: "none" as "none" | "waiting" | "done" | "partial" | "failed",
  /** That result's cover, added once the book exists. */
  coverId: null as number | null,
  /** Every cover the source has for the result. */
  covers: [] as number[],
  /** The reader chose to add the book without that cover. */
  coverLeftOut: false,
};

const number = (value: string) => (value.trim() ? Number(value) : null);

export function AddBook({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { settings } = useSettings();
  return (
    <Dialog title="Add to library" open={open} onClose={onClose} wide={settings.bookSearch}>
      <AddBookForm onClose={onClose} search={settings.bookSearch} />
    </Dialog>
  );
}

function AddBookForm({ onClose, search }: { onClose: () => void; search: boolean }) {
  const create = useCreate("book:new");
  const router = useRouter();
  const draft = useDraft("book:new", NEW_BOOK);
  const { medium, special, facts, tags, tag, contents, lookupKey, details, coverId, covers, coverLeftOut } =
    draft.value;
  const words = wordsFor(medium);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  /** The reader's own picture. The browser cannot keep it with the typed words, so leaving the form lets it go. */
  const [ownCover, setOwnCover] = useState<File | null>(null);
  const [coverError, setCoverError] = useState<string | null>(null);
  const [replacing, setReplacing] = useState<{ found: Found; isbn: string | null } | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);
  const coverInput = useRef<HTMLInputElement>(null);
  /** Keep a picture for the work, or let go of it. */
  const keepCover = (file: File | null, problem: string | null = null) => {
    const isUsable = !file || isCoverType(file);
    setCoverError(problem ?? (isUsable ? null : COVER_TYPE_ERROR));
    if (problem || !isUsable) return;
    setOwnCover(file);
    setPreview(file && URL.createObjectURL(file));
    setSaid(file ? `Cover added. It is saved when you add the ${words.noun}.` : "Cover removed.");
  };
  const titleField = useRef<HTMLInputElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const latest = useRef(draft);
  useEffect(() => {
    latest.current = draft;
  });
  const set: typeof draft.set = (change) => !busy && draft.set(change);
  // Details can arrive between two key presses, so each change starts from the newest values, not the ones on screen.
  const setFacts = (change: Partial<Facts>, more: Partial<typeof NEW_BOOK> = {}) =>
    set((now) => ({ ...more, facts: { ...now.facts, ...change } }));
  const setFact = (name: Fact, value: string) => setFacts({ [name]: value });

  // Starts with the choice, and again when the reader comes back to a form that was still waiting.
  const waiting = details === "waiting" && lookupKey !== null;
  useEffect(() => {
    if (!waiting) return;
    const controller = new AbortController();
    api<FoundDetails>(
      "GET",
      `/lookup/details?work=${encodeURIComponent(lookupKey!)}`,
      undefined,
      controller.signal,
    ).then(
      (more) => {
        if (controller.signal.aborted) return;
        latest.current.set((now) => ({
          ...fillDetails(now, more),
          ...fillSpecial(now, now.medium, more),
          covers: more.covers ?? [],
          coverId: now.coverId ?? more.covers?.[0] ?? null,
          details: more.partial ? "partial" : "done",
        }));
        setSaid("The rest of the details are filled in.");
      },
      () => controller.signal.aborted || latest.current.set({ details: "failed" }),
    );
    return () => controller.abort();
  }, [waiting, lookupKey]);

  const fill = (found: Found, isbn: string | null) => {
    draft.set({
      ...fillFrom(draft.value, found, isbn),
      ...clearSpecial(draft.value),
      covers: [],
      lookupKey: found.key,
      details: "waiting",
      coverId: found.coverId,
      coverLeftOut: false,
    });
    setSaid(`Filled in ${found.title}. Check the details, then choose Add ${words.noun}.`);
    // After the confirmation closes, the browser returns focus to the result. Title takes it after that.
    requestAnimationFrame(() => {
      titleField.current?.focus({ preventScroll: true });
      // Bring everything that was filled in into view, not only the title.
      form.current?.scrollIntoView({ block: "start" });
    });
  };
  const choose = (found: Found, isbn: string | null) => {
    if (busy || found.key === lookupKey) return;
    if (typedOver(draft.value)) setReplacing({ found, isbn });
    else fill(found, isbn);
  };
  /** An edited title is still the same book. One that was emptied or replaced whole is another, so the result goes. */
  const replaced = useRef(false);
  useEffect(() => {
    const field = titleField.current!;
    // React's own event comes too late for a paste or an input method in some browsers.
    const look = () => {
      replaced.current =
        field.value !== "" && field.selectionStart === 0 && field.selectionEnd === field.value.length;
    };
    field.addEventListener("beforeinput", look);
    return () => field.removeEventListener("beforeinput", look);
  }, []);
  /** What a result filled in belongs to the medium it was found for. Everything typed stays. */
  const switchTo = (next: Medium) =>
    set((now) =>
      now.lookupKey === null
        ? { medium: next }
        : {
            ...clear(now),
            ...clearSpecial(now),
            medium: next,
            covers: [],
            lookupKey: null,
            details: "none",
            coverId: null,
            coverLeftOut: false,
          },
    );
  const retitle = (title: string) => {
    const isOther = lookupKey !== null && (replaced.current || !title.trim());
    replaced.current = false;
    if (!isOther) return setFact("title", title);
    set((now) => {
      const rest = clear(now);
      return {
        ...rest,
        ...clearSpecial(now),
        covers: [],
        facts: { ...rest.facts, title },
        lookupKey: null,
        details: "none",
        coverId: null,
        coverLeftOut: false,
      };
    });
  };
  const { isbn, binding, publisher, year, pages, language } = facts;
  const edition: EditionValues =
    medium === "book"
      ? { isbn, binding, publisher, year, pages, language, contents }
      : { ...NO_EDITION, binding, year, language };
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      // Only the book's own fields are sent. The cover comes after, once the book exists.
      const chosenCover = coverLeftOut ? null : coverId;
      const last = cleanTag(tag);
      const book = await create<Book>("/books", {
        medium,
        facts: factsFrom(medium, special),
        title: facts.title,
        author: facts.author,
        ...readingValues(draft.value),
        readCount: Number(draft.value.readCount),
        description: facts.description,
        genre: facts.genre,
        series: facts.series,
        seriesPlace: facts.series.trim() ? number(facts.seriesPlace) : null,
        firstYear: number(facts.firstYear),
        tags: last ? [...tags, last] : tags,
        edition: editionValues(edition),
        lookupKey,
      });
      // The book is kept either way. Its page says when the cover could not come with it.
      const missed = () => noteCoverMissed(book.id);
      if (ownCover) await saveCover(book.id, ownCover).catch(missed);
      else if (chosenCover !== null) {
        await api("POST", `/books/${book.id}/cover/lookup`, { coverId: chosenCover }).catch(missed);
      }
      draft.clear();
      router.push(`/library/${book.id}`);
    } catch (reason) {
      setError(messageOf(reason));
      setBusy(false);
    }
  };
  const line = (name: Fact, label: string, more: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <Field label={label}>
      {(control) => (
        <input
          {...control}
          maxLength={200}
          autoComplete="off"
          {...more}
          value={facts[name]}
          onChange={(event) => setFact(name, event.target.value)}
        />
      )}
    </Field>
  );
  return (
    <div className="stack">
      <div className="media-choice">
        <ChoiceGroup
          legend="What are you adding?"
          name="medium"
          value={medium}
          options={MEDIUM_OPTIONS}
          disabled={busy}
          onChange={switchTo}
        />
      </div>
      {search ? (
        // A new medium is a new search.
        <BookSearch key={medium} medium={medium} chosen={lookupKey} onChoose={choose} />
      ) : (
        <p className="small quiet">
          Library search is off. You can turn it on in <Link href="/settings">Settings</Link>.
        </p>
      )}
      <form
        ref={form}
        className="stack add-book"
        aria-label={`${words.label} details`}
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy && !waiting) void save();
        }}
      >
        {draft.restored && <Message>This is what you typed earlier. It is not saved yet.</Message>}
        <p className="visually-hidden" role="status">
          {said}
        </p>
        {lookupKey && (
          <div className="row found-chosen">
            <FoundCover coverId={coverLeftOut ? null : coverId} size="tiny" medium={medium} />
            <div className="grow stack-tight small">
              <p>
                {waiting
                  ? "Getting the rest of the details…"
                  : details === "failed"
                    ? "The description and other details did not arrive."
                    : details === "partial"
                      ? "Some details did not arrive."
                      : `Details from ${sourceFor(medium).name}. ${
                          medium === "book"
                            ? "Check the edition against yours."
                            : "Check that it is the right one."
                        }`}
              </p>
              {medium === "book" && coverId === null && <p>This result has no cover.</p>}
            </div>
            {(details === "failed" || details === "partial") && (
              <Button kind="quiet" onClick={() => set({ details: "waiting" })}>
                Try again
              </Button>
            )}
            {coverId !== null && (
              // One button in one place, so focus stays on it when it changes.
              <Button kind="quiet" onClick={() => set({ coverLeftOut: !coverLeftOut })}>
                {coverLeftOut ? "Use the cover" : "Leave out the cover"}
              </Button>
            )}
          </div>
        )}
        <div className="grid">
          <Field label="Title (required)">
            {(control) => (
              <input
                {...control}
                ref={titleField}
                required
                maxLength={500}
                autoComplete="off"
                value={facts.title}
                onChange={(event) => retitle(event.target.value)}
              />
            )}
          </Field>
          {line("author", words.creator, { maxLength: 300 })}
        </div>
        <Field
          label="What it is about"
          hint="A place, an idea or an image. Its world takes shape from this when you add it."
        >
          {(control) => (
            <textarea
              {...control}
              rows={facts.description ? 6 : 2}
              maxLength={5000}
              value={facts.description}
              onChange={(event) => setFact("description", event.target.value)}
            />
          )}
        </Field>
        <h3>{words.own}</h3>
        <ReadingFields medium={medium} value={draft.value} onChange={set} />
        <h3>More about it</h3>
        <div
          role="group"
          className="cover-field"
          aria-label="Cover"
          // A target for pasting, as on the details page.
          tabIndex={0}
          onPaste={(event) => {
            const file = pictureIn(event.clipboardData);
            event.preventDefault();
            keepCover(
              file ?? ownCover,
              file ? null : "The clipboard has no picture. Copy one and paste again.",
            );
          }}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            const file = pictureIn(event.dataTransfer);
            event.preventDefault();
            keepCover(
              file ?? ownCover,
              file ? null : "That was not a picture. Drop a PNG, JPEG or WebP file.",
            );
          }}
        >
          <span className="cover" data-size="small" data-cover={preview ? "shown" : "missing"}>
            {preview ? (
              // The reader's own file, not saved yet. next/image has nothing to fetch.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt="The cover you chose" />
            ) : (
              <Icon name={medium} />
            )}
          </span>
          <div className="stack-tight">
            <CoverChoices
              // One cover that is already chosen leaves nothing to choose.
              covers={
                ownCover || (covers.length === 1 && covers[0] === coverId && !coverLeftOut) ? [] : covers
              }
              chosen={coverLeftOut ? null : coverId}
              busy={busy}
              onChoose={(next) => {
                set({ coverId: next, coverLeftOut: false });
                rescueFocus(() => coverInput.current);
              }}
            />
            <CoverTools
              subject={{ title: facts.title, creator: facts.author, year: facts.firstYear, medium }}
              busy={busy}
              onPicture={(file) => keepCover(file)}
              onProblem={(text) => keepCover(ownCover, text)}
            />
            <Field
              label="Cover picture"
              hint={
                coverId !== null && !coverLeftOut
                  ? "Used in place of the cover from the search result."
                  : "Or choose a file, drop one here or paste one. Its planet is shown without a cover."
              }
              error={coverError}
            >
              {(control) => (
                <input
                  {...control}
                  ref={coverInput}
                  type="file"
                  accept={COVER_TYPES}
                  onChange={(event) => {
                    keepCover(event.target.files?.[0] ?? null);
                    // The preview names the choice. An empty input can take the same file again.
                    event.target.value = "";
                  }}
                />
              )}
            </Field>
            {ownCover && (
              <div>
                <Button
                  kind="quiet"
                  onClick={() => {
                    keepCover(null);
                    coverInput.current?.focus();
                  }}
                >
                  Remove this picture
                </Button>
              </div>
            )}
          </div>
        </div>
        <TagChips
          tags={tags}
          text={tag}
          onText={(next) => set({ tag: next })}
          onChange={(next, rest = tag) =>
            set((now) => ({
              tags: [
                ...now.tags.filter((name) => next.includes(name) || !tags.includes(name)),
                ...next.filter((name) => !now.tags.includes(name)),
              ],
              tag: rest,
            }))
          }
        />
        <details open>
          <summary>{medium === "book" ? "Series and edition" : "Series and details"}</summary>
          <div className="stack">
            <div className="grid">
              {line("genre", "Genre")}
              {line("series", "Series")}
              {line("seriesPlace", "Number in the series", {
                inputMode: "decimal",
                pattern: "[0-9]{1,3}([.][0-9]{1,2})?",
                title: "Use a number, such as 2 or 2.5.",
              })}
              {line("firstYear", words.firstYear, {
                inputMode: "numeric",
                pattern: "[0-9]{1,4}",
                title: "Use a year, such as 1969.",
              })}
              <FactFields
                medium={medium}
                value={special}
                onChange={(change) => set((now) => ({ special: { ...now.special, ...change } }))}
              />
            </div>
            <EditionFields
              medium={medium}
              value={edition}
              onChange={({ contents: works, ...next }) => {
                const names = Object.keys(next) as (keyof typeof next)[];
                const edited = names.filter((name) => next[name] !== edition[name]);
                setFacts(Object.fromEntries(edited.map((name) => [name, next[name]])), { contents: works });
              }}
            />
          </div>
        </details>
        <p className="small quiet">Only the title is needed. You can fill in the rest at any time.</p>
        {error && <Message tone="bad">{error}</Message>}
        <div className="row">
          <Button type="submit" kind="primary" busy={busy || waiting}>
            Add {words.noun}
          </Button>
          <Button
            onClick={() => {
              draft.clear();
              onClose();
            }}
          >
            {draft.dirty ? "Discard" : "Cancel"}
          </Button>
        </div>
      </form>
      <Confirm
        title={`Replace what you typed with the details of ${replacing?.found.title ?? ""}?`}
        open={replacing !== null}
        action="Replace"
        tone="primary"
        cancel="Keep what I typed"
        onClose={() => setReplacing(null)}
        onConfirm={() => replacing && fill(replacing.found, replacing.isbn)}
      >
        <p>The title and {words.creator.toLowerCase()} change. Anything else you typed stays.</p>
      </Confirm>
    </div>
  );
}
