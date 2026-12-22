"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  ArrowLeft,
  Check,
  PhoneCall,
} from "lucide-react";
import { submitRequest, type RequestState } from "./actions";
import { Button } from "@/components/ui/Button";
import { Label, Input, Select, Textarea } from "@/components/ui/Field";
import { Card } from "@/components/ui/Card";
import { MatchList } from "@/components/tutors/MatchCard";
import { BOARDS, SUBJECTS, LEVELS, MODES, GENDER_PREF } from "@/lib/constants";
import { requestSchema, fieldError, normalisePhone, LIMITS } from "@/lib/validation";
import { useT } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n/dictionaries";
import { cn } from "@/lib/utils";

const initial: RequestState = { ok: false };

const STEP_LABELS: MessageKey[] = ["find.step1", "find.step2", "find.step3", "find.step4"];

/** Which field names live on each step (drives validation + error routing). */
const STEP_FIELDS: Record<number, string[]> = {
  1: ["contact_name", "phone"],
  2: ["child_grade", "board", "subjects"],
  3: ["area", "mode", "budget", "gender_pref", "full_address", "notes"],
};
const INPUT_STEPS = [1, 2, 3];
const LAST_INPUT_STEP = 3;

/** Reverse lookup: field name → step it belongs to. */
const FIELD_STEP: Record<string, number> = Object.fromEntries(
  Object.entries(STEP_FIELDS).flatMap(([n, fields]) =>
    fields.map((f) => [f, Number(n)])
  )
);

/** Field → i18n key; values are error KEYS from lib/validation.ts. */
type Errors = Record<string, string>;

/* ── Field error line ─────────────────────────────────────────── */
function Msg({ id, error }: { id: string; error?: string }) {
  const t = useT();
  if (!error) return null;
  return (
    <p id={id} className="mt-1.5 flex items-center gap-1.5 text-sm text-destructive">
      <AlertCircle className="h-4 w-4 shrink-0" aria-hidden />
      {t(error)}
    </p>
  );
}

function Stepper({
  step,
  completed,
  onJump,
}: {
  step: number;
  completed: Set<number>;
  onJump?: (n: number) => void;
}) {
  const t = useT();
  return (
    <ol className="flex items-center">
      {STEP_LABELS.map((label, i) => {
        const n = i + 1;
        const done = completed.has(n) && n !== step;
        const active = n === step;
        // Reachable by click: the current step, any earlier step, or the next
        // step after the last completed one. Future steps stay locked until the
        // ones before them validate (enforced again in onJump).
        const reachable =
          !!onJump && (n <= step || completed.has(n) || completed.has(n - 1));
        return (
          <li key={label} className="flex flex-1 items-center last:flex-none">
            <div className="flex flex-col items-center gap-1.5">
              <button
                type="button"
                onClick={() => reachable && onJump?.(n)}
                disabled={!reachable}
                aria-current={active ? "step" : undefined}
                aria-label={t(label)}
                className={cn(
                  "grid h-9 w-9 place-items-center rounded-full border-2 text-sm font-bold transition-colors",
                  reachable ? "cursor-pointer" : "cursor-not-allowed",
                  done
                    ? "border-primary bg-primary text-primary-foreground"
                    : active
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border bg-card text-muted-foreground"
                )}
              >
                {done ? <Check className="h-4 w-4" aria-hidden /> : n}
              </button>
              <span
                className={cn(
                  "hidden text-xs font-medium sm:block",
                  active ? "text-foreground" : "text-muted-foreground"
                )}
              >
                {t(label)}
              </span>
            </div>
            {n < STEP_LABELS.length && (
              <span
                className={cn(
                  "mx-2 h-0.5 flex-1 rounded-full transition-colors",
                  completed.has(n) ? "bg-primary" : "bg-border"
                )}
                aria-hidden
              />
            )}
          </li>
        );
      })}
    </ol>
  );
}

export function RequestForm() {
  const t = useT();
  const [state, action, pending] = useActionState(submitRequest, initial);
  const [step, setStep] = useState(1);
  const [errors, setErrors] = useState<Errors>({});
  const [completed, setCompleted] = useState<Set<number>>(new Set());
  const [notesLen, setNotesLen] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);
  // Set synchronously on the first submit, so a fast double-click can't send
  // a second request before React re-renders with `pending` (QA FT-19).
  const submittingRef = useRef(false);

  // Route server-side field errors back to the step that owns the failing
  // field, so the stepper jumps the parent to exactly where the fix is needed.
  useEffect(() => {
    submittingRef.current = false; // a response arrived: allow a retry
    const fe = state.fieldErrors;
    if (fe && Object.keys(fe).length) {
      setErrors((prev) => {
        const merged = { ...prev };
        for (const [k, v] of Object.entries(fe)) if (v?.[0]) merged[k] = v[0];
        return merged;
      });
      setCompleted((prev) => {
        const set = new Set(prev);
        for (const k of Object.keys(fe)) {
          const owning = FIELD_STEP[k];
          if (owning) set.delete(owning);
        }
        return set;
      });
      const steps = Object.keys(fe)
        .map((k) => FIELD_STEP[k])
        .filter((n): n is number => !!n);
      if (steps.length) setStep(Math.min(...steps));
    }
  }, [state]);

  /** Current value of a field, shaped the way the server action reads it. */
  function valueOf(name: string): unknown {
    const form = formRef.current;
    if (!form) return undefined;
    if (name === "subjects") {
      return Array.from(
        form.querySelectorAll<HTMLInputElement>('input[name="subjects"]:checked')
      ).map((i) => i.value);
    }
    const el = form.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement | null;
    return el?.value ?? "";
  }

  /** Validate one field with the SAME zod schema the server uses. */
  function checkField(name: string): string {
    return fieldError(requestSchema, name, valueOf(name));
  }

  function stepIsValid(n: number): boolean {
    return (STEP_FIELDS[n] ?? []).every((f) => !checkField(f));
  }

  function markCompleted(n: number, done: boolean) {
    setCompleted((prev) => {
      const nextSet = new Set(prev);
      if (done) nextSet.add(n);
      else nextSet.delete(n);
      return nextSet;
    });
  }

  function focusField(name: string) {
    const el = formRef.current?.elements.namedItem(name) as
      | HTMLElement
      | RadioNodeList
      | null;
    const focusable = el instanceof RadioNodeList ? (el[0] as HTMLElement) : el;
    focusable?.focus?.();
    focusable?.scrollIntoView?.({ behavior: "smooth", block: "center" });
  }

  /**
   * Validate the given steps in a SINGLE pass: collect every field error,
   * update error + completion state exactly once, and report the first invalid
   * step/field.
   */
  function runValidation(steps: number[]): {
    firstStep: number;
    firstField: string;
  } {
    const found: Errors = {};
    let firstStep = 0;
    let firstField = "";
    for (const n of steps) {
      for (const name of STEP_FIELDS[n] ?? []) {
        const err = checkField(name);
        if (err) {
          found[name] = err;
          if (!firstStep) {
            firstStep = n;
            firstField = name;
          }
        }
      }
    }
    setErrors((prev) => {
      const nextErrors = { ...prev };
      for (const n of steps)
        for (const f of STEP_FIELDS[n] ?? []) delete nextErrors[f];
      return { ...nextErrors, ...found };
    });
    setCompleted((prev) => {
      const set = new Set(prev);
      for (const n of steps) {
        const ok = (STEP_FIELDS[n] ?? []).every((f) => !found[f]);
        if (ok) set.add(n);
        else set.delete(n);
      }
      return set;
    });
    return { firstStep, firstField };
  }

  function goNext() {
    if (pending) return;
    const { firstField } = runValidation([step]);
    if (firstField) focusField(firstField);
    else setStep((s) => Math.min(s + 1, LAST_INPUT_STEP));
  }

  function goToStep(target: number) {
    if (pending || target === step) return;
    if (target < step) {
      setStep(target);
      return;
    }
    const range = INPUT_STEPS.filter((k) => k >= step && k < target);
    const { firstStep, firstField } = runValidation(range);
    if (firstStep) {
      setStep(firstStep);
      focusField(firstField);
    } else {
      setStep(target);
    }
  }

  /**
   * The ONE place the form is allowed to actually submit. On steps 1–2, Enter
   * only advances; only the last input step may submit, and only once every
   * input step is valid.
   */
  function onFormSubmit(e: React.FormEvent<HTMLFormElement>) {
    if (pending || submittingRef.current) {
      e.preventDefault();
      return;
    }
    if (step < LAST_INPUT_STEP) {
      e.preventDefault();
      goNext();
      return;
    }
    const { firstStep, firstField } = runValidation(INPUT_STEPS);
    if (firstStep) {
      e.preventDefault();
      setStep(firstStep);
      focusField(firstField);
      return;
    }
    submittingRef.current = true;
  }

  /** Clear a field's error as the user edits it, and drop the step's completed
   *  mark if the edit made it invalid. */
  function clearOnInput(e: React.FormEvent) {
    const target = e.target as HTMLInputElement;
    const name = target?.name;
    if (!name) return;
    if (name === "notes") setNotesLen(target.value.length);
    if (errors[name]) {
      setErrors((prev) => {
        const nextErrors = { ...prev };
        delete nextErrors[name];
        return nextErrors;
      });
    }
    const owningStep = FIELD_STEP[name];
    if (owningStep && completed.has(owningStep) && !stepIsValid(owningStep)) {
      markCompleted(owningStep, false);
    }
  }

  /** "+977 98-1234 5678" → "9812345678" once the parent leaves the field. */
  function tidyPhone(e: React.FocusEvent<HTMLInputElement>) {
    const n = normalisePhone(e.target.value);
    if (n !== e.target.value) e.target.value = n;
  }

  /** aria wiring for a field: invalid flag + link to its error message. */
  const a11y = (name: string) => ({
    id: `rq-${name}`,
    "aria-invalid": !!errors[name],
    "aria-describedby": errors[name] ? `rq-${name}-err` : undefined,
  });

  /* ── Step 4: submitted → matches / tracking ──────────────────── */
  if (state.ok) {
    const matches = state.matches ?? [];
    return (
      <div className="space-y-6">
        <Stepper step={4} completed={new Set([1, 2, 3])} />

        <Card className="text-center">
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-success/15 text-success">
            <CheckCircle2 className="h-7 w-7" aria-hidden />
          </div>
          <h2 className="mt-4 text-2xl font-bold text-foreground">{t("find.done")}</h2>
          <p className="mx-auto mt-2 max-w-md text-muted-foreground">
            {matches.length > 1
              ? t("find.doneMatches", { n: matches.length })
              : matches.length === 1
              ? t("find.doneMatch")
              : t("find.doneNone")}
          </p>

          {state.requestId && (
            <p className="mx-auto mt-4 inline-block rounded-lg bg-muted px-4 py-2 font-mono text-sm font-semibold text-foreground">
              {t("find.requestId")}: {state.requestId.slice(0, 8).toUpperCase()}
            </p>
          )}

          <p className="mt-4 flex items-center justify-center gap-2 text-sm text-muted-foreground">
            <PhoneCall className="h-4 w-4 shrink-0 text-primary" aria-hidden />
            {t("find.keepPhone")}
          </p>
        </Card>

        {matches.length > 0 && (
          <div>
            <h3 className="mb-4 text-lg font-bold text-foreground">{t("find.matchedTitle")}</h3>
            <MatchList matches={matches} mode={state.mode} />
            <p className="mt-4 text-center text-sm text-muted-foreground">
              {t("find.contactLater")}
            </p>
          </div>
        )}
      </div>
    );
  }

  const invalidCount = STEP_FIELDS[step]?.filter((f) => errors[f]).length ?? 0;

  /* ── Steps 1–3: the wizard ───────────────────────────────────── */
  return (
    <div className="space-y-6">
      <Stepper step={step} completed={completed} onJump={goToStep} />

      <form
        ref={formRef}
        action={action}
        noValidate
        onSubmit={onFormSubmit}
        onInput={clearOnInput}
        onChange={clearOnInput}
        className="space-y-6"
      >
        {state.error && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden />
            {t(state.error)}
          </div>
        )}
        {invalidCount > 0 && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden />
            {invalidCount > 1 ? t("find.fixMany") : t("find.fixOne")}
          </div>
        )}

        {/* Step 1 — About you */}
        <div className={cn(step !== 1 && "hidden")}>
          <Card className="space-y-5">
            <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">
              {t("find.step1")}
            </h3>
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <Label htmlFor="rq-contact_name">{t("find.name")}</Label>
                <Input
                  name="contact_name"
                  autoComplete="name"
                  maxLength={LIMITS.nameMax}
                  placeholder={t("find.namePh")}
                  {...a11y("contact_name")}
                />
                <Msg id="rq-contact_name-err" error={errors.contact_name} />
              </div>
              <div>
                <Label htmlFor="rq-phone" hint={t("find.mobileHint")}>{t("find.mobile")}</Label>
                <Input
                  name="phone"
                  type="tel"
                  inputMode="tel"
                  maxLength={LIMITS.phoneInputMax}
                  autoComplete="tel"
                  placeholder="98XXXXXXXX"
                  onBlur={tidyPhone}
                  {...a11y("phone")}
                />
                <Msg id="rq-phone-err" error={errors.phone} />
              </div>
            </div>
          </Card>
        </div>

        {/* Step 2 — About the tuition */}
        <div className={cn(step !== 2 && "hidden")}>
          <Card className="space-y-5">
            <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">
              {t("find.aboutTuition")}
            </h3>
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <Label htmlFor="rq-child_grade">{t("find.level")}</Label>
                <Select name="child_grade" defaultValue="" {...a11y("child_grade")}>
                  <option value="" disabled>
                    {t("find.levelPh")}
                  </option>
                  {LEVELS.map((l) => (
                    <option key={l} value={l}>
                      {t(`opt.${l}`)}
                    </option>
                  ))}
                </Select>
                <Msg id="rq-child_grade-err" error={errors.child_grade} />
              </div>
              <div>
                <Label htmlFor="rq-board">{t("find.board")}</Label>
                {/* Defaults to NEB by decision: most parents are NEB. */}
                <Select name="board" defaultValue="NEB" {...a11y("board")}>
                  {BOARDS.map((b) => (
                    <option key={b} value={b}>
                      {t(`opt.${b}`)}
                    </option>
                  ))}
                </Select>
                <Msg id="rq-board-err" error={errors.board} />
              </div>
            </div>

            <fieldset aria-describedby={errors.subjects ? "rq-subjects-err" : undefined}>
              <legend className="mb-1.5 block text-sm font-bold text-foreground">
                {t("find.subjects")}{" "}
                <span className="font-normal text-muted-foreground">{t("find.subjectsHint")}</span>
              </legend>
              <div className="flex flex-wrap gap-2">
                {SUBJECTS.map((s) => (
                  <label
                    key={s}
                    className="cursor-pointer rounded-full border border-border bg-card px-3.5 py-1.5 text-sm text-muted-foreground transition-colors hover:border-primary/50 has-[:checked]:border-primary has-[:checked]:bg-primary/10 has-[:checked]:text-primary has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring"
                  >
                    <input type="checkbox" name="subjects" value={s} className="sr-only" />
                    {t(`opt.${s}`)}
                  </label>
                ))}
              </div>
              <Msg id="rq-subjects-err" error={errors.subjects} />
            </fieldset>
          </Card>
        </div>

        {/* Step 3 — Where & budget */}
        <div className={cn(step !== 3 && "hidden")}>
          <Card className="space-y-5">
            <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">
              {t("find.step3")}
            </h3>
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <Label htmlFor="rq-area" hint={t("find.areaHint")}>{t("find.area")}</Label>
                <Input
                  name="area"
                  required
                  maxLength={LIMITS.areaMax}
                  autoComplete="address-level2"
                  placeholder={t("find.areaPh")}
                  {...a11y("area")}
                />
                <Msg id="rq-area-err" error={errors.area} />
              </div>
              <div>
                <Label htmlFor="rq-mode">{t("find.mode")}</Label>
                {/* Defaults to Home by decision. */}
                <Select name="mode" defaultValue="Home" {...a11y("mode")}>
                  {MODES.map((m) => (
                    <option key={m} value={m}>
                      {t(`opt.${m}`)}
                    </option>
                  ))}
                </Select>
                <Msg id="rq-mode-err" error={errors.mode} />
              </div>
              <div>
                <Label htmlFor="rq-budget" hint={t("find.budgetHint")}>{t("find.budget")}</Label>
                <Input
                  name="budget"
                  type="number"
                  inputMode="numeric"
                  min={LIMITS.budgetMin}
                  max={LIMITS.budgetMax}
                  step={1}
                  placeholder="8000"
                  {...a11y("budget")}
                />
                <Msg id="rq-budget-err" error={errors.budget} />
              </div>
              <div>
                <Label htmlFor="rq-gender_pref" hint={t("find.optional")}>{t("find.gender")}</Label>
                <Select name="gender_pref" defaultValue="Any" {...a11y("gender_pref")}>
                  {GENDER_PREF.map((g) => (
                    <option key={g} value={g}>
                      {t(`opt.${g}`)}
                    </option>
                  ))}
                </Select>
                <Msg id="rq-gender_pref-err" error={errors.gender_pref} />
              </div>
            </div>
            <div>
              <Label htmlFor="rq-full_address" hint={t("find.addressHint")}>{t("find.address")}</Label>
              <Input
                name="full_address"
                maxLength={LIMITS.addressMax}
                autoComplete="street-address"
                placeholder={t("find.addressPh")}
                {...a11y("full_address")}
              />
              <Msg id="rq-full_address-err" error={errors.full_address} />
            </div>
            <div>
              <Label htmlFor="rq-notes" hint={t("find.optional")}>{t("find.notes")}</Label>
              <Textarea
                name="notes"
                maxLength={LIMITS.notesMax}
                placeholder={t("find.notesPh")}
                {...a11y("notes")}
              />
              <div className="mt-1 flex items-start justify-between gap-3">
                <Msg id="rq-notes-err" error={errors.notes} />
                <p
                  className={cn(
                    "ml-auto text-xs tabular-nums",
                    notesLen >= LIMITS.notesMax ? "text-destructive" : "text-muted-foreground"
                  )}
                  aria-live="polite"
                >
                  {t("find.chars", { n: notesLen, max: LIMITS.notesMax })}
                </p>
              </div>
            </div>
          </Card>
        </div>

        {/* Nav controls. data-wa-avoid: the floating WhatsApp button moves
            aside on phones while this row is at the bottom of the screen. */}
        <div data-wa-avoid className="flex items-center justify-between gap-3">
          {step > 1 ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => setStep((s) => s - 1)}
            >
              <ArrowLeft className="h-4 w-4" aria-hidden /> {t("find.back")}
            </Button>
          ) : (
            <span />
          )}

          {step < LAST_INPUT_STEP ? (
            // Distinct `key` from the submit button so React never reuses this
            // DOM node and flips its type to "submit" mid-click.
            <Button key="next-btn" type="button" onClick={goNext} disabled={pending}>
              {t("find.next")} <ArrowRight className="h-4 w-4" aria-hidden />
            </Button>
          ) : (
            <Button
              key="submit-btn"
              type="submit"
              size="lg"
              disabled={pending}
              aria-busy={pending || undefined}
            >
              {pending ? t("find.sending") : t("find.send")}
            </Button>
          )}
        </div>

        <p className="text-center text-xs text-muted-foreground">{t("find.noPayment")}</p>
      </form>
    </div>
  );
}
