export type LibraryView = "active" | "favorites" | "archive" | "trash";
export type LibraryFolder = { id: string; name: string };
export type LibraryMeta = {
  libraryState?: "active" | "archive" | "trash";
  favorite?: boolean;
  folderId?: string | null;
  canManage?: boolean;
  description?: string;
  location?: string;
  updatedAtLabel?: string;
};
export function parseLibraryView(value: unknown): LibraryView {
  return value === "favorites" || value === "archive" || value === "trash"
    ? value
    : "active";
}
export function parseFolder(value: unknown): string {
  return typeof value === "string" &&
    (value === "unfiled" || /^[a-f0-9-]{36}$/i.test(value))
    ? value
    : "";
}
export const libraryViews: { value: LibraryView; label: string }[] = [
  { value: "active", label: "Active" },
  { value: "favorites", label: "Favorites" },
  { value: "archive", label: "Archive" },
  { value: "trash", label: "Trash" },
];
