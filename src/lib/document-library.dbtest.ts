import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { before, after, test } from "node:test";
import type pg from "pg";
import { openTestDatabase } from "./db/test-database.ts";
import {
  changeLibrary,
  libraryActionSchema,
  listLibraryFolders,
} from "./document-library.ts";
import {
  listEnvelopesForUser,
  listAllEnvelopesForAdmin,
  getPersonalDocumentSummary,
} from "./envelopes.ts";
import { resolveEnvelopeViewerAccess } from "./envelope-access.ts";
import { listTemplatesForUser, getTemplateDesign } from "./templates.ts";
import { getApiEnvelope } from "./api/envelope-view.ts";

let db: pg.Pool;
const owner = randomUUID(),
  other = randomUUID(),
  draft = randomUUID(),
  sent = randomUUID(),
  template = randomUUID();
let folder: string;
before(async () => {
  db = await openTestDatabase();
  for (const id of [owner, other])
    await db.query(
      'INSERT INTO public."user"(id,name,email,role) VALUES($1,$2,$3,$4)',
      [
        id,
        "Library test",
        id + "@example.test",
        id === other ? "admin" : "user",
      ],
    );
  for (const [id, status] of [
    [draft, "draft"],
    [sent, "sent"],
  ])
    await db.query(
      "INSERT INTO envelopes(id,user_id,title,status,source_pdf_key,source_pdf_filename,source_pdf_size_bytes,page_count,source_pdf_hash,sent_at) VALUES($1,$2,$3,$4,$5,'test.pdf',100,1,$6,$7)",
      [
        id,
        owner,
        "Library " + status,
        status,
        "fixture/" + id,
        "a".repeat(64),
        status === "sent" ? Math.floor(Date.now() / 1000) : null,
      ],
    );
  await db.query(
    "INSERT INTO templates(id,user_id,name,source_pdf_key,source_pdf_filename,source_pdf_size_bytes,page_count,roles,fields) VALUES($1,$2,'Library template',$3,'test.pdf',100,1,$4,$5)",
    [
      template,
      owner,
      "fixture/" + template,
      JSON.stringify([{ id: "role", name: "Employee" }]),
      "[]",
    ],
  );
});
after(async () => {
  await db.query('DELETE FROM public."user" WHERE id=ANY($1::text[])', [
    [owner, other],
  ]);
  await db.end();
});
test("folders isolate access and moves are atomic", async () => {
  const result = await changeLibrary(
    owner,
    { action: "createFolder", name: "Employment" },
    db,
  );
  folder = result.id!;
  await assert.rejects(
    changeLibrary(
      other,
      { action: "renameFolder", folderId: folder, name: "Intrusion" },
      db,
    ),
    /not found/i,
  );
  await assert.rejects(
    changeLibrary(
      other,
      { action: "move", kind: "document", ids: [draft], folderId: folder },
      db,
    ),
    /not found/i,
  );
  await changeLibrary(
    owner,
    { action: "move", kind: "document", ids: [draft, sent], folderId: folder },
    db,
  );
  await changeLibrary(
    owner,
    { action: "move", kind: "template", ids: [template], folderId: folder },
    db,
  );
  assert.equal(
    (await listEnvelopesForUser(owner, { folder }, db)).envelopes.length,
    2,
  );
  assert.equal(
    (await listTemplatesForUser(owner, db, { library: "active", folder }))
      .length,
    1,
  );
  assert.deepEqual(await listLibraryFolders(other, db), []);
});
test("creating a named folder and moving documents or templates is atomic", async () => {
  const newFolder = await changeLibrary(
    owner,
    libraryActionSchema.parse({
      action: "moveToNewFolder",
      kind: "document",
      ids: [draft, sent, draft],
      name: "  Offer Letters  ",
    }),
    db,
  );
  assert.ok("count" in newFolder);
  assert.equal(newFolder.count, 2);
  assert.ok(newFolder.id);
  assert.ok(
    (await listLibraryFolders(owner, db)).some(
      (f) => f.id === newFolder.id && f.name === "Offer Letters",
    ),
  );
  assert.equal(
    (await listEnvelopesForUser(owner, { folder: newFolder.id }, db)).envelopes
      .length,
    2,
  );
  await assert.rejects(
    changeLibrary(
      owner,
      {
        action: "moveToNewFolder",
        kind: "template",
        ids: [template],
        name: "oFFER lETTERS",
      },
      db,
    ),
    /already exists/i,
  );
  await assert.rejects(
    changeLibrary(
      owner,
      {
        action: "moveToNewFolder",
        kind: "document",
        ids: [draft, randomUUID()],
        name: "Rollback folder",
      },
      db,
    ),
    /unavailable/i,
  );
  await assert.rejects(
    changeLibrary(
      other,
      {
        action: "moveToNewFolder",
        kind: "document",
        ids: [draft],
        name: "Foreign folder",
      },
      db,
    ),
    /unavailable/i,
  );
  assert.ok(
    !(await listLibraryFolders(owner, db)).some(
      (f) => f.name === "Rollback folder",
    ),
  );
  assert.deepEqual(await listLibraryFolders(other, db), []);
  assert.equal(
    (await listEnvelopesForUser(owner, { folder: newFolder.id }, db)).envelopes
      .length,
    2,
  );

  const templateFolder = await changeLibrary(
    owner,
    {
      action: "moveToNewFolder",
      kind: "template",
      ids: [template],
      name: "Templates",
    },
    db,
  );
  assert.ok("count" in templateFolder);
  assert.equal(templateFolder.count, 1);
  assert.equal(
    (
      await listTemplatesForUser(owner, db, {
        library: "active",
        folder: templateFolder.id,
      })
    ).length,
    1,
  );
  await changeLibrary(
    owner,
    { action: "move", kind: "document", ids: [draft, sent], folderId: folder },
    db,
  );
  await changeLibrary(
    owner,
    { action: "move", kind: "template", ids: [template], folderId: folder },
    db,
  );
  await changeLibrary(
    owner,
    { action: "deleteFolder", folderId: newFolder.id },
    db,
  );
  await changeLibrary(
    owner,
    { action: "deleteFolder", folderId: templateFolder.id! },
    db,
  );
});
test("draft trash is recoverable; sent and foreign items cannot be trashed", async () => {
  await assert.rejects(
    changeLibrary(
      owner,
      { action: "trash", kind: "document", ids: [draft, sent] },
      db,
    ),
    /Only your drafts/,
  );
  assert.equal((await listEnvelopesForUser(owner, {}, db)).envelopes.length, 2);
  await assert.rejects(
    changeLibrary(
      other,
      { action: "trash", kind: "document", ids: [draft] },
      db,
    ),
    /Only your drafts/,
  );
  await changeLibrary(
    owner,
    { action: "trash", kind: "document", ids: [draft] },
    db,
  );
  assert.equal((await listEnvelopesForUser(owner, {}, db)).envelopes.length, 1);
  assert.equal((await getPersonalDocumentSummary(owner, db)).total, 1);
  assert.equal(
    (await listEnvelopesForUser(owner, { library: "trash" }, db)).envelopes[0]
      ?.id,
    draft,
  );
  assert.equal(await resolveEnvelopeViewerAccess(owner, draft, db), null);
  assert.equal(await getApiEnvelope(owner, draft, db), null);
  await changeLibrary(
    owner,
    { action: "restore", kind: "document", ids: [draft] },
    db,
  );
  assert.equal((await listEnvelopesForUser(owner, {}, db)).envelopes.length, 2);
});
test("template deletion is reversible and retains source", async () => {
  const before = (
    await db.query(
      "SELECT source_pdf_key,fields,roles FROM templates WHERE id=$1",
      [template],
    )
  ).rows[0];
  await changeLibrary(
    owner,
    { action: "trash", kind: "template", ids: [template] },
    db,
  );
  assert.equal((await listTemplatesForUser(owner, db)).length, 0);
  assert.equal(await getTemplateDesign(owner, template, db), null);
  assert.equal(
    (await listTemplatesForUser(owner, db, { library: "trash" }))[0]?.id,
    template,
  );
  await changeLibrary(
    owner,
    { action: "restore", kind: "template", ids: [template] },
    db,
  );
  assert.deepEqual(
    (
      await db.query(
        "SELECT source_pdf_key,fields,roles FROM templates WHERE id=$1",
        [template],
      )
    ).rows[0],
    before,
  );
});
test("archive leaves signing status unchanged, favorites and folder cleanup work", async () => {
  await changeLibrary(
    owner,
    { action: "favorite", kind: "document", ids: [draft], value: true },
    db,
  );
  assert.equal(
    (await listEnvelopesForUser(owner, { library: "favorites" }, db))
      .envelopes[0]?.id,
    draft,
  );
  await changeLibrary(
    owner,
    { action: "archive", kind: "document", ids: [sent] },
    db,
  );
  assert.equal(
    (await listEnvelopesForUser(owner, { library: "archive" }, db)).envelopes[0]
      ?.status,
    "sent",
  );
  assert.ok(
    (await listAllEnvelopesForAdmin(other, {}, db)).envelopes.some(
      (e) => e.id === sent,
    ),
  );
  await changeLibrary(owner, { action: "deleteFolder", folderId: folder }, db);
  assert.equal(
    (await listEnvelopesForUser(owner, { folder: "unfiled" }, db)).envelopes
      .length,
    1,
  );
  assert.equal(
    (
      await listTemplatesForUser(owner, db, {
        library: "active",
        folder: "unfiled",
      })
    ).length,
    1,
  );
});
test("nested folders stay private and deleting a parent preserves descendants", async () => {
  const root = (
    await changeLibrary(owner, { action: "createFolder", name: "Letters" }, db)
  ).id!;
  await assert.rejects(
    changeLibrary(
      other,
      { action: "createFolder", name: "Foreign", parentId: root },
      db,
    ),
    /not found/i,
  );
  const child = (
    await changeLibrary(
      owner,
      { action: "createFolder", name: "Offers", parentId: root },
      db,
    )
  ).id!;
  const leaf = (
    await changeLibrary(
      owner,
      { action: "createFolder", name: "January", parentId: child },
      db,
    )
  ).id!;
  await changeLibrary(
    owner,
    { action: "renameFolder", folderId: child, name: "Hiring" },
    db,
  );
  const renamed = (await listLibraryFolders(owner, db)).find(
    (f) => f.id === child,
  );
  assert.equal(renamed?.name, "Hiring");
  assert.equal(renamed?.parentId, root);
  await assert.rejects(
    changeLibrary(other, { action: "deleteFolder", folderId: child }, db),
    /not found/i,
  );
  await changeLibrary(owner, { action: "deleteFolder", folderId: child }, db);
  assert.equal(
    (await listLibraryFolders(owner, db)).find((f) => f.id === leaf)?.parentId,
    root,
  );
  await changeLibrary(owner, { action: "deleteFolder", folderId: root }, db);
  assert.equal(
    (await listLibraryFolders(owner, db)).find((f) => f.id === leaf)?.parentId,
    null,
  );
});
