import { PDFDocument } from "pdf-lib";
import { z } from "zod";
import { requireVerifiedSenderSession } from "@/lib/auth/route-session";
import { fieldPlacementSchema } from "@/lib/schemas/field";
import {
  applyRateLimit,
  buildRateLimitKey,
} from "@/lib/security/route-controls";
import { embedTextFaces } from "@/lib/services/pdf-fonts";
import { stampFieldValue } from "@/lib/services/pdf-finalize";
import { createStorageService } from "@/lib/services/storage";

// Draw only the sender text on a transparent page. The original stays
// in the editor, so the same preview works before uploading and after.
const schema = z.object({
  widthPt: z.number().positive().max(14400),
  heightPt: z.number().positive().max(14400),
  fields: z.array(fieldPlacementSchema).max(500),
});
export async function POST(request: Request) {
  const session = await requireVerifiedSenderSession(request);
  if (session instanceof Response) return session;
  const limited = await applyRateLimit({
    category: "template_preview",
    request,
    userId: session.user.id,
    key: buildRateLimitKey(["template-preview", session.user.id]),
    limit: 90,
    windowMs: 60000,
  });
  if (limited) return limited;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return new Response(null, { status: 400 });
  const { widthPt, heightPt, fields } = parsed.data;
  const printed = fields.filter(
    (field) => field.prefillKey && field.prefillValue?.trim(),
  );
  const document = await PDFDocument.create();
  const page = document.addPage([widthPt, heightPt]);
  const faces = await embedTextFaces(
    document,
    printed.map((field) => field.prefillValue!),
  );
  const storage = createStorageService();
  for (const field of printed) {
    await stampFieldValue(
      {
        ...field,
        page: 1,
        createdAt: 0,
        updatedAt: 0,
        submittedAt: 0,
        inputMethod: "auto",
        value: field.prefillValue,
      },
      page,
      { auditRegular: faces.regular, signature: faces.signature },
      new Map(),
      document,
      storage,
    );
  }
  return new Response(new Uint8Array(await document.save()), {
    headers: {
      "Content-Type": "application/pdf",
      "Cache-Control": "private, no-store",
    },
  });
}
