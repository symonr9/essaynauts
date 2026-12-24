"use client";

import { useEffect, useRef, useState } from "react";
import { api, messageOf } from "@/ui/api";
import { Button, Message } from "@/ui/controls";
import { CLEAN_RULES, type CleanRule, repairKey } from "../shared/clean-up";
import { type CleanPreview, countNotes, type Review } from "../shared/review";

interface CleanFormProps {
  review: Review;
  rows: number[];
  onClean: (rules: CleanRule[], skip: string[]) => void;
  onClose: () => void;
}

/** Pick what to mend, look at each kind of repair, and keep any of them from happening. */
export function CleanForm({ review, rows, onClean, onClose }: CleanFormProps) {
  const [rules, setRules] = useState<CleanRule[]>([]);
  const [preview, setPreview] = useState<CleanPreview | null>(null);
  const [skip, setSkip] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Only the answer to the newest question counts. */
  const asked = useRef(0);
  useEffect(() => () => void (asked.current = -1), []);
  const pick = async (next: CleanRule[]) => {
    const turn = ++asked.current;
    setRules(next);
    setError(null);
    if (!next.length) {
      setBusy(false);
      return setPreview(null);
    }
    setBusy(true);
    try {
      const { generation, id } = review;
      const found = await api<CleanPreview>("POST", `/note-imports/${id}/clean-up`, {
        generation,
        rows,
        rules: next,
      });
      if (turn === asked.current) setPreview(found);
    } catch (reason) {
      if (turn === asked.current) {
        setPreview(null);
        setError(messageOf(reason));
      }
    }
    if (turn === asked.current) setBusy(false);
  };
  const chosen = preview?.repairs.filter((repair) => !skip.has(repairKey(repair))) ?? [];
  const count = chosen.reduce((total, repair) => total + repair.count, 0);
  const isAll = count > 0 && (preview?.more ?? 0) > 0;
  return (
    <form
      className="stack import-clean"
      onSubmit={(event) => {
        event.preventDefault();
        if (busy || !count) return;
        onClean(
          rules,
          [...skip].filter((key) => preview!.repairs.some((one) => repairKey(one) === key)),
        );
        onClose();
      }}
    >
      <p>For text from a camera or a scan. Look at the repairs before you make them.</p>
      <fieldset className="stack-tight">
        <legend>What to mend</legend>
        {CLEAN_RULES.map((rule) => (
          <label key={rule.value} className="import-option">
            <input
              type="checkbox"
              checked={rules.includes(rule.value)}
              onChange={(event) =>
                void pick(
                  CLEAN_RULES.map(({ value }) => value).filter((value) =>
                    value === rule.value ? event.target.checked : rules.includes(value),
                  ),
                )
              }
            />
            <span>
              {rule.label}
              {"hint" in rule && <span className="small quiet import-hint">{rule.hint}</span>}
            </span>
          </label>
        ))}
      </fieldset>
      {error && <Message tone="bad">{error}</Message>}
      <p role="status">
        {busy
          ? "Looking…"
          : preview &&
            (preview.repairs.length
              ? `${count.toLocaleString("en")}${isAll ? "+" : ""} ${count === 1 && !isAll ? "repair" : "repairs"}`
              : "Nothing to mend.")}
      </p>
      {preview && preview.repairs.length > 0 && (
        <fieldset className="import-repairs" aria-busy={busy}>
          <legend>Clear any that are wrong</legend>
          <ul>
            {preview.repairs.map((repair) => {
              const key = repairKey(repair);
              return (
                <li key={key}>
                  <label className="import-option">
                    <input
                      type="checkbox"
                      checked={!skip.has(key)}
                      onChange={(event) => {
                        const next = new Set(skip);
                        if (event.target.checked) next.delete(key);
                        else next.add(key);
                        setSkip(next);
                      }}
                    />
                    <span>
                      <del>{repair.from}</del> <span aria-hidden="true">→</span>{" "}
                      <span className="visually-hidden">becomes </span>
                      <ins>{repair.to}</ins>
                      {repair.count > 1 && <span className="small quiet"> {repair.count} times</span>}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          {preview.more > 0 && (
            <p className="small quiet">
              {preview.more.toLocaleString("en")} more kinds of repair are made too. Choose fewer Notes to see
              them all.
            </p>
          )}
        </fieldset>
      )}
      <div className="row">
        <Button type="submit" kind="primary" busy={busy} aria-disabled={!count}>
          Clean up {countNotes(rows.length)}
        </Button>
        <Button onClick={onClose}>Cancel</Button>
      </div>
    </form>
  );
}
