import Link from "next/link";
import { redirect } from "next/navigation";
import { Search, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DocumentResults,
  TemplateResults,
} from "@/components/workspace/workspace-results";
import { getAuthSession } from "@/lib/auth/server";
import { isAdminUser } from "@/lib/auth/admin";
import { getDb } from "@/lib/db/connection";
import {
  listAllEnvelopesForAdmin,
  listEnvelopesForUser,
  listTeamEnvelopesForUser,
} from "@/lib/envelopes";
import type { EnvelopeListFilters } from "@/lib/schemas/envelope";
import { listTemplatesForUser } from "@/lib/templates";
import { listTeamsForUser } from "@/lib/teams";
import {
  dashboardHref,
  type DashboardFilter,
  type DashboardView,
} from "@/components/dashboard/dashboard-documents-surface";

function searchFilters(q: string): {
  filter: DashboardFilter;
  filters: Partial<EnvelopeListFilters>;
} {
  switch (q.toLowerCase()) {
    case "draft":
    case "drafts":
      return { filter: "Draft", filters: { status: "draft" } };
    case "completed":
      return { filter: "Completed", filters: { status: "completed" } };
    case "sent":
    case "waiting for signature":
    case "awaiting signatures":
      return { filter: "Sent", filters: { deadline: "active" } };
    case "expired":
      return { filter: "Expired", filters: { deadline: "expired" } };
    case "expiring soon":
      return { filter: "Expiring soon", filters: { deadline: "soon" } };
    case "declined":
      return { filter: "Declined", filters: { status: "declined" } };
    case "voided":
      return { filter: "Voided", filters: { status: "voided" } };
    default:
      return { filter: "All", filters: { search: q } };
  }
}

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[]; view?: string | string[] }>;
}) {
  const session = await getAuthSession();
  if (!session) redirect("/login");
  const params = await searchParams;
  const q = ((Array.isArray(params.q) ? params.q[0] : params.q) ?? "")
    .trim()
    .slice(0, 160);
  const db = getDb();
  const [admin, teams] = await Promise.all([
    isAdminUser(session.user.id, db),
    listTeamsForUser(session.user.id, db),
  ]);
  const view: DashboardView =
    params.view === "all" && admin
      ? "all"
      : params.view === "team" && teams.length
        ? "team"
        : "mine";
  const { filter, filters } = searchFilters(q);
  const getDocuments =
    view === "all"
      ? listAllEnvelopesForAdmin
      : view === "team"
        ? listTeamEnvelopesForUser
        : listEnvelopesForUser;
  const [docs, templates] = q
    ? await Promise.all([
        getDocuments(session.user.id, { ...filters, limit: 12 }, db),
        // Personal and bounded (the library has a 100-template per-user cap).
        listTemplatesForUser(session.user.id, db),
      ])
    : [{ envelopes: [], hasMore: false }, []];
  const matched = q
    ? templates.filter((t) =>
        [t.name, ...t.roleNames].some((value) =>
          value.toLowerCase().includes(q.toLowerCase()),
        ),
      )
    : [];
  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-3xl font-extrabold tracking-tight text-(--navy)">
          Search workspace
        </h1>
      </header>
      <form
        action="/search"
        className="panel flex flex-wrap items-center gap-3 p-4"
      >
        <div className="flex min-w-[12rem] flex-1 items-center gap-2 rounded-lg border border-(--border-strong) bg-(--paper) px-3 focus-within:ring-2 focus-within:ring-(--accent)">
          <Search aria-hidden="true" className="size-4 text-(--secondary)" />
          <input
            name="q"
            defaultValue={q}
            required
            maxLength={160}
            aria-label="Search query"
            placeholder="Title, name, email, or status"
            className="min-h-11 w-full min-w-0 bg-transparent text-sm outline-none"
          />
        </div>
        {(admin || teams.length > 0) && (
          <select
            name="view"
            aria-label="Document search scope"
            defaultValue={view}
            className="min-h-11 rounded-lg border border-(--border-strong) bg-(--paper) px-3 text-sm"
          >
            <option value="mine">My documents</option>
            {teams.length > 0 && <option value="team">Team documents</option>}
            {admin && <option value="all">Everyone’s documents</option>}
          </select>
        )}
        <Button type="submit">Search</Button>
      </form>
      {q ? (
        <>
          <p className="text-sm text-(--secondary)">
            Results for <strong className="text-(--fg)">“{q}”</strong>
          </p>
          <div className="grid gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
            <section className="panel min-w-0 self-start overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-(--border) px-5 py-4">
                <h2 className="font-bold text-(--navy)">
                  Documents ({docs.envelopes.length}
                  {docs.hasMore ? "+" : ""})
                </h2>
                <Link
                  href={dashboardHref({
                    view,
                    filter,
                    search: filter === "All" ? q : "",
                  })}
                  className="flex items-center gap-1 text-sm font-semibold text-(--accent-ink) hover:underline"
                >
                  View in documents{" "}
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
              </div>
              <DocumentResults documents={docs.envelopes} />
            </section>
            <section className="panel min-w-0 self-start overflow-hidden">
              <div className="flex items-center justify-between gap-2 border-b border-(--border) px-5 py-4">
                <h2 className="font-bold text-(--navy)">
                  Templates ({matched.length})
                </h2>
                <Link
                  href={"/templates?q=" + encodeURIComponent(q)}
                  className="text-sm font-semibold text-(--accent-ink) hover:underline"
                >
                  View in templates
                </Link>
              </div>
              <TemplateResults templates={matched.slice(0, 12)} />
            </section>
          </div>
        </>
      ) : (
        <div className="panel px-5 py-10 text-center text-sm text-(--secondary)">
          Enter a document title, template name, recipient or status.
        </div>
      )}
    </div>
  );
}
