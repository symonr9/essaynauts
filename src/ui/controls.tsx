"use client";

import {
  type ComponentProps,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
} from "react";
import { Icon, type IconName } from "./icon";
import { InPageTop } from "./page-top";

type Kind = "primary" | "quiet" | "danger";

interface ButtonProps extends ComponentProps<"button"> {
  kind?: Kind;
  icon?: IconName;
  /** Show only the icon. The label is its accessible name and its tooltip. */
  iconOnly?: string;
  /** Keep focus and refuse another press while the action runs. */
  busy?: boolean;
}

export function Button({ kind, icon, iconOnly, busy, children, className, ...props }: ButtonProps) {
  // An unavailable button keeps its place in the tab order and does nothing.
  const unavailable = busy || props["aria-disabled"] === true || undefined;
  return (
    <button
      type="button"
      {...props}
      className={className ? `button ${className}` : "button"}
      data-kind={kind}
      data-icon-only={iconOnly ? "" : undefined}
      aria-label={iconOnly ?? props["aria-label"]}
      data-tip={iconOnly}
      aria-disabled={unavailable}
      onClick={unavailable ? (event) => event.preventDefault() : props.onClick}
    >
      {icon && <Icon name={icon} />}
      {children}
    </button>
  );
}

interface FieldProps {
  label: string;
  hint?: ReactNode;
  error?: string | null;
  children: (control: { id: string; "aria-describedby"?: string; "aria-invalid"?: true }) => ReactNode;
}

/** Connect a label, hint and error to one control. */
export function Field({ label, hint, error, children }: FieldProps) {
  const id = useId();
  const described = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children({ id, "aria-describedby": described, "aria-invalid": error ? true : undefined })}
      {hint && (
        <p id={`${id}-hint`} className="small quiet">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="field-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

interface ChoiceProps<Value extends string> {
  legend: string;
  name: string;
  value: Value;
  options: { value: Value; label: string; hint?: string }[];
  onChange: (value: Value) => void;
  disabled?: boolean;
}

export function ChoiceGroup<Value extends string>(props: ChoiceProps<Value>) {
  return (
    <fieldset className="field" disabled={props.disabled}>
      <legend>{props.legend}</legend>
      <div className="grid">
        {props.options.map((option) => (
          <label key={option.value} className="choice">
            <input
              type="radio"
              name={props.name}
              value={option.value}
              checked={option.value === props.value}
              onChange={() => props.onChange(option.value)}
            />
            <span>
              <strong>{option.label}</strong>
              {option.hint && <span className="choice-hint small quiet">{option.hint}</span>}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

interface CardChoiceProps<Value extends string> {
  legend: string;
  name: string;
  value: Value;
  options: readonly { value: Value; label: string; icon: IconName }[];
  onChange: (value: Value) => void;
  disabled?: boolean;
  /** Keep the legend for screen readers only, when the page already says what is being chosen. */
  quietLegend?: boolean;
}

/** One row of small cards, each with an icon and a name. They are radio buttons underneath. */
export function CardChoice<Value extends string>(props: CardChoiceProps<Value>) {
  return (
    <fieldset className="field drawn-choice" disabled={props.disabled}>
      <legend className={props.quietLegend ? "visually-hidden" : undefined}>{props.legend}</legend>
      <div className="card-choice">
        {props.options.map((option) => (
          <label key={option.value} className="card-choice-option">
            <input
              className="drawn-input"
              type="radio"
              name={props.name}
              value={option.value}
              checked={option.value === props.value}
              onChange={() => props.onChange(option.value)}
            />
            <Icon name={option.icon} />
            <strong>{option.label}</strong>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

interface StagesProps<Value extends string> {
  legend: string;
  name: string;
  value: Value;
  /** In order. A stage marked aside sits apart from the path, such as setting a book aside. */
  options: readonly { value: Value; label: string; icon: IconName; aside?: boolean }[];
  onChange: (value: Value) => void;
  hint?: string;
  disabled?: boolean;
}

/**
 * Stages along a path, such as not started, reading and finished. The path fills up to the chosen stage, so the
 * choice can be seen at a glance. They are radio buttons underneath.
 */
export function StagePicker<Value extends string>(props: StagesProps<Value>) {
  const id = useId();
  const path = props.options.filter((option) => !option.aside);
  const reached = path.findIndex((option) => option.value === props.value);
  const option = (stage: (typeof props.options)[number], index: number) => (
    <label
      key={stage.value}
      className="stage"
      data-aside={stage.aside || undefined}
      data-reached={(!stage.aside && reached >= 0 && index <= reached) || undefined}
    >
      <input
        className="drawn-input"
        type="radio"
        name={`${props.name}-${id}`}
        value={stage.value}
        checked={stage.value === props.value}
        onChange={() => props.onChange(stage.value)}
      />
      <span className="stage-mark">
        <Icon name={stage.icon} />
      </span>
      <span className="stage-name small">{stage.label}</span>
    </label>
  );
  return (
    <fieldset
      className="field drawn-choice"
      disabled={props.disabled}
      aria-describedby={props.hint ? `${id}-hint` : undefined}
    >
      <legend>{props.legend}</legend>
      <div className="stages" style={{ "--stages": path.length, "--reached": reached } as CSSProperties}>
        <div className="stage-path">{path.map(option)}</div>
        {props.options.filter((stage) => stage.aside).map(option)}
      </div>
      {props.hint && (
        <p id={`${id}-hint`} className="small quiet">
          {props.hint}
        </p>
      )}
    </fieldset>
  );
}

type Tone = "good" | "warn" | "bad" | "info";
const TONE_ICON: Record<Tone, IconName> = { good: "check", warn: "warn", bad: "warn", info: "info" };

/** A message that stays until its cause changes. Errors interrupt and other tones wait their turn. */
export function Message({ tone = "info", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <div className="message" data-tone={tone} role={tone === "bad" ? "alert" : "status"}>
      <Icon name={TONE_ICON[tone]} />
      <div>{children}</div>
    </div>
  );
}

/** What an action did. The live region is always there, so screen readers announce each new text. */
export function Notice({ children }: { children: ReactNode }) {
  return (
    <div role="status">
      {children && (
        <div className="message" data-tone="good">
          <Icon name="check" />
          <div>{children}</div>
        </div>
      )}
    </div>
  );
}

interface DialogProps {
  title: string;
  open: boolean;
  onClose: () => void;
  wide?: boolean;
  /** Close when the reader clicks outside. Only for something to read, never for words they typed. */
  dismissible?: boolean;
  children: ReactNode;
}

/** Native modal dialog. The browser contains focus, handles Escape and returns focus when it closes. */
export function Dialog({ title, open, onClose, wide, dismissible, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      // Start at the marked control or in the form. Without either, the browser starts at the first button.
      dialog.querySelector<HTMLElement>("[data-autofocus], form :is(input, textarea, select)")?.focus();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);
  // Safari has no closedby yet, so a press outside is found by hand there.
  const outside = (event: MouseEvent<HTMLDialogElement>) => {
    if (!dismissible || "closedBy" in HTMLDialogElement.prototype || event.target !== ref.current) return;
    const { left, right, top, bottom } = ref.current.getBoundingClientRect();
    const { clientX: x, clientY: y } = event;
    if (x < left || x > right || y < top || y > bottom) ref.current.close();
  };
  return (
    <dialog
      ref={ref}
      closedby={dismissible ? "any" : undefined}
      onClick={outside}
      className="dialog"
      data-wide={wide ? "" : undefined}
      aria-labelledby={id}
      onClose={(event) => {
        // React passes on the closing of a dialog inside this one.
        if (event.target === event.currentTarget) onClose();
      }}
    >
      {open && (
        <div className="stack">
          <div className="row row-between">
            <h2 id={id}>{title}</h2>
            {/* Closing the dialog itself lets the browser return focus before the page removes it. */}
            <Button kind="quiet" icon="close" iconOnly="Close" onClick={() => ref.current?.close()} />
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

interface ConfirmProps {
  title: string;
  open: boolean;
  /** Names what happens, such as "Delete tag". */
  action: string;
  /** Danger for what is lost, primary for what can be undone, such as archiving. */
  tone?: "danger" | "primary";
  /** Names the safe choice, such as "Keep it here". */
  cancel?: string;
  onClose: () => void;
  onConfirm: () => void;
  children: ReactNode;
}

/** Ask before something is lost. Focus starts on the safe choice. */
export function Confirm(props: ConfirmProps) {
  const { title, open, action, tone = "danger", cancel = "Cancel", onClose, onConfirm, children } = props;
  return (
    <Dialog title={title} open={open} onClose={onClose}>
      {children}
      <div className="row">
        {/* Focus starts on the safe choice. */}
        <Button data-autofocus="" onClick={onClose}>
          {cancel}
        </Button>
        <Button
          kind={tone}
          onClick={() => {
            onClose();
            onConfirm();
          }}
        >
          {action}
        </Button>
      </div>
    </Dialog>
  );
}

interface TabsProps<Value extends string> {
  label: string;
  value: Value;
  options: { value: Value; label: string; icon?: IconName }[];
  onChange: (value: Value) => void;
  children: ReactNode;
  /** Keep the row of tabs in the page's sticky top. */
  inTop?: boolean;
}

/** Tabs with arrow key movement. The panel belongs to the selected tab. */
export function Tabs<Value extends string>(props: TabsProps<Value>) {
  const { label, value, options, onChange, children, inTop } = props;
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  // The row scrolls sideways when it is narrow, so the chosen tab always comes into view.
  useEffect(() => {
    const tabs = list.current;
    const tab = tabs?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!tabs || !tab || tabs.scrollWidth <= tabs.clientWidth) return;
    // Only the row moves. Scrolling the tab into view would also move whatever holds the row.
    const [row, chosen] = [tabs.getBoundingClientRect(), tab.getBoundingClientRect()];
    const room = 32;
    if (chosen.left < row.left) tabs.scrollLeft -= row.left - chosen.left + room;
    else if (chosen.right > row.right) tabs.scrollLeft += chosen.right - row.right + room;
  }, [value]);
  // A mouse can drag the row sideways. A drag is not a click, so no tab is chosen by it.
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null);
  const move = (step: number) => {
    const index = options.findIndex((option) => option.value === value);
    const next = options[(index + step + options.length) % options.length]!;
    onChange(next.value);
    list.current?.querySelector<HTMLElement>(`[data-value="${next.value}"]`)?.focus();
  };
  const tabs = (
    <div
      className="tabs"
      role="tablist"
      aria-label={label}
      ref={list}
      onPointerDown={(event) => {
        const tabs = list.current;
        if (
          event.pointerType !== "mouse" ||
          event.button !== 0 ||
          !tabs ||
          tabs.scrollWidth <= tabs.clientWidth
        )
          return;
        drag.current = { x: event.clientX, left: tabs.scrollLeft, moved: false };
      }}
      onPointerMove={(event) => {
        const tabs = list.current;
        const start = drag.current;
        if (!tabs || !start || !(event.buttons & 1)) return;
        const distance = event.clientX - start.x;
        if (!start.moved && Math.abs(distance) < 5) return;
        if (!start.moved) tabs.setPointerCapture(event.pointerId);
        start.moved = true;
        tabs.scrollLeft = start.left - distance;
      }}
      onPointerUp={() => {
        // The click that follows a drag still needs to see it, so forget it afterwards.
        setTimeout(() => (drag.current = null));
      }}
      onPointerCancel={() => (drag.current = null)}
      onClickCapture={(event) => {
        if (!drag.current?.moved) return;
        event.preventDefault();
        event.stopPropagation();
      }}
      onKeyDown={(event) => {
        if (event.key === "ArrowRight") move(1);
        else if (event.key === "ArrowLeft") move(-1);
        else return;
        event.preventDefault();
      }}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="tab"
          id={`${id}-${option.value}`}
          data-value={option.value}
          aria-selected={option.value === value}
          aria-controls={`${id}-panel`}
          tabIndex={option.value === value ? 0 : -1}
          onClick={() => onChange(option.value)}
        >
          {option.icon && <Icon name={option.icon} />}
          {option.label}
        </button>
      ))}
    </div>
  );
  return (
    <div className="stack">
      {inTop ? <InPageTop slot="tabs">{tabs}</InPageTop> : tabs}
      <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${value}`} className="stack">
        {children}
      </div>
    </div>
  );
}
