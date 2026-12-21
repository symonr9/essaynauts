"use client";

import { useState } from "react";
import { Button, Dialog } from "@/ui/controls";
import { Icon } from "@/ui/icon";
import { HELP_TOPICS, type HelpTopic, type HelpTopicId } from "../shared/topics";

/** A question mark that opens a short explanation of one part of the application. */
export function HelpButton({ topic }: { topic: HelpTopicId }) {
  const { title, pages }: HelpTopic = HELP_TOPICS[topic];
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const page = pages[index]!;
  const name = `About ${title}`;
  return (
    <>
      <button
        type="button"
        className="help-button"
        aria-label={name}
        data-tip={name}
        aria-haspopup="dialog"
        onClick={() => {
          setIndex(0);
          setOpen(true);
        }}
      >
        <Icon name="help" />
      </button>
      <Dialog title={title} open={open} onClose={() => setOpen(false)}>
        <div className="stack help-page">
          {page.body.map((text) => (
            <p key={text}>{text}</p>
          ))}
          {page.example && <p className="help-example serif">{page.example}</p>}
        </div>
        {pages.length > 1 && (
          <div className="row row-between">
            <p className="small quiet">
              Page {index + 1} of {pages.length}
            </p>
            <div className="row">
              {index > 0 && (
                <Button icon="back" onClick={() => setIndex(index - 1)}>
                  Back
                </Button>
              )}
              {index < pages.length - 1 && (
                <Button kind="primary" icon="next" onClick={() => setIndex(index + 1)}>
                  Next
                </Button>
              )}
            </div>
          </div>
        )}
      </Dialog>
    </>
  );
}
