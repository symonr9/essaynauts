"use client";

import {
  type ComponentProps,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
  createContext,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { type Entered, Surrounding } from "./entered";
import { Icon, type IconName } from "./icon";
import { InPageTop, SidePanel } from "./page-top";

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
  const tip = (props as { "data-tip"?: string })["data-tip"];
  const unavailable = busy || props["aria-disabled"] === true || undefined;
  return (
    <button
      type="button"
      {...props}
      className={className ? `button ${className}` : "button"}
      data-kind={kind}
      data-icon-only={iconOnly ? "" : undefined}
      aria-label={iconOnly ?? props["aria-label"]}
      data-tip={tip ?? iconOnly}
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
  /** Only assistive technology gets the label, because the place or a placeholder says the same. */
  hideLabel?: boolean;
  hint?: ReactNode;
  error?: string | null;
  children: (control: { id: string; "aria-describedby"?: string; "aria-invalid"?: true }) => ReactNode;
}

/** Connect a label, hint and error to one control. */
export function Field({ label, hideLabel, hint, error, children }: FieldProps) {
  const id = useId();
  const described = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;
  return (
    <div className="field">
      <label htmlFor={id} className={hideLabel ? "visually-hidden" : undefined}>
        {label}
      </label>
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
  /** A dialog starts at the chosen one. */
  first?: boolean;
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
              data-autofocus={(props.first && option.value === props.value) || undefined}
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

const Leave = createContext<() => void>(() => {});

/** Close the dialog around this. It asks first when the reader entered something. */
export const useLeave = () => useContext(Leave);

interface DialogProps {
  title: string;
  /** What is in it names it, as an item in its window does. */
  titleId?: string;
  /** One item with a top and a foot of its own, which stay while its middle scrolls. */
  isItem?: boolean;
  open: boolean;
  onClose: () => void;
  wide?: boolean;
  /** Work is under way, so the dialog stays. */
  busy?: boolean;
  children: ReactNode;
}

/**
 * Native modal dialog. The browser contains focus and returns it on closing. Escape, the X and a press outside close
 * it, and ask first when the reader entered something. A form in it uses CancelButton, which does the same.
 */
export function Dialog({ title, titleId, isItem = false, open, onClose, wide, busy, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const ownId = useId();
  const id = titleId ?? ownId;
  /** Null until the first question, so that a question holds no question of its own. */
  const [asking, setAsking] = useState<boolean | null>(null);
  const isLeaving = useRef(false);
  const isTouched = useRef(false);
  const entered = useRef(new Map<string, Entered>());
  const opener = useRef<HTMLElement | null>(null);
  const lastFocus = useRef<HTMLElement | null>(null);
  /** This closing was allowed, or the page asked for it. */
  const mayClose = useRef(false);
  const surrounding = useMemo(
    () => ({
      isItem,
      report: (form: string, next: Entered | null) =>
        void (next ? entered.current.set(form, next) : entered.current.delete(form)),
    }),
    [isItem],
  );
  const close = () => {
    mayClose.current = true;
    ref.current?.close();
  };
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      mayClose.current = false;
      isTouched.current = false;
      opener.current = document.activeElement as HTMLElement | null;
      dialog.showModal();
      // Start at the marked control or in the form. Without either, the browser starts at the first button.
      dialog
        .querySelector<HTMLElement>("[data-autofocus], form :is(input:not([hidden]), textarea, select)")
        ?.focus();
    }
    if (!open && dialog.open) {
      mayClose.current = true;
      dialog.close();
    }
  }, [open]);
  useEffect(() => {
    // The question has closed by now. While it was open, the browser could not return focus to the page.
    if (asking || !isLeaving.current) return;
    isLeaving.current = false;
    for (const { discard } of entered.current.values()) discard?.();
    close();
  }, [asking]);
  const holds = (): "work" | "words" | null => {
    const forms = [...entered.current.values()];
    if (busy || forms.some((form) => form.busy)) return "work";
    const told = forms.map(({ dirty }) => dirty).filter((dirty) => dirty !== undefined);
    if (!told.length) return isTouched.current && !isItem ? "words" : null;
    return told.some((dirty) => (typeof dirty === "function" ? dirty() : dirty)) ? "words" : null;
  };
  /** Whether the dialog may close now. If the reader entered something, ask. */
  const isFree = () => {
    const held = holds();
    if (held === "words") setAsking(true);
    return held === null;
  };
  const leave = () => {
    if (isFree()) close();
  };
  // Safari has no closedby yet, so a press outside is found by hand there. It has to begin and end outside.
  const pressedOutside = useRef(false);
  const isOutside = (event: MouseEvent<HTMLDialogElement>) => {
    if ("closedBy" in HTMLDialogElement.prototype || event.target !== ref.current) return false;
    const { left, right, top, bottom } = ref.current.getBoundingClientRect();
    const { clientX: x, clientY: y } = event;
    return x < left || x > right || y < top || y > bottom;
  };
  return (
    <dialog
      ref={ref}
      closedby="any"
      onPointerDown={(event) => (pressedOutside.current = isOutside(event))}
      onClick={(event) => pressedOutside.current && isOutside(event) && leave()}
      className={isItem ? "dialog item-window" : "dialog"}
      data-wide={wide ? "" : undefined}
      aria-labelledby={id}
      // Until what is in it has loaded, it has no title to take its name from.
      aria-label={titleId ? title : undefined}
      onInput={(event) => {
        // Words to search for are nothing to lose. A dialog inside this one looks after itself.
        const field = event.target as HTMLInputElement;
        if (field.type !== "search" && field.closest("dialog") === ref.current) isTouched.current = true;
      }}
      onFocus={({ target }) => {
        if (target !== ref.current && target.closest("dialog") === ref.current) lastFocus.current = target;
      }}
      onCancel={(event) => {
        // React passes on what happens to a dialog inside this one, and a file box has a cancel event too.
        if (event.target === event.currentTarget && !isFree()) event.preventDefault();
      }}
      onClose={(event) => {
        // The event comes a moment after the closing. A dialog opened again meanwhile stays.
        if (event.target !== event.currentTarget || event.currentTarget.open) return;
        // Chrome lets a second Escape close the question and this dialog together. What was entered stays, as with
        // the first Escape.
        if (open && !mayClose.current && holds()) {
          setAsking((asked) => asked && false);
          const field = lastFocus.current;
          ref.current?.showModal();
          field?.focus();
          return;
        }
        // After such a return the browser may have forgotten who opened the dialog, and leave focus in here.
        const now = document.activeElement;
        if (now === document.body || ref.current?.contains(now)) opener.current?.focus();
        onClose();
      }}
    >
      {open && (
        <Surrounding value={surrounding}>
          {isItem ? (
            <Leave value={leave}>{children}</Leave>
          ) : (
            <div className="stack">
              <div className="row row-between">
                <h2 id={id}>{title}</h2>
                {/* Closing the dialog itself lets the browser return focus before the page removes it. */}
                <Button kind="quiet" icon="close" iconOnly="Close" onClick={leave} />
              </div>
              <Leave value={leave}>{children}</Leave>
            </div>
          )}
        </Surrounding>
      )}
      {asking !== null && (
        <Confirm
          title="Close without saving?"
          // A save that ends meanwhile closes the dialog, and the question goes with it.
          open={open && asking}
          action="Discard and close"
          cancel="Keep editing"
          onClose={() => setAsking(false)}
          onConfirm={() => (isLeaving.current = true)}
        >
          <p>You’ll lose what you entered.</p>
        </Confirm>
      )}
    </dialog>
  );
}

/** Cancel for a form in a dialog. Like Escape, it asks first when the reader entered something. */
export function CancelButton({ busy, label = "Cancel" }: { busy?: boolean; label?: string }) {
  const leave = useLeave();
  return (
    <Button busy={busy} onClick={leave}>
      {label}
    </Button>
  );
}

interface ConfirmProps {
  title: string;
  open: boolean;
  /** Names what happens, such as "Delete tag". */
  action: string;
  /** Danger for what is lost, primary for what can be undone, such as archiving. */
  tone?: "danger" | "primary";
  /** Names the safe choice, such as "Cancel". */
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

interface DiscardButtonProps {
  /** Something here would be lost, so the button asks first. */
  dirty: boolean;
  label: string;
  /** Its name while nothing is entered. Without one, the button is there only when something is. */
  idle?: string;
  busy?: boolean;
  onDiscard: () => void;
  /** What stays, or that it cannot be undone. */
  children: ReactNode;
}

/** Let go of what was typed in a form on a page. */
export function DiscardButton({ dirty, label, idle, busy, onDiscard, children }: DiscardButtonProps) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      {(dirty || idle) && (
        <Button busy={busy} onClick={() => (dirty ? setAsking(true) : onDiscard())}>
          {dirty ? label : idle}
        </Button>
      )}
      <Confirm
        title="Discard what you typed?"
        // A save that ends meanwhile leaves nothing to ask about.
        open={asking && dirty}
        action="Discard"
        cancel="Keep editing"
        onClose={() => setAsking(false)}
        onConfirm={onDiscard}
      >
        <p>{children}</p>
      </Confirm>
    </>
  );
}

interface TabsProps<Value extends string> {
  label: string;
  value: Value;
  /** A mark is a short word about the tab, such as Active. */
  options: { value: Value; label: string; icon?: IconName; mark?: string | null }[];
  onChange: (value: Value) => void;
  children: ReactNode;
  /** Keep the row of tabs in the page's sticky top. */
  inTop?: boolean;
  /** Stand the tabs in a column at the left where the window has room. Give each an icon. */
  side?: boolean;
  /** Something small for the foot of that column. A narrow window shows it above the panel. */
  beside?: ReactNode;
}

/** The width from which tabs can stand beside their panel. globals.css has the same one. */
const SIDE_TABS = "(min-width: 70rem)";
const onWidth = (changed: () => void) => {
  const query = window.matchMedia(SIDE_TABS);
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
};
/** The server cannot know the width, so it leaves the tabs beside their panel and the style sheet lays them out. */
const useHasSide = () =>
  useSyncExternalStore(
    onWidth,
    () => window.matchMedia(SIDE_TABS).matches,
    () => true,
  );

/** Tabs with arrow key movement. The panel belongs to the selected tab. */
export function Tabs<Value extends string>(props: TabsProps<Value>) {
  const { label, value, options, onChange, children, inTop, side, beside } = props;
  const isBeside = useHasSide() && side === true;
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
      aria-orientation={isBeside ? "vertical" : undefined}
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
        if (event.key === (isBeside ? "ArrowDown" : "ArrowRight")) move(1);
        else if (event.key === (isBeside ? "ArrowUp" : "ArrowLeft")) move(-1);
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
          {option.icon &&
            (side ? (
              <span className="side-tab-icon">
                <Icon name={option.icon} />
              </span>
            ) : (
              <Icon name={option.icon} />
            ))}
          {option.label}
          {option.mark && <span className="badge">{option.mark}</span>}
        </button>
      ))}
    </div>
  );
  const row = inTop && !isBeside ? <InPageTop slot="tabs">{tabs}</InPageTop> : tabs;
  const panel = (
    <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${value}`} className="stack">
      {side ? <SidePanel isBeside={isBeside}>{children}</SidePanel> : children}
    </div>
  );
  return side ? (
    <div className="side-tabs">
      <div className="side-column">
        {row}
        {beside}
      </div>
      {panel}
    </div>
  ) : (
    <div className="stack">
      {row}
      {panel}
    </div>
  );
}
