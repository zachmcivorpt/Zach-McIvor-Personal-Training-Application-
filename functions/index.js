// Cloud Functions for Train Solo (and the owner's /admin console) — on
// Firebase's paid Blaze plan; .github/workflows/deploy-functions.yml deploys
// this file on every push to main that touches functions/**. Coaching (coach
// console + coached client app) was discontinued in #375 and its functions
// were removed from here. Everything below is a Train Solo onCall / onRequest
// / scheduled job / trigger that needs a privileged Admin SDK call the
// browser can never be trusted to make itself.
const { onSchedule } = require("firebase-functions/v2/scheduler");
const { onCall, onRequest, HttpsError } = require("firebase-functions/v2/https");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { getMessaging } = require("firebase-admin/messaging");
const { getAuth } = require("firebase-admin/auth");
const { sendWelcomeEmail, smtpConfigured } = require("./soloWelcomeEmail");
initializeApp();
const db = getFirestore();
const messaging = getMessaging();
const adminAuth = getAuth();
// ---------------------------------------------------------------------
// Train Solo: the Sunday performance review (#236, was the Monday check-in
// reminder). Every Sunday 6pm Sydney, each Solo customer with a registered
// device (soloUsers/{uid}.fcmTokens — saved by src/lib/push.js /
// nativeBridge.js) gets ONE push: their week's real sessions and PRs and
// that the review is ready. The review (/solo/week) is worked out in the app
// from their logs. Opting out
// (Profile → Sunday review) sets notificationPrefs.weeklyCheckIn = false.
// Solo tokens never live on Coaching's users/ docs, so this can't reach a
// Coaching client.
exports.soloWeeklyCheckInReminder = onSchedule(
  { schedule: "0 18 * * 0", timeZone: "Australia/Sydney" },
  async () => {
    const { weekStats, reviewPushText } = require("./soloWeeklyReview");
    const usersSnap = await db.collection("soloUsers").get();
    for (const userDoc of usersSnap.docs) {
      const data = userDoc.data() || {};
      const tokens = data.fcmTokens || [];
      if (tokens.length === 0 || data.notificationPrefs?.weeklyCheckIn === false) continue;
      try {
        const logsSnap = await db.collection("soloWorkoutLogs").where("soloUserId", "==", userDoc.id).get();
        const stats = weekStats(logsSnap.docs.map((d) => d.data()), data.tz, Date.now());
        const firstName = String(data.name || "").trim().split(/\s+/)[0] || "";
        const res = await messaging.sendEachForMulticast({
          tokens,
          notification: reviewPushText({ ...stats, firstName }),
          // Opens the weekly review (#141/#236).
          webpush: { fcmOptions: { link: "/solo/week" } },
        });
        const deadTokens = tokens.filter((_, i) => !res.responses[i].success);
        if (deadTokens.length > 0) {
          await userDoc.ref.update({ fcmTokens: tokens.filter((t) => !deadTokens.includes(t)) });
        }
      } catch (err) {
        // One bad account shouldn't stop everyone else's reminder.
        console.error("soloWeeklyCheckInReminder failed for", userDoc.id, err);
      }
    }
  }
);

// Train Solo comeback (#244, functions/soloComeback.js): daily at 5pm
// Sydney, one push per quiet gap (4–30 days) offering a short session.
exports.soloComebackNudge = onSchedule({ schedule: "0 17 * * *", timeZone: "Australia/Sydney" }, async () => {
  const { sendComebackPushes } = require("./soloComeback");
  await sendComebackPushes(db, messaging);
});

// Train Solo training reminder (#245, functions/soloTrainingReminder.js):
// hourly; one push at the member's own training time on training days,
// only if they haven't trained yet.
exports.soloTrainingReminder = onSchedule({ schedule: "0 * * * *", timeZone: "UTC" }, async () => {
  const { sendTrainingReminders } = require("./soloTrainingReminder");
  await sendTrainingReminders(db, messaging);
});

async function requireCoach(uid) {
  if (!uid) throw new HttpsError("unauthenticated", "Sign in required.");
  const snap = await db.collection("users").doc(uid).get();
  if (snap.data()?.role !== "coach") throw new HttpsError("permission-denied", "Only the coach can do this.");
}

// ---------------------------------------------------------------------
// Train Solo — Stripe checkout for real program purchases. Replaces the
// Phase 2 client-side placeholder (purchaseProgramPlaceholder, no real
// payment) now that Solo programs are actually for sale. Two functions:
// createSoloCheckoutSession (the customer starts a purchase) and
// soloStripeWebhook (Stripe tells us the payment actually went through —
// the ONLY place a real soloPurchases doc now gets created; the client's
// own former create permission for that collection is removed in
// firestore.rules, so a browser can never grant itself a purchase it
// didn't pay for, however the UI is driven).
//
// STRIPE_SECRET_KEY / STRIPE_WEBHOOK_SECRET come from the same
// functions/.env.<project> + deploy-functions.yml mechanism already
// wired up for ANTHROPIC_API_KEY/WHOOP_* above — see
// functions/.env.example. Until both are real values, checkout throws a
// clear error instead of silently doing nothing or taking an unverifiable
// payment.
// ---------------------------------------------------------------------
let stripeClient = null;
function stripeConfigured() {
  return !!(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_SECRET_KEY !== "not-configured-yet");
}
function getStripeClient() {
  if (!stripeClient) {
    const Stripe = require("stripe");
    stripeClient = new Stripe(process.env.STRIPE_SECRET_KEY);
  }
  return stripeClient;
}

// `returnOrigin` is the customer's own window.location.origin, sent by the
// client rather than hardcoded here — Train Solo currently only exists on
// Vercel Preview deployments (a fresh URL per deploy, not yet merged to
// a production domain), so there's no single fixed app URL this function
// could hardcode and still work. Validated against an allowlist of actual
// known app hosts (not an open redirect to anywhere the caller names)
// before being used to build the Checkout redirect URLs. *.vercel.app
// covers every Preview/Production deployment of this Vercel project today;
// add the real custom domain here too once one exists.
const ALLOWED_RETURN_ORIGIN_SUFFIXES = [".vercel.app"];
function isAllowedReturnOrigin(origin) {
  if (typeof origin !== "string") return false;
  try {
    const { protocol, hostname } = new URL(origin);
    if (hostname === "localhost" || hostname === "127.0.0.1") return true;
    if (protocol !== "https:") return false;
    return ALLOWED_RETURN_ORIGIN_SUFFIXES.some((suf) => hostname.endsWith(suf));
  } catch {
    return false;
  }
}

// Train Solo welcome email (see soloWelcomeEmail.js for why it exists and
// how it's configured). Called by the app right after a Train Solo profile
// is created. Sends at most once per account: soloWelcomeEmails/{uid} is
// claimed with create(), which fails if it already exists, so a retry,
// double call or second device never sends a duplicate. Admin-only
// collection — firestore.rules has no client access to it. The address is
// the account's own verified sign-in email, never anything the caller
// passes in.
exports.sendSoloWelcomeEmail = onCall(async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Sign in required.");
  if (!smtpConfigured()) return { sent: false, reason: "not-configured" };

  const profile = await db.collection("soloUsers").doc(uid).get();
  if (!profile.exists) return { sent: false, reason: "no-profile" };
  const user = await getAuth().getUser(uid);
  if (!user.email) return { sent: false, reason: "no-email" };

  const marker = db.collection("soloWelcomeEmails").doc(uid);
  try {
    await marker.create({ uid, email: user.email, claimedAt: Date.now() });
  } catch (err) {
    if (err.code === 6 /* ALREADY_EXISTS */) return { sent: false, reason: "already-sent" };
    throw err;
  }
  try {
    await sendWelcomeEmail({ to: user.email, name: profile.data().name });
    await marker.update({ sentAt: Date.now() });
    return { sent: true };
  } catch (err) {
    // Release the claim so a later call can try again.
    await marker.delete().catch(() => {});
    console.error("sendSoloWelcomeEmail failed", uid, err.message);
    throw new HttpsError("internal", "Couldn't send the welcome email.");
  }
});

exports.createSoloCheckoutSession = onCall(async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Sign in required.");
  if (!stripeConfigured()) throw new HttpsError("failed-precondition", "Payments aren't configured yet.");

  const { programId, returnOrigin } = request.data || {};
  if (!programId || typeof programId !== "string") throw new HttpsError("invalid-argument", "programId is required.");
  if (!isAllowedReturnOrigin(returnOrigin)) throw new HttpsError("invalid-argument", "Invalid returnOrigin.");

  // Single programs stay on sale after subscriptions launch (owner decision
  // 2026-11-07, #186) for Free and Plus members. All Access already
  // includes every program, so it's never sold to them.
  if (solo.hasAllAccessNow(await soloEntitlementOf(uid))) return { includedWithAllAccess: true };

  const programSnap = await db.collection("soloPrograms").doc(programId).get();
  if (!programSnap.exists || programSnap.data().status !== "published") {
    throw new HttpsError("not-found", "That program isn't available.");
  }
  const program = programSnap.data();

  // Already owns it (and it's a real, non-refunded purchase) — no second
  // charge, just tell the client so it can route straight to My Training
  // the same way an already-owned program already does.
  const purchaseId = `${uid}_${programId}`;
  const existing = await db.collection("soloPurchases").doc(purchaseId).get();
  if (existing.exists && !existing.data().refunded) {
    return { alreadyOwned: true };
  }

  const stripe = getStripeClient();
  // One payable checkout per program (#158): an earlier one already paid →
  // owned (its webhook is on the way); still open → expired first.
  const slot = `program_${programId}`;
  if ((await solo.priorCheckout(db, stripe, uid, slot).catch(() => ({}))).alreadyPaid) return { alreadyOwned: true };
  let session;
  try {
    session = await stripe.checkout.sessions.create({
      mode: "payment",
      payment_method_types: ["card"],
      line_items: [
        {
          price_data: {
            currency: "aud",
            product_data: { name: program.name },
            unit_amount: program.priceCents,
          },
          quantity: 1,
        },
      ],
      // Read back by the webhook below — the ONLY thing that ties a
      // completed Stripe payment to which customer bought which program,
      // since the webhook has no other session of its own to trust.
      metadata: { soloUserId: uid, programId },
      // Back to this program's own page (#186), which confirms the payment
      // with the server straight away (confirmSoloProgramPurchase).
      success_url: `${returnOrigin}/solo/program/${encodeURIComponent(programId)}?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${returnOrigin}/solo/program/${encodeURIComponent(programId)}?checkout=cancelled`,
    });
  } catch (err) {
    // Without this, any Stripe-side rejection (a bad key, an account
    // restriction, an unsupported setting) surfaced as an opaque 500 to
    // the client with no way to tell what actually went wrong short of
    // reading Cloud Functions' own server logs. Stripe's own message is
    // safe to relay — it never includes the secret key itself.
    console.error("Stripe checkout session creation failed:", err.message);
    throw new HttpsError("internal", `Stripe error: ${err.message}`);
  }
  await solo.rememberCheckout(db, uid, slot, session.id).catch((err) => console.error("rememberCheckout failed", uid, err.message));

  return { url: session.url };
});

// Straight back from a program's Stripe checkout (#186): the app asks the
// server to confirm it, so the program unlocks at once instead of waiting
// for Stripe's webhook. Ownership still comes only from Stripe: the session
// is fetched from Stripe here, must belong to the caller and be PAID.
exports.confirmSoloProgramPurchase = onCall(async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Sign in required.");
  if (!stripeConfigured()) throw new HttpsError("failed-precondition", "Payments aren't configured yet.");
  const sessionId = request.data?.checkoutSessionId;
  if (typeof sessionId !== "string" || !/^cs_[A-Za-z0-9_]+$/.test(sessionId)) throw new HttpsError("invalid-argument", "Invalid checkout.");
  let session;
  try {
    session = await getStripeClient().checkout.sessions.retrieve(sessionId);
  } catch {
    throw new HttpsError("not-found", "That checkout wasn't found.");
  }
  if (session?.metadata?.soloUserId !== uid) throw new HttpsError("permission-denied", "That checkout belongs to another account.");
  const programId = session.metadata?.programId || null;
  const r = await solo.recordProgramPurchase(db, session);
  if (r.skipped === "not paid") return { owned: false, pending: true, programId };
  if (r.skipped) throw new HttpsError("failed-precondition", "That isn't a program checkout.");
  return { owned: true, programId };
});

// Stripe calls this directly (not the client) once a payment genuinely
// completes — this is the only code path in the whole app allowed to
// create a soloPurchases doc now (see firestore.rules' soloPurchases
// create rule, now `if false`). Runs with the Admin SDK, so it bypasses
// Firestore rules entirely; everything it writes is trusted because the
// signature check below already proved the request really came from
// Stripe, not a browser pretending to be the webhook.
const SUBSCRIPTION_EVENTS = new Set([
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
  "invoice.paid",
  "invoice.payment_failed",
]);

exports.soloStripeWebhook = onRequest(async (req, res) => {
  if (!stripeConfigured() || !process.env.STRIPE_WEBHOOK_SECRET || process.env.STRIPE_WEBHOOK_SECRET === "not-configured-yet") {
    res.status(503).send("Payments aren't configured yet.");
    return;
  }
  const stripe = getStripeClient();
  const signature = req.headers["stripe-signature"];
  let event;
  try {
    // req.rawBody: the Functions Framework preserves the raw request body
    // specifically for this — Stripe's signature is computed over the
    // exact bytes it sent, so verifying against anything JSON-parsed
    // (even if byte-identical once stringified) would fail.
    event = stripe.webhooks.constructEvent(req.rawBody, signature, process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    console.error("Stripe webhook signature verification failed:", err.message);
    res.status(400).send(`Webhook signature verification failed: ${err.message}`);
    return;
  }

  try {
    if (SUBSCRIPTION_EVENTS.has(event.type)) {
      // Train Solo Plus / All Access (functions/soloSubscriptions.js): re-read
      // the customer's subscriptions from Stripe and rewrite their
      // entitlement — a failed payment (past_due) or a cancellation that's
      // run out reads as Free straight away.
      const obj = event.data.object;
      const customerId = typeof obj.customer === "string" ? obj.customer : obj.customer?.id;
      const uid = obj.metadata?.soloUserId || obj.subscription_details?.metadata?.soloUserId || obj.client_reference_id || null;
      await solo.syncStripeCustomer(db, stripe, customerId, uid);
    } else if (event.type === "checkout.session.completed") {
      const session = event.data.object;
      const soloUserId = session.metadata?.soloUserId;
      const programId = session.metadata?.programId;
      if (session.mode === "subscription") {
        await solo.syncStripeCustomer(db, stripe, session.customer, session.client_reference_id || soloUserId || null);
      } else if (soloUserId && programId) {
        // Paid single program (#186): recorded once, never reset by a
        // repeated or late delivery (recordProgramPurchase).
        const r = await solo.recordProgramPurchase(db, session);
        if (r.skipped) console.warn("program checkout not recorded:", session.id, r.skipped);
      } else {
        console.error("checkout.session.completed missing soloUserId/programId metadata:", session.id);
      }
    } else if (event.type === "checkout.session.async_payment_succeeded") {
      // A delayed payment method that has now cleared (#186).
      await solo.recordProgramPurchase(db, event.data.object);
    } else if (event.type === "charge.refunded") {
      const charge = event.data.object;
      const paymentIntentId = typeof charge.payment_intent === "string" ? charge.payment_intent : null;
      // Partial refunds send this event too; only a full refund takes the
      // program away (#214).
      if (paymentIntentId && solo.chargeFullyRefunded(charge)) {
        const snap = await db.collection("soloPurchases").where("stripePaymentIntentId", "==", paymentIntentId).limit(1).get();
        if (!snap.empty) {
          await snap.docs[0].ref.update({ refunded: true, refundedAt: Date.now() });
        }
      }
    }
  } catch (err) {
    // 500 so Stripe delivers it again (#158). Every handler above re-reads
    // or merges (syncStripeCustomer re-reads the customer's subscriptions;
    // the purchase write is keyed and merged), so a retry can't double
    // anything — while acking a failed one left a payment, renewal, failed
    // payment or cancel never reaching the member's entitlement. Stripe
    // stops retrying by itself after a few days.
    console.error("Error handling Stripe webhook event:", event.type, err.message);
    res.status(500).send("Processing failed");
    return;
  }

  res.json({ received: true });
});

// ---------------------------------------------------------------------
// Train Solo subscriptions: Free / Plus / All Access (ROADMAP.txt step 2,
// logic in soloSubscriptions.js). Website purchases go through Stripe
// (below); iPhone purchases through Apple + RevenueCat (1.0.4's native
// bridge) and soloRevenueCatWebhook.
// ---------------------------------------------------------------------
const solo = require("./soloSubscriptions");

async function soloEntitlementOf(uid) {
  const snap = await db.collection("soloEntitlements").doc(uid).get();
  return snap.exists ? snap.data() : {};
}

// Website subscription checkout. Returns { url } for a new Stripe Checkout,
// or { changed: true } after moving an existing Stripe subscription to the
// new plan (charged/credited pro rata), or { already: "stripe"|"apple" } /
// { manageInApple: true } when there's nothing to buy here.
exports.createSoloSubscriptionCheckout = onCall(async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Sign in required.");
  if (!stripeConfigured()) throw new HttpsError("failed-precondition", "Payments aren't configured yet.");
  const { plan, returnOrigin } = request.data || {};
  if (!solo.PLANS[plan]) throw new HttpsError("invalid-argument", "Unknown plan.");
  if (!isAllowedReturnOrigin(returnOrigin)) throw new HttpsError("invalid-argument", "Invalid returnOrigin.");
  const profile = await db.collection("soloUsers").doc(uid).get();
  if (!profile.exists) throw new HttpsError("failed-precondition", "Finish setting up your account first.");

  const entitlement = await soloEntitlementOf(uid);
  const decision = solo.checkoutDecision(entitlement, plan);
  if (decision.action === "already") return { already: decision.store };
  if (decision.action === "apple") return { manageInApple: true };

  const stripe = getStripeClient();
  try {
    const priceId = await solo.ensurePrice(stripe, plan);
    if (decision.action === "change") {
      const sub = await stripe.subscriptions.retrieve(decision.subscriptionId);
      await stripe.subscriptions.update(sub.id, {
        items: [{ id: sub.items.data[0].id, price: priceId }],
        proration_behavior: "always_invoice",
        cancel_at_period_end: false,
        metadata: { ...sub.metadata, soloUserId: uid, plan },
      });
      await solo.syncStripeCustomer(db, stripe, typeof sub.customer === "string" ? sub.customer : sub.customer.id, uid);
      return { changed: true };
    }
    // One payable subscription checkout per account (#158).
    if ((await solo.priorCheckout(db, stripe, uid, "subscription").catch(() => ({}))).alreadyPaid) return { already: "stripe" };
    const user = await getAuth().getUser(uid);
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      line_items: [{ price: priceId, quantity: 1 }],
      client_reference_id: uid,
      ...(entitlement.stripeCustomerId ? { customer: entitlement.stripeCustomerId } : { customer_email: user.email || undefined }),
      subscription_data: {
        metadata: { soloUserId: uid, plan },
        ...(decision.trialDays > 0 ? { trial_period_days: decision.trialDays } : {}),
      },
      metadata: { soloUserId: uid, plan },
      allow_promotion_codes: true,
      // session_id: the app unlocks from this checkout at once (#181).
      success_url: `${returnOrigin}/solo/home?subscribed=${encodeURIComponent(plan)}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${returnOrigin}/solo/home?subscribe=cancelled`,
    });
    await solo.rememberCheckout(db, uid, "subscription", session.id).catch((err) => console.error("rememberCheckout failed", uid, err.message));
    return { url: session.url };
  } catch (err) {
    console.error("createSoloSubscriptionCheckout failed:", err.message);
    throw new HttpsError("internal", `Stripe error: ${err.message}`);
  }
});

// Stripe's hosted page to update the card, see invoices or cancel (website
// subscribers only; Apple subscribers manage theirs in iPhone Settings).
exports.createSoloBillingPortal = onCall(async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Sign in required.");
  if (!stripeConfigured()) throw new HttpsError("failed-precondition", "Payments aren't configured yet.");
  const { returnOrigin } = request.data || {};
  if (!isAllowedReturnOrigin(returnOrigin)) throw new HttpsError("invalid-argument", "Invalid returnOrigin.");
  const { stripeCustomerId } = await soloEntitlementOf(uid);
  if (!stripeCustomerId) throw new HttpsError("failed-precondition", "No website subscription on this account.");
  try {
    const session = await getStripeClient().billingPortal.sessions.create({ customer: stripeCustomerId, return_url: `${returnOrigin}/solo/home?soloTab=profile&billing=returned` });
    return { url: session.url };
  } catch (err) {
    console.error("createSoloBillingPortal failed:", err.message);
    throw new HttpsError("internal", `Stripe error: ${err.message}`);
  }
});

// Re-reads the customer's subscriptions from both stores now — called by the
// app right after an in-app purchase or restore (the webhook can lag), and
// from Profile's "Restore purchases".
exports.syncSoloEntitlement = onCall(async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Sign in required.");
  try {
    await solo.syncApple(db, uid);
    let { stripeCustomerId } = await soloEntitlementOf(uid);
    // Straight back from a website checkout (#181): the checkout names the
    // customer before Stripe's webhook has stored it on the entitlement.
    const checkoutSessionId = request.data?.checkoutSessionId;
    if (checkoutSessionId && stripeConfigured()) {
      const fromCheckout = await solo.customerFromCheckout(getStripeClient(), checkoutSessionId, uid);
      if (fromCheckout) stripeCustomerId = fromCheckout;
    }
    if (stripeCustomerId && stripeConfigured()) await solo.syncStripeCustomer(db, getStripeClient(), stripeCustomerId, uid);
  } catch (err) {
    console.error("syncSoloEntitlement failed:", uid, err.message);
    throw new HttpsError("internal", "Couldn't check your subscription — try again.");
  }
  return { tier: (await soloEntitlementOf(uid)).tier || "free" };
});

// Account deletion: a website subscription is cancelled now (so a deleted
// account is never charged again) and the entitlement removed. An Apple
// subscription can only be cancelled by the customer in iPhone Settings —
// the app tells them so before they delete.
exports.cancelSoloSubscriptionsForDeletion = onCall(async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Sign in required.");
  const { stripeCustomerId } = await soloEntitlementOf(uid);
  if (stripeCustomerId && stripeConfigured()) {
    const stripe = getStripeClient();
    const subs = await stripe.subscriptions.list({ customer: stripeCustomerId, status: "all", limit: 20 });
    for (const sub of subs.data) {
      if (sub.metadata?.soloUserId === uid && !["canceled", "incomplete_expired"].includes(sub.status)) {
        await stripe.subscriptions.cancel(sub.id);
      }
    }
  }
  await db.collection("soloEntitlements").doc(uid).delete();
  await db.collection("soloCheckoutSessions").doc(uid).delete().catch(() => {});
  return { ok: true };
});

// RevenueCat → us, for every Apple subscription event (purchase, renewal,
// cancellation, billing issue, expiry, refund, transfer). RevenueCat sends
// the Authorization header value set in its dashboard; anything else is
// rejected. The event only says WHO changed — their current entitlements
// are then read from RevenueCat's API (syncApple), so a replayed, reordered
// or forged-looking event can never grant more than RevenueCat itself says.
exports.soloRevenueCatWebhook = onRequest(async (req, res) => {
  const expected = process.env.REVENUECAT_WEBHOOK_AUTH;
  if (!solo.revenueCatConfigured() || !expected || expected === "not-configured-yet") {
    res.status(503).send("Not configured.");
    return;
  }
  if (req.method !== "POST" || req.headers.authorization !== expected) {
    res.status(401).send("Unauthorized");
    return;
  }
  const ev = req.body?.event || {};
  const ids = new Set([ev.app_user_id, ev.original_app_user_id, ...(ev.transferred_from || []), ...(ev.transferred_to || [])]);
  for (const id of ids) {
    if (typeof id !== "string" || !id || id.startsWith("$RCAnonymousID")) continue;
    try {
      await solo.syncApple(db, id);
    } catch (err) {
      // 500 so RevenueCat retries later.
      console.error("RevenueCat sync failed:", id, err.message);
      res.status(500).send("Sync failed");
      return;
    }
  }
  res.json({ received: true });
});

// Free: 3 saved sessions, checked on the server too (#159,
// functions/soloSessionLimit.js) — the app's own limit can be skipped with a
// direct write, and rules can't count documents.
const { onDocumentCreated } = require("firebase-functions/v2/firestore");
const { enforceFreeSessionLimit } = require("./soloSessionLimit");
exports.soloFreeSessionLimit = onDocumentCreated("soloCustomSessions/{id}", async (event) => {
  if (!event.data) return;
  try {
    await enforceFreeSessionLimit(db, event.data);
  } catch (err) {
    console.error("soloFreeSessionLimit failed", event.params?.id, err.message);
  }
});

// Train Solo training partners (#234, functions/soloPartners.js): the Team
// week activity docs and "your move" pushes. Best-effort, never retried.
const { onDocumentWritten, onDocumentDeleted } = require("firebase-functions/v2/firestore");
const soloPartners = require("./soloPartners");
exports.soloPartnerLogWritten = onDocumentWritten("soloWorkoutLogs/{id}", async (event) => {
  try {
    await soloPartners.onSoloLogWritten(db, messaging, {
      before: event.data?.before?.exists ? event.data.before.data() : null,
      after: event.data?.after?.exists ? event.data.after.data() : null,
      logId: event.params.id,
    });
  } catch (err) {
    console.error("soloPartnerLogWritten failed", event.params?.id, err.message);
  }
});
exports.soloPartnerPairCreated = onDocumentCreated("soloPartners/{id}", async (event) => {
  if (!event.data) return;
  try {
    await soloPartners.onPairCreated(db, messaging, event.data);
  } catch (err) {
    console.error("soloPartnerPairCreated failed", event.params?.id, err.message);
  }
});
exports.soloPartnerUserDeleted = onDocumentDeleted("soloUsers/{uid}", async (event) => {
  try {
    await soloPartners.onSoloUserDeleted(db, event.params.uid);
  } catch (err) {
    console.error("soloPartnerUserDeleted failed", event.params?.uid, err.message);
  }
});

// Coach console → Train Solo → Subscriptions: add or remove a test account
// (by its Train Solo email) that sees the tiers before launch.
exports.setSoloTestAccount = onCall(async (request) => {
  await requireCoach(request.auth?.uid);
  const email = String(request.data?.email || "").trim().toLowerCase();
  const add = request.data?.add !== false;
  if (!email) throw new HttpsError("invalid-argument", "Enter the account's email.");
  let user;
  try {
    user = await adminAuth.getUserByEmail(email);
  } catch {
    throw new HttpsError("not-found", "No account with that email.");
  }
  const profile = await db.collection("soloUsers").doc(user.uid).get();
  if (!profile.exists) throw new HttpsError("not-found", "That email isn't a Train Solo account.");
  const { FieldValue } = require("firebase-admin/firestore");
  const op = add ? FieldValue.arrayUnion : FieldValue.arrayRemove;
  await db.collection("settings").doc("soloMonetisation").set({ testUids: op(user.uid), testEmails: op(email) }, { merge: true });
  return { ok: true, uid: user.uid };
});
