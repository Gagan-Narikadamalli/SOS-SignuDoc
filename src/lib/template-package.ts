import { z } from "zod";
import { fieldPlacementListSchema } from "./schemas/field.ts";
import { templateNameSchema, templateRolesSchema } from "./schemas/template.ts";
import { MAX_PDF_PAGES, MAX_UPLOAD_SIZE_BYTES } from "./types/domain.ts";

// An explicit, portable template package contains only the source PDF,
// recipient roles and field design. It never contains signing links or
// completed signer answers.
export const MAX_TEMPLATE_PACKAGE_LENGTH =
  Math.ceil(MAX_UPLOAD_SIZE_BYTES / 3) * 4 + 2 * 1024 * 1024;

const packageSchema = z.object({
  version: z.literal(1),
  name: templateNameSchema,
  filename: z
    .string()
    .trim()
    .min(5)
    .max(200)
    .regex(/\.pdf$/i),
  pdf: z
    .string()
    .min(8)
    .max(Math.ceil(MAX_UPLOAD_SIZE_BYTES / 3) * 4),
  pages: z.number().int().positive().max(MAX_PDF_PAGES),
  roles: templateRolesSchema,
  fields: fieldPlacementListSchema,
});

export function parseTemplatePackage(source: string, maxRoles: number) {
  if (source.length > MAX_TEMPLATE_PACKAGE_LENGTH)
    throw new Error("The template package is too large.");
  let data;
  try {
    data = packageSchema.parse(JSON.parse(source));
  } catch {
    throw new Error("Choose a valid SOS-SignNow template package.");
  }
  if (data.roles.length > maxRoles)
    throw new Error("This package has too many recipient roles.");
  const signers = new Set(
    data.roles
      .filter((role) => role.kind !== "approver")
      .map((role) => role.id),
  );
  if (
    !signers.size ||
    data.fields.some(
      (field) => !signers.has(field.signerId) || field.page > data.pages,
    )
  )
    throw new Error(
      "Check recipient assignments and page numbers in the package.",
    );
  let binary: string;
  try {
    binary = atob(data.pdf);
  } catch {
    throw new Error("The package contains an invalid PDF.");
  }
  if (!binary.startsWith("%PDF-") || binary.length > MAX_UPLOAD_SIZE_BYTES)
    throw new Error("The package must contain a PDF up to 20 MB.");
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return {
    name: data.name,
    file: new File([bytes], data.filename, { type: "application/pdf" }),
    pages: data.pages,
    roles: data.roles,
    fields: data.fields.map((field) => {
      const clean = { ...field };
      delete clean.envelopeId;
      delete clean.id;
      return clean;
    }),
  };
}
