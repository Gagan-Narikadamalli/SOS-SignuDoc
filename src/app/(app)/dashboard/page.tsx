import { listLibraryFolders } from "@/lib/document-library";
import {
  parseLibraryView,
  parseFolder,
  type LibraryFolder,
} from "@/lib/library-types";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import {
  parseDashboardView,
  parseDashboardFilter,
  parseDashboardSort,
  dashboardStatusFilterMap,
  dashboardHref,
  type DashboardDisplay,
  type DashboardView,
} from "@/components/dashboard/dashboard-documents-surface";
import { isAdminUser } from "@/lib/auth/admin";
import { getAuthSession } from "@/lib/auth/server";
import { getDb } from "@/lib/db/connection";
import {
  listAllEnvelopesForAdmin,
  listEnvelopesForUser,
  listTeamEnvelopesForUser,
  type DashboardEnvelopePage,
} from "@/lib/envelopes";
import { listTeamsForUser } from "@/lib/teams";

/** Envelopes on one page of the dashboard. */
const DASHBOARD_PAGE_SIZE = 24;

type DashboardPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function firstValue(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

export default async function DashboardPage({
  searchParams,
}: DashboardPageProps) {
  const session = await getAuthSession();
  const database = getDb();
  const params = await searchParams;
  const requestedView = parseDashboardView(firstValue(params.view));
  const library = parseLibraryView(firstValue(params.library));
  const folder = parseFolder(firstValue(params.folder));
  const dateFrom = validDate(firstValue(params.from));
  const dateTo = validDate(firstValue(params.to));
  const search = firstValue(params.q).trim().slice(0, 160);
  const filter = parseDashboardFilter(firstValue(params.status));
  const sort = parseDashboardSort(firstValue(params.sort));
  const display: DashboardDisplay =
    firstValue(params.display) === "grid" ? "grid" : "list";
  const requestedPage = Number.parseInt(firstValue(params.page), 10);
  const page =
    Number.isSafeInteger(requestedPage) && requestedPage > 1
      ? requestedPage
      : 1;
  let result: DashboardEnvelopePage | undefined;
  let initialState: "default" | "empty" | "error" = "error";
  // Whose envelopes can be shown: one's own, one's teams' too when one is
  // on a team, and every sent one for an administrator.
  let views: DashboardView[] = ["mine"];
  let view: DashboardView = "mine";
  let folders: LibraryFolder[] = [];

  try {
    if (session) {
      const [isAdmin, teams] = await Promise.all([
        isAdminUser(session.user.id, database),
        listTeamsForUser(session.user.id, database),
      ]);

      views = [
        "mine",
        ...(teams.length > 0 ? (["team"] as const) : []),
        ...(isAdmin ? (["all"] as const) : []),
      ];
      view =
        library === "active" && !folder && views.includes(requestedView)
          ? requestedView
          : "mine";
      folders = await listLibraryFolders(session.user.id, database);
    }

    const filters = {
      limit: DASHBOARD_PAGE_SIZE,
      page,
      sort,
      library,
      ...(folder ? { folder } : {}),
      ...(dateFrom ? { createdFrom: Date.parse(dateFrom) / 1000 } : {}),
      ...(dateTo ? { createdTo: Date.parse(dateTo) / 1000 + 86400 } : {}),
      ...(filter === "Expired"
        ? { deadline: "expired" as const }
        : filter === "Expiring soon"
          ? { deadline: "soon" as const }
          : filter === "Sent"
            ? { deadline: "active" as const }
            : filter !== "All"
              ? { status: dashboardStatusFilterMap[filter] }
              : {}),
      ...(search ? { search } : {}),
    };

    result = !session
      ? { envelopes: [], hasMore: false }
      : view === "all"
        ? await listAllEnvelopesForAdmin(session.user.id, filters, database)
        : view === "team"
          ? await listTeamEnvelopesForUser(session.user.id, filters, database)
          : await listEnvelopesForUser(session.user.id, filters, database);
    // Nothing at all yet, as opposed to nothing that matches or nothing
    // on this page.
    initialState =
      result.envelopes.length === 0 &&
      !search &&
      !folder &&
      library === "active" &&
      !dateFrom &&
      !dateTo &&
      filter === "All" &&
      page === 1
        ? "empty"
        : "default";
  } catch {
    initialState = "error";
  }

  return (
    <DashboardShell
      // A new search or view starts the shell afresh, with its own search box.
      key={`${view}:${search}:${filter}:${sort}:${display}:${page}:${library}:${folder}:${dateFrom}:${dateTo}`}
      library={library}
      folders={folders}
      folder={folder}
      dateFrom={dateFrom}
      dateTo={dateTo}
      envelopes={result?.envelopes}
      initialSearch={search}
      selectedFilter={filter}
      sort={sort}
      display={display}
      initialState={initialState}
      pagination={{
        newerHref:
          page > 1
            ? dashboardHref({
                page: page - 1,
                search,
                view,
                filter,
                sort,
                display,
                library,
                folder,
                dateFrom,
                dateTo,
              })
            : undefined,
        olderHref: result?.hasMore
          ? dashboardHref({
              page: page + 1,
              search,
              view,
              filter,
              sort,
              display,
              library,
              folder,
              dateFrom,
              dateTo,
            })
          : undefined,
      }}
      view={views.length > 1 ? view : undefined}
      views={views}
    />
  );
}

function validDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value))
    ? value
    : "";
}
