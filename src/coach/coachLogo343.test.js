// #343 (owner, 2026-12-07): the coach console's Light mode shows the SAME
// APEX logo as dark (the on-dark logo, drawn in ink), never the separate
// light upload (it showed an "M" mark).
import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const shell = readFileSync(resolve(__dirname, "CoachShell.jsx"), "utf8");

describe("#343 coach logo is the same in Light and Dark", () => {
  it("both bars use the dark logo, inverted to ink in Light", () => {
    const logos = shell.match(/<Logo [^>]*\/>/g) || [];
    expect(logos.length).toBe(2);
    for (const l of logos) {
      expect(l).toMatch(/tone="white"/);
      expect(l).toMatch(/style=\{light \? COACH_LIGHT_LOGO : undefined\}/);
    }
    expect(shell).not.toMatch(/tone=\{light \? "black"/);
    expect(shell).toMatch(/COACH_LIGHT_LOGO = \{ filter: "invert\(1\) hue-rotate\(180deg\)" \}/);
  });
});
