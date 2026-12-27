import { expect, test } from "@playwright/test";
import pg from "pg";

import { e2eDatabaseUrl } from "../playwright.config";
import { signInAsAdministrator } from "./support/admin-session";
import { writeSamplePdf } from "./support/sample-pdf";

// Runs after signing-flow.spec.ts, which sets up the install and its
// administrator.

async function countDrafts(title: string): Promise<number> {
  const database = new pg.Client({ connectionString: e2eDatabaseUrl });

  await database.connect();

  try {
    const result = await database.query<{ total: number }>(
      `select count(*)::int as total from envelopes where title = $1`,
      [title],
    );

    return result.rows[0]?.total ?? 0;
  } finally {
    await database.end();
  }
}

test("Back from Add signers stays in the same draft", async ({
  page,
}, testInfo) => {
  // A retry makes its own draft, so it counts only its own.
  const TITLE = `Back from signers ${String(testInfo.retry)}`;

  await signInAsAdministrator(page);

  const pdfPath = await writeSamplePdf(testInfo.outputPath("back.pdf"));

  await page.goto("/envelopes/new");
  await page.getByLabel("Envelope title").fill(TITLE);
  await page.getByLabel("Upload PDF").setInputFiles(pdfPath);
  await page.getByRole("button", { name: "Continue to fields" }).click();
  await expect(page).toHaveURL(/\/envelopes\/[^/]+\/prepare$/);
  const envelopeId =
    /\/envelopes\/([^/]+)\/prepare$/.exec(page.url())?.[1] ?? "";

  await expect(
    page.getByRole("button", { name: "Continue to signers" }),
  ).toBeDisabled();
  await page.getByRole("button", { exact: true, name: "Signature" }).click();
  const target = page.getByLabel("Place Signature on page 1");
  const box = (await target.boundingBox())!;
  await target.click({ position: { x: box.width * 0.3, y: box.height * 0.6 } });
  await page.getByRole("button", { name: "Continue to signers" }).click();
  await expect(page).toHaveURL(/\/signers$/);
  await expect(page.getByLabel("Signer 1 email")).toHaveValue("");
  await page.getByLabel("Signer 1 name").fill("Bailey Back");
  await page.getByLabel("Signer 1 email").fill("bailey.back@example.com");
  await page.getByRole("button", { name: "← Back to fields" }).click();
  await expect(page).toHaveURL(new RegExp(`/envelopes/${envelopeId}/prepare$`));
  await expect(
    page.getByRole("button", { name: "Bailey Back · Sign" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Continue to signers" }).click();
  await expect(page.getByLabel("Signer 1 email")).toHaveValue(
    "bailey.back@example.com",
  );
  await page.getByRole("button", { name: "Continue to review" }).click();
  await expect(page).toHaveURL(new RegExp(`/envelopes/${envelopeId}/review$`));
  await expect(page.getByRole("heading", { name: TITLE })).toBeVisible();
  expect(await countDrafts(TITLE)).toBe(1);
});
