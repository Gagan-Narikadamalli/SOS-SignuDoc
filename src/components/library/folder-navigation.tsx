"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useState } from "react";
import {
  ChevronRight,
  Folder,
  FolderOpen,
  FolderPlus,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { folderPath, type LibraryFolder } from "@/lib/library-types";
import { LibraryDialog, useLibraryManager } from "./library-controls";

export function FolderNavigation({
  folders,
  close,
}: {
  folders: LibraryFolder[];
  close: () => void;
}) {
  const pathname = usePathname();
  const params = useSearchParams();
  const templates = pathname === "/templates";
  const base = templates ? "/templates" : "/dashboard";
  const selected = pathname === base ? (params.get("folder") ?? "") : "";
  const manager = useLibraryManager(
    templates ? "template" : "document",
    folders,
    [],
  );
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const activePath = new Set(folderPath(folders, selected).map((f) => f.id));
  const children = new Map<string, LibraryFolder[]>();
  for (const folder of folders) {
    const key = folder.parentId ?? "";
    const list = children.get(key) ?? [];
    list.push(folder);
    children.set(key, list);
  }
  function href(id: string) {
    const query = new URLSearchParams();
    if (id) query.set("folder", id);
    const view = params.get("library");
    if (pathname === base && view) query.set("library", view);
    return base + (query.size ? "?" + query.toString() : "");
  }
  const iconButton =
    "grid size-7 shrink-0 place-items-center rounded-md hover:bg-black/5 focus-visible:outline-2";
  function branch(folder: LibraryFolder, depth: number) {
    const nested = children.get(folder.id) ?? [];
    const open = expanded[folder.id] ?? activePath.has(folder.id);
    const active = selected === folder.id;
    const Icon = active || open ? FolderOpen : Folder;
    return (
      <li key={folder.id}>
        <div
          style={{ paddingLeft: Math.min(depth, 4) * 12 }}
          className={
            "flex min-w-0 items-center rounded-lg text-[13px] " +
            (active
              ? "bg-[#e9f1f8] font-semibold text-[#315f8c]"
              : "text-(--secondary) hover:bg-black/4")
          }
        >
          {nested.length ? (
            <button
              type="button"
              className={iconButton}
              aria-expanded={open}
              aria-label={(open ? "Collapse " : "Expand ") + folder.name}
              onClick={() =>
                setExpanded((old) => ({ ...old, [folder.id]: !open }))
              }
            >
              <ChevronRight className={"size-4 " + (open ? "rotate-90" : "")} />
            </button>
          ) : (
            <span className="w-7 shrink-0" />
          )}
          <Link
            href={href(folder.id)}
            title={folder.name}
            aria-current={active ? "page" : undefined}
            onClick={close}
            className="flex min-h-9 min-w-0 flex-1 items-center gap-2 py-1"
          >
            <Icon className="size-4 shrink-0" />
            <span className="min-w-0 wrap-anywhere">{folder.name}</span>
          </Link>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className={iconButton}
                aria-label={"Actions for " + folder.name}
              >
                <MoreHorizontal className="size-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-48">
              <DropdownMenuItem
                onSelect={() => {
                  setExpanded((old) => ({ ...old, [folder.id]: true }));
                  manager.open("createFolder", [], folder);
                }}
              >
                <FolderPlus />
                Create subfolder
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => manager.open("renameFolder", [], folder)}
              >
                <Pencil />
                Rename folder
              </DropdownMenuItem>
              <DropdownMenuItem
                className="text-red-700"
                onSelect={() => manager.open("deleteFolder", [], folder)}
              >
                <Trash2 />
                Delete folder
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        {open && nested.length > 0 && (
          <ul>{nested.map((child) => branch(child, depth + 1))}</ul>
        )}
      </li>
    );
  }
  return (
    <section
      aria-label="Folders"
      className="shrink-0 border-t border-(--border) pt-3"
    >
      <div className="flex items-center justify-between">
        <div className="workspace-nav-heading">Folders</div>
        <button
          type="button"
          aria-label="Create a top-level folder"
          className={iconButton}
          onClick={() => manager.open("createFolder")}
        >
          <Plus className="size-4" />
        </button>
      </div>
      <Link
        href={href("")}
        onClick={close}
        className="flex min-h-8 items-center gap-2 pl-7 text-[13px] font-semibold"
      >
        <FolderOpen className="size-4" />
        All folders
      </Link>
      <ul>{children.get("")?.map((f) => branch(f, 0))}</ul>
      <Link
        href={href("unfiled")}
        onClick={close}
        className={
          "flex min-h-8 items-center gap-2 rounded-lg pl-7 text-[13px] " +
          (selected === "unfiled"
            ? "bg-[#e9f1f8] font-semibold text-[#315f8c]"
            : "text-(--secondary)")
        }
      >
        <Folder className="size-4" />
        Unfiled
      </Link>
      {manager.dialog && <LibraryDialog manager={manager} />}
    </section>
  );
}
