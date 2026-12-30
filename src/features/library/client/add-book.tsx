"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useSettings } from "@/features/settings/client/settings-context";
import {
  type Found,
  type FoundArticle,
  type FoundDetails,
  isSearched,
  sourceFor,
} from "@/features/lookup/shared/lookup";
import { api, ApiError, apiFile, messageOf } from "@/ui/api";
import { isPictureType, PICTURE_TYPE_ERROR, pictureIn } from "@/ui/picture";
import { Button, CancelButton, CardChoice, Confirm, Dialog, Field, Message } from "@/ui/controls";
import { useEntered } from "@/ui/entered";
import { rescueFocus } from "@/ui/rescue-focus";
import { useCreate } from "@/ui/use-create";
import { useDraft } from "@/ui/use-draft";
import {
  clear,
  clearSpecial,
  type Fact,
  type Facts,
  fillArticle,
  fillDetails,
  type Filled,
  fillFrom,
  fillSpecial,
  NO_FACTS,
  typedOver,
} from "../shared/fill";
import type { Book } from "../shared/library";
import type { CoverCrop } from "../shared/cover-crop";
import { factsFrom, hasPage, type Medium, MEDIUM_OPTIONS, wordsFor } from "../shared/media";
import { cleanAddress } from "../shared/address";
import { ArticleLink } from "./article-link";
import type { PickedBook } from "./book-picker";
import { BookSearch } from "./book-search";
import { CoverChoices } from "./cover-choices";
import { CoverFrame, FoundCover, foundPicture, noteCoverMissed, saveCover } from "./cover";
import { CropCover } from "./crop-cover";
import { CoverTools } from "./cover-tools";
import { FactFields } from "./fact-fields";
import { EditionFields, editionValues, type EditionValues, NO_EDITION } from "./edition-fields";
import { NO_READING, ReadingFields, readingValues } from "./reading-fields";
import { TagChips, withTags } from "./tags";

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
  /** The address of an article or a talk. */
  url: "",
  /** The address of the page that filled in some of this. */
  page: null as string | null,
  /** The name under which the server offers that page's picture. */
  picture: null as string | null,
  /** The reader chose to add the book without that cover. */
  coverLeftOut: false,
};

/** Fields the form shows without More details. */
const IN_VIEW = ["title", "author", "description"];
const number = (value: string) => (value.trim() ? Number(value) : null);

interface AddBookProps {
  open: boolean;
  onClose: () => void;
  /** A link to add as an article. Its form keeps its words apart from the ordinary one. */
  link?: string;
  /** Go on where the reader is with the new work. Without this, its page opens. */
  onAdded?: (book: PickedBook) => void;
}

export function AddBook({ open, onClose, link, onAdded }: AddBookProps) {
  const { settings } = useSettings();
  return (
    <Dialog title="Add to library" open={open} onClose={onClose} wide={settings.bookSearch}>
      <AddBookForm onClose={onClose} search={settings.bookSearch} link={link} onAdded={onAdded} />
    </Dialog>
  );
}

interface AddBookFormProps {
  onClose: () => void;
  search: boolean;
  link?: string;
  onAdded?: AddBookProps["onAdded"];
}

function AddBookForm({ onClose, search, link, onAdded }: AddBookFormProps) {
  const draftKey = link ? `book:new:${link}` : "book:new";
  const create = useCreate(draftKey);
  const router = useRouter();
  const [empty] = useState(() => (link ? { ...NEW_BOOK, medium: "article" as Medium, url: link } : NEW_BOOK));
  const draft = useDraft(draftKey, empty);
  const {
    medium,
    special,
    facts,
    tags,
    tag,
    contents,
    lookupKey,
    details,
    coverId,
    covers,
    coverLeftOut,
    url,
    page,
    picture,
  } = draft.value;
  const words = wordsFor(medium);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  /** The reader asked again for the details of this result. */
  const [isAgain, setIsAgain] = useState(false);
  /** The reader's own picture. The browser cannot keep it with the typed words, so leaving the form lets it go. */
  const [ownCover, setOwnCover] = useState<File | null>(null);
  /** The page of an article or a talk is being read. */
  const [isReading, setIsReading] = useState(false);
  /** Rises when that page is no longer wanted, which starts the link form afresh. */
  const [linkTurn, setLinkTurn] = useState(0);
  /** The picture that page names, for as long as the reader has not chosen another. */
  const pagePicture = useRef<Promise<File | null> | null>(null);
  const [isFromPage, setIsFromPage] = useState(false);
  /** The cover now, for a page that was asked for before the reader chose one. */
  const cover = useRef({ ownCover, isFromPage });
  useEffect(() => {
    cover.current = { ownCover, isFromPage };
  });
  const [isOpen, setOpen] = useState(true);
  const [coverError, setCoverError] = useState<string | null>(null);
  const [replacing, setReplacing] = useState<{ found: Found; isbn: string | null } | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);
  /** A crop belongs to one picture. Another picture leaves it behind. */
  const [cropped, setCropped] = useState<{ of: string; crop: CoverCrop } | null>(null);
  const [cropping, setCropping] = useState<"new" | "again" | null>(null);
  const uploadCover = useRef<HTMLButtonElement>(null);
  /** Keep a picture for the work, or let go of it. */
  const keepCover = (file: File | null, problem: string | null = null) => {
    // The save already took the picture that is shown.
    if (busy) return;
    const isUsable = !file || isPictureType(file);
    setCoverError(problem ?? (isUsable ? null : PICTURE_TYPE_ERROR));
    if (problem || !isUsable) return;
    pagePicture.current = null;
    draft.set({ picture: null, coverLeftOut: coverLeftOut || (isFromPage && !file) });
    setIsFromPage(false);
    setOwnCover(file);
    setPreview(file && URL.createObjectURL(file));
    setSaid(file ? `Cover added. It’ll be saved when you add the ${words.noun}.` : "Cover removed.");
    setCropping(file && "new");
  };
  useEntered({ dirty: draft.dirty || ownCover !== null, discard: draft.clear, busy });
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

  const askForPicture = useRef<(id: string) => void>(() => {});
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
        setSaid(more.partial ? "Some details couldn’t be loaded." : "Details added.");
        // Trying again brings no cover back that the reader changed or took off.
        if (!more.picture || cover.current.ownCover || latest.current.value.coverLeftOut) return;
        latest.current.set({ picture: more.picture });
        askForPicture.current(more.picture);
      },
      () => {
        if (controller.signal.aborted) return;
        latest.current.set({ details: "failed" });
        setSaid("Couldn’t load the description and other details.");
      },
    );
    return () => controller.abort();
  }, [waiting, lookupKey]);

  const fill = (found: Found, isbn: string | null) => {
    setIsAgain(false);
    letGoOfPicture();
    if (isReading) {
      setIsReading(false);
      setLinkTurn(linkTurn + 1);
    }
    draft.set({
      ...fillFrom(draft.value, found, isbn),
      ...clearSpecial(draft.value),
      covers: [],
      lookupKey: found.key,
      details: "waiting",
      coverId: found.coverId,
      coverLeftOut: false,
      picture: null,
      // The address of another page is not one of this result.
      page: null,
      ...(url === page && { url: "" }),
    });
    setSaid(`Filled in the details for ${found.title}. Check them, then choose Add ${words.noun}.`);
    // After the confirmation closes, the browser returns focus to the result. Title takes it after that.
    requestAnimationFrame(() => {
      titleField.current?.focus({ preventScroll: true });
      // Bring everything that was filled in into view, not only the title.
      form.current?.scrollIntoView({ block: "start" });
    });
  };
  const letGoOfPicture = () => {
    pagePicture.current = null;
    setCoverError(null);
    if (!cover.current.isFromPage) return;
    setCropping(null);
    setIsFromPage(false);
    setOwnCover(null);
    setPreview(null);
  };
  const loadPicture = (id: string) => {
    const wanted = apiFile("GET", `/lookup/article/pictures/${id}`).then(
      (blob) => new File([blob], "cover", { type: blob.type }),
      () => null,
    );
    pagePicture.current = wanted;
    void wanted.then((file) => {
      // The reader brought a cover, asked about another link or left meanwhile.
      if (pagePicture.current !== wanted) return;
      if (!file) {
        pagePicture.current = null;
        latest.current.set({ picture: null });
        // The words and the way to add another stand together.
        setOpen(true);
        return setCoverError("Couldn’t load that cover. You can add your own.");
      }
      setIsFromPage(true);
      setOwnCover(file);
      setPreview(URL.createObjectURL(file));
      setSaid("Cover added.");
    });
  };
  useEffect(() => {
    askForPicture.current = loadPicture;
  });
  const fillFromPage = (found: FoundArticle) => {
    letGoOfPicture();
    const isOwn = cover.current.ownCover !== null && !cover.current.isFromPage;
    draft.set((now) => ({
      ...fillArticle(now, found),
      ...fillSpecial({ ...now, ...clearSpecial(now) }, now.medium, found.details),
      lookupKey: null,
      details: "none",
      url: found.url,
      page: found.url,
      picture: isOwn ? null : found.picture,
    }));
    setSaid(`Filled in the details for ${found.title}. Check them, then choose Add ${words.noun}.`);
    // Whoever went on typing in the form stays where they are.
    if (!form.current?.contains(document.activeElement))
      requestAnimationFrame(() => titleField.current?.focus());
    if (found.picture && !isOwn) loadPicture(found.picture);
  };
  // The words of a form that was closed come back by themselves. The picture has to be asked for again.
  const restoredPicture = useRef(picture);
  useEffect(() => {
    if (restoredPicture.current) loadPicture(restoredPicture.current);
    return () => void (pagePicture.current = null);
  }, []);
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
  const switchTo = (next: Medium) => {
    letGoOfPicture();
    // The link form goes away and stops its request.
    setIsReading(false);
    set((now) =>
      now.lookupKey === null && now.page === null
        ? { medium: next }
        : {
            ...clear(now),
            ...clearSpecial(now),
            medium: next,
            covers: [],
            lookupKey: null,
            page: null,
            picture: null,
            details: "none",
            coverId: null,
            coverLeftOut: false,
          },
    );
  };
  const retitle = (title: string) => {
    if (busy) return;
    const isOther = lookupKey !== null && (replaced.current || !title.trim());
    replaced.current = false;
    if (!isOther) return setFact("title", title);
    letGoOfPicture();
    set((now) => {
      const rest = clear(now);
      return {
        ...rest,
        ...clearSpecial(now),
        covers: [],
        facts: { ...rest.facts, title },
        picture: null,
        lookupKey: null,
        details: "none",
        coverId: null,
        coverLeftOut: false,
      };
    });
  };
  /** The cover of the search result, unless the reader left it out. */
  const foundCover = coverLeftOut ? null : coverId;
  const source = preview ?? (foundCover === null ? null : foundPicture(foundCover));
  const pictured = typeof source === "string" ? source : (source?.name ?? "");
  const crop = cropped?.of === pictured ? cropped.crop : null;
  const has = [
    (preview || foundCover !== null) && "cover",
    facts.description && "description",
    tags.length > 0 && (tags.length === 1 ? "1 tag" : `${tags.length} tags`),
    Object.entries(facts).some(([name, value]) => !IN_VIEW.includes(name) && value.trim()) && "other details",
  ].filter(Boolean);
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
      // Taken now, because closing the form lets go of it.
      const pending = ownCover ? null : pagePicture.current;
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
        tags: withTags(tags, tag),
        edition: editionValues(edition),
        lookupKey,
        ...(hasPage(medium) && { url }),
      });
      // The book is kept either way. Its page says when the cover could not come with it.
      const missed = () => noteCoverMissed(book.id);
      const late = await pending;
      // With another address, that picture is no longer the one of this page.
      const isSamePage = page === null ? lookupKey !== null : cleanAddress(url) === cleanAddress(page);
      if (ownCover)
        await saveCover(book.id, ownCover, { fromPage: isFromPage && isSamePage, crop }).catch(missed);
      else if (late) await saveCover(book.id, late, { fromPage: isSamePage }).catch(missed);
      else if (pending) missed();
      else if (foundCover !== null) {
        await api("POST", `/books/${book.id}/cover/lookup`, {
          coverId: foundCover,
          ...(crop && { crop }),
        }).catch(missed);
      }
      draft.clear();
      if (onAdded) {
        onAdded({ id: book.id, title: book.title, author: book.author, medium: book.medium });
        onClose();
      } else router.push(`/library/${book.id}`);
    } catch (reason) {
      setError(messageOf(reason));
      // What the app refuses may be a field that is out of sight.
      if (reason instanceof ApiError && reason.status === 400) setOpen(true);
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
        <CardChoice
          legend="What are you adding?"
          name="medium"
          value={medium}
          options={MEDIUM_OPTIONS.map((option) => ({ ...option, icon: option.value }))}
          disabled={busy}
          onChange={switchTo}
        />
      </div>
      {isSearched(medium) &&
        (search ? (
          // A new medium is a new search.
          <BookSearch key={medium} medium={medium} chosen={lookupKey} onChoose={choose} />
        ) : (
          !hasPage(medium) && (
            <p className="small quiet">
              Online search is off. Turn it on in <Link href="/settings#book-search">Settings</Link>.
            </p>
          )
        ))}
      {hasPage(medium) && (
        // Another medium stops a page that is still being read.
        <ArticleLink
          key={`${medium}${linkTurn}`}
          medium={medium}
          value={url}
          canAsk={search}
          disabled={busy}
          onChange={(next) => set({ url: next })}
          onFound={fillFromPage}
          onBusy={setIsReading}
        />
      )}
      <form
        ref={form}
        className="stack add-book"
        aria-label={`${words.label} details`}
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy && !waiting && !isReading) void save();
        }}
      >
        {draft.restored && <Message>We kept what you typed earlier. It isn’t saved yet.</Message>}
        <p className="visually-hidden" role="status">
          {said}
        </p>
        {lookupKey && isSearched(medium) && (
          <div className="row found-chosen">
            {preview ? (
              <CoverFrame has url={preview} crop={crop} size="tiny" medium={medium} />
            ) : (
              <FoundCover coverId={foundCover} size="tiny" medium={medium} crop={crop} />
            )}
            <div className="grow stack-tight small">
              <p>
                {waiting
                  ? "Getting more details…"
                  : details === "failed"
                    ? "Couldn’t load the description and other details."
                    : details === "partial"
                      ? "Some details couldn’t be loaded."
                      : `Details from ${sourceFor(medium).name}. ${
                          medium === "book"
                            ? "Check that the edition matches yours."
                            : "Check that it’s the right one."
                        }`}
              </p>
              {medium === "book" && coverId === null && <p>No cover found.</p>}
            </div>
            {(details === "failed" || details === "partial" || (isAgain && waiting)) && (
              // It stays while it works, so focus stays on it.
              <Button
                kind="quiet"
                busy={waiting}
                onClick={() => {
                  setIsAgain(true);
                  setSaid("Getting more details…");
                  set({ details: "waiting" });
                }}
              >
                Try again
              </Button>
            )}
            {coverId !== null && !ownCover && (
              // One button in one place, so focus stays on it when it changes.
              <Button kind="quiet" onClick={() => set({ coverLeftOut: !coverLeftOut })}>
                {coverLeftOut ? "Use the cover" : "Don’t use the cover"}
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
          <FactFields
            only="main"
            medium={medium}
            value={special}
            onChange={(change) => set((now) => ({ special: { ...now.special, ...change } }))}
          />
        </div>
        <ReadingFields only="status" medium={medium} value={draft.value} onChange={set} />
        <details
          className="add-more"
          open={isOpen}
          onToggle={(event) => {
            if (event.target === event.currentTarget) setOpen(event.currentTarget.open);
          }}
          // The browser cannot point at a field it is asked to correct while the field is out of sight.
          onInvalidCapture={(event) => void (event.currentTarget.open = true)}
        >
          <summary>
            More details
            {/* A chosen result fills these in out of sight, and they are saved with the rest. */}
            {!isOpen && has.length > 0 && <span className="small quiet"> Filled in: {has.join(", ")}</span>}
          </summary>
          <div className="stack">
            <Field
              label="What it’s about"
              hint={`Its world is based on this, so mention places and objects. You’ll see it when you ${medium === "article" ? "start or finish" : "add"} it.`}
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
            <ReadingFields only="rest" medium={medium} value={draft.value} onChange={set} />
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
                  file ? null : "There’s no picture on your clipboard. Copy one and try again.",
                );
              }}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                const file = pictureIn(event.dataTransfer);
                event.preventDefault();
                keepCover(
                  file ?? ownCover,
                  file ? null : "That isn’t a picture. Try a PNG, JPEG or WebP file.",
                );
              }}
            >
              {/* Always the picture that is saved with the work. */}
              <div className="cover-now">
                {preview ? (
                  <CoverFrame
                    has
                    url={preview}
                    alt="The cover you chose"
                    crop={crop}
                    size="small"
                    medium={medium}
                  />
                ) : (
                  <FoundCover coverId={foundCover} size="small" medium={medium} crop={crop} />
                )}
                {source && (
                  <Button
                    kind="quiet"
                    icon="crop"
                    busy={busy || (isReading && isFromPage)}
                    onClick={() => setCropping("again")}
                  >
                    Crop
                  </Button>
                )}
              </div>
              <div className="stack-tight">
                <CoverChoices
                  // One cover that is already chosen leaves nothing to choose.
                  covers={!ownCover && covers.length === 1 && covers[0] === foundCover ? [] : covers}
                  chosen={ownCover ? null : foundCover}
                  busy={busy}
                  onChoose={(next) => {
                    // The newest choice wins, also over a picture the reader brought.
                    keepCover(null);
                    set({ coverId: next, coverLeftOut: false });
                    setSaid(`Cover added. It’ll be saved when you add the ${words.noun}.`);
                    rescueFocus(() => uploadCover.current);
                  }}
                />
                <CoverTools
                  subject={{ title: facts.title, creator: facts.author, year: facts.firstYear, medium }}
                  busy={busy}
                  uploadRef={uploadCover}
                  onPicture={(file) => keepCover(file)}
                  onProblem={(text) => keepCover(ownCover, text)}
                />
                {coverError && (
                  <p className="field-error" role="alert">
                    {coverError}
                  </p>
                )}
                {ownCover && (
                  <div>
                    <Button
                      kind="quiet"
                      onClick={() => {
                        keepCover(null);
                        uploadCover.current?.focus();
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
            <h3>{medium === "book" ? "Series and edition" : "Series and details"}</h3>
            <div className="grid">
              {line("genre", "Genre")}
              {line("series", "Series")}
              {line("seriesPlace", "Number in the series", {
                inputMode: "decimal",
                pattern: "[0-9]{1,3}([.][0-9]{1,2})?",
                title: "Enter a number, like 2 or 2.5.",
              })}
              {line("firstYear", words.firstYear, {
                inputMode: "numeric",
                pattern: "[0-9]{1,4}",
                title: "Enter a year, like 1969.",
              })}
              <FactFields
                only="more"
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
        <p className="small quiet">You only need a title. Add the rest whenever you like.</p>
        {error && <Message tone="bad">{error}</Message>}
        <div className="row">
          <Button type="submit" kind="primary" busy={busy || waiting || isReading}>
            Add {words.noun}
          </Button>
          <CancelButton busy={busy} />
        </div>
      </form>
      {source && (
        <CropCover
          // Another picture is another crop.
          key={pictured}
          open={cropping !== null}
          isNew={cropping === "new"}
          source={source}
          medium={medium}
          crop={crop}
          onClose={() => setCropping(null)}
          onCrop={(next) => setCropped({ of: pictured, crop: next })}
          onDone={() => setSaid(`Cover cropped. It’ll be saved when you add the ${words.noun}.`)}
        />
      )}
      <Confirm
        title={`Replace what you typed with the details of ${replacing?.found.title ?? ""}?`}
        open={replacing !== null}
        action="Replace"
        tone="primary"
        cancel="Keep what I typed"
        onClose={() => setReplacing(null)}
        onConfirm={() => replacing && fill(replacing.found, replacing.isbn)}
      >
        <p>The title and {words.creator.toLowerCase()} will be replaced. The rest of what you typed stays.</p>
      </Confirm>
    </div>
  );
}
