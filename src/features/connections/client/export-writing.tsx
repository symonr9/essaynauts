"use client";

import { useState } from "react";
import { apiFile, messageOf } from "@/ui/api";
import { Button, Message, Notice } from "@/ui/controls";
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
        text: "Downloaded. If the ZIP has a problems.txt file, it lists anything that couldn’t be included.",
      });
    } catch (reason) {
      setResult({ tone: "bad", text: messageOf(reason) });
    }
    setBusy(false);
  };
  return (
    <section className="stack-tight" aria-labelledby="export-writing">
      <h3 id="export-writing" tabIndex={-1}>
        Download your writing
      </h3>
      <p>
        Get your notes, essays, subjects and reflections as Markdown files. Anecdotes are included, and
        anything in Trash is left out. Essays and reflections keep the words they quote, even from a deleted
        quote. You can’t import this file again, so use a backup for that.
      </p>
      <Notice>
        {busy ? "Preparing your files. This can take a while." : result?.tone === "good" && result.text}
      </Notice>
      {result?.tone === "bad" && <Message tone="bad">{result.text}</Message>}
      <div>
        <Button icon="download" busy={busy} onClick={() => void run()}>
          Download files
        </Button>
      </div>
    </section>
  );
}
