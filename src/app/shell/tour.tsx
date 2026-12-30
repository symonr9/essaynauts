"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useSettings } from "@/features/settings/client/settings-context";
import { messageOf } from "@/ui/api";
import { Button, Message } from "@/ui/controls";
import { Icon, type IconName } from "@/ui/icon";

const PAGES: { icon: IconName; title: string; body: string[] }[] = [
  {
    icon: "library",
    title: "All your favorites in one place",
    body: [
      "Keep track of the books you read, the movies and shows you watch, and the games you play.",
      "Save the lines you love, and find them again when you write.",
    ],
  },
  {
    icon: "quote",
    title: "Write with your notes beside you",
    body: [
      "Quotes and your own thoughts are kept apart. When you write, both are right there in the sidebar.",
      "Your essay saves as you type.",
    ],
  },
  {
    icon: "prompt",
    title: "Challenge your thinking",
    body: [
      "Take an idea like “Breaking a promise is always disloyal” and see how it holds up against your own notes.",
      "Keep it, adjust it or change your mind. It’s up to you.",
    ],
  },
  {
    icon: "worlds",
    title: "Explore new planets",
    body: [
      "Add to your library and you’ll find planets along the way. Your notes grow into plants, and your essays bring creatures to life.",
      "Choose who lives where, and watch each planet change as it fills up.",
    ],
  },
];

/** The welcome tour. Every page can be skipped and revisited from Home. */
export function Tour() {
  const { settings, change } = useSettings();
  const router = useRouter();
  const [index, setIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  const page = PAGES[index]!;
  const last = index === PAGES.length - 1;

  useEffect(() => {
    // Keep the first visit's focus where the browser put it, then follow the reader between pages.
    if (moved.current) heading.current?.focus();
  }, [index]);

  const go = (next: number) => {
    moved.current = true;
    setIndex(next);
  };
  const finish = async (next = "/") => {
    setError(null);
    try {
      if (!settings.welcomed) await change({ welcomed: true });
      // Home shows itself once the tour is done. Going there again would load the page twice.
      if (location.pathname !== next) router.push(next);
    } catch (reason) {
      setError(messageOf(reason));
    }
  };

  return (
    <section className="panel welcome" aria-labelledby="tour-title">
      <div className="stack">
        <p className="small quiet">
          Welcome, page {index + 1} of {PAGES.length}
        </p>
        <h1 id="tour-title" ref={heading} tabIndex={-1}>
          {page.title}
        </h1>
        {page.body.map((text) => (
          <p key={text}>{text}</p>
        ))}
        <div className="steps" aria-hidden="true">
          {PAGES.map((step, position) => (
            <span key={step.title} data-done={position <= index ? "" : undefined} />
          ))}
        </div>
        {error && <Message tone="bad">{error}</Message>}
        <div className="row">
          {index > 0 && (
            <Button icon="back" onClick={() => go(index - 1)}>
              Back
            </Button>
          )}
          {last ? (
            <Button kind="primary" icon="check" onClick={() => void finish()}>
              Finish
            </Button>
          ) : (
            <Button kind="primary" icon="next" onClick={() => go(index + 1)}>
              Next
            </Button>
          )}
          {last ? (
            <>
              <Button icon="quote" onClick={() => void finish("/example")}>
                Try the guided example
              </Button>
              <Button icon="library" onClick={() => void finish("/library/import")}>
                Import what I have
              </Button>
              <Button icon="essay" onClick={() => void finish("/essays/new")}>
                Start a blank essay
              </Button>
            </>
          ) : (
            <Button kind="quiet" onClick={() => void finish()}>
              Skip the tour
            </Button>
          )}
        </div>
      </div>
      <div className="welcome-art settle" key={page.icon} aria-hidden="true">
        <Icon name={page.icon} />
      </div>
    </section>
  );
}
