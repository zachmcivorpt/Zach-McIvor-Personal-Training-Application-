// Regression coverage for firestore.rules — runs against the real Firestore
// Emulator (not the production database) so it exercises the actual
// AUTH -> FIRESTORE RULE -> READ/WRITE chain, not just a UI mock.
//
// Requires the emulator to be running: `npm run test:rules` starts it via
// `firebase emulators:exec`, which sets FIRESTORE_EMULATOR_HOST for this
// process. Running the plain `npm test` without the emulator skips this
// whole file (it has no network access to fall back to) rather than
// failing every other test suite that doesn't need it.
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { assertFails, assertSucceeds, initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from "firebase/firestore";

const emulatorRunning = !!process.env.FIRESTORE_EMULATOR_HOST;
const [EMULATOR_HOST, EMULATOR_PORT] = (process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8080").split(":");

const COACH_UID = "coach-1";
const CLIENT_A = "client-a";
const CLIENT_B = "client-b";

describe.skipIf(!emulatorRunning)("firestore.rules", () => {
  let testEnv;

  async function seedUsers() {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, "users", COACH_UID), { id: COACH_UID, role: "coach" });
      await setDoc(doc(db, "users", CLIENT_A), { id: CLIENT_A, role: "client" });
      await setDoc(doc(db, "users", CLIENT_B), { id: CLIENT_B, role: "client" });
    });
  }

  beforeAll(async () => {
    testEnv = await initializeTestEnvironment({
      projectId: "demo-apex-rules-test",
      firestore: {
        rules: readFileSync("firestore.rules", "utf8"),
        host: EMULATOR_HOST,
        port: Number(EMULATOR_PORT),
      },
    });
    await seedUsers();
  });

  afterEach(async () => {
    await testEnv.clearFirestore();
    await seedUsers();
  });

  afterAll(async () => {
    await testEnv.cleanup();
  });

  function dbAs(uid) {
    return uid ? testEnv.authenticatedContext(uid).firestore() : testEnv.unauthenticatedContext().firestore();

  }
  // --- #375: Coaching is gone; the owner's /admin account (users/{uid}.role
  // "coach", set server-side only) is the only writer of Train Solo's
  // catalogue, branding and exercise library. users/ is read-only from apps.
  describe("admin and users (#375)", () => {
    it("only the admin writes the catalogue, branding and exercise library", async () => {
      const admin = dbAs(COACH_UID);
      const member = dbAs(CLIENT_A);
      for (const [col, id] of [["soloPrograms", "p1"], ["soloProgramCategories", "c1"], ["soloProgramContent", "p1"], ["exercises", "e1"], ["settings", "soloBranding"], ["settings", "appDesign"]]) {
        await assertSucceeds(setDoc(doc(admin, col, id), { name: "x" }));
        await assertFails(setDoc(doc(member, col, id), { name: "y" }));
      }
    });

    it("nobody can make themselves admin or edit a users doc from an app", async () => {
      await assertFails(setDoc(doc(dbAs("new-uid"), "users", "new-uid"), { role: "coach" }));
      await assertFails(updateDoc(doc(dbAs(CLIENT_A), "users", CLIENT_A), { role: "coach" }));
      await assertFails(updateDoc(doc(dbAs(CLIENT_A), "users", CLIENT_A), { name: "x" }));
      await assertFails(deleteDoc(doc(dbAs(COACH_UID), "users", CLIENT_A)));
    });

    it("a signed-in account reads only its own users doc (Train Solo's delete check); the admin reads any", async () => {
      await assertSucceeds(getDoc(doc(dbAs(CLIENT_A), "users", CLIENT_A)));
      await assertFails(getDoc(doc(dbAs(CLIENT_A), "users", CLIENT_B)));
      await assertSucceeds(getDoc(doc(dbAs(COACH_UID), "users", CLIENT_A)));
      await assertFails(getDoc(doc(dbAs(null), "users", CLIENT_A)));
    });

    it("Coaching's old collections are closed to every app, admin included", async () => {
      for (const col of ["messages", "workoutLogs", "nutritionLogs", "liveSessions", "invites", "programs"]) {
        await assertFails(getDoc(doc(dbAs(COACH_UID), col, "x")));
        await assertFails(setDoc(doc(dbAs(CLIENT_A), col, "x"), { clientId: CLIENT_A }));
      }
    });
  });

  // --- soloUsers/{uid}: Train Solo's independent accounts, entirely
  // separate from Coaching's users/{uid} collection. Unlike every
  // Coaching per-client collection above, there is deliberately NO
  // isCoach() grant here at all — the coach seeded by seedUsers() above
  // must get the same "no access" treatment as any other non-owning uid.
  // SOLO_A/SOLO_B below are plain uids with no corresponding users/{uid}
  // doc at all, same as a real Train Solo account (soloAuth is a separate
  // named Firebase app, but Firestore Rules only ever see the verified
  // uid on whichever token a request carries — these tests authenticate
  // as that uid directly, which is the correct way to exercise the rule
  // regardless of which named app actually minted the token in production).
  describe("soloWaterLogs", () => {
    const SOLO_A = "solo-a";
    const SOLO_B = "solo-b";
    const id = `${SOLO_A}_2026-10-22`;
    const water = (uid, ml) => ({ id, soloUserId: uid, date: "2026-10-22", ml, updatedAt: Date.now() });

    it("lets a Train Solo customer log, read, update and delete their own water", async () => {
      const db = dbAs(SOLO_A);
      await assertSucceeds(setDoc(doc(db, "soloWaterLogs", id), water(SOLO_A, 250), { merge: true }));
      await assertSucceeds(getDoc(doc(db, "soloWaterLogs", id)));
      await assertSucceeds(setDoc(doc(db, "soloWaterLogs", id), water(SOLO_A, 500), { merge: true }));
      await assertSucceeds(getDocs(query(collection(db, "soloWaterLogs"), where("soloUserId", "==", SOLO_A))));
      await assertSucceeds(deleteDoc(doc(db, "soloWaterLogs", id)));
    });

    it("blocks another customer, the coach and anonymous users from reading or writing it", async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), "soloWaterLogs", id), water(SOLO_A, 250));
      });
      for (const other of [SOLO_B, COACH_UID, null]) {
        const db = dbAs(other);
        await assertFails(getDoc(doc(db, "soloWaterLogs", id)));
        await assertFails(setDoc(doc(db, "soloWaterLogs", id), water(SOLO_A, 9999), { merge: true }));
      }
    });

    it("never lets a customer create water under someone else's uid or reassign their own", async () => {
      const dbB = dbAs(SOLO_B);
      await assertFails(setDoc(doc(dbB, "soloWaterLogs", `${SOLO_A}_2026-10-23`), { soloUserId: SOLO_A, ml: 250 }));
      await setDoc(doc(dbB, "soloWaterLogs", `${SOLO_B}_2026-10-22`), { soloUserId: SOLO_B, ml: 250 });
      await assertFails(updateDoc(doc(dbB, "soloWaterLogs", `${SOLO_B}_2026-10-22`), { soloUserId: SOLO_A }));
    });
  });

  // Free training: sessions a Train Solo customer builds themselves.
  describe("soloCustomSessions", () => {
    const SOLO_A = "solo-a";
    const SOLO_B = "solo-b";
    const id = "session-1";
    const session = (uid) => ({ id, soloUserId: uid, name: "Upper", exercises: [{ exerciseId: "e1", targetSets: 3, targetReps: 10 }], createdAt: 1, updatedAt: 1 });

    it("lets a customer create, list, read, edit and delete their own sessions", async () => {
      const db = dbAs(SOLO_A);
      await assertSucceeds(setDoc(doc(db, "soloCustomSessions", id), session(SOLO_A)));
      await assertSucceeds(getDoc(doc(db, "soloCustomSessions", id)));
      await assertSucceeds(getDocs(query(collection(db, "soloCustomSessions"), where("soloUserId", "==", SOLO_A))));
      await assertSucceeds(setDoc(doc(db, "soloCustomSessions", id), { ...session(SOLO_A), name: "Upper B" }));
      await assertSucceeds(deleteDoc(doc(db, "soloCustomSessions", id)));
    });

    it("blocks another customer, the coach and anonymous users", async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), "soloCustomSessions", id), session(SOLO_A));
      });
      for (const other of [SOLO_B, COACH_UID, null]) {
        const db = dbAs(other);
        await assertFails(getDoc(doc(db, "soloCustomSessions", id)));
        await assertFails(setDoc(doc(db, "soloCustomSessions", id), session(SOLO_A)));
        await assertFails(deleteDoc(doc(db, "soloCustomSessions", id)));
      }
    });

    it("never lets a customer save a session under someone else's uid or reassign their own", async () => {
      const dbB = dbAs(SOLO_B);
      await assertFails(setDoc(doc(dbB, "soloCustomSessions", "s-x"), { ...session(SOLO_A), id: "s-x" }));
      await setDoc(doc(dbB, "soloCustomSessions", "s-b"), { ...session(SOLO_B), id: "s-b" });
      await assertFails(updateDoc(doc(dbB, "soloCustomSessions", "s-b"), { soloUserId: SOLO_A }));
    });
  });

  describe("Train Solo subscriptions (soloEntitlements, soloEnrolments, All Access content)", () => {
    const SOLO_A = "solo-a";
    const SOLO_B = "solo-b";
    const NOW = Date.now();
    async function seed({ allAccessUntil, status = "published" } = {}) {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        const db = ctx.firestore();
        await setDoc(doc(db, "soloPrograms", "p1"), { name: "Strength", status });
        await setDoc(doc(db, "soloProgramContent", "p1"), { phases: [] });
        if (allAccessUntil !== undefined) await setDoc(doc(db, "soloEntitlements", SOLO_A), { allAccessUntil, sources: {} });
      });
    }

    it("a customer reads their own entitlement but can never write one", async () => {
      await seed({ allAccessUntil: NOW + 86400000 });
      const db = dbAs(SOLO_A);
      await assertSucceeds(getDoc(doc(db, "soloEntitlements", SOLO_A)));
      await assertFails(setDoc(doc(db, "soloEntitlements", SOLO_A), { allAccessUntil: NOW + 999999999 }));
      await assertFails(updateDoc(doc(db, "soloEntitlements", SOLO_A), { allAccessUntil: NOW + 999999999 }));
      await assertFails(setDoc(doc(db, "soloEntitlements", SOLO_B), { allAccessUntil: NOW + 999999999 }));
      await assertFails(getDoc(doc(dbAs(SOLO_B), "soloEntitlements", SOLO_A)));
    });

    it("paid-up All Access reads any published program's content", async () => {
      await seed({ allAccessUntil: NOW + 86400000 });
      await assertSucceeds(getDoc(doc(dbAs(SOLO_A), "soloProgramContent", "p1")));
    });

    it("no All Access, a lapsed/failed payment (0) or an expired one can't read content it hasn't bought", async () => {
      await seed();
      await assertFails(getDoc(doc(dbAs(SOLO_A), "soloProgramContent", "p1")));
      await seed({ allAccessUntil: 0 });
      await assertFails(getDoc(doc(dbAs(SOLO_A), "soloProgramContent", "p1")));
      await seed({ allAccessUntil: NOW - 1000 });
      await assertFails(getDoc(doc(dbAs(SOLO_A), "soloProgramContent", "p1")));
      await assertFails(getDoc(doc(dbAs(SOLO_B), "soloProgramContent", "p1")));
    });

    it("All Access doesn't open a draft program", async () => {
      await seed({ allAccessUntil: NOW + 86400000, status: "draft" });
      await assertFails(getDoc(doc(dbAs(SOLO_A), "soloProgramContent", "p1")));
    });

    it("a bought program still opens without All Access", async () => {
      await seed();
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), "soloPurchases", `${SOLO_A}_p1`), { soloUserId: SOLO_A, programId: "p1", refunded: false });
      });
      await assertSucceeds(getDoc(doc(dbAs(SOLO_A), "soloProgramContent", "p1")));
    });

    it("a customer creates and updates their own enrolment, only at {uid}_{programId}", async () => {
      const db = dbAs(SOLO_A);
      const e = { id: `${SOLO_A}_p1`, soloUserId: SOLO_A, programId: "p1", status: "active", startDate: "2026-11-02" };
      await assertSucceeds(setDoc(doc(db, "soloEnrolments", `${SOLO_A}_p1`), e));
      await assertSucceeds(getDocs(query(collection(db, "soloEnrolments"), where("soloUserId", "==", SOLO_A))));
      await assertSucceeds(updateDoc(doc(db, "soloEnrolments", `${SOLO_A}_p1`), { status: "paused", pausedAt: "2026-11-20", pausedAtWeek: 3 }));
      await assertFails(updateDoc(doc(db, "soloEnrolments", `${SOLO_A}_p1`), { programId: "p2" }));
      await assertFails(updateDoc(doc(db, "soloEnrolments", `${SOLO_A}_p1`), { soloUserId: SOLO_B }));
      await assertFails(setDoc(doc(db, "soloEnrolments", "wrong-id"), { ...e, id: "wrong-id" }));
      await assertFails(setDoc(doc(db, "soloEnrolments", `${SOLO_B}_p1`), { ...e, soloUserId: SOLO_B }));
    });

    it("another customer can't read or touch an enrolment", async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), "soloEnrolments", `${SOLO_A}_p1`), { soloUserId: SOLO_A, programId: "p1", status: "active" });
      });
      const db = dbAs(SOLO_B);
      await assertFails(getDoc(doc(db, "soloEnrolments", `${SOLO_A}_p1`)));
      await assertFails(updateDoc(doc(db, "soloEnrolments", `${SOLO_A}_p1`), { status: "paused" }));
      await assertFails(deleteDoc(doc(db, "soloEnrolments", `${SOLO_A}_p1`)));
      // the owner can (account deletion)
      await assertSucceeds(deleteDoc(doc(dbAs(SOLO_A), "soloEnrolments", `${SOLO_A}_p1`)));
    });

    it("an enrolment alone never grants content", async () => {
      await seed();
      await setDoc(doc(dbAs(SOLO_A), "soloEnrolments", `${SOLO_A}_p1`), { soloUserId: SOLO_A, programId: "p1", status: "active" });
      await assertFails(getDoc(doc(dbAs(SOLO_A), "soloProgramContent", "p1")));
    });

    it("the launch switch is public to read and only the coach can flip it", async () => {
      await assertSucceeds(getDoc(doc(dbAs(null), "settings", "soloMonetisation")));
      await assertFails(setDoc(doc(dbAs(SOLO_A), "settings", "soloMonetisation"), { live: true }));
      await assertSucceeds(setDoc(doc(dbAs(COACH_UID), "settings", "soloMonetisation"), { live: true }));
    });

    it("own custom programs: only the owner", async () => {
      const db = dbAs(SOLO_A);
      const cp = { id: "cp1", soloUserId: SOLO_A, name: "Mine", weeks: 4, days: [] };
      await assertSucceeds(setDoc(doc(db, "soloCustomPrograms", "cp1"), cp));
      await assertSucceeds(getDoc(doc(db, "soloCustomPrograms", "cp1")));
      await assertFails(getDoc(doc(dbAs(SOLO_B), "soloCustomPrograms", "cp1")));
      await assertFails(updateDoc(doc(db, "soloCustomPrograms", "cp1"), { soloUserId: SOLO_B }));
      await assertFails(setDoc(doc(dbAs(SOLO_B), "soloCustomPrograms", "cp2"), { ...cp, id: "cp2" }));
    });

    // #158: no direct write gets around the paywall.
    describe("subscription bypass attempts (#158)", () => {
      const cp = { id: "cp1", soloUserId: SOLO_A, name: "Mine", weeks: 4, days: [] };
      async function setup({ live = true, testUids = [], plusUntil } = {}) {
        await testEnv.withSecurityRulesDisabled(async (ctx) => {
          const db = ctx.firestore();
          await setDoc(doc(db, "settings", "soloMonetisation"), { live, testUids });
          if (plusUntil !== undefined) await setDoc(doc(db, "soloEntitlements", SOLO_A), { plusUntil, allAccessUntil: 0, sources: {} });
        });
      }

      it("once live, a Free member can't create their own program by writing it directly", async () => {
        await setup();
        await assertFails(setDoc(doc(dbAs(SOLO_A), "soloCustomPrograms", "cp1"), cp));
      });
      it("a lapsed Plus (plusUntil in the past) can't either", async () => {
        await setup({ plusUntil: NOW - 1000 });
        await assertFails(setDoc(doc(dbAs(SOLO_A), "soloCustomPrograms", "cp1"), cp));
      });
      it("a paid-up Plus member can", async () => {
        await setup({ plusUntil: NOW + 86400000 });
        await assertSucceeds(setDoc(doc(dbAs(SOLO_A), "soloCustomPrograms", "cp1"), cp));
      });
      it("on the test list, the gate applies before launch too", async () => {
        await setup({ live: false, testUids: [SOLO_A] });
        await assertFails(setDoc(doc(dbAs(SOLO_A), "soloCustomPrograms", "cp1"), cp));
        await assertSucceeds(setDoc(doc(dbAs(SOLO_B), "soloCustomPrograms", "cp2"), { ...cp, id: "cp2", soloUserId: SOLO_B }));
      });
      it("before launch everyone builds, as today", async () => {
        await setup({ live: false });
        await assertSucceeds(setDoc(doc(dbAs(SOLO_A), "soloCustomPrograms", "cp1"), cp));
      });
      it("a lapsed member still edits and deletes the programs they made", async () => {
        await setup({ plusUntil: NOW - 1000 });
        await testEnv.withSecurityRulesDisabled(async (ctx) => {
          await setDoc(doc(ctx.firestore(), "soloCustomPrograms", "cp1"), cp);
        });
        await assertSucceeds(setDoc(doc(dbAs(SOLO_A), "soloCustomPrograms", "cp1"), { ...cp, name: "Renamed" }));
        await assertSucceeds(deleteDoc(doc(dbAs(SOLO_A), "soloCustomPrograms", "cp1")));
      });
      it("a member can't give themselves a program purchase or un-refund one", async () => {
        const db = dbAs(SOLO_A);
        await assertFails(setDoc(doc(db, "soloPurchases", `${SOLO_A}_p1`), { soloUserId: SOLO_A, programId: "p1", refunded: false }));
        await testEnv.withSecurityRulesDisabled(async (ctx) => {
          await setDoc(doc(ctx.firestore(), "soloPurchases", `${SOLO_A}_p1`), { soloUserId: SOLO_A, programId: "p1", refunded: true, startDate: null });
        });
        await assertFails(updateDoc(doc(db, "soloPurchases", `${SOLO_A}_p1`), { refunded: false }));
        await assertFails(updateDoc(doc(db, "soloPurchases", `${SOLO_A}_p1`), { programId: "p2" }));
        await assertSucceeds(updateDoc(doc(db, "soloPurchases", `${SOLO_A}_p1`), { startDate: "2026-11-10" }));
        await assertFails(deleteDoc(doc(db, "soloPurchases", `${SOLO_A}_p1`)));
      });
      it("nobody reads or writes the server's checkout record", async () => {
        await testEnv.withSecurityRulesDisabled(async (ctx) => {
          await setDoc(doc(ctx.firestore(), "soloCheckoutSessions", SOLO_A), { subscription: "cs_1" });
        });
        await assertFails(getDoc(doc(dbAs(SOLO_A), "soloCheckoutSessions", SOLO_A)));
        await assertFails(setDoc(doc(dbAs(SOLO_A), "soloCheckoutSessions", SOLO_A), { subscription: null }));
      });
    });
  });

  describe("soloUsers", () => {
    const SOLO_A = "solo-a";
    const SOLO_B = "solo-b";

    it("lets a Train Solo user create and read their own account doc", async () => {
      const db = dbAs(SOLO_A);
      await assertSucceeds(setDoc(doc(db, "soloUsers", SOLO_A), { name: "Alex", email: "alex@example.com" }));
      await assertSucceeds(getDoc(doc(db, "soloUsers", SOLO_A)));
    });

    it("lets a Train Solo user update their own account doc", async () => {
      const db = dbAs(SOLO_A);
      await setDoc(doc(db, "soloUsers", SOLO_A), { name: "Alex", email: "alex@example.com" });
      await assertSucceeds(updateDoc(doc(db, "soloUsers", SOLO_A), { lastLoginAt: Date.now() }));
    });

    it("blocks a Train Solo user from reading or writing another Train Solo user's account", async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), "soloUsers", SOLO_A), { name: "Alex", email: "alex@example.com" });
      });
      const dbB = dbAs(SOLO_B);
      await assertFails(getDoc(doc(dbB, "soloUsers", SOLO_A)));
      await assertFails(setDoc(doc(dbB, "soloUsers", SOLO_A), { name: "Hijacked" }));
    });

    it("blocks the Coaching coach account from reading or writing any soloUsers doc", async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), "soloUsers", SOLO_A), { name: "Alex", email: "alex@example.com" });
      });
      const coachDb = dbAs(COACH_UID);
      await assertFails(getDoc(doc(coachDb, "soloUsers", SOLO_A)));
      await assertFails(setDoc(doc(coachDb, "soloUsers", SOLO_A), { name: "Hijacked" }));
    });

    it("blocks an unauthenticated request entirely", async () => {
      const anonDb = dbAs(null);
      await assertFails(getDoc(doc(anonDb, "soloUsers", SOLO_A)));
      await assertFails(setDoc(doc(anonDb, "soloUsers", SOLO_A), { name: "Anon" }));
    });

    it("blocks a Coaching client account uid from reading another uid's soloUsers doc (collections stay fully separate)", async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), "soloUsers", SOLO_A), { name: "Alex", email: "alex@example.com" });
      });
      const clientDb = dbAs(CLIENT_A);
      await assertFails(getDoc(doc(clientDb, "soloUsers", SOLO_A)));
    });

    // --- Phase 2: the consultation questionnaire's answers (including the
    // sensitive injury/health ones) are stored on this same soloUsers/{uid}
    // doc under `onboarding.answers` — no new collection, no new rule.
    // These tests exist because that data is more sensitive than the
    // account fields above, so it's worth confirming explicitly rather
    // than just assuming the existing owner-only rule covers it too.
    it("lets a Train Solo user write and read their own onboarding answers, including sensitive health ones", async () => {
      const db = dbAs(SOLO_A);
      await assertSucceeds(
        setDoc(
          doc(db, "soloUsers", SOLO_A),
          { onboarding: { answers: { apss_heartCondition: "no", priorInjuriesSurgeriesDetail: "Torn ACL, 2019, fully healed" } } },
          { merge: true }
        )
      );
      const snap = await assertSucceeds(getDoc(doc(db, "soloUsers", SOLO_A)));
      expect(snap.data().onboarding.answers.priorInjuriesSurgeriesDetail).toBe("Torn ACL, 2019, fully healed");
    });

    it("blocks another Train Solo user from reading or overwriting someone else's onboarding answers", async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), "soloUsers", SOLO_A), { onboarding: { answers: { apss_heartCondition: "yes" } } });
      });
      const dbB = dbAs(SOLO_B);
      await assertFails(getDoc(doc(dbB, "soloUsers", SOLO_A)));
      await assertFails(setDoc(doc(dbB, "soloUsers", SOLO_A), { onboarding: { answers: { apss_heartCondition: "no" } } }, { merge: true }));
    });

    it("blocks the coach from reading a Train Solo user's onboarding/health answers", async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), "soloUsers", SOLO_A), { onboarding: { answers: { apss_heartCondition: "yes" } } });
      });
      const coachDb = dbAs(COACH_UID);
      await assertFails(getDoc(doc(coachDb, "soloUsers", SOLO_A)));
    });
  });

  // #234: Train Solo training partners.
  describe("training partners (#234)", () => {
    const A = "solo-pa";
    const B = "solo-pb";
    const C = "solo-pc";
    const PAIR = [A, B].sort().join("_");
    async function seedCode(code = "ABC234", uid = A) {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), "soloPartnerCodes", code), { uid, firstName: "Alex", createdAt: 1 });
      });
    }
    const pairDoc = (joinedBy, code = "ABC234") => ({ members: [A, B].sort(), joinedBy, code, createdAt: 1 });

    it("a member makes their own code; nobody makes one in someone else's name or lists them", async () => {
      await assertSucceeds(setDoc(doc(dbAs(A), "soloPartnerCodes", "ABC234"), { uid: A, firstName: "Alex", createdAt: 1 }));
      await assertFails(setDoc(doc(dbAs(C), "soloPartnerCodes", "ZZZ999"), { uid: A, firstName: "Alex", createdAt: 1 }));
      await assertSucceeds(getDoc(doc(dbAs(null), "soloPartnerCodes", "ABC234")));
      await assertFails(getDocs(collection(dbAs(C), "soloPartnerCodes")));
    });

    it("the friend joins with the inviter's real code", async () => {
      await seedCode();
      await assertSucceeds(setDoc(doc(dbAs(B), "soloPartners", PAIR), pairDoc(B)));
      await assertSucceeds(getDoc(doc(dbAs(A), "soloPartners", PAIR)));
      await assertFails(getDoc(doc(dbAs(C), "soloPartners", PAIR)));
    });

    it("no pair without the other member's code, and never with your own code", async () => {
      await seedCode("ABC234", C);
      await assertFails(setDoc(doc(dbAs(B), "soloPartners", PAIR), pairDoc(B)));
      await seedCode("OWN234", B);
      await assertFails(setDoc(doc(dbAs(B), "soloPartners", PAIR), pairDoc(B, "OWN234")));
    });

    it("nobody can pair two other people", async () => {
      await seedCode();
      await assertFails(setDoc(doc(dbAs(C), "soloPartners", PAIR), pairDoc(B)));
      await assertFails(setDoc(doc(dbAs(C), "soloPartners", PAIR), { ...pairDoc(C) }));
    });

    it("activity is readable by the member and their partners only, and written only by the server", async () => {
      await seedCode();
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), "soloPartnerActivity", A), { firstName: "Alex", weeks: {} });
        await setDoc(doc(ctx.firestore(), "soloPartners", PAIR), pairDoc(B));
      });
      await assertSucceeds(getDoc(doc(dbAs(A), "soloPartnerActivity", A)));
      await assertSucceeds(getDoc(doc(dbAs(B), "soloPartnerActivity", A)));
      await assertFails(getDoc(doc(dbAs(C), "soloPartnerActivity", A)));
      await assertFails(setDoc(doc(dbAs(A), "soloPartnerActivity", A), { weeks: { x: { done: 99 } } }));
    });

    it("either member can end it; nobody else can", async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), "soloPartners", PAIR), pairDoc(B));
      });
      await assertFails(deleteDoc(doc(dbAs(C), "soloPartners", PAIR)));
      await assertSucceeds(deleteDoc(doc(dbAs(A), "soloPartners", PAIR)));
    });
  });
});
