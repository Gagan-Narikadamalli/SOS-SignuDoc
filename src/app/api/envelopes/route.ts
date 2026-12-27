import { NextResponse } from "next/server";
import { z } from "zod";

import { requireVerifiedSenderSession } from "@/lib/auth/route-session";
import {
  buildCreateEnvelopeResponse,
  createDraftEnvelope,
} from "@/lib/envelopes";
import { saveTemplateDesign, TemplateError } from "@/lib/templates";
import { getDb } from "@/lib/db/connection";
import { envelopeTitleSchema } from "@/lib/schemas/common";
import { logRouteError } from "@/lib/security/logging";
import {
  applyRateLimit,
  buildRateLimitKey,
} from "@/lib/security/route-controls";
import { getClientIpAddress, getRequestPathname } from "@/lib/security/request";
import { DocumentImportError } from "@/lib/services/document-import";
import {
  discardPendingUpload,
  PendingUploadError,
  readPendingUpload,
} from "@/lib/services/pending-uploads";
import {
  createStorageService,
  supportsDirectUploads,
  type StorageService,
} from "@/lib/services/storage";
import { isPendingUploadKey } from "@/lib/services/storage-keys";
import { MAX_REQUEST_BODY_BYTES } from "@/lib/types/domain";

export async function POST(request: Request) {
  const sessionResult = await requireVerifiedSenderSession(request);

  if (sessionResult instanceof Response) {
    return sessionResult;
  }

  const session = sessionResult;
  const rateLimitResponse = await applyRateLimit({
    category: "draft_envelope_create",
    key: buildRateLimitKey(["draft-create", session.user.id]),
    limit: 20,
    request,
    userId: session.user.id,
    windowMs: 10 * 60 * 1000,
  });

  if (rateLimitResponse) {
    return rateLimitResponse;
  }

  const isDirectUpload = (request.headers.get("content-type") ?? "")
    .toLowerCase()
    .includes("application/json");
  const draftRequest = isDirectUpload
    ? await readDirectUploadRequest(request, session.user.id)
    : await readFormRequest(request);

  if (draftRequest instanceof Response) {
    return draftRequest;
  }

  try {
    if (draftRequest.design !== undefined) {
      const design = z
        .object({
          roles: z.array(z.unknown()),
          fields: z.array(z.unknown()),
          replace: z
            .object({
              id: z.string().uuid(),
              revision: z.number().int().positive(),
            })
            .optional(),
          documentSource: z
            .string()
            .max(3000000)
            .refine((value) => {
              try {
                return Array.isArray(JSON.parse(value)?.data?.main);
              } catch {
                return false;
              }
            }, "Invalid editable document.")
            .optional(),
        })
        .parse(draftRequest.design);
      const template = await saveTemplateDesign(
        session.user.id,
        { ...design, name: draftRequest.title },
        await draftRequest.readSourcePdf(),
      );
      return NextResponse.json(template, { status: 201 });
    }
    const result = await createDraftEnvelope(
      session.user.id,
      {
        sourcePdf: await draftRequest.readSourcePdf(),
        title: draftRequest.title,
      },
      {
        database: getDb(),
        prepareFirst: true,
      },
    );

    return NextResponse.json(buildCreateEnvelopeResponse(result), {
      status: 201,
    });
  } catch (error) {
    if (error instanceof TemplateError)
      return NextResponse.json(
        { error: error.message },
        { status: error.statusCode },
      );
    if (error instanceof z.ZodError && draftRequest.design !== undefined)
      return invalidRequest(error.issues[0]?.message);
    if (
      error instanceof DocumentImportError ||
      error instanceof PendingUploadError
    ) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    logRouteError(error, {
      category: "draft_envelope_create_failure",
      ipAddress: getClientIpAddress(request.headers),
      message: "Unexpected failure while creating a draft envelope.",
      path: getRequestPathname(request),
      userId: session.user.id,
    });

    return NextResponse.json(
      { error: "Unable to create the draft envelope." },
      { status: 500 },
    );
  } finally {
    await draftRequest.cleanUp();
  }
}

type SourcePdf = {
  body: Uint8Array;
  contentType: string;
  filename: string;
};

type DraftRequest = {
  design?: unknown;
  cleanUp: () => Promise<void>;
  readSourcePdf: () => Promise<SourcePdf>;
  title: string;
};

function invalidRequest(message = "Invalid envelope request.") {
  return NextResponse.json({ error: message }, { status: 400 });
}

// The PDF arrives in the request itself. Used with local storage; on Vercel
// a request this size would be refused before it reached the app.
async function readFormRequest(
  request: Request,
): Promise<DraftRequest | Response> {
  // A body over the limit is cut short before it gets here, so it could
  // only fail to parse. Say why instead.
  const declaredLength = Number(request.headers.get("content-length"));

  if (declaredLength > MAX_REQUEST_BODY_BYTES) {
    return NextResponse.json(
      { error: "This file exceeds the 20 MB limit." },
      { status: 413 },
    );
  }

  const formData = await request.formData().catch(() => null);

  if (!formData) {
    return invalidRequest(
      "The upload could not be read. Choose the PDF again and retry.",
    );
  }

  const parsedTitle = envelopeTitleSchema.safeParse(formData.get("title"));
  const uploadedFile = formData.get("file");

  if (!parsedTitle.success) {
    return invalidRequest(parsedTitle.error.issues[0]?.message);
  }

  if (!(uploadedFile instanceof File)) {
    return invalidRequest("A PDF file is required.");
  }

  let design: unknown;
  if (formData.has("design")) {
    try {
      design = JSON.parse(String(formData.get("design")));
    } catch {
      return invalidRequest("Invalid template data.");
    }
  }
  return {
    design,
    cleanUp: async () => undefined,
    readSourcePdf: async () => ({
      body: new Uint8Array(await uploadedFile.arrayBuffer()),
      contentType: uploadedFile.type,
      filename: uploadedFile.name,
    }),
    title: parsedTitle.data,
  };
}

const directUploadRequestSchema = z.object({
  design: z.unknown().optional(),
  filename: z.string().trim().min(1).max(255),
  title: envelopeTitleSchema,
  uploadKey: z.string().min(1).max(512),
});

// The browser has already sent the PDF straight to storage and names where
// it put it. The file is read back and validated like any other upload, and
// the pending copy is deleted whether or not a draft comes out of it.
async function readDirectUploadRequest(
  request: Request,
  userId: string,
): Promise<DraftRequest | Response> {
  if (!supportsDirectUploads()) {
    return invalidRequest("Direct uploads are not available on this install.");
  }

  const parsedRequest = directUploadRequestSchema.safeParse(
    await request.json().catch(() => null),
  );

  if (!parsedRequest.success) {
    const issue = parsedRequest.error.issues[0];

    return invalidRequest(
      issue?.path[0] === "title" ? issue.message : undefined,
    );
  }

  const { filename, title, uploadKey } = parsedRequest.data;

  // Checked here as well as on read, so that nothing outside the user's
  // own pending folder can ever be handed to cleanUp.
  if (!isPendingUploadKey(uploadKey, userId)) {
    return invalidRequest("Invalid upload reference.");
  }

  // Created on first use, inside the caller's error handling.
  let storageService: StorageService | undefined;

  return {
    design: parsedRequest.data.design,
    cleanUp: async () => {
      if (storageService) {
        await discardPendingUpload({ key: uploadKey, storageService });
      }
    },
    readSourcePdf: async () => {
      storageService = createStorageService();

      return {
        body: await readPendingUpload({
          key: uploadKey,
          storageService,
          userId,
        }),
        contentType: "application/pdf",
        filename,
      };
    },
    title,
  };
}
