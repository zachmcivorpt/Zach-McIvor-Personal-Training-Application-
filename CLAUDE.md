# APEX — Train Solo

## Product status

APEX is a **live, published app on the Apple App Store**
(https://apps.apple.com/app/id6810194114) — not just an installable PWA.
The product is **Train Solo** (self-guided training, `src/solo/`), plus a
separate owner-only admin console (`/admin`) for its programs. Coaching
(coach console + coached client app, invite / activation emails) is
permanently discontinued (#375). Don't describe install as browser-only
"add to home screen".

## Coach and client apps discontinued; admin console (#375, owner 2026-12-13)

- **Train Solo is the product.** The coached client app and the coach console are permanently discontinued: no route reaches them (`/coach`, `/app`, `/activate` → start screen, or Train Solo on a member's phone; `/login` → Train Solo's sign-in). Never bring a coach or client screen, route, listener, Cloud Function or rule back.
- **Coach / client sections were deleted from this file with their code (#375 stage 2).** The one left marked "REMOVED (#375)" (Apple Watch) describes native code still in `ios/` until the owner schedules a native build; don't follow it for new work.
- **Admin console** (`src/admin/`, at a SECRET address only — #376): the owner's own login for creating, editing, organising and publishing Train Solo programs (Programs, Categories, Branding, Subscriptions) and the exercise library Train Solo reads. It signs in on the default Firebase app (`auth`), never `soloAuth`; only `users/{uid}.role` === `ADMIN_ROLE` (the owner's existing account, value "coach"; set only server-side) gets in, anyone else is signed straight back out, and firestore.rules refuse its writes for anyone else. Lazy-loaded; no Train Solo screen links to it; never import `src/admin` from `src/solo`. Black / White glass (#377, below). No duplicate-exercise remover (it could delete exercises programs and members' own sessions use). Keep `adminAccess375.test.jsx` passing.
- **The admin address is secret** (#376, owner: "shouldn't be available for users to see"): never `/admin` (that is an ordinary unknown page → start screen). Only its SHA-256 is in the code (`ADMIN_PATH_HASH`, `src/admin/adminPath.js`); App.jsx's catch-all (`UnknownPath`) hashes a one-segment lowercase path and opens AdminApp only on a match. Never write the address itself into the repo, a test, a commit or the docs (`adminPath376.test.js` scans `src/`); the owner keeps it. Sign-in and the console share that one URL (no `/login` sub-route), the page sets `noindex` and its own iPhone strip (Black or White, #377). This only hides the door — the role check and the rules are the lock; keep both.
- **Admin look and program studio** (#377, owner: "futuristic glass morphism, black and white options, easier to design programs"): every colour on the new admin screens comes from `adminTheme.js` (`ADMIN_THEMES.dark` / `.light`, `useAdminTheme`, `glass(t)`), never a bare hex; parts in `AdminUI.jsx`. The choice is per device (`apexAdminTheme`) and sets `html.admin-dark` / `html.admin-light` only while the console is open. Sidebar (Overview, Programs, Categories, Exercises, Branding, Subscriptions; phone: top bar + pills). Programs are a card grid → the studio (`ProgramStudio.jsx`): Details → Structure (timeline, phases, workout tiles; WorkoutEditor for the workout itself) → Cover → Publish, with a live summary and the readiness checklist (`programReadiness.js` — the same publish rules as before: a workout, a price, a live category; a recovery add-on needs only a workout). Publishing with something missing jumps to that step. Duplicated phases / workouts always get fresh ids (day ids key members' logs). The older screens (Categories, Exercises, Branding, Subscriptions, their sheets) are drawn for black and turned light on White by `index.css` (`.admin-legacy` + their portals, invert with photos turned back); the white WorkoutEditor (`data-admin-editor`) is turned dark on Black the same way. Admin "⋯" menus are drawn on `<body>` (`Menu`, AdminUI.jsx): inside a glass card they were painted under the next card (#377b). Each legacy sheet is recoloured to match the page (dark sheet on White, light sheet on Black; backdrop kept). Keep `programStudio377.test.jsx`, `programReadiness377.test.js`, `adminOverview377.test.jsx`, `adminButtons377.test.jsx` passing.
- **Never touch Train Solo to change coaching or admin code.** `client/ClientApp.jsx` and `lib/AppContext.jsx` stay only for the parts Train Solo imports (exercise / progress sheets; `programPhases`, `estimate1RM`, `getPreviousSets`, `getBestEverStats`). Shared files (`components/`, `lib/`, `theme.js`, `index.html`, `index.css`) are edited only where provably not on Train Solo's path.
- **Removal status (2026-12-14)**: DONE. Stage 1 (routing + admin) and stage 2 (owner-approved): the coach / client code is deleted; `client/ClientApp.jsx` and `lib/AppContext.jsx` keep only what Train Solo / admin import (pruned by declaration-level reachability). `functions/index.js` exports only Train Solo's 17 functions; `api/` and `api-lib/` are gone; firestore.rules / storage.rules keep only Train Solo, admin (`isAdmin()`, same "coach" role check) and the shared library — `users/` is read-only from apps; Coaching collections and chat / video storage have no rule (closed). Firestore and Storage DATA was not deleted. Merging to main deletes the removed Cloud Functions from Firebase (`--force` deploy) and deploys the rules.
- **Push tokens**: only Train Solo's (`soloUsers/{uid}.fcmTokens`); `nativeBridge.js` no longer saves a token to `users/`.
- **Start screen chooser** (#378, owner 2026-12-14): the "Coaching" button is gone; the chooser is Train Solo (→ sign-up) and Log in (→ Train Solo's sign-in). Never add a Coaching button back.
- **Open owner decisions**: the Apple Watch app (`ios/ApexWatch/`, coached-only) stays until the owner schedules a native build.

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
- Codemagic's ▶ on an old build row rebuilds that old commit; a build of
  the latest code is "Start new build" → branch `main`.
- **Check the iOS build after every `ios/` merge** (#361: every build failed from 2026-12-03 unnoticed, so native fixes never shipped): GitHub's "iOS compile check" proves the Swift compiles; Codemagic's check exit code names a failure (`ios/ci/signing-failure-code.sh`). Never tell the owner a native fix is on TestFlight before Codemagic's check is green. Profiles must be in `~/Library/Developer/Xcode/UserData/Provisioning Profiles` (the signing step copies them); keep it. Xcode pinned to 26.6; builds are 1.0.6.

## Apple Watch logging (#189)

> **REMOVED (#375)** — coach / client code, no longer routed. Not a rule for new work.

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

## Login area look (#207)

- **Order**: signed-out visitors see the first page (`/start`): a glowing see-through APEX mark, "Train solo. Train smarter." with a faded echo, page dots and a ring arrow. Then the chooser (`/start?step=choose`, `START_CHOOSER`), then the log-in screens.
- **Back links**: every log-in screen's Back goes to the chooser, and Coaching's `/login` has one too. Every log-in frame's top padding is `calc(2rem + env(safe-area-inset-top))` (#233), never `pt-safe` alone: Back would sit under the clock.
- **Shared parts**: use `LitLogo`, `GlowLogo` and `EchoHeading` from `src/components/LoginHero.jsx`. Never put a CSS drop-shadow on the mark PNG: it draws a box.
- **Chooser** (#208): `LitLogo crisp` (glow from blurred copies, no reflection) and frosted-glass buttons (`GLASS`/`GLASS_STRONG`). Logo PNGs must have no faint near-transparent pixels (they show as a box).
- **Clean mark** (#209, #210): no radial halo and no CSS blur on the mark. The login area draws it as a vector, `ApexMarkSvg` (LoginHero.jsx), with a tight SVG glow (owner's pick, mock-up B); never a stretched PNG there. Log-in screens use `LitLogo crisp`. The login background is 103% tall and 103% wide (centred, `max-w-none`: images are otherwise capped at 100% wide), top-pinned and clipped, so an upload's edge lines never show (#209 bottom, #379 sides — the owner's upload has a light line down its left edge that showed as a white strip on iPad).
- **Styling only**: buttons and fields are unchanged. The coach's login background still shows when one is set.

## App updates never interrupt a workout (#274, #328)

- A new release never reloads the app by itself while a workout is open (`workoutInProgress` in `swUpdateCheck.js`: Train Solo's draft; the old coached-session key is still checked, harmlessly).
- **Going to another app and back never reloads** (#328, owner): a new release is NEVER applied because the app was hidden (`swUpdateCheck.js`). It's used on the next fresh open, from the banner's Refresh, or on coming back after `LONG_AWAY_MS` (8 h) with no workout open. Never add a reload on hide/visible.

## Bottom sheets and the keyboard (#138)

- `BottomSheet` continues its own surface (and backdrop) below the visible
  area, because the iPhone keyboard has see-through margins. Keep it, and
  don't give a sheet's search `autoFocus`: let the list show first.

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
