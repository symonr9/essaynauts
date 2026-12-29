"use client";

import { type ReactNode, useRef, useState } from "react";
import { api, apiFile, messageOf } from "@/ui/api";
import { Button, Dialog, Field, Message, Notice } from "@/ui/controls";
import { download } from "@/ui/download";
import { Loaded } from "@/ui/loaded";
import { keepFocus, OnPage } from "@/ui/on-page";
import { Advanced } from "@/ui/setting-row";
import type { Resource } from "@/ui/use-resource";
import {
  BACKUP_EXTENSION,
  type BackupStatus,
  type CheckedRestore,
  DAILY_KEPT,
  type LibraryCounts,
  type PreparedBackup,
  EARLIER_KEPT,
} from "../shared/backup";

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: "long", timeStyle: "short" });
const plural = (total: number, one: string, many = `${one}s`) => `${total} ${total === 1 ? one : many}`;
const missingText = (missing: number) =>
  `${plural(missing, "picture")} couldn’t be included because ${missing === 1 ? "its file is" : "their files are"} missing or damaged.`;

type Result = { tone: "good" | "bad"; text: string } | null;

interface BackupPanelProps {
  resource: Resource<BackupStatus>;
  /** Shown after the backups, before the rarely needed settings. */
  children: ReactNode;
  /** Rarely needed settings of the page around it. */
  advanced: ReactNode;
  isAdvancedChanged: boolean;
}

/** Back up the whole library to one file, keep daily copies and bring a backup back. */
export function BackupPanel({ resource, children, advanced, isAdvancedChanged }: BackupPanelProps) {
  const restore = useRestore();
  const earlier = resource.data?.earlier ?? [];
  return (
    <>
      <MakeBackup />
      <Loaded resource={resource} what="your backups">
        {(status) => <Daily key={status.daily?.folder ?? ""} status={status} onChange={resource.set} />}
      </Loaded>
      <Restore restore={restore} />
      {children}
      <Advanced isChanged={isAdvancedChanged}>
        {advanced}
        {earlier.length > 0 && <Earlier earlier={earlier} restore={restore} />}
      </Advanced>
    </>
  );
}

function MakeBackup() {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result>(null);
  const run = async () => {
    setBusy(true);
    setResult(null);
    try {
      const { id, missing } = await api<PreparedBackup>("POST", "/backup");
      const day = new Date().toLocaleDateString("sv");
      download(await apiFile("GET", `/backup/files/${id}`), `essaynauts-backup-${day}${BACKUP_EXTENSION}`);
      setResult({
        tone: "good",
        text: [
          "Your backup is downloading. Keep a copy on another drive or device.",
          missing ? missingText(missing) : "",
        ]
          .join(" ")
          .trim(),
      });
    } catch (reason) {
      setResult({ tone: "bad", text: messageOf(reason) });
    }
    setBusy(false);
  };
  return (
    <section className="stack-tight" aria-labelledby="backup">
      <h3 id="backup" tabIndex={-1}>
        Back up now
      </h3>
      <p>Save your whole library in one file. Anyone with the file can open it, so keep it somewhere safe.</p>
      <Notice>
        {busy ? "Making your backup. This can take a while." : result?.tone === "good" && result.text}
      </Notice>
      {result?.tone === "bad" && <Message tone="bad">{result.text}</Message>}
      <div>
        <Button icon="download" kind="primary" busy={busy} onClick={() => void run()}>
          Download backup
        </Button>
      </div>
    </section>
  );
}

function Daily({ status, onChange }: { status: BackupStatus; onChange: (next: BackupStatus) => void }) {
  const { daily, suggested } = status;
  const [folder, setFolder] = useState(daily?.folder || suggested);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async (next: string | null) => {
    setBusy(true);
    setError(null);
    try {
      onChange(await api<BackupStatus>("PUT", "/backup/daily", { folder: next }));
      keepFocus("daily-backup");
    } catch (reason) {
      setError(messageOf(reason));
    }
    setBusy(false);
  };
  return (
    <section className="stack" aria-labelledby="daily-backup">
      <h3 id="daily-backup" tabIndex={-1}>
        Daily backup
      </h3>
      {daily?.problem && (
        <Message tone="warn">
          Your last daily backup failed. {daily.problem}{" "}
          {daily.lastAt && `The last one that worked is from ${when(daily.lastAt)}.`}
        </Message>
      )}
      {daily && !daily.problem && (
        <Message tone={daily.missing ? "warn" : "good"}>
          {daily.lastAt ? `On. Last backup: ${when(daily.lastAt)}.` : "On. Your first backup is on its way."}{" "}
          {daily.missing > 0 && missingText(daily.missing)}
        </Message>
      )}
      <form
        className="row row-end"
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy) void save(folder);
        }}
      >
        <Field
          label="Backup folder"
          hint={`Saves a backup each day you open Essaynauts and keeps the last ${DAILY_KEPT}. A folder that syncs or is on another drive is safest.`}
          error={error}
        >
          {(control) => (
            <input
              {...control}
              required
              autoComplete="off"
              spellCheck={false}
              maxLength={500}
              value={folder}
              data-long=""
              onChange={(event) => {
                setFolder(event.target.value);
                setError(null);
              }}
            />
          )}
        </Field>
        <Button type="submit" busy={busy}>
          {daily ? "Change folder" : "Turn on"}
        </Button>
        {daily && (
          <Button kind="quiet" busy={busy} onClick={() => void save(null)}>
            Turn off
          </Button>
        )}
      </form>
    </section>
  );
}

const CONTENTS: { key: keyof LibraryCounts; label: string }[] = [
  { key: "books", label: "Books and more" },
  { key: "notes", label: "Notes" },
  { key: "essays", label: "Essays" },
  { key: "images", label: "Pictures" },
];

type RestoreState = ReturnType<typeof useRestore>;

/** Checks a backup, asks before it replaces the library, and follows one restore at a time. */
function useRestore() {
  const [busy, setBusy] = useState<"checking" | "restoring" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checked, setChecked] = useState<CheckedRestore | null>(null);
  /** Where the reader asked, so a problem shows there. */
  const [asked, setAsked] = useState<"file" | "earlier">("file");
  const check = async (from: "file" | "earlier", ask: () => Promise<CheckedRestore>) => {
    setAsked(from);
    setBusy("checking");
    setError(null);
    try {
      setChecked(await ask());
    } catch (reason) {
      setError(messageOf(reason));
    }
    setBusy(null);
  };
  const cancel = () => {
    // The button closes the dialog, and the dialog then says that it closed.
    if (!checked) return;
    setChecked(null);
    // The checked copy only takes space. The next check or start removes it if this fails.
    if (!busy) api("DELETE", "/restore").catch(() => {});
  };
  const apply = async (id: string) => {
    setBusy("restoring");
    setError(null);
    try {
      await api("POST", `/restore/${id}/apply`);
      // Everything this page holds came from the library that was replaced, so load it all again.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/");
    } catch (reason) {
      setError(messageOf(reason));
      setBusy(null);
    }
  };
  return { busy, error, setError, asked, setAsked, checked, check, cancel, apply };
}

function Restore({ restore }: { restore: RestoreState }) {
  const { busy, error, setError, asked, setAsked, checked, check, cancel, apply } = restore;
  const file = useRef<HTMLInputElement>(null);
  return (
    <section className="stack-tight" aria-labelledby="restore">
      <h3 id="restore">Restore a backup</h3>
      <form
        className="row row-end"
        onSubmit={(event) => {
          event.preventDefault();
          if (busy) return;
          const chosen = file.current?.files?.[0];
          if (chosen) void check("file", () => api<CheckedRestore>("POST", "/restore", chosen));
          else {
            setAsked("file");
            setError("Choose a backup file first.");
            file.current?.focus();
          }
        }}
      >
        <Field
          label="Backup file"
          hint="You’ll see what’s in it before anything changes."
          error={checked || asked !== "file" ? null : error}
        >
          {(control) => (
            <input
              {...control}
              ref={file}
              type="file"
              accept={BACKUP_EXTENSION}
              onChange={() => setError(null)}
            />
          )}
        </Field>
        <Button type="submit" busy={busy !== null}>
          {busy === "checking" ? "Checking…" : "Continue"}
        </Button>
      </form>
      <OnPage>
        <Dialog title="Replace your library?" open={checked !== null} onClose={cancel} busy={busy !== null}>
          {checked && (
            <>
              <p>
                This backup is from {when(checked.madeAt)}. It replaces everything in your library, so
                anything you’ve added or changed since then won’t be there.
              </p>
              <table className="compare">
                <thead>
                  <tr>
                    <th scope="col">Contents</th>
                    <th scope="col">Now</th>
                    <th scope="col">In the backup</th>
                  </tr>
                </thead>
                <tbody>
                  {CONTENTS.map(({ key, label }) => (
                    <tr key={key}>
                      <th scope="row">{label}</th>
                      <td>{checked.current[key]}</td>
                      <td>{checked.backup[key]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {checked.missing > 0 && <Message tone="warn">{missingText(checked.missing)}</Message>}
              <p>
                We’ll keep a copy of your current library, and you can switch back to it under Advanced.
                Essaynauts keeps the last {EARLIER_KEPT} and deletes older ones.
              </p>
              {error && <Message tone="bad">{error}</Message>}
              <div className="row">
                <Button data-autofocus="" busy={busy !== null} onClick={cancel}>
                  Keep my library
                </Button>
                <Button kind="danger" busy={busy !== null} onClick={() => void apply(checked.id)}>
                  {busy === "restoring" ? "Restoring…" : "Replace my library"}
                </Button>
              </div>
            </>
          )}
        </Dialog>
      </OnPage>
    </section>
  );
}

/** Libraries that a restore replaced. Each one can be brought back. */
function Earlier({ earlier, restore }: { earlier: BackupStatus["earlier"]; restore: RestoreState }) {
  return (
    <section className="stack-tight" aria-labelledby="earlier">
      <h3 id="earlier">Previous libraries</h3>
      <p className="small quiet">The last {EARLIER_KEPT} are kept.</p>
      <ul className="stack-tight">
        {earlier.map(({ name, madeAt }) => (
          <li key={name} className="row row-between">
            <span>Replaced on {when(madeAt)}</span>
            <Button
              icon="restore"
              busy={restore.busy !== null}
              aria-label={`Restore the library replaced on ${when(madeAt)}`}
              onClick={() =>
                void restore.check("earlier", () => api<CheckedRestore>("POST", "/restore/earlier", { name }))
              }
            >
              Restore
            </Button>
          </li>
        ))}
      </ul>
      {restore.asked === "earlier" && !restore.checked && restore.error && (
        <Message tone="bad">{restore.error}</Message>
      )}
    </section>
  );
}
