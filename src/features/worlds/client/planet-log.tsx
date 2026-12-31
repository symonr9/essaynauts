"use client";

import Link from "next/link";
import { Fragment, useEffect, useId, useRef, useState } from "react";
import { useSettings } from "@/features/settings/client/settings-context";
import { shownDay } from "@/features/library/shared/dates";
import { Button } from "@/ui/controls";
import { Icon } from "@/ui/icon";
import { MoreHere, useMore } from "@/ui/use-more";
import type { LogEntry, LogPage, LogPart } from "../shared/planet-life";
import { live } from "./living";

/** A line of the log. Every name leads to its own page. */
export function LogLine({ parts }: { parts: LogPart[] }) {
  return parts.map((part, at) => (
    <Fragment key={at}>
      {typeof part === "string" ? (
        part
      ) : (
        <Link href={"find" in part ? `/journal/${part.find}` : `/library/${part.work}`}>{part.name}</Link>
      )}
    </Fragment>
  ));
}

const timeOf = (at: string) =>
  new Date(at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
function dayOf(at: string, now: Date) {
  const day = new Date(at).toDateString();
  if (day === now.toDateString()) return "Today";
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  return day === yesterday.toDateString() ? "Yesterday" : shownDay(at);
}
function byDay(entries: LogEntry[]) {
  const now = new Date();
  const days: { day: string; entries: LogEntry[] }[] = [];
  for (const entry of entries) {
    const day = dayOf(entry.at, now);
    if (days.at(-1)?.day !== day) days.push({ day, entries: [] });
    days.at(-1)!.entries.push(entry);
  }
  return days;
}

/** What has happened on one planet, newest first. */
export function PlanetLog({ id }: { id: string }) {
  const title = useId();
  const [isBig, setBig] = useState(false);
  const [hasLived, setLived] = useState(false);
  const [empty, setEmpty] = useState("");
  const { settings } = useSettings();
  const isOff = settings.planetLife === "off";
  useEffect(() => {
    let isHere = true;
    void live([id]).then(() => isHere && setLived(true));
    return () => void (isHere = false);
  }, [id]);
  return (
    <section className="panel stack-tight planet-log" aria-labelledby={title}>
      <div className="row row-between">
        <h2 id={title}>Log</h2>
        <Button
          kind="quiet"
          icon="star"
          iconOnly="Big moments only"
          aria-pressed={isBig}
          onClick={() => setBig(!isBig)}
        />
      </div>
      {isOff && (
        <p className="small quiet">
          Nothing new happens while <Link href="/settings#pace">Pace</Link> is off.
        </p>
      )}
      {/* It stays, so a filter that leaves nothing is said aloud. */}
      <p className="quiet" role="status">
        {hasLived ? empty : "Loading the log…"}
      </p>
      {hasLived && <Entries key={String(isBig)} id={id} isBig={isBig} onEmpty={setEmpty} />}
    </section>
  );
}

interface EntriesProps {
  id: string;
  isBig: boolean;
  onEmpty: (said: string) => void;
}

function Entries({ id, isBig, onEmpty }: EntriesProps) {
  const list = useMore<LogPage>(`/planets/${id}/log${isBig ? "?big=1" : ""}`);
  const entries = list.pages?.flatMap((page) => page.entries) ?? [];
  const box = useRef<HTMLDivElement>(null);
  const isEmpty = list.pages !== undefined && !entries.length;
  useEffect(() => {
    onEmpty(isEmpty ? (isBig ? "No big moments yet." : "Nothing has happened here yet.") : "");
    return () => onEmpty("");
  }, [isEmpty, isBig, onEmpty]);
  return (
    // It scrolls by itself, so the keyboard has to reach it.
    <div ref={box} className="planet-log-days" tabIndex={0} role="group" aria-label="Entries">
      {byDay(entries).map(({ day, entries: some }) => (
        <section key={day} className="stack-tight">
          <h3 className="small quiet">{day}</h3>
          <ul className="log-entries">
            {some.map((entry) => (
              <li key={entry.id} data-big={entry.isBig || undefined}>
                <span className="small quiet">
                  <time dateTime={entry.at}>{timeOf(entry.at)}</time>
                  {entry.isBig && (
                    <>
                      {" "}
                      <Icon name="star" />
                      <span className="visually-hidden">Big moment</span>
                    </>
                  )}
                </span>
                <span>
                  <LogLine parts={entry.parts} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <MoreHere list={list} what="entries" onlyOnPress={() => box.current} />
    </div>
  );
}
