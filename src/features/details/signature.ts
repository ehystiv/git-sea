import type { CommitSignature, SignatureStatus } from "../../lib/bindings";
import { t, type Messages } from "../../lib/i18n";

/** How the signature row is colored: verified, valid with a caveat, wrong, or nothing to say. */
export type SignatureTone = "good" | "warn" | "bad" | "muted";

export interface SignatureView {
  label: string;
  tone: SignatureTone;
  /** Tooltip: what the status means, then who signed and with which key, when known. */
  title: string;
}

const TONES: Record<SignatureStatus, SignatureTone> = {
  Unsigned: "muted",
  Good: "good",
  Untrusted: "warn",
  Expired: "warn",
  Revoked: "bad",
  Bad: "bad",
  Unchecked: "muted",
};

/** The text, color and tooltip of a commit's signature in the details panel. */
export function describeSignature(signature: CommitSignature, m: Messages = t()): SignatureView {
  const status = m.details.signatureStatus[signature.status];
  const label = signature.kind === null ? status : `${status} · ${m.details.signatureKinds[signature.kind]}`;
  const lines = [m.details.signatureHints[signature.status]];
  if (signature.signer !== null) lines.push(m.details.signedBy(signature.signer));
  if (signature.key !== null) lines.push(m.details.signingKey(signature.key));
  return { label, tone: TONES[signature.status], title: lines.join("\n") };
}
