# APEX Coaching Platform

## Product status

APEX is a **live, published app on the Apple App Store**
(https://apps.apple.com/app/id6810194114) — not just an installable PWA.
Clients download it from the App Store link in their invite email, then
open the activation link from that same email to set their password.
Treat this as the real, current distribution model everywhere it's
relevant: invite emails, onboarding copy, client-facing docs/guides, and
any "how do I get the app" messaging. Don't describe install as
browser-only "add to home screen" — that's no longer the primary path.

## Visual design conventions

Target look: dark, restrained, technical, premium. Applies identically in
both of the app's existing modes — the client app's own light/dark toggle
(`ClientThemeContext`/`useClientDark`; each client picks it in Profile >
Appearance, saved per person on the phone, with the coach's Design
Settings switch as the default until they do) and the coach console's
single theme — by expressing it through the existing tokens in `src/theme.js`
rather than inventing new colors per screen:

- **Light surfaces**: `BG`/`SURFACE` (off-white, not stark white), `TEXT`
  (near-black charcoal), dividers via `BORDER`/`BORDER_STRONG`.
- **Dark surfaces**: `CLIENT_DARK_BG` (near-black), `CLIENT_DARK_SURFACE`/
  `CLIENT_DARK_SURFACE_2` (charcoal, for the rare case something truly
  needs to sit "above" the background), `CLIENT_DARK_TEXT` (off-white),
  dividers via `CLIENT_DARK_BORDER`.
- **One accent, not a rotating cast**: `MEASURE_BLUE`. Don't reach for
  orange/indigo/emerald/purple/rose as general-purpose UI color — those
  were a prior direction and are retired for anything but a narrowly
  justified one-off (and even then, ask first). Red stays reserved for
  destructive/danger states only.
- **No yellow/amber anywhere in the UI.** Not on new components, not as a
  restyle of existing ones unless asked.
- **Stop putting everything inside rounded white (or charcoal) boxes.** A
  `bg-SURFACE border rounded-2xl shadow-sm` card is not the default
  container for every piece of content. Default to a thin divider
  (`border-t`/`divide-y` using `BORDER`/`CLIENT_DARK_BORDER`) between
  sections on the page's own background; reach for an actual card only
  when something genuinely needs to read as a distinct, elevated object.
- Minimal gradients, minimal rounded cards.
- Strong typography carries hierarchy — lean on type weight/size/spacing
  before reaching for a background tint or a border to separate things.
- Lots of negative space; don't fill it with decoration.
- Numbers used as design elements (large, confident figures), not just
  buried in small print.
- Photography used sparingly, not as filler.

### Coached client app look (#279, owner's mock-up 2026-11-18 — "exactly the same")

- Tokens in `src/client/clientLook.js` (`clientLook(dark)`): WHITE page in light mode (#FFFFFF, flowing into the white top strip, #283 — never a grey page; faint grey glows lower down only; dark #070708), frosted glass cards and tiles (#299, owner's reference: see-through soft-grey glass on white — cards kept light, not heavy grey (#300) / charcoal in dark, a top-down sheen, a lit rim, a wide soft shadow, `blur(24–26px) saturate(170–180%)` + `-webkit-`; change the look in the `clientLook` tokens, never per card), Nutrition's Scan Food tile, date pill, chart button and the unselected side of Today / My Meal Guide are glass too; the workout card and focus banner carry the same lit rim (focus banner dark grey glass in light mode), black ink and black accents, MEASURE_BLUE only as dots/outlines for "now". Parts in `src/client/ClientLook.jsx`. 10px gutters (`px-2.5`/`mx-2.5`) on Home and Your Program (#288, owner: a little wider than the mock-up's 14px).
- **Every tab's TabHeader** is `ClientTopBar`: the APEX mark only, ON THE LEFT on every tab (never centred, #280; NO "APEX" wordmark, owner), bell (red dot when notifications are waiting) and profile buttons, wired through `ClientChromeContext`.
- **Home order and sizes match the mock-up** (measured against it at 390pt): greeting ("GOOD MORNING", first name at 22px bold — not bigger, #280 — a thin bar, "Stronger than yesterday." — no emoji) + the 132×46 streak card (smaller than the mock-up's 156×54, owner #293) (the mock-up's flame; "N sessions in a row" from `sessionStreak` (the label on two short lines so it stays inside the card, #293) — the ONE streak in the client app, also Progress's Current Streak: scheduled training sessions done in a row, rest days and today's undone session never break it, cardio never counts, #290; opens Progress); the week strip (done = black tick, training day = BLUE dot, chosen day = black circle with a blue outline that keeps 3.5px clear of the weekday and the mark — 7px / 4px spacing, #298 — no heading/arrows on screen, swipe for another week); the workout card on `public/brand/home-workout.jpg` (cut from the mock-up; the name stays left of the photo, 22px past 16 characters, #284) with Start / Resume (or View Workout), View Plan → Training's Your Program (never the workout, #282); Nutrition (ring — blue, GREEN within 10% under the calorie target, red once over at all, #294/#297 `calorieRingColor` — macros with dividers — protein, carbs and fat bars BLUE until within 10% of target then GREEN (#295, #296), carbs/fat red past 10% over, protein never red (#114, #294; `macroBarColor`), water +250ml / +500ml, shown in litres to 2 places — never rounded to 1, #286); four small tiles — Log Workout, Log Nutrition (opens the main Nutrition tab — never the Add Food page, #291), View Progress, Log Cardio (opens the cardio sheet); "Your Focus This Week" (`weekFocus`, own data only) on `focus-mountain.jpg`, on EVERY day shown (#284); then notifications prompt, Daily Execution (one glass card like Nutrition), groups, challenges.
- **Training is "Your Program" only** (owner, #279): no Today tab / switch / week strip. Top bar, a Home-style heading ("TRAINING" / "Your Program", 22px bold, #280), the phase card, "Workouts in this phase" and "Up next" as glass cards with open rows (today's outlined blue), then one card of actions: Log a cardio session (everyone) and View as Client's coach rows (Edit / move, Remove today's workout, Create workout of the day). Keep `trainingButtons273.test.jsx` passing.
- Tab bar: floating glass (`ClientTabBar`), 6 tabs (Calendar kept), 51px buttons, the home-bar inset less 24px (min 4px, #281 — lowered from #278's 14px / 6px).
- Status-bar strip follows Appearance (#277): #FFFFFF light (#283) / #070708 dark (`useClientStatusBar`); `NativeStatusBarSync` skips `/app`.
- Rules that still hold: a workout in progress shows on Home's card whatever day it was for (#276); Nutrition's Today / My Meal Guide switch (#260); Daily Execution open on the page is replaced by its card (#279); avoid a title that changes length over a backdrop-filter card (#111).
- Supersedes the #248/#249/#251/#256/#259/#271 Train-Solo-look rules for the coached client's Home, Training and tab bar. Progress and Profile content rules (#252, #253, #255) still apply inside the new chrome.

### Coached client: earlier rules (Concept A, 2026-10-28) — where they clash with #279 above (Home, Training tab, tab bar, header, greeting, status-bar colour), #279 wins; Progress, Profile, Nutrition and pop-up rules here still apply

- Black-and-white gym photography (`public/brand/gym-dark.jpg`,
  `workout-1..4.jpg`): Home's workout card only. The Training tab has no
  photo any more (#271).
- **Training tab is glass** (#271, owner-approved mock-up 2026-11-18;
  replaces the photo header): `src/client/TrainingGlass.jsx` +
  `trainingGlass.js`. Logo only at the top (TabHeader), glass Today/Program
  switch; Today = this week (today ringed blue), today's workout on one
  glass card, then the open action rows; Program = glass phase card (blue
  ring, week bars, this week blue, Phases in its corner) and numbered glass
  workout rows (today's outlined blue + TODAY tag). Blue only on what is
  "now". Light mode (the main mode) has soft grey glows behind the glass;
  dark mode is plain black — no grey/silver glows (owner). Small type, the
  app's own font. A real client sees only "Log a cardio session"; every
  coach action stays View as Client only.
- Lists are open rows with thin dividers (a darker top rule), not cards.
- **Reads like Train Solo** (#248, owner):
  - Every tab's `TabHeader` is Train Solo's: Train Solo's own mark (`SOLO_MARK_*`, never the uploaded logo, #251) centred (26px, #249), no visible title, with a tight gap to the greeting. The tab bar is Train Solo's (capital labels, blue dot, #251).
  - Home order (#256: no greeting at all): the logo (an 8px `!mb-2` gap below it — never a negative margin: space-y is a bottom margin on that block, #257/#258), "Your weekly review" row (Mondays only, #249), week strip (selected day ringed), day heading, session, Body Stats Check-in, nutrition, then the rest.
  - Home's week strip and session card are copies of Train Solo's `WeekStrip` / `SessionHero` (`ClientWeekStrip`, `ClientSessionHero`, #256): keep them in step with Train Solo's whenever those change. The day heading row above the strip is tight (#259): 13px heading, 24px arrows/Today, 6px to the strip.
  - Calendar days use Train Solo's ringed date figure and glass cards with one blue tick. Anything behind a see-through card (like the red swipe-delete layer) exists only while it is in use (#250), or it tints the card.
  - Progress opens with the main goal (tapping it opens Train Solo's own goal page, `GoalPicker`, full screen, #253; never a client-only copy), then "Log body stats & photos" (#252) (`ClientGoal.jsx`, Train Solo's `goals.js` maths, saved as the client's `goal`), then the muscle map.
  - Profile (#255) is Train Solo's layout: ringed picture, the name in capitals, Sessions logged / Kg lifted tiles, Black / White, then "Your coach" and "Settings" glass lists.
  - The client tab bar sits close to the bottom (#278, lower since #281): the home-bar inset less 24px (min 4px), never 64px + the full `pb-safe` inset (a big empty band under the labels).
  - Don't add Train Solo's own add-ons (Team week, insights, water card) here.
- **Training tab buttons and pop-ups** (#273): every Today / Program button is covered by `trainingButtons273.test.jsx`; keep it passing when that tab changes. "Up next" uses `TrainingUpNextRow` (same glass row as the phase list); the light backdrop's glows cover the whole page (`inset-0`, never a fixed height); every pop-up on the tab (Remove, Workout of the Day, Import, Log Activity) takes the client's `dark`.
- **The top strip follows Appearance** (#277): the client app sets the iPhone's status-bar strip and `theme-color` from its own light/dark (`useClientStatusBar` in ClientApp.jsx); `NativeStatusBarSync` skips `/app` like `/solo`. Never let a route-level sync paint the client app's strip.
- Nutrition's Today / My Meal Guide switch keeps a 12px gap (`mt-3`) below the logo (#260).
- **The client Calendar lists only days with something on them, plus today** (#289): listing every day (#287) made the iPhone calendar shake and show wrong days, so it was reverted. Don't bring every-day listing back without testing on a real iPhone (open, scroll past the loaded range, drag).
- Daily Execution is open on the page; Nutrition is a solid card (no
  glass). Avoid a title that changes length over a backdrop-filter
  card: iOS WebKit can leave the new text half-drawn (#111).

### Coach Overview (approved 2026-10-28)

- Header (#225, owner — replaces the gym photo): the greeting and a large
  active-client count open on the page, no photo and no box, with the
  bevelled frosted-glass APEX mark (`BevelGlassMark`, `src/components/GlassMark.jsx` — never in LoginHero.jsx, whose mark has no CSS blur (#209); #226,
  owner's pick "H": 300px iPad/desktop, 160px iPhone) in the background
  to the right. The greeting and the count use the matching glass type
  (`GLASS_HEADING_STYLE`: white-to-steel gradient text, faint blue glow).
  The greeting lines up with the sections' left edge (px-4 on phones,
  none from md — it sat indented on iPad, #265).
  On phones the heading is smaller (greeting 20px, count 44px, mark 130px;
  30/56/300 from `sm`). Coach's notes sit directly under the tiles, above Needs attention
  (then Training / Nutrition, #265),
  in a frosted-glass box like the tiles, never a solid charcoal one (#227).
  Needs attention (#228): a program phase or meal guide ending within 4
  days (`ENDING_SOON_DAYS`, `src/coach/endingSoon.js`), or ended with
  nothing after it, is flagged; missed sessions only from the last 7 days;
  every row opens something (APEX → its sheet, others → the client's
  relevant tab); "Show all N" when there are more than 8. Nothing old
  (#229): every item is about the last 14 days
  (`NEEDS_ATTENTION_MAX_AGE_DAYS`) — ended guides/phases, quiet clients,
  weight changes, APEX insights (check-in answers ≤ 28 days). Nothing on
  Overview may stick out past the screen edge (the page panned sideways
  under a finger, #229): no negative right offsets; CoachShell's scroller
  keeps `overflow-x-hidden`. Its swipe-to-
  dismiss follows the #107 iPhone rules (no capture on press, ref-based
  position, window-level end). Recent activity on phones is 6 rows +
  "Show more", never a box that scrolls inside the page. The three glass tiles became HUD readouts (#333) and open sections under thin rules. Every number
  keeps its old destination (#115).
- **No Segments section on Overview** (#232, owner): removed for good; don't bring it back.
- **Overview HUD + Briefing** (#332, #333, owner: "Jarvis, Tony Stark futuristic engineering"; the briefing lives ON Overview, never a separate page): `src/coach/OverviewHud.jsx`. A status line (APEX · Systems online, live clock, date); the hero (greeting, a live summary "N need you · N sessions yet to complete · N waiting on you", the count) with the arc-reactor core on the right (`HudCore`, the APEX mark inside — `overview-mark`): its rings ARE today's data (outer: one segment per session scheduled today, lit blue when done; inner: share of clients who logged food; red pips: needs attention). Tapping the core speaks the briefing (device speech only, `briefingVoice.js`, started inside the tap — iOS speaks only from a gesture); tapping again stops; while it speaks the rings spin faster and `VoiceStrip` shows a waveform + one segment per sentence — the words are heard, NEVER shown (owner). iPad / desktop show a ring legend. Then FOUR telemetry readouts with corner brackets (`HudReadout`: Sessions today, Logged food → scroll to their section; Check-ins, Messages keep their old destinations, #115). No "Need you" and no Challenges readout on Overview (#334, owner: not needed); the wording is "needs attention", never "need you". Coach's notes are HUD too (#334): numbered heading, a live Saved / Unsaved / Saving status, a "Private · only you can see this" / line-count footer. **Every HUD box is the same glass** (#335, owner: "glass morphism and match everything else", never a solid block): `HUD_GLASS` in OverviewHud.jsx (see-through fill with a top-down sheen, lit top rim, soft shadow, 16px radius, `blur(26px) saturate(180%)`) over a soft blue `HudGlow` behind it, so the blur has something to show on the black page. Readouts and notes both use it; change it there, never per box. No square corner brackets on the rounded glass. Then the ops grid: phone stacked; iPad (md) Today + Coach's notes | Needs attention, feed across both; desktop (xl) 4/5/3 columns with Recent activity as the live feed on the right; Command centre and client-side errors below. "Today" (`TodayOps`) lists today's sessions by name (Done / Yet to complete), who's waiting on a reply or sent a check-in, and who hasn't logged food. The spoken rundown always opens "Hey King, here's your overview for today." (`BRIEFING_OPENING`, #336, owner) and is read in a soft, clear female voice (#337, owner, replaces #336's British male): a female device voice first, then the most natural quality (Premium > Enhanced / Natural > Google > compact — compact is the robotic one), then Australian > British; natural pitch, rate 0.96 (`pickVoice`); device voices only, nothing sent to a speech service. It names people and what each needs, NEVER headcounts (owner): sessions done / yet to do, who's waiting, up to 6 "worth a check-in" lines (`attentionSentence`, from the alert's own figures), then PBs and weigh-ins. Every figure comes from `buildBriefing` (`briefing.js`) on the Overview's own helpers (`trainingSummary`, `hasFoodLogged`, the awaiting-reply gate, the filtered Needs attention list) — never a second set of rules. Animations stop under reduced motion. Keep `briefing332.test.jsx` passing.
- **Training and Nutrition command centre** (#265, owner): two matching
  sections under Needs attention (`src/coach/CommandCentre.jsx`, maths in
  `commandCentre.js`), side by side from `xl`, stacked below. Built exactly
  like Overview's own Needs attention / Recent activity (owner: "design must
  match this"): title + meta, a thin rule, plain rows — "Name — status" (the
  status in its colour) over one short line, a blue message icon that opens
  the composer with the first suggestion filled in. No panels, boxed
  figures, chips, pills or sort menu (owner: too much going on). Most in
  need first. A row opens the client sheet (figures with exact gaps + bars;
  Message / Diary or History / Profile). Nutrition is TODAY only (no
  Yesterday view, owner), never a weekly summary: today's shortfall is "to go" / "Under so far",
  never a miss; a partly logged day is "Diary incomplete"; no coach-set
  `nutritionTargets.calories` = "No assigned target" (the app default is
  not the coach's target); protein over is never red. Training's week
  starts fresh every Monday (#268, owner); "x/y done" is out of what's
  due SO FAR (#270: days before today, plus today once done — never the
  whole week); missed, falling
  behind (2+ misses) are Monday–Sunday of today only (`mondayKey`), never a
  rolling 7 days, and the 4-week rate is context in the sheet, never a
  status. Only scheduled TRAINING counts (#269, owner: "not cardio or
  habits"): `isTrainingSession` drops a scheduled entry whose exercises are
  all Cardio / Warm-up / Cool-down / rest; Weekly Coach Review uses the same
  rule. Training counts a
  session missed only when one was scheduled (a log's `scheduledDate`
  first, else its day; cardio doesn't count). Message suggestions quote
  only the client's own figures, are edited in the sheet, and go through
  `sendMessage`. No amber here (green / blue / red only).
- The coach console is dark glass on near-black (#212) by default. **Light / Dark switch** (#338, owner: "dark mode stays exactly as is"): sun / moon button in the phone top bar and the sidebar footer (`useCoachTheme`, `src/coach/coachTheme.js`), saved on the phone (`apexCoachTheme`), never on the account. Every coach colour token (`GLASS`, `GLASS_BLUE`, `SHEET_GLASS`, `JARVIS_BACKDROP`, `HUD_GLASS`, `HUD_RULE`, `GLASS_HEADING_STYLE` …) is `var(--cg-…, <the dark value>)`, so dark never changes; `html.coach-light` (index.css, set only while CoachShell is mounted — removed on unmount and by NativeStatusBarSync off /coach, so View as Client is never restyled) sets the light values: white page with soft grey glows, see-through white frosted glass, near-black ink, blue only for "now", no blue background glow. It also maps the console's white text / white tints / inline white colours to ink. Photo and video screens keep dark (`data-keep-dark`: ProgressPhotoViewer, VideoFeedbackWorkspace). New coach colours go through a `--cg-*` token with its dark value as the fallback, never a bare white. The iPhone strip and theme-color follow the switch (index.html pre-paint reads `apexCoachTheme`). Keep `coachLight338.test.jsx` passing. **Light is flowing glass** (#342, owner: "I don't like the lines, the black … it looks old"): no grey hairlines or boxed rows (inline borders → `--cg-line: transparent`), dark card fills → white frosted glass (`--cg-card-*`), soft corners (22px cards), no black blocks (Library cards `cg-program-card`), lists as one glass card (`cg-feed`), no header beam (`cg-beam`). Change Light only in index.css's #338 / #342 blocks, never dark. Keep `coachGlass342.test.js` passing. **Same logo in Light** (#343, owner): the bars show dark mode's APEX logo (`tone="white"`) drawn in ink (`COACH_LIGHT_LOGO`), never the light upload; keep `coachLogo343.test.js` passing.
- **Coach's notes on iPad and up** (#338, owner): full width right under the four tiles (`useWide`, 768px); on phones they stay under Today (#227). The unsaved edit lives on the Overview (`notesDraftRef` → `CoachNotesCard draftRef`, #339), so turning the phone sideways mid-edit never wipes it.
- **The coach app's top strip is dark from the first frame** (#292): index.html's coach pre-paint sets `theme-color` #090909 and posts `apexTheme` dark; `NativeStatusBarSync` treats "/" (the launch splash) as dark for a coach. Never let the strip go white over the coach's dark launch screen.

### Train Solo (self-guided app, `src/solo/`) design rules

- **Type and buttons on Train Solo's full pages and pop-ups** (#143, #144):
  use `SOLO_TYPE`, `SoloButton` and `SoloTextButton` from
  `src/solo/SoloUI.jsx`: the app's own font weights (semibold titles and
  figures, bold all-caps buttons) at the smaller sizes (24px titles, 13px
  body). The owner rejected light/medium weights and sentence-case
  buttons; keep the weights, keep it small.
- **Program complete share card** (#145, `src/solo/shareCard.js`): the APEX
  gym photo behind one pane of frosted glass with the member's real
  numbers (sessions, kg lifted, bodyweight change, top 5 lift gains) and
  their week 1 / final-week progress photos (changeable to any of their
  progress photos, #147). Lifts show est. max first → last week; figures
  (incl. PRs set) are spread evenly across the full width. Every figure
  from their own logs, weigh-ins and photos; leave a figure off rather
  than estimate it.
- **Scheduling is done for them** (#142): a built program's sessions get
  weekdays automatically (`nextWeekday`: training days first, else spread),
  shown as "Your week" and moved by tapping the day; it starts today and
  names itself. Own sessions go on a day through the Plan sheet with the
  best day pre-picked (`plannedSessions`). Don't add steps (date pickers,
  ordering, required names) back into these flows.
- **Train Solo sheet content always sets its text colour** (#146): wrap a
  sheet's content in `style={{ color: t.text }}`. A BottomSheet opens
  outside the page, so uncoloured text falls back to black (dark mode).
- **One-time sheets mark themselves seen when shown**, on the profile and
  on the phone, never only on close (#142). New Train Solo pop-ups use
  `soloClearSheetGlass` + `CLEAR_SHEET_BACKDROP`.
- **Total lifted is shown in full kg** ("176,240" / "Kg lifted"), never
  tonnes ("176 t" was unclear, #151).
- **Client-experience moments** (#141): Program complete and the Monday
  recap (`SoloRecapScreens.jsx`) and the day-one first session
  (`SoloFirstSessionScreen.jsx`) are solid full pages with large figures,
  every number from the member's own logs (`trainingRecap.js`), never
  invented. Missed sessions are moved or skipped through the profile's
  `sessionPlan` (never by rewriting logs); kept swaps live in
  `programSwaps`. Warm-up and plate maths stays in `liftHelpers.js`.
- **Every box/card is frosted glass** — the SAME glass as the coached client
  app (#302, owner): see-through fill, a top-down sheen, a lit rim, a wide
  soft shadow, `blur(26px) saturate(170%)` + `-webkit-`, set in the theme
  tokens (`glassBg`/`glassImage`/`glassBorder`/`glassShadow`), never per box —
  in both Solo light and dark mode. Use `soloGlass(t)` from
  `SoloThemeContext.jsx` for Solo's own boxes; shared Card-based widgets
  rendered inside Solo pick it up via the `.solo-glass-scope` rule in
  `index.css`. Never a solid filled card on a Solo screen.
- **Pop-ups (bottom sheets) are glass too**: SoloThemeProvider supplies
  `soloSheetGlass` through `SheetSurfaceContext`, so every `BottomSheet`
  opened inside Train Solo is frosted; pass `dark={dark}` and use theme
  text colours inside Solo sheets.
- The membership/paywall sheet (`SoloPaywall.jsx`) uses its own clearer
  glass (`paywallSurface`) and thinner plan tiles, title "Train Solo
  Membership" (REGRESSION_TESTS.md #125).
- **Light mode is pure white** (#155, `SOLO_THEMES.light.bg` #FFFFFF) so it
  flows into the white top strip; never an off-white page. The page under
  Train Solo (`document.body`) follows the Solo theme too (#165). Anything that
  was white-on-the-page (chips) needs a faint grey to show.
- Cards run near full screen width: 12px (`px-3`) page gutters.
- No drawn/stock artwork: a program shows only its coach-uploaded
  `artworkUrl`, otherwise the plain cover gradient + APEX mark.
- **Checkboxes on Train Solo's dark screens are `SoloCheckbox`** (SoloUI.jsx,
  #184), never a native box with `accent-white`: iOS drew a white tick on a
  white box, so ticked looked empty.
- Spelling is "Program", never "Programme".
- **A workout in progress is kept on the phone** (#157,
  `src/solo/workoutDraft.js`): every typed set goes to the account's draft
  in localStorage (not sessionStorage — it must survive a rebuilt web view),
  cleared only on Complete or Discard; Cancel with sets entered asks (an
  in-page sheet — WKWebView has no `confirm()`); My Training offers Resume.
  Never hold logged sets only in React state.
- **Customer saves never wait on the server** (#157): new Train Solo writes
  in `SoloAppContext` go through `keep()` (`savedOrQueued`), so with no
  signal a button never sits on "Saving…" for good; sign-out clean-up that
  needs the network is time-boxed. Buttons that leave for Stripe stay busy
  until the page has gone (`pageshow` resets them) — one checkout per tap.
- Screens that show "not found"/"no programs" wait for `soloProgramsLoaded`
  (#157), so nothing flashes before the catalogue arrives.
- **Muscle map** (#148, `SoloMuscleMap.jsx`, `MuscleBody.jsx`,
  `muscleMap.js`): a glass card on Progress, not in My Training. Draw every
  muscle head (4 quads, 3 hamstrings, delt heads, calves + soleus…);
  translucent on the glass; trained `TRAINED_RED` (deeper with sets), ready
  `READY_BLUE`, untracked muscles neutral. Large figures: days since last
  session, muscle groups ready (blue). Last 72 h of their own logs, helpers
  count half; muscles come only from `exerciseMuscles.js` (#149).
- **3D muscle map** (#194, `MuscleHologram.jsx`): the body on that card is the
  Z-Anatomy model (#206, CC BY-SA 4.0, from BodyParts3D; `public/models/muscle-map.glb`, credit at the foot of Profile — keep it), one structure per muscle
  as a hologram — swipe sideways to turn, tap a muscle. Muscle groups come only
  from the model's baked `_REGION` (body scan) via `REGION_KEYS`; rebuild with
  `scripts/muscle-map/build-model.mjs` (muscle → group rules, drops
  bursae/fasciae/genitals, trims the oblique aponeurosis); never group by position. three.js + model load only when the card mounts,
  draw only while on screen; no WebGL → the 2D MuscleBody. Layout is the
  approved mock-up (#195): its own dark panel (light mode too), FRONT/BACK/SPIN
  pills, glass detail card from `muscleDetail` (own logs only). Colours by
  recovery (#202, owner — orange approved here): trained < 48 h red
  (`STAGE_RED`), 48–72 h orange (`STAGE_ORANGE`), recovered blue
  (`recoveryStage`), both themes. Progress opens with the main goal
  (#238), then this map, then Strength Personal Bests. Light
  mode (#198): `HOLO_LIGHT` panel + `MuscleHologram light` (normal blending) — never the dark panel on a light page.
- **Session history** (#152, `SoloSessionHistory.jsx`) is the last section
  of Progress, not in My Training.
- **Interface style** (#196, owner-approved mock-up, ACG-inspired, blue not
  yellow): logo on the LEFT at the coached client's size (#304), titles/labels in capitals, glass tab bar docked to the
  bottom edge with a blue dot (#197: never floating above it), session card = the coached client's (#303): always dark, 158px, the dumbbell-rack `home-workout.jpg` on the right, no white fade in light mode, lit rim — with a
  lit ring Start, the rest timer as a blue ring (`SoloRestRing`), the
  suggested program full width with a blue glow, today ringed. Both themes.
- **No visible page titles** (#203, owner): `SoloPageHeader` shows the logo only (title sr-only);
  My Training shows the selected day ("Today, 8th November") where the month was.
- **Tab headers** (#174): every tab opens with `SoloPageHeader`
  (SoloUI.jsx): the APEX mark on the LEFT exactly as the coached client's top bar — 27px, px-2.5 pt-2 in a 36px row, no glow (#304, replaces #196's centred mark) — then the title at one size and
  position — "Welcome, <first name>" on My Training, then Progress,
  Calendar, Catalogue, Profile. Spacing is tight (#176, tighter #200): logo 18px,
  logo → title 6px, title 19px (just above 18px section headings),
  title → first section 6px; My Training's day heading 16px
  below the week strip. The Solo logo (`t.logo`) is the small
  inline image in `soloMark.js`, never a /brand file (it came up empty in
  the iPhone app).
- **Tabs** (#171): My Training, Progress, Calendar, Catalogue, Profile.
  Calendar sessions move like the client calendar (grip handle, drag onto a
  listed day) via `canMoveItem` / `planMove` (soloCalendar.js) through
  sessionPlan / plannedSessions only, never logs.
  "How your programs work" (`GUIDE`, #178) tells members both: finish
  one program fully for the best results, and hold-and-drag in Calendar.
- **Getting Started** (#180, `SoloGettingStarted.jsx`, `gettingStarted.js`):
  shown by itself once ever, to a Free member with no logged sessions,
  after `soloEntitlementReady` + `soloListsReady`; marked seen on the
  account (`gettingStarted.seenAt`) and the phone the moment it shows;
  step / skip / finish saved via `saveSoloGettingStarted`. Profile keeps a
  permanent "Getting Started" row. Keep its steps true to the app.
- **One suggested program, not two** (owner, #187): the Catalogue and the
  consultation screen show a single best match (`recommendForAnswers`
  defaults to `limit: 1`).
- **Suggestions follow "Who it's for"** (#179, `suitsAudience`): a member
  who answered Male/Female is only suggested programs tagged for them;
  untagged programs are suggested to neither (tag both for everyone).
  Every suggestion goes through `recommendForAnswers`.
- **Workout set rows** (#170): Reps left of Kg; rest/set timers are
  `MEASURE_BLUE` (as in the client app), never the coach's branding accent.
- **One rest timer** (#328, owner): the coached client's `RestBar` and Train Solo's `SoloRestRing` both render the shared `RestRing` (`src/components/RestRing.jsx`): the lit blue ring (Skip · time · +15s) as a low floating pill at the bottom (62px ring, ~70px tall) on clear, see-through frosted glass (`restGlass(dark)`: ~16–18% fill, specular sheen, lit rim, `blur(36px) saturate(200%)`), light and dark (owner: "smaller and more glass morphism"). Change the timer there, never per app; keep `restRing328.test.jsx` passing (+15s adds 15 s and re-schedules the lock-screen alert, Skip closes and cancels it).
- **Estimated Max chart** removed from Progress (#202, owner).
- **Team week / training partners** (#234, `SoloTeamWeek.jsx`, `partners.js`,
  `partnerStore.js`, `functions/soloPartners.js`): up to 4 partners
  (`MAX_PARTNERS`, also enforced by the server). A Team week = both hit
  their own weekly target; the streak counts only weeks since pairing and
  this week only once met. Partners see ONLY training days, session names,
  weekly counts and their latest OWN session's exercises/sets/reps
  (`soloPartnerActivity`, server-written from logs; #243 "Train their session")
  — never weights, body stats, photos or a program's (paid) sessions; don't
  add more to that doc. Training a partner's session is a one-off quick
  session, never saved (it must not use a Free member's 3 saved sessions). Pushes
  come only from the server trigger on `soloWorkoutLogs`, claimed once
  each in `soloPartnerPushes`; switch `notificationPrefs.partners`. Keep
  the week/streak maths in `partners.js` and `soloPartners.js` in step
  (their test checks). Free for every tier — it's the growth loop.
  Design is Train Solo's own, nothing new (#235): on My Training it is
  built exactly like "Your Sessions" (bold `text-lg` h2, `soloGlass` tiles
  with a blue line icon, rows in one `SoloGlassBox`); `/solo/join/CODE` is
  built like `SoloLoginScreen` (full-bleed frame, LitLogo, EchoHeading,
  AuthButton). New Train Solo sections copy a sibling's build, not a new style.
- **Main goal, Sunday review, insights** (#236, `goals.js`, `insights.js`,
  `SoloGoalScreen`, `SoloGoalCard`, `goalStore.js`): ONE goal on the profile
  (`soloUsers.goal`), its progress always worked out from existing logs,
  weigh-ins and steps, never stored or tracked twice. The goal screen shows
  once after the questionnaire (`GoalFirst` on /solo/first-session — never
  edit the questionnaire for it); existing members get the tile. The goal
  card lives at the TOP of Progress (#237/#238, above the map), not My
  Training; My Training shows only today's insight (`SoloInsightLine`).
  Suggestions are only suggestions: "Your own goal" is read by `parseGoal`
  into a trackable type and shown as "We'll track this as …" before saving;
  what can't be measured gets examples, never a guess. The Sunday
  review IS the week recap (`/solo/week`, `reviewWeek`): no second review
  screen, no check-in button (Train Solo has no check-ins, #239), and the one weekly push (Sunday 6pm, `notificationPrefs.weeklyCheckIn`).
  Scheduled Solo pushes are ONLY that, the comeback push (#244) and the training reminder (#245); add no others. Insights only from data with their
  thresholds; they tie into the goal but never repeat what's on screen next
  to them (goal card, review figures, focus). Next week's focus is one action.
  The after-workout highlight says nothing when there's nothing worth saying.
- **Workout summary and comeback** (#244, `workoutSummary.js`,
  `SoloWorkoutSummaryScreen`, `functions/soloComeback.js`): the summary ends
  on the peak — order is fixed: the peak (back after 4+ days, else a new PR,
  else a lift that beat last time, else "Every set done."), then "Next time"
  for up to 3 main lifts (Free: +2.5 kg at the top of the reps, else +1 rep;
  Plus: `planSetTarget`), then this week's count / Team Week / goal
  milestone, then ONE quiet stats row. No calorie estimate, ever (every
  figure is the member's own). A PR day offers Share (the program share
  card's `ShareSheet`). Comeback: after 4–30 quiet days ONE push per gap
  (`soloComebackNudge`, claimed in `soloComebackPushes`, switch
  `notificationPrefs.comeback`), and a My Training banner with a 20-minute
  version of their latest session (`comebackSession`: up to 3 exercises,
  2 sets, a one-off quick session, never saved); "Not today" hides it for
  the day. Partners hear "Sam's back"; the Sunday review lists comebacks.
- **Retention (#245, `src/solo/retention.js`)**: Progress shows "Week Streak"
  (`weeklyStreak`: weeks at `weeklyTargetOf`, this week counts once met, one
  spare week per 6 on target, never more than one banked), never a day
  streak; the Sunday review's consistency is the same count. Training
  reminder: asked once on My Training, changed in Profile (`trainingTime`);
  the hourly `soloTrainingReminder` sends ONE push at that local hour, on
  training days only, only if they haven't trained (claimed in
  `soloTrainingReminders`). Monthly story `/solo/month` (`SoloMonthScreen`,
  1st–3rd, row on My Training): solid page like the week recap, own logs
  only. A program's rest day shows recovering muscles (48 h) + tomorrow at
  the top of its Active Recovery box (every program rest day has one;
  never only on an empty day). The current program's line shows
  "finishes <date>" (`programFinish`).
- Solo work stays Solo-only — don't restyle the coached app, coach console
  or shared components to get a Solo look.
- The muscle map card is also on the coached client's Progress and the coach's client Progress tab (#216), lazy-loaded, unchanged.

## APEX Nutrition (coached client app)

Goal: logging an ordinary meal faster and more reliably than MyFitnessPal,
with numbers clients and coaches can trust. How it's built now:

- **Every food is logged from the full-screen Add Food page**
  (`src/client/AddFoodPage.jsx`), which stays open between adds (running
  tally, Done). Don't reintroduce a bottom sheet that closes after one
  food, or a separate "which meal?" popup: the meal is chosen in the
  page header / the food page's Meal picker.
- **The food page is `FoodQuantitySheet layout="page"`**
  (`NutritionFeatures.jsx`), also used to edit a logged entry (tap it).
  The photo-meal and create-meal builders keep the sheet layout.
  Full-screen nutrition pages use `NutritionPage` (body locked, scroll
  contained, left-edge swipe back); stacking: Add Food page 100, sheets
  110, food page 118, app toast 120, barcode scanner 135.
- **Entries**: every new entry gets a fresh id (`newEntryId`); never
  bucket ids by time again (it silently dropped deliberate repeats).
  New entries carry `src` (the per-100g source food,
  `sourceSnapshot`) so they can be re-opened at a new amount;
  `entrySourceFood` handles older entries. Edits go through
  `updateFood` (keeps the id), multi-item logging through `addFoods`
  (one save).
- **Writes are local-first and must work offline** (#126): everything goes
  through `setNutritionForDate`, which applies the change to the phone's
  copy of the day and saves with `setDoc` without waiting for the server
  (`localFirst`), one save per day at a time (`nutritionDayQueue`). Never
  go back to a server transaction or an awaited server round trip for a
  client save — that is what made logging feel slow. Don't add a
  nutrition write that only works online.
- **"Logged" means food logged** (`hasFoodLogged` in
  `src/lib/nutritionLog.js`), never "the day's doc exists" (water alone
  creates it). Coach adherence scores completed days (ending yesterday).
- **Search** uses `rankFoods` (`src/lib/foodSearch.js`): client's own
  foods first, plain foods before brands/supplements, typo fallback; the
  AFCD list stays a last resort. `matchesSearch` (search.js) remains the
  plain filter for exercises and the builders.
- **Nutrition Detail** (#327) shows exactly the cards' figures (`nutritionDetailRows`: same calories, rounding, left/over and colours) and the donut's centre is the day's logged calories, never a separate 4/4/9 total; split percentages add to 100 (`macroEnergySplit`). Frosted glass (`clientGlass`).
- **Calories consumed vs remaining** (#340, owner): Home's Nutrition card and the Nutrition tab show the SAME view, from `calorieHeadline` — consumed by default; Profile > Calories (Consumed / Remaining) switches both, saved per person on the phone (`clientCalorieView_<uid>`, `CalorieViewContext`). Never let one card show consumed and the other remaining. Keep `calorieView340.test.jsx` passing. Home's real card is `HomeNutritionCard` (ClientLook.jsx ring, `homeCalorieCentre`), not `NutritionSummaryCard`; over the target BOTH cards say how many over ("N over", red) in either view (#341). Keep `caloriesOverHome341.test.jsx` passing.
- **Over the calorie target** shows how much over, in red (`calorieStatus`),
  never "0 left"; macro bars use `targetBarColor` (red past 10% over,
  protein exempt) on both Home and the Nutrition tab (#114).
- **Swipe-to-delete rows (`SwipeableRow`, `ClientApp.jsx`)** hold
  tappable things (a logged food opens its editor, a saved meal's +).
  Rules from two real iPhone bugs (REGRESSION_TESTS.md #107, #109):
  never capture the pointer on pointerdown (it steals the tap's click);
  capture only once a sideways swipe starts, and wrap capture/release in
  try/catch (they can throw for iOS touch pointers); always end a swipe
  from window-level pointerup/pointercancel/touchend/touchcancel, not
  just the row's own events; decide delete-or-snap-back from the row's
  real position (`dragXRef`), never a value closed over by a render.
  jsdom can't show these — check with real touch events (CDP) and, when
  possible, on a real iPhone.
- **Barcode scanner reads QR and Data Matrix too** (#117): fresh meat
  increasingly has only a GS1 2D code. `parseScannedCode`
  (`src/lib/gs1.js`) runs first on every scan or typed code: a GS1
  Digital Link / element string becomes its product number (normalised
  to EAN-13 when it starts with 0) and goes through the normal lookup; a
  weighed pack (GTIN-14 starting 9) is entered once from the label and
  remembered, like scale labels; its net weight (AI 310n/320n) only sets
  the amount the food page opens at for that scan (`withPackWeight`),
  never the library food. A plain website QR shows a hint and keeps
  scanning; never strip a URL down to digits and look that up. Keep
  QR_CODE and DATA_MATRIX in `BARCODE_FORMATS`.
- **Scanned drinks are ml** (#331): a scan is liquid if ANY of its listing says so (`productLooksLiquid`: ml/L units, ml serving, per 100 ml panel, drinks/milk category), and a scanned food's name (incl. `MILK_PRODUCT_RE` milk brands like Pura) beats a saved `liquid: false`. Every scanned item offers ml even when it's a solid. Never decide liquid from the pack size alone.
- Train Solo has no nutrition logging; none of this touches `src/solo/`.
- **Ingredient library** (#330, `src/lib/ingredientLibrary.js`): 1,000 common ingredients spread into `FOOD_DATABASE` (`ing_F…` AFCD / `ing_usda_…` USDA SR Legacy), compact rows. Every figure from those tables; never add a food already in `FOOD_DATABASE`/`afcdFoods.js` (same name or same food), and keep `ingredientLibrary.test.js` passing (1,000, no duplicates, Atwater).
- **Meal Library data** (coach meals, `masterMeals`): the generated sets
  are `fitnessMealsAU.js` (420) and `instaMealsAU.js` (100), both synced by
  the Meal Library's SYNC AU MEAL LIBRARY button. Build new meals only
  from Food Library entries (macros = exact sum of the lines), say raw or
  cooked weight on meat/fish/rice/pasta/potato, and don't invent nutrition
  data for an ingredient the library lacks — add it with a sourced value
  or leave the dish out. Regenerate the Insta set with
  `node scripts/viteRun.mjs scripts/genInstaMealsAU.mjs`. Stock photos are
  free-licence Unsplash only, checked against the recipe (no visible
  ingredient the recipe doesn't have); no photo beats a misleading one.
- Cardio on a past day (#218, #284): Home's Log Cardio tile (every day) saves on the day shown at midday — or now if a future day is shown; no separate "Log a cardio session" row on Home.

## Deferred until the next App Store upload

Do these together when the user is ready to submit a new App Store build
(they asked for this to be remembered):

- **Switch Stripe to live mode** (Train Solo website purchases). DONE
  2026-10-22: live keys in GitHub secrets, functions redeployed, checkout
  confirmed creating cs_live_ sessions; the user did one real purchase +
  refund. Optional: roll the sandbox test key (test-mode only, low risk).
  Original steps: live `sk_live_` key → GitHub secret
  `STRIPE_SECRET_KEY`; live webhook to
  `https://us-central1-zach-mcivor-pt-app.cloudfunctions.net/soloStripeWebhook`
  (`checkout.session.completed`, `charge.refunded`) → `STRIPE_WEBHOOK_SECRET`;
  redeploy functions; one real purchase + refund to verify. Then rotate the
  sandbox test key (it was visible in a screenshot).
- Native iOS changes for the new build: status-bar strip that follows
  dark screens (the installed build may predate the apexTheme handler),
  App-Bound Domains so the service worker gives a full offline warm
  start, and the edge-to-edge login frame. The user chose the full-length
  photo/video for the official update (native side done in 1.0.2:
  remembered launch state, no bounce on those screens; verify on
  TestFlight): the web already asks for it on
  /login, /start and Train Solo's login/register/questionnaire/finish-setup
  screens (`edgeToEdge: true`); confirm it on the TestFlight build. The
  rubber-band bounce on those screens is stopped web-side
  (PinnedLoginBackdrop); if any bounce still shows on device, also stop
  the webview's bounce natively for those screens.
- Train Solo purchasing stays hidden inside the iOS app (Apple 3.1.1 —
  `src/solo/appShell.js`); buying happens on the website only — until
  1.0.4, which adds Apple In-App Purchase for the Plus / All Access
  subscriptions (see "Train Solo subscriptions" below). Even then, never a
  website price, link or mention inside the app.
- Update the iPhone screenshots in App Store Connect for the 1.0.2
  submission (the user asked for this to be remembered). PREPARED
  2026-10-26: 10 framed 1320x2868 images (start screen, 4 coached-client
  screens from the user's phone, 5 Train Solo screens captured in iOS-app
  mode); the user uploads them in App Store Connect. The current ones
  show only the coach console; new ones should cover the refreshed login,
  the coached client app and Train Solo, at the required 6.9" iPhone size
  (1320 x 2868 portrait). Screenshots must not show prices or buy buttons
  for Train Solo (3.1.1).

- **Apple Health vitals (#188)**: heart rate, HRV, blood pressure, blood
  oxygen, respiratory rate and VO2 max sync per day like steps/sleep
  (`HealthBridge.averagedReads`, `APPLE_HEALTH_FIELDS` with range checks)
  and show on all three Progress screens from ONE list
  (`ProgressWidgets` `HEALTH_METRICS_CONFIG`, cards only once there's data,
  `withHealthData`). Add a new Health measure there, not per screen. Needs
  the build after 2026-11-07 (new read types + permission text).
- **Apple Health (built and released in 1.0.3)**: native HealthKit bridge + web sync are on
  main (web side is hidden until a build with the native handler is
  installed). Needs the HealthKit capability ticked on the App ID
  `com.apexcoaching.platform` and a refreshed App Store provisioning
  profile in Codemagic before the build signs. Before submitting 1.0.3,
  add "Health" in App Store Connect → App Privacy (app functionality,
  linked to the user, not tracking).
- **Also in 1.0.3**: voice notes (microphone permission string), form-check
  videos linked to a set, and the lock-screen "Rest's up" alert
  (RestTimerBridge.swift). Before submitting, also add "Audio Data" (voice
  notes; app functionality, linked to the user, not tracking) in App
  Privacy if it isn't there.
- **Also in 1.0.3 (build after the first TestFlight one)**: opening with no
  signal falls back to the phone's saved copy of the site
  (ViewController.swift `.returnCacheDataDontLoad`), else a native
  "You're offline" screen; finishing a workout offline is kept on the phone
  and sent later (`src/lib/offlineWrite.js`). App-Bound Domains + the
  service worker remains the fuller offline option if the cache fallback
  proves patchy on device.
- **Order agreed** (changed again 2026-10-28, owner): 1.0.3 (build 94) was
  submitted and APPROVED by Apple on 2026-10-28; it is released first (Apple Health, voice notes, form checks, lock-screen
  rest alert, offline) once it passes TestFlight testing. The 1.0.4 branch
  (with its `ios/` changes and the RevenueCat `appl_` key) was MERGED to
  main on 2026-11-02, so main's `ios/` is now 1.0.4. Then 1.0.4 (Train Solo subscriptions + instant open) is the
  public launch; marketing starts with it. Then growing the catalogue to 10
  solid programs.
  All written up in `ROADMAP.txt`. The monetisation plan was APPROVED
  2026-10-28: Free (3 saved sessions) / Plus A$9.99 mo, A$79.99 yr /
  All Access A$24.99 mo, A$179.99 yr, 7-day trial on yearly (was 10; Apple only offers
  fixed lengths, owner chose 1 week on both stores 2026-11-02); a failed
  payment drops to Free with data kept; single-program sales CONTINUE
  after launch for Free and Plus members (owner, 2026-11-07, #186 — was
  "stop on launch day"); launch with 5 programs. BUILT 2026-10-28 and switched off;
  what's left is the owner's setup list in ROADMAP.txt step 2 (Apple,
  RevenueCat, Stripe, 5 programs), then 1.0.4 (needs the RevenueCat public
  key in ios/ApexCoach/PurchasesBridge.swift — in). Merged to main
  2026-11-02, which starts Codemagic's 1.0.4 build.
- **Instant open, native part — BUILT for 1.0.4 (2026-10-28)**
  (REGRESSION_TESTS.md #121): ViewController.swift opens the saved copy
  (`.returnCacheDataElseLoad`) once the site has loaded before, checks the
  live `/assets/index-<hash>.js` in the background and loads fresh on the
  NEXT launch when a release changed it (never reloads mid-session); a page
  process iOS killed in the background reloads instead of staying blank.
  index.html's stale-copy guard reloads once if a saved copy's code files
  are gone. Verify on TestFlight 1.0.4 (ROADMAP.txt step 2, item 19).

## Launch speed (web)

The user expects the app to open instantly (2026-10-28 TestFlight
feedback). Keep the cold-open path short:

- Nothing heavy on the launch path: the main bundle, `CoachShell`,
  `ClientApp` and what they import statically. Big libraries used by one
  action (the barcode scanner, video compression) load with `import()` when
  that action starts — see `loadScannerLib()` in
  `src/client/NutritionFeatures.jsx`. Check `npx vite build` chunk sizes
  after adding a dependency.
- The iPhone app opens the saved copy of the site, so a web release reaches
  App Store users on their NEXT open, not the current one. Keep index.html's
  stale-copy guard (`apexStaleCopyReload`) — without it an old saved copy
  whose code files are gone opens blank.
- `AppContext.jsx` keeps the signed-in profile on the phone
  (`PROFILE_CACHE_KEY`, uid-checked); `App.jsx` uses its role to start
  loading the right screen's code at startup, and `index.html` uses it to
  paint a coach's page dark. Don't add a new wait between sign-in and the
  first screen.
- Still wait for Firebase Auth before showing signed-in screens (no writes
  while signed out).
- **Train Solo launch path** (#165): the loading screen is
  `SoloLaunchScreen` (member's colour + APEX mark, `data-apex-loading`) —
  never a plain black/white div. A Train-Solo-only phone goes "/" →
  /solo/home without waiting for Coaching's check, and Train Solo's code
  starts downloading at startup. `soloAuth` is `initializeAuth` WITHOUT the
  popup/redirect helper (it made every launch wait on Google's iframe); add
  popup/redirect sign-in only with that cost in mind. Train Solo never
  statically imports `client/ClientApp.jsx` — screens that reuse it go in
  `src/solo/soloScreens.js` (`lazyScreen`, preloaded after Home). So do
  screens that are never the first on a normal open (questionnaire,
  consultation, program builder, recaps, first session, recovery — #182);
  the questionnaire is preloaded when Train Solo opens signed out. Measure
  before adding startup tricks: index.html modulepreload of Train Solo's
  chunks measured slower on a phone-speed connection (#182). The
  profile shows from the phone (`apexSoloProfile`, uid-checked); screens
  that would say "no programs" wait for `soloListsReady`. The Inter font
  stylesheet stays non-blocking (index.html). Train Solo keeps a hidden
  element in `#root` (the workout screen is a portal and the iPhone app's
  alive check counts `#root`'s children — 0 rebuilt the web view mid-workout).
- **The loading screen is never the last screen** (#356, owner: the white screen only force-quitting fixed): `SessionLoadingScreen` shows the recovery screen at once on a failed profile read (`sessionProblem`), else after `LOADING_STALL_MS` (15 s) — reloading ONCE by itself first only for a sign-in / account wait (`mayAutoReload`, `src/lib/loadingStall.js`), never for code still downloading, offline or a missing account. The recovery screen is never marked `data-apex-loading` (the iPhone app ignores loading screens). Every Firestore listener the first screen waits on needs an error handler. Keep `sessionStuck356.test.jsx` passing.
- Show "–" or nothing while data loads, never a "0" that jumps to the
  real number.
- Date maths takes the "today" it is given (`todayKey`), never the device clock behind its back (#210); tests that depend on the weekday pin the date (`vi.setSystemTime`).

## Train Solo subscriptions (Free / Plus / All Access)

Built 2026-10-28 (ROADMAP.txt step 2; REGRESSION_TESTS.md #120). Rules for
any Train Solo work from now on:

- Ask `canUse(feature, soloAccess)` (`src/solo/soloAccess.js`) before
  showing a paid feature, and open `useSoloPaywall().openPaywall({ tier,
  reason })` instead of a dead end. Add new paid features to
  `FEATURE_TIER` there, not as one-off checks.
- The tier comes only from `soloEntitlements/{uid}`, written only by the
  server (`functions/soloSubscriptions.js`) from Stripe and RevenueCat. The
  app never writes it and never grants access by itself. A cancellation,
  failed payment, expiry or refund is Free immediately (owner rule, #156).
- The member's plan opens from this phone's last confirmed copy
  (`apexSoloEntitlement` in SoloAppContext, #137), so a paying member is
  never treated as Free while it loads. Anything that opens the paywall by
  itself must wait for `soloEntitlementReady`.
- Paid content must stay gated on the server too (firestore.rules
  `hasAllAccess()`), not just hidden in the UI.
- Programs on the calendar come from `soloTrainingPrograms` (bought
  purchases + All Access enrolments + own built programs), looked up in
  `soloProgramsById` / `soloContentById` — not `soloPurchases` alone.
- A navigation's `openPurchaseId` (open this program's sheet on My
  Training) is acted on once per navigation and then cleared from the
  history entry (#153); never in an effect that re-runs on every program
  list change.
- **One program at a time, of any kind** (#140, `src/solo/currentProgram.js`):
  the profile's `currentProgramId` is the only program on the calendar and
  under "Your program"; the rest are Archived (`archivedPrograms`), history
  kept. Every start/resume/switch goes through `switchSoloProgram` and the
  `SwitchProgramSheet` (which says what moves to Archived); resuming keeps
  the week numbers (logs are keyed on them). Never add a second way to put
  a program on the calendar. An archived program's calendar is its history:
  only the sessions done before it was archived, never one "to do" (#169).
- **Train Solo's Delete account never deletes a coaching login** (#312): Train Solo and Coaching share one login per email. `deleteMySoloAccount` checks `users/{uid}` first (`soloLoginMayBeDeleted`); if Coaching uses the login, only Train Solo's data goes and the login stays. A failed check deletes nothing. Never call `deleteUser` from Train Solo without that check.
- **Deleting an archived program** (#168): swipe → Delete → confirm, through
  `removeSoloProgram` / `planRemoveProgram` only. Logged sessions are never
  deleted (Progress keeps them), only detached from the program. A bought
  program is never deleted (paid for): it's hidden (`hiddenPrograms`) until
  started again. Train Solo swipe rows use `SoloSwipeRow`, never ClientApp's.
- Nothing is gated until `settings/soloMonetisation.live` (coach console >
  Train Solo > Subscriptions) or the account is a test account; before
  that, Train Solo must behave exactly as it did.
- In the iPhone app, if the App Store returns no subscriptions the paywall
  shows why (REGRESSION_TESTS.md #124) and retries on the next open — never
  a silent disabled button, never a pointer to the website.
- **Cancelling keeps the plan until the end of the paid period** (owner
  decision 2026-11-07, #187 — REPLACES #156's "ends straight away"): a
  cancelled subscription (Stripe cancel at period end / a cancel date; Apple
  `unsubscribe_detected_at` / `willRenew: false`) stays paid up until its
  period ends (a Stripe cancel date ends it on that date), shown as
  "Won't renew · ends …", then Free. The server never ends a cancelled
  Stripe subscription early. Refund / failed payment / expiry still lock
  immediately; a plan is re-checked at the exact second its period ends
  (#154) and whenever the app comes back to the front.
- In the iPhone app the subscription is re-read from the server on every
  open (`syncSoloEntitlement`, #133), not only after the purchase reply —
  that reply can be lost if iOS drops the page under Apple's sheet.
- The iPhone purchase flow is one premium sequence (#136,
  `SoloPurchaseScreens.jsx`): Subscribe → solid full-screen "Opening the
  App Store" (painted before Apple's sheet opens) → Apple's sheet →
  reload → "Confirming your membership" → `SoloWelcomeScreen` ("Welcome
  to Plus."). Keep these solid, not glass (they sit under Apple's
  sheet), and never put a blank or black frame anywhere in that path.
  All three draw `instant` (no fade-in): a fade showed the page underneath
  between them (#164, #165).
- In the iPhone app the page reloads itself once Apple's purchase sheet
  answers and shows the outcome after the reload (#134): WebKit can leave
  the page undrawn but still tappable under the sheet. Don't go back to
  showing the result on the page that opened the sheet. The server
  unlocks from RevenueCat's `plus`/`all_access` entitlements OR an active
  `apex_solo_<plan>` subscription.
- **Managing a plan** (#211): Manage opens Apple's sheet in the app, else Apple's subscriptions page (`APPLE_SUBSCRIPTIONS_URL`). Never tell members a Settings path to follow.
- No free-trial wording for anyone who has or has had a plan, in the
  iPhone app too (#139): Apple's trial is for first-time subscribers in the
  group only, whatever the store's eligibility check returns.
- **Never sell a second subscription** (#158): in the iPhone app a website
  (Stripe) subscriber gets no Apple Subscribe button; on the website an
  Apple subscriber is sent to Apple (`checkoutDecision`). Every Stripe
  checkout goes through `priorCheckout`/`rememberCheckout`
  (`soloCheckoutSessions/{uid}`, server-only), so only the latest one can
  be paid — and a paid one blocks a new checkout only while its
  subscription is active/trialing and not cancelling (#185: after a cancel
  it said "already on this plan" for good). `soloStripeWebhook` returns 500 on a failure so Stripe retries;
  keep every handler safe to repeat.
- Plus features that write data are gated in firestore.rules too once live
  (`hasPlus()` + `soloGatesLive()`, e.g. creating a `soloCustomPrograms`
  doc) — never only in the app. Existing docs stay editable after a lapse.
- Free's 3 saved sessions are also enforced by `soloFreeSessionLimit`
  (#159, `functions/soloSessionLimit.js`): it keeps the 3 OLDEST, never
  "the newest to arrive" (offline syncs arrive together). Keep the number in
  step with `FREE_SAVED_SESSIONS` in soloAccess.js.
- On the website a Stripe subscriber changes plan (up, down, interval) in
  the membership sheet via the in-place change (#159); never a second
  checkout for someone already subscribed.
- The membership sheet re-reads the plan from the stores every time it opens
  and buying waits for that answer (#162) — never offer a plan to someone
  whose phone copy is merely behind.
- After an iPhone purchase the welcome is for the plan the server says is
  active; a lower one than bought is re-asked first, a higher one (Apple's
  pending downgrade) says when it switches (`pendingChangeNote`, #162).
- In the iPhone app a LOWER plan is never sold while a cancelled higher
  Apple plan is still in its paid period (`appleLapsingHigher`, #164): Apple
  would turn the higher one back on. "Opening the App Store" is
  `SoloPurchaseStage instant` (no fade): it's pictured before Apple's sheet.
- **Every Stripe return is a fresh page load; handle it once** (#181,
  `SoloPaywallProvider`): `?subscribed=<plan>&session_id=` → Confirming,
  `refreshSoloEntitlement({ checkoutSessionId })` at once (the server unlocks
  from that checkout before the webhook — `customerFromCheckout`, this
  account's completed subscription checkouts only) → welcome;
  `?subscribe=cancelled` → the membership sheet says nothing was charged
  (after `soloEntitlementReady`); the portal's `?soloTab=profile&billing=returned`
  → re-read at once, Profile says "Checking your membership…" (never the
  just-cancelled plan), 8 s cap. Strip the query with `replace` afterwards.
  Buttons that leave for Stripe (Subscribe, Pay, Manage) stay busy until
  the page has gone.
- **Train Solo's first frame is its own colour** (#181): index.html paints
  `soloThemeDark`'s colour on Train Solo pages before any script
  (`apex-solo-prepaint`); `SoloThemeProvider` removes it. Keep both, or
  every Stripe return / fresh iPhone web view flashes white.
- **Single program purchases** (#186, owner 2026-11-07): Free and Plus
  members can buy any catalogue program on the website for its own
  `priceCents` (Stripe one-off payment, `createSoloCheckoutSession`),
  before and after Go live; All Access members see every program
  "Included" and are never sold one (the server answers
  `includedWithAllAccess`). Ownership is a `soloPurchases/{uid}_{programId}`
  doc written ONLY by the server from a PAID Stripe checkout
  (`recordProgramPurchase`: once, never resetting an existing purchase's
  start date on a repeated/late webhook; a refunded one is restored by a
  new payment). Back from Stripe the program page shows "Confirming your
  purchase" and calls `confirmSoloProgramPurchase(session_id)` (the server
  fetches the session from Stripe, checks it's the caller's and paid), then
  "It's yours"; 15 s cap → "Payment received… no need to pay again";
  `?checkout=cancelled` → "You haven't been charged". A bought program is
  the member's for good, whatever their plan (purchases win over All Access
  enrolments, never locked). Only a FULL refund marks it refunded
  (`chargeFullyRefunded`, #214): Stripe sends `charge.refunded` for partial
  refunds too. Never the website's price inside the iPhone
  app (3.1.1).
- **Single programs in the iPhone app** (#191): an App Store
  non-consumable per program, product id `apex_solo_program_<programId>`
  (created by the owner in App Store Connect). The app asks Apple for
  prices (`loadProgramPrices` → bridge `programPrices`) and shows Apple's
  price + Buy only for programs that have a product; none otherwise. Buy
  uses the membership's sequence ("Opening the App Store" → Apple's sheet →
  native cover → fresh page, outcome `{ kind: "program", programId }`) →
  "Confirming your purchase" → the program's page "It's yours" once the
  server has written `soloPurchases` from RevenueCat's `non_subscriptions`
  (`recordApplePrograms`, run by every `syncApple`: open, Restore,
  RevenueCat webhook). Only ever ADDS purchases — never revokes one missing
  from RevenueCat's answer (an Apple refund is marked by hand). A new
  program needs its own App Store product before it shows a price in the app.
- **1.0.4 was APPROVED by Apple** (owner, confirmed 2026-11-17).
- **App Review sign-in is a clean Train Solo account** (apexreview@outlook.com: Free, no purchases), never the coach account or one that owns programs: Apple couldn't find the IAPs otherwise (2026-11-11). Keep it on Free.
- **App Store description must link the Terms of Use (EULA)** and the privacy policy (Apple rejected 1.0.4 on 2026-11-09 without it): Apple's standard EULA https://www.apple.com/legal/internet-services/itunes/dev/stdeula/ and /legal/privacy-policy. Keep both in every version's description.
- Prices: website ones in `PLANS` (soloAccess.js and soloSubscriptions.js —
  keep both in step); in the iPhone app always Apple's own prices from the
  store.

## Cloud Functions runtime

- Functions run on Node.js 22 (`functions/package.json` engines + the
  deploy workflow). Google decommissioned Node 20 on 2026-10-30 and
  deploys were refused until this was raised (REGRESSION_TESTS.md #123).
  Keep both in step when the runtime moves again.

## iOS builds (Codemagic)

- ViewController checks the page is still drawn every time the app becomes
  active (`checkPageAlive`, #132) and reloads a blank one — iOS can drop
  the page under Apple's purchase sheet without telling us. Keep it.
- During Apple's purchase sheet the page is covered by a still picture of
  itself that takes all taps (`coverPageForPurchase`, #135), removed once
  the page has reloaded after the sheet. WebKit can leave the page undrawn
  but tappable there, which `checkPageAlive`'s DOM check can't see. Keep
  the cover; any new native sheet over the webview may need the same.

- iOS can leave the page undrawn (white, content all there) after Apple's
  sheet or any return to the app (#153, #154). The native app asks for a
  drawn frame (`pageDrawsFrame`); none → re-attach the web view; still none
  → `rebuildWebView` (a brand-new web view, same configuration). After
  Apple's sheet the cover comes off only on a drawn frame. Never go back to
  a content-only check or removing the cover on a timer alone. Anything
  that must survive a rebuilt web view goes in localStorage, not
  sessionStorage (the purchase result does, until the flow finishes).

- **After Apple's purchase sheet, always a brand-new web view** (#161):
  a solid native "Confirming your membership" screen goes up at once; the
  new web view opens the page they were on (`currentSitePage`), never the
  front page; the screen comes off only when the page shows a real screen
  (`pageDrawsFrame(appReady: true)` — loading placeholders carry
  `data-apex-loading`). Don't go back to reloading/re-attaching the same
  web view: its "drawn" answer can't be trusted after the sheet.
- The screen check uses a picture of what's really on screen
  (`screenPicture`/`drawHierarchy`, calibrated once per launch), not
  WebKit's own snapshot, which can look fine over a white screen (#163).
  After a purchase the cover never comes off onto white: retries, then a
  native Continue button. The fresh web view waits for the app to be active.
- **Apple's sheets freeze WebKit's drawing; only "back to the front"
  unfreezes it** (#166). `wakeWebKit()` posts the window scene's
  "will enter foreground" notification, nudges the web view's height by
  1 pt and back, and asks the page to repaint — before any "is it drawn?"
  decision after Apple's sheets, as the purchase cover comes off (and
  0.5 s / 1.5 s later), and before re-attaching on return. **Never post a
  fake "entered background" / "resign active"** (#173): all of UIKit hears
  it and the whole app, native cover included, froze black after a
  purchase until the member left and came back. Every native sheet over the page (the
  purchase sheet AND Manage Subscriptions) is covered first and recovered
  after; Manage Subscriptions reopens Train Solo Home (`freshPageURL`).
- **Wait for Apple's sheet to be really gone** (#175, #177): the fresh
  page is made only once the app is active AND no presented controller is
  on screen (`whenAppActive`: nil, windowless or being dismissed counts as
  gone — iOS can leave Apple's dismissed controller presented after a
  cancel). The 15 s Continue fallback is armed the moment the sheet
  closes, never behind any wait: "One moment" must never stay up for good.
- **Purchase hand-back, #183**: the screen check is confirmed right before
  Apple's sheet (`calibrateBeforeSheet`, on the drawn "Opening the App
  Store"); never rely on WebKit's own picture or the page's "drawn" answer
  alone to take the cover off. Apple's answer reaches the fresh page natively
  (`pendingOutcomeJSON` → `outcomeScript` WKUserScript at document start,
  once per purchase, removed with the cover), never only through the frozen
  old page. After uncovering the page is checked at 1.2 / 3 / 6 s (twice
  recovered at most, then Continue). The 15 s Continue limit
  (`armContinueFallback`) is armed on EVERY wait under the purchase screen
  (sheet closed, Continue, a check putting it back): never a wait without
  it. Apple's answer is also kept on the phone for 10 min
  (`apexPendingPurchaseOutcome`) so a force-quit still gets the welcome.
  Every step goes in `PurchaseTrace` (Profile → Purchase log on test
  accounts); add a trace line to any new step. Server: an Apple entitlement
  is never below its product's tier, highest tier checked first.
- **After the purchase cover comes off, keep looking** (#192): the screen is
  checked until 20 s (the server confirms up to ~10 s later, then "It's
  yours" / the welcome replace "Confirming") and on every screen change in
  the minute after a purchase (`lastUncoverAt`, `checkShownAfterPurchase`).
  Plain loading frames must carry `data-apex-loading` so they're never
  taken for a white page.
- The phone's purchase log is copied to `soloUsers/{uid}.purchaseTrace`
  (#193, `purchaseTraceUpload.js`): read it from there (sign in as the test
  account) before changing the purchase hand-back again.
- "/" opens Train Solo for a member signed in only to Train Solo
  (`apexSoloSignedIn`, App.jsx RootRedirect, #161).
- Every return to the app also checks what's really on screen (#162,
  `checkPageVisible` / `pageLooksBlank`): a real screen that's one flat
  colour is unpainted → re-attach → new web view on the same page. Keep
  loading placeholders marked `data-apex-loading` (they may be plain).
- The iOS app is a WKWebView on the live web app, so web-only changes reach
  App Store users without a build or review — from 1.0.4 on, on their next
  open after Vercel deploys (instant open uses the saved copy first). Only
  native changes (`ios/`) need a new build + TestFlight + App Review.
- `codemagic.yaml` builds iOS only when `ios/` or `codemagic.yaml` change
  (Android: `android/`). Builds are triggered by Codemagic's GitHub webhook;
  until 2026-10-26 that webhook was missing, so no build ever ran on its
  own — builds 1–17 were all started by hand. If a TestFlight build is
  expected and missing, check Codemagic → app → Webhooks → Recent
  deliveries before assuming a failed build.
- **Check the iOS build after every `ios/` merge** (#361: every build failed from 2026-12-03 unnoticed, so native fixes never shipped): GitHub's "iOS compile check" proves the Swift compiles; Codemagic's check exit code names a failure (`ios/ci/signing-failure-code.sh`: 70 certificate, 80–89 which profile and why, 71 profile, 72 Swift, 73 packages, 74 SDK / platform, 65 other). Never tell the owner a native fix is on TestFlight before Codemagic's check is green. Profiles must be in `~/Library/Developer/Xcode/UserData/Provisioning Profiles` (newer Xcode reads only there): the signing step copies them; keep it.
- Codemagic's ▶ on an old build row rebuilds that old commit; a build of
  the latest code is "Start new build" → branch `main`.

## A workout in progress survives reloads (#274)

- **A client is NEVER taken out of a workout** (#276, owner): only Complete or Discard ends one. While one is in progress, every Start / Resume / Continue (Home, Training, Calendar, previews, coach links) goes through `reopenWorkoutInProgress` and reopens THAT workout, never a fresh or different one. Home's and Training's today card show the workout in progress, whatever day it was for. A saved workout that's open or has a set entered is never dropped on a reload (`isPersistedSessionStale`), whatever day. Keep `sessionNeverLost276.test.jsx` passing. "In progress" means at least one set entered (`hasEnteredSet`, #301): a workout opened and cancelled with nothing in it is cleared and never takes over Home's card. Another day's workout with sets is labelled "Workout in progress", never "Today's workout". Keep `sessionGhost301.test.jsx` passing.

- The coached client's open workout lives on the phone (`clientActiveSession_<uid>`) and reopens after any reload. Whether a saved one is still current is decided ONLY by the day it was started (`startedOn`, `isPersistedSessionStale`), never by the workout's scheduled date: Program-tab workouts have no date, and catch-up sessions are for an earlier day. Any new way to start a workout must stamp `sessionStartedOnRef`. A snapshot saved in the last 6 hours (`savedAt`) is always kept, so a workout running past midnight survives (#275).
- A new release never reloads the app by itself while a workout is open (`workoutInProgress` in `swUpdateCheck.js`: a coached session or a Train Solo draft). Keep both keys in step if they're renamed.
- **Going to another app and back never reloads** (#328, owner): a new release is NEVER applied because the app was hidden (`swUpdateCheck.js`). It's used on the next fresh open, from the banner's Refresh, or on coming back after `LONG_AWAY_MS` (8 h) with no workout open. Never add a reload on hide/visible. Every client save stays local-first (`localFirst`, #126) — workout sets live on the phone, Finish saves offline.

## Speed: local-first saves in the coached client app (#126)

- A client action never waits for the server. Wrap client saves in
  `localFirst()` (`src/lib/offlineWrite.js`): it returns once Firestore's
  on-phone cache has the write ("saved", or "queued" offline) and reports
  a later server refusal through `onLocalWriteFailed` (ClientApp shows a
  red toast). Where a function is shared with the coach console, opt in
  from the client call site (`updateWorkoutLogEntries(..., { localFirst:
  true })`, `NutritionTargetsCard saveLocalFirst`) and leave the coach's
  waiting behaviour alone.
- Keep coach-only code out of the client app's static imports: the
  Nutrition Goal editor is `src/coach/NutritionTargetsCard.jsx` (never
  import it from `CoachClientDetail`), `WorkoutEditor` is `React.lazy` in
  ClientApp. Check `npx vite build` chunk sizes after touching imports.
- Empty client lists use the shared `EMPTY_LIST`, not `|| []`, so memos
  and effects don't recompute on every render.
- The logo shows this phone's last confirmed answer immediately
  (`appLogo.js`); only a first-ever open waits for the server.

## Apple Watch logging (#189)

- The Watch app (`ios/ApexWatch/`) never holds the workout: the phone's
  `WorkoutSession` does. Every change goes to the Watch through
  `src/lib/watchBridge.js` → `WatchBridge.swift`; every Watch action comes
  back as an `apexWatch` event applied exactly like a tap (same PR check,
  live session, rest notification). Never add a second save path from the
  Watch.
- Watch actions are kept natively until the page acks them and can arrive
  twice; the page drops repeats by id (`alreadyApplied`). Keep new actions
  safe to repeat and acked.
- Built only when Codemagic's `APEX_WATCH` is "true" (`ios/project-watch.yml`
  includes project.yml); keep its version in step with project.yml.
- **Apple Health workout on the Watch** (#262, `WorkoutSessionManager.swift`):
  it follows the phone's workout only — starts when one arrives (the phone
  also opens the Watch app via `startWatchApp`), saved after Finish, thrown
  away after Discard (`clearWatchWorkout(reason)`), 4 h cap, under a minute
  never saved. Shows elapsed time + heart rate only, never calories. It
  never touches the APEX log. The Watch App ID needs HealthKit.
- **Leaving a workout on the phone** (#309): Cancel with sets entered asks Save for later / Discard workout (two taps) / Keep going; Save for later also sends the Watch home. Never a Cancel that silently leaves a workout running.
- **Same exercise order as the phone** (#308): the Watch gets `sectionedExercises(exercisesForSession)` flattened — whatever order the workout screen renders. Never send `exercisesForSession` in its raw order.
- **Sections and rest on the Watch** (#310): WARM-UP / MAIN SESSION / COOL-DOWN headings (only with more than one section); a set logged on the Watch opens the full-screen rest ring (+15s / SKIP). The Watch's +15s goes through the rest bar's own `addRest15`.
- **Watch look and home** (#307): frosted glass over the blurred gym photo (`Glass.swift`: `glassRow`, `glassBox`, `glassScreen`, `GlassButtonStyle`; pre-blurred `Backdrop` asset, no Material on watchOS 8). Home = heart rate + resting (the Watch's own Health data), today + this week from the phone (`watchHome.js`, only after `dbReady`, never in View as Client). END WORKOUT = Complete / Save for later / Cancel (asks first), run through the workout screen's own handlers (`WATCH_END_ACTIONS`), never a second save path.
- **Weights from the Watch are rounded** (#306): the Crown gives 49.9963 for 50; the Watch snaps to 0.25 kg and `applyWatchSet` to 2 decimals. Never store a raw Crown value.
- **Runs on watchOS 8** (Series 3, #305): deployment target 8.0; never use watchOS 9-only APIs (`NavigationStack`, `navigationDestination`, `NavigationLink(value:)`, `WKApplicationDelegate`) — `watchOS8_305.test.js` checks.
- Ships in 1.0.5 (builds now 1.0.6, #361): `APEX_WATCH` is "true" since 2026-11-17 (#261) and
  project.yml / project-watch.yml are 1.0.5. Signing needs the Watch App ID
  + App Store profile in Codemagic (ROADMAP.txt item W). The iPhone side
  (WatchBridge.swift) is in every build.

## Coach console on iPhone, iPad and Mac (#190)

- Breakpoints: phone (< md) top bar + bottom tab bar; iPad (md–xl,
  768–1279px) a labelled icon rail; laptop/desktop (xl+) the full sidebar.
  Clients: cards below lg, table from lg. Check new coach screens at
  390, 820, 1180 and 1440 wide.
- Full-height coach screens use `coach-full-height` (dvh) or `h-full` of a
  fixed parent, never `h-screen`/`100vh` (it runs under Safari's bars).
  Bars and content keep the safe-area insets.
- The tab fade is opacity-only with no fill-mode: a transform or a filled
  animation on the tab wrapper would trap the full-screen overlays inside it.

## Coach client pages: Jarvis mode (#208)

- **Every client tab** (#209) follows this: action buttons are `GLASS_BLUE`, selected toggles white.
- **Whole coach console** (#212): `CoachShell` provides `CoachGlass` + `CardSurfaceContext`=`GLASS` over `JARVIS_BACKDROP`, so every page is glass. It is more black than blue: blue is a border or glow accent, never a fill. New coach pages use `DarkPage`/`DarkPanel` and get this for free.
- **Client page is portalled** (#217): `CoachClientDetail` renders into `document.body` (createPortal) so it covers the console's bars on iPhone; full-screen coach overlays must do the same. The console tab bar's bottom inset is `TAB_BAR_BOTTOM`.
- **Glass shell**: the client page (`CoachClientDetail`) is a glass HUD. It uses the `JARVIS_BACKDROP` page, and `CoachGlass` makes every `DarkPanel` inside it glass. Use `GlassButton` / `GLASS` / `GLASS_BLUE` (darkUI.jsx) for its buttons, never solid white or solid blue blocks. No yellow or orange, and no colour emoji: lucide line icons only.
- **Training tab has no "Needs you" or "Performance Timeline"** (#267, owner): removed; don't bring them back. It opens on the header, the plateau alert, then **Weekly Coach Review**, whose every figure comes from `weeklyCoachReview` (`src/coach/weeklyCoachReview.js`) over ONE window — the last 7 full days ending yesterday (shown as dates on the card): scheduled sessions done (a late finish counts only for its `scheduledDate`, cardio never fills a strength session), kg lifted vs the 7 days before, PRs, habits only on the days each was live, food-logged days. Don't mix windows on that card again.
- **Workout notes** (#215) are private until the coach taps Send to client (or Save & send), which posts a normal chat message. "Sent" is read from the chat, never stored on the note, and is for the exact text sent: an edited note can be sent again (#246).
- **Coach pop-ups over dark content** (#214) are `BottomSheet dark surface={SHEET_GLASS}`: super-transparent dark glass. Never put white-text glass content in a light sheet: it reads white on white.
- **Library > Programs** (#213): it opens on program cards (`ProgramCardsGrid`), black glass with a glassy white `ApexMarkSvg` and no photos, with level filters and search. A card opens the program detail full width, with "All programs" to go back. Never go back to the cramped list + detail frame.
- **Nutrition tab matches Training** (#266, owner): it opens with `NutritionCommandHeader` (same build as `TrainingCommandHeader`: "NAME · NUTRITION", the target, EDIT TARGETS / MEAL GUIDE), and every box on it is a `DarkPanel` inside the page gutter — never a square full-bleed box (`-mx-4`) or a solid card with blue lines.
- **Progress photos on the coach's client Progress tab** (#324, owner): All / Front / Side / Back filter above the grid; a photo opens `ProgressPhotoViewer` (portalled, full screen): next / previous (arrows or swipe), Front / Side / Back tag saved on the photo's own optional `pose` field (`setProgressPhotoPose`), and Compare: Before / After (older left), side by side or a drag Slider, each side with its own filmstrip, starting from the earliest photo of the same pose (`defaultComparison`), with big DAYS APART / KG CHANGE figures from the client's own weigh-ins only (`comparisonFigures`, `src/lib/progressPhotos.js`; days are CALENDAR days between the two local dates, never a rounded time gap, #329). **Premium look** (#325, owner: the first version "looks cheap"): the photo's own colours blurred behind it, glass segmented controls with one sliding lit pill, the date as a large figure on the photo, a filmstrip — never plain chip rows or small grey text.
- **Coached client adds photos as Front / Side / Back** (#325, owner): Progress Photos (`PhotosSection poses` → `PoseProgressSection`, `src/client/PosePhotos.jsx`) opens on three tiles "Add Front" / "Add Side" / "Add Back" (latest photo of that pose, else the pose outline). Each opens the full-screen guide (`PosePhotoGuide`): the pose outline in a framed viewfinder (head / feet lines), four numbered steps and the "every time" conditions (`POSE_GUIDE`, `PHOTO_CONDITIONS` — same wording each time so photos line up), date, Take Photo (camera) / Choose from Library; the pose is saved on the photo (`addProgressPhoto(..., pose)`), then the next pose not done opens. Below: "Your change" — first vs latest per pose with DAYS / KG from their own weigh-ins (`firstAndLatest`), and all photos. Train Solo's `PhotosSection` (no `poses`) is unchanged.
- **One way to add progress photos** (#326, owner: clients got confused): the Log Body Stats sheet (`BodyStatsCheckInSheet`) uses the SAME `PoseSlots` — Add Front / Add Side / Add Back, the same `PosePhotoGuide` (`hideDate`: the sheet's date is used) — and each photo is saved with its pose (`[{ file, pose }]` → `handleAddPhoto`). Any new place a client adds progress photos uses these parts, never its own picker or wording.
- **Calendar tab** (#224, #267, owner): no "Recent Training Load" card and no month adherence card, for any client; it opens on the calendar. Don't bring either back.
- **Calendar tiles**: workouts are chips (done = solid blue, planned = outlined), habits one line of dots, nutrition one kcal line, with a filter. Bulk delete keeps the full per-item list.
- **Calendar on phones: Month / Week / Day, opening on Week** (#317, owner's approved reference): below `md` only (`useIsPhone`, 767px) — iPad and desktop keep the month grid unchanged. `CalendarWeekView.jsx` stacks the seven days (Mon–Sun): workout card(s) with Completed (time) / Planned / Missed, the day's assigned habits with ticks, cardio minutes; empty day = Add Session (opens Schedule Workout on that date); then the week's totals (workouts done / scheduled TRAINING only — `isTrainingSession`, #269/#318 — habits done / due up to today, cardio sessions + minutes) and "Switch to Month View". Every figure comes from CalendarPanel's own `itemsForDate` via `calendarWeek.js` — never a second data path; taps open the same DayDetailSheet / schedule sheets. Month on a phone is the existing grid (drag, filter, bulk delete) with the switch above it.

## Login area look (#207)

- **Order**: signed-out visitors see the first page (`/start`): a glowing see-through APEX mark, "Train solo. Train smarter." with a faded echo, page dots and a ring arrow. Then the chooser (`/start?step=choose`, `START_CHOOSER`), then the log-in screens.
- **Back links**: every log-in screen's Back goes to the chooser, and Coaching's `/login` has one too. Every log-in frame's top padding is `calc(2rem + env(safe-area-inset-top))` (#233), never `pt-safe` alone: Back would sit under the clock.
- **Shared parts**: use `LitLogo`, `GlowLogo` and `EchoHeading` from `src/components/LoginHero.jsx`. Never put a CSS drop-shadow on the mark PNG: it draws a box.
- **Chooser** (#208): `LitLogo crisp` (glow from blurred copies, no reflection) and frosted-glass buttons (`GLASS`/`GLASS_STRONG`). Logo PNGs must have no faint near-transparent pixels (they show as a box).
- **Clean mark** (#209, #210): no radial halo and no CSS blur on the mark. The login area draws it as a vector, `ApexMarkSvg` (LoginHero.jsx), with a tight SVG glow (owner's pick, mock-up B); never a stretched PNG there. Log-in screens use `LitLogo crisp`. The login background is 103% tall, top-pinned and clipped so an upload's bottom edge never shows.
- **Styling only**: buttons and fields are unchanged. The coach's login background still shows when one is set.

## Coach video feedback (#219)

- **Nothing leaves the coach's device before Publish Feedback.** Recording,
  editing, the overview and the rendered file live only in IndexedDB
  (`src/lib/videoFeedback/localStore.js`, keyed `coachUid::clientId`).
  `publish.js` is the only code that uploads (finished MP4 + thumbnail to
  `coachVideoFeedback/{clientId}/`), then writes `videoFeedback/{id}`, then
  notifies (`/api/notify` kind `videoFeedback`). Never upload raw takes or
  write a client-visible doc while recording/editing; keep each publish step
  saved to the draft so a retry never re-renders, re-uploads or re-notifies.
- **The recording belongs to the workspace, never a panel** (`useCameraRecorder`
  at `VideoFeedbackWorkspace`'s root): switching, collapsing or resizing the
  client panels must never stop or restart the camera/recorder.
- Recording format: MP4 on Safari/iPhone, WebM elsewhere (Chrome's MP4
  recorder ignores 1 s slices, so a crash would lose the take). Rendering:
  WebCodecs via `mediabunny`, real-time MediaRecorder fallback. Keep all of
  it lazy (workspace chunk, client `VideoFeedbackClient.jsx` on Check-ins).
- **Glass, full width** (#220, owner): workspace, Write, Publish and the
  client's film page are frosted glass over the blurred gym photo
  (`CARD_GLASS` in `WeeklyScorecard.jsx`), 8px gutters, never white boxes
  or centred narrow columns. The overview is `VideoFeedbackSummary`
  (`onDarkStage` on coach glass, the client's own light/dark on theirs).
- **The panel opens on "This week"** (`weekScorecard`, last 7 completed
  days, own data only, "–" not 0): sessions %, nutrition adherence (same
  score as the client page's card, `adherenceWindows`), protein days, steps,
  weight/kcal/sleep/kg lifted, day-by-day grid, best and stagnant lifts.
- **The "Check-in" tab is the check-in the video answers**: changes since
  the previous response of the same form via `checkinChanges` (one shared
  function for coach and client); worse ratings are the key changes. A
  rating's direction is the form question's `higherIsWorse` (Library →
  Forms), else guessed from its wording.
- A client may change only `viewedAt` (firestore.rules); videos are
  readable only by that client and the coach (storage.rules).
- **Publish speed** (#221): the upload is the slow part. Keep the finished
  film near `videoBitrateFor` (~100 MB for 5 min at 1080p), record at
  5 Mbps, re-encode an untouched take only when it saves ≥30%
  (`wholeTakePlan`), upload the thumbnail alongside the video (kept on the
  draft across retries), and show MB + time left (`uploadStatusText`).
- A new video answers the client's NEWEST check-in only while it has no
  video (`checkInToAnswer`); never auto-link an older one.
- The coach's client Check-ins tab runs page width (#222); no `max-w-*`
  column on coach client tabs that leaves the right side empty.
- **Talking points** (#223, `talkingPoints.js`): the This week tab (and
  Write) opens with points from a scan of the week, every figure from the
  client's data; the coach edits/removes/adds, Rescan keeps their changes.
  Coach-only, on the draft (`project.talkingPoints`), never published.
- **Hit / missed colours** (#223, owner): in the workspace a missed session
  or a logged day that missed calories/protein is a red dot (not logged =
  "–"); the Nutrition tab shows kcal, P, C, F per day green (hit) / red
  (missed). Carbs and fat hit within 15% (`MACRO_TOLERANCE`).

## Coached client weekly review (#240)

- Sunday 6pm Sydney push `clientWeeklyReview` (switch `notificationPrefs.weeklyReview`); one a week. A push tap only opens the app, so the new review opens by itself once (Sunday 6pm–Tuesday, seen on the phone), never in View as Client.
- Numbers come from `coachedWeekReview` (`src/lib/weeklyReview.js`) on top of `weekScorecard` (#220): keep one source so the review and the coach's video-feedback panel agree. Nothing is stored; past weeks are worked out from the logs.
- `src/client/WeeklyReview.jsx` (lazy) is the page: frosted glass over the blurred gym photo in the client's own light/dark (light = see-through white glass over the gym photo INVERTED on white — brightening the dark photo always reads grey; small hero type, tight spacing, #241/#242), ending with "Log this week's check-in" / "Skip for now" only when a check-in is due. "Weekly reviews" is the last section of the client's Progress and of the coach's client Progress tab (read-only, `coachView`).

## Reignition workout (#311)

- After 5 days with no training (`INACTIVITY_DAYS`), `inactivityWod` (functions/index.js) puts a Reignition workout on today's calendar, built only from the client's own current program (`buildInactivityWod`), never over a session already there. **No chat message and no push** (owner): don't add one back.

## Coach activity notifications (#215)

- Workout / progress photo / weigh-in pushes to the coach come from server triggers (`functions/coachActivityNotify.js`), never from client-app code; switches are `notificationPrefs.workouts` / `progressPhotos` / `weighIns`. No RPE in them.

## Bottom sheets and the keyboard (#138)

- `BottomSheet` continues its own surface (and backdrop) below the visible
  area, because the iPhone keyboard has see-through margins. Keep it, and
  don't give a sheet's search `autoFocus`: let the list show first.

## Welcome message (#162)

- The automatic welcome is sent by the server once ever
  (`api/client-activated.js` `sendWelcomeOnce`, id `welcome_<uid>`,
  `create()`), never from the client's session (rules refuse from:"coach").
  The coach's "Send welcome message now" always asks first and says if it
  was already sent; welcome messages carry `kind: "welcome"`.

## Messaging composers (#127)

- Every chat's message box is `MessageComposerInput`
  (`src/components/MessageComposerInput.jsx`): grows to ~6 lines, Return
  is a new line on phones (send button sends), Enter sends only with a
  real keyboard. Don't put a one-line `<input>` with Enter-to-send back.
- The coach ↔ client chat look lives in `src/components/Chat.jsx`
  (`ChatBubble`, `ChatDayDivider`, `chatRows` grouping, `ChatComposer`
  with a single + for attachments): own messages MEASURE_BLUE, theirs
  charcoal / white with a hairline (#128). Use it for any new chat view
  rather than restyling bubbles per screen.
- Message reactions (#130): `reactions: { coach?, client? }` on the
  message, set via `reactToMessage`; firestore.rules lets a client change
  only `reactions.client` in their own thread. Keep any new message field
  a client can write equally narrow.
  The message LIST (not just the bubble) carries `NO_TEXT_SELECT`, or iOS
  turns the hold into Copy / Look Up / Translate (#131).
- **Coach Messages on the iPhone** (#319, owner): Send keeps the message box focused (`ChatComposer keepFocus` — pointerdown/mousedown preventDefault), so the keyboard never drops between messages; dragging the messages down puts the keyboard away; the box grows to 220px (`inputMaxHeight`) for paragraphs; a photo/video with no text is a thin-framed bubble (`ChatBubble media`, `isMediaOnly`); on the Messages tab the composer adds no home-bar space (`aboveTabBar`) and the page reserves the tab bar's real height (53px + `TAB_BAR_BOTTOM`), never 4rem + the full inset. The full-screen thread (from a client page) keeps its own safe-area padding.
- **Client chat matches** (#320, owner): the client's MessagesSheet uses the same `keepFocus`, `inputMaxHeight={220}`, drag-down-to-dismiss and `isMediaOnly` thin frames (`isMediaOnly` lives in Chat.jsx). `BottomSheet`'s pinned header is `z-10` with its own layer (`translateZ(0)`): an iPhone `<video>` or reaction badge scrolled under it painted on top. Keep both for every sheet.
- **Chats stay on the newest message** (#321, owner): both chats scroll their own container with `useStickToBottom` (Chat.jsx) — never `scrollIntoView` (in the client's sheet it put the newest messages under the pinned message box, so a send looked like a jump back to older ones). It re-pins on a send, a new message, a keyboard open/close and ANY row changing size (#359: `ResizeObserver` on every row — a video's real shape or a late photo grew the list and left the chat part-way up; keep `chatPinned359.test.jsx` passing) only if the reader was at the bottom; Send always brings them down; the client chat opens at the newest. The client's message bar drops its home-bar padding while typing (no gap above the keyboard).
- **The client's chat is a full-screen page, Instagram-style** (#322, owner: "it's an app"), never a bottom sheet: `MessagesSheet` renders a fixed page over the visible area (`useVisibleViewport` — sits on the keyboard in Safari; the iPhone app shrinks its web view). **In the iPhone app it is pinned with CSS only (top 0, bottom 0), never from visualViewport numbers; in Safari an impossible reading falls back to the full page** (#357, `src/client/chatViewport.js`: a reading taken while iOS's photo library was up moved the chat off screen over its white backing — the white screen when sending a video; keep `chatViewport357.test.jsx` passing), header with Back + the coach's name under the status bar, the list (`overscroll-contain`, so dragging never shows white past it) and the message bar right at the bottom: home-bar inset less 14px (min 8px), 8px while typing. The coach's full-screen thread uses the same bottom padding. Under it, an underlay in the chat's colour runs 100vh past the bottom (`client-chat-underlay`, #323): the iPhone keyboard has see-through margins and the page behind showed through. Swipe down closes it (#323): from the header (with its grab bar) or from the messages when they're at the top, the page follows the finger, past 110px (`SWIPE_CLOSE_PX`) it closes, else springs back; never while typing (that drag puts the keyboard away).
- The coach console hides its mobile tab bar while a text field has focus
  (`useTextEntryFocused`, `src/lib/textEntryFocus.js`); screens that
  reserve space for the bar (Messages) drop it while typing too.

## Never a blank screen, never a chat glitch (owner, 2026-12-09 — standing rule)

The owner's bar: open the chat smoothly, send a video quickly, no blank screen anywhere — a simple process. Every change that touches the iPhone app shell, the page, chat or uploads must keep ALL of these true:

- **Never a `transform` / `filter` / `perspective` / `will-change: transform` / `contain: paint` on `<html>` or `<body>`** (#373, the ROOT CAUSE of the second-video blank screen; #351 before it): it makes them the frame for every `position: fixed` screen and the full-screen chat is pushed off the screen. `wakeWebKit` only clears one; `setupRootTransformGuard` (main.jsx) removes any within 60 ms. Keep `rootTransform373.test.js` passing.
- **A blank page always heals by itself.** Any screen that is one flat colour (white OR black — dark mode's blank is black, #370) twice in a row, with no `data-apex-loading`, sheet or purchase up, is woken, re-attached and, if still blank, replaced by a fresh web view on the same page (#364, #370). Never add a condition that leaves a blank page in place (#369 kept it blank for a whole upload).
- **Replacing the page never loses anything.** Every unfinished upload, including a clip the phone is still shrinking, is kept on the phone and picked up by a fresh page (#365, #370 `resync`). A new upload path must survive a page replace before it ships.
- **The page never holds a whole video** (#363), the chat never holds a loaded video player (#372: picture + play, one player at a time, only after a tap) and nothing heavy loads mid-action (#350).
- **Every sheet over the page wakes WebKit when it closes** (#353, #358, #362), including any new native picker.
- **A chat opens on its newest message with nothing moving** (#371): media in fixed boxes (`ChatImage` / `ChatVideo`), pinned before the first paint, no element that sizes itself after loading. A new kind of chat attachment gets a fixed box too.
- **Proof before shipping**: run the full suite (owner: 5 times for chat / upload / blank-screen work), open the chat in an emulated iPhone and record every frame for 3 s — the list's height and its distance from the bottom must never change (#371) — and never call a native fix shipped before Codemagic's check is green (#361).

## Chat videos (#129)

- **One upload manager for every chat attachment** (#354, owner: "better than Trainerize"): coach and client chat videos, photos, PDFs, voice notes and form-check videos all go through `chatUploads` (`src/lib/uploads/chatUploads.js` → `uploadManager.js`); never await an upload in a screen's own state again. Life of a job: preparing (`prepareMessageAttachment` in storage.js — the same checks, compression / fast start, paths and metadata as before) → saved on the phone (`uploadStore.js`, IndexedDB: the file + the job) → queued → uploading (2 at a time) → sending (the message is written with a FIXED id + date, `up_<jobId>`, through `sendMessage`'s `extra.id`/`extra.date`, so a repeat rewrites the same message — never a duplicate) → done (removed from the phone). Offline = "waiting" until `online`; drops / 5xx / stalls retry with back-off from what the server has; only refusals that can't succeed (rules, quota, too big) or 8 failures with no progress end in "failed", which keeps the file for Retry. Nothing leaves the list except by being sent or the person cancelling. Restored at sign-in (`AppContext` attaches it, lazily, after sign-in — never on the launch path), only for that account.
- **Resumable across reloads** (#354, `src/lib/uploads/resumableUpload.js`): speaks the SDK's own Firebase Storage resumable protocol (same host, headers, metadata body, download token URL) but keeps the session URL, and after any break ASKS the server how many bytes it has ("query") and continues from there; a gone session starts a new one at the same path. An unexpected protocol answer falls back to the SDK's `uploadBytesResumable` for that page load. Coach video feedback (`uploadFeedbackVideo`) uses `resumableUploadToPath` with the session kept in localStorage (`apexResumable:<path>`), so a retried Publish carries on. Keep `resumableUpload354.test.js`, `uploadManager354.test.js`, `videoUploadBackground354.test.js` and `coach/videoUploadUi354.test.jsx` passing.
- **Speed and the white page after picking videos** (#355, owner: "barely moving"): prepare ONE file at a time and start its upload the moment it's ready — never wait for the phone (IndexedDB) copy, which is written in the background, one at a time. ONE video uploads at a time (MAX_CONCURRENT 2 only lets a photo / voice note go alongside). Chunks 8 MB → 64 MB. Never a live `<video>` in an upload bubble. Chat screens subscribe to the upload COUNT (`useThreadUploadCount`) and render `ThreadUploadQueue` (it subscribes itself); other screens read uploads through `useUploadSelect` with a string / number — never `useUploadJobs` on a big screen (every progress tick re-rendered the chat / workout).
- **No jumps when a chat opens** (#371, owner: "NO GLITCHES in chat when opening at all"): every chat photo / video is `ChatImage` / `ChatVideo` — a box whose shape is fixed on its first frame (`attachment.aspect` saved at send from the upload preview → this phone's `apexChatMediaAspects` → 3:4) and never resized while the chat is open; loading only saves the shape for next time. Fixed widths (240 media-only / 220), the upload bubble 240 with the same clamp. `useStickToBottom` pins in a layout effect, before the first paint. Never a bare `<img>` / `<video>` in a chat bubble. Keep `chatNoJump371.test.jsx` passing.
- **Chat videos are a picture until tapped** (#372, replaces #356's near-screen players; owner: every video after the first gave a blank screen): `ChatVideo` shows the message's first frame (`attachment.poster`: the phone's thumbnail, or for a browser pick `videoPosterFrom` via the manager's `makePoster`, saved at send) or a black tile, with a play button; a `<video>` exists only after a tap, played inside the tap, and only ONE at a time (`apex-chat-video-play`). A player left in the thread while the phone shrank the next clip ran the video memory out and WebKit stopped drawing. Never put a loaded `<video>` back in a chat list. Keep `chatVideoTap372.test.jsx` passing. (#356's other parts still hold: compression skips clips already near the target bitrate, `worthCompressing`; upload speed is ~98% of the connection.)
- **Time in the background is never a stall** (#354): every stall watchdog (`uploadToPath`, `resumableUploadToPath`, the manager's `tick`) pauses while the page is hidden or offline and restarts on return (`stallClockPaused`); iOS freezes timers, and the first tick back used to cancel a healthy upload.
- **Upload UI** (#354, `src/components/UploadQueue.jsx`): each upload is the sender's own bubble at the end of the thread — preview at once (object URL, revoked when done), plain status ("Preparing video…", "42% · 3.1 MB of 7.4 MB · 1.2 MB/s · 12s left" — speed / time left only once measurable, "No connection — it'll carry on by itself", "Paused at 40%", "Uploaded — sending…"), Pause / Resume, Cancel (asks first, two taps), Retry. The composer is never blocked by an upload; video and photo pickers take several files. Form checks show the same status under the exercise, with Retry.
- **Chat files are private to that client and the coach** (#354, storage.rules): `messageVideos` / `messageImages` / `messageDocs` / `messageAudio` reads were open to every signed-in account (Train Solo members included). Download URLs carry their own token, so playback is unaffected. Deleting a client also deletes `messageAudio` and `coachVideoFeedback` files (`purgeClientData`). storage.rules deploy from CI on main (`.github/workflows/deploy-storage-rules.yml`), after `storageRules354.rules.test.js` / `storageRules219` pass in the emulators.

- **Cloud storage refusing uploads is never "Storage is full"** (#345): `storage/quota-exceeded` means the APEX Firebase project (billing / Blaze plan) refused the upload, never the person's phone. Show `STORAGE_REFUSED_MESSAGE` ("on our side … not your phone") and tell the coach once per open via `reportStorageRefused` (errorLogs → Client-Side Errors). Firebase Storage and Cloud Functions both need the project on Blaze; keep billing linked. Keep `storageRefused345.test.js` passing.

- **Loads in the middle of an action never reload the app** (#350, the real cause of the white page after picking a video): the iPhone app runs a saved copy whose code files vanish with each release, and index.html's stale-copy guard reloads on a missing file. Anything loaded on demand during an action (the video compressor, `loadMediabunny`) goes through `optionalImport` (`src/lib/optionalImport.js`), which the guard skips; the caller carries on without it (a video is sent as it is). Lazy SCREENS still reload. Keep `videoStaleReload350.test.js` passing.
- **The iPhone app wakes WebKit when the photo / file picker closes** (#353, owner: "fix it permanently"): `ViewController.dismiss(animated:completion:)` → `wakeAfterSheet` → `wakeWebKit` (now / 0.5 s / 1.5 s), skipped during purchases — wake only, never a reload or new web view (an upload may be running). **However the library closes** (#358): every sheet presented from ViewController (`present` override) is watched until `presentedViewController` is gone, then `wakeAfterSheet` — a swiped-down library never calls `dismiss`. The page itself is never nudged on file picks (#351: no `transform` on `<html>`, no `repaintAfterPicker.js`). Keep `pickerWake353.test.js` passing.
- **Chat videos in the iPhone app are picked and shrunk natively** (#360, owner: "ours must be like [Trainerize]"): the video button in the client chat, coach chat and form checks calls `pickVideosNatively` (`src/lib/uploads/nativeMedia.js`) → `ios/ApexCoach/MediaBridge.swift` (`apexMedia`): Apple's PHPicker presented / dismissed through ViewController (so WebKit is woken), the clip shrunk on the phone (AVAssetExportSession 960x540 MP4, fast start; the original if that fails or isn't smaller), thumbnail first, then the file in 768 KB pieces, one clip at a time. The bubble shows at once (`enqueuePending` → `providePending` in the upload manager), then the normal upload. Only builds without the bridge (and browsers) use the `<input type="file">`. Never route iPhone-app chat videos back through WebKit's file input. Keep `nativeMedia360.test.js` passing.
- **Upload bubble look** (#362, owner: "cheap and messy"): the media itself (first frame / photo) with a white progress ring, one quiet status line (`bubbleStatus`), a small Pause link; never file names, MB counts or speeds in the bubble. Native clips are re-encoded to 720p H.264 at 1.6 Mbps + 64 kbps AAC (`MediaBridge.transcode`, #367: ~12 MB a minute, WhatsApp-HD-like — bytes are the upload time; keep `videoSize367.test.js` passing). `ViewController.dismiss` wakes WebKit only when a sheet was really presented, once per close (#362: waking on every dismiss made the app jumpy).
- **The phone uploads its own videos; the page never holds the clip** (#363, the white screen came back): MediaBridge keeps the prepared file and sends `ready`; the upload manager holds `nativeFileRef` (no bytes, no object URL; kept on the phone as that small reference so a reload still sends it — #365, never `ephemeral`); `runNativeUpload` starts / queries the Firebase resumable session from the page and the phone sends the file with URLSession (`upload` / `stopUpload` / `release` actions). Never hand a whole clip to the page again. Keep `nativeUpload363.test.js` passing.
- **A white page never stays** (#364): ViewController's white-screen watch checks the real screen every 1.5 s; one flat colour twice — white OR black, a dark-mode blank is black (#370), never white only (no loading screen, sheet or purchase) → wake + re-attach, still white → fresh web view on the same page (max once per 30 s). **Never replace the page under an upload** (#369): `checkPageAlive`, `checkPageVisible` and the watch replace the page only through `replacePageUnlessUploading()` — while `MediaBridge.busy` (native clips preparing / uploading / unsent, or the page's own unfinished uploads, `pageUploads` from chatUploads) a page that still answers JavaScript gets one more wake and 1.5 s, then is replaced if still blank (#370 — never blank for a whole upload). **A fresh page picks the video up again** (#370): a picked clip's job is kept on the phone at once (`enqueuePending({ nativeId })`); `chatUploads` sends `resync` after restoring, and MediaBridge answers `known` + replays each clip's last word (`settle`: ready / streamed / failed); old-page upload requests are stopped. Every new native clip event that ends a clip goes through `settle`. Keep `pageKept369.test.js` and `pageReplaced370.test.js` passing. Keep it; loading placeholders must carry `data-apex-loading`. Keep `whiteWatch364.test.js` passing.
- **Page process ended by iOS → brand-new web view** (#366): `webViewWebContentProcessDidTerminate` rebuilds the web view on the last page shown (`lastGoodURL`), never reloads the dead one (it could stay white). Keep `processEnd366.test.js` passing.
- **Upload while shrinking** (#368): the page gives the phone each picked clip's resumable start at pick time (`nativeStreamParams` — MUST be the same path / metadata `prepareMessageAttachment` gives the job); MediaBridge writes fragmented MP4 (index first, length patched in) and `StreamUploader` uploads pieces while encoding; `streamed` → the message, no second upload. Any failure falls back to the normal native upload. Keep `streamWhileShrinking368.test.js` passing.
- **iPhone video uploads are quick and low-memory** (#352, owner: "quick smooth uploads … same process as Trainerize"; replaces #348's "as before #346/#347"): on iOS (`iosPreparesVideos`) a library clip is sent as iOS prepared it — never re-encoded again in the page (only one still over 200MB is shrunk). Fast start moves only the index, by reference (`fastStartByReference`, `src/lib/mp4FastStart.js`: reads headers + moov, patches `stco`/`co64`, new File from slices) — never re-package or hold a whole clip in memory (that ran the web view out of memory on the second upload: white page). Keep `mp4FastStart352.test.js` passing.
- `uploadMessageVideo` must leave every clip "fast start" (index before the
  video data): compressed clips via `fastStart: "in-memory"`, others via
  `ensureFastStart` (by reference, #352). Keep the immutable `cacheControl` on video uploads and
  `preload="metadata"` on chat `<video>` players.

## Exercise muscles (#149)

- An exercise's Primary / Secondary Muscles come from its movement
  (`src/lib/exerciseMuscles.js`), stored as the 14 labels only (Chest …
  Upper Back, Lower Back). The coach console corrects differing exercises
  on open; a coach's own edit is `musclesSource: "manual"` and kept. Add
  new movements to `MOVEMENT_RULES` (most specific first) and re-run the
  library check in `exerciseMuscles.test.js`; never free-text muscle names
  in code.
  Audited exercise by exercise (#217): flies have no triceps, rear-delt work
  before chest flies, never match on "grip" alone.

## Data listeners (`src/lib/AppContext.jsx`)

- **`db` shapes (#167)**: `db.messages`, `workoutLogs`, `nutritionLogs`,
  `workoutComments`, `progressPhotos`, `savedMeals`, `habits` and
  `clientPhases` are grouped by client (`{ [clientId]: [...] }`), never
  lists. Read one client's with `db.messages?.[client.id] || []`. A test
  that mocks `useApp()` must build `db` in that same shape: a flat list in
  a mock hid a crash of every client page in the coach console (#167).
- **The coach console and coached client app are off-limits to Train Solo
  work.** A change there (only when the task is about them) gets a test
  that renders the real component with real-shaped data, and the coach's
  client page is opened in a browser before it ships.

- **Swap in View as Client** (#231): full-screen picker, then "Swap in training phase" / "This session only"; phase swaps go through `planPhaseSwap` (phase days + its scheduled days from this day on, never logs). Real clients keep the old sheet.
- **Back from View as Client** (#247): returns to the client page/tab (or list) it started from via `startViewAsClient(..., returnTo)` → `peekViewAsReturn` in CoachShell; never a fresh Overview. CoachShell preloads ClientApp when idle.
- **View as Client survives a reload** (#230): kept on the phone (`VIEW_AS_KEY`, coach uid-checked), cleared by `stopViewAsClient` / logout. Never hold it only in React state.

- **Remove client archives, never deletes at once** (#313, owner): an activated client gets `archivedAt` + `accessPaused`, leaves every coach list (`db.users` excludes them for the coach) and shows in Clients → Archived (`db.archivedClients`) with Restore (`restoreClient`) and Delete now (`deleteClientNow`). The server's `purgeArchivedClients` deletes them for good after 30 days (`functions/clientArchive.js`, `purgeClientData`). Never bring back an immediate delete behind Remove client.
- **No client is archived or deleted without the coach TYPING it** (#315, owner — a client was removed from the coach's iPhone with ⋮ → Remove client → Confirm, three taps): every Remove client (client page sidebar and ⋮, Clients row) is a sheet that needs the client's full name (`nameConfirmed`, `src/lib/clientRemoval.js`); bulk needs REMOVE (`bulkConfirmed`); Delete (archived only) needs DELETE typed (#344, below). `removeClient(id, typed, { via })` / `deleteClientNow(id, typed)` in AppContext REFUSE without it, so no new button can skip it. Archiving records `archivedBy` / `archivedVia` / `archivedDevice` (shown on the Archived row). An activated client is deleted ONLY on the server: `deleteArchivedClient` (archived + DELETE or the name typed, `deleteNowRefusal`) or the 30-day purge; the app never deletes their records itself, `deleteClientAuthAccount` only clears an orphaned login (refuses while `users/{uid}` exists), and firestore.rules refuse deleting a `role: "client"` users doc from any app. Never add a destructive client action that's only taps (no two-tap or timed Confirm). **Deleting an ARCHIVED client is simple** (#344, owner: "must be simple"): Archived → Delete → type DELETE (any case; the full name also works, curly quotes ignored) → Delete for good — `deleteConfirmed` in the app, `deleteNowRefusal` on the server, kept in step. A live client still must be archived first; refusals reject with a reason shown to the coach, never a silent no-op. Firestore PITR (7 days) and the daily backup (98 days) are on; keep them on.

- Subscribe a collection only for the roles firestore.rules lets read
  it. A refused listener isn't harmless: `subscribeWithRetry` retries it
  forever (backing off to every 16s) on every phone with the app open.
  Coach-only collections (e.g. `soloProgramContent`) go in the
  `role === "coach"` branch (#116,
  `AppContext.coachOnlyListeners.test.jsx`).

## Working style

- Every change that ships (a fix or a feature) updates
  `REGRESSION_TESTS.md` (a numbered entry: problem/change, fix, the
  regression tests and proof they fail without the fix, date) and
  `CLAUDE.md` wherever it changes how that part of the app must be built
  — in the same commit, without being asked (the user asked for this to
  be remembered).

- **Reply format: AT3 aviation format — EVERY reply, every conversation,
  no exceptions** (owner, 2026-11-07; restated 2026-11-08 after replies
  drifted long): answer first, in the first line; short, simple,
  practical; plain English; no introductions, recaps or filler; bullets
  for steps; one clear recommendation; no repeating; no unnecessary
  questions; background only if asked. Hard limit: 3–6 sentences (or
  that many bullets). Applies to quick questions, progress updates and
  end-of-task reports alike.

- When the user says "figure it out," that's a directive to solve the
  problem myself, not to hand it back. Come back with a finished result —
  not a list of obstacles, not a request for a decision that isn't
  actually required. If part of a task is genuinely blocked, solve
  everything that isn't blocked, then report the outcome, not the blocker.

## QA Engineer / Bug Auditor protocol

When the user says "run a bug check" / "run a bug audit" / similar — or a
scheduled weekly audit fires — act as APEX's dedicated QA Engineer and Bug
Auditor and immediately perform the full audit below. Don't wait to be
told where to look.

**Ground rules**: do not redesign the app, do not change the existing
architecture unless truly necessary to fix a confirmed bug, do not add
features, do not remove existing functionality, preserve the current
structure/navigation/branding/core UX. Prioritize stability over visual
changes. Never assume something works because the code reads correctly —
verify. If a bug is confirmed, fix it rather than just reporting it,
unless the fix requires a major architectural decision — then describe
the options instead of picking one. Before fixing, understand the
surrounding functionality well enough that the fix doesn't break something
else (regression check is part of the process, not an afterthought).

Priority order when trade-offs come up: data integrity > correct
functionality > stability > performance > UX consistency > visual polish.

### Audit process (in order)

1. Inspect the current application structure.
2. Identify all major user flows (coach and client).
3. Inspect relevant source code for each flow.
4. Trace data/state through each flow.
5. Test edge cases.
6. Verify calculations by hand rather than trusting the existing function.
7. Look for regressions a fix could introduce.
8. Fix confirmed bugs where appropriate.
9. Re-check the affected functionality after each fix.
10. Do a final regression pass before reporting.

### What to check

**Functionality** — navigation, buttons, forms, modals, tabs, dropdowns,
search, filters, sorting, add/edit/delete, save/cancel, drag and drop,
client creation/editing, workout creation, exercise selection,
program/session creation, nutrition, calories/macros, client data, coach
data, progress tracking, performance metrics, AI functionality
(Fuel IQ/Macro Match), notifications, settings, auth/session state, any
integrations. Specifically: buttons that do nothing or the wrong thing,
data that doesn't save or disappears on navigation, wrong calculations,
wrong state updates, duplicate records, broken loading/empty states, bad
error handling, components that behave differently depending on how
they're reached.

**Edge cases** — empty fields, huge numbers, zero/negative values, missing
client info, brand-new users with no data, clients with lots of data,
duplicate exercises/clients, empty workouts/nutrition plans, very long
names/text, rapid clicking, refreshing mid-flow, navigating away before
saving, repeatedly opening/closing modals, editing the same record
multiple times, deleting something then trying to access it, browser
back/forward.

**Calculations** — calories, macros (protein/carbs/fat), remaining
calories/macros, bodyweight change, progress percentages, strength/PR
calculations, workout volume, consistency metrics, any AI-generated
nutrition numbers (including Fuel IQ suggestions and Macro Match combos —
their `contents` must still sum exactly to the parent total). Verify by
hand, don't trust the function just because it looks right.

**Data/state** — correctness across page navigation, refresh, edit,
create, delete, switching clients, switching coach/client view, multiple
open components, returning to a previous page. Watch for stale state,
race conditions, wrong state references, and data leaking between
clients (this matters a lot given the multi-tenant direction the
platform is headed — see the migration plan if one exists).

**UI/UX bugs** (not redesign) — cut-off text, overlapping elements,
broken responsive layouts, inaccessible buttons, spacing broken by a bug
(not just a style preference), modals overflowing the screen, mobile
layout failures, dark/light mode inconsistencies, missing loading/error
states, unclear disabled states, components behaving differently across
screens. Only report genuinely functional/usability problems, not
"I'd have designed this differently."

**Code** — runtime errors, undefined variables, missing/incorrect
imports (the Fuel IQ `CLIENT_DARK_BG` incident — used but never imported,
crashed the whole Nutrition tab in production — is exactly the class of
bug this step exists to catch going forward), incorrect conditionals,
state management problems, memory leaks, infinite loops, unhandled
promises/async errors, missing error handling, race conditions, duplicate
logic, dead code that could cause problems. `npm run build` passing does
NOT mean there's no undefined-reference bug — it's a transform, not a
full type/scope check — so also skim the diff for anything used but not
imported/declared, and prefer actually exercising the changed screen
(dev server + browser, or at minimum tracing the render path by hand)
over trusting a clean build.

### Severity

- 🔴 **CRITICAL** — crash, data loss, security issue, a major feature
  completely unusable.
- 🟠 **HIGH** — an important feature is broken or produces wrong results.
- 🟡 **MEDIUM** — works, but behaves incorrectly in certain situations.
- 🟢 **LOW** — minor functional/UI issue, limited impact.

Don't classify something as a bug just because it would've been designed
differently.

### Report format (every audit ends with this)

```
BUGS FOUND
Severity | Location | Problem | Cause | Fix

POSSIBLE ISSUES
(things needing further testing/clarification — never presented as confirmed bugs)

FIXES MADE
(exactly what changed)

REGRESSION CHECK
(which existing features were re-tested after the fix, and how)

FINAL STATUS
✅ NO CONFIRMED BUGS  /  ⚠️ BUGS FOUND AND FIXED  /  🔴 CRITICAL BUGS REMAIN
```

Only list confirmed bugs in the BUGS FOUND table — speculation goes under
POSSIBLE ISSUES instead. Never make unrelated improvements while doing a
bug-fixing pass — a fix should look like a fix, not a refactor. APEX
should get more stable with every audit, not accumulate unrelated churn.
