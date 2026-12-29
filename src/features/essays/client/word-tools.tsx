"use client";

import { useEffect, useRef, useState } from "react";
import { findRepeated, type Repeated, type TextBlock } from "@/features/words/shared/repetition";
import { cleanWord, type Sense, type WordEntry } from "@/features/words/shared/words";
import { api, messageOf } from "@/ui/api";
import { Button, Message } from "@/ui/controls";
import { SearchBox } from "@/ui/search-box";

/** Some words in the open essay. Positions belong to the view that is open. */
export interface TextPlace {
  start: number;
  end: number;
  text: string;
}

/** What the word tools may do with the essay. Nothing changes until the writer chooses a word. */
export interface EssayText {
  /** Positions mean something else in the other view. */
  view: "visual" | "source";
  /** The selected words, or the word at the cursor. Null when there is none in a single paragraph. */
  selected: () => TextPlace | null;
  /** Everything selected, or nothing. */
  passage: () => string;
  /** The paragraph the writer is in, or nothing. */
  paragraph: () => string;
  blocks: () => TextBlock[];
  /** The paragraphs the writer wrote, without headings, code, quoted passages or sources. */
  ownWords: () => string[];
  /** Select words in the essay. False when the text there has changed. */
  show: (place: TextPlace) => boolean;
  replace: (place: TextPlace, text: string) => boolean;
}

const MOVED = "The essay changed there. Look again.";
const MAX_SHOWN = 30;
/** Longer selections are not words. */
export const MAX_WORD = 80;

export function WordTools({ essay, readOnly }: { essay: EssayText; readOnly: boolean }) {
  return (
    <>
      <Thesaurus key={`words-${essay.view}`} essay={essay} readOnly={readOnly} />
      <Repetition key={`repeated-${essay.view}`} essay={essay} />
    </>
  );
}

interface Answer extends WordEntry {
  asked: string;
  /** Where the word stands, when it came from the essay. */
  place: TextPlace | null;
}

function Thesaurus({ essay, readOnly }: { essay: EssayText; readOnly: boolean }) {
  const [word, setWord] = useState("");
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const turn = useRef<AbortController | null>(null);
  useEffect(() => () => turn.current?.abort(), []);
  const look = async (asked: string, place: TextPlace | null) => {
    // Only the latest word may answer.
    turn.current?.abort();
    const mine = new AbortController();
    turn.current = mine;
    setError(null);
    const isLong = asked.length > MAX_WORD;
    if (isLong || !cleanWord(asked)) {
      setBusy(false);
      setAnswer(null);
      setError(
        isLong
          ? "That is too long to look up. Select one word or a short phrase."
          : "Select a word in your essay, or type one here.",
      );
      return;
    }
    setBusy(true);
    try {
      const entry = await api<WordEntry>("POST", "/words", { word: asked }, mine.signal);
      if (!mine.signal.aborted) setAnswer({ ...entry, asked: cleanWord(asked), place });
    } catch (reason) {
      if (mine.signal.aborted) return;
      setAnswer(null);
      setError(messageOf(reason));
    }
    if (!mine.signal.aborted) setBusy(false);
  };
  const use = (choice: string) => {
    const { place } = answer!;
    const isCapital = /^\p{Lu}/u.test(place!.text);
    const text = isCapital ? choice.charAt(0).toUpperCase() + choice.slice(1) : choice;
    if (essay.replace(place!, text)) setAnswer({ ...answer!, place: null });
    else setError(MOVED);
  };
  const canUse = Boolean(answer?.place) && !readOnly;
  return (
    <section className="stack-tight" aria-label="Thesaurus">
      <h2 className="small">Find another word</h2>
      <form
        className="row line-end"
        onSubmit={(event) => {
          event.preventDefault();
          void look(word, null);
        }}
      >
        <SearchBox
          label="Word to look up"
          placeholder="Type a word"
          action="Look up"
          value={word}
          onChange={setWord}
          maxLength={MAX_WORD}
        />
        <Button
          icon="selection"
          iconOnly="Look up the selected word"
          onClick={() => {
            const place = essay.selected();
            setWord(place && place.text.length <= MAX_WORD ? place.text : "");
            void look(place?.text ?? "", place);
          }}
        />
      </form>
      {error && <Message tone="bad">{error}</Message>}
      <p className="small quiet" role="status">
        {busy
          ? "Looking…"
          : answer &&
            (answer.word === null
              ? `Nothing for “${answer.asked}”. Try its simplest form, such as “go” for “went”.`
              : `Showing “${answer.word}”.${canUse ? " Choose a word to replace it in your essay. Check that its ending fits." : ""}`)}
      </p>
      {answer && answer.senses.length > 0 && (
        <ol className="stack-tight">
          {answer.senses.map((sense, index) => (
            <li key={index} className="card small">
              <p>
                <span className="quiet">{sense.part}</span> {sense.meaning}
              </p>
              <Choices label="Same meaning" words={sense.same} onUse={canUse ? use : null} />
              <Choices label="Similar meaning" words={sense.near} onUse={canUse ? use : null} />
              <Choices label="Opposite" words={sense.opposite} onUse={null} />
            </li>
          ))}
        </ol>
      )}
      <p className="small quiet">Words come from WordNet 3.1.</p>
    </section>
  );
}

interface ChoicesProps {
  label: string;
  words: Sense["same"];
  onUse: ((word: string) => void) | null;
}

function Choices({ label, words, onUse }: ChoicesProps) {
  if (!words.length) return null;
  if (!onUse) {
    return (
      <p>
        <span className="quiet">{label}:</span> {words.join(", ")}
      </p>
    );
  }
  return (
    <div className="stack-tight">
      <span className="quiet">{label}</span>
      <ul className="row word-choices" aria-label={label}>
        {words.map((word) => (
          <li key={word}>
            <Button aria-label={`Replace with “${word}”`} onClick={() => onUse(word)}>
              {word}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Repetition({ essay }: { essay: EssayText }) {
  const [found, setFound] = useState<Repeated[] | null>(null);
  const [moved, setMoved] = useState(false);
  /** Which use of each word the writer looked at last. */
  const [seen, setSeen] = useState<Record<string, number>>({});
  const check = () => {
    setMoved(false);
    setSeen({});
    setFound(findRepeated(essay.blocks()));
  };
  const keyOf = (item: Repeated) => `${item.kind}:${item.word}`;
  /** Which use the button shows next, counted from one. */
  const nextOf = (item: Repeated) => (((seen[keyOf(item)] ?? -1) + 1) % item.places.length) + 1;
  const next = (item: Repeated) => {
    const key = keyOf(item);
    const at = nextOf(item) - 1;
    const place = item.places[at]!;
    setMoved(!essay.show({ ...place, text: item.word }));
    setSeen({ ...seen, [key]: at });
  };
  return (
    <section className="stack-tight" aria-label="Repeated words">
      <div className="row line-end">
        <h2 className="small">Repeated words</h2>
        <Button icon="search" iconOnly={found ? "Check again" : "Check this essay"} onClick={check} />
      </div>
      {!found && (
        <p className="small quiet">
          Finds a word used again soon in the same paragraph. Repeating can be the right choice.
        </p>
      )}
      <p className="small" role="status">
        {moved
          ? MOVED
          : found &&
            (found.length
              ? `${found.length} repeated ${found.length === 1 ? "word" : "words"} found.`
              : "No words repeated close together.")}
      </p>
      {found && found.length > 0 && (
        <ul className="stack-tight">
          {found.slice(0, MAX_SHOWN).map((item) => (
            <li key={`${item.kind}:${item.word}`} className="row line-end small">
              <span>
                <strong>{item.word}</strong>{" "}
                <span className="quiet">
                  {item.kind === "double" ? "twice in a row" : `${item.places.length} times close together`}
                </span>
              </span>
              <span className="quiet">
                {nextOf(item)}/{item.places.length}
              </span>
              <Button
                icon="next"
                iconOnly={`Show ${nextOf(item)} of ${item.places.length}: “${item.word}” in the essay`}
                data-tip={`Show ${nextOf(item)} of ${item.places.length}`}
                onClick={() => next(item)}
              />
            </li>
          ))}
        </ul>
      )}
      {found && found.length > MAX_SHOWN && (
        <p className="small quiet">Showing the {MAX_SHOWN} most repeated.</p>
      )}
    </section>
  );
}
