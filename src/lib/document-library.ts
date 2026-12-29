import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  getDb,
  queryMany,
  withTransaction,
  type DbExecutor,
  type DbPool,
} from "./db/connection.ts";
import type { LibraryFolder } from "./library-types.ts";

const identifier = z.string().min(1).max(160);
const item = z.object({
  kind: z.enum(["document", "template"]),
  ids: z.array(identifier).min(1).max(100),
});
export const libraryActionSchema = z.discriminatedUnion("action", [
  item.extend({ action: z.literal("trash") }),
  item.extend({ action: z.literal("archive") }),
  item.extend({ action: z.literal("restore") }),
  item.extend({ action: z.literal("favorite"), value: z.boolean() }),
  item.extend({ action: z.literal("move"), folderId: identifier.nullable() }),
  item.extend({
    action: z.literal("moveToNewFolder"),
    name: z.string().trim().min(1).max(100),
  }),
  item.extend({
    action: z.literal("rename"),
    name: z.string().trim().min(1).max(160),
  }),
  item.extend({
    action: z.literal("properties"),
    description: z.string().trim().max(1000),
    location: z.string().trim().max(120),
  }),
  z.object({
    action: z.literal("createFolder"),
    parentId: identifier.optional(),
    name: z.string().trim().min(1).max(100),
  }),
  z.object({
    action: z.literal("renameFolder"),
    folderId: identifier,
    name: z.string().trim().min(1).max(100),
  }),
  z.object({ action: z.literal("deleteFolder"), folderId: identifier }),
]);
export type LibraryAction = z.infer<typeof libraryActionSchema>;
export class LibraryError extends Error {
  readonly status: number;
  constructor(message: string, status = 409) {
    super(message);
    this.status = status;
  }
}
export async function listLibraryFolders(
  userId: string,
  db: DbExecutor = getDb(),
): Promise<LibraryFolder[]> {
  return queryMany<LibraryFolder>(
    db,
    'SELECT id,name,parent_id AS "parentId" FROM library_folders WHERE user_id=$1 ORDER BY lower(name),id',
    [userId],
  );
}
export async function changeLibrary(
  userId: string,
  input: LibraryAction,
  db: DbPool = getDb(),
) {
  return withTransaction(async (tx) => {
    async function createFolder(name: string, parentId?: string) {
      if (parentId) {
        const parent = await tx.query(
          "SELECT id FROM library_folders WHERE id=$1 AND user_id=$2 FOR KEY SHARE",
          [parentId, userId],
        );
        if (!parent.rowCount)
          throw new LibraryError("Parent folder not found.", 404);
      }
      const id = randomUUID();
      const r = await tx.query(
        "INSERT INTO library_folders(id,user_id,name,parent_id) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id",
        [id, userId, name, parentId ?? null],
      );
      if (!r.rowCount)
        throw new LibraryError("A folder with that name already exists.");
      return id;
    }
    if (input.action === "createFolder") {
      return { id: await createFolder(input.name, input.parentId) };
    }
    if (input.action === "renameFolder") {
      try {
        const r = await tx.query(
          "UPDATE library_folders SET name=$3 WHERE id=$1 AND user_id=$2 RETURNING id",
          [input.folderId, userId, input.name],
        );
        if (!r.rowCount) throw new LibraryError("Folder not found.", 404);
        return { id: input.folderId };
      } catch (error) {
        if ((error as { code?: string }).code === "23505")
          throw new LibraryError("A folder with that name already exists.");
        throw error;
      }
    }
    if (input.action === "deleteFolder") {
      const locked = await tx.query(
        "SELECT id,parent_id FROM library_folders WHERE id=$1 AND user_id=$2 FOR UPDATE",
        [input.folderId, userId],
      );
      if (!locked.rowCount) throw new LibraryError("Folder not found.", 404);
      await tx.query(
        "UPDATE library_folders SET parent_id=$3 WHERE user_id=$1 AND parent_id=$2",
        [userId, input.folderId, locked.rows[0].parent_id],
      );
      // Removing a folder moves its contents to Unfiled, including archived/trashed items.
      await tx.query(
        "UPDATE envelopes SET folder_id=NULL WHERE user_id=$1 AND folder_id=$2",
        [userId, input.folderId],
      );
      await tx.query(
        "UPDATE templates SET folder_id=NULL WHERE user_id=$1 AND folder_id=$2",
        [userId, input.folderId],
      );
      await tx.query("DELETE FROM library_folders WHERE id=$1 AND user_id=$2", [
        input.folderId,
        userId,
      ]);
      return { id: input.folderId };
    }
    const ids = [...new Set(input.ids)];
    const document = input.kind === "document";
    const table = document ? "envelopes" : "templates";
    const values: unknown[] = [userId, ids];
    let update = "",
      condition = "";
    let newFolderId: string | undefined;
    switch (input.action) {
      case "trash":
        update = "library_state='trash'";
        condition =
          " AND library_state<>'trash'" +
          (document ? " AND status='draft'" : "");
        break;
      case "archive":
        update = "library_state='archive'";
        condition = " AND library_state='active'";
        break;
      case "restore":
        update = "library_state='active'";
        condition = " AND library_state<>'active'";
        break;
      case "favorite":
        update = "favorite=$3";
        values.push(input.value);
        condition = " AND library_state<>'trash'";
        break;
      case "move":
        if (input.folderId !== null) {
          const folder = await tx.query(
            "SELECT id FROM library_folders WHERE id=$1 AND user_id=$2 FOR KEY SHARE",
            [input.folderId, userId],
          );
          if (!folder.rowCount)
            throw new LibraryError("Folder not found.", 404);
        }
        update = "folder_id=$3";
        values.push(input.folderId);
        condition = " AND library_state<>'trash'";
        break;
      case "moveToNewFolder":
        // Create and file the whole selection in the same transaction.
        // A missing or unauthorized item rolls back the new folder too.
        newFolderId = await createFolder(input.name);
        update = "folder_id=$3";
        values.push(newFolderId);
        condition = " AND library_state<>'trash'";
        break;
      case "rename":
        if (ids.length !== 1)
          throw new LibraryError("Select one item to rename.", 400);
        update =
          (document ? "title" : "name") +
          "=$3, updated_at=GREATEST(updated_at+1,extract(epoch from now())::bigint)";
        values.push(input.name);
        condition =
          " AND library_state<>'trash'" +
          (document ? " AND status='draft'" : "");
        break;
      case "properties":
        if (!document || ids.length !== 1)
          throw new LibraryError("Select one document.", 400);
        update = "library_description=$3, library_location=$4";
        values.push(input.description, input.location);
        condition = " AND library_state<>'trash'";
        break;
    }
    // A single update under the same transaction as eligibility checks. If any
    // selected record is unavailable, roll back the entire batch.
    const r = await tx.query(
      `UPDATE ${table} SET ${update} WHERE user_id=$1 AND id=ANY($2::text[])${condition} RETURNING id`,
      values,
    );
    if (r.rowCount !== ids.length)
      throw new LibraryError(
        input.action === "trash" && document
          ? "Only your drafts can be moved to Trash. Void an active signing request or archive a finished document."
          : "Some selected items are unavailable for this action.",
      );
    return { count: ids.length, ...(newFolderId ? { id: newFolderId } : {}) };
  }, db);
}
