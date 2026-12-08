// #354: chat attachments (messageVideos / messageImages / messageDocs /
// messageAudio) are readable only by that client (and the coach), never
// by any other signed-in account. Against the real Storage + Firestore
// emulators; skipped without them.
// Run: npx firebase emulators:exec --only firestore,storage --project demo-apex-rules-test \
//        "npx vitest run src/lib/storageRules354.rules.test.js"
import { afterAll, beforeAll, describe, it } from "vitest";
import { readFileSync } from "node:fs";
import { assertFails, assertSucceeds, initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { ref, uploadBytes, getBytes, listAll } from "firebase/storage";

const running = !!process.env.FIREBASE_STORAGE_EMULATOR_HOST && !!process.env.FIRESTORE_EMULATOR_HOST;
const [SH, SP] = (process.env.FIREBASE_STORAGE_EMULATOR_HOST || "127.0.0.1:9199").split(":");
const [FH, FP] = (process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8080").split(":");

const FILES = [
  ["messageVideos/client-a/1_clip.mp4", "video/mp4"],
  ["messageImages/client-a/1_photo.jpg", "image/jpeg"],
  ["messageDocs/client-a/1_plan.pdf", "application/pdf"],
  ["messageAudio/client-a/1_voice.m4a", "audio/mp4"],
];

describe.skipIf(!running)("storage.rules — chat attachments are private (#354)", () => {
  let env;
  beforeAll(async () => {
    env = await initializeTestEnvironment({
      projectId: "demo-apex-rules-test",
      storage: { rules: readFileSync("storage.rules", "utf8"), host: SH, port: Number(SP) },
      firestore: { rules: readFileSync("firestore.rules", "utf8"), host: FH, port: Number(FP) },
    });
  });
  afterAll(async () => env?.cleanup());
  const as = (uid) => (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).storage();
  const bytes = new Uint8Array([1, 2, 3, 4]);

  it("the client uploads and reads their own; another account (client or Train Solo) can't read or list them", async () => {
    for (const [path, contentType] of FILES) {
      await assertSucceeds(uploadBytes(ref(as("client-a"), path), bytes, { contentType }));
      await assertSucceeds(getBytes(ref(as("client-a"), path)));
      await assertFails(getBytes(ref(as("client-b"), path)));
      await assertFails(getBytes(ref(as("solo-member"), path)));
      await assertFails(getBytes(ref(as(null), path)));
      await assertFails(listAll(ref(as("client-b"), path.split("/").slice(0, 2).join("/"))));
    }
  });

  it("a client still can't write into another client's folder", async () => {
    await assertFails(uploadBytes(ref(as("client-b"), "messageVideos/client-a/2_x.mp4"), bytes, { contentType: "video/mp4" }));
  });
});
