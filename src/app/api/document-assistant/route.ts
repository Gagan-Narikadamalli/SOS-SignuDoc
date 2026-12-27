import { NextResponse } from "next/server";
import { requireVerifiedSenderSession } from "@/lib/auth/route-session";
import {
  applyRateLimit,
  buildRateLimitKey,
} from "@/lib/security/route-controls";
import { getUseTemplateDataForUser } from "@/lib/templates";
import { getPrepareEnvelopeDataForUser } from "@/lib/envelopes";
import {
  assistantInstructions,
  assistantJsonSchema,
  assistantRequestSchema,
  currentAutomationVariables,
  explicitFieldProposal,
  validateAssistantProposal,
} from "@/lib/document-assistant";

export const maxDuration = 60;

function error(message: string, status: number) {
  return NextResponse.json(
    { error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  const session = await requireVerifiedSenderSession(request);
  if (session instanceof Response) return session;
  const rate = await applyRateLimit({
    category: "document_assistant",
    key: buildRateLimitKey(["document-assistant", session.user.id]),
    limit: 30,
    request,
    userId: session.user.id,
    windowMs: 10 * 60 * 1000,
  });
  if (rate) return rate;

  // Require the app's authenticated session and keep reference text out of logs.
  const body = await request.text().catch(() => "");
  if (body.length > 350000)
    return error("The reference or conversation is too long.", 413);
  let input: ReturnType<typeof assistantRequestSchema.safeParse>;
  try {
    input = assistantRequestSchema.safeParse(JSON.parse(body));
  } catch {
    return error("Invalid assistant request.", 400);
  }
  if (!input.success)
    return error("Check the message and attachment length.", 400);
  const { scope, revision, values, history, prompt, referenceText } =
    input.data;

  let variables;
  try {
    if (scope.kind === "template") {
      const template = await getUseTemplateDataForUser(
        session.user.id,
        scope.id,
      );
      if (!template) return error("Template not found.", 404);
      if (revision !== template.revision)
        return error(
          "This template changed. Reopen it before using the assistant.",
          409,
        );
      variables = currentAutomationVariables(template.fields, values);
    } else {
      const draft = await getPrepareEnvelopeDataForUser(
        session.user.id,
        scope.id,
      );
      if (!draft || draft.status !== "draft")
        return error("Editable draft not found.", 404);
      variables = currentAutomationVariables(draft.fields, values);
    }
  } catch {
    return error(
      "Unable to read the named fields. Save or reload the document and retry.",
      409,
    );
  }

  if (!variables.length)
    return error(
      "Name and save at least one sender field in the template or draft first.",
      400,
    );
  // Direct named-field assignments never need an AI provider, even when
  // the installation has a configured key.
  const direct = !referenceText && explicitFieldProposal(prompt, variables);
  if (direct)
    return NextResponse.json(direct, {
      headers: { "Cache-Control": "no-store" },
    });
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) {
    return error(
      "Built-in matching works without an API key. Use exact saved field names, one per line, such as Name: Student or Pay: $25/hour. Advanced AI or PDF extraction is not configured.",
      503,
    );
  }

  try {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
      },
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(45000)]),
      body: JSON.stringify({
        model: process.env.DOCUMENT_AI_MODEL?.trim() || "gpt-4o-mini",
        store: false,
        max_completion_tokens: 5000,
        messages: [
          { role: "system", content: assistantInstructions },
          ...history,
          {
            role: "user",
            content: JSON.stringify({
              namedFields: variables.map(({ key, name, value, count }) => ({
                key,
                name,
                currentValue: value,
                occurrences: count,
              })),
              request: prompt,
              uploadedReference: referenceText ?? "",
            }),
          },
        ],
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "document_field_proposal",
            strict: true,
            schema: assistantJsonSchema,
          },
        },
      }),
    });
    if (!response.ok) {
      if (response.status === 401 || response.status === 403)
        return error(
          "OpenAI could not authenticate. Check the project's API key.",
          502,
        );
      if (response.status === 429)
        return error(
          "OpenAI is rate-limited or has insufficient credits. Try again later.",
          429,
        );
      return error(
        "OpenAI could not prepare the changes. Check the configured model or retry.",
        502,
      );
    }
    const result = await response.json();
    const choice = result.choices?.[0];
    if (
      choice?.finish_reason !== "stop" ||
      !choice.message?.content ||
      choice.message.refusal
    )
      return error(
        "The assistant did not return a complete proposal. Try a smaller request.",
        502,
      );
    const proposal = validateAssistantProposal(
      JSON.parse(choice.message.content),
      variables,
    );
    return NextResponse.json(proposal, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return error(
      "The assistant could not finish. No fields were changed. Please try again.",
      502,
    );
  }
}
