import { ArrowUpRight, BadgeCheck, FileText, Star } from "lucide-react";
import { SITE } from "@/lib/constants";
import { npr } from "@/lib/utils";
import {
  type AssignedTutorProfile,
  tutorTopQualification,
  tutorSubjectsSummary,
  tutorGradesSummary,
  tutorAreasSummary,
  tutorAvailabilitySummary,
  tutorModeSummary,
  tutorFee,
  tutorVerificationLabel,
  tutorDocumentSummary,
  cleanField,
} from "@/lib/notify/tutor-profile";
import { waLink } from "../../data";

/**
 * The parent's "My Assigned Tutor" detail — the complete, shareable profile of
 * the tutor assigned to this request. All data comes from the
 * assigned_tutor_profile RPC (authoritative, RLS-checked). Document rows are
 * NAMES + verification only; no file is linked. Missing fields are omitted.
 */
export function AssignedTutorCard({
  profile: p,
  requestRef,
}: {
  profile: AssignedTutorProfile;
  requestRef: string;
}) {
  const fee = tutorFee(p);
  const verified = p.verification_status === "approved";
  const about = cleanField(p.teaching_approach) ?? cleanField(p.bio);
  const docs = tutorDocumentSummary(p);

  const facts: Array<[string, string | null]> = [
    ["Qualification", tutorTopQualification(p)],
    [
      "Experience",
      p.experience_years && p.experience_years > 0
        ? `${p.experience_years} year${p.experience_years === 1 ? "" : "s"}`
        : null,
    ],
    ["Subjects", tutorSubjectsSummary(p)],
    ["Classes / levels", tutorGradesSummary(p)],
    ["Teaching area", tutorAreasSummary(p)],
    ["Mode", tutorModeSummary(p)],
    ["Availability", tutorAvailabilitySummary(p)],
    ["Expected fee", fee != null ? `${npr(fee)}/month` : null],
    ["Languages", cleanField(p.languages)],
  ];

  return (
    <section className="rounded-lg border border-accent/60 bg-card">
      <div className="flex flex-wrap items-start gap-4 border-b border-border px-5 py-5 sm:px-6">
        <Avatar name={p.full_name} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-heading text-xl font-bold tracking-tight text-foreground">
              {p.full_name}
            </h3>
            {verified ? (
              <span className="inline-flex items-center gap-1 rounded-sm bg-success/15 px-2 py-0.5 text-xs font-bold text-success">
                <BadgeCheck className="h-3.5 w-3.5" aria-hidden />
                {tutorVerificationLabel(p)}
              </span>
            ) : (
              <span className="inline-flex items-center rounded-sm bg-warning/20 px-2 py-0.5 text-xs font-bold text-warning">
                {tutorVerificationLabel(p)}
              </span>
            )}
            {p.rating_avg != null && Number(p.rating_avg) > 0 && (
              <span className="inline-flex items-center gap-0.5 text-xs text-foreground">
                <Star className="h-3 w-3 fill-accent text-accent" aria-hidden />
                {Number(p.rating_avg).toFixed(1)}
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Assigned to your request <span className="font-mono">#{requestRef}</span>
          </p>
        </div>
      </div>

      <dl className="grid grid-cols-1 gap-x-6 gap-y-3 px-5 py-5 text-sm sm:grid-cols-2 sm:px-6">
        {facts
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <div key={k} className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-3">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="font-medium text-foreground">{v}</dd>
            </div>
          ))}
      </dl>

      {about && (
        <div className="border-t border-border px-5 py-5 sm:px-6">
          <h4 className="mb-1 text-sm font-semibold text-foreground">About the tutor</h4>
          <p className="text-sm leading-relaxed text-muted-foreground">{about}</p>
        </div>
      )}

      {p.qualifications.length > 0 && (
        <div className="border-t border-border px-5 py-5 sm:px-6">
          <h4 className="mb-2 text-sm font-semibold text-foreground">Education</h4>
          <ul className="space-y-1.5 text-sm text-muted-foreground">
            {p.qualifications.map((q, i) => {
              const line = [
                cleanField(q.level),
                cleanField(q.major) ?? cleanField(q.faculty),
                cleanField(q.institution),
                q.graduation_year ? String(q.graduation_year) : null,
              ]
                .filter(Boolean)
                .join(" — ");
              return <li key={i}>{line || "Qualification on file"}</li>;
            })}
          </ul>
        </div>
      )}

      {p.experiences.length > 0 && (
        <div className="border-t border-border px-5 py-5 sm:px-6">
          <h4 className="mb-2 text-sm font-semibold text-foreground">Teaching experience</h4>
          <ul className="space-y-2 text-sm text-muted-foreground">
            {p.experiences.map((x, i) => {
              const head = [cleanField(x.role), cleanField(x.institution)]
                .filter(Boolean)
                .join(" @ ");
              const detail = [cleanField(x.subjects), cleanField(x.classes)]
                .filter(Boolean)
                .join(" · ");
              return (
                <li key={i}>
                  <span className="font-medium text-foreground">{head || "Experience"}</span>
                  {detail && <span className="block text-xs">{detail}</span>}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {docs.length > 0 && (
        <div className="border-t border-border px-5 py-5 sm:px-6">
          <h4 className="mb-2 text-sm font-semibold text-foreground">Documents on file</h4>
          <ul className="flex flex-wrap gap-2">
            {docs.map((d, i) => (
              <li
                key={i}
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-muted/40 px-2.5 py-1 text-xs text-foreground"
              >
                <FileText className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
                {d.label}
                {d.verified && <BadgeCheck className="h-3.5 w-3.5 text-success" aria-hidden />}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted-foreground">
            Documents are verified by our team. For privacy, the files themselves aren&apos;t shared.
          </p>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-border px-5 py-4 text-sm sm:px-6">
        <a
          href={waLink(
            SITE.whatsapp,
            `Hi ${SITE.name}, I've reviewed ${p.full_name} for request #${requestRef} and I'd like to book the free demo class.`
          )}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 font-medium text-secondary hover:underline"
        >
          Book a free demo <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
        </a>
        <a
          href={waLink(
            SITE.whatsapp,
            `Hi ${SITE.name}, I'd like to discuss the tutor assigned to request #${requestRef}.`
          )}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground hover:underline"
        >
          Ask a question
        </a>
        <a
          href={waLink(
            SITE.whatsapp,
            `Hi ${SITE.name}, I'd like a different tutor for request #${requestRef}.`
          )}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground hover:underline"
        >
          Request a replacement
        </a>
      </div>
    </section>
  );
}

function Avatar({ name }: { name: string }) {
  const parts = name.trim().split(/\s+/);
  const ini = ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
  return (
    <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-primary/10 text-base font-semibold text-primary">
      {ini || "?"}
    </span>
  );
}
