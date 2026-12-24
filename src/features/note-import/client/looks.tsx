"use client";

import { useEffect, useRef } from "react";
import { Loaded } from "@/ui/loaded";
import { ActionMenu } from "@/ui/menu";
import { useResource } from "@/ui/use-resource";
import { type Change, countNotes, type Looks as LooksView } from "../shared/review";
import type { Actions } from "./use-review";

/** What the app cannot tell from the text. Everything here has an answer already, so nothing waits for it. */
export function Looks({ actions }: { actions: Actions }) {
  const { review, send } = actions;
  const resource = useResource<LooksView>(`/note-imports/${review.id}/looks`);
  const { reload } = resource;
  const first = useRef(review.generation);
  useEffect(() => {
    if (review.generation !== first.current) void reload();
    first.current = review.generation;
  }, [review.generation, reload]);
  const change = (rows: number[], next: Change, done: string) =>
    void send("change", { rows, change: next }, done).catch(actions.fail);
  return (
    <Loaded resource={resource} what="what to look at">
      {({ generation, paragraphs, speakers, more }) => {
        // The places can mean other Quotes since a change.
        const unavailable = generation === review.generation ? undefined : "This list is being read again.";
        if (!paragraphs.length && !speakers.length) return null;
        return (
          <section className="panel stack" aria-labelledby="import-looks">
            <h2 id="import-looks">Worth a look</h2>
            {speakers.length > 0 && (
              <>
                <h3>Whose words are these?</h3>
                <ul className="import-works">
                  {speakers.map(({ chapter, name, author, rows, said }) => {
                    const maker = author || "The author";
                    return (
                      <li key={`${chapter} ${author}`}>
                        <strong>“{chapter}”</strong>
                        <span className="quiet">{countNotes(rows.length)}</span>
                        <ActionMenu
                          className="import-choice"
                          choice
                          label={`Whose words are in “${chapter}”`}
                          text={said === null ? "Different people" : said || maker}
                          items={[
                            {
                              label: maker,
                              checked: said === "",
                              unavailable,
                              onSelect: () =>
                                change(rows, { set: "speaker", to: "" }, `The words are ${maker}’s.`),
                            },
                            {
                              label: name,
                              checked: said === name,
                              unavailable,
                              onSelect: () =>
                                change(rows, { set: "speaker", to: name }, `The words are ${name}’s.`),
                            },
                          ]}
                        />
                        <span className="small quiet">
                          For only some of them, select those and choose More, then Said by.
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
            {paragraphs.length > 0 && (
              <>
                <h3>Long Quotes with several paragraphs</h3>
                <ul className="import-works import-long">
                  {paragraphs.map(({ position, starts, count, split }) => (
                    <li key={position}>
                      <details>
                        <summary>{starts[0]}</summary>
                        <ol className="small quiet stack-tight">
                          {starts.map((start, index) => (
                            <li key={index}>{start}</li>
                          ))}
                        </ol>
                      </details>
                      <span className="quiet">{count} paragraphs</span>
                      <ActionMenu
                        className="import-choice"
                        choice
                        label={`How to import “${starts[0]}”`}
                        text={split ? `${count} Quotes` : "One Quote"}
                        items={[
                          {
                            label: "One Quote",
                            checked: !split,
                            unavailable,
                            onSelect: () =>
                              change([position], { set: "split", to: false }, "It stays one Quote."),
                          },
                          {
                            label: `${count} Quotes, one for each paragraph`,
                            checked: split,
                            unavailable,
                            onSelect: () =>
                              change([position], { set: "split", to: true }, `It becomes ${count} Quotes.`),
                          },
                        ]}
                      />
                    </li>
                  ))}
                </ul>
                {more > 0 && (
                  <p className="small quiet">
                    {more.toLocaleString("en")} more are not listed. Select them below and choose More to
                    divide them.
                  </p>
                )}
              </>
            )}
          </section>
        );
      }}
    </Loaded>
  );
}
