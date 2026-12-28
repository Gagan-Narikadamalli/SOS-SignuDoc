import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  FilePenLine,
  Files,
  Timer,
  Plus,
  LayoutTemplate,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DocumentResults,
  TemplateResults,
} from "@/components/workspace/workspace-results";
import { getAuthSession } from "@/lib/auth/server";
import { getDb } from "@/lib/db/connection";
import {
  getPersonalDocumentSummary,
  listEnvelopesForUser,
} from "@/lib/envelopes";
import { listTemplatesForUser } from "@/lib/templates";

export default async function OverviewPage() {
  const session = await getAuthSession();
  if (!session) redirect("/login");
  const db = getDb();
  const [summary, recent, templates, attention] = await Promise.all([
    getPersonalDocumentSummary(session.user.id, db),
    listEnvelopesForUser(session.user.id, { limit: 6 }, db),
    listTemplatesForUser(session.user.id, db),
    listEnvelopesForUser(session.user.id, { limit: 3, deadline: "soon" }, db),
  ]);
  const cards = [
    {
      label: "Total documents",
      value: summary.total,
      icon: Files,
      href: "/dashboard",
      tone: "bg-(--accent-soft) text-(--accent-ink)",
    },
    {
      label: "Drafts",
      value: summary.drafts,
      icon: FilePenLine,
      href: "/dashboard?status=draft",
      tone: "bg-(--surface) text-(--secondary)",
    },
    {
      label: "Awaiting signatures",
      value: summary.awaiting,
      icon: Clock,
      href: "/dashboard?status=sent",
      tone: "bg-(--accent-soft) text-(--accent-ink)",
    },
    {
      label: "Completed",
      value: summary.completed,
      icon: CheckCircle2,
      href: "/dashboard?status=completed",
      tone: "bg-emerald-50 text-emerald-800",
    },
    {
      label: "Expiring in 7 days",
      value: summary.expiring,
      icon: Timer,
      href: "/dashboard?status=expiring+soon",
      tone: "bg-amber-50 text-amber-900",
    },
  ];
  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[clamp(1.75rem,3vw,2.125rem)] font-extrabold tracking-tight text-(--navy)">
            Dashboard
          </h1>
          <p className="mt-1 text-sm text-(--secondary)">
            Your documents at a glance.
          </p>
        </div>
        <Button asChild>
          <Link href="/envelopes/new">
            <Plus />
            New document
          </Link>
        </Button>
      </header>
      <section
        aria-label="My document summary"
        className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5"
      >
        {cards.map(({ label, value, icon: Icon, href, tone }) => (
          <Link
            key={label}
            href={href}
            className="panel flex min-w-0 flex-col gap-3 p-4 transition-[border-color,box-shadow] hover:border-(--accent) hover:shadow-(--shadow-card)"
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className={"grid size-9 place-items-center rounded-lg " + tone}
              >
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <ArrowRight
                className="size-4 text-(--tertiary)"
                aria-hidden="true"
              />
            </div>
            <div>
              <div className="text-3xl font-extrabold tabular-nums tracking-tight text-(--navy)">
                {value}
              </div>
              <div className="mt-1 text-xs font-semibold text-(--secondary)">
                {label}
              </div>
            </div>
          </Link>
        ))}
      </section>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <section className="panel min-w-0 self-start overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-(--border) px-5 py-4">
            <h2 className="text-base font-bold text-(--navy)">
              Recent documents
            </h2>
            <Link
              href="/dashboard"
              className="flex items-center gap-1 text-sm font-semibold text-(--accent-ink) hover:underline"
            >
              All documents <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
          <DocumentResults
            documents={recent.envelopes}
            empty="No documents yet. Create a document to get started."
          />
        </section>
        <div className="min-w-0 space-y-5">
          <section className="panel overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-(--border) px-5 py-4">
              <h2 className="text-base font-bold text-(--navy)">
                Saved templates
              </h2>
              <Link
                href="/templates"
                className="flex items-center gap-1 text-sm font-semibold text-(--accent-ink) hover:underline"
              >
                All templates{" "}
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </div>
            <TemplateResults
              templates={templates.slice(0, 4)}
              empty="No saved templates yet."
            />
            <div className="border-t border-(--border) p-3">
              <Button asChild variant="outline" className="w-full">
                <Link href="/templates/new">
                  <LayoutTemplate />
                  Create template
                </Link>
              </Button>
            </div>
          </section>
          {summary.expiring > 0 && (
            <section className="panel overflow-hidden">
              <div className="flex items-center justify-between gap-2 border-b border-(--border) px-5 py-4">
                <h2 className="text-base font-bold text-(--navy)">
                  Needs attention
                </h2>
                <Link
                  href="/dashboard?status=expiring+soon"
                  className="text-xs font-semibold text-(--accent-ink) hover:underline"
                >
                  View expiring
                </Link>
              </div>
              <DocumentResults documents={attention.envelopes} />
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
