"use client";

import {
  Archive,
  Folder,
  FolderInput,
  FolderPlus,
  Star,
  Trash2,
  RotateCcw,
  Pencil,
  Download,
  Info,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { ShellButton } from "@/components/shared/form-shell";
import {
  libraryViews,
  type LibraryFolder,
  type LibraryMeta,
  type LibraryView,
} from "@/lib/library-types";
import type { LibraryAction } from "@/lib/document-library";

export type LibraryItem = LibraryMeta & {
  id: string;
  name: string;
  status?: string;
  createdAtLabel?: string;
  pageCount?: number;
  signerCount?: number;
  fieldCount?: number;
  sourceFilename?: string;
  senderLabel?: string;
};
type Kind = "document" | "template";
type DialogMode =
  | "trash"
  | "rename"
  | "properties"
  | "move"
  | "moveToNewFolder"
  | "createFolder"
  | "renameFolder"
  | "deleteFolder";
type Pending = {
  mode: DialogMode;
  items: LibraryItem[];
  folder?: LibraryFolder;
};
export function useLibraryManager(
  kind: Kind,
  folders: LibraryFolder[],
  items: LibraryItem[],
) {
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>([]);
  const [dialog, setDialog] = useState<Pending>();
  const [value, setValue] = useState("");
  const [location, setLocation] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const visible = items.filter((i) => i.canManage);
  const selection = visible.filter((i) => selected.includes(i.id));
  function toggle(id: string) {
    setSelected((old) =>
      old.includes(id) ? old.filter((x) => x !== id) : [...old, id],
    );
  }
  function open(
    mode: DialogMode,
    list: LibraryItem[] = [],
    folder?: LibraryFolder,
  ) {
    setDialog({ mode, items: list, folder });
    setValue(
      mode === "rename"
        ? (list[0]?.name ?? "")
        : mode === "properties"
          ? (list[0]?.description ?? "")
          : mode === "renameFolder"
            ? (folder?.name ?? "")
            : mode === "move"
              ? (list[0]?.folderId ?? "")
              : "",
    );
    setLocation(list[0]?.location ?? "");
    setError("");
    setMessage("");
  }
  async function perform(action: LibraryAction) {
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const r = await fetch("/api/library", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(action),
      });
      const result = await r.json().catch(() => null);
      if (!r.ok)
        throw new Error(result?.error ?? "Unable to update the library.");
      setDialog(undefined);
      setSelected([]);
      const destination =
        action.action === "move"
          ? (folders.find((f) => f.id === action.folderId)?.name ?? "Unfiled")
          : action.action === "moveToNewFolder"
            ? action.name.trim()
            : null;
      setMessage(
        action.action === "move" || action.action === "moveToNewFolder"
          ? `Moved ${action.ids.length} ${kind}${action.ids.length === 1 ? "" : "s"} to “${destination}”.`
          : action.action === "createFolder"
            ? `Folder “${action.name.trim()}” created.`
            : action.action === "trash"
              ? "Moved to Trash."
              : action.action === "restore"
                ? "Restored."
                : "Changes saved.",
      );
      if (action.action === "deleteFolder") {
        const url = new URL(window.location.href);
        if (url.searchParams.get("folder") === action.folderId) {
          url.searchParams.delete("folder");
          url.searchParams.delete("page");
          router.replace(url.pathname + url.search);
        } else router.refresh();
      } else router.refresh();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Unable to update the library.",
      );
    } finally {
      setBusy(false);
    }
  }
  function action(
    action: "archive" | "restore" | "favorite",
    list: LibraryItem[],
    favorite = true,
  ) {
    const ids = list.map((i) => i.id);
    void perform(
      action === "favorite"
        ? { action, kind, ids, value: favorite }
        : { action, kind, ids },
    );
  }
  async function download(list: LibraryItem[]) {
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("Preparing download…");
    try {
      const { default: JSZip } = await import("jszip");
      const zip = new JSZip();
      let total = 0;
      for (const [index, item] of list.entries()) {
        setMessage(`Downloading ${index + 1} of ${list.length}…`);
        const url =
          kind === "template"
            ? "/api/templates/" + encodeURIComponent(item.id)
            : "/api/envelopes/" +
              encodeURIComponent(item.id) +
              (item.status === "completed"
                ? "/download?type=signed"
                : "/document");
        const r = await fetch(url);
        if (!r.ok) throw new Error("Could not download " + item.name + ".");
        const content = await r.blob();
        total += content.size;
        if (total > 100 * 1024 * 1024)
          throw new Error("Select fewer documents (100 MB download limit).");
        zip.file(
          String(index + 1).padStart(2, "0") +
            "-" +
            item.name.replace(/[^\p{L}\p{N} ._-]/gu, "_").slice(0, 100) +
            ".pdf",
          content,
        );
      }
      const blob = await zip.generateAsync({
        type: "blob",
        compression: "STORE",
      });
      const url = URL.createObjectURL(blob);
      const el = document.createElement("a");
      el.href = url;
      el.download = "SOS-" + kind + "s.zip";
      el.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      setMessage("Download ready.");
    } catch (e) {
      setMessage("");
      setError(e instanceof Error ? e.message : "Download failed.");
    } finally {
      setBusy(false);
    }
  }
  async function submit() {
    if (!dialog) return;
    const ids = dialog.items.map((i) => i.id);
    switch (dialog.mode) {
      case "trash":
        return perform({ action: "trash", kind, ids });
      case "rename":
        return perform({ action: "rename", kind, ids, name: value });
      case "properties":
        return perform({
          action: "properties",
          kind,
          ids,
          description: value,
          location,
        });
      case "move":
        return perform({ action: "move", kind, ids, folderId: value || null });
      case "moveToNewFolder":
        return perform({ action: "moveToNewFolder", kind, ids, name: value });
      case "createFolder":
        return perform({ action: "createFolder", name: value });
      case "renameFolder":
        return perform({
          action: "renameFolder",
          folderId: dialog.folder!.id,
          name: value,
        });
      case "deleteFolder":
        return perform({ action: "deleteFolder", folderId: dialog.folder!.id });
    }
  }
  return {
    kind,
    folders,
    visible,
    selection,
    selected,
    toggle,
    selectAll: () =>
      setSelected(
        selection.length === visible.length ? [] : visible.map((i) => i.id),
      ),
    open,
    action,
    download,
    busy,
    error,
    message,
    setMessage,
    dialog,
    setDialog,
    value,
    setValue,
    location,
    setLocation,
    submit,
  };
}
export type LibraryManager = ReturnType<typeof useLibraryManager>;

/** Keep creation visible in the page header, even when there are no folders. */
export function CreateFolderButton({ manager }: { manager: LibraryManager }) {
  return (
    <ShellButton
      variant="secondary"
      disabled={manager.busy}
      onClick={() => manager.open("createFolder")}
    >
      <FolderPlus aria-hidden="true" className="size-4" />
      Create folder
    </ShellButton>
  );
}

export function LibraryControls({
  manager: m,
  view,
  folder,
  onNavigate,
}: {
  manager: LibraryManager;
  view: LibraryView;
  folder: string;
  onNavigate: (view: LibraryView, folder: string) => void;
}) {
  const current = m.folders.find((f) => f.id === folder);
  const list = m.selection;
  const canTrash =
    list.length > 0 &&
    list.every((i) => m.kind === "template" || i.status === "draft");
  const trash = view === "trash",
    archive = view === "archive";
  return (
    <div className="space-y-3">
      <div className="panel flex flex-wrap items-center gap-2 p-3">
        <div className="segmented flex flex-wrap" aria-label="Library view">
          {libraryViews.map((v) => (
            <button
              key={v.value}
              type="button"
              className="segmented-item"
              data-active={view === v.value}
              aria-pressed={view === v.value}
              onClick={() => onNavigate(v.value, folder)}
            >
              {v.label}
            </button>
          ))}
        </div>
        <div className="ml-auto flex min-w-0 flex-wrap items-center gap-2">
          <label className="flex min-w-0 items-center gap-2 text-xs font-semibold text-(--secondary)">
            <Folder aria-hidden="true" className="size-4 shrink-0" />
            Folders
            <select
              aria-label="Filter by folder"
              className="field-input w-auto min-w-0 max-w-44 sm:max-w-56"
              value={folder}
              onChange={(e) => onNavigate(view, e.target.value)}
            >
              <option value="">All folders</option>
              <option value="unfiled">Unfiled</option>
              {m.folders.map((f) => (
                <option value={f.id} key={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </label>
          {current && (
            <>
              <button
                type="button"
                className="btn-quiet"
                aria-label="Rename folder"
                onClick={() => m.open("renameFolder", [], current)}
              >
                <Pencil className="size-4" />
              </button>
              <button
                type="button"
                className="btn-quiet"
                aria-label="Delete folder"
                onClick={() => m.open("deleteFolder", [], current)}
              >
                <Trash2 className="size-4" />
              </button>
            </>
          )}
        </div>
      </div>
      {m.visible.length > 0 && (
        <div className="panel flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={list.length === m.visible.length}
              onChange={m.selectAll}
            />
            Select all on page
          </label>
          {list.length > 0 && (
            <>
              <span className="font-semibold">{list.length} selected</span>
              {trash || archive ? (
                <button
                  className="btn-quiet"
                  disabled={m.busy}
                  onClick={() => m.action("restore", list)}
                >
                  <RotateCcw className="size-4" />
                  Restore
                </button>
              ) : (
                <button
                  className="btn-quiet"
                  disabled={m.busy}
                  onClick={() => m.action("archive", list)}
                >
                  <Archive className="size-4" />
                  Archive
                </button>
              )}
              {!trash && (
                <>
                  <button
                    className="btn-quiet"
                    disabled={m.busy}
                    onClick={() => m.open("move", list)}
                  >
                    <FolderInput className="size-4" />
                    Move
                  </button>
                  <button
                    className="btn-quiet"
                    disabled={m.busy}
                    onClick={() =>
                      m.action("favorite", list, !list.every((i) => i.favorite))
                    }
                  >
                    <Star className="size-4" />
                    {list.every((i) => i.favorite) ? "Unfavorite" : "Favorite"}
                  </button>
                  <button
                    className="btn-quiet"
                    disabled={m.busy}
                    onClick={() => void m.download(list)}
                  >
                    <Download className="size-4" />
                    Download ZIP
                  </button>
                  {canTrash && (
                    <button
                      className="btn-quiet text-(--danger)"
                      disabled={m.busy}
                      onClick={() => m.open("trash", list)}
                    >
                      <Trash2 className="size-4" />
                      Delete
                    </button>
                  )}
                </>
              )}
            </>
          )}
        </div>
      )}
      {m.error && !m.dialog && (
        <p role="alert" className="notice notice-danger">
          {m.error}
        </p>
      )}
      {m.message && (
        <p role="status" className="text-sm text-(--secondary)">
          {m.message}
        </p>
      )}
      {m.dialog && <LibraryDialog manager={m} />}
    </div>
  );
}

function LibraryDialog({ manager: m }: { manager: LibraryManager }) {
  const pending = m.dialog!;
  const title = {
    trash: "Move to Trash?",
    move: "Move to folder",
    moveToNewFolder: "Create folder and move",
    rename: "Rename " + m.kind,
    properties: "Document properties",
    createFolder: "Create folder",
    renameFolder: "Rename folder",
    deleteFolder: "Delete folder?",
  }[pending.mode];
  const needsText = [
    "rename",
    "createFolder",
    "renameFolder",
    "moveToNewFolder",
  ].includes(pending.mode);
  const folderName = [
    "createFolder",
    "renameFolder",
    "moveToNewFolder",
  ].includes(pending.mode);
  const moving = pending.mode === "move" || pending.mode === "moveToNewFolder";
  const names =
    pending.items.length === 1
      ? "“" + pending.items[0]!.name + "”"
      : pending.items.length + " selected " + m.kind + "s";
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !m.busy) m.setDialog(undefined);
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {pending.mode === "trash"
              ? names +
                " will move to Trash and can be restored. No files will be removed."
              : pending.mode === "deleteFolder"
                ? "“" +
                  pending.folder?.name +
                  "” will be removed. Its contents will move to Unfiled."
                : moving
                  ? "Choose a destination for " + names + "."
                  : pending.mode === "properties"
                    ? "Library information; this does not change the document or signature evidence."
                    : pending.mode === "createFolder"
                      ? "Give your folder a name to organize documents and templates."
                      : "Enter a name."}
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void m.submit();
          }}
        >
          {needsText && (
            <label className="grid gap-1 text-sm font-semibold">
              {folderName ? "Folder name" : "Name"}
              <input
                key={pending.mode}
                autoFocus
                className="field-input"
                value={m.value}
                onChange={(e) => m.setValue(e.target.value)}
                maxLength={pending.mode === "rename" ? 160 : 100}
                placeholder={folderName ? "e.g., Offer letters" : undefined}
                disabled={m.busy}
                required
              />
            </label>
          )}
          {pending.mode === "properties" && (
            <>
              <label className="grid gap-1 text-sm font-semibold">
                Description
                <textarea
                  className="field-input"
                  rows={3}
                  maxLength={1000}
                  value={m.value}
                  onChange={(e) => m.setValue(e.target.value)}
                />
              </label>
              <label className="grid gap-1 text-sm font-semibold">
                Location
                <input
                  className="field-input"
                  value={m.location}
                  maxLength={120}
                  onChange={(e) => m.setLocation(e.target.value)}
                />
              </label>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-lg bg-(--page) p-3 text-xs">
                {[
                  ["Document", pending.items[0]?.name],
                  ["Owner", pending.items[0]?.senderLabel ?? "You"],
                  [
                    "Folder",
                    m.folders.find((f) => f.id === pending.items[0]?.folderId)
                      ?.name ?? "Unfiled",
                  ],
                  ["Source", pending.items[0]?.sourceFilename],
                  ["Pages", pending.items[0]?.pageCount],
                  ["Recipients", pending.items[0]?.signerCount],
                  ["Fields", pending.items[0]?.fieldCount],
                  ["Created", pending.items[0]?.createdAtLabel],
                  ["Last modified", pending.items[0]?.updatedAtLabel],
                ]
                  .filter(([, v]) => v !== undefined)
                  .map(([label, value]) => (
                    <div key={label} className="contents">
                      <dt className="font-semibold text-(--secondary)">
                        {label}
                      </dt>
                      <dd className="min-w-0 break-words">{value}</dd>
                    </div>
                  ))}
              </dl>
            </>
          )}
          {pending.mode === "move" && (
            <label className="grid gap-1 text-sm font-semibold">
              Destination
              <select
                className="field-input"
                disabled={m.busy}
                value={m.value}
                onChange={(e) => m.setValue(e.target.value)}
              >
                <option value="">Unfiled</option>
                {m.folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {moving && (
            <button
              type="button"
              className="btn-quiet w-full justify-start"
              disabled={m.busy}
              onClick={() =>
                m.open(
                  pending.mode === "move" ? "moveToNewFolder" : "move",
                  pending.items,
                )
              }
            >
              {pending.mode === "move" ? (
                <>
                  <FolderPlus className="size-4" /> Create new folder
                </>
              ) : (
                <>
                  <FolderInput className="size-4" /> Choose an existing folder
                </>
              )}
            </button>
          )}
          {m.error && (
            <p role="alert" className="notice notice-danger">
              {m.error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <ShellButton
              variant="secondary"
              disabled={m.busy}
              onClick={() => m.setDialog(undefined)}
            >
              Cancel
            </ShellButton>
            <ShellButton
              type="submit"
              loading={m.busy}
              disabled={needsText && !m.value.trim()}
              variant={
                pending.mode === "trash" || pending.mode === "deleteFolder"
                  ? "danger"
                  : "primary"
              }
            >
              {pending.mode === "trash"
                ? "Move to Trash"
                : pending.mode === "deleteFolder"
                  ? "Delete folder"
                  : pending.mode === "createFolder"
                    ? "Create folder"
                    : pending.mode === "moveToNewFolder"
                      ? "Create and move"
                      : pending.mode === "move"
                        ? "Move"
                        : "Save"}
            </ShellButton>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function LibraryMenuItems({
  manager: m,
  item,
}: {
  manager: LibraryManager;
  item: LibraryItem;
}) {
  if (!item.canManage) return null;
  if (item.libraryState === "trash")
    return (
      <DropdownMenuItem onSelect={() => m.action("restore", [item])}>
        <RotateCcw /> Restore from Trash
      </DropdownMenuItem>
    );
  return (
    <>
      {item.libraryState === "archive" ? (
        <DropdownMenuItem onSelect={() => m.action("restore", [item])}>
          <RotateCcw /> Restore to active
        </DropdownMenuItem>
      ) : (
        <DropdownMenuItem onSelect={() => m.action("archive", [item])}>
          <Archive /> Archive
        </DropdownMenuItem>
      )}
      <DropdownMenuItem
        onSelect={() => m.action("favorite", [item], !item.favorite)}
      >
        <Star />
        {item.favorite ? "Remove favorite" : "Add to favorites"}
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={() => m.open("move", [item])}>
        <FolderInput />
        Move to folder
      </DropdownMenuItem>
      {(m.kind === "template" || item.status === "draft") && (
        <DropdownMenuItem onSelect={() => m.open("rename", [item])}>
          <Pencil />
          Rename
        </DropdownMenuItem>
      )}
      {m.kind === "document" && (
        <DropdownMenuItem onSelect={() => m.open("properties", [item])}>
          <Info />
          Document properties
        </DropdownMenuItem>
      )}
      {(m.kind === "template" || item.status === "draft") && (
        <DropdownMenuItem
          variant="destructive"
          onSelect={() => m.open("trash", [item])}
        >
          <Trash2 />
          Delete {m.kind}
        </DropdownMenuItem>
      )}
    </>
  );
}
