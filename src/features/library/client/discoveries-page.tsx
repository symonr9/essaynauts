"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { iconFor } from "@/app/shell/destinations";
import { FoundSpecimen } from "@/features/worlds/client/essay-worlds";
import { planetPath } from "@/features/worlds/client/art";
import { nudgeDesigns } from "@/features/worlds/client/design-line";
import { freshJournal } from "@/features/worlds/client/journal-place";
import { settleAll } from "@/features/worlds/client/settling";
import { api, messageOf } from "@/ui/api";
import { readAgain } from "@/ui/changes";
import { Button, Message, Notice } from "@/ui/controls";
import { Loaded } from "@/ui/loaded";
import { PageHeader } from "@/features/help/client/page-header";
import { focusRow } from "@/ui/paged";
import { InWindowPart } from "@/ui/page-top";
import { rescueFocus } from "@/ui/rescue-focus";
import { useResource } from "@/ui/use-resource";
import type { Discovery, DiscoveryPage } from "../shared/library";

const FOUND: Record<Discovery["kind"], string> = {
  planet: "A new planet",
  started: "A plant from starting",
  finished: "A plant from finishing",
};
/** Such as "A new planet from Kindred". A hidden work is not named. */
const nameOf = ({ kind, title }: Discovery) =>
  title === null
    ? `${FOUND[kind]} from a hidden work`
    : `${FOUND[kind]}${kind === "planet" ? " from" : ""} ${title}`;
const things = (planets: number, flora: number) =>
  [planets && `${planets} ${planets === 1 ? "planet" : "planets"}`, flora && `${flora} Flora`]
    .filter(Boolean)
    .join(" and ");

/** Discoveries that arrived with an import. Opening them changes nothing about what the reader owns. */
export function DiscoveriesPage() {
  const resource = useResource<DiscoveryPage>("/discoveries");
  const [revealed, setRevealed] = useState<Discovery[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const reveal = async (one: Discovery | null, position: number) => {
    setError(null);
    const before = resource.data!;
    try {
      const next = await api<DiscoveryPage>(
        "POST",
        one ? `/discoveries/${one.id}/reveal` : "/discoveries/reveal",
      );
      resource.set(next);
      if (one) setRevealed((current) => [one, ...current]);
      // A page under the window shows them once they have designs, also when the reader has closed it by then.
      settleAll().then(readAgain, () => {});
      // A planet that got its place earlier starts to form now that the reader opened it.
      nudgeDesigns();
      setNotice(
        one
          ? `${nameOf(one)}.`
          : `You revealed ${things(before.planets, before.flora)}. Find them on Planets and in the Field Journal.`,
      );
      if (next.planets + next.flora) focusRow(list.current, position);
      else rescueFocus(() => heading.current);
    } catch (reason) {
      setError(messageOf(reason));
    }
  };
  return (
    <>
      <PageHeader
        title="Discoveries"
        icon={iconFor("/library")}
        help="library"
        headingRef={heading}
        back="/library"
      />
      <InWindowPart slot="say">
        {error && <Message tone="bad">{error}</Message>}
        <Notice>{notice}</Notice>
      </InWindowPart>
      <Loaded resource={resource} what="discoveries">
        {({ discoveries, planets, flora }) =>
          planets + flora ? (
            <>
              <div className="row row-between">
                <p>{things(planets, flora)} from your library.</p>
                <InWindowPart slot="foot">
                  <Button kind="primary" onClick={() => void reveal(null, 0)}>
                    Reveal all
                  </Button>
                </InWindowPart>
              </div>
              <ul ref={list} tabIndex={-1} className="stack-tight focus-target">
                {discoveries.map((item, position) => (
                  <li key={item.id} className="card row row-between">
                    <span className="grow">{nameOf(item)}</span>
                    <Button
                      aria-label={`Reveal: ${nameOf(item)}`}
                      onClick={() => void reveal(item, position)}
                    >
                      Reveal
                    </Button>
                  </li>
                ))}
              </ul>
              {planets + flora > discoveries.length && (
                <p className="small quiet">Reveal these to see more.</p>
              )}
            </>
          ) : (
            <div className="empty stack-tight">
              <p className="quiet">That’s everything! You’ve seen all your discoveries.</p>
              <p className="row">
                <Link href="/library">Open your library</Link>
                <Link href={freshJournal("both")}>Open the Field Journal</Link>
              </p>
            </div>
          )
        }
      </Loaded>
      {revealed.length > 0 && (
        <section className="stack-tight" aria-label="Revealed now">
          <h2>Revealed now</h2>
          <ul className="stack-tight">
            {revealed.map((item) => (
              <li key={item.id} className="row">
                {item.kind === "planet" ? (
                  <Link href={planetPath(item.id)}>{nameOf(item)}</Link>
                ) : (
                  <>
                    <FoundSpecimen id={item.id} />
                    <span>{nameOf(item)}</span>
                  </>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
