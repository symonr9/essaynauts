"use client";

import { useEffect, useState } from "react";
import type { SearchStatus } from "@/features/search/shared/search";
import { api, messageOf } from "@/ui/api";
import { Button, ChoiceGroup, Confirm, Field, Message, Notice } from "@/ui/controls";
import { useResource } from "@/ui/use-resource";
import {
  type AnswersChange,
  type AnswerSettings,
  CLAUDE_MODELS,
  type ClaudeModel,
  type ProviderName,
} from "../shared/answers";

const megabytes = (bytes: number) => Math.round(bytes / 1_000_000);

/** Download the model that finds passages by meaning, and follow how far it has read. */
export function MeaningSetup() {
  const { data: status, error, reload, set } = useResource<SearchStatus>("/search/status");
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
      <h3>Search by meaning</h3>
      <p className="small quiet">Finds passages about the same idea in other words. Works best in English.</p>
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
        <div className="row">
          {waiting > 0 ? (
            <label className="small progress-label">
              Reading {read.toLocaleString()} of {passages.toLocaleString()} passages
              <progress max={passages} value={read} />
            </label>
          ) : (
            <p className="small">
              On. {passages.toLocaleString()} {passages === 1 ? "passage" : "passages"} read.
            </p>
          )}
          <Button onClick={() => setRemoving(true)}>Remove the model</Button>
        </div>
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

/** Choose who answers questions about the library, if anyone. */
export function AnswerSetup() {
  const { data: settings, error, set } = useResource<AnswerSettings>("/answers");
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
      return true;
    } catch (reason) {
      setProblem(messageOf(reason));
      return false;
    }
  };
  const change = (next: AnswersChange) => run(() => api<AnswerSettings>("PATCH", "/answers", next));
  // Claude needs a key first, so choosing it only opens its form.
  const shown = chosen ?? settings.provider;
  return (
    <div className="stack">
      <ChoiceGroup
        legend="Answers and questions"
        name="provider"
        value={shown}
        onChange={(provider) => {
          setChosen(provider);
          if (provider !== "claude" || settings.hasKey) {
            void change({ provider }).then(() => setChosen(null));
          }
        }}
        options={[
          { value: "off", label: "Off", hint: "Search finds passages and nothing is written for you." },
          { value: "claude", label: "Claude", hint: "Uses your own Claude API key. Needs a connection." },
          { value: "ollama", label: "Ollama", hint: "Uses a model that runs on this computer." },
        ]}
      />
      {shown === "claude" && (
        <>
          <p className="small">
            Each question or claim you ask about is sent to Anthropic with up to ten passages found for it.
            World research sends the book’s title and author. Your Claude account is billed for what it reads
            and writes.
          </p>
          <KeyForm settings={settings} run={run} onDone={() => setChosen(null)} />
          {settings.hasKey && (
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
      {shown === "ollama" && <OllamaModels settings={settings} change={change} />}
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
              Off, answers leave out Notes about things that happened to you.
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
  settings: AnswerSettings;
  run: (work: () => Promise<AnswerSettings>, done?: string) => Promise<boolean>;
  onDone: () => void;
}

function KeyForm({ settings, run, onDone }: KeyFormProps) {
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  if (settings.hasKey) {
    return (
      <div className="row">
        <p className="small">Your key is saved.</p>
        <Button
          onClick={() =>
            void run(() => api("DELETE", "/answers/key"), "Key removed. Answers are off.").then(onDone)
          }
        >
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
        void run(() => api("PUT", "/answers/key", { key }), "Key saved. Claude is on.").then((ok) => {
          setBusy(false);
          if (!ok) return;
          setKey("");
          onDone();
        });
      }}
    >
      <Field
        label="Claude API key"
        hint={
          <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noreferrer">
            Create a key in the Claude Console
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
  settings,
  change,
}: {
  settings: AnswerSettings;
  change: (next: AnswersChange) => Promise<boolean>;
}) {
  const found = useResource<{ models: string[] }>("/answers/ollama");
  const models = found.data?.models ?? [];
  if (found.error) {
    return (
      <Message tone="warn">
        <p>
          {found.error}{" "}
          <a href="https://ollama.com/download" target="_blank" rel="noreferrer">
            Get Ollama
          </a>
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
          Ollama has no models yet. Add one in Ollama, such as <code>qwen3:4b</code>, then look again.
        </p>
        <div>
          <Button onClick={() => void found.reload()}>Look again</Button>
        </div>
      </Message>
    );
  }
  const isMissing =
    settings.ollamaModel !== "" && found.data !== undefined && !models.includes(settings.ollamaModel);
  return (
    <Field
      label="Ollama model"
      hint="Small models answer sooner. Larger ones follow the passages more closely."
      error={isMissing ? "Ollama no longer has this model. Choose another." : null}
    >
      {(control) => (
        <select
          {...control}
          value={settings.ollamaModel}
          onChange={(event) => void change({ ollamaModel: event.target.value })}
        >
          <option value="">Choose a model</option>
          {isMissing && <option value={settings.ollamaModel}>{settings.ollamaModel}</option>}
          {models.map((model) => (
            <option key={model} value={model}>
              {model}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}
