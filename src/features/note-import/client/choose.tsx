"use client";

import { type DragEvent, useEffect, useRef, useState } from "react";
import { api, ApiError, messageOf } from "@/ui/api";
import { Button, Confirm, Field, Message } from "@/ui/controls";
import { download } from "@/ui/download";
import { Icon } from "@/ui/icon";
import { rescueFocus } from "@/ui/rescue-focus";
import { useDraft } from "@/ui/use-draft";
import { useResource } from "@/ui/use-resource";
import { EXAMPLE, EXAMPLE_NAME, GUIDES } from "../shared/guides";
import { countNotes, type FolderFile, type FolderView, type Review } from "../shared/review";
import { accept, pack, type Picked, refusalOf, sortFiles } from "./upload";

interface ChooseProps {
  last: Review | null;
  onLast: () => void;
  onRead: (review: Review) => void;
  onContinue: () => void;
}

/** Start an import from the folder, from files or from pasted text. */
export function Choose({ last, onLast, onRead, onContinue }: ChooseProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [replacing, setReplacing] = useState<((replace: boolean) => Promise<Review>) | null>(null);
  const start = async (send: (replace: boolean) => Promise<Review>, replace = false) => {
    setBusy(true);
    setError(null);
    try {
      onRead(await send(replace));
    } catch (reason) {
      if (reason instanceof ApiError && reason.code === "import_open") setReplacing(() => send);
      else setError(messageOf(reason));
      setBusy(false);
    }
  };
  const read = (files: Picked[]) => {
    const refusal = refusalOf(files);
    if (refusal) return setError(refusal);
    const body = pack(files);
    void start((replace) => api("POST", `/note-imports${replace ? "?replace=yes" : ""}`, body));
  };
  const readFolder = () =>
    void start((replace) => api("POST", `/note-imports/folder/review${replace ? "?replace=yes" : ""}`, {}));
  return (
    <>
      <div className="import-start">
        <section className="panel stack" aria-labelledby="import-from">
          <h2 id="import-from">Your import folder</h2>
          <ImportFolder busy={busy} onReview={readFolder} />
          <p className="import-or quiet small" aria-hidden="true">
            or
          </p>
          <OtherWays busy={busy} onRead={read} onError={setError} />
          {error && <Message tone="bad">{error}</Message>}
          {last && (
            <p className="row small quiet">
              Last import: {countNotes(last.outcome?.added ?? last.added)}
              <Button kind="quiet" onClick={onLast}>
                See it
              </Button>
            </p>
          )}
        </section>
        <Guides />
      </div>
      <Confirm
        title="Another import is waiting"
        open={replacing !== null}
        action="Replace it"
        cancel="Continue it"
        onClose={() => {
          setReplacing(null);
          onContinue();
        }}
        onConfirm={() => void start(replacing!, true)}
      >
        <p>You started a review and did not finish it. Replacing it loses the changes you made there.</p>
      </Confirm>
    </>
  );
}

const STATE: Record<FolderFile["state"], string> = {
  new: "New",
  changed: "Changed",
  imported: "Imported",
  unreadable: "Cannot be read",
};
const MOST_FILES = 50;

function ImportFolder({ busy, onReview }: { busy: boolean; onReview: () => void }) {
  const folder = useResource<FolderView>("/note-imports/folder");
  const [problem, setProblem] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const { reload, set } = folder;
  // Readers add files in another window, so look again when they come back.
  useEffect(() => {
    const look = () => void (document.visibilityState === "visible" && reload());
    window.addEventListener("focus", look);
    return () => window.removeEventListener("focus", look);
  }, [reload]);
  const view = folder.data;
  const files = view?.files ?? [];
  const waiting = files.filter(({ state }) => state === "new" || state === "changed");
  const notes = waiting.reduce((total, file) => total + file.fresh, 0);
  const open = async () => {
    setProblem(null);
    try {
      set(await api<FolderView>("POST", "/note-imports/folder/open", {}));
    } catch (reason) {
      setProblem(messageOf(reason));
    }
  };
  const failure = problem ?? view?.problem ?? folder.error;
  return (
    <>
      <p>Put text or Markdown files here, then come back.</p>
      {view && (
        <p className="import-path row">
          <Icon name="folder" />
          <code>{view.path}</code>
          <Button
            kind="quiet"
            icon="copy"
            iconOnly="Copy the folder’s address"
            onClick={() =>
              void navigator.clipboard.writeText(view.path).then(
                () => setSaid("The address is copied."),
                () => setSaid("Copying did not work. Select the address and copy it."),
              )
            }
          />
        </p>
      )}
      <div className="row">
        <Button icon="folder-open" onClick={() => void open()}>
          Open folder
        </Button>
        <Button
          kind="quiet"
          icon="refresh"
          busy={folder.loading}
          onClick={() => void reload().then(() => setSaid("The list is up to date."))}
        >
          Check again
        </Button>
        <span role="status" className="small quiet">
          {said}
        </span>
      </div>
      {failure && <Message tone="bad">{failure}</Message>}
      {files.length > 0 && (
        <ul className="import-files" aria-label="Files in the folder">
          {files.slice(0, MOST_FILES).map(({ name, state, notes: held, fresh, reason }) => (
            <li key={name} data-state={state}>
              <Icon name="file" />
              <span className="grow">
                {name}
                {reason && <span className="small quiet import-why">{reason}</span>}
              </span>
              {state !== "unreadable" && (
                <span className="quiet">
                  {state === "changed" ? `${fresh} new of ${countNotes(held)}` : countNotes(held)}
                </span>
              )}
              <span className="import-state small">{STATE[state]}</span>
            </li>
          ))}
          {files.length > MOST_FILES && (
            <li className="quiet">and {(files.length - MOST_FILES).toLocaleString("en")} more files</li>
          )}
        </ul>
      )}
      {waiting.length > 0 && (
        <div>
          <Button kind="primary" busy={busy} onClick={onReview}>
            {busy ? "Reading…" : `Review ${countNotes(notes)}`}
          </Button>
        </div>
      )}
    </>
  );
}

interface OtherWaysProps {
  busy: boolean;
  onRead: (files: Picked[]) => void;
  onError: (error: string | null) => void;
}

function OtherWays({ busy, onRead, onError }: OtherWaysProps) {
  const input = useRef<HTMLInputElement>(null);
  const paste = useDraft("note-import:paste", { text: "" });
  const [pasting, setPasting] = useState(paste.restored);
  const [over, setOver] = useState(false);
  const area = useRef<HTMLFormElement>(null);
  const take = (files: File[]) => {
    onError(null);
    const { ready, skipped } = sortFiles(files);
    if (skipped.length) {
      const names = skipped.slice(0, 3).join(", ");
      return onError(
        `Only .md, .markdown and .txt files can be read for now, so nothing was read. Leave out ${names}${skipped.length > 3 ? ` and ${skipped.length - 3} more` : ""}. A whole folder can go into your import folder.`,
      );
    }
    if (ready.length) onRead(ready);
  };
  const drop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    if (!busy) take([...event.dataTransfer.files]);
  };
  return (
    <>
      <div
        className="import-drop row"
        data-over={over || undefined}
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
      >
        <Button
          icon="paste"
          aria-expanded={pasting}
          onClick={() => {
            setPasting(!pasting);
            if (!pasting) requestAnimationFrame(() => area.current?.querySelector("textarea")?.focus());
          }}
        >
          Paste text
        </Button>
        <Button icon="upload" busy={busy} onClick={() => input.current?.click()}>
          Choose files
        </Button>
        <span className="small quiet">or drop them here</span>
        <input
          ref={input}
          type="file"
          multiple
          hidden
          accept={accept}
          aria-label="Files to import"
          onChange={(event) => {
            const files = [...(event.target.files ?? [])];
            // Choosing the same file again counts as a new choice.
            event.target.value = "";
            take(files);
          }}
        />
      </div>
      {pasting && (
        <form
          ref={area}
          className="stack-tight"
          aria-label="Paste text"
          onSubmit={(event) => {
            event.preventDefault();
            if (busy) return;
            onRead([{ name: "Pasted text", content: new Blob([paste.value.text]), pasted: true }]);
          }}
        >
          <Field label="Your notes" hint="Start each one with ## and a name to keep them apart.">
            {(control) => (
              <textarea
                {...control}
                className="import-paste"
                dir="auto"
                required
                value={paste.value.text}
                onChange={(event) => paste.set({ text: event.target.value })}
              />
            )}
          </Field>
          <div className="row">
            <Button type="submit" kind="primary" busy={busy}>
              Review
            </Button>
            <Button
              onClick={() => {
                paste.clear();
                setPasting(false);
                rescueFocus(() => document.querySelector<HTMLElement>(".import-drop button"));
              }}
            >
              Clear
            </Button>
          </div>
        </form>
      )}
    </>
  );
}

function Guides() {
  const [said, setSaid] = useState<string | null>(null);
  return (
    <div className="stack">
      <section className="stack-tight" aria-labelledby="import-guides">
        <h2 id="import-guides">How to bring notes in</h2>
        {GUIDES.map((guide) => (
          <details key={guide.id} className="import-guide" name="import-guide">
            <summary>
              <strong>{guide.title}</strong> <span className="quiet">{guide.aside}</span>
            </summary>
            <div className="stack-tight">
              <ol>
                {guide.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
              {guide.after && <p className="quiet">{guide.after}</p>}
            </div>
          </details>
        ))}
      </section>
      <section className="stack-tight" aria-labelledby="import-example">
        <h2 id="import-example">How a file is read</h2>
        <p>
          Lines such as <code>book:</code> attach the Notes below them. Each heading starts a Note, and{" "}
          <code>&gt;</code> marks a Quote.
        </p>
        {/* Focusable, because a narrow window scrolls it sideways. */}
        <pre className="import-example" tabIndex={0} role="region" aria-label="An example file">
          {EXAMPLE}
        </pre>
        <div className="row">
          <Button
            kind="quiet"
            icon="copy"
            onClick={() =>
              void navigator.clipboard.writeText(EXAMPLE).then(
                () => setSaid("The example is copied."),
                () => setSaid("Copying did not work. Download it instead."),
              )
            }
          >
            Copy the example
          </Button>
          <Button
            kind="quiet"
            icon="download"
            onClick={() => download(new Blob([EXAMPLE], { type: "text/markdown" }), EXAMPLE_NAME)}
          >
            Download it
          </Button>
          <span role="status" className="small quiet">
            {said}
          </span>
        </div>
      </section>
    </div>
  );
}
