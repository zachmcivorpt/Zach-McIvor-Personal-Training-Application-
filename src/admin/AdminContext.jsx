import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from "firebase/auth";
import { collection, doc, getDoc, setDoc, updateDoc, deleteDoc, onSnapshot, writeBatch } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { auth, db as firestore, functions } from "../lib/firebase";
import { muscleCorrections, canonicalMuscleFields } from "../lib/exerciseMuscles";

// The APEX admin console (#375): the owner's own login for creating,
// editing, organising and publishing Train Solo programs. It is NOT part of
// Train Solo: it signs in on the default Firebase app (`auth`), never Train
// Solo's separate `soloAuth`, so a Train Solo session and an admin session
// never share state, and nothing here is imported by src/solo.
//
// Who is an admin is decided by `users/{uid}.role`, which only the server /
// Firebase console can set (firestore.rules refuses every app write to
// `users`). The owner's existing account carries the role value "coach"
// from before #375; firestore.rules' isAdmin() checks the same value, so
// every write below is refused server-side for anyone else.
export const ADMIN_ROLE = "coach";
export const isAdminProfile = (profile) => profile?.role === ADMIN_ROLE;

// Firestore rejects `undefined` field values; a JSON round-trip drops them.
function stripUndefined(obj) {
  return JSON.parse(JSON.stringify(obj));
}
function newDocId(name) {
  return doc(collection(firestore, name)).id;
}

function friendlyAuthError(err) {
  const code = err?.code || "";
  if (code.includes("invalid-credential") || code.includes("wrong-password") || code.includes("user-not-found")) return "Incorrect email or password.";
  if (code.includes("invalid-email")) return "That doesn't look like a valid email.";
  if (code.includes("too-many-requests")) return "Too many attempts — wait a minute and try again.";
  if (code.includes("network-request-failed")) return "Network error — check your connection and try again.";
  return err?.message || "Something went wrong. Please try again.";
}

// Train Solo's own soloPrograms/{id} doc is public-read (the catalogue loads
// before purchase), so the full phases/days/exercises never live on it. The
// full content goes to the separately-gated soloProgramContent/{id} doc and
// this small public slice — total weeks, phase names/lengths, the busiest
// week's session count and Day 1's first two exercises — goes on the public
// doc (read by Train Solo's catalogue and program details screens).
export function computeWeekOnePreview(phases) {
  const day1 = (phases || [])[0]?.days?.[0];
  const totalWeeks = (phases || []).reduce((sum, p) => sum + (p.durationWeeks || 0), 0);
  const phaseSummaries = (phases || []).map((p) => ({ name: p.name, durationWeeks: p.durationWeeks || 0 }));
  const sessionsPerWeek = Math.max(0, ...(phases || []).map((p) => (p.days || []).length));
  if (!day1) return { totalWeeks, dayLabel: null, exercises: [], phaseSummaries, sessionsPerWeek };
  const exercises = (day1.exercises || []).filter((e) => !e.isRest).slice(0, 2);
  return { totalWeeks, dayLabel: day1.label, exercises, phaseSummaries, sessionsPerWeek };
}

const AdminCtx = createContext(null);
export const useAdmin = () => useContext(AdminCtx);

export function AdminProvider({ children }) {
  const [authUser, setAuthUser] = useState(undefined); // undefined = still checking, null = signed out
  const [profile, setProfile] = useState(undefined); // undefined = loading, null = no users doc
  const [raw, setRaw] = useState({});

  useEffect(() => onAuthStateChanged(auth, (u) => setAuthUser(u)), []);

  useEffect(() => {
    if (!authUser) {
      setProfile(authUser === null ? null : undefined);
      return;
    }
    setProfile(undefined);
    return onSnapshot(
      doc(firestore, "users", authUser.uid),
      (snap) => setProfile(snap.exists() ? { id: snap.id, ...snap.data() } : null),
      () => setProfile(null)
    );
  }, [authUser]);

  const isAdmin = isAdminProfile(profile);

  // Only an admin subscribes: these listeners would be refused for anyone
  // else (soloProgramContent is admin-only in firestore.rules).
  useEffect(() => {
    if (!isAdmin) {
      setRaw({});
      return;
    }
    const unsubs = [];
    const watch = (name) =>
      unsubs.push(
        onSnapshot(
          collection(firestore, name),
          (snap) => setRaw((r) => ({ ...r, [name]: snap.docs.map((d) => ({ id: d.id, ...d.data() })) })),
          (err) => console.error(`admin listener ${name} failed:`, err)
        )
      );
    const watchDoc = (name, id, key, fallback) =>
      unsubs.push(
        onSnapshot(
          doc(firestore, name, id),
          (snap) => setRaw((r) => ({ ...r, [key]: snap.exists() ? snap.data() : fallback })),
          (err) => console.error(`admin listener ${name}/${id} failed:`, err)
        )
      );
    watch("exercises");
    watch("soloProgramCategories");
    watch("soloPrograms");
    watch("soloProgramContent");
    watchDoc("settings", "soloBranding", "soloBranding", { accent: "blue" });
    watchDoc("settings", "soloMonetisation", "soloMonetisation", { live: false, testUids: [], testEmails: [] });
    return () => unsubs.forEach((u) => u());
  }, [isAdmin]);

  // Every exercise's Primary / Secondary Muscles follow its movement (#149,
  // src/lib/exerciseMuscles.js) — Train Solo reads the same library. When the
  // admin console opens, any exercise whose stored muscles differ is
  // corrected (a no-op once done); a hand-set one (musclesSource "manual")
  // is left alone.
  const musclesCheckedRef = useRef(false);
  useEffect(() => {
    if (!isAdmin || musclesCheckedRef.current) return;
    const list = raw.exercises;
    if (!Array.isArray(list) || list.length === 0) return;
    musclesCheckedRef.current = true;
    const fixes = muscleCorrections(list.filter((ex) => ex.musclesSource !== "manual"));
    if (!fixes.length) return;
    (async () => {
      for (let i = 0; i < fixes.length; i += 400) {
        const batch = writeBatch(firestore);
        fixes.slice(i, i + 400).forEach(({ id, fields }) => batch.update(doc(firestore, "exercises", id), fields));
        await batch.commit();
      }
    })().catch((err) => {
      console.error("exercise muscles correction failed:", err);
      musclesCheckedRef.current = false;
    });
  }, [isAdmin, raw.exercises]);

  const db = useMemo(
    () => ({
      exercises: raw.exercises || [],
      soloProgramCategories: raw.soloProgramCategories || [],
      soloPrograms: raw.soloPrograms || [],
      soloProgramContent: raw.soloProgramContent || [],
      soloBranding: raw.soloBranding || { accent: "blue" },
      soloMonetisation: raw.soloMonetisation || { live: false, testUids: [], testEmails: [] },
    }),
    [raw]
  );

  const value = useMemo(
    () => ({
      db,
      currentUser: profile || null,
      isAdmin,
      // Still finding out who is signed in (or loading their profile).
      sessionLoading: authUser === undefined || (!!authUser && profile === undefined),

      async login(email, password) {
        let cred;
        try {
          cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        } catch (err) {
          throw new Error(friendlyAuthError(err));
        }
        // Signed in, but only an admin may stay signed in here.
        let snap = null;
        try {
          snap = await getDoc(doc(firestore, "users", cred.user.uid));
        } catch {
          snap = null;
        }
        if (!snap?.exists() || !isAdminProfile(snap.data())) {
          await signOut(auth).catch(() => {});
          throw new Error("This account doesn't have admin access.");
        }
      },
      logout() {
        return signOut(auth);
      },

      // --- Train Solo program categories ---------------------------------
      // `order` alone decides display order in the customer catalogue.
      async createSoloCategory(name) {
        const id = newDocId("soloProgramCategories");
        const category = { id, name: name.trim(), order: db.soloProgramCategories.length, archived: false };
        try {
          await setDoc(doc(firestore, "soloProgramCategories", id), stripUndefined(category));
        } catch (err) {
          throw new Error("Couldn't create that category — " + (err.message || "please try again."));
        }
        return category;
      },
      updateSoloCategory(id, data) {
        const promise = updateDoc(doc(firestore, "soloProgramCategories", id), stripUndefined(data));
        promise.catch(console.error);
        return promise;
      },
      // Archiving never deletes the category or touches any program's
      // categoryIds; un-archiving brings it straight back.
      setSoloCategoryArchived(id, archived) {
        const promise = updateDoc(doc(firestore, "soloProgramCategories", id), { archived: !!archived });
        promise.catch(console.error);
        return promise;
      },
      // One batch, so two tabs reordering at once can't interleave.
      reorderSoloCategories(orderedIds) {
        const batch = writeBatch(firestore);
        orderedIds.forEach((id, index) => batch.update(doc(firestore, "soloProgramCategories", id), { order: index }));
        return batch.commit().catch(console.error);
      },

      // --- Train Solo programs --------------------------------------------
      // A new program starts "draft": never visible to a Train Solo member
      // until it is published.
      async createSoloProgram(data) {
        const id = newDocId("soloPrograms");
        const { phases = [], ...publicData } = data;
        const program = { id, categoryIds: [], artworkUrl: null, status: "draft", ...publicData, weekOnePreview: computeWeekOnePreview(phases) };
        try {
          await setDoc(doc(firestore, "soloPrograms", id), stripUndefined(program));
          await setDoc(doc(firestore, "soloProgramContent", id), stripUndefined({ id, phases }));
        } catch (err) {
          throw new Error("Couldn't create that program — " + (err.message || "please try again."));
        }
        return { ...program, phases };
      },
      async updateSoloProgram(id, data) {
        const { phases, ...publicData } = data;
        const writes = [];
        if (phases !== undefined) {
          writes.push(setDoc(doc(firestore, "soloProgramContent", id), stripUndefined({ id, phases })));
          writes.push(updateDoc(doc(firestore, "soloPrograms", id), { weekOnePreview: computeWeekOnePreview(phases) }));
        }
        if (Object.keys(publicData).length > 0) writes.push(updateDoc(doc(firestore, "soloPrograms", id), stripUndefined(publicData)));
        const promise = Promise.all(writes);
        promise.catch(console.error);
        return promise;
      },
      deleteSoloProgram(id) {
        return Promise.all([
          deleteDoc(doc(firestore, "soloPrograms", id)),
          deleteDoc(doc(firestore, "soloProgramContent", id)).catch(() => {}),
        ]).catch(console.error);
      },

      // The Train Solo subscriptions launch switch (src/solo/soloAccess.js).
      setSoloMonetisationLive(live) {
        const promise = setDoc(doc(firestore, "settings", "soloMonetisation"), { live: !!live, liveChangedAt: Date.now() }, { merge: true });
        promise.catch(console.error);
        return promise;
      },
      // Test accounts see the tiers before launch, by their Train Solo email
      // (the server looks the account up).
      async setSoloTestAccount(email, add) {
        const result = await httpsCallable(functions, "setSoloTestAccount")({ email, add });
        return result.data;
      },
      updateSoloBranding(data) {
        const promise = setDoc(doc(firestore, "settings", "soloBranding"), stripUndefined(data), { merge: true });
        promise.catch(console.error);
        return promise;
      },

      // --- Exercise library (read by Train Solo) --------------------------
      async createExercise(data) {
        const id = newDocId("exercises");
        const exercise = { id, instructions: [], formCues: [], secondaryMuscles: [], videoUrl: "", ...data };
        // No muscles given: fill them from the movement (#149).
        if (!(exercise.primaryMuscles || []).length) Object.assign(exercise, canonicalMuscleFields(exercise));
        try {
          await setDoc(doc(firestore, "exercises", id), exercise);
        } catch (err) {
          throw new Error("Couldn't add that exercise — " + (err.message || "please try again."));
        }
        return exercise;
      },
      updateExercise(id, data) {
        updateDoc(doc(firestore, "exercises", id), data).catch(console.error);
      },
      deleteExercise(id) {
        deleteDoc(doc(firestore, "exercises", id)).catch(console.error);
      },
      // Imports library exercises keeping each one's fixed id (programs
      // reference exercises by id).
      async importSeedExercises(list) {
        try {
          const batch = writeBatch(firestore);
          list.forEach((ex) => batch.set(doc(firestore, "exercises", ex.id), ex));
          await batch.commit();
        } catch (err) {
          throw new Error("Couldn't import exercises — " + (err.message || "please try again."));
        }
      },
      // Fills every exercise missing a video with a YouTube SEARCH link for
      // its name (never a guessed specific video).
      async bulkFillExerciseVideos() {
        const missing = db.exercises.filter((e) => !e.videoUrl);
        if (missing.length === 0) return 0;
        try {
          for (let i = 0; i < missing.length; i += 400) {
            const batch = writeBatch(firestore);
            missing.slice(i, i + 400).forEach((ex) => {
              const q = encodeURIComponent(`${ex.name} exercise proper form tutorial`);
              batch.update(doc(firestore, "exercises", ex.id), { videoUrl: `https://www.youtube.com/results?search_query=${q}` });
            });
            await batch.commit();
          }
        } catch (err) {
          throw new Error("Couldn't fill videos — " + (err.message || "please try again."));
        }
        return missing.length;
      },
      // Applies a batch of specific videos matched by exercise name.
      async bulkImportExerciseVideos(pairs) {
        const matched = [];
        const unmatched = [];
        (pairs || []).forEach(({ name, url }) => {
          const target = (name || "").trim().toLowerCase();
          const ex = db.exercises.find((e) => (e.name || "").trim().toLowerCase() === target);
          if (ex && url) matched.push({ id: ex.id, url: url.trim() });
          else unmatched.push(name);
        });
        if (matched.length > 0) {
          try {
            for (let i = 0; i < matched.length; i += 400) {
              const batch = writeBatch(firestore);
              matched.slice(i, i + 400).forEach(({ id, url }) => batch.update(doc(firestore, "exercises", id), { videoUrl: url }));
              await batch.commit();
            }
          } catch (err) {
            throw new Error("Couldn't import videos — " + (err.message || "please try again."));
          }
        }
        return { matchedCount: matched.length, unmatched };
      },
    }),
    [db, profile, isAdmin, authUser]
  );

  return <AdminCtx.Provider value={value}>{children}</AdminCtx.Provider>;
}
