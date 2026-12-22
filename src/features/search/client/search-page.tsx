"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { iconFor } from "@/app/shell/destinations";
import {
  AnswerView,
  isReady,
  nameOf,
  numbersOf,
  useAnswers,
  useAsking,
} from "@/features/answers/client/answer";
import type { Answer } from "@/features/answers/shared/answers";
import { PageHeader } from "@/features/help/client/page-header";
import { api, messageOf } from "@/ui/api";
import { Button, Message } from "@/ui/controls";
import { IconSwitch, type SwitchOption } from "@/ui/switch";
import { useKept } from "@/ui/use-kept";
import {
  MAX_ASKED,
  type Place,
  type SearchInput,
  PLACES,
  type SearchReply,
  type SearchStatus,
  type SearchStyle,
  STYLES,
} from "../shared/search";
import { FoundGroups } from "./found";

const STYLE_ICONS = { balanced: "adjust", exact: "a-z", themes: "worlds" } as const;
const STYLE_OPTIONS = STYLES.map(({ value, label }) => ({
  value,
  label,
  icon: STYLE_ICONS[value],
})) satisfies SwitchOption<SearchStyle>[];

export function SearchPage() {
  const [text, setText] = useKept("search:text", "");
  const [style, setStyle] = useKept<SearchStyle>("search:style", "balanced");
  const [place, setPlace] = useKept<Place>("search:place", "");
  // Results are looked up again on the way back, because the reader may have changed what was found.
  const [asked, setAsked] = useKept<SearchInput | null>("search:asked", null);
  const [height, setHeight] = useKept("search:height", 0);
  const [reply, setReply] = useState<SearchReply | null>(null);
  const [kept, keepAnswer] = useKept<Answer | null>("search:answer", null);
  const [checked, setChecked] = useState(kept === null);
  const results = useRef<HTMLDivElement>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const settings = useAnswers();
  const asking = useAsking<Answer>();
  const box = useRef<HTMLTextAreaElement>(null);
  const running = useRef<AbortController | null>(null);
  const look = async (input: SearchInput) => {
    running.current?.abort();
    const mine = new AbortController();
    running.current = mine;
    setAsked(input);
    setSearching(true);
    setError(null);
    try {
      setReply(await api<SearchReply>("POST", "/search", input, mine.signal));
    } catch (reason) {
      if (!mine.signal.aborted) setError(messageOf(reason));
    }
    if (running.current === mine) setSearching(false);
  };
  useEffect(() => {
    // The box is the whole point of the page. Coming back to results keeps the reader at them.
    if (!box.current?.value) box.current?.focus();
    // Looking after mount is the point here, as it is in useResource.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (asked) void look(asked);
    if (kept) {
      const passages = kept.passages.map(({ id, text, quote }) => ({ id, text, quote }));
      api<{ current: boolean }>("POST", "/search/kept", { passages }).then(
        ({ current }) => {
          if (!current) {
            keepAnswer(null);
            setError("A passage behind your last answer has changed. Ask again.");
          }
          setChecked(true);
        },
        (reason: unknown) => {
          keepAnswer(null);
          setError(messageOf(reason));
        },
      );
    }
    return () => running.current?.abort();
    // Only on the way in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const wanted = text.trim();
  const search = async (next: { style?: SearchStyle; place?: Place } = {}) => {
    if (!wanted) return void box.current?.focus();
    asking.stop();
    keepAnswer(null);
    await look({ text: wanted, style, place, ...next });
  };
  /** The passages show at once, whether or not a summary of them follows. */
  const summarize = async () => {
    if (!wanted) return void box.current?.focus();
    asking.stop();
    keepAnswer(null);
    setChecked(true);
    const isShown = reply && asked?.text === wanted && asked.style === style && asked.place === place;
    if (!isShown) void look({ text: wanted, style, place });
    const answer = await asking.ask("/answers/ask", { question: wanted, style, place });
    if (answer) keepAnswer(answer);
  };
  const written = checked ? kept : null;
  // With no result at all, the page already says so.
  const summary = written?.passages.length || reply?.results.length ? written : null;
  const canAsk = isReady(settings);
  return (
    <>
      <PageHeader title="Search" icon={iconFor("/search")} help="search" />
      <form
        role="search"
        className="stack-tight search-form"
        onSubmit={(event) => {
          event.preventDefault();
          void search();
        }}
      >
        <label className="visually-hidden" htmlFor="search-library">
          Search your library
        </label>
        <textarea
          id="search-library"
          data-search-library=""
          ref={box}
          rows={1}
          dir="auto"
          maxLength={MAX_ASKED}
          placeholder="Words, an idea or a question"
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            void search();
          }}
        />
        <div className="row">
          <Button type="submit" kind="primary" icon="search" busy={searching}>
            Search
          </Button>
          {canAsk && (
            <Button
              icon="list"
              busy={asking.busy}
              data-tip={`${nameOf(settings)} says what the passages add up to`}
              onClick={() => void summarize()}
            >
              Summarize
            </Button>
          )}
          <span className="row search-options">
            <IconSwitch
              label="Match by"
              value={style}
              options={STYLE_OPTIONS}
              onChange={(next) => {
                setStyle(next);
                if (reply) void search({ style: next });
              }}
            />
            <select
              aria-label="Look in"
              value={place}
              onChange={(event) => {
                const next = event.target.value as Place;
                setPlace(next);
                if (reply) void search({ place: next });
              }}
            >
              {PLACES.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </span>
        </div>
      </form>
      {error && <Message tone="bad">{error}</Message>}
      <AnswerView
        busy={asking.busy}
        error={asking.error}
        answer={summary}
        shown={searching ? null : new Set(reply?.results.map(({ id }) => id))}
        by={nameOf(settings)}
        onStop={() => {
          asking.stop();
          box.current?.focus();
        }}
      />
      <p className="visually-hidden" role="status">
        {reply && !searching ? `${reply.results.length} results` : ""}
      </p>
      {!reply && asked && searching && <div style={{ minHeight: height }} aria-hidden="true" />}
      {reply && (
        <div
          className="stack"
          aria-busy={searching}
          ref={results}
          // Remember how much room the results took, so coming back finds the same place on the page.
          onClickCapture={() => setHeight(results.current?.offsetHeight ?? 0)}
        >
          {reply.results.length ? (
            <FoundGroups results={reply.results} numbers={numbersOf(summary)} />
          ) : (
            <p className="empty quiet">
              {style === "exact"
                ? "Nothing contains all of those words. Try Words and meaning."
                : "Nothing you saved matches that. Try other words."}
            </p>
          )}
          <Unmatched words={reply.unmatched} />
          <Reach status={reply.status} byMeaning={reply.byMeaning} style={style} />
        </div>
      )}
      {!reply && !kept && !asking.busy && !canAsk && settings && (
        <p className="small quiet">
          <Link href="/settings#answers">Set up summaries</Link> to read what your passages add up to.
        </p>
      )}
    </>
  );
}

/** A word that nothing holds is worth knowing, because the results rest on the other words. */
function Unmatched({ words }: { words: string[] }) {
  if (!words.length) return null;
  const list = new Intl.ListFormat("en", { type: "disjunction" }).format(words.map((word) => `“${word}”`));
  return <p className="small quiet">Nothing you saved contains {list}.</p>;
}

/** Say when meaning was not compared, or not yet for everything, so an empty list is never misread. */
function Reach({
  status,
  byMeaning,
  style,
}: {
  status: SearchStatus;
  byMeaning: boolean;
  style: SearchStyle;
}) {
  if (style === "exact") return null;
  if (status.model.state === "ready" && status.waiting > 0) {
    return (
      <p className="small quiet">
        {status.waiting.toLocaleString()} of {status.passages.toLocaleString()} passages are still being read
        for meaning. Search again soon for more.
      </p>
    );
  }
  if (byMeaning) return null;
  return (
    <p className="small quiet">
      {status.model.state === "ready"
        ? "Only the words were compared this time."
        : "Only the words were compared. "}
      {status.model.state !== "ready" && (
        <Link href="/settings#answers">
          {status.model.state === "downloading"
            ? "The search model is downloading"
            : "Turn on search by meaning"}
        </Link>
      )}
    </p>
  );
}
