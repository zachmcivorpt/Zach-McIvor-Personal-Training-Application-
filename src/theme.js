// app background, white
export const SURFACE = "#F7F7F8"; // card background
export const SURFACE_RAISED = "#FFFFFF"; // sheets, modals, nested surfaces (white + border/shadow)
export const BORDER = "rgba(10,10,11,0.08)";
export const BORDER_STRONG = "rgba(10,10,11,0.16)";

export const TEXT = "#0A0A0B"; // primary text on light
export const TEXT_MUTED = "#6B6B70"; 
// The one accent: a crisp, cool blue. In the client app it's used exclusively
// for measurement data (weight, sleep, steps, heart rate, training charts),
// never on chrome. The coach console is the deliberate exception: blue is
// also used there as a UI accent (active/interactive elements, badges,
// library icons) per an explicit "make it more colourful, blue + black
// outlines" request — chrome there still defaults to black, blue marks what's
// interactive or "yours" (custom library items) vs. static/built-in.
export const MEASURE_BLUE = "#2F8FFF";
export const MEASURE_BLUE_SOFT = "rgba(47,143,255,0.16)";

// Goal-reached green — used only where a bar needs to visibly flip on hitting
// a target (nutrition calorie/macro bars), never as chrome.
export const GOAL_GREEN = "#22C55E";

// Over-limit red — a calorie/macro bar that's exceeded its target by more
// than 10% (protein excluded, since going over protein isn't a problem).
export const OVER_RED = "#EF4444";

// Client app dark theme — the whole client-facing app (every tab) runs on
// this palette; the coach console stays on the light tokens above.
export const CLIENT_DARK_BG = "#090909"; // app background
export const CLIENT_DARK_SURFACE = "#141414"; // card background
export const CLIENT_DARK_SURFACE_2 = "#1C1C1C"; // nested/elevated surface within a card
export const CLIENT_DARK_BORDER = "#2A2A2A"; // secondary text
