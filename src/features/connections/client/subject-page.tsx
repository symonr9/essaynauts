"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { BackLink } from "@/ui/back-link";
import { useWindow } from "@/ui/in-window";
import { InWindowPart, PageTop } from "@/ui/page-top";
import { api, messageOf } from "@/ui/api";
import { Button, Confirm, DiscardButton, Field, Message, Notice } from "@/ui/controls";
import { useEntered } from "@/ui/entered";
import { Loaded } from "@/ui/loaded";
import { PageHeader } from "@/features/help/client/page-header";
import { focusSoon, inFront, rescueFocus } from "@/ui/rescue-focus";
import { forgetDraft, hasDraft, useDraft, useHasDraft } from "@/ui/use-draft";
import { type Resource, useResource } from "@/ui/use-resource";
import { type Challenge, challenge } from "../shared/challenges";
import { MAX_CLAIM, type Subject } from "../shared/connections";
import { LinkedWriting } from "./linked-writing";
import { NEW_REFLECTION, newKey, Reflections, type Start } from "./reflections";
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
  const around = useWindow();
  const ids = useId();
  const [writing, setWriting] = useState<Start | null>(null);
  const [asked, setAsked] = useState<Challenge | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [picking, setPicking] = useState(false);
  const [linking, setLinking] = useState(false);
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
    rescueFocus(() =>
      around ? inFront().querySelector("[data-main-essay]") : main.current?.querySelector("button"),
    );
  };
  const remove = async () => {
    const from = window.location.pathname;
    try {
      await api("DELETE", `/subjects/${subject.id}`);
      forgetDraft(newKey({ kind: "subject", id: subject.id }));
      forgetDraft(`subject:${subject.id}`);
      if (around) around.close();
      else if (window.location.pathname === from) router.push("/notes?tab=subjects");
    } catch (reason) {
      setError(messageOf(reason));
    }
  };
  const mainLabel = subject.mainEssay ? "Change main essay" : "Choose main essay";
  const reflectLabel = useHasDraft(newKey({ kind: "subject", id: subject.id }))
    ? "Continue your reflection"
    : "Write a reflection";
  return (
    <>
      {renaming && (
        <Rename
          subject={subject}
          onClose={() => {
            setError(null);
            setRenaming(false);
          }}
          onSave={(name) => change({ name }, "Subject renamed. Its links are unchanged.")}
        />
      )}
      {/* The title also names the window. */}
      {(!renaming || around) && (
        <PageHeader
          title={subject.name}
          icon="subject"
          headingRef={heading}
          joined
          actions={
            !around && (
              <>
                <Button onClick={() => setRenaming(true)}>Rename</Button>
                <Button onClick={() => setDeleting(true)}>Delete</Button>
              </>
            )
          }
        />
      )}
      <InWindowPart slot="say">
        <Notice>{notice}</Notice>
        {error && <Message tone="bad">{error}</Message>}
      </InWindowPart>
      {around && !renaming && (
        <InWindowPart slot="foot">
          <div className="item-actions">
            <Button icon="edit" iconOnly="Rename" onClick={() => setRenaming(true)} />
            <div className="row add-row" role="group" aria-label="Add to this subject">
              <Button
                kind="quiet"
                icon="link"
                iconOnly="Link writing"
                data-link-writing=""
                onClick={() => setLinking(true)}
              />
              <Button
                kind="quiet"
                icon="essay"
                data-main-essay=""
                aria-label={mainLabel}
                data-tip={mainLabel}
                onClick={() => setPicking(true)}
              >
                <span>{mainLabel}</span>
              </Button>
              <Button
                kind="quiet"
                icon="reflect"
                data-write=""
                aria-label={`Reflect: ${reflectLabel.toLowerCase()}`}
                data-tip={reflectLabel}
                onClick={() => {
                  setWriting({});
                  focusSoon(NEW_REFLECTION);
                }}
              >
                <span>Reflect</span>
              </Button>
              <Button
                kind="quiet"
                icon="challenge"
                aria-label="Challenge my thinking"
                data-tip="Challenge my thinking"
                onClick={() => {
                  setAsked(challenge({ texts: [] }, MAX_CLAIM));
                  focusSoon("[data-question]");
                }}
              >
                <span>Challenge</span>
              </Button>
            </div>
            <Button icon="trash" iconOnly="Delete" data-last="" onClick={() => setDeleting(true)} />
          </div>
        </InWindowPart>
      )}
      <section ref={main} className="panel stack-tight" aria-labelledby={`${ids}-main-essay`}>
        <h2 id={`${ids}-main-essay`}>Main essay</h2>
        {subject.mainEssay ? (
          <p>
            <Link href={`/essays/${subject.mainEssay.id}`}>{subject.mainEssay.title}</Link>
          </p>
        ) : (
          <p className="quiet">Choose the essay that says most about this subject.</p>
        )}
        <div className="row">
          {!around && (
            <Button icon="essay" onClick={() => setPicking(true)}>
              {mainLabel}
            </Button>
          )}
          {subject.mainEssay && (
            <Button icon="close" iconOnly="Remove as main essay" onClick={() => void choose(null)} />
          )}
        </div>
      </section>
      <section className="panel stack-tight" aria-labelledby={`${ids}-linked-writing`}>
        <h2 id={`${ids}-linked-writing`}>Linked writing</h2>
        <LinkedWriting
          key={version}
          kind="subject"
          id={subject.id}
          asking={around ? [linking, setLinking] : undefined}
          onChange={() => void resource.reload()}
        />
      </section>
      <section className="stack" aria-labelledby={`${ids}-reflections`}>
        <h2 id={`${ids}-reflections`}>Reflections</h2>
        <Reflections
          from={{ kind: "subject", id: subject.id }}
          form={[writing, setWriting]}
          asked={[asked, setAsked]}
        />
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
  useEntered({ busy });
  const input = useRef<HTMLInputElement>(null);
  const formId = useId();
  useEffect(() => input.current?.focus(), []);
  const close = () => {
    draft.clear();
    onClose();
  };
  return (
    <form
      id={formId}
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
      <InWindowPart slot="foot">
        <div className="row">
          <Button type="submit" form={formId} kind="primary" busy={busy}>
            Save name
          </Button>
          <DiscardButton dirty={draft.dirty} label="Cancel" idle="Cancel" busy={busy} onDiscard={close}>
            The subject keeps its name.
          </DiscardButton>
        </div>
      </InWindowPart>
      {draft.outdated && (
        <Message tone="warn">
          It was renamed to “{subject.name}” somewhere else. Saving replaces that.
        </Message>
      )}
    </form>
  );
}
