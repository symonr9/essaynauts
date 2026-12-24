"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { iconFor } from "@/app/shell/destinations";
import { type AnswerSettings, canAnswer, providerLabel } from "@/features/answers/shared/answers";
import { PageHeader } from "@/features/help/client/page-header";
import { api, ApiError, messageOf } from "@/ui/api";
import { Button, Field, Message } from "@/ui/controls";
import { rescueFocus } from "@/ui/rescue-focus";
import { useDraft } from "@/ui/use-draft";
import { useResource } from "@/ui/use-resource";
import { type AddInput, type Proposal } from "../shared/import";
import { ReviewNotes } from "./review-notes";

interface Work {
  text: string;
  proposal: Proposal | null;
  /** What was sent to be added, until the server says what became of it. */
  sent: AddInput | null;
}
const EMPTY: Work = { text: "", proposal: null, sent: null };
const count = (total: number) => `${total} ${total === 1 ? "Note" : "Notes"}`;

/** Paste notes, check what they became, and add them. The review stays in this tab until it is added or dropped. */
export function NoteImportPage() {
  const draft = useDraft<Work>("note-import", EMPTY);
  const { text, proposal, sent } = draft.value;
  const [added, setAdded] = useState<string[] | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const stage = added ? "done" : proposal ? "review" : "paste";
  const before = useRef(stage);
  useEffect(() => {
    // The button that led here is gone.
    if (before.current !== stage) heading.current?.focus();
    before.current = stage;
  }, [stage]);
  const title = {
    paste: "Import notes",
    review: "Review your notes",
    done: `${count(added?.length ?? 0)} added`,
  }[stage];
  const add = async (next: AddInput) => {
    // After a lost reply the same request goes again. Changes made since could miss what is already saved.
    const input = sent ?? next;
    draft.set({ sent: input });
    try {
      await api("POST", "/note-import", input);
    } catch (reason) {
      const status = reason instanceof ApiError ? reason.status : 0;
      // Without an answer from the server, nobody knows yet whether they were saved.
      if (status !== 0 && !(sent && (status === 401 || status === 403 || status >= 500)))
        draft.set({ sent: null });
      throw reason;
    }
    setAdded(input.notes.map(({ id }) => id));
    draft.clear();
  };
  return (
    <>
      <PageHeader title={title} icon={iconFor("/notes")} help="notes" back="/notes" headingRef={heading} />
      {added ? (
        <Done ids={added} onAgain={() => setAdded(null)} />
      ) : proposal ? (
        <ReviewNotes
          proposal={proposal}
          isSent={sent !== null}
          onChange={(change) =>
            draft.set((now) => ({ proposal: { ...now.proposal!, ...change(now.proposal!) } }))
          }
          onBack={() => draft.set({ proposal: null })}
          onAdd={add}
        />
      ) : (
        <Paste
          text={text}
          onText={(next) => draft.set({ text: next })}
          onSorted={(next) => draft.set({ proposal: next })}
        />
      )}
    </>
  );
}

interface PasteProps {
  text: string;
  onText: (text: string) => void;
  onSorted: (proposal: Proposal) => void;
}

function Paste({ text, onText, onSorted }: PasteProps) {
  const { data: settings } = useResource<AnswerSettings>("/answers");
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState<AbortController | null>(null);
  const request = useRef<AbortController | null>(null);
  const form = useRef<HTMLFormElement>(null);
  // Leaving the page stops the model, so it does not write for nobody.
  useEffect(() => () => request.current?.abort(), []);
  const hasModel = settings !== undefined && canAnswer(settings);
  const submit = () => form.current?.querySelector<HTMLElement>("[type=submit]");
  const sort = async (isPlain: boolean) => {
    if (running) return;
    if (!text.trim()) return setError("Paste some notes first.");
    const control = new AbortController();
    request.current = control;
    setRunning(control);
    setError(null);
    try {
      const proposal = await api<Proposal>("POST", "/note-import/sort", { text, isPlain }, control.signal);
      if (!control.signal.aborted) onSorted(proposal);
    } catch (reason) {
      if (!control.signal.aborted) {
        setError(messageOf(reason));
        // The button that started or could stop this is gone.
        rescueFocus(submit);
      }
    } finally {
      setRunning(null);
    }
  };
  return (
    <form
      ref={form}
      className="stack import-paste"
      onSubmit={(event) => {
        event.preventDefault();
        void sort(!hasModel);
      }}
    >
      <Field
        label="Your notes"
        hint="Copy a note from iCloud.com or a page from Google Docs and paste it here. Start with the title and author of the book if there is one."
        error={error}
      >
        {(control) => (
          <textarea
            {...control}
            rows={14}
            readOnly={running !== null}
            value={text}
            onChange={(event) => {
              onText(event.target.value);
              setError(null);
            }}
          />
        )}
      </Field>
      {settings && (
        <p className="small quiet">
          {hasModel
            ? `${providerLabel(settings.provider)} reads your notes and suggests Quotes, Thoughts, works and tags. `
            : "Empty lines separate your notes. Lines that start with > become Quotes, and # makes a chapter. A model can also find works, speakers and tags. "}
          <Link href={hasModel ? "/settings#note-import" : "/settings#answers"}>
            {hasModel ? "Change how it sorts" : "Choose a model"}
          </Link>
        </p>
      )}
      <div className="row">
        <Button type="submit" kind="primary" busy={running !== null || !settings}>
          {running ? "Sorting…" : "Sort my notes"}
        </Button>
        {running && (
          <Button
            onClick={() => {
              running.abort();
              rescueFocus(submit);
            }}
          >
            Stop
          </Button>
        )}
        {error && hasModel && text.trim() && !running && (
          <Button
            onClick={() => {
              void sort(true);
              rescueFocus(submit);
            }}
          >
            Split at empty lines instead
          </Button>
        )}
      </div>
      <p role="status" className="small quiet">
        {running && hasModel ? "A long note can take a minute or two." : ""}
      </p>
    </form>
  );
}

function Done({ ids, onAgain }: { ids: string[]; onAgain: () => void }) {
  const [message, setMessage] = useState<{ tone: "good" | "bad"; text: string } | null>(null);
  const [isUndone, setIsUndone] = useState(false);
  const more = useRef<HTMLAnchorElement>(null);
  const undo = async () => {
    try {
      const { moved } = await api<{ moved: number }>("POST", "/note-import/undo", { ids });
      setIsUndone(true);
      rescueFocus(() => more.current);
      const kept = ids.length - moved;
      const rest = kept
        ? ` ${count(kept)} stayed, because you changed or moved ${kept === 1 ? "it" : "them"}.`
        : "";
      setMessage({
        tone: "good",
        text: `${count(moved)} moved to Trash.${rest} New works stay in your library.`,
      });
    } catch (reason) {
      setMessage({ tone: "bad", text: messageOf(reason) });
    }
  };
  return (
    <div className="stack">
      {message && <Message tone={message.tone}>{message.text}</Message>}
      <div className="row">
        <Link ref={more} className="button" data-kind="primary" href="/notes">
          See your Notes
        </Link>
        <Button onClick={onAgain}>Import more</Button>
        {!isUndone && <Button onClick={() => void undo()}>Undo this import</Button>}
      </div>
    </div>
  );
}
