import { describe, expect, it } from "vitest";
import type { CommitSignature } from "../../lib/bindings";
import { en } from "../../lib/i18n/en";
import { it as italian } from "../../lib/i18n/it";
import { describeSignature } from "./signature";

const unsigned: CommitSignature = { kind: null, status: "Unsigned", signer: null, key: null };

describe("describeSignature", () => {
  it("says an unsigned commit is not signed, without a kind", () => {
    const view = describeSignature(unsigned, en);
    expect(view.label).toBe("Not signed");
    expect(view.tone).toBe("muted");
    expect(view.title).toBe(en.details.signatureHints.Unsigned);
  });

  it("names the kind and the signer of a verified signature", () => {
    const view = describeSignature({ kind: "Ssh", status: "Good", signer: "ada@example.com", key: "SHA256:abc" }, en);
    expect(view.label).toBe("Verified · SSH");
    expect(view.tone).toBe("good");
    expect(view.title).toBe(`${en.details.signatureHints.Good}\nSigned by ada@example.com\nKey SHA256:abc`);
  });

  it("warns about valid signatures with a caveat and flags wrong ones", () => {
    expect(describeSignature({ kind: "Gpg", status: "Untrusted", signer: null, key: null }, en).tone).toBe("warn");
    expect(describeSignature({ kind: "Gpg", status: "Expired", signer: null, key: null }, en).tone).toBe("warn");
    expect(describeSignature({ kind: "Gpg", status: "Revoked", signer: null, key: null }, en).tone).toBe("bad");
    expect(describeSignature({ kind: "Gpg", status: "Bad", signer: null, key: null }, en).tone).toBe("bad");
    expect(describeSignature({ kind: "X509", status: "Unchecked", signer: null, key: null }, en).label).toBe("Signed, not verified · X.509");
  });

  it("follows the language", () => {
    expect(describeSignature({ kind: "Gpg", status: "Good", signer: null, key: null }, italian).label).toBe("Verificata · GPG");
  });
});
