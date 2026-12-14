// #376: the admin address is secret — only its SHA-256 is in the code.
import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { ADMIN_PATH_HASH, adminPathCandidate, isAdminPath } from "./adminPath";

const sha = (s) => createHash("sha256").update(s).digest("hex");

describe("admin address (#376)", () => {
  it("is a SHA-256, not a readable word", () => {
    expect(ADMIN_PATH_HASH).toMatch(/^[0-9a-f]{64}$/);
    for (const guess of ["admin", "administrator", "console", "dashboard", "apex", "apexadmin", "owner", "login"]) expect(sha(guess)).not.toBe(ADMIN_PATH_HASH);
  });

  it("only one long lowercase segment can be a candidate", () => {
    expect(adminPathCandidate("/admin")).toBe(null);
    expect(adminPathCandidate("/solo/home")).toBe(null);
    expect(adminPathCandidate("/abcdefghij0123456789/x")).toBe(null);
    expect(adminPathCandidate("/ABCDEFGHIJ0123456789")).toBe(null);
    expect(adminPathCandidate("/abcdefghij0123456789")).toBe("abcdefghij0123456789");
    expect(adminPathCandidate("/abcdefghij0123456789/")).toBe("abcdefghij0123456789");
  });

  it("matches the address whose hash it is, and nothing else", async () => {
    const slug = "abcdefghij0123456789xyz";
    expect(await isAdminPath(`/${slug}`, sha(slug))).toBe(true);
    expect(await isAdminPath(`/${slug}x`, sha(slug))).toBe(false);
    expect(await isAdminPath("/admin", sha("admin"))).toBe(false);
  });

  it("the secret address itself is in no source file", () => {
    // Every candidate-shaped word in src/ is checked against the hash.
    const hits = [];
    const walk = (dir) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(jsx?|mjs|json|css|html)$/.test(name)) for (const w of readFileSync(p, "utf8").match(/[a-z0-9]{20,64}/g) || []) if (sha(w) === ADMIN_PATH_HASH) hits.push(p);
      }
    };
    walk("src");
    expect(hits).toEqual([]);
  });
});
