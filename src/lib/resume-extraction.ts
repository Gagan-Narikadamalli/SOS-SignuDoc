import {
  namedFieldProposal,
  type automationVariables,
} from "./document-assistant.ts";

type Variable = ReturnType<typeof automationVariables>[number];
const normalize = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const unique = (values: string[]) => {
  const groups = new Map(values.map((s) => [s.toLowerCase(), s]));
  return groups.size === 1 ? [...groups.values()][0] : undefined;
};
const nameLike = (s: string) =>
  /^[\p{L}][\p{L}'’.-]*(?:\s+[\p{L}][\p{L}'’.-]*){1,4}$/u.test(s) &&
  !/\b(resume|curriculum|vitae|profile|summary|experience|education|skills|certification|references|professional|employment|contact|objective|manager|technician|assistant|engineer|specialist|director|consultant)\b/i.test(
    s,
  );

/** Conservative local extraction. Never turn previous employment dates, salary,
 * address or job title into the terms of a new offer. Ambiguity is left blank. */
export function resumeFieldProposal(
  text: string,
  variables: readonly Variable[],
) {
  const lines = text
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  const emails = [
    ...text.matchAll(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi),
  ].map((m) => m[0]);
  const email = unique(emails);
  const phones = [
    ...text.matchAll(
      /(?<!\d)(?:\+1[ .-]?)?(?:\(\d{3}\)|\d{3})[ .-]?\d{3}[ .-]\d{4}(?!\d)/g,
    ),
  ].map((m) => m[0]);
  const phone = unique(
    phones.map((s) => s.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "")),
  );
  const explicit = lines.flatMap((line) => {
    const match = line.match(
      /^(?:full name|candidate name|applicant name|name)\s*:\s*(.+)$/i,
    );
    return match && nameLike(match[1]!) ? [match[1]!] : [];
  });
  const heading = lines.slice(0, 4).find((line) => nameLike(line));
  // A heading is considered a name only if the email local part corroborates it.
  const local = email
    ?.split("@")[0]
    ?.replace(/[^a-z]/gi, "")
    .toLowerCase();
  const headingParts = heading?.split(/\s+/);
  const headingConfirmed =
    headingParts &&
    local &&
    local.includes(normalize(headingParts[0]!).replace(/ /g, "")) &&
    local.includes(normalize(headingParts.at(-1)!).replace(/ /g, ""));
  const name = explicit.length
    ? unique(explicit)
    : headingConfirmed
      ? heading
      : undefined;
  const parts = name?.split(/\s+/);
  const labelled = (labels: readonly string[]) =>
    unique(
      lines.flatMap((line) => {
        const index = line.indexOf(":");
        if (index < 1 || !labels.includes(normalize(line.slice(0, index))))
          return [];
        const value = line.slice(index + 1).trim();
        return value && value.length <= 160 ? [value] : [];
      }),
    );
  const values: [string, string | undefined][] = variables.map((v) => {
    const key = normalize(v.name);
    if (
      [
        "name",
        "full name",
        "candidate name",
        "employee name",
        "applicant name",
        "employee full name",
        "candidate full name",
      ].includes(key)
    )
      return [v.key, name];
    if (
      ["first name", "candidate first name", "employee first name"].includes(
        key,
      )
    )
      return [v.key, parts?.[0]];
    if (
      ["last name", "candidate last name", "employee last name"].includes(key)
    )
      return [v.key, parts?.at(-1)];
    if (
      [
        "email",
        "email address",
        "candidate email",
        "employee email",
        "applicant email",
      ].includes(key)
    )
      return [v.key, email];
    if (
      [
        "phone",
        "phone number",
        "mobile",
        "candidate phone",
        "employee phone",
        "contact number",
      ].includes(key)
    )
      return [
        v.key,
        phone
          ? "(" +
            phone.slice(0, 3) +
            ") " +
            phone.slice(3, 6) +
            "-" +
            phone.slice(6)
          : undefined,
      ];
    if (
      [
        "candidate address",
        "home address",
        "candidate city",
        "candidate state",
        "candidate location",
      ].includes(key)
    ) {
      const short = key.replace(/^candidate /, "").replace(/^home /, "");
      return [v.key, labelled([key, short])];
    }
    if (
      [
        "education",
        "certifications",
        "previous employer",
        "previous job title",
        "previous employment start date",
        "previous employment end date",
      ].includes(key)
    )
      return [v.key, labelled([key])];
    return [v.key, undefined];
  });
  const entries = values.filter((pair): pair is [string, string] =>
    Boolean(pair[1]),
  );
  return {
    proposal: namedFieldProposal(entries, variables),
    missing: variables
      .filter((v) => !entries.some(([key]) => key === v.key))
      .map((v) => v.name),
  };
}
