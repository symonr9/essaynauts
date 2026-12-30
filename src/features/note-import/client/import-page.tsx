"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useIsCovered, usePageSearch } from "@/ui/page-address";
import { type RefObject, useEffect, useMemo, useRef, useState } from "react";
import { iconFor } from "@/app/shell/destinations";
import { type AnswerSettings, canAnswer, modelLabel, providerLabel } from "@/features/answers/shared/answers";
import { PageHeader } from "@/features/help/client/page-header";
import { AddBook } from "@/features/library/client/add-book";
import { BookPicker, type PickedBook } from "@/features/library/client/book-picker";
import { kindName } from "@/features/library/shared/media";
import { api, ApiError, messageOf } from "@/ui/api";
import { Button, Field, Message, Notice } from "@/ui/controls";
import { rescueFocus } from "@/ui/rescue-focus";
import { Loaded } from "@/ui/loaded";
import { type Resource, useResource } from "@/ui/use-resource";
import { type AddInput, MOST_PASTED, type Proposal } from "../shared/import";
import {
  divide,
  headOf,
  isDated,
  isFromMany,
  MOST_LETTERS,
  MOST_SOURCES,
  nameFrom,
  type PastedSource,
  type SavedSources,
  type SavedReview as WaitingReview,
  type SourceName,
} from "../shared/sources";
import { questionsAbout, settleSources, unmarkedIn, withShows } from "../shared/source-questions";
import { Questions } from "./questions";
import type { Asked } from "../shared/questions";
import { about, EditSources, lineCount, nameOf } from "./edit-sources";
import { markedText } from "./pasted";
import { InProgress } from "./in-progress";
import { forgetReview, openReview, type Review, SavedReview } from "./saved-review";
import { SourceRun } from "./source-run";
import { holdDraft, type PasteBox, saveLater, usePasteDraft } from "./use-paste-draft";

interface Added {
  ids: string[];
  /** The name of the source, or null for a paste of its own. */
  from: string | null;
  /** A paste of its own is reviewed to its end. */
  isDone: boolean;
  /** The book that was chosen for the paste. */
  book: PickedBook | null;
}
const count = (total: number) => `${total} ${total === 1 ? "note" : "notes"}`;

const HOME = "/import/notes";
const SOURCES = `${HOME}?view=sources`;
const reviewUrl = (id: string) => `${HOME}?review=${id}`;

/** Paste notes, check what they became, and add them. A review is saved, so it can wait under Continue your import. */
export function NoteImportPage() {
  const draft = usePasteDraft();
  const { text, book, sources } = draft.value;
  const answers = useResource<AnswerSettings>("/answers");
  const settings = answers.data;
  const saved = useResource<SavedSources>("/note-import/sources");
  const run = useRun(saved);
  const router = useRouter();
  // The address says what is open, so Back and a reload lead to the same place.
  const search = usePageSearch().toString();
  /** Where this page is going. The router says so a moment later, and what is on the page must fit until then. */
  const [target, setTarget] = useState<string | null>(null);
  if (target === search) setTarget(null);
  const address = new URLSearchParams(target ?? search);
  const wanted = address.get("review");
  const isList = address.get("view") === "sources";
  const [review, setReview] = useState<Review | null>(null);
  // Reading it again on return shows what was saved or added since.
  if (review && review.id !== wanted) setReview(null);
  const [namesProblem, setNamesProblem] = useState<string | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [openProblem, setOpenProblem] = useState<string | null>(null);
  const kept = saved.data?.sources ?? [];
  const [added, setAdded] = useState<Added | null>(null);
  /** The review of the last paste, and the book that was chosen for it. */
  const last = useRef<{ id: string; book: PickedBook | null } | null>(null);
  const bookFor = (id: string) => (last.current?.id === id ? last.current.book : null);
  /** The reader said that the text is from one work. */
  const isOne = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  /** An answer can arrive after the reader went to another page, whose address is not this one's to change. */
  const isHere = useRef(false);
  useEffect(() => {
    isHere.current = true;
    // The reader chose another address, so this page no longer leads.
    const moved = () => setTarget(null);
    window.addEventListener("popstate", moved);
    return () => {
      isHere.current = false;
      window.removeEventListener("popstate", moved);
    };
  }, []);
  /** With a window over this page the address is the window's. The change waits until it closes. */
  const isCovered = useIsCovered();
  const covered = useRef(isCovered);
  const waiting = useRef<(() => void) | null>(null);
  useEffect(() => {
    covered.current = isCovered;
    if (isCovered) return;
    waiting.current?.();
    waiting.current = null;
  }, [isCovered]);
  const go = (url: string, isReplaced = false) => {
    if (!isHere.current) return;
    if (covered.current) return void (waiting.current = () => go(url, isReplaced));
    setTarget(url.split("?")[1] ?? "");
    window.history[isReplaced ? "replaceState" : "pushState"](null, "", url);
  };
  const opened = review?.id === wanted ? review : null;
  /** A paste of its own that is not sorted yet. */
  const unsorted = saved.data?.reviews.find(({ id, state }) => id === wanted && state !== "sorted");
  const at = kept.findIndex(({ id }) => id === wanted);
  const source = kept[at];
  /** The next one down the list. After the last, the first that was passed over. */
  const next = [...kept.slice(at + 1), ...kept.slice(0, Math.max(at, 0))].find(
    ({ state }) => state === "sorted",
  );
  const stage = wanted
    ? opened
      ? "review"
      : unsorted
        ? "sorting"
        : "opening"
    : added?.isDone
      ? "done"
      : isList && (kept.length || !saved.data)
        ? "sources"
        : sources
          ? "names"
          : "paste";
  const shown = `${stage} ${wanted} ${opened?.turn}`;
  const before = useRef(shown);
  useEffect(() => {
    // The button that led here is gone. The heading is always in view, so focus alone would not scroll up.
    if (before.current !== shown && saved.data) {
      heading.current?.focus();
      window.scrollTo(0, 0);
    }
    before.current = shown;
  }, [shown, saved.data]);
  const title = {
    paste: "Import notes",
    names: "Check your sources",
    sources: "Your sources",
    opening: "Import notes",
    sorting: "Import notes",
    review: source ? nameOf(source) : "Review your notes",
    done: `${count(added?.ids.length ?? 0)} added`,
  }[stage];
  /** Read a review, and only then show it. */
  const open = async (id: string, isReplaced = false) => {
    setOpening(id);
    setOpenProblem(null);
    try {
      const read = await openReview(id);
      setReview(read);
      if (read.isLost) {
        setOpenProblem("You continued this review in another tab, so your last changes here weren’t saved.");
      }
      if (wanted !== id) go(reviewUrl(id), isReplaced);
      return true;
    } catch (reason) {
      setOpenProblem(messageOf(reason));
      // Nothing can be shown at this address.
      if (wanted === id) go(HOME, true);
      void saved.reload();
      return false;
    } finally {
      setOpening(null);
    }
  };
  // The reader came by the address itself, such as after a reload or with the browser's Back.
  const byAddress = useRef(open);
  useEffect(() => {
    byAddress.current = open;
  });
  const isMissing =
    wanted !== null && !opened && opening === null && !unsorted && (!!saved.data || !!saved.error);
  useEffect(() => {
    if (isMissing) void byAddress.current(wanted!);
  }, [isMissing, wanted]);
  const leave = () => {
    go(source ? SOURCES : HOME);
    void saved.reload();
  };
  const add = async (input: AddInput) => {
    const id = wanted!;
    await api("POST", "/note-import", input);
    // Whatever happens next, also when the reader has left meanwhile, these are added.
    forgetReview(id);
    const isLast = input.isLast !== false;
    const usedBook = bookFor(id);
    if (!isHere.current) return;
    // The rest is read again, because its works can be in the library by now.
    if (!isLast) await open(id);
    else if (!source || !next || !(await open(next.id, true))) {
      setReview(null);
      go(source ? SOURCES : HOME, true);
    }
    setAdded({
      ids: input.notes.map((note) => note.id),
      from: source ? nameOf(source) : null,
      isDone: isLast && !source,
      book: usedBook,
    });
    void saved.reload();
  };
  const drop = async (path: string) => {
    setOpenProblem(null);
    await run.act("DELETE", path);
  };
  /** Nothing waits in the box. Before it is read, nobody can tell. */
  const isBoxFree = draft.stored.data !== undefined && !text.trim();
  /** Put a paste back into the box, and only then let go of the other copy. */
  const giveBack = async (id: string, change: { text: string; book?: PickedBook | null }) => {
    if (!(await draft.save(change))) return;
    go(HOME, true);
    await drop(`/note-import/sources/${id}`);
  };
  const isBox = stage === "paste" || stage === "names";
  const runProblem = openProblem ?? run.error ?? (isBox ? null : draft.problem) ?? saved.error;
  return (
    <>
      <PageHeader
        title={title}
        icon={iconFor("/notes")}
        help="noteImport"
        back="/notes"
        headingRef={heading}
      />
      <div className="stack-tight import-news">
        {stage !== "done" && <AddedNotes added={added} focus={() => heading.current} />}
        {/* A run goes on during a review, so its news shows in both places. */}
        {runProblem && <Message tone="bad">{runProblem}</Message>}
        <div role="status">
          {run.isLimited && (
            <p className="message" data-tone="warn">
              You’ve reached a limit with your AI provider. Sorting will continue in about a minute.
            </p>
          )}
        </div>
      </div>
      {stage === "review" ? (
        <SavedReview
          key={`${opened!.id} ${opened!.turn}`}
          review={opened!}
          place={source ? `Source ${at + 1} of ${kept.length}` : null}
          hasNext={source !== undefined && next !== undefined}
          onSaved={(proposal) => setReview((now) => (now?.id === opened!.id ? { ...now, proposal } : now))}
          onReopen={() => void open(opened!.id)}
          onLeave={leave}
          onAsked={() => heading.current?.focus()}
          onText={
            // Text that waits in the box, or Notes that are added already, would be lost or come twice.
            opened!.text && !opened!.added && isBoxFree
              ? () => {
                  const { id, text: pasted } = opened!;
                  forgetReview(id);
                  void giveBack(id, { text: pasted, book: bookFor(id) });
                }
              : null
          }
          onAdd={add}
        />
      ) : stage === "sorting" ? (
        <Unsorted
          review={unsorted!}
          isStuck={unsorted!.state === "paused" && runProblem !== null}
          reader={settings && canAnswer(settings) ? providerLabel(settings.provider) : null}
          onStop={() => void run.act("POST", `/note-import/sources/${wanted}/stop`)}
          onSort={(isPlain) => void run.act("POST", `/note-import/sources/${wanted}/sort`, { isPlain })}
          onLeave={leave}
          onText={
            !isBoxFree
              ? null
              : async () => {
                  const { text: pasted } = await api<{ text: string }>(
                    "GET",
                    `/note-import/sources/${wanted}/text`,
                  );
                  await giveBack(wanted!, { text: pasted });
                }
          }
        />
      ) : stage === "opening" ? (
        <p role="status">Opening your review…</p>
      ) : stage === "done" ? (
        <Done
          added={added!}
          onAgain={() => {
            setAdded(null);
            // Long notes come in parts, and the next part is usually from the same book.
            draft.set({ book: added!.book });
          }}
        />
      ) : stage === "sources" ? (
        saved.data ? (
          <SourceRun
            sources={kept}
            hasModel={settings !== undefined && canAnswer(settings)}
            isRunning={run.isRunning}
            opening={opening}
            onSort={(isPlain) => {
              setOpenProblem(null);
              void run.act("POST", "/note-import/run", { isPlain });
            }}
            onStop={() => void run.act("DELETE", "/note-import/run")}
            onOpen={(id) => void open(id)}
            onDrop={(id) => {
              forgetReview(id);
              void drop(`/note-import/sources/${id}`);
            }}
            onLeave={() => go(HOME)}
            onFinish={() => {
              setAdded(null);
              for (const { id } of kept) forgetReview(id);
              void drop("/note-import/sources");
            }}
          />
        ) : (
          <Loaded resource={saved} what="your notes">
            {() => null}
          </Loaded>
        )
      ) : stage === "names" && draft.value.asked ? (
        <SourceQuestions
          box={draft}
          asked={draft.value.asked}
          sources={sources!}
          onAsked={() => heading.current?.focus()}
          onLeave={() => void draft.flush().then((isSaved) => isSaved && router.push("/notes"))}
        />
      ) : stage === "names" ? (
        <div className="stack">
          <SavedState box={draft} isQuiet />
          <EditSources
            sources={sources!}
            problem={namesProblem}
            isEdited={draft.value.isEdited}
            onChange={(change) => draft.set((now) => ({ sources: change(now.sources!), isEdited: true }))}
            onBack={() => draft.set({ sources: null, asked: null })}
            onOne={() => {
              isOne.current = true;
              draft.set({ sources: null, asked: null });
            }}
            onSave={async (coming) => {
              // A change on its way would bring the box back once it is emptied.
              if (!(await draft.flush())) return;
              const change = api<SavedSources>("POST", "/note-import/sources", {
                draft: draft.revision(),
                sources: coming.map(
                  ({ text: words, title: name, person, show, medium, kind, url, unmarked }) => ({
                    text: words,
                    title: name,
                    person,
                    show,
                    medium,
                    kind,
                    url,
                    unmarked,
                  }),
                ),
              });
              saved.set(
                await change.catch((reason: unknown) => {
                  if (reason instanceof ApiError && reason.code === "draft_moved") draft.moved();
                  throw reason;
                }),
              );
              // The server has let go of the box as well.
              await draft.readAgain();
              go(SOURCES);
              if (isHere.current) void run.act("POST", "/note-import/run", { isPlain: false });
            }}
          />
        </div>
      ) : !draft.stored.data ? (
        <Loaded resource={{ ...draft.stored, loading: true }} what="your draft">
          {() => null}
        </Loaded>
      ) : (
        <div className="import-home">
          <Paste
            box={draft}
            text={text}
            book={book}
            onBook={(chosen) => draft.set({ book: chosen })}
            onText={(typed) => {
              isOne.current = false;
              draft.set({ text: typed });
            }}
            answers={answers}
            isOne={isOne}
            onSources={(found, problem) => {
              setNamesProblem(problem);
              draft.set({ sources: found, isEdited: false, asked: questionsAbout(found) });
            }}
            onFailed={async () => {
              await draft.readAgain();
              void saved.reload();
            }}
            onSorted={async (id) => {
              if (!isHere.current) return;
              last.current = { id, book };
              // The saved review holds the text now.
              await draft.readAgain();
              setAdded(null);
              await open(id);
              void saved.reload();
            }}
          />
          {saved.data && (
            <InProgress
              saved={saved.data}
              isRunning={run.isRunning}
              opening={opening}
              onOpen={(id) => {
                const { state } = saved.data!.reviews.find((one) => one.id === id)!;
                if (state === "sorted") void open(id);
                else go(reviewUrl(id));
              }}
              onSources={() => go(SOURCES)}
              onDelete={(id) => {
                forgetReview(id);
                void drop(`/note-import/sources/${id}`).then(() => rescueFocus(() => heading.current));
              }}
            />
          )}
        </div>
      )}
    </>
  );
}

interface SourceQuestionsProps {
  box: PasteBox;
  asked: Asked;
  sources: PastedSource[];
  /** The slides are over, and the button that ended them is gone. */
  onAsked: () => void;
  onLeave: () => void;
}
/** What the app wants to know about the sources before the reader checks them. */
function SourceQuestions({ box, asked, sources, onAsked, onLeave }: SourceQuestionsProps) {
  const items = useMemo(
    () =>
      new Map(
        sources.map((source) => [
          source.id,
          {
            text: [nameOf(source), about(source)].filter(Boolean).join(" · "),
            sample: unmarkedIn(source.text),
          },
        ]),
      ),
    [sources],
  );
  return (
    <Questions
      asked={asked}
      items={items}
      done="Check your sources"
      state={<SavedState box={box} />}
      onChange={(change) => box.set((now) => (now.asked ? { asked: change(now.asked) } : {}))}
      onLeave={onLeave}
      onDone={() => {
        box.set((now) =>
          now.asked
            ? {
                sources: settleSources(now.sources!, now.asked),
                asked: null,
                // Going back loses the answers, but not a guess that nobody looked at.
                isEdited: now.asked.questions.some(({ isAnswered }) => isAnswered),
              }
            : {},
        );
        onAsked();
      }}
    />
  );
}

const LOOK_MS = 2000;

/** What the app is sorting. It goes on without this page, so the page only looks how far it is. */
function useRun({ data, set, reload }: Resource<SavedSources>) {
  const [error, setError] = useState<string | null>(null);
  const run = data?.run;
  const has = (state: WaitingReview["state"]) => data?.reviews.some((one) => one.state === state) ?? false;
  const isBusy = (run?.isRunning ?? false) || has("sorting");
  useEffect(() => {
    if (!isBusy) return;
    const timer = setInterval(() => void reload(), LOOK_MS);
    return () => clearInterval(timer);
  }, [isBusy, reload]);
  const act = async (method: "POST" | "DELETE", path: string, body?: object) => {
    setError(null);
    try {
      set(await api<SavedSources>(method, path, body));
    } catch (reason) {
      setError(messageOf(reason));
      await reload();
    }
  };
  const again = useRef(act);
  useEffect(() => {
    again.current = act;
  });
  // The app was closed in the middle of it. The reader asked for this before, so it goes on.
  const isPaused = (run?.isPaused ?? false) || has("paused");
  useEffect(() => {
    if (isPaused) void again.current("POST", "/note-import/resume");
  }, [isPaused]);
  return {
    isRunning: run?.isRunning ?? false,
    isLimited: run?.isLimited ?? false,
    error: error ?? run?.error ?? null,
    act,
  };
}

interface UnsortedProps {
  review: WaitingReview;
  /** It could not be gone on with. */
  isStuck: boolean;
  /** Who reads it, or null without a model. */
  reader: string | null;
  onStop: () => void;
  onSort: (isPlain: boolean) => void;
  onLeave: () => void;
  /** Null when the box holds other words. */
  onText: (() => Promise<void>) | null;
}

/** A paste that is still being sorted after its page was left, or that could not be. */
function Unsorted({ review, isStuck, reader, onStop, onSort, onLeave, onText }: UnsortedProps) {
  const [problem, setProblem] = useState<string | null>(null);
  const isSorting = review.state !== "failed" && !isStuck;
  return (
    <div className="stack import-paste">
      <p>
        <strong>{review.title}</strong>
      </p>
      <p role="status" className="visually-hidden">
        {isSorting && "Sorting your notes…"}
      </p>
      {isSorting ? (
        <Waiting reader={reader ?? "Essaynauts"} what="your notes" />
      ) : (
        <Message tone="bad">{review.error ?? "These notes aren’t sorted yet."}</Message>
      )}
      {problem && <Message tone="bad">{problem}</Message>}
      <div className="row">
        {isSorting ? (
          <Button icon="stop" iconOnly="Stop" onClick={onStop} />
        ) : (
          <>
            {reader && (
              <Button kind="primary" onClick={() => onSort(false)}>
                Sort again
              </Button>
            )}
            {reader ? (
              <Button
                icon="blank-lines"
                iconOnly="Split at blank lines instead"
                onClick={() => onSort(true)}
              />
            ) : (
              <Button kind="primary" onClick={() => onSort(true)}>
                Split at blank lines instead
              </Button>
            )}
            {onText && (
              <Button
                icon="back"
                iconOnly="Back to the text"
                onClick={() => void onText().catch((reason) => setProblem(messageOf(reason)))}
              />
            )}
          </>
        )}
        <Button
          kind="quiet"
          icon={isSorting ? "plus" : "clock"}
          iconOnly={isSorting ? "Import other notes" : "Finish later"}
          onClick={onLeave}
        />
      </div>
    </div>
  );
}

interface PasteProps {
  box: PasteBox;
  answers: Resource<AnswerSettings>;
  isOne: RefObject<boolean>;
  onSources: (sources: PastedSource[], problem: string | null) => void;
  text: string;
  book: PickedBook | null;
  onBook: (book: PickedBook | null) => void;
  onText: (text: string) => void;
  onFailed: () => Promise<void>;
  /** The saved review of what was sorted. */
  onSorted: (id: string) => Promise<void>;
}

function Paste({
  box,
  text,
  book,
  answers,
  isOne,
  onBook,
  onText,
  onSources,
  onFailed,
  onSorted,
}: PasteProps) {
  const settings = answers.data;
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState<AbortController | null>(null);
  /** The paste that the server is having read. */
  const [sorting, setSorting] = useState<string | null>(null);
  const [isAsking, setIsAsking] = useState<"notes" | "names" | null>(null);
  const request = useRef<{ control: AbortController; isSorting: boolean } | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const isHere = useRef(false);
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
      // Sorting goes on without this page. Without anyone to tell, the server keeps the result or the reason.
      if (request.current?.isSorting) request.current.control.abort();
    };
  }, []);
  const hasParts = useMemo(() => divide(text).length > 1, [text]);
  const hasModel = settings !== undefined && canAnswer(settings);
  /** Divide the text and read what each part is from. Without a model, only its first line says that. */
  const findSources = () => void holdDraft(nameSources());
  const nameSources = async () => {
    if (running) return;
    const parts = divide(text);
    if (text.length > MOST_LETTERS || parts.length > MOST_SOURCES) {
      return setError(
        `Paste up to ${MOST_LETTERS.toLocaleString("en")} letters and ${MOST_SOURCES} sources at once.`,
      );
    }
    const control = new AbortController();
    request.current = { control, isSorting: false };
    setRunning(control);
    setError(null);
    const isSaved = await box.flush();
    const base = box.revision();
    /** What the first lines say by themselves. */
    const first = withShows(
      parts.map((words) => ({ ...nameFrom(words), id: crypto.randomUUID(), text: words, isOut: false })),
    );
    let names: SourceName[] = first;
    // The app knows numbered thoughts by itself.
    const open = parts.flatMap((words, index) => (isDated(words) ? [] : [index]));
    let problem: string | null = null;
    const missed = new Set<number>();
    if (hasModel && open.length) {
      setIsAsking("names");
      try {
        const heads = open.map((index) => headOf(parts[index]!));
        const read = await api<{ sources: (SourceName | null)[] }>(
          "POST",
          "/note-import/sources/names",
          { heads },
          control.signal,
        );
        // Where the model found no name, the first line is still a better start than nothing.
        names = first.map((guess, index) => {
          const one = read.sources[open.indexOf(index)];
          if (!one) return guess;
          return one.title || one.show
            ? { ...one, url: one.medium === "article" ? guess.url : null }
            : { ...one, title: guess.title, person: one.person || guess.person };
        });
        read.sources.forEach((one, at) => one ?? missed.add(open[at]!));
        if (missed.size) problem = "AI could only name some of these sources. Fill in the rest.";
      } catch (reason) {
        problem = messageOf(reason);
      }
    }
    setRunning(null);
    setIsAsking(null);
    if (control.signal.aborted) return;
    const found = first.map((one, index) => ({
      ...one,
      ...names[index]!,
      isGuess: missed.has(index),
      isShowGuess: names[index] === one ? one.isShowGuess : undefined,
    }));
    if (isHere.current) onSources(found, problem);
    // The reader finds them on return.
    else if (isSaved)
      await saveLater(base, {
        ...{ text, book, sources: found, isEdited: false, asked: questionsAbout(found) },
      }).catch(() => {});
  };
  const submit = () => form.current?.querySelector<HTMLElement>("[type=submit]");
  const sort = async (isPlain: boolean) => {
    if (running) return;
    if (!text.trim()) return setError("Paste some notes first.");
    const control = new AbortController();
    const chosen = crypto.randomUUID();
    request.current = { control, isSorting: true };
    setRunning(control);
    setIsAsking(isPlain ? null : "notes");
    setError(null);
    try {
      if (!(await box.flush())) return;
      if (control.signal.aborted) return;
      setSorting(isPlain ? null : chosen);
      const { id } = await api<Proposal & { id: string }>(
        "POST",
        "/note-import/sort",
        { id: chosen, text, isPlain, bookId: book?.id ?? null },
        control.signal,
      );
      if (!control.signal.aborted) await onSorted(id);
    } catch (reason) {
      // The server has put the text back into the box, or kept it in the list.
      if (isHere.current) await onFailed();
      if (!control.signal.aborted && isHere.current) {
        // The reader pressed Stop. The text is still in the box.
        if (!(reason instanceof ApiError && reason.code === "answer_stopped")) setError(messageOf(reason));
        // The button that started or could stop this is gone.
        rescueFocus(submit);
      }
    } finally {
      setRunning(null);
      setSorting(null);
      setIsAsking(null);
    }
  };
  return (
    <div className="stack import-paste">
      <Source
        book={book}
        busy={running !== null}
        onChange={(next) => {
          onBook(next);
          setError(null);
        }}
      />
      <form
        ref={form}
        className="stack"
        onSubmit={(event) => {
          event.preventDefault();
          const isMany = isFromMany(text) || (text.length > MOST_PASTED && hasParts);
          if (!book && !isOne.current && isMany) findSources();
          else void sort(!hasModel);
        }}
      >
        <Field
          label="Your notes"
          hint="Paste notes from any app, like Apple Notes or Google Docs. We’ll keep bullets and headings."
          error={error}
        >
          {(control) => (
            <textarea
              {...control}
              rows={14}
              readOnly={running !== null}
              value={text}
              onPaste={(event) => {
                const { clipboardData: copy, currentTarget: box } = event;
                if (running) return;
                const marked = markedText(copy.getData("text/html"), copy.getData("text/plain"));
                if (marked === null) return;
                event.preventDefault();
                // The old command is the only one that leaves Undo working.
                if (document.execCommand("insertText", false, marked)) return;
                box.setRangeText(marked, box.selectionStart, box.selectionEnd, "end");
                onText(box.value);
              }}
              onChange={(event) => {
                onText(event.target.value);
                setError(null);
              }}
            />
          )}
        </Field>
        <SavedState box={box} />
        {!settings && answers.error && (
          <Message tone="bad">
            <p>{answers.error} Couldn’t check your AI settings.</p>
            <div>
              <Button
                onClick={() => {
                  void answers.reload();
                  rescueFocus(submit);
                }}
              >
                Try again
              </Button>
            </div>
          </Message>
        )}
        {settings && (
          <div className="stack-tight" role="group" aria-label="How to sort">
            <p>
              AI: <strong>{hasModel ? modelLabel(settings) : "Off"}</strong>
              <span className="small quiet">
                {" · "}
                {hasModel
                  ? `${providerLabel(settings.provider)} will read your notes and suggest quotes, thoughts, sources and tags.`
                  : "We’ll start a new note at each blank line. Turn on AI for better results."}
              </span>
            </p>
            <div className="row">
              <Link className="button" href="/settings#note-import">
                Review import settings
              </Link>
              <Link className="button" data-kind="quiet" href="/settings#ai-summaries">
                {hasModel ? "Change AI settings" : "Turn on AI"}
              </Link>
            </div>
          </div>
        )}
        <div className="row">
          <Button type="submit" kind="primary" busy={running !== null || !settings}>
            {running ? "Sorting…" : "Sort my notes"}
          </Button>
          {running && (
            <Button
              icon="stop"
              iconOnly="Stop"
              onClick={() => {
                // The server answers once it has stopped, and until then the paste would come back as another one.
                if (sorting)
                  void api("POST", `/note-import/sources/${sorting}/stop`).catch(() => running.abort());
                else running.abort();
                rescueFocus(submit);
              }}
            />
          )}
          {!running && !book && hasParts && (
            <Button
              icon="split"
              iconOnly="Split by source"
              onClick={() => {
                findSources();
                rescueFocus(submit);
              }}
            />
          )}
          {error && hasModel && text.trim() && !running && (
            <Button
              icon="blank-lines"
              iconOnly="Split at blank lines instead"
              onClick={() => {
                void sort(true);
                rescueFocus(submit);
              }}
            />
          )}
        </div>
        <p role="status" className="visually-hidden">
          {isAsking &&
            (isAsking === "names"
              ? "Finding out where your notes are from…"
              : "Reading your notes. This can take a few minutes. You can leave this page.")}
        </p>
        {isAsking && (
          <Waiting
            reader={providerLabel(settings!.provider)}
            what={
              isAsking === "names"
                ? "what your notes are from"
                : lineCount(text.split("\n").filter((line) => line.trim()).length)
            }
          />
        )}
      </form>
    </div>
  );
}

/** Whether the text in the box would be there tomorrow. */
function SavedState({ box, isQuiet = false }: { box: PasteBox; isQuiet?: boolean }) {
  const { value, dirty, problem, isMoved } = box;
  if (isMoved) {
    return (
      <Message tone="bad">
        <p>You changed this import in another tab. Which one do you want to keep?</p>
        <div className="row">
          <Button onClick={() => void box.keepMine()}>Keep this one</Button>
          <Button onClick={() => void box.readAgain()}>Use the other one</Button>
        </div>
      </Message>
    );
  }
  if (problem) {
    return (
      <Message tone="bad">
        <p>{problem} This text isn’t saved yet.</p>
        <div>
          <Button onClick={() => void box.flush()}>Save again</Button>
        </div>
      </Message>
    );
  }
  return value.text && !isQuiet ? (
    <p className="small quiet">{dirty ? "Saving…" : "Your draft is saved."}</p>
  ) : null;
}

const WAIT_MS = 1000;
const LONG_S = 60;

/** Shows that the model still works. It reports no progress, so this shows the time and claims no more. */
function Waiting({ reader, what }: { reader: string; what: string }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), WAIT_MS);
    return () => clearInterval(timer);
  }, []);
  return (
    // The status line above says this once. A clock that is read out every second would only disturb.
    <div className="panel import-waiting" aria-hidden="true">
      <span className="working" />
      <div>
        <p>
          <strong>
            {reader} is reading {what}…
          </strong>{" "}
          <span className="import-clock">
            {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
          </span>
        </p>
        <p className="small quiet">
          {seconds < LONG_S
            ? "This can take a few minutes. You can leave this page and come back."
            : "Still working. You can leave this page, or stop and try fewer notes."}
        </p>
      </div>
    </div>
  );
}

/** Say what the notes are from before they are sorted. Its windows hold forms, so they stay outside the paste form. */
function Source({
  book,
  busy,
  onChange,
}: {
  book: PickedBook | null;
  busy: boolean;
  onChange: (book: PickedBook | null) => void;
}) {
  const [open, setOpen] = useState<"pick" | "add" | null>(null);
  const group = useRef<HTMLDivElement>(null);
  return (
    <div ref={group} role="group" aria-labelledby="import-source" className="import-book">
      <strong id="import-source">Book (optional)</strong>
      <p role="status" className={book ? undefined : "small quiet"}>
        {book ? (
          <>
            {book.title}
            <span className="small quiet">
              {book.author && ` · ${book.author}`}
              {book.medium !== "book" && ` · ${kindName(book.medium, book.form ?? null)}`}
            </span>
          </>
        ) : (
          "Choose one if all your notes are from it."
        )}
      </p>
      <div className="row">
        <Button
          icon="library"
          iconOnly={book ? "Choose another" : "Choose from your library"}
          busy={busy}
          onClick={() => setOpen("pick")}
        />
        <Button icon="plus" iconOnly="Add a new book" busy={busy} onClick={() => setOpen("add")} />
        {book && (
          <Button
            icon="close"
            iconOnly="Remove"
            busy={busy}
            onClick={() => {
              onChange(null);
              rescueFocus(() => group.current?.querySelector<HTMLElement>("button"));
            }}
          />
        )}
      </div>
      <BookPicker
        title="What are these notes from?"
        open={open === "pick"}
        single
        picked={book ? [book] : []}
        onClose={() => setOpen(null)}
        onPick={([picked]) => onChange(picked!)}
      />
      <AddBook open={open === "add"} onClose={() => setOpen(null)} onAdded={onChange} />
    </div>
  );
}

/** What was just added, with the way back. It is there from the start, so that screen readers announce each text. */
function AddedNotes({ added, focus }: { added: Added | null; focus: () => HTMLElement | null }) {
  const [result, setResult] = useState<{ of: Added; text: string; isUndone: boolean } | null>(null);
  const now = result?.of === added ? result : null;
  const undo = async (of: Added) => {
    try {
      const { moved } = await api<{ moved: number }>("POST", "/note-import/undo", { ids: of.ids });
      rescueFocus(focus);
      const kept = of.ids.length - moved;
      const rest = kept
        ? ` ${count(kept)} stayed, because you changed or moved ${kept === 1 ? "it" : "them"}.`
        : "";
      const text = `${count(moved)} moved to Trash.${rest} New library entries weren’t removed.`;
      setResult({ of, text, isUndone: true });
    } catch (reason) {
      setResult({ of, text: messageOf(reason), isUndone: false });
    }
  };
  const total = added && `${count(added.ids.length)} added.`;
  const said = now?.isUndone
    ? now.text
    : added && !added.isDone && (added.from ? `${added.from}: ${total}` : total);
  return (
    <div className="row">
      <Notice>{said}</Notice>
      {added && !now?.isUndone && (
        <Button
          aria-label={added.from ? `Undo adding ${added.from}` : undefined}
          onClick={() => void undo(added)}
        >
          {added.isDone ? "Undo this import" : "Undo"}
        </Button>
      )}
      {now && !now.isUndone && <Message tone="bad">{now.text}</Message>}
    </div>
  );
}

function Done({ added, onAgain }: { added: Added; onAgain: () => void }) {
  const more = useRef<HTMLAnchorElement>(null);
  return (
    <div className="stack">
      <div className="row">
        <Link ref={more} className="button" data-kind="primary" href="/notes">
          See your notes
        </Link>
        <Button onClick={onAgain}>Import more</Button>
      </div>
      <AddedNotes added={added} focus={() => more.current} />
    </div>
  );
}
