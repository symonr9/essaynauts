"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { QuoteItem } from "@/features/notes/shared/notes";
import {
  type BesideReply,
  MAX_CITED,
  type QuoteSuggestions,
  type SearchStatus,
} from "@/features/search/shared/search";
import { useSettings } from "@/features/settings/client/settings-context";
import { api, messageOf } from "@/ui/api";
import { onChanged } from "@/ui/changes";
import { Button, Message } from "@/ui/controls";
import { afterPress } from "@/ui/press";
import { rescueFocus } from "@/ui/rescue-focus";
import { useResource } from "@/ui/use-resource";
import type { CitationState } from "../shared/citations";
import { wordsIn } from "../shared/document";
import { BesideResults } from "./library-find";
import { SourceCard } from "./source-card";
import type { EssayText } from "./word-tools";

/** How long the writer pauses before anything is looked for. */
const PAUSE_MS = 1500;
const LEAST_WORDS = 8;
/** The search model reads about this much, so a long paragraph counts by its newest words. */
const MOST_TEXT = 900;

/** What was saved a moment ago is read within a few seconds. */
const RETRY_MS = 4000;
const MOST_RETRIES = 3;
/** One failure is ordinary. After this many, the writer should not keep waiting for sources. */
const MANY_FAILURES = 3;
const QUIET_KEYS = new Set(["Control", "Meta", "Alt", "Shift", "Escape", "Tab"]);

/** Each save leaves a few passages to read. More than this means that the library is being read for the first time. */
const MANY = 20;
const isReading = ({ status }: BesideReply) => status.waiting > MANY;

interface ParagraphProps {
  essayId: string;
  text: EssayText;
  citations: CitationState[];
  readOnly: boolean;
  onInsert: (quote: QuoteItem) => void;
  /** Leave the paragraph and look through every Quote. */
  onBrowse: () => void;
}

const SETTINGS = "/settings?search=meaning#answers";
const HIDDEN = "essaynauts-about-writing-sources";
const offer = {
  isHidden() {
    try {
      return localStorage.getItem(HIDDEN) === "yes";
    } catch {
      return false;
    }
  },
  hide(hidden: boolean) {
    try {
      localStorage.setItem(HIDDEN, hidden ? "yes" : "no");
    } catch {
      // The browser refuses storage. It still hides for this visit.
    }
  },
};

/** Whether sources can show as the writer writes, and the choice to have them. */
export function useWritingSources() {
  const { settings, change } = useSettings();
  const { data: status, error, reload } = useResource<SearchStatus>("/search/status");
  /** A choice shows at once and goes back if its save fails. */
  const [pending, setPending] = useState<boolean | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const state = status?.model.state;
  useEffect(() => {
    if (state !== "downloading") return;
    const timer = setInterval(() => void reload(), 3000);
    return () => clearInterval(timer);
  }, [state, reload]);
  const isOn = pending ?? settings.autoSources;
  const choose = async (next: boolean) => {
    setProblem(null);
    setPending(next);
    try {
      await change({ autoSources: next });
    } catch (error) {
      setProblem(messageOf(error));
    }
    setPending(null);
  };
  return { model: status?.model, isKnown: Boolean(status || error), isOn, choose, problem };
}
export type WritingSources = ReturnType<typeof useWritingSources>;

/** What the reader saved that fits the paragraph being written, by itself or when asked. */
export function ForParagraph({
  sources,
  asking,
  ...props
}: ParagraphProps & { sources: WritingSources; asking: ReturnType<typeof useQuotes> }) {
  const { model, isOn, choose, problem } = sources;
  const { readOnly, onInsert } = props;
  const [isHidden, setHidden] = useState(offer.isHidden);
  const find = useRef<HTMLSpanElement>(null);
  const state = model?.state;
  const needsModel = state === "none" || state === "failed";
  const hide = (hidden: boolean) => {
    offer.hide(hidden);
    setHidden(hidden);
  };
  return (
    <section className="stack-tight" aria-labelledby="for-paragraph">
      <div className="row line-end">
        <h2 id="for-paragraph" className="small">
          For this paragraph
        </h2>
        <span ref={find}>
          <Button
            icon="quote"
            iconOnly="Quotes for this paragraph"
            busy={asking.busy}
            onClick={() => void asking.find()}
          />
        </span>
        {!readOnly && state === "ready" && (
          <Button
            icon="new"
            iconOnly="Sources as you write"
            aria-pressed={isOn}
            onClick={() => void choose(!isOn)}
          />
        )}
        {!readOnly && needsModel && (
          <Button
            icon="new"
            iconOnly="About sources as you write"
            aria-expanded={!isHidden}
            onClick={() => hide(!isHidden)}
          />
        )}
      </div>
      {!readOnly && needsModel && !isHidden && (
        <div className="card stack-tight small">
          <p>
            See what you saved that fits this paragraph, as you write. This needs the search model, a free{" "}
            {Math.round(model!.bytes / 1_000_000)} MB download.
          </p>
          {state === "failed" && <p>The last download did not finish. {model!.problem}</p>}
          <p>
            <Link href={SETTINGS}>{state === "failed" ? "Try again in Settings" : "Set it up"}</Link>
          </p>
        </div>
      )}
      {!readOnly && state === "downloading" && (
        <p className="small quiet">
          The search model is downloading. After that, what fits your paragraph appears here.
        </p>
      )}
      {!readOnly && state === "unavailable" && (
        <p className="small quiet">
          Sources cannot appear as you write, because{" "}
          <Link href={SETTINGS}>search by meaning does not work here</Link>.
        </p>
      )}
      {problem && <Message tone="bad">{problem}</Message>}
      <div aria-live="polite" className="stack-tight">
        {asking.problem && <Message>{asking.problem}</Message>}
        {asking.found && (
          <>
            <div className="row line-end">
              <p className="small quiet">
                {asking.found.length ? "Quotes close to it" : "No saved Quote is close to it."}
              </p>
              <Button
                icon="close"
                iconOnly="Close these Quotes"
                onClick={() => {
                  asking.close();
                  find.current?.querySelector("button")?.focus();
                }}
              />
            </div>
            <ul className="stack-tight" aria-label="Quotes for this paragraph">
              {asking.found.map((quote) => (
                <li key={quote.id} className="card">
                  <SourceCard quote={quote} why={quote.why} readOnly={readOnly} onInsert={onInsert} />
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      {!asking.found && !readOnly && state === "ready" && isOn && <Live {...props} />}
    </section>
  );
}

/** Quotes for the selected words or the paragraph, looked up when the writer asks. */
export function useQuotes(essayId: string, text: EssayText) {
  const [found, setFound] = useState<QuoteSuggestions["quotes"] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const turn = useRef(0);
  const find = async () => {
    const words = (text.passage() || text.paragraph()).trim();
    setFound(null);
    setProblem(null);
    if (!words) return setProblem("Put the cursor in a paragraph with some words first.");
    const mine = ++turn.current;
    setBusy(true);
    try {
      const { quotes } = await api<QuoteSuggestions>("POST", "/search/quotes", {
        text: words,
        essay: essayId,
      });
      if (mine === turn.current) setFound(quotes);
    } catch (error) {
      if (mine === turn.current) setProblem(messageOf(error));
    }
    if (mine === turn.current) setBusy(false);
  };
  return { found, problem, busy, find, close: () => setFound(null) };
}

/** The words to look with, or null when there are too few to go on. */
function newestWords(text: EssayText): string | null {
  const all = text.paragraph().trim();
  if (wordsIn(all) < LEAST_WORDS) return null;
  return all.length > MOST_TEXT ? all.slice(-MOST_TEXT).replace(/^\S*\s+/, "") : all;
}

/** Looks after each pause. Nothing is announced, because the writer did not ask. */
function Live({ essayId, text, citations, readOnly, onInsert, onBrowse }: ParagraphProps) {
  const [reply, setReply] = useState<BesideReply | null>(null);
  /** Looks that failed one after another. */
  const [failures, setFailures] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  /** Look again, although the paragraph is the same. */
  const again = useRef(() => {});
  const cited = new Set(citations.map(({ citation }) => citation.noteId));
  const citedNow = [...cited].sort().join();
  const latest = useRef({ text, citations });
  useEffect(() => {
    latest.current = { text, citations };
  });
  useEffect(() => {
    const list = box.current!;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let request: AbortController | null = null;
    /** What was looked for last, so moving within a paragraph does nothing. */
    let last: string | null = null;
    /** The pointer moved over the list since the writer last typed. */
    let isAimed = false;
    /** A Quote from the list is being dragged, which sends no pointer events. */
    let isDragged = false;
    let waiting: BesideReply | null = null;
    /** What was just saved is read for meaning a few seconds later, so a few more looks can find it. */
    let retries = MOST_RETRIES;
    /** A window changed what was saved, so what shows may no longer be true. */
    let isStale = false;
    const isChoosing = () =>
      isAimed || isDragged || (list !== document.activeElement && list.contains(document.activeElement));
    /** Results never move while the writer is choosing one. */
    const settle = () => {
      if (!waiting || (!isStale && isChoosing())) return;
      const hadFocus = list.contains(document.activeElement);
      setReply(waiting);
      waiting = null;
      isStale = false;
      // The card that opened the window may be gone. Focus anywhere else stays there.
      if (hadFocus) rescueFocus(() => list);
    };
    const look = async () => {
      const words = newestWords(latest.current.text);
      if (!words || words === last) return;
      last = words;
      request?.abort();
      const mine = (request = new AbortController());
      const cited = latest.current.citations.map(({ citation }) => citation.noteId);
      try {
        const next = await api<BesideReply>(
          "POST",
          "/search/beside",
          { text: words, essay: essayId, writing: { cited: [...new Set(cited)].slice(0, MAX_CITED) } },
          mine.signal,
        );
        await afterPress();
        if (mine.signal.aborted) return;
        // Without meaning nothing was compared. While passages are still read, the same paragraph can find more.
        if (!next.byMeaning || isReading(next)) last = null;
        setFailures((count) => (next.byMeaning ? 0 : count + 1));
        const isEarly = next.status.waiting > 0 && retries > 0;
        // After a change, wait until it was read instead of dropping its card for a moment.
        if (next.byMeaning && !(isStale && isEarly)) {
          waiting = next;
          settle();
        }
        if (isEarly) {
          retries--;
          last = null;
          wake(RETRY_MS);
        }
      } catch {
        // Writing matters more than this. The next pause tries again.
        if (!mine.signal.aborted) {
          last = null;
          setFailures((count) => count + 1);
        }
      }
      if (request === mine) request = null;
    };
    const wake = (delay = PAUSE_MS) => {
      if (request && newestWords(latest.current.text) !== last) {
        request.abort();
        request = null;
        last = null;
      }
      clearTimeout(timer);
      timer = setTimeout(() => void look(), delay);
    };
    const onType = (event: Event) => {
      if (list.contains(event.target as Node)) return;
      isAimed = false;
      settle();
      wake();
    };
    /** The editor handles keys such as Enter itself. Keys that only copy, open or scroll do not count as writing. */
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || QUIET_KEYS.has(event.key)) return;
      if ((event.target as Element).closest?.("textarea, [contenteditable]")) onType(event);
    };
    const onMove = () => wake();
    const onAim = () => {
      isAimed = true;
      isDragged = false;
    };
    const onDrag = (event: Event) => (isDragged = list.contains(event.target as Node));
    const onDrop = () => {
      isDragged = false;
      setTimeout(settle);
    };
    const onLeave = () => {
      isAimed = false;
      settle();
    };
    // The next element has focus only after this event.
    const onBlur = () => setTimeout(settle);
    document.addEventListener("input", onType);
    document.addEventListener("keydown", onKey);
    document.addEventListener("dragstart", onDrag);
    document.addEventListener("dragend", onDrop);
    document.addEventListener("drop", onDrop);
    document.addEventListener("selectionchange", onMove);
    list.addEventListener("pointermove", onAim);
    list.addEventListener("pointerleave", onLeave);
    list.addEventListener("focusout", onBlur);
    // A window over the essay may have changed what was saved.
    const forget = onChanged(() => {
      retries = MOST_RETRIES;
      isStale = true;
      again.current();
    });
    again.current = () => {
      last = null;
      wake();
    };
    wake(0);
    return () => {
      clearTimeout(timer);
      request?.abort();
      document.removeEventListener("input", onType);
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("dragstart", onDrag);
      document.removeEventListener("dragend", onDrop);
      document.removeEventListener("drop", onDrop);
      document.removeEventListener("selectionchange", onMove);
      list.removeEventListener("pointermove", onAim);
      list.removeEventListener("pointerleave", onLeave);
      list.removeEventListener("focusout", onBlur);
      forget();
    };
  }, [essayId]);
  // A Quote that went in or out changes what may show, although the paragraph is the same.
  const before = useRef(citedNow);
  useEffect(() => {
    if (before.current === citedNow) return;
    before.current = citedNow;
    again.current();
  }, [citedNow]);
  const results = reply?.results.filter(
    ({ id, root }) => !cited.has(root.id) && !cited.has(reply.quotes[id]?.noteId ?? ""),
  );
  const failure =
    failures >= MANY_FAILURES
      ? "Sources could not be checked. The next pause in your writing tries again."
      : null;
  return (
    <div ref={box} tabIndex={-1} className="stack-tight focus-target">
      {reply && results?.length ? (
        <>
          <BesideResults
            reply={{ ...reply, results }}
            label="Close to this paragraph"
            readOnly={readOnly}
            onInsert={onInsert}
          />
          {/* Below the list, which stays where it is for a writer who is choosing from it. */}
          {failure && <p className="small quiet">{failure}</p>}
        </>
      ) : (
        <>
          <p className="small quiet">
            {failure ??
              (!reply
                ? "Keep writing. What fits this paragraph appears here."
                : isReading(reply)
                  ? "Nothing close so far. Your library is still being read, so more may appear."
                  : "Nothing you saved is close to this paragraph.")}
          </p>
          <div>
            <Button icon="quote" kind="quiet" onClick={onBrowse}>
              All Quotes
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
