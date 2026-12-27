// Names and addresses are deliberately separate during document preparation.
// A reserved, non-deliverable address gives an unassigned role a stable signer
// id for its fields without requiring a database migration.
export const ENVELOPE_STEPS = [
  "Upload",
  "Place or edit fields",
  "Signers",
  "Review",
];

const draftRoleDomain = "@draft-role.invalid";

export function draftRoleEmail(id: string) {
  return id + draftRoleDomain;
}

export function isDraftRoleEmail(email: string) {
  return email.trim().toLowerCase().endsWith(draftRoleDomain);
}
