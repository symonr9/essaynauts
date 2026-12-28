"use client";

import { useEffect, useState } from "react";
import type { SearchStatus } from "@/features/search/shared/search";
import { api, messageOf } from "@/ui/api";
import { Button, ChoiceGroup, Confirm, Field, Message, Notice } from "@/ui/controls";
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

const megabytes = (bytes: number) => Math.round(bytes / 1_000_000);

/** Download the model that finds passages by meaning, and follow how far it has read. */
export function MeaningSetup({ resource }: { resource: Resource<SearchStatus> }) {
  const { data: status, error, reload, set } = resource;
  const [failure, setFailure] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const isMoving =
    status !== undefined &&
    (status.model.state === "downloading" || (status.model.state === "ready" && status.waiting > 0));
  useEffect(() => {
    if (!isMoving) return;
    const timer = setInterval(() => void reload(), 1500);
    return () => clearInterval(timer);
  }, [isMoving, reload]);
  const run = async (method: "POST" | "DELETE") => {
    setFailure(null);
    try {
      set(await api<SearchStatus>(method, "/search/model"));
    } catch (reason) {
      setFailure(messageOf(reason));
    }
  };
  if (!status) return error ? <Message tone="bad">{error}</Message> : null;
  const { model, passages, waiting } = status;
  const size = megabytes(model.bytes);
  const read = passages - waiting;
  return (
    <div className="stack-tight">
      {model.state === "unavailable" && (
        <>
          <Message tone="bad">
            This copy of Essaynauts cannot search by meaning, because one of its files is missing or does not
            work here. Search still finds words. Installing Essaynauts again may repair it.
          </Message>
          {model.received > 0 && (
            <div>
              <Button onClick={() => setRemoving(true)}>Remove the model</Button>
            </div>
          )}
        </>
      )}
      {model.state === "none" && (
        <div>
          <Button icon="download" onClick={() => void run("POST")}>
            Download the search model ({size} MB)
          </Button>
          <p className="small quiet">From huggingface.co, once.</p>
        </div>
      )}
      {model.state === "failed" && (
        <>
          <Message tone="bad">{model.problem}</Message>
          <div>
            <Button onClick={() => void run("POST")}>Try the download again</Button>
          </div>
        </>
      )}
      {model.state === "downloading" && (
        <div className="row">
          <label className="small progress-label">
            Downloading, {megabytes(model.received)} of {size} MB
            <progress max={model.bytes} value={model.received} />
          </label>
          <Button onClick={() => void run("DELETE")}>Stop</Button>
        </div>
      )}
      {model.state === "ready" && (
        <>
          <div className="row">
            {waiting > 0 ? (
              <label className="small progress-label">
                Getting your library ready: {read.toLocaleString()} of {passages.toLocaleString()} passages
                done
                <progress max={passages} value={read} aria-describedby="passages-meaning" />
              </label>
            ) : (
              <p className="small">
                {passages > 0
                  ? `Ready. Search can find ${passages.toLocaleString()} ${passages === 1 ? "passage" : "passages"} by meaning.`
                  : "Ready. What you add to your library is included by itself."}
              </p>
            )}
            <Button onClick={() => setRemoving(true)}>Remove the model</Button>
          </div>
          <p id="passages-meaning" className="small quiet">
            A passage is a short piece of your library, such as one Note or a few paragraphs of an essay. The
            search model goes through each one once, so that Search can find it by meaning.
            {waiting > 0 &&
              " This happens by itself while Essaynauts is open. You can keep working, and Search still finds the others by their words."}
          </p>
        </>
      )}
      {failure && <Message tone="bad">{failure}</Message>}
      <Confirm
        title="Remove the search model?"
        open={removing}
        action="Remove"
        tone="primary"
        onClose={() => setRemoving(false)}
        onConfirm={() => void run("DELETE")}
      >
        <p>Search will compare words only. You can download the model again.</p>
      </Confirm>
    </div>
  );
}

/** What each provider that needs a key says about it. */
const KEYED: Record<KeyedProvider, { label: string; where: string; link: string; sent: string }> = {
  claude: {
    label: "Claude API key",
    where: "https://platform.claude.com/settings/keys",
    link: "Create a key in the Claude Console",
    sent: "to Anthropic with up to ten passages found for it. World research sends a work’s title, creator and year. Notes you import go too, with the names of your tags, the works they mention and the sources you named. Your Claude account is billed for what it reads and writes.",
  },
  "ollama-cloud": {
    label: "Ollama API key",
    where: "https://ollama.com/settings/keys",
    link: "Create a key at Ollama",
    sent: "to Ollama’s servers with up to ten passages found for it. World research sends a work’s title, creator and year. Notes you import go too, with the names of your tags, the works they mention and the sources you named. It counts toward the usage of your Ollama account.",
  },
};
const isKeyed = (provider: ProviderName): provider is KeyedProvider => provider in KEYED;

/** Choose who writes about the library, if anyone. */
export function AnswerSetup({
  resource,
  onSaved,
}: {
  resource: Resource<AnswerSettings>;
  onSaved?: () => void;
}) {
  const { data: settings, error, set } = resource;
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [chosen, setChosen] = useState<ProviderName | null>(null);
  if (!settings) return error ? <Message tone="bad">{error}</Message> : null;
  const run = async (work: () => Promise<AnswerSettings>, done = "Saved.") => {
    setProblem(null);
    setNotice(null);
    try {
      set(await work());
      setNotice(done);
      onSaved?.();
      return true;
    } catch (reason) {
      setProblem(messageOf(reason));
      return false;
    }
  };
  const change = (next: AnswersChange) => run(() => api<AnswerSettings>("PATCH", "/answers", next));
  // A provider that needs a key only opens its form until it has one.
  const shown = chosen ?? settings.provider;
  return (
    <div className="stack">
      <ChoiceGroup
        legend="Summaries and questions"
        name="provider"
        value={shown}
        onChange={(provider) => {
          setChosen(provider);
          if (!isKeyed(provider) || hasKeyFor(settings, provider)) {
            void change({ provider }).then(() => setChosen(null));
          }
        }}
        options={[
          {
            value: "off",
            label: "Off",
            hint: "Search groups your passages, imported notes are split at empty lines, and nothing is written for you.",
          },
          { value: "claude", label: "Claude", hint: "Uses your own Claude API key. Needs a connection." },
          {
            value: "ollama-cloud",
            label: "Ollama Cloud",
            hint: "Uses your own Ollama key and its larger models. Needs a connection.",
          },
          { value: "ollama", label: "Ollama", hint: "Uses a model that runs on this computer." },
        ]}
      />
      {shown !== settings.provider && isKeyed(shown) && (
        <p className="small">
          <strong>{providerLabel(shown)} is not on yet.</strong> Save a key to use it.
          {canAnswer(settings) && ` ${providerLabel(settings.provider)} is still in use.`}
        </p>
      )}
      {shown === settings.provider && shown !== "off" && !canAnswer(settings) && (
        <p className="small">
          <strong>{providerLabel(shown)} is not on yet.</strong>{" "}
          {isKeyed(shown) && !hasKeyFor(settings, shown)
            ? "Save a key to use it."
            : "Choose a model to use it."}
        </p>
      )}
      {isKeyed(shown) && (
        <>
          <p className="small">
            Each search you summarize and each claim you ask about is sent {KEYED[shown].sent}
          </p>
          <KeyForm
            key={shown}
            provider={shown}
            settings={settings}
            run={run}
            onDone={() => setChosen(null)}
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
        <label className="choice">
          <input
            type="checkbox"
            checked={settings.anecdotes}
            onChange={(event) => void change({ anecdotes: event.target.checked })}
          />
          <span>
            <strong>Use my Anecdotes too</strong>
            <span className="choice-hint small quiet">
              Off, Notes about things that happened to you are left out.
            </span>
          </span>
        </label>
      )}
      <Notice>{notice}</Notice>
      {problem && <Message tone="bad">{problem}</Message>}
    </div>
  );
}

const hintOf = (model: ClaudeModel) => CLAUDE_MODELS.find((one) => one.value === model)!.hint;

interface KeyFormProps {
  provider: KeyedProvider;
  settings: AnswerSettings;
  run: (work: () => Promise<AnswerSettings>, done?: string) => Promise<boolean>;
  onDone: () => void;
}

function KeyForm({ provider, settings, run, onDone }: KeyFormProps) {
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const { label, where, link } = KEYED[provider];
  const path = `/answers/keys/${provider}`;
  if (hasKeyFor(settings, provider)) {
    return (
      <div className="row">
        <p className="small">Your key is saved.</p>
        <Button onClick={() => void run(() => api("DELETE", path), "Key removed.").then(onDone)}>
          Remove the key
        </Button>
      </div>
    );
  }
  return (
    <form
      className="row row-end"
      onSubmit={(event) => {
        event.preventDefault();
        if (!key.trim() || busy) return;
        setBusy(true);
        const next =
          provider === "claude" || settings.ollamaCloudModel
            ? `${providerLabel(provider)} is on.`
            : "Now choose a model.";
        void run(() => api("PUT", path, { key }), `Key saved. ${next}`).then((ok) => {
          setBusy(false);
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
      >
        {(control) => (
          <input
            {...control}
            type="password"
            autoComplete="off"
            spellCheck={false}
            maxLength={500}
            value={key}
            onChange={(event) => setKey(event.target.value)}
          />
        )}
      </Field>
      <Button type="submit" busy={busy}>
        {busy ? "Checking…" : "Save the key"}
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
          <Button onClick={() => void found.reload()}>Look again</Button>
        </div>
      </Message>
    );
  }
  if (found.data && !models.length) {
    return (
      <Message tone="warn">
        <p>
          {isCloud ? (
            "Ollama Cloud lists no models for you now."
          ) : (
            <>
              Ollama has no models yet. Add one in Ollama, such as <code>qwen3:4b</code>, then look again.
            </>
          )}
        </p>
        <div>
          <Button onClick={() => void found.reload()}>Look again</Button>
        </div>
      </Message>
    );
  }
  const isMissing = model !== "" && found.data !== undefined && !models.includes(model);
  return (
    <Field
      label={`${providerLabel(provider)} model`}
      hint="Small models answer sooner. Larger ones follow the passages more closely."
      error={isMissing ? "Ollama no longer has this model. Choose another." : null}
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
