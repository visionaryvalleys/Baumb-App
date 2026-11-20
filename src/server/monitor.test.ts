import { describe, expect, it } from "vitest";
import { redactText, reportableError } from "./monitor";

describe("error monitoring redaction", () => {
  it("strips database urls, emails, session cookies and passwords", () => {
    const raw = "failed postgres://user:secret@host/db for alex@example.com cookie baumb_session=abc.def password=hunter2";
    const clean = redactText(raw);
    expect(clean).not.toContain("secret@");
    expect(clean).not.toContain("alex@example.com");
    expect(clean).not.toContain("abc.def");
    expect(clean).not.toContain("hunter2");
    expect(clean).toContain("[database]");
    expect(clean).toContain("[email]");
    expect(clean).toContain("baumb_session=[token]");
    expect(clean).toContain("password=[redacted]");
  });

  it("drops an error that describes a meal or a password", () => {
    expect(reportableError(new Error("meal calories were 248"))).toBeNull();
    expect(reportableError(new Error("password=hunter2"))).toBeNull();
  });

  it("keeps a plain server failure", () => {
    const clean = reportableError(new Error("Connection terminated"));
    expect(clean?.message).toBe("Connection terminated");
  });
});
