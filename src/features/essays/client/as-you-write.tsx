"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { QuoteItem } from "@/features/notes/shared/notes";
import { type BesideReply, MAX_CITED, type SearchStatus } from "@/features/search/shared/search";
import { useSettings } from "@/features/settings/client/settings-context";
import { api, messageOf } from "@/ui/api";
import { onChanged } from "@/ui/changes";
import { Button, Message } from "@/ui/controls";
import { afterPress } from "@/ui/press";
import { IconSwitch } from "@/ui/switch";
import { useResource } from "@/ui/use-resource";
import type { CitationState } from "../shared/citations";
import { wordsIn } from "../shared/document";
import { BesideResults } from "./library-find";
import type { EssayText } from "./word-tools";

/** How long the writer pauses before anything is looked for. */
const PAUSE_MS = 1500;
const LEAST_WORDS = 8;
/** The search model reads about this much, so a long paragraph counts by its newest words. */
const MOST_TEXT = 900;

/** Each save leaves a few passages to read. More than this means that the library is being read for the first time. */
const MANY = 20;
const isReading = ({ status }: BesideReply) => status.waiting > MANY;

interface AsYouWriteProps {
  essayId: string;
  text: EssayText;
  citations: CitationState[];
  readOnly: boolean;
  onInsert: (quote: QuoteItem) => void;
}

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

/** What the reader saved that fits the paragraph being written. It needs the search model and can be turned off. */
export function AsYouWrite(props: AsYouWriteProps) {
  const { settings, change } = useSettings();
  const { data: status, reload } = useResource<SearchStatus>("/search/status");
  const [isHidden, setHidden] = useState(offer.isHidden);
  /** A choice shows at once and goes back if its save fails. */
  const [pending, setPending] = useState<boolean | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const state = status?.model.state;
  useEffect(() => {
    if (state !== "downloading") return;
    const timer = setInterval(() => void reload(), 3000);
    return () => clearInterval(timer);
  }, [state, reload]);
  if (!status || state === "unavailable" || props.readOnly) return null;
  const isOn = pending ?? settings.autoSources;
  const choose = async (next: boolean) => {
    if (next === isOn) return;
    setProblem(null);
    setPending(next);
    try {
      await change({ autoSources: next });
    } catch (error) {
      setProblem(messageOf(error));
    }
    setPending(null);
  };
  const hide = (hidden: boolean) => {
    offer.hide(hidden);
    setHidden(hidden);
  };
  const needsModel = state === "none" || state === "failed";
  const isOffered = needsModel && !isHidden;
  return (
    <section className="stack-tight" aria-labelledby="as-you-write">
      <div className="row as-you-write">
        <h2 id="as-you-write" className="small">
          Sources as you write
        </h2>
        {needsModel && (
          <Button
            kind="quiet"
            icon={isOffered ? "close" : "info"}
            iconOnly={isOffered ? "Hide this" : "What this needs"}
            aria-expanded={isOffered}
            onClick={() => hide(isOffered)}
          />
        )}
        {state === "ready" && (
          <IconSwitch
            label="Show"
            value={isOn ? "auto" : "ask"}
            options={[
              { value: "auto", label: "Automatically", icon: "new" },
              { value: "ask", label: "When I ask", icon: "search" },
            ]}
            onChange={(next) => void choose(next === "auto")}
          />
        )}
      </div>
      {isOffered && (
        <div className="card stack-tight small">
          <p>
            See what you saved that fits this paragraph, as you write. This needs the search model, a free{" "}
            {Math.round(status.model.bytes / 1_000_000)} MB download.
          </p>
          <div>
            <Link className="button" href="/settings?search=meaning#answers">
              Set it up
            </Link>
          </div>
        </div>
      )}
      {state === "downloading" && (
        <p className="small quiet">
          The search model is downloading. After that, what fits your paragraph appears here.
        </p>
      )}
      {problem && <Message tone="bad">{problem}</Message>}
      {state === "ready" &&
        (isOn ? <Live {...props} /> : <p className="small quiet">Shows sources when you ask.</p>)}
    </section>
  );
}

/** The words to look with, or null when there are too few to go on. */
function newestWords(text: EssayText): string | null {
  const all = text.paragraph().trim();
  if (wordsIn(all) < LEAST_WORDS) return null;
  return all.length > MOST_TEXT ? all.slice(-MOST_TEXT).replace(/^\S*\s+/, "") : all;
}

/** Looks after each pause. Nothing is announced, because the writer did not ask. */
function Live({ essayId, text, citations, readOnly, onInsert }: AsYouWriteProps) {
  const [reply, setReply] = useState<BesideReply | null>(null);
  const box = useRef<HTMLDivElement>(null);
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
    let waiting: BesideReply | null = null;
    const isHeld = () => isAimed || list.contains(document.activeElement);
    /** Results never move while the writer is choosing one. */
    const settle = () => {
      if (!waiting || isHeld()) return;
      setReply(waiting);
      waiting = null;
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
        if (next.byMeaning) {
          waiting = next;
          settle();
        }
      } catch {
        // Writing matters more than this. The next pause tries again.
        if (!mine.signal.aborted) last = null;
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
    const onMove = () => wake();
    const onAim = () => (isAimed = true);
    const onLeave = () => {
      isAimed = false;
      settle();
    };
    // The next element has focus only after this event.
    const onBlur = () => setTimeout(settle);
    document.addEventListener("input", onType);
    document.addEventListener("keydown", onType);
    document.addEventListener("selectionchange", onMove);
    list.addEventListener("pointermove", onAim);
    list.addEventListener("pointerleave", onLeave);
    list.addEventListener("focusout", onBlur);
    // A window over the essay may have changed what was saved.
    const forget = onChanged(() => {
      last = null;
      wake();
    });
    wake(0);
    return () => {
      clearTimeout(timer);
      request?.abort();
      document.removeEventListener("input", onType);
      document.removeEventListener("keydown", onType);
      document.removeEventListener("selectionchange", onMove);
      list.removeEventListener("pointermove", onAim);
      list.removeEventListener("pointerleave", onLeave);
      list.removeEventListener("focusout", onBlur);
      forget();
    };
  }, [essayId]);
  return (
    <div ref={box}>
      {reply?.results.length ? (
        <BesideResults
          reply={reply}
          label="Close to this paragraph"
          readOnly={readOnly}
          onInsert={onInsert}
        />
      ) : (
        <p className="small quiet">
          {!reply
            ? "Keep writing. What fits this paragraph appears here."
            : isReading(reply)
              ? "Nothing close so far. Your library is still being read, so more may appear."
              : "Nothing you saved is close to this paragraph."}
        </p>
      )}
    </div>
  );
}
