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
import { useLinked } from "@/features/answers/client/linked";
import type { Answer } from "@/features/answers/shared/answers";
import { PageHeader } from "@/features/help/client/page-header";
import { api, messageOf } from "@/ui/api";
import { Button, Message } from "@/ui/controls";
import { IconSwitch, type SwitchOption } from "@/ui/switch";
import { onChanged } from "@/ui/changes";
import { useKept } from "@/ui/use-kept";
import {
  MAX_ASKED,
  type Place,
  type SearchInput,
  PLACES,
  type SearchReply,
  type SearchStyle,
  STYLES,
} from "../shared/search";
import { Numbered, Reach, Unmatched } from "./found";

const STYLE_ICONS = { balanced: "adjust", exact: "a-z", themes: "worlds" } as const;
const STYLE_OPTIONS = STYLES.map(({ value, label }) => ({
  value,
  label,
  icon: STYLE_ICONS[value],
})) satisfies SwitchOption<SearchStyle>[];

/** Cards side by side, or one row for each passage. */
type Layout = "grid" | "rows";
const LAYOUTS = [
  { value: "grid", label: "Grid", icon: "grid" },
  { value: "rows", label: "List", icon: "rows" },
] as const satisfies readonly SwitchOption<Layout>[];

export function SearchPage() {
  const [text, setText] = useKept("search:text", "");
  const [style, setStyle] = useKept<SearchStyle>("search:style", "balanced");
  const [place, setPlace] = useKept<Place>("search:place", "");
  const [layout, setLayout] = useKept<Layout>("search:layout", "grid");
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
  const lookAgain = () => {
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
  };
  const again = useRef(lookAgain);
  useEffect(() => {
    again.current = lookAgain;
  });
  useEffect(() => {
    // The box is the whole point of the page. Coming back to results keeps the reader at them.
    if (!box.current?.value) box.current?.focus();
    // Looking after mount is the point here, as it is in useResource. A window may change what was found.
    again.current();
    const stop = onChanged(() => again.current());
    return () => {
      stop();
      running.current?.abort();
    };
  }, []);
  const wanted = text.trim();
  const search = async () => {
    if (!wanted) return void box.current?.focus();
    asking.stop();
    keepAnswer(null);
    await look({ text: wanted, style, place });
  };
  /** Another choice above the results looks again at once, even while a search runs or after the box was cleared. */
  const change = (next: { style?: SearchStyle; place?: Place }) => {
    if (!asked) return;
    asking.stop();
    keepAnswer(null);
    void look({ text: wanted || asked.text, style, place, ...next });
  };
  /** The passages show at once, whether or not a summary of them follows. */
  const summarize = async () => {
    if (!wanted) return void box.current?.focus();
    asking.stop();
    keepAnswer(null);
    setChecked(true);
    const isShown = reply && asked?.text === wanted && asked.style === style && asked.place === place;
    if (!isShown) void look({ text: wanted, style, place });
    const answer = await asking.askInSteps("/answers/ask", { question: wanted, style, place });
    if (answer) keepAnswer(answer);
  };
  const written = checked ? kept : null;
  // With no result at all, the page already says so.
  const summary = written?.passages.length || reply?.results.length ? written : null;
  const numbers = numbersOf(summary);
  const linked = useLinked(summary);
  /**
   * Notes and essays in use for the summary being written. It can read another part of one than the results show.
   */
  const read = new Set(
    asking.steps.flatMap((step) =>
      step.at === "found" ? step.passages.map(({ kind, id }) => `${kind} ${id}`) : [],
    ),
  );
  const canAsk = isReady(settings);
  return (
    <>
      <PageHeader
        title="Search"
        icon={iconFor("/search")}
        help="search"
        tools={
          <form
            role="search"
            className="search-form"
            onSubmit={(event) => {
              event.preventDefault();
              void search();
            }}
          >
            <label className="visually-hidden" htmlFor="search-library">
              Search your library
            </label>
            <div className="search-box">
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
              <Button type="submit" kind="quiet" icon="search" iconOnly="Search" busy={searching} />
            </div>
            {canAsk && (
              <Button
                icon="list"
                busy={asking.busy}
                data-tip={`${nameOf(settings)} says what the passages add up to`}
                onClick={() => void summarize()}
              >
                <span className="phone-hidden">Summarize</span>
              </Button>
            )}
            <div className="search-options">
              <p className="small quiet list-count phone-hidden" role="status">
                {reply &&
                  !searching &&
                  `${reply.results.length} ${reply.results.length === 1 ? "result" : "results"}`}
              </p>
              <IconSwitch
                label="Match by"
                value={style}
                options={STYLE_OPTIONS}
                onChange={(next) => {
                  setStyle(next);
                  change({ style: next });
                }}
              />
              <select
                aria-label="Type"
                data-tip="Type"
                value={place}
                onChange={(event) => {
                  const next = event.target.value as Place;
                  setPlace(next);
                  change({ place: next });
                }}
              >
                {PLACES.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <IconSwitch label="View" value={layout} options={LAYOUTS} onChange={setLayout} />
            </div>
          </form>
        }
      />
      {error && <Message tone="bad">{error}</Message>}
      <AnswerView
        busy={asking.busy}
        steps={asking.steps}
        error={asking.error}
        answer={summary}
        shown={searching ? null : new Set(reply?.results.map(({ id }) => id))}
        by={nameOf(settings)}
        linked={linked}
        onStop={() => {
          asking.stop();
          box.current?.focus();
        }}
      />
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
            <section aria-label="Results">
              <ul className={layout === "grid" ? "grid" : "found-rows"} role="list">
                {reply.results.map((found) => (
                  <Numbered
                    key={found.id}
                    found={found}
                    number={numbers.get(found.id)}
                    linked={linked}
                    isRead={read.has(`${found.root.kind} ${found.root.id}`)}
                  />
                ))}
              </ul>
            </section>
          ) : (
            <p className="empty quiet">
              {place
                ? "Nothing of this type matches that. Try All types."
                : style === "exact"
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
          <Link href="/settings?search=answers#answers">Set up summaries</Link> to read what your passages add
          up to.
        </p>
      )}
    </>
  );
}
