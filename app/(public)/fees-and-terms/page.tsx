import type { Metadata } from "next";
import { Card, Badge } from "@/components/ui/Card";
import { npr } from "@/lib/utils";
import { COMMISSION, COMMISSION_PERCENT, commissionFor } from "@/lib/constants";

export const metadata: Metadata = {
  title: "Fees & terms",
  description:
    "How Bright Path's commission, cancellations, replacements and refunds work. Clear, written rules — no surprises.",
};

// Every figure below comes from COMMISSION in lib/constants.ts — the same
// numbers the tutor accepts in the Teacher Agreement.
const FEE = 8000;
const CUT = commissionFor(FEE); // 2,600
const RATE_LABEL = `${COMMISSION_PERCENT}% of the first month's fee + ${npr(COMMISSION.flatNpr)}`;

const terms: [string, string][] = [
  [
    "First month in advance",
    "The first month's fee is paid to Bright Path before or on the first regular class. Bright Path keeps its one-time commission and passes the rest to the tutor once the classes are taught.",
  ],
  [
    "Cancellation in the first month",
    "If you cancel in the first month and it is not the tutor's fault, we split what was paid for the classes already taken.",
  ],
  [
    "Tutor at fault in the first month",
    "If the tutor stops coming or is at fault in the first month, we find you a replacement tutor at no extra cost. If we can't find a suitable replacement within 7 days, you get a full refund of the commission.",
  ],
  [
    "Free replacement",
    "Not the right fit after the demo or early on? Ask for another tutor — back to shortlisting, no extra charge.",
  ],
  [
    "From month two",
    "You pay the tutor directly. Bright Path's fee is a one-time commission, not a monthly cut.",
  ],
];

export default function FeesPage() {
  return (
    <div className="mx-auto max-w-3xl px-5 py-14">
      <div className="text-center">
        <Badge tone="brand">Fees &amp; terms</Badge>
        <h1 className="mt-4 text-3xl font-bold tracking-tight text-ink-900 sm:text-4xl">
          One fee. No surprises.
        </h1>
        <p className="mx-auto mt-3 max-w-xl text-ink-600">
          Bright Path keeps a one-time commission of{" "}
          <strong className="text-ink-900">{RATE_LABEL}</strong>, taken from the
          first month only when you confirm a tutor. It is the tutor&apos;s
          commission, set out in their agreement with us. Browsing and demos are free.
        </p>
      </div>

      <Card className="mt-10 bg-primary text-primary-foreground">
        <p className="text-sm font-semibold uppercase tracking-wide text-primary-foreground/80">
          A worked example
        </p>
        <div className="mt-4 space-y-2 text-sm">
          <Row k="Agreed monthly fee" v={npr(FEE)} />
          <Row k="You pay Bright Path for month one" v={npr(FEE)} />
          <Row
            k={`Bright Path keeps (${COMMISSION_PERCENT}% = ${npr(CUT - COMMISSION.flatNpr)}, + ${npr(COMMISSION.flatNpr)})`}
            v={npr(CUT)}
          />
          <Row k="Tutor receives (paid after teaching)" v={npr(FEE - CUT)} />
          <div className="my-3 h-px bg-primary-foreground/20" />
          <Row k="From month two — you pay the tutor directly" v={npr(FEE)} strong />
        </div>
      </Card>

      <section className="mt-10 space-y-3">
        {terms.map(([t, b]) => (
          <Card key={t}>
            <p className="font-semibold text-ink-900">{t}</p>
            <p className="mt-1 text-sm text-ink-600">{b}</p>
          </Card>
        ))}
      </section>

      <p className="mt-8 text-center text-xs text-ink-400">
        Payments accepted via eSewa, Khalti, Fonepay QR, bank transfer or cash
        to your Bright Path agent. A payment counts only once our server confirms it.
      </p>
    </div>
  );
}

function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="text-brand-100">{k}</span>
      <span className={strong ? "font-bold" : "font-semibold"}>{v}</span>
    </div>
  );
}
