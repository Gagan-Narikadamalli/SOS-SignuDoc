export const validationKinds = [
  "None",
  "Alphabetic",
  "Alphanumeric",
  "Email",
  "Phone",
  "ZIP code",
  "Whole number",
  "Decimal",
  "Currency",
  "Percentage",
  "Date",
  "Custom mask",
] as const;
type Rules = {
  validation?: (typeof validationKinds)[number];
  minChars?: number;
  maxChars?: number;
  mask?: string;
};
export function textProblem(raw: string, rules?: Rules | null): string | null {
  const v = raw.trim();
  if (!v || !rules) return null;
  const length = Array.from(v).length;
  if (rules.minChars && length < rules.minChars)
    return "Enter at least " + rules.minChars + " characters.";
  if (rules.maxChars && length > rules.maxChars)
    return "Enter at most " + rules.maxChars + " characters.";
  switch (rules.validation) {
    case "Alphabetic":
      return /^[\p{L}\p{M} ]+$/u.test(v)
        ? null
        : "Use letters and spaces only.";
    case "Alphanumeric":
      return /^[\p{L}\p{M}\p{N} ]+$/u.test(v)
        ? null
        : "Use letters, numbers and spaces only.";
    case "Email": {
      const parts = v.split("@");
      return parts.length === 2 &&
        parts[0] &&
        parts[1]?.includes(".") &&
        parts[1].split(".").every(Boolean) &&
        !/\s/.test(v)
        ? null
        : "Enter a valid email address.";
    }
    case "Phone":
      return /^\+?[\d ().-]+$/.test(v) &&
        /^\d{7,15}$/.test(v.replace(/\D/g, ""))
        ? null
        : "Enter a phone number with 7–15 digits.";
    case "ZIP code":
      return /^\d{5}(-\d{4})?$/.test(v)
        ? null
        : "Enter a five-digit ZIP or ZIP+4.";
    case "Whole number":
      return /^[+-]?\d+$/.test(v) ? null : "Enter a whole number.";
    case "Decimal":
      return /^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(v)
        ? null
        : "Enter a decimal number.";
    case "Currency":
      return /^-?\$?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(v)
        ? null
        : "Enter a dollar amount, such as $1,200.50.";
    case "Percentage":
      return /^-?\d+(?:\.\d+)?%?$/.test(v)
        ? null
        : "Enter a percentage, such as 12.5%.";
    case "Date": {
      const s = v.replace(/^(\d\d)\/(\d\d)\/(\d{4})$/, "$3-$1-$2");
      return /^\d{4}-\d\d-\d\d$/.test(s) &&
        Number.isFinite(Date.parse(s)) &&
        new Date(s).toISOString().startsWith(s)
        ? null
        : "Enter a valid date in MM/DD/YYYY or YYYY-MM-DD format.";
    }
    case "Custom mask": {
      const m = Array.from(rules.mask || "");
      const chars = Array.from(v);
      return !m.length ||
        (m.length === length &&
          m.every((k, i) =>
            k === "#"
              ? /\d/.test(chars[i]!)
              : k === "A"
                ? /\p{L}/u.test(chars[i]!)
                : k === "*" || k === chars[i],
          ))
        ? null
        : "Use the format " + rules.mask + ".";
    }
    default:
      return null;
  }
}
