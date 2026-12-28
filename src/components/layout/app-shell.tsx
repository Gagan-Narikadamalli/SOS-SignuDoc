"use client";

import Link from "next/link";
import {
  Files,
  LayoutTemplate,
  Plus,
  Settings,
  ChevronDown,
  type LucideIcon,
} from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ComponentProps, type ReactNode } from "react";

import { Brand } from "@/components/layout/brand";
import {
  primaryNavItems,
  type ShellNavItem,
} from "@/components/layout/nav-items";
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

type AppShellProps = {
  children: ReactNode;
  user: {
    email: string;
    name: string;
  };
};

type ShellSection =
  "documents" | "new-envelope" | "settings" | "templates" | "workspace";

export function AppShell({ children, user }: AppShellProps) {
  const pathname = usePathname() ?? "/dashboard";
  const router = useRouter();
  const [isSigningOut, setIsSigningOut] = useState(false);
  const currentSection = resolveSection(pathname);
  const initials = getInitials(user.name, { max: 2 }) || "SU";
  const wide = /^\/templates\/[^/]+\/use$/.test(pathname);
  const sectionLabel =
    primaryNavItems.find((item) => resolveSection(item.href) === currentSection)
      ?.label ?? "Workspace";

  async function handleSignOut() {
    if (isSigningOut) {
      return;
    }

    setIsSigningOut(true);

    const result = await authClient.signOut({
      fetchOptions: {
        onSuccess: () => {
          router.replace("/login");
        },
      },
    });

    if (result.error) {
      setIsSigningOut(false);
    }
  }

  return (
    <div
      className={cn(
        "min-h-screen",
        !wide && "lg:grid lg:grid-cols-[244px_minmax(0,1fr)]",
      )}
    >
      {!wide && (
        <aside className="workspace-sidebar sticky top-0 hidden h-dvh flex-col gap-6 self-start overflow-y-auto px-3 py-5 lg:flex">
          <div className="rounded-lg bg-white px-3 py-3">
            <Brand
              href="/dashboard"
              showOrganization
              className="w-full"
              labelClassName="min-w-0 !max-w-full !text-[0.95rem] !leading-tight"
            />
          </div>
          <nav aria-label="Workspace" className="flex flex-col gap-1.5">
            {primaryNavItems.map((item) => (
              <AppNavLink
                key={item.href}
                item={item}
                currentSection={currentSection}
                sidebar
              />
            ))}
          </nav>
          <div className="mt-auto border-t border-white/15 pt-3">
            <span className="block truncate px-3 text-xs text-slate-300">
              {user.email}
            </span>
          </div>
        </aside>
      )}
      <div className="min-w-0">
        <header className="workspace-topbar sticky top-0 z-30">
          <div className="mx-auto flex min-h-16 w-full max-w-[1480px] flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-2 sm:px-6">
            <div
              className={cn(
                "flex min-w-0 items-center gap-5",
                !wide && "lg:hidden",
              )}
            >
              <Brand href="/dashboard" />
              {wide && (
                <nav
                  aria-label="Workspace"
                  className="hidden items-center gap-1 lg:flex"
                >
                  {primaryNavItems.map((item) => (
                    <AppNavLink
                      key={item.href}
                      item={item}
                      currentSection={currentSection}
                    />
                  ))}
                </nav>
              )}
            </div>
            {!wide && (
              <span className="hidden text-sm font-semibold text-(--secondary) lg:block">
                {sectionLabel}
              </span>
            )}

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  aria-label={`Account menu for ${user.name}`}
                  className="flex shrink-0 items-center gap-2 rounded-lg px-2 py-1 text-sm font-semibold transition hover:bg-(--surface)"
                  type="button"
                >
                  <span className="grid size-9 place-items-center rounded-full bg-(--accent-soft) text-xs font-bold text-(--accent-ink)">
                    {initials}
                  </span>
                  <span className="hidden max-w-36 truncate md:block">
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
                  <p className="truncate text-sm font-bold text-(--fg)">
                    {user.name}
                  </p>
                  <p className="mt-0.5 truncate text-xs font-normal text-(--tertiary)">
                    {user.email}
                  </p>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link href="/settings">Settings</Link>
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={isSigningOut}
                  onSelect={(
                    event: ComponentProps<
                      typeof DropdownMenuItem
                    >["onSelect"] extends ((event: infer T) => void) | undefined
                      ? T
                      : never,
                  ) => {
                    event.preventDefault();
                    void handleSignOut();
                  }}
                  variant="destructive"
                >
                  {isSigningOut ? "Signing out..." : "Sign out"}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <nav
              aria-label="Workspace"
              className="-mx-1 flex w-full items-center gap-1 overflow-x-auto px-1 pb-1 lg:hidden"
            >
              {primaryNavItems.map((item) => (
                <AppNavLink
                  currentSection={currentSection}
                  item={item}
                  key={item.href}
                />
              ))}
            </nav>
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

const navIcons: Record<string, LucideIcon> = {
  "/dashboard": Files,
  "/templates": LayoutTemplate,
  "/envelopes/new": Plus,
  "/settings": Settings,
};

function AppNavLink({
  currentSection,
  item,
  sidebar = false,
}: {
  currentSection: ShellSection;
  item: ShellNavItem;
  sidebar?: boolean;
}) {
  const isActive = currentSection === resolveSection(item.href);
  const Icon = navIcons[item.href] ?? Files;

  return (
    <Link
      aria-current={isActive ? "page" : undefined}
      data-active={isActive}
      className={cn(
        "inline-flex min-h-10 shrink-0 items-center gap-2.5 rounded-lg px-3 text-sm font-semibold transition-colors",
        sidebar
          ? "workspace-nav-link min-h-11 text-slate-100 hover:bg-white/10"
          : isActive
            ? "bg-(--accent-soft) text-(--accent-ink)"
            : "text-(--secondary) hover:bg-(--surface) hover:text-(--fg)",
      )}
      href={item.href}
    >
      <Icon className="size-[17px] shrink-0" aria-hidden="true" />
      {item.label}
    </Link>
  );
}

function resolveSection(pathname: string): ShellSection {
  if (pathname === "/settings" || pathname.startsWith("/settings/")) {
    return "settings";
  }

  if (
    pathname === "/envelopes/new" ||
    pathname.startsWith("/envelopes/new/") ||
    /^\/envelopes\/[^/]+\/(review|signers)$/.test(pathname)
  ) {
    return "new-envelope";
  }

  if (pathname === "/dashboard" || /^\/envelopes\/[^/]+$/.test(pathname)) {
    return "documents";
  }

  if (pathname === "/templates" || pathname.startsWith("/templates/")) {
    return "templates";
  }

  return "workspace";
}
