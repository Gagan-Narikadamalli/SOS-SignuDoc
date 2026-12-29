"use client";

import { FolderNavigation } from "@/components/library/folder-navigation";
import type { LibraryFolder } from "@/lib/library-types";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Clock,
  FilePenLine,
  Files,
  FilePlus2,
  LayoutDashboard,
  LayoutTemplate,
  Mail,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Settings,
  Users,
  XCircle,
  Ban,
  CalendarX2,
  ClipboardList,
  Star,
  Archive,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { Brand } from "@/components/layout/brand";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { authClient } from "@/lib/auth/client";
import { cn } from "@/lib/cn";
import { getInitials } from "@/lib/initials";

const collapseKey = "sos-workspace-sidebar-collapsed";
const collapseEvent = "sos-workspace-sidebar-change";
function subscribeCollapse(callback: () => void) {
  window.addEventListener(collapseEvent, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(collapseEvent, callback);
    window.removeEventListener("storage", callback);
  };
}
function readCollapse() {
  try {
    return localStorage.getItem(collapseKey) === "true";
  } catch {
    return false;
  }
}
function serverCollapse() {
  return false;
}

type Nav = { href: string; label: string; icon: LucideIcon };
const workspace: Nav[] = [
  { href: "/overview", label: "Dashboard", icon: LayoutDashboard },
  { href: "/dashboard", label: "Documents", icon: Files },
  { href: "/templates", label: "Templates", icon: LayoutTemplate },
];
const statuses: Nav[] = [
  { href: "/dashboard?status=draft", label: "Drafts", icon: FilePenLine },
  {
    href: "/dashboard?status=sent",
    label: "Waiting for signature",
    icon: Clock,
  },
  {
    href: "/dashboard?status=completed",
    label: "Completed",
    icon: CheckCircle2,
  },
  { href: "/dashboard?status=declined", label: "Declined", icon: XCircle },
  { href: "/dashboard?status=expired", label: "Expired", icon: CalendarX2 },
  { href: "/dashboard?status=voided", label: "Voided", icon: Ban },
  { href: "/dashboard?library=favorites", label: "Favorites", icon: Star },
  { href: "/dashboard?library=archive", label: "Archive", icon: Archive },
  { href: "/dashboard?library=trash", label: "Trash", icon: Trash2 },
];
const administration: Nav[] = [
  { href: "/settings#people", label: "Team and users", icon: Users },
  {
    href: "/settings#organization",
    label: "Organization settings",
    icon: Settings,
  },
  {
    href: "/settings#email-setup",
    label: "Email and integrations",
    icon: Mail,
  },
  {
    href: "/settings#audit-activity",
    label: "Audit activity",
    icon: ClipboardList,
  },
];
const createOptions: Nav[] = [
  { href: "/envelopes/new", label: "New document", icon: FilePlus2 },
  { href: "/templates", label: "Use existing template", icon: LayoutTemplate },
  { href: "/templates/new", label: "Create template", icon: Plus },
  {
    href: "/templates/new?mode=write",
    label: "Write a document",
    icon: FilePenLine,
  },
];

type AppShellProps = {
  folders?: LibraryFolder[];
  children: ReactNode;
  user: { email: string; name: string };
  isAdmin?: boolean;
  hosted?: boolean;
};

export function AppShell({
  folders = [],
  children,
  user,
  isAdmin = false,
  hosted = false,
}: AppShellProps) {
  const pathname = usePathname() ?? "/dashboard";
  const params = useSearchParams();
  const router = useRouter();
  const status = params.get("status")?.toLowerCase() ?? "";
  const library = params.get("library") ?? "active";
  const collapsedPreference = useSyncExternalStore(
    subscribeCollapse,
    readCollapse,
    serverCollapse,
  );
  const [overrideCollapse, setOverrideCollapse] = useState<boolean | null>(
    null,
  );
  const collapsed = overrideCollapse ?? collapsedPreference;
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const initials = getInitials(user.name, { max: 2 }) || "SOS";
  const wide = /^\/templates\/[^/]+\/use$/.test(pathname);
  const section = pathname.startsWith("/templates")
    ? "Templates"
    : pathname.startsWith("/settings")
      ? "Settings"
      : pathname === "/overview"
        ? "Dashboard"
        : pathname === "/search"
          ? "Search"
          : pathname.startsWith("/envelopes/new")
            ? "New document"
            : "Documents";
  const stage = pathname.endsWith("/signers")
    ? "Assign signers"
    : pathname.endsWith("/review")
      ? "Review and send"
      : wide
        ? "Use template"
        : null;
  const category =
    library !== "active"
      ? statuses.find((item) => item.href === "/dashboard?library=" + library)
          ?.label
      : status === "expiring soon"
        ? "Expiring soon"
        : statuses.find((item) => item.href.endsWith("=" + status))?.label;

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen((open) => !open);
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);

  function toggleCollapse() {
    const next = !collapsed;
    setOverrideCollapse(next);
    try {
      localStorage.setItem(collapseKey, String(next));
      window.dispatchEvent(new Event(collapseEvent));
    } catch {
      /* keep the preference for this session */
    }
  }
  async function handleSignOut() {
    if (isSigningOut) return;
    setIsSigningOut(true);
    try {
      const result = await authClient.signOut({
        fetchOptions: { onSuccess: () => router.replace("/login") },
      });
      if (result.error) setIsSigningOut(false);
    } catch {
      setIsSigningOut(false);
    }
  }

  function active(item: Nav) {
    if (item.href.startsWith("/dashboard?library="))
      return (
        pathname === "/dashboard" &&
        item.href === "/dashboard?library=" + library
      );
    if (item.href.startsWith("/dashboard?status="))
      return (
        pathname === "/dashboard" &&
        library === "active" &&
        item.href.endsWith("=" + status)
      );
    if (item.href === "/dashboard")
      return (
        (pathname === "/dashboard" &&
          (!category || status === "expiring soon")) ||
        /^\/envelopes\/[^/]+$/.test(pathname)
      );
    if (item.href === "/templates") return pathname.startsWith("/templates");
    if (item.href === "/overview") return pathname === "/overview";
    if (item.href === "/settings") return pathname === "/settings";
    return false;
  }
  function navLink(item: Nav, compact: boolean, close: () => void) {
    const selected = active(item);
    const Icon = item.icon;
    const view = pathname === "/dashboard" ? params.get("view") : null;
    const href =
      item.href.startsWith("/dashboard") && (view === "all" || view === "team")
        ? item.href + (item.href.includes("?") ? "&" : "?") + "view=" + view
        : item.href;
    return (
      <Link
        key={item.href}
        href={href}
        onClick={close}
        title={compact ? item.label : undefined}
        aria-label={compact ? item.label : undefined}
        aria-current={selected ? "page" : undefined}
        data-active={selected}
        className={cn(
          "workspace-nav-link flex min-h-10 min-w-0 items-center gap-2.5 rounded-lg px-3 text-[13px] font-semibold leading-tight transition-colors",
          compact ? "justify-center px-0" : "",
        )}
      >
        <Icon aria-hidden="true" className="size-[17px] shrink-0" />
        {!compact && <span>{item.label}</span>}
      </Link>
    );
  }
  function createMenu(compact: boolean, close: () => void) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            className={cn("w-full justify-center gap-2", compact && "px-0")}
            aria-label="Create new"
            title={compact ? "Create new" : undefined}
          >
            <Plus className="size-5" />
            {!compact && (
              <>
                Create New <ChevronDown className="ml-auto size-4 opacity-75" />
              </>
            )}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-60">
          {createOptions.map(({ href, label, icon: Icon }) => (
            <DropdownMenuItem key={href} asChild>
              <Link href={href} onClick={close}>
                <Icon className="size-4" />
                {label}
              </Link>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  function navigation(compact: boolean, close: () => void) {
    return (
      <>
        <div
          className={cn(
            "flex min-h-14 items-center",
            compact ? "justify-center" : "px-1",
          )}
        >
          <Brand
            href="/overview"
            compact={compact}
            showOrganization
            onClick={close}
            className="max-w-full"
          />
        </div>
        {createMenu(compact, close)}
        <nav
          aria-label="Workspace"
          className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto"
        >
          <div className="space-y-1">
            {!compact && <div className="workspace-nav-heading">Workspace</div>}
            {workspace.map((item) => navLink(item, compact, close))}
          </div>
          {!compact && <FolderNavigation folders={folders} close={close} />}
          <div className="space-y-1 border-t border-(--border) pt-3">
            {!compact && (
              <div className="workspace-nav-heading">Document status</div>
            )}
            {statuses.map((item) => navLink(item, compact, close))}
          </div>
          {isAdmin && (
            <div className="space-y-1 border-t border-(--border) pt-3">
              {!compact && (
                <div className="workspace-nav-heading">Administration</div>
              )}
              {administration
                .filter(
                  (item) =>
                    !hosted ||
                    (!item.href.endsWith("#people") &&
                      !item.href.endsWith("#audit-activity")),
                )
                .map((item) => navLink(item, compact, close))}
            </div>
          )}
        </nav>
        <div className="mt-auto border-t border-(--border) pt-3">
          {navLink(
            { href: "/settings", label: "Settings", icon: Settings },
            compact,
            close,
          )}
        </div>
      </>
    );
  }

  return (
    <div
      className={cn(
        "min-h-screen",
        !wide &&
          (collapsed
            ? "lg:grid lg:grid-cols-[72px_minmax(0,1fr)]"
            : "lg:grid lg:grid-cols-[248px_minmax(0,1fr)]"),
      )}
    >
      {!wide && (
        <aside className="workspace-sidebar sticky top-0 hidden h-dvh min-w-0 flex-col gap-4 self-start overflow-hidden px-3 py-4 lg:flex">
          {navigation(collapsed, () => {})}
        </aside>
      )}
      <div className="min-w-0">
        <header className="workspace-topbar sticky top-0 z-30">
          <div className="mx-auto flex min-h-16 w-full max-w-[1560px] items-center gap-2 px-3 py-2 sm:gap-4 sm:px-6">
            <Dialog open={drawerOpen} onOpenChange={setDrawerOpen}>
              <DialogTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className={cn(!wide && "lg:hidden")}
                  aria-label="Open navigation"
                  title="Open navigation"
                >
                  <Menu className="size-5" />
                </Button>
              </DialogTrigger>
              <DialogContent
                showCloseButton={false}
                className="!left-0 !top-0 !h-dvh !max-w-[min(320px,calc(100vw-3rem))] !translate-x-0 !translate-y-0 !rounded-none !p-0 !gap-0"
              >
                <DialogTitle className="sr-only">
                  Workspace navigation
                </DialogTitle>
                <DialogDescription className="sr-only">
                  Choose a workspace page or document status.
                </DialogDescription>
                <div className="workspace-sidebar flex h-dvh min-h-0 flex-col gap-4 overflow-hidden px-4 py-4">
                  <div className="absolute right-2 top-2">
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Close navigation"
                      onClick={() => setDrawerOpen(false)}
                    >
                      ×
                    </Button>
                  </div>
                  {navigation(false, () => setDrawerOpen(false))}
                </div>
              </DialogContent>
            </Dialog>
            {!wide && (
              <Button
                variant="ghost"
                size="icon-sm"
                className="hidden lg:inline-flex"
                aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                onClick={toggleCollapse}
              >
                {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
              </Button>
            )}
            <div className={cn("min-w-0 shrink", !wide && "lg:hidden")}>
              <Brand href="/overview" compact className="shrink-0" />
            </div>
            <nav
              aria-label="Current section"
              className="hidden min-w-0 items-center gap-2 text-sm font-semibold text-(--secondary) sm:flex"
            >
              <span>{section}</span>
              {stage && (
                <>
                  <ArrowRight
                    aria-hidden="true"
                    className="size-3 text-(--tertiary)"
                  />
                  <span className="text-(--fg)">{stage}</span>
                </>
              )}
              {pathname === "/dashboard" && category && (
                <>
                  <ArrowRight
                    aria-hidden="true"
                    className="size-3 text-(--tertiary)"
                  />
                  <span className="text-(--fg)">{category}</span>
                </>
              )}
            </nav>
            <div className="flex flex-1 justify-end">
              <Dialog open={searchOpen} onOpenChange={setSearchOpen}>
                <DialogTrigger asChild>
                  <button
                    type="button"
                    className="flex h-10 items-center gap-3 rounded-lg border border-(--border) bg-(--surface) px-3 text-sm text-(--secondary) transition-colors hover:bg-(--accent-soft) sm:min-w-[220px]"
                    aria-label="Search documents and templates"
                  >
                    <Search className="size-4" />
                    <span className="hidden sm:inline">Search workspace</span>
                    <kbd className="ml-auto hidden rounded border border-(--border) px-1.5 text-[10px] text-(--tertiary) lg:inline">
                      ⌘/Ctrl K
                    </kbd>
                  </button>
                </DialogTrigger>
                <DialogContent className="sm:max-w-xl">
                  <DialogTitle>Search workspace</DialogTitle>
                  <DialogDescription>
                    Find documents by title, recipient or status, and templates
                    by name.
                  </DialogDescription>
                  <form
                    action="/search"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const q = String(
                        new FormData(event.currentTarget).get("q") ?? "",
                      ).trim();
                      if (!q) return;
                      setSearchOpen(false);
                      router.push("/search?q=" + encodeURIComponent(q));
                    }}
                    className="flex flex-wrap gap-2"
                  >
                    <input
                      name="q"
                      required
                      maxLength={160}
                      autoFocus
                      placeholder="Search documents and templates"
                      aria-label="Search query"
                      className="min-h-11 min-w-0 flex-1 rounded-lg border border-(--border-strong) bg-(--paper) px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-(--accent)"
                    />
                    <Button type="submit">Search</Button>
                  </form>
                </DialogContent>
              </Dialog>
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  aria-label={`Account menu for ${user.name}`}
                  type="button"
                  className="flex shrink-0 items-center gap-2 rounded-lg px-1.5 py-1 text-sm font-semibold transition hover:bg-(--surface)"
                >
                  <span className="grid size-9 place-items-center rounded-full bg-(--accent-soft) text-xs font-bold text-(--accent-ink)">
                    {initials}
                  </span>
                  <span className="hidden max-w-28 truncate md:block">
                    {user.name}
                  </span>
                  <ChevronDown
                    className="size-4 text-(--tertiary)"
                    aria-hidden="true"
                  />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuLabel className="px-3 py-2">
                  <p className="truncate text-sm font-bold">{user.name}</p>
                  <p className="mt-0.5 truncate text-xs font-normal text-(--tertiary)">
                    {user.email}
                  </p>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link href="/settings">Account settings</Link>
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={isSigningOut}
                  onSelect={(event) => {
                    event.preventDefault();
                    void handleSignOut();
                  }}
                  variant="destructive"
                >
                  {isSigningOut ? "Signing out…" : "Sign out"}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>
        <main
          id="workspace-main"
          className={cn("workspace-page min-w-0", wide && "!max-w-[1560px]")}
        >
          {children}
        </main>
      </div>
    </div>
  );
}
