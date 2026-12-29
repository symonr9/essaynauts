"use client";

import { useEffect, useRef, useState } from "react";
import type { SearchStatus } from "@/features/search/shared/search";
import { api, messageOf } from "@/ui/api";
import { Button, Confirm, Field, Message, Notice } from "@/ui/controls";
import { keepFocus, OnPage } from "@/ui/on-page";
import { Advanced, SettingRow, StateHeading, SwitchRow } from "@/ui/setting-row";
import { type Resource, useResource } from "@/ui/use-resource";
import {
  type AnswersChange,
  type AnswerSettings,
  canAnswer,
  CLAUDE_MODELS,
  type ClaudeModel,
  hasKeyFor,
  type KeyedProvider,
  providerLabel,
  type ProviderName,
} from "../shared/answers";
import type { Answers } from "./use-answers";

const megabytes = (bytes: number) => Math.round(bytes / 1_000_000);

/** The numbers behind smart search, read again while they move. */
export function useSearchStatus(): Resource<SearchStatus> {
  const resource = useResource<SearchStatus>("/search/status");
  const { data: status, reload } = resource;
  const isMoving =
    status !== undefined &&
    (status.model.state === "downloading" || (status.model.state === "ready" && status.waiting > 0));
  useEffect(() => {
    if (!isMoving) return;
    const timer = setInterval(() => void reload(), 1500);
    return () => clearInterval(timer);
  }, [isMoving, reload]);
  return resource;
}

const SMART: Record<SearchStatus["model"]["state"], string> = {
  none: "Off",
  failed: "Off",
  downloading: "Downloading",
  ready: "On",
  unavailable: "Not available",
};

function Problem({ resource }: { resource: { error: string | null; reload: () => Promise<void> } }) {
  if (!resource.error) return null;
  return (
    <Message tone="bad">
      <p>{resource.error}</p>
      <div>
        <Button onClick={() => void resource.reload()}>Try again</Button>
      </div>
    </Message>
  );
}

/** Turn search by meaning on or off, and follow its download. */
export function SmartSearch({ resource }: { resource: Resource<SearchStatus> }) {
  const { data: status, set } = resource;
  const [failure, setFailure] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const run = async (method: "POST" | "DELETE") => {
    setFailure(null);
    try {
      set(await api<SearchStatus>(method, "/search/model"));
      keepFocus("smart-search");
    } catch (reason) {
      setFailure(messageOf(reason));
    }
  };
  if (!status) return <Problem resource={resource} />;
  const { model, passages, waiting } = status;
  const size = megabytes(model.bytes);
  const read = passages - waiting;
  return (
    <section className="stack-tight" aria-labelledby="smart-search">
      <StateHeading id="smart-search" title="Smart search" state={SMART[model.state]} />
      <p>Finds related ideas in your library, even when the words are different. Works best in English.</p>
      {model.state === "unavailable" && (
        <>
          <Message tone="bad">
            Smart search can’t start because a file is missing or damaged. Reinstall Essaynauts to fix it. You
            can still search for exact words.
          </Message>
          {model.received > 0 && (
            <div>
              <Button onClick={() => setRemoving(true)}>Remove the download</Button>
            </div>
          )}
        </>
      )}
      {(model.state === "none" || model.state === "failed") && (
        <>
          {model.state === "failed" && <Message tone="bad">{model.problem}</Message>}
          <div>
            <Button icon="download" onClick={() => void run("POST")}>
              {model.state === "failed" ? "Try the download again" : "Turn on smart search"}
            </Button>
          </div>
          <p className="small quiet">Downloads {size} MB once, from huggingface.co.</p>
        </>
      )}
      {model.state === "downloading" && (
        <div className="row">
          <label className="small progress-label">
            Downloading {megabytes(model.received)} of {size} MB
            <progress max={model.bytes} value={model.received} />
          </label>
          <Button onClick={() => void run("DELETE")}>Stop</Button>
        </div>
      )}
      {model.state === "ready" && (
        <>
          {waiting > 0 && (
            <label className="small progress-label">
              Getting your library ready, {Math.floor((100 * read) / passages)}% done. You can keep working.
              <progress max={passages} value={read} />
            </label>
          )}
          <div>
            <Button onClick={() => setRemoving(true)}>Turn off smart search</Button>
          </div>
        </>
      )}
      {failure && <Message tone="bad">{failure}</Message>}
      <OnPage>
        <Confirm
          title="Turn off smart search?"
          open={removing}
          action="Turn off"
          tone="primary"
          onClose={() => setRemoving(false)}
          onConfirm={() => void run("DELETE")}
        >
          <p>
            Search will only find exact words. This also removes the {size} MB download. You can turn it on
            again any time.
          </p>
        </Confirm>
      </OnPage>
    </section>
  );
}

/** What each provider that needs a key says about it. */
const KEYED: Record<KeyedProvider, { label: string; where: string; link: string; sent: string }> = {
  claude: {
    label: "Claude API key",
    where: "https://platform.claude.com/settings/keys",
    link: "Get a key from the Claude Console",
    sent: "When you ask for a summary, your question and up to ten matching passages go to Anthropic. Question from my notes sends the text you’re asking about and up to six passages. Importing sends the notes, your instructions, your tag names, and the titles and sources they mention. Research this world sends a title, creator and year. Anthropic bills your account.",
  },
  "ollama-cloud": {
    label: "Ollama API key",
    where: "https://ollama.com/settings/keys",
    link: "Get a key from Ollama",
    sent: "When you ask for a summary, your question and up to ten matching passages go to Ollama. Question from my notes sends the text you’re asking about and up to six passages. Importing sends the notes, your instructions, your tag names, and the titles and sources they mention. Research this world sends a title, creator and year. This counts toward your Ollama usage.",
  },
};
const PROVIDER_CHOICES: { value: ProviderName; label: string }[] = [
  { value: "off", label: "Off" },
  { value: "claude", label: "Claude" },
  { value: "ollama-cloud", label: "Ollama Cloud" },
  { value: "ollama", label: "Ollama on this computer" },
];
const isKeyed = (provider: ProviderName): provider is KeyedProvider => provider in KEYED;

/** Choose which AI writes summaries, if any. */
export function AiSummaries({ resource, onFailed }: { resource: Answers; onFailed: () => void }) {
  const { data: settings, save } = resource;
  /** A key is being checked. It turns its provider on, so no other can be chosen meanwhile. */
  const [isChecking, setIsChecking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [chosen, setChosen] = useState<ProviderName | null>(null);
  if (!settings) return <Problem resource={resource} />;
  const run = async (work: () => Promise<AnswerSettings>, done = "Saved.") => {
    setProblem(null);
    setNotice(null);
    try {
      await save(work);
      setNotice(done);
      keepFocus("ai-summaries");
      return true;
    } catch (reason) {
      setProblem(messageOf(reason));
      onFailed();
      return false;
    }
  };
  const change = (next: AnswersChange) => run(() => api<AnswerSettings>("PATCH", "/answers", next));
  // A provider that needs a key only opens its form until it has one.
  const shown = chosen ?? settings.provider;
  return (
    <section className="stack" aria-labelledby="ai-summaries">
      <div className="stack-tight">
        <StateHeading id="ai-summaries" title="AI summaries" state={canAnswer(settings) ? "On" : "Off"} />
        <p>
          Get a short answer from your notes, with links to the originals. AI can also sort notes you import
          and add detail to your worlds.
        </p>
      </div>
      <SettingRow label="AI provider">
        {(control) => (
          <select
            {...control}
            value={shown}
            disabled={isChecking}
            onChange={(event) => {
              const provider = event.target.value as ProviderName;
              setChosen(provider);
              if (!isKeyed(provider) || hasKeyFor(settings, provider))
                void change({ provider }).then(() => setChosen((now) => (now === provider ? null : now)));
            }}
          >
            {PROVIDER_CHOICES.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        )}
      </SettingRow>
      {shown !== "off" && (shown !== settings.provider || !canAnswer(settings)) && (
        <p className="small">
          {isKeyed(shown) && !hasKeyFor(settings, shown)
            ? `Add your key to start using ${providerLabel(shown)}.`
            : "Choose a model to finish."}
          {shown !== settings.provider &&
            canAnswer(settings) &&
            ` Until then, you’re still using ${providerLabel(settings.provider)}.`}
        </p>
      )}
      {isKeyed(shown) && (
        <>
          <p className="small quiet">{KEYED[shown].sent}</p>
          <KeyForm
            key={shown}
            provider={shown}
            settings={settings}
            run={run}
            onDone={() => setChosen(null)}
            busy={isChecking}
            onBusy={setIsChecking}
          />
          {shown === "ollama-cloud" && settings.hasOllamaKey && (
            <OllamaModels key={shown} provider={shown} settings={settings} change={change} />
          )}
          {shown === "claude" && settings.hasKey && (
            <Field label="Claude model" hint={hintOf(settings.claudeModel)}>
              {(control) => (
                <select
                  {...control}
                  value={settings.claudeModel}
                  onChange={(event) => void change({ claudeModel: event.target.value as ClaudeModel })}
                >
                  {CLAUDE_MODELS.map((model) => (
                    <option key={model.value} value={model.value}>
                      {model.label}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          )}
        </>
      )}
      {shown === "ollama" && (
        <OllamaModels key={shown} provider={shown} settings={settings} change={change} />
      )}
      {shown !== "off" && (
        <Advanced isChanged={settings.anecdotes}>
          <SwitchRow
            label="Include anecdotes"
            hint={
              isKeyed(shown)
                ? `Lets AI use your memories and stories. They can be sent to ${shown === "claude" ? "Anthropic" : "Ollama"} with your questions.`
                : "Lets AI use your memories and stories."
            }
            checked={settings.anecdotes}
            onChange={(anecdotes) => void change({ anecdotes })}
          />
        </Advanced>
      )}
      <Notice>{notice}</Notice>
      {problem && <Message tone="bad">{problem}</Message>}
    </section>
  );
}

const hintOf = (model: ClaudeModel) => CLAUDE_MODELS.find((one) => one.value === model)!.hint;

interface KeyFormProps {
  provider: KeyedProvider;
  settings: AnswerSettings;
  run: (work: () => Promise<AnswerSettings>, done?: string) => Promise<boolean>;
  onDone: () => void;
  busy: boolean;
  onBusy: (busy: boolean) => void;
}

function KeyForm({ provider, settings, run, onDone, busy, onBusy }: KeyFormProps) {
  const [key, setKey] = useState("");
  const [isMissing, setIsMissing] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const { label, where, link } = KEYED[provider];
  const path = `/answers/keys/${provider}`;
  if (hasKeyFor(settings, provider)) {
    return (
      <div className="row">
        <p className="small">Your key is saved.</p>
        <Button onClick={() => void run(() => api("DELETE", path), "Key removed.").then(onDone)}>
          Remove key
        </Button>
      </div>
    );
  }
  return (
    <form
      className="row row-end"
      onSubmit={(event) => {
        event.preventDefault();
        if (busy) return;
        if (!key.trim()) {
          setIsMissing(true);
          return input.current?.focus();
        }
        onBusy(true);
        const next =
          provider === "claude" || settings.ollamaCloudModel
            ? `${providerLabel(provider)} is on.`
            : "Now choose a model.";
        void run(() => api("PUT", path, { key }), `Key saved. ${next}`).then((ok) => {
          onBusy(false);
          if (!ok) return;
          setKey("");
          onDone();
        });
      }}
    >
      <Field
        label={label}
        hint={
          <a href={where} target="_blank" rel="noreferrer">
            {link}
          </a>
        }
        error={isMissing ? "Paste your key first." : null}
      >
        {(control) => (
          <input
            {...control}
            type="password"
            autoComplete="off"
            spellCheck={false}
            maxLength={500}
            value={key}
            ref={input}
            onChange={(event) => {
              setKey(event.target.value);
              setIsMissing(false);
            }}
          />
        )}
      </Field>
      <Button type="submit" busy={busy}>
        {busy ? "Checking…" : "Save"}
      </Button>
    </form>
  );
}

function OllamaModels({
  provider,
  settings,
  change,
}: {
  provider: "ollama" | "ollama-cloud";
  settings: AnswerSettings;
  change: (next: AnswersChange) => Promise<boolean>;
}) {
  const found = useResource<{ models: string[] }>(`/answers/${provider}`);
  const isCloud = provider === "ollama-cloud";
  const setting = isCloud ? "ollamaCloudModel" : "ollamaModel";
  const model = settings[setting];
  const models = found.data?.models ?? [];
  if (found.error) {
    return (
      <Message tone="warn">
        <p>
          {found.error}{" "}
          {!isCloud && (
            <a href="https://ollama.com/download" target="_blank" rel="noreferrer">
              Get Ollama
            </a>
          )}
        </p>
        <div>
          <Button onClick={() => void found.reload()}>Try again</Button>
        </div>
      </Message>
    );
  }
  if (found.data && !models.length) {
    return (
      <Message tone="warn">
        <p>
          {isCloud ? (
            "Ollama Cloud has no models for your account right now."
          ) : (
            <>
              Ollama doesn’t have any models yet. Add one, such as <code>qwen3:4b</code>, then try again.
            </>
          )}
        </p>
        <div>
          <Button onClick={() => void found.reload()}>Try again</Button>
        </div>
      </Message>
    );
  }
  const isMissing = model !== "" && found.data !== undefined && !models.includes(model);
  return (
    <Field
      label={`${providerLabel(provider)} model`}
      hint="Smaller models are faster. Larger ones are usually more accurate."
      error={isMissing ? "Ollama doesn’t have this model anymore. Choose another." : null}
    >
      {(control) => (
        <select
          {...control}
          value={model}
          onChange={(event) => void change({ [setting]: event.target.value })}
        >
          <option value="">Choose a model</option>
          {isMissing && <option value={model}>{model}</option>}
          {models.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}
