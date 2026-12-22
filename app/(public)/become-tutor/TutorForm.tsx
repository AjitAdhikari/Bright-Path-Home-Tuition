"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import {
  PartyPopper,
  AlertCircle,
  Paperclip,
  ArrowRight,
  ArrowLeft,
  Check,
  Search,
  Clock,
  Mail,
  ShieldCheck,
  FileCheck2,
} from "lucide-react";
import { submitApplication, type TutorState } from "./actions";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Label, Input, Select, Textarea } from "@/components/ui/Field";
import { Card } from "@/components/ui/Card";
import {
  LEVELS,
  DOC_TYPES,
  AGREEMENT_VERSION,
  MAX_DOC_BYTES,
  type DocTypeSpec,
} from "@/lib/constants";
import {
  tutorSchema,
  fieldError,
  normalisePhone,
  extOf,
  LIMITS,
  TUTOR_GENDERS,
} from "@/lib/validation";
import { useT } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n/dictionaries";
import { cn } from "@/lib/utils";
import {
  AgreementDocument,
  AGREEMENT_CHECKBOX_LABEL,
  formatAgreementDate,
} from "./Agreement";

const initial: TutorState = { ok: false };

const STEP_LABELS: MessageKey[] = [
  "tutor.step1",
  "tutor.step2",
  "tutor.step3",
  "tutor.step4",
  "tutor.step5",
];
const TOTAL_STEPS = STEP_LABELS.length;
const LAST_STEP = TOTAL_STEPS; // 5 — the Verification / submit step
const AGREEMENT_STEP = 4;

const STEP_FIELDS: Record<number, string[]> = {
  1: ["full_name", "phone", "email"],
  2: ["education", "experience_years", "gender", "areas", "levels", "bio"],
  // Every document field, so a bad optional file also blocks progress.
  3: DOC_TYPES.map((d) => d.type),
};
const INPUT_STEPS = [1, 2, 3];
const AGREEMENT_ERROR = "err.agreement";

/** Reverse lookup: field name → step it belongs to. */
const FIELD_STEP: Record<string, number> = Object.fromEntries(
  Object.entries(STEP_FIELDS).flatMap(([n, fields]) =>
    fields.map((f) => [f, Number(n)])
  )
);

/** Field → i18n key (or a sentence naming a file, which t() passes through). */
type Errors = Record<string, string>;

/* ── Field error line ─────────────────────────────────────────── */
function Msg({ id, error }: { id?: string; error?: string }) {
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

/**
 * Client-side pre-check for the files picked in one document field: allowed
 * extension and ≤ 5 MB each. Only a convenience: the server re-checks size and
 * the real file type from the bytes, so a renamed .exe is still rejected.
 * Returns an error (key or sentence) or "".
 */
function checkPickedFiles(
  spec: DocTypeSpec,
  files: FileList | null | undefined,
  t: (k: string, v?: Record<string, string | number>) => string
): string {
  if (!files?.length) return spec.requirement === "required" ? "err.docRequired" : "";
  for (const f of Array.from(files)) {
    if (!spec.exts.includes(extOf(f.name))) {
      return t("tutor.fileType", {
        file: f.name,
        types: spec.exts.filter((e) => e !== "jpeg").map((e) => e.toUpperCase()).join(", "),
      });
    }
    if (f.size > MAX_DOC_BYTES) return t("tutor.fileTooBig", { file: f.name });
  }
  return "";
}

function docNoteKey(spec: DocTypeSpec): MessageKey {
  if (spec.type === "cv") return "doc.note.cv";
  return spec.multiple ? "doc.note.multi" : "doc.note.single";
}

function FileField({
  spec,
  error,
  onPicked,
}: {
  spec: DocTypeSpec;
  error?: string;
  onPicked: (input: HTMLInputElement) => void;
}) {
  const t = useT();
  const required = spec.requirement === "required";
  const id = `tf-${spec.type}`;
  return (
    <div>
      <Label htmlFor={id} hint={required ? undefined : t("find.optional")}>
        {t(`doc.${spec.type}`)} {required && <span className="text-destructive">*</span>}
      </Label>
      <input
        id={id}
        type="file"
        name={spec.type}
        accept={spec.accept}
        multiple={spec.multiple}
        aria-invalid={!!error}
        aria-describedby={`${id}-note${error ? ` ${id}-err` : ""}`}
        onChange={(e) => onPicked(e.currentTarget)}
        className={cn(
          "block w-full cursor-pointer rounded-lg border bg-card text-sm text-muted-foreground transition-colors file:mr-4 file:cursor-pointer file:border-0 file:bg-muted file:px-4 file:py-2.5 file:text-sm file:font-semibold file:text-foreground hover:file:bg-border focus:outline-none focus:ring-2 focus:ring-ring/40",
          error ? "border-destructive" : "border-input focus:border-ring"
        )}
      />
      <p id={`${id}-note`} className="mt-1 text-xs text-muted-foreground">
        {t(docNoteKey(spec))}
      </p>
      <Msg id={`${id}-err`} error={error} />
    </div>
  );
}

export function TutorForm() {
  const t = useT();
  const [state, action, pending] = useActionState(submitApplication, initial);
  const [step, setStep] = useState(1);
  const [errors, setErrors] = useState<Errors>({});
  const [completed, setCompleted] = useState<Set<number>>(new Set());
  // Agreement (Step 4) state. `accepted` is the mandatory checkbox; `fullName`
  // mirrors the Step 1 name so the agreement updates live; `agreementDate` is
  // generated once and kept stable for the whole session.
  const [accepted, setAccepted] = useState(false);
  const [fullName, setFullName] = useState("");
  const [bioLen, setBioLen] = useState(0);
  const [agreementDate] = useState(() => formatAgreementDate(new Date()));
  const formRef = useRef<HTMLFormElement>(null);
  const submittingRef = useRef(false);

  // Route server-side errors back to the step that actually owns the failing
  // field — never blindly to Step 1. A general error (duplicate email, a
  // network/server failure) is shown as a banner without moving the stepper
  // or clearing any entered data.
  useEffect(() => {
    submittingRef.current = false;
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
    if (name === "levels") {
      return Array.from(
        form.querySelectorAll<HTMLInputElement>('input[name="levels"]:checked')
      ).map((i) => i.value);
    }
    const el = form.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement | null;
    return el?.value ?? "";
  }

  /** Validate one field. Text fields use the SAME zod schema as the server. */
  function checkField(name: string): string {
    const spec = DOC_TYPES.find((d) => d.type === name);
    if (spec) {
      const input = formRef.current?.elements.namedItem(name) as HTMLInputElement | null;
      return checkPickedFiles(spec, input?.files, t);
    }
    return fieldError(tutorSchema, name, valueOf(name));
  }

  /** Pure validity check for a step — no state changes, no focus. Step 4 is
   *  valid only when the agreement checkbox is checked; Step 5 (verification)
   *  has no blocking fields of its own. */
  function stepIsValid(n: number): boolean {
    if (n === AGREEMENT_STEP) return accepted;
    if (n === LAST_STEP) return true;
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
   * update error + completion state exactly once (no stale-closure batching
   * bugs), and report the first invalid step/field. The caller decides where to
   * navigate — nothing here forces Step 1.
   */
  function runValidation(steps: number[]): {
    firstStep: number;
    firstField: string;
  } {
    const found: Errors = {};
    let firstStep = 0;
    let firstField = "";
    for (const n of steps) {
      if (n === AGREEMENT_STEP) {
        if (!accepted) {
          found.agreement = AGREEMENT_ERROR;
          if (!firstStep) {
            firstStep = n;
            firstField = "agreement_accepted";
          }
        }
        continue;
      }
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
      for (const n of steps) {
        if (n === AGREEMENT_STEP) delete nextErrors.agreement;
        else for (const f of STEP_FIELDS[n] ?? []) delete nextErrors[f];
      }
      return { ...nextErrors, ...found };
    });
    setCompleted((prev) => {
      const set = new Set(prev);
      for (const n of steps) {
        const ok =
          n === AGREEMENT_STEP
            ? accepted
            : (STEP_FIELDS[n] ?? []).every((f) => !found[f]);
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
    else setStep((s) => Math.min(s + 1, LAST_STEP));
  }

  /**
   * Jump to a step via the stepper. Backward is always allowed; forward is only
   * allowed once every step in between validates, so the indicators can't bypass
   * validation. Navigates to the first invalid step if any.
   */
  function goToStep(target: number) {
    if (pending || target === step) return;
    if (target < step) {
      setStep(target);
      return;
    }
    const range: number[] = [];
    for (let k = step; k < target; k++) range.push(k);
    const { firstStep, firstField } = runValidation(range);
    if (firstStep) {
      setStep(firstStep);
      focusField(firstField);
    } else {
      setStep(target);
    }
  }

  /**
   * The ONE place the form is allowed to actually submit. Pressing Enter on an
   * earlier step only advances that step; only the last step may submit, and
   * only once every input step and the agreement are valid.
   */
  function onFormSubmit(e: React.FormEvent<HTMLFormElement>) {
    if (pending || submittingRef.current) {
      e.preventDefault();
      return;
    }
    if (step < LAST_STEP) {
      e.preventDefault();
      goNext();
      return;
    }
    const { firstStep, firstField } = runValidation([...INPUT_STEPS, AGREEMENT_STEP]);
    if (firstStep) {
      e.preventDefault();
      setStep(firstStep);
      focusField(firstField);
      return;
    }
    submittingRef.current = true;
  }

  /** Clear a field's error as the user edits it, and drop the step's completed
   *  mark if the edit made it invalid (so forward progress re-locks). */
  function clearOnInput(e: React.FormEvent) {
    const target = e.target as HTMLInputElement;
    const name = target?.name;
    if (!name || target.type === "file") return; // files: see onFilePicked
    // Keep the agreement's displayed teacher name in sync with Step 1 live.
    if (name === "full_name") setFullName(target.value);
    if (name === "bio") setBioLen(target.value.length);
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

  /** Check files as soon as they're picked; clear a rejected pick so a bad
   *  file can't ride along to the server unnoticed. */
  function onFilePicked(input: HTMLInputElement) {
    const spec = DOC_TYPES.find((d) => d.type === input.name);
    if (!spec) return;
    let err = checkPickedFiles(spec, input.files, t);
    // An empty optional field is fine; an empty required one is reported on Next.
    if (err === "err.docRequired") err = "";
    if (err) input.value = "";
    setErrors((prev) => {
      const next = { ...prev };
      if (err) next[spec.type] = err;
      else delete next[spec.type];
      return next;
    });
    if (err) markCompleted(3, false);
  }

  /** Toggle agreement acceptance. Checking clears the error and marks Step 4
   *  complete; unchecking immediately re-locks progress past Step 4. */
  function toggleAccepted(next: boolean) {
    setAccepted(next);
    markCompleted(AGREEMENT_STEP, next);
    if (next) {
      setErrors((prev) => {
        if (!prev.agreement) return prev;
        const nextErrors = { ...prev };
        delete nextErrors.agreement;
        return nextErrors;
      });
    }
  }

  /** "+977 98-1234 5678" → "9812345678" once the field loses focus. */
  function tidyPhone(e: React.FocusEvent<HTMLInputElement>) {
    const n = normalisePhone(e.target.value);
    if (n !== e.target.value) e.target.value = n;
  }

  const a11y = (name: string) => ({
    id: `tf-${name}`,
    "aria-invalid": !!errors[name],
    "aria-describedby": errors[name] ? `tf-${name}-err` : undefined,
  });

  /* ── Submitted → verification / tracking ─────────────────────── */
  if (state.ok) {
    return (
      <div className="space-y-6">
        <Stepper step={TOTAL_STEPS + 1} completed={new Set([1, 2, 3, 4, 5])} />
        <Card className="text-center">
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-primary/15 text-primary">
            <PartyPopper className="h-7 w-7" aria-hidden />
          </div>
          <h2 className="mt-4 text-2xl font-bold text-foreground">{t("tutor.doneTitle")}</h2>
          <p className="mx-auto mt-2 max-w-md text-muted-foreground">{t("tutor.doneLead")}</p>
          {state.applicationNumber && (
            <p className="mx-auto mt-4 inline-block rounded-lg bg-muted px-4 py-2 font-mono text-sm font-semibold text-foreground">
              {t("tutor.appId")}: {state.applicationNumber}
            </p>
          )}

          <ul className="mx-auto mt-6 max-w-sm space-y-3 text-left">
            <li className="flex items-start gap-3 text-sm">
              <Search className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
              <span className="text-muted-foreground">{t("tutor.done1")}</span>
            </li>
            <li className="flex items-start gap-3 text-sm">
              <Mail className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
              <span className="text-muted-foreground">{t("tutor.done2")}</span>
            </li>
            <li className="flex items-start gap-3 text-sm">
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
              <span className="text-muted-foreground">{t("tutor.done3")}</span>
            </li>
          </ul>

          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <ButtonLink href="/application-status">
              {t("tutor.track")} <ArrowRight className="h-4 w-4" aria-hidden />
            </ButtonLink>
            <ButtonLink href="/login" variant="outline">
              {t("tutor.goLogin")}
            </ButtonLink>
          </div>
        </Card>
      </div>
    );
  }

  const invalidCount = STEP_FIELDS[step]?.filter((f) => errors[f]).length ?? 0;

  /* ── Steps 1–5: the wizard ───────────────────────────────────── */
  return (
    <div className="space-y-6">
      <Stepper step={step} completed={completed} onJump={goToStep} />

      <div className="flex justify-end">
        <ButtonLink href="/application-status" variant="ghost" size="sm">
          <Search className="h-4 w-4" aria-hidden /> {t("tutor.track")}
        </ButtonLink>
      </div>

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
              {t("tutor.aboutYou")}
            </h3>
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <Label htmlFor="tf-full_name">{t("tutor.fullName")}</Label>
                <Input
                  name="full_name"
                  autoComplete="name"
                  maxLength={LIMITS.nameMax}
                  placeholder={t("tutor.fullNamePh")}
                  {...a11y("full_name")}
                />
                <Msg id="tf-full_name-err" error={errors.full_name} />
              </div>
              <div>
                <Label htmlFor="tf-phone">{t("tutor.mobile")}</Label>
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
                <Msg id="tf-phone-err" error={errors.phone} />
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor="tf-email" hint={t("tutor.emailHint")}>{t("tutor.email")}</Label>
                <Input
                  name="email"
                  type="email"
                  autoComplete="email"
                  maxLength={254}
                  placeholder="you@example.com"
                  {...a11y("email")}
                />
                <Msg id="tf-email-err" error={errors.email} />
              </div>
            </div>
          </Card>
        </div>

        {/* Step 2 — Teaching profile */}
        <div className={cn(step !== 2 && "hidden")}>
          <Card className="space-y-5">
            <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">
              {t("tutor.profile")}
            </h3>
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <Label htmlFor="tf-education">{t("tutor.education")}</Label>
                <Input name="education" maxLength={200} placeholder={t("tutor.educationPh")} {...a11y("education")} />
                <Msg id="tf-education-err" error={errors.education} />
              </div>
              <div>
                <Label htmlFor="tf-experience_years" hint={t("tutor.years")}>{t("tutor.experience")}</Label>
                <Input
                  name="experience_years"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  max={50}
                  step={0.5}
                  placeholder="3"
                  {...a11y("experience_years")}
                />
                <Msg id="tf-experience_years-err" error={errors.experience_years} />
              </div>
              <div>
                <Label htmlFor="tf-gender">{t("tutor.gender")}</Label>
                {/* Empty placeholder so "required" actually fires (QA BT-04). */}
                <Select name="gender" defaultValue="" {...a11y("gender")}>
                  <option value="" disabled>
                    {t("tutor.genderPh")}
                  </option>
                  {TUTOR_GENDERS.map((g) => (
                    <option key={g} value={g}>
                      {t(`opt.${g}`)}
                    </option>
                  ))}
                </Select>
                <Msg id="tf-gender-err" error={errors.gender} />
              </div>
              <div>
                <Label htmlFor="tf-areas">{t("tutor.areas")}</Label>
                <Input name="areas" maxLength={300} placeholder={t("tutor.areasPh")} {...a11y("areas")} />
                <Msg id="tf-areas-err" error={errors.areas} />
              </div>
            </div>

            <fieldset aria-describedby={errors.levels ? "tf-levels-err" : undefined}>
              <legend className="mb-1.5 block text-sm font-bold text-foreground">{t("tutor.levels")}</legend>
              <div className="flex flex-wrap gap-2">
                {LEVELS.map((l) => (
                  <label
                    key={l}
                    className="cursor-pointer rounded-full border border-border bg-card px-3.5 py-1.5 text-sm text-muted-foreground transition-colors hover:border-primary/50 has-[:checked]:border-primary has-[:checked]:bg-primary/10 has-[:checked]:text-primary has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring"
                  >
                    <input type="checkbox" name="levels" value={l} className="sr-only" />
                    {t(`opt.${l}`)}
                  </label>
                ))}
              </div>
              <Msg id="tf-levels-err" error={errors.levels} />
            </fieldset>

            <div>
              <Label htmlFor="tf-bio" hint={t("tutor.bioHint")}>{t("tutor.bio")}</Label>
              <Textarea
                name="bio"
                maxLength={LIMITS.bioMax}
                placeholder={t("tutor.bioPh")}
                {...a11y("bio")}
              />
              <div className="mt-1 flex items-start justify-between gap-3">
                <Msg id="tf-bio-err" error={errors.bio} />
                <p
                  className={cn(
                    "ml-auto text-xs tabular-nums",
                    bioLen > 0 && (bioLen < LIMITS.bioMin || bioLen >= LIMITS.bioMax)
                      ? "text-destructive"
                      : "text-muted-foreground"
                  )}
                  aria-live="polite"
                >
                  {t("find.chars", { n: bioLen, max: LIMITS.bioMax })}
                </p>
              </div>
            </div>
          </Card>
        </div>

        {/* Step 3 — Verification documents */}
        <div className={cn(step !== 3 && "hidden")}>
          <Card className="space-y-5">
            <div className="flex items-center gap-2">
              <Paperclip className="h-4 w-4 text-muted-foreground" aria-hidden />
              <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">
                {t("tutor.docs")}
              </h3>
            </div>
            <p className="-mt-2 text-sm text-muted-foreground">{t("tutor.docsLead")}</p>
            <div className="grid gap-5">
              {DOC_TYPES.map((spec) => (
                <FileField
                  key={spec.type}
                  spec={spec}
                  error={errors[spec.type]}
                  onPicked={onFilePicked}
                />
              ))}
            </div>
          </Card>
        </div>

        {/* Step 4 — Agreement & terms acceptance (legal text: English only for now) */}
        <div className={cn(step !== 4 && "hidden")}>
          <Card className="space-y-5">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-muted-foreground" aria-hidden />
              <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">
                {t("tutor.agreementTitle")}
              </h3>
            </div>
            <p className="-mt-2 text-sm text-muted-foreground">{t("tutor.agreementLead")}</p>

            <div lang="en" className="max-h-[32rem] overflow-y-auto rounded-xl border border-border bg-muted/30 p-1">
              <AgreementDocument teacherName={fullName} date={agreementDate} />
            </div>

            {/* Mandatory acceptance */}
            <label
              className={cn(
                "flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors",
                accepted
                  ? "border-primary bg-primary/5"
                  : errors.agreement
                  ? "border-destructive bg-destructive/5"
                  : "border-input bg-card hover:border-primary/50"
              )}
            >
              <input
                type="checkbox"
                name="agreement_accepted"
                value="yes"
                checked={accepted}
                onChange={(e) => toggleAccepted(e.target.checked)}
                aria-invalid={!!errors.agreement}
                className="mt-0.5 h-5 w-5 shrink-0 rounded border-input text-primary accent-primary focus:ring-2 focus:ring-ring"
              />
              <span lang="en" className="text-sm text-foreground">{AGREEMENT_CHECKBOX_LABEL}</span>
            </label>
            <Msg error={errors.agreement} />
          </Card>
        </div>

        {/* Step 5 — Verification & submit */}
        <div className={cn(step !== 5 && "hidden")}>
          <Card className="space-y-5">
            <div className="flex items-center gap-2">
              <FileCheck2 className="h-4 w-4 text-muted-foreground" aria-hidden />
              <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">
                {t("tutor.verifyTitle")}
              </h3>
            </div>
            <p className="-mt-2 text-sm text-muted-foreground">{t("tutor.verifyLead")}</p>

            <dl className="grid gap-3 rounded-xl border border-border bg-muted/30 p-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("tutor.name")}</dt>
                <dd className="font-medium text-foreground">{fullName.trim() || "—"}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("tutor.agreement")}</dt>
                <dd className="flex items-center gap-1.5 font-medium text-foreground">
                  {accepted ? (
                    <>
                      <Check className="h-4 w-4 text-primary" aria-hidden />{" "}
                      {t("tutor.acceptedOn", { date: agreementDate })}
                    </>
                  ) : (
                    <span className="text-destructive">{t("tutor.notAccepted")}</span>
                  )}
                </dd>
              </div>
            </dl>

            {!accepted && (
              <div className="flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden />
                {t("tutor.mustAccept")}
              </div>
            )}
          </Card>
        </div>

        {/* Hidden agreement payload — the server records WHAT was accepted. The
            authoritative timestamp is set on the server, not trusted from here. */}
        <input type="hidden" name="agreement_version" value={AGREEMENT_VERSION} />
        <input type="hidden" name="agreement_date" value={agreementDate} />

        {/* Nav controls. data-wa-avoid keeps the floating WhatsApp button off them on phones. */}
        <div data-wa-avoid className="flex items-center justify-between gap-3">
          {step > 1 ? (
            <Button type="button" variant="outline" onClick={() => setStep((s) => s - 1)}>
              <ArrowLeft className="h-4 w-4" aria-hidden /> {t("find.back")}
            </Button>
          ) : (
            <span />
          )}

          {step < LAST_STEP ? (
            // Distinct `key` from the submit button so React never reuses this
            // DOM node and flips its type to "submit" mid-click. On the agreement
            // step the Next button stays disabled until the checkbox is checked.
            <Button
              key="next-btn"
              type="button"
              onClick={goNext}
              disabled={pending || (step === AGREEMENT_STEP && !accepted)}
            >
              {t("find.next")} <ArrowRight className="h-4 w-4" aria-hidden />
            </Button>
          ) : (
            <Button
              key="submit-btn"
              type="submit"
              size="lg"
              disabled={pending || !accepted}
              aria-busy={pending || undefined}
            >
              {pending ? t("tutor.submitting") : t("tutor.submit")}
            </Button>
          )}
        </div>

        <p className="text-center text-xs text-muted-foreground">{t("tutor.footer")}</p>
      </form>
    </div>
  );
}
