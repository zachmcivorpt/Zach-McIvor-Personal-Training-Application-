// #342 (owner, 2026-12-07): the coach console's Light mode looked old — grey
// hairlines boxing every row, sharp corners, near-black Library cards. Light
// is now flowing frosted glass; dark stays exactly as it was.
import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const css = readFileSync(resolve(__dirname, "../index.css"), "utf8");
const src = (f) => readFileSync(resolve(__dirname, f), "utf8");
const lightBlock = css.slice(css.indexOf("#342 Light"));

describe("#342 coach Light mode is flowing glass", () => {
  it("inline borders become no line at all in Light (no grey boxes / hairlines)", () => {
    expect(lightBlock).toMatch(/--cg-line:\s*transparent/);
    expect(css).toMatch(/border-color: rgb\(42, 42, 42\)"\]\)[^{]*\{ border-color: var\(--cg-line\) !important; \}/);
    expect(css).not.toMatch(/rgb\(42, 42, 42\)"\]\)[^{]*\{ border-color: rgba\(11,12,16,0\.1\)/);
  });

  it("dark card surfaces become frosted white glass in Light, never a grey fill", () => {
    expect(css).toMatch(/background-color: rgb\(20, 20, 20\)"\][^{]*\{ background-color: transparent !important; background-image: var\(--cg-card-bg\)/);
    expect(lightBlock).toMatch(/--cg-card-blur:\s*blur\(24px\) saturate\(180%\)/);
    expect(lightBlock).toMatch(/--cg-card-bg:\s*linear-gradient\(180deg, rgba\(255,255,255,0\.82\)/);
  });

  it("Light has soft corners; dark keeps the console's sharp edges", () => {
    expect(lightBlock).toMatch(/html\.coach-light \.coach-shell \.rounded-2xl \{ border-radius: 22px !important; \}/);
    expect(css).toMatch(/\.coach-shell \.rounded-2xl \{\s*border-radius: 4px !important;/);
    expect(css).toMatch(/\.coach-shell \[style\*="border-color"\] \{\s*border-color: rgba\(10, 10, 11, 0\.22\) !important;/);
  });

  it("the Library cards, feeds and header beam carry their Light hooks", () => {
    expect(src("./CoachPrograms.jsx")).toMatch(/cg-program-card/);
    expect(src("./CoachPrograms.jsx")).toMatch(/cg-program-mark/);
    expect(src("./CoachDashboard.jsx").match(/cg-feed/g)?.length).toBe(2);
    expect(src("./CommandCentre.jsx")).toMatch(/cg-feed/);
    expect(src("./darkUI.jsx")).toMatch(/cg-beam/);
    expect(lightBlock).toMatch(/\.cg-program-card \{ background: var\(--cg-card-bg\) !important;/);
    expect(lightBlock).toMatch(/\.cg-beam \{ display: none; \}/);
  });
});
