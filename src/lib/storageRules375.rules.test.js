// #375: Storage after Coaching's removal — Train Solo's program artwork and
// the sign-in background stay public to read and admin-only to write;
// Coaching's chat / video-feedback paths have no rule, so every app is
// refused. Against the real Storage + Firestore emulators; skipped without them.
// Run: npx firebase emulators:exec --only firestore,storage --project demo-apex-rules-test \
//        "npx vitest run src/lib/storageRules375.rules.test.js"
import { afterAll, beforeAll, describe, it } from "vitest";
import { readFileSync } from "node:fs";
import { assertFails, assertSucceeds, initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, setDoc } from "firebase/firestore";
import { ref, uploadBytes, getBytes } from "firebase/storage";

const running = !!process.env.FIREBASE_STORAGE_EMULATOR_HOST && !!process.env.FIRESTORE_EMULATOR_HOST;
const [SH, SP] = (process.env.FIREBASE_STORAGE_EMULATOR_HOST || "127.0.0.1:9199").split(":");
const [FH, FP] = (process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8080").split(":");

describe.skipIf(!running)("storage.rules after Coaching's removal (#375)", () => {
  let env;
  beforeAll(async () => {
    env = await initializeTestEnvironment({
      projectId: "demo-apex-rules-test",
      storage: { rules: readFileSync("storage.rules", "utf8"), host: SH, port: Number(SP) },
      firestore: { rules: readFileSync("firestore.rules", "utf8"), host: FH, port: Number(FP) },
    });
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "users", "admin-1"), { role: "coach" });
    });
  });
  afterAll(async () => env?.cleanup());
  const as = (uid) => (uid ? env.authenticatedContext(uid).storage() : env.unauthenticatedContext().storage());
  const bytes = new Uint8Array([1, 2, 3, 4]);
  const image = { contentType: "image/jpeg" };

  // The admin's own writes go through firestore.get() (the caller's role);
  // the Storage emulator can't read the Firestore emulator for that (the
  // #219 tests hit the same limit), so files are seeded with rules off and
  // these check everyone else.
  it("program artwork and the sign-in background: anyone reads, a member or signed-out visitor can't write", async () => {
    for (const path of ["soloProgramArt/p1_1_cover.jpg", "design/login-bg.jpg"]) {
      await env.withSecurityRulesDisabled(async (ctx) => uploadBytes(ref(ctx.storage(), path), bytes, image));
      await assertSucceeds(getBytes(ref(as(null), path)));
      await assertSucceeds(getBytes(ref(as("member-1"), path)));
      await assertFails(uploadBytes(ref(as("member-1"), path), bytes, image));
      await assertFails(uploadBytes(ref(as(null), path), bytes, image));
    }
  });

  it("Coaching's old chat and video-feedback paths are closed to everyone", async () => {
    for (const path of ["messageImages/member-1/a.jpg", "messageVideos/member-1/a.mp4", "coachVideoFeedback/member-1/a.jpg"]) {
      await env.withSecurityRulesDisabled(async (ctx) => uploadBytes(ref(ctx.storage(), path), bytes, image));
      await assertFails(uploadBytes(ref(as("member-1"), path), bytes, image));
      await assertFails(uploadBytes(ref(as("admin-1"), path), bytes, image));
      await assertFails(getBytes(ref(as("member-1"), path)));
      await assertFails(getBytes(ref(as(null), path)));
    }
  });
});
