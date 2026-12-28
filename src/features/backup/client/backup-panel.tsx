"use client";

import { useRef, useState } from "react";
import { api, apiFile, messageOf } from "@/ui/api";
import { Button, Dialog, Field, Message, Notice } from "@/ui/controls";
import { download } from "@/ui/download";
import { Fold } from "@/ui/fold";
import { Loaded } from "@/ui/loaded";
import { useResource } from "@/ui/use-resource";
import {
  BACKUP_EXTENSION,
  type BackupStatus,
  type CheckedRestore,
  DAILY_KEPT,
  type LibraryCounts,
  type PreparedBackup,
} from "../shared/backup";

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: "long", timeStyle: "short" });
const plural = (total: number, one: string, many = `${one}s`) => `${total} ${total === 1 ? one : many}`;
const missingText = (missing: number) =>
  `${plural(missing, "picture")} could not be included because ${missing === 1 ? "its file is" : "their files are"} missing or damaged.`;

type Result = { tone: "good" | "bad"; text: string } | null;

/** Back up the whole library to one file, keep daily copies and bring a backup back. */
export function BackupPanel() {
  const resource = useResource<BackupStatus>("/backup");
  return (
    <Fold panel id="backup" title="Backup and restore">
      <MakeBackup />
      <Loaded resource={resource} what="your backups">
        {(status) => (
          <>
            <Daily key={status.daily?.folder ?? ""} status={status} onChange={resource.set} />
            <Restore earlier={status.earlier} />
          </>
        )}
      </Loaded>
    </Fold>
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
          "Your backup is downloading. Check that it arrived, then keep a copy on another drive or device.",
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
    <>
      <p>
        A backup is one file with everything in your library: works, covers, Notes, essays, images, worlds and
        Trash. Anyone who has the file can read it.
      </p>
      <Notice>
        {busy ? "Making your backup. A large library takes a while." : result?.tone === "good" && result.text}
      </Notice>
      {result?.tone === "bad" && <Message tone="bad">{result.text}</Message>}
      <div>
        <Button icon="download" kind="primary" busy={busy} onClick={() => void run()}>
          Download a backup
        </Button>
      </div>
    </>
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
    } catch (reason) {
      setError(messageOf(reason));
    }
    setBusy(false);
  };
  return (
    <section className="stack" aria-labelledby="daily-backup">
      <h3 id="daily-backup">Daily backups</h3>
      {daily?.problem && (
        <Message tone="warn">
          The latest daily backup did not work. {daily.problem}{" "}
          {daily.lastAt && `Your last good one is from ${when(daily.lastAt)}.`}
        </Message>
      )}
      {daily && !daily.problem && (
        <Message tone={daily.missing ? "warn" : "good"}>
          {daily.lastAt ? `On. Last backup: ${when(daily.lastAt)}.` : "On. The first backup is on its way."}{" "}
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
          label="Folder for daily backups"
          hint={`Saves one backup each day that Essaynauts is open and keeps the last ${DAILY_KEPT}. Choose a folder on another drive, or one that syncs, if you can.`}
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
          {daily ? "Use this folder" : "Turn on daily backups"}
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
  { key: "books", label: "Works" },
  { key: "notes", label: "Notes" },
  { key: "essays", label: "Essays" },
  { key: "images", label: "Pictures" },
];

function Restore({ earlier }: { earlier: BackupStatus["earlier"] }) {
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<"checking" | "restoring" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checked, setChecked] = useState<CheckedRestore | null>(null);
  const check = async (ask: () => Promise<CheckedRestore>) => {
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
  return (
    <section className="stack" aria-labelledby="restore">
      <h3 id="restore">Restore</h3>
      <form
        className="row row-end"
        onSubmit={(event) => {
          event.preventDefault();
          if (busy) return;
          const chosen = file.current?.files?.[0];
          if (chosen) void check(() => api<CheckedRestore>("POST", "/restore", chosen));
          else {
            setError("Choose a backup file first.");
            file.current?.focus();
          }
        }}
      >
        <Field
          label="Backup file"
          hint="Essaynauts checks the file and asks before it replaces anything."
          error={checked ? null : error}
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
          {busy === "checking" ? "Checking the file…" : "Check this backup"}
        </Button>
      </form>
      {earlier.length > 0 && (
        <>
          <h4>Libraries you replaced</h4>
          <ul className="stack-tight">
            {earlier.map(({ name, madeAt }) => (
              <li key={name} className="row row-between">
                <span>Replaced on {when(madeAt)}</span>
                <Button
                  icon="restore"
                  busy={busy !== null}
                  aria-label={`Bring back the library replaced on ${when(madeAt)}`}
                  onClick={() => void check(() => api<CheckedRestore>("POST", "/restore/earlier", { name }))}
                >
                  Bring back
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
      <Dialog title="Replace your library?" open={checked !== null} onClose={cancel} busy={busy !== null}>
        {checked && (
          <>
            <p>
              This backup is from {when(checked.madeAt)}. It replaces everything in Essaynauts now. Anything
              you added or changed since then will not be in it.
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
            <p>Your current library is kept, so you can bring it back from this page.</p>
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
    </section>
  );
}
