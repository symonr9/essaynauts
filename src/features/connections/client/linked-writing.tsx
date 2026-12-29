"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api, messageOf } from "@/ui/api";
import { Button, Message, Notice } from "@/ui/controls";
import { focusRow, Paged } from "@/ui/paged";
import { inFront, rescueFocus } from "@/ui/rescue-focus";
import { useWindow } from "@/ui/in-window";
import { useProblem } from "@/ui/use-problem";
import type { Resource } from "@/ui/use-resource";
import { LINKABLE, type Linkable, type LinkedItem, type LinkedPage } from "../shared/connections";
import { type Picked, WritingPicker } from "./writing-picker";

export const ADDRESS: Record<Linkable, string> = { note: "/notes", essay: "/essays", subject: "/subjects" };

interface LinkedWritingProps {
  kind: Linkable;
  id: string;
  readOnly?: boolean;
  /** Lets the page open the question of what to link from its own button. */
  asking?: [boolean, (isAsking: boolean) => void];
  /** Something was linked or unlinked. */
  onChange?: () => void;
  /** Shows a failure that arrives after this list has closed. */
  onLate?: (text: string) => void;
}

/** What this record is linked to. The same link shows on the other record too. */
export function LinkedWriting({ kind, id, readOnly, asking, onChange, onLate }: LinkedWritingProps) {
  const own = useState(false);
  const [picking, setPicking] = asking ?? own;
  // The foot of a window holds that button.
  const isInFoot = useWindow() !== null && asking !== undefined;
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useProblem(onLate);
  const list = useRef<HTMLUListElement>(null);
  const area = useRef<HTMLDivElement>(null);
  // The button that asked for this section is gone, so focus waits here while the list loads.
  const wasAsked = useRef(picking && !isInFoot);
  useEffect(() => {
    if (wasAsked.current) area.current?.focus();
  }, []);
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
    <div className="stack-tight focus-target" ref={area} tabIndex={-1}>
      <Notice>{notice}</Notice>
      {error && <Message tone="bad">{error}</Message>}
      <Paged<LinkedPage>
        path={path}
        what="links"
        line={(count) => (
          <div className="row line-end">
            {count}
            {!readOnly && !isInFoot && (
              <Button
                icon="link"
                iconOnly="Link writing"
                data-link-writing=""
                onClick={() => setPicking(true)}
              />
            )}
          </div>
        )}
      >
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
                      icon="close"
                      iconOnly={`Unlink ${item.title.slice(0, 60)}`}
                      onClick={() => remove(resource, item, position)}
                    />
                  )}
                </li>
              ))}
            </ul>
            <WritingPicker
              title="Link writing"
              open={picking}
              kinds={kind === "subject" ? ["note", "essay", "subject"] : [...LINKABLE].reverse()}
              self={{ kind, id }}
              onClose={() => {
                setPicking(false);
                rescueFocus(() =>
                  (isInFoot ? inFront() : area.current)?.querySelector("[data-link-writing]"),
                );
              }}
              onPick={(picked) => void add(first, picked)}
            />
          </>
        )}
      </Paged>
    </div>
  );
}
