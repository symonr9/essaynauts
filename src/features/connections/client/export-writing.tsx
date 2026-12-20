"use client";

import { useState } from "react";
import { apiFile, messageOf } from "@/ui/api";
import { Button, Message } from "@/ui/controls";
import { download } from "@/ui/download";

/** Download everything the reader wrote or saved, with its links. */
export function ExportWriting() {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ tone: "good" | "bad"; text: string } | null>(null);
  const run = async () => {
    setBusy(true);
    setResult(null);
    try {
      const day = new Date().toLocaleDateString("sv");
      download(await apiFile("POST", "/export/writing", {}), `essaynauts-writing-${day}.zip`);
      setResult({
        tone: "good",
        text: "ZIP downloaded. If it has a problems.txt file, read that first: it lists anything left out.",
      });
    } catch (reason) {
      setResult({ tone: "bad", text: messageOf(reason) });
    }
    setBusy(false);
  };
  return (
    <section className="panel stack" aria-labelledby="export-writing">
      <h2 id="export-writing">Your writing as files</h2>
      <p>
        Get a ZIP of your Notes, essays, subjects and reflections in Markdown, with a list of how they are
        linked. It includes private Anecdotes and leaves out everything in Trash. Essaynauts cannot read this
        file back in, so it is not a backup.
      </p>
      {result && <Message tone={result.tone}>{result.text}</Message>}
      <div>
        <Button icon="download" busy={busy} onClick={() => void run()}>
          Download your writing
        </Button>
      </div>
    </section>
  );
}
