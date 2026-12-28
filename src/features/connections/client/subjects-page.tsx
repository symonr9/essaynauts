"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, messageOf } from "@/ui/api";
import { readAgain } from "@/ui/changes";
import { Button, Field } from "@/ui/controls";
import { FilterBar } from "@/ui/filter-bar";
import { SearchBox } from "@/ui/search-box";
import { Paged } from "@/ui/paged";
import { useDraft } from "@/ui/use-draft";
import { useKept } from "@/ui/use-kept";
import type { Subject, SubjectPage } from "../shared/connections";

/** Every subject, with a form for a new one. */
export function AllSubjects() {
  const router = useRouter();
  const draft = useDraft("subject:new", { name: "" });
  const { name } = draft.value;
  const [query, setQuery] = useKept("subjects", "");
  const [search, setSearch] = useState(query);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const create = async () => {
    const from = window.location.pathname;
    setBusy(true);
    setError(null);
    try {
      const made = await api<Subject>("POST", "/subjects", { name });
      draft.clear();
      // The list stays on the page under the window, so it has to show the new one.
      readAgain();
      // Only if the reader is still here. The subject opens over this form, which is then ready for the next one.
      if (window.location.pathname === from) router.push(`/subjects/${made.id}`);
    } catch (reason) {
      setError(messageOf(reason));
    }
    setBusy(false);
  };
  return (
    <>
      <p className="quiet">A subject gathers your Notes and essays on one topic, such as trust or the sea.</p>
      <form
        className="row row-end"
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy) void create();
        }}
      >
        <Field label="New subject" error={error}>
          {(control) => (
            <input
              {...control}
              required
              maxLength={120}
              autoComplete="off"
              value={name}
              onChange={(event) => !busy && draft.set({ name: event.target.value })}
            />
          )}
        </Field>
        <Button type="submit" kind="primary" busy={busy}>
          Add subject
        </Button>
      </form>
      <FilterBar
        inTop
        label="Find subjects"
        keep="subjects"
        active={0}
        onSubmit={() => setQuery(search)}
        onClear={
          query
            ? () => {
                setSearch("");
                setQuery("");
              }
            : undefined
        }
        search={<SearchBox label="Search subjects" value={search} onChange={setSearch} />}
      />
      <Paged<SubjectPage> main path={`/subjects?q=${encodeURIComponent(query)}`} what="subjects">
        {({ subjects }) =>
          subjects.length ? (
            <ul className="grid">
              {subjects.map((subject) => (
                <li key={subject.id} className="card">
                  <Link href={`/subjects/${subject.id}`}>{subject.name}</Link>
                  <span className="small quiet">
                    {subject.links} {subject.links === 1 ? "link" : "links"}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty quiet">{query ? "No subject matches that." : "Your subjects appear here."}</p>
          )
        }
      </Paged>
    </>
  );
}
