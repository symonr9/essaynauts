"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button, Field } from "@/ui/controls";
import { Paged } from "@/ui/paged";
import { useKept } from "@/ui/use-kept";
import { useResource } from "@/ui/use-resource";
import { TIER_LABEL } from "../shared/random";
import {
  JOURNAL_SORTS,
  type JournalPage,
  type JournalSort,
  shownName,
  type Specimen,
} from "../shared/worlds";
import { Portrait } from "./art";
import { Settling } from "./settling";
import { Options } from "./worlds-page";

interface Filters {
  q: string;
  kind: string;
  book: string;
  /** Days as the reader's calendar shows them. Both are included. */
  since: string;
  until: string;
  sort: JournalSort;
}
const START: Filters = { q: "", kind: "", book: "", since: "", until: "", sort: "found" };
const KINDS = [
  { value: "", label: "Flora and Fauna" },
  { value: "flora", label: "Flora" },
  { value: "fauna", label: "Fauna" },
];
const HOMES = [
  { value: "", label: "Anywhere" },
  { value: "none", label: "No book" },
];

/** The moment a day begins on this device, some days later. */
function startOf(day: string, later = 0): string {
  const at = new Date(`${day}T00:00`);
  if (Number.isNaN(at.getTime())) return "";
  at.setDate(at.getDate() + later);
  return at.toISOString();
}

export function JournalPageView() {
  const [shown, setShown] = useKept<Filters>("journal:shown", START);
  const [filters, setFilters] = useState(shown);
  const change = (next: Partial<Filters>) => setFilters((current) => ({ ...current, ...next }));
  const filtered = JSON.stringify(shown) !== JSON.stringify(START);
  const { data, reload } = useResource<{ homes: { id: string; title: string }[] }>("/homes");
  const homes = [...HOMES, ...(data?.homes ?? []).map(({ id, title }) => ({ value: id, label: title }))];
  const asked = { ...shown, since: startOf(shown.since), until: startOf(shown.until, 1) };
  const query = new URLSearchParams(Object.entries(asked).filter(([, value]) => value));
  return (
    <>
      <div className="row row-between">
        <h1>Field Journal</h1>
        <Link className="button" href="/worlds">
          Open your worlds
        </Link>
      </div>
      <p className="quiet">Every plant and creature you have found, with your own observations.</p>
      <search>
        <form
          className="panel filters"
          aria-label="Find discoveries"
          onSubmit={(event) => {
            event.preventDefault();
            setShown(filters);
          }}
        >
          <Field label="Name, book or observation">
            {(control) => (
              <input
                {...control}
                type="search"
                autoComplete="off"
                value={filters.q}
                onChange={(event) => change({ q: event.target.value })}
              />
            )}
          </Field>
          <Field label="Kind">
            {(control) => (
              <select
                {...control}
                value={filters.kind}
                onChange={(event) => change({ kind: event.target.value })}
              >
                <Options options={KINDS} />
              </select>
            )}
          </Field>
          <Field label="Home">
            {(control) => (
              <select
                {...control}
                value={filters.book}
                onChange={(event) => change({ book: event.target.value })}
              >
                <Options options={homes} />
              </select>
            )}
          </Field>
          <Field label="Found from">
            {(control) => (
              <input
                {...control}
                type="date"
                value={filters.since}
                onChange={(event) => change({ since: event.target.value })}
              />
            )}
          </Field>
          <Field label="Found until">
            {(control) => (
              <input
                {...control}
                type="date"
                value={filters.until}
                onChange={(event) => change({ until: event.target.value })}
              />
            )}
          </Field>
          <Field label="Sort by">
            {(control) => (
              <select
                {...control}
                value={filters.sort}
                onChange={(event) => change({ sort: event.target.value as JournalSort })}
              >
                <Options options={JOURNAL_SORTS} />
              </select>
            )}
          </Field>
          <div className="row">
            <Button type="submit" icon="search">
              Show discoveries
            </Button>
            {filtered && (
              <Button
                onClick={(event) => {
                  event.currentTarget.form?.querySelector("input")?.focus();
                  setFilters(START);
                  setShown(START);
                }}
              >
                Clear filters
              </Button>
            )}
          </div>
        </form>
      </search>
      <Settling>
        <OnShow run={reload} />
        <Paged<JournalPage> path={`/journal?${query}`} what="discoveries">
          {({ specimens }) =>
            specimens.length ? (
              <SpecimenList specimens={specimens} />
            ) : (
              <p className="empty quiet">
                {filtered
                  ? "No discoveries match. Change the search, then choose Show discoveries."
                  : "Start a book to find your first plant. Reach the minimum length in an essay, then choose Unlock Fauna to find its creature."}
              </p>
            )
          }
        </Paged>
      </Settling>
    </>
  );
}

/** Designs may have just given more books their first resident. */
function OnShow({ run }: { run: () => Promise<void> }) {
  useEffect(() => void run(), [run]);
  return null;
}

export const KIND_LABEL: Record<Specimen["kind"], string> = { flora: "Flora", fauna: "Fauna" };

export function SpecimenList({ specimens }: { specimens: Specimen[] }) {
  return (
    <ul className="grid">
      {specimens.map((specimen) => (
        <li key={specimen.id} className="card specimen-card">
          <span className="sky">
            <Portrait specimen={specimen} size="medium" />
          </span>
          <div className="stack-tight">
            <p className="serif">
              <Link href={`/journal/${specimen.id}`}>{shownName(specimen)}</Link>
            </p>
            {specimen.nickname && <p className="small quiet">{specimen.name}</p>}
            <p className="small">
              {TIER_LABEL[specimen.tier]} {KIND_LABEL[specimen.kind]}
            </p>
            <p className="small quiet">{specimen.book?.title ?? "No book"}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}
