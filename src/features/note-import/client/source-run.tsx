"use client";

import { useEffect, useRef, useState } from "react";
import { Button, Confirm } from "@/ui/controls";
import { rescueFocus } from "@/ui/rescue-focus";
import type { SavedSource } from "../shared/sources";
import { about, lineCount, nameOf } from "./edit-sources";

const PROBLEMS = {
  unusable: "AI couldn’t sort this one. Try again, or split it without AI.",
  long: "This is too long for your AI model. Split it without AI, or choose another model in Settings.",
  many: "This has too many notes for one review. Remove it, then paste it in smaller parts.",
};
const notesOf = (total: number) => `${total} ${total === 1 ? "note" : "notes"}`;

interface RunProps {
  sources: SavedSource[];
  hasModel: boolean;
  isRunning: boolean;
  /** The one that is being opened. */
  opening: string | null;
  onSort: (isPlain: boolean) => void;
  onStop: () => void;
  onOpen: (id: string) => void;
  onDrop: (id: string) => void;
  onLeave: () => void;
  onFinish: () => void;
}

/** A long import, a few sources at a time. What is done is saved, so it can go on another day. */
export function SourceRun(props: RunProps) {
  const { sources, hasModel, isRunning, opening, onSort, onStop, onOpen, onDrop, onLeave, onFinish } = props;
  const [dropping, setDropping] = useState<SavedSource | null>(null);
  const [isEnding, setIsEnding] = useState(false);
  const before = useRef({ isRunning, count: sources.length });
  useEffect(() => {
    const { isRunning: was, count } = before.current;
    before.current = { isRunning, count: sources.length };
    // The button that did this may be gone.
    if (was !== isRunning || count !== sources.length)
      rescueFocus(() => document.querySelector<HTMLElement>(".import-run button"));
  }, [isRunning, sources.length]);
  const total = (state: SavedSource["state"]) => sources.filter((one) => one.state === state).length;
  const [waiting, failed, ready, added] = [
    total("waiting"),
    total("failed"),
    total("sorted"),
    total("added"),
  ];
  const isDone = added === sources.length;
  /** Sorting is the main action, so the next review shows only its icon. */
  const isSortFirst = !isRunning && waiting + failed > 0;
  const done = `${ready + added} of ${sources.length} sources sorted`;
  const next = sources.find(({ state }) => state === "sorted");
  return (
    <div className="stack">
      <div className="stack-tight import-progress">
        <label className="progress-label">
          <span role="status">
            {done}
            {added > 0 && `, ${added} added`}
          </span>
          <progress max={sources.length} value={ready + added} />
        </label>
        <p className="small quiet">
          {isRunning
            ? "You can review the sorted ones while you wait. Sorting goes on if you leave this page."
            : isDone
              ? "All sources added."
              : waiting + failed
                ? "Your progress is saved. Continue whenever you like."
                : "Review each source, then add its notes."}
        </p>
      </div>
      <div className="row import-run">
        {isRunning ? (
          <>
            <span className="working" aria-hidden="true" />
            <Button icon="stop" iconOnly="Stop" onClick={onStop} />
          </>
        ) : (
          waiting + failed > 0 && (
            <Button kind="primary" onClick={() => onSort(false)}>
              {ready + added ? `Sort the other ${waiting + failed}` : `Sort ${waiting + failed}`}
            </Button>
          )
        )}
        {next && (
          <Button
            kind={isSortFirst ? undefined : "primary"}
            icon={isSortFirst ? "next" : undefined}
            iconOnly={isSortFirst ? "Review the next one" : undefined}
            busy={opening !== null}
            onClick={() => onOpen(next.id)}
          >
            {!isSortFirst && "Review the next one"}
          </Button>
        )}
        {!isRunning && hasModel && failed > 0 && (
          <Button
            icon="blank-lines"
            iconOnly={`Split ${failed === 1 ? "the one" : `the ${failed}`} that failed without AI`}
            onClick={() => onSort(true)}
          />
        )}
        <Button icon="plus" iconOnly="Import other notes" onClick={onLeave} />
        {!isRunning && (
          <Button
            kind={isDone ? "primary" : undefined}
            icon={isDone ? undefined : "trash"}
            iconOnly={isDone ? undefined : "End this import"}
            onClick={() => (isDone ? onFinish() : setIsEnding(true))}
          >
            {isDone && "Finish"}
          </Button>
        )}
      </div>
      <ol className="panel import-list import-sources" role="list" aria-label="Your sources">
        {sources.map((source) => {
          const { id, state, problem, notes, added: before, lines } = source;
          const name = nameOf(source);
          return (
            <li
              key={id}
              className="row row-between import-source"
              data-out={state === "added" ? "" : undefined}
            >
              <span>
                <strong>{name}</strong>
                <span className="small quiet">
                  {" · "}
                  {about(source)}
                </span>
                {problem && <span className="small import-problem">{PROBLEMS[problem]}</span>}
              </span>
              <span className="row">
                <span className="badge">
                  {state === "waiting"
                    ? lineCount(lines)
                    : state === "failed"
                      ? "Not sorted"
                      : state === "sorted"
                        ? before
                          ? `${before} added, ${notes} left`
                          : notesOf(notes)
                        : `${notesOf(notes)} added`}
                </span>
                {state === "sorted" && (
                  <Button
                    icon="next"
                    iconOnly={`Review ${name}`}
                    data-tip="Review"
                    busy={opening !== null}
                    onClick={() => onOpen(id)}
                  />
                )}
                {state !== "added" && !isRunning && (
                  <Button
                    icon="close"
                    iconOnly={`Remove ${name}`}
                    data-tip="Remove"
                    onClick={() => setDropping(source)}
                  />
                )}
              </span>
            </li>
          );
        })}
      </ol>
      <Confirm
        title={`Remove ${dropping ? nameOf(dropping) : ""}?`}
        open={dropping !== null}
        action="Remove"
        onClose={() => setDropping(null)}
        onConfirm={() => onDrop(dropping!.id)}
      >
        <p>Its notes won’t be imported. Your library won’t change.</p>
      </Confirm>
      <Confirm
        title="End this import?"
        open={isEnding}
        action="End it"
        onClose={() => setIsEnding(false)}
        onConfirm={onFinish}
      >
        <p>
          {sources.length - added === 1 ? "One source is" : `${sources.length - added} sources are`} not added
          yet. Their notes won’t be imported. Notes you’ve already added won’t change.
        </p>
      </Confirm>
    </div>
  );
}
