"use client";

import { useEffect, useRef, useState } from "react";
import { findRepeated, type Repeated, type TextBlock } from "@/features/words/shared/repetition";
import { cleanWord, type Sense, type WordEntry } from "@/features/words/shared/words";
import { api, messageOf } from "@/ui/api";
import { Button, Field, Message } from "@/ui/controls";

/** Some words in the open essay. Positions belong to the view that is open. */
export interface TextPlace {
  start: number;
  end: number;
  text: string;
}

/** What the word tools may do with the essay. Nothing changes until the writer chooses a word. */
export interface EssayText {
  /** The selected words, or the word at the cursor. */
  selected: () => TextPlace | null;
  blocks: () => TextBlock[];
  /** Select words in the essay. False when the text there has changed. */
  show: (place: TextPlace) => boolean;
  replace: (place: TextPlace, text: string) => boolean;
}

const MOVED = "The essay changed there. Look again.";
const MAX_SHOWN = 30;

export function WordTools({ essay, readOnly }: { essay: EssayText; readOnly: boolean }) {
  return (
    <>
      <Thesaurus essay={essay} readOnly={readOnly} />
      <Repetition essay={essay} />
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
    if (!cleanWord(asked)) {
      setBusy(false);
      setAnswer(null);
      setError("Select a word in your essay, or type one here.");
      return;
    }
    setBusy(true);
    try {
      const entry = await api<WordEntry>("POST", "/words", { word: asked.slice(0, 80) }, mine.signal);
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
      <div>
        <Button
          icon="search"
          onClick={() => {
            const place = essay.selected();
            setWord(place?.text.trim() ?? "");
            void look(place?.text ?? "", place);
          }}
        >
          Look up the selected word
        </Button>
      </div>
      <form
        className="row row-end"
        onSubmit={(event) => {
          event.preventDefault();
          void look(word, null);
        }}
      >
        <Field label="Or type a word">
          {(control) => (
            <input
              {...control}
              maxLength={80}
              autoComplete="off"
              value={word}
              onChange={(event) => setWord(event.target.value)}
            />
          )}
        </Field>
        <Button type="submit" busy={busy}>
          Look up
        </Button>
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
              <Choices label="Close" words={sense.near} onUse={canUse ? use : null} />
              <Choices label="Opposite" words={sense.opposite} onUse={null} />
            </li>
          ))}
        </ol>
      )}
      <p className="small quiet">Words come from WordNet 3.1, kept on this device.</p>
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
      <ul className="row">
        {words.map((word) => (
          <li key={word}>
            <Button aria-label={`Use ${word}`} onClick={() => onUse(word)}>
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
  const next = (item: Repeated) => {
    const key = `${item.kind}:${item.word}`;
    const at = ((seen[key] ?? -1) + 1) % item.places.length;
    const place = item.places[at]!;
    setMoved(!essay.show({ ...place, text: item.word }));
    setSeen({ ...seen, [key]: at });
  };
  return (
    <section className="stack-tight" aria-label="Repeated words">
      <h2 className="small">Repeated words</h2>
      <p className="small quiet">
        Finds a word used again soon in the same paragraph. Repeating can be the right choice.
      </p>
      <div>
        <Button onClick={check}>{found ? "Check again" : "Check this essay"}</Button>
      </div>
      <p className="small" role="status">
        {moved
          ? MOVED
          : found && (found.length ? `${found.length} to look at.` : "No word comes back too soon.")}
      </p>
      {found && found.length > 0 && (
        <ul className="stack-tight">
          {found.slice(0, MAX_SHOWN).map((item) => (
            <li key={`${item.kind}:${item.word}`} className="row row-between small">
              <span>
                <strong>{item.word}</strong>{" "}
                <span className="quiet">
                  {item.kind === "double" ? "twice in a row" : `${item.places.length} times close together`}
                </span>
              </span>
              <Button aria-label={`Show ${item.word} in the essay`} onClick={() => next(item)}>
                Show
              </Button>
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
