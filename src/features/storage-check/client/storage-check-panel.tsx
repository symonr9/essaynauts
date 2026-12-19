"use client";

import { useState } from "react";
import { api, ApiError, messageOf } from "@/ui/api";
import { Button, Field, Message } from "@/ui/controls";
import { Loaded } from "@/ui/loaded";
import { useResource } from "@/ui/use-resource";

interface CheckRecord {
  id: string;
  revision: number;
  marker: string;
  updatedAt: string;
}

/** Lets a reader confirm that this device keeps what they save. */
export function StorageCheckPanel() {
  const resource = useResource<{ record: CheckRecord | null }>("/storage-check");
  const [marker, setMarker] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const save = async (base: number) => {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const record = await api<CheckRecord>("PUT", "/storage-check", { baseRevision: base, marker });
      resource.set({ record });
      setSaved(true);
    } catch (reason) {
      setError(messageOf(reason));
      // Show the newer word and keep what was typed, so the next press is an informed choice.
      if (reason instanceof ApiError && reason.status === 409) resource.reload();
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel stack" aria-labelledby="storage">
      <h2 id="storage">Storage check</h2>
      <p className="quiet">
        Save a word, quit from the tray and open Essaynauts again. The same word should still be here. A copy
        on this device cannot protect you if the device is lost.
      </p>
      <Loaded resource={resource} what="the last check">
        {({ record }) => (
          <form
            className="stack"
            onSubmit={(event) => {
              event.preventDefault();
              void save(record?.revision ?? 0);
            }}
          >
            <p>
              {record ? (
                <>
                  Last saved word: <strong>{record.marker}</strong>{" "}
                  <span className="small quiet">(revision {record.revision})</span>
                </>
              ) : (
                "Nothing saved yet."
              )}
            </p>
            <Field label="Word to save" error={error}>
              {(control) => (
                <input
                  {...control}
                  value={marker}
                  maxLength={200}
                  onChange={(event) => {
                    setMarker(event.target.value);
                    setSaved(false);
                  }}
                />
              )}
            </Field>
            <div className="row">
              <Button type="submit" busy={busy}>
                {busy ? "Saving…" : "Save the word"}
              </Button>
            </div>
            {saved && <Message tone="good">Saved on this device.</Message>}
          </form>
        )}
      </Loaded>
    </section>
  );
}
