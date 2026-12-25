"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { BackLink } from "@/ui/back-link";
import { PageTop } from "@/ui/page-top";
import { api, messageOf } from "@/ui/api";
import { Button, Confirm, DiscardButton, Field, Message, Notice } from "@/ui/controls";
import { Loaded } from "@/ui/loaded";
import { PageHeader } from "@/features/help/client/page-header";
import { rescueFocus } from "@/ui/rescue-focus";
import { forgetDraft, hasDraft, useDraft } from "@/ui/use-draft";
import { type Resource, useResource } from "@/ui/use-resource";
import type { Subject } from "../shared/connections";
import { LinkedWriting } from "./linked-writing";
import { newKey, Reflections } from "./reflections";
import { WritingPicker } from "./writing-picker";

export function SubjectPageView({ id }: { id: string }) {
  const resource = useResource<Subject>(`/subjects/${id}`);
  return (
    <>
      <PageTop back={<BackLink home="/notes?tab=subjects" />} />
      <Loaded resource={resource} what="this subject">
        {(subject) => <Detail subject={subject} resource={resource} />}
      </Loaded>
    </>
  );
}

function Detail({ subject, resource }: { subject: Subject; resource: Resource<Subject> }) {
  const router = useRouter();
  const [renaming, setRenaming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [picking, setPicking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // A new main essay is also a new link, so the list below loads again.
  const [version, setVersion] = useState(0);
  const main = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const renamed = useRef(false);
  useEffect(() => {
    if (renamed.current && !renaming) heading.current?.focus();
    renamed.current = renaming;
  }, [renaming]);
  const change = async (body: object, done: string) => {
    setError(null);
    setNotice(null);
    try {
      resource.set(await api<Subject>("PATCH", `/subjects/${subject.id}`, body));
      setNotice(done);
      return true;
    } catch (reason) {
      setError(messageOf(reason));
      return false;
    }
  };
  const choose = async (mainEssayId: string | null) => {
    const done = mainEssayId ? "Main essay chosen." : "No main essay now. The essay is still linked.";
    if (await change({ mainEssayId }, done)) setVersion((current) => current + 1);
    rescueFocus(() => main.current?.querySelector("button"));
  };
  const remove = async () => {
    try {
      await api("DELETE", `/subjects/${subject.id}`);
      forgetDraft(newKey({ kind: "subject", id: subject.id }));
      forgetDraft(`subject:${subject.id}`);
      router.push("/notes?tab=subjects");
    } catch (reason) {
      setError(messageOf(reason));
    }
  };
  return (
    <>
      {renaming ? (
        <Rename
          subject={subject}
          onClose={() => setRenaming(false)}
          onSave={(name) => change({ name }, "Subject renamed. Its links are unchanged.")}
        />
      ) : (
        <PageHeader
          title={subject.name}
          icon="subject"
          headingRef={heading}
          joined
          actions={
            <>
              <Button onClick={() => setRenaming(true)}>Rename</Button>
              <Button onClick={() => setDeleting(true)}>Delete</Button>
            </>
          }
        />
      )}
      <Notice>{notice}</Notice>
      {error && <Message tone="bad">{error}</Message>}
      <section ref={main} className="panel stack-tight" aria-labelledby="main-essay">
        <h2 id="main-essay">Main essay</h2>
        {subject.mainEssay ? (
          <p>
            <Link href={`/essays/${subject.mainEssay.id}`}>{subject.mainEssay.title}</Link>
          </p>
        ) : (
          <p className="quiet">Choose the essay that says most about this subject.</p>
        )}
        <div className="row">
          <Button icon="essay" onClick={() => setPicking(true)}>
            {subject.mainEssay ? "Change main essay" : "Choose main essay"}
          </Button>
          {subject.mainEssay && <Button onClick={() => void choose(null)}>Remove as main essay</Button>}
        </div>
      </section>
      <section className="panel stack-tight" aria-labelledby="linked-writing">
        <h2 id="linked-writing">Linked writing</h2>
        <LinkedWriting key={version} kind="subject" id={subject.id} onChange={() => void resource.reload()} />
      </section>
      <section className="stack" aria-labelledby="reflections">
        <h2 id="reflections">Reflections</h2>
        <Reflections from={{ kind: "subject", id: subject.id }} />
      </section>
      <WritingPicker
        title="Choose the main essay"
        open={picking}
        kinds={["essay"]}
        onClose={() => setPicking(false)}
        onPick={({ id }) => void choose(id)}
      />
      <Confirm
        title={`Delete “${subject.name}”?`}
        open={deleting}
        action="Delete subject"
        onClose={() => setDeleting(false)}
        onConfirm={() => void remove()}
      >
        <p>
          The subject and its links go for good. Every Note, essay and reflection stays. Find the reflections
          again under All reflections.
        </p>
        {hasDraft(newKey({ kind: "subject", id: subject.id })) && (
          <p>The reflection you have not saved here is lost.</p>
        )}
      </Confirm>
    </>
  );
}

interface RenameProps {
  subject: Subject;
  onClose: () => void;
  onSave: (name: string) => Promise<boolean>;
}

function Rename({ subject, onClose, onSave }: RenameProps) {
  const draft = useDraft(`subject:${subject.id}`, { name: subject.name });
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  const close = () => {
    draft.clear();
    onClose();
  };
  return (
    <form
      className="row row-end"
      aria-label="Rename subject"
      onSubmit={(event) => {
        event.preventDefault();
        if (busy) return;
        setBusy(true);
        void onSave(draft.value.name).then((ok) => (ok ? close() : setBusy(false)));
      }}
    >
      <Field label="Name">
        {(control) => (
          <input
            {...control}
            ref={input}
            required
            maxLength={120}
            autoComplete="off"
            value={draft.value.name}
            onChange={(event) => !busy && draft.set({ name: event.target.value })}
          />
        )}
      </Field>
      <Button type="submit" kind="primary" busy={busy}>
        Save name
      </Button>
      <DiscardButton dirty={draft.dirty} label="Cancel" idle="Cancel" busy={busy} onDiscard={close}>
        The subject keeps its name.
      </DiscardButton>
      {draft.outdated && (
        <Message tone="warn">
          It was renamed to “{subject.name}” somewhere else. Saving replaces that.
        </Message>
      )}
    </form>
  );
}
