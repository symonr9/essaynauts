"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { api, messageOf } from "@/ui/api";
import { Button, Message, Notice } from "@/ui/controls";
import { focusRow, Paged } from "@/ui/paged";
import { useProblem } from "@/ui/use-problem";
import type { Resource } from "@/ui/use-resource";
import { LINKABLE, type Linkable, type LinkedItem, type LinkedPage } from "../shared/connections";
import { type Picked, WritingPicker } from "./writing-picker";

export const ADDRESS: Record<Linkable, string> = { note: "/notes", essay: "/essays", subject: "/subjects" };

interface LinkedWritingProps {
  kind: Linkable;
  id: string;
  readOnly?: boolean;
  /** Something was linked or unlinked. */
  onChange?: () => void;
  /** Shows a failure that arrives after this list has closed. */
  onLate?: (text: string) => void;
}

/** What this record is linked to. The same link shows on the other record too. */
export function LinkedWriting({ kind, id, readOnly, onChange, onLate }: LinkedWritingProps) {
  const [picking, setPicking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useProblem(onLate);
  const list = useRef<HTMLUListElement>(null);
  const path = `/linked/${kind}/${id}`;
  const run = async (reload: () => Promise<void>, work: () => Promise<unknown>, done: string) => {
    setError(null);
    setNotice(null);
    try {
      await work();
      await reload();
      setNotice(done);
      onChange?.();
      return true;
    } catch (reason) {
      setError(messageOf(reason));
      return false;
    }
  };
  const add = (first: () => Promise<void>, picked: Picked) =>
    run(first, () => api("POST", path, picked), "Linked. It shows on both.");
  const remove = (links: Resource<LinkedPage>, item: LinkedItem, position: number) =>
    void run(
      links.reload,
      () => api("DELETE", `${path}/${item.id}`),
      item.main
        ? "Unlinked. Nothing was deleted, and the subject has no main essay now."
        : "Unlinked. Nothing was deleted.",
    ).then((ok) => ok && focusRow(list.current, position));
  return (
    <div className="stack-tight">
      <Notice>{notice}</Notice>
      {error && <Message tone="bad">{error}</Message>}
      <Paged<LinkedPage> path={path} what="links">
        {({ links }, resource, first) => (
          <>
            <ul className="stack-tight focus-target" ref={list} tabIndex={-1} aria-label="Linked writing">
              {links.map((item, position) => (
                <li key={item.id} className="row row-between">
                  <span className="clamp">
                    <Link href={`${ADDRESS[item.kind]}/${item.recordId}`}>{item.title}</Link>
                    <span className="small quiet"> {item.detail}</span>
                  </span>
                  {!readOnly && (
                    <Button
                      aria-label={`Unlink ${item.title.slice(0, 60)}`}
                      onClick={() => remove(resource, item, position)}
                    >
                      Unlink
                    </Button>
                  )}
                </li>
              ))}
            </ul>
            {!readOnly && (
              <div>
                <Button icon="link" onClick={() => setPicking(true)}>
                  Link writing
                </Button>
              </div>
            )}
            <WritingPicker
              title="Link writing"
              open={picking}
              kinds={kind === "subject" ? ["note", "essay", "subject"] : [...LINKABLE].reverse()}
              self={{ kind, id }}
              onClose={() => setPicking(false)}
              onPick={(picked) => void add(first, picked)}
            />
          </>
        )}
      </Paged>
    </div>
  );
}
