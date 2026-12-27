import { expect, type Page } from "@playwright/test";

/** For tests focused on editing existing people/fields rather than the new
 * field-first wizard: open the recipient editor directly after asserting the
 * upload actually lands in the field editor. */
export async function uploadAndOpenSignerEditor(page: Page) {
  await page
    .getByRole("button", { name: "Continue to fields", exact: true })
    .click();
  await expect(page).toHaveURL(/\/envelopes\/[^/]+\/prepare$/);
  await page.goto(page.url().replace(/\/prepare$/, "/signers"));
}

/** The Back to fields action saves completed recipient settings. */
export async function saveRecipientsAndEditFields(page: Page) {
  await page
    .getByRole("button", { name: "← Back to fields", exact: true })
    .click();
  await expect(page).toHaveURL(/\/prepare$/);
}

export async function continueFieldsToReview(page: Page) {
  await page
    .getByRole("button", { name: "Continue to signers", exact: true })
    .click();
  await expect(page).toHaveURL(/\/signers$/);
  await page
    .getByRole("button", { name: "Continue to review", exact: true })
    .click();
  await expect(page).toHaveURL(/\/review$/);
}
