const AUTH = "http://127.0.0.1:9099";
const DB = "http://127.0.0.1:8080";
const FN = "http://127.0.0.1:5001/go-hymnal/us-central1";
const PROJECT = "go-hymnal";
const TRIAL_MS = 28 * 24 * 60 * 60 * 1000;

import { createRequire } from "node:module";
const require = createRequire(new URL("./functions/package.json", import.meta.url));
const { initializeApp } = require("firebase-admin/app");
const { getFirestore, Timestamp } = require("firebase-admin/firestore");

initializeApp({ projectId: PROJECT });

const db = getFirestore();

async function createUser(email) {
  const response = await fetch(
    `${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email,
        password: "TestPassword123!",
        returnSecureToken: true
      })
    }
  );

  const data = await response.json();
  if (!response.ok) throw new Error(JSON.stringify(data));

  return { uid: data.localId, token: data.idToken };
}

async function getAccountCreationTime(token) {
  const response = await fetch(
    `${AUTH}/identitytoolkit.googleapis.com/v1/accounts:lookup?key=fake-api-key`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken: token })
    }
  );

  const data = await response.json();
  if (!response.ok) throw new Error(JSON.stringify(data));

  return Number(data.users[0].createdAt);
}

async function getMembership(user) {
  const response = await fetch(`${FN}/membershipStatus`, {
    method: "POST",
    headers: { Authorization: `Bearer ${user.token}` }
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(`Membership request failed: ${JSON.stringify(data)}`);
  }

  return data;
}

function assert(condition, message) {
  if (!condition) throw new Error(`FAIL: ${message}`);
  console.log(`PASS: ${message}`);
}

async function main() {
  const owner = await createUser("rules-owner@example.com");
  const stranger = await createUser("rules-stranger@example.com");
  const subscriber = await createUser("rules-subscriber@example.com");
  const expiredUser = await createUser("rules-expired@example.com");

  console.log("Four emulator test accounts created.");

  const ownerCreatedAt = await getAccountCreationTime(owner.token);
  const strangerCreatedAt = await getAccountCreationTime(stranger.token);

  const ownerMembership = await getMembership(owner);
  const strangerMembership = await getMembership(stranger);

  console.log("Initial membership records created.");

  const ownerStart = Date.parse(ownerMembership.trialStartAt);
  const ownerEnd = Date.parse(ownerMembership.trialEndAt);

  assert(
    Math.abs(ownerStart - ownerCreatedAt) <= 2000,
    "Owner trial starts at Firebase account creation time"
  );

  assert(
    ownerEnd - ownerStart === TRIAL_MS,
    "Owner trial duration is exactly 28 days"
  );

  assert(
    ownerMembership.isTrialActive === true &&
    ownerMembership.entitlementStatus === "trial",
    "New owner receives active trial entitlement"
  );

  assert(
    ownerMembership.trialDaysRemaining >= 1 &&
    ownerMembership.trialDaysRemaining <= 28,
    "Owner trial days remaining is within the valid range"
  );

  const strangerStart = Date.parse(strangerMembership.trialStartAt);
  const strangerEnd = Date.parse(strangerMembership.trialEndAt);

  assert(
    Math.abs(strangerStart - strangerCreatedAt) <= 2000,
    "Second user's trial starts at their own account creation time"
  );

  assert(
    strangerEnd - strangerStart === TRIAL_MS,
    "Second user's trial duration is exactly 28 days"
  );

  assert(
    ownerMembership.uid === owner.uid &&
    strangerMembership.uid === stranger.uid &&
    ownerMembership.uid !== strangerMembership.uid,
    "Each account receives its own membership identity"
  );

  // Repeated membership requests must preserve the original trial dates.
  const repeatedMembership = await getMembership(owner);

  assert(
    repeatedMembership.trialStartAt === ownerMembership.trialStartAt &&
    repeatedMembership.trialEndAt === ownerMembership.trialEndAt,
    "Repeated membership sync does not reset trial dates"
  );

  // Prepare an active subscription using the Admin SDK.
  await getMembership(subscriber);

  const subscriptionExpiry = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

  await db.doc(`users/${subscriber.uid}`).set({
    subscriptionStatus: "active",
    subscriptionExpiryAt: Timestamp.fromDate(subscriptionExpiry)
  }, { merge: true });

  const activeMembership = await getMembership(subscriber);

  assert(
    activeMembership.entitlementStatus === "active_subscription",
    "Valid active subscription receives subscription entitlement"
  );

  assert(
    activeMembership.subscriptionStatus === "active",
    "Active subscription status is preserved"
  );

  // Prepare an expired trial using past dates.
  await getMembership(expiredUser);

  const pastStart = new Date(Date.now() - 29 * 24 * 60 * 60 * 1000);
  const pastEnd = new Date(Date.now() - 24 * 60 * 60 * 1000);

  await db.doc(`users/${expiredUser.uid}`).set({
    trialStartAt: Timestamp.fromDate(pastStart),
    trialEndAt: Timestamp.fromDate(pastEnd),
    subscriptionStatus: "none",
    subscriptionExpiryAt: null
  }, { merge: true });

  const expiredMembership = await getMembership(expiredUser);

  assert(
    expiredMembership.isTrialActive === false,
    "Expired trial is no longer active"
  );

  assert(
    expiredMembership.entitlementStatus === "expired",
    "Expired trial without subscription receives expired entitlement"
  );

  // Firestore access control tests.
  const ownerUrl =
    `${DB}/v1/projects/${PROJECT}/databases/(default)/documents/users/${owner.uid}`;

  const strangerUrl =
    `${DB}/v1/projects/${PROJECT}/databases/(default)/documents/users/${stranger.uid}`;

  const tests = [
    {
      name: "Owner reads own record",
      request: () => fetch(ownerUrl, {
        headers: { Authorization: `Bearer ${owner.token}` }
      }),
      expected: 200
    },
    {
      name: "Another user cannot read owner's record",
      request: () => fetch(ownerUrl, {
        headers: { Authorization: `Bearer ${stranger.token}` }
      }),
      expected: 403
    },
    {
      name: "Owner cannot modify own membership record",
      request: () => fetch(
        `${ownerUrl}?updateMask.fieldPaths=uid`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${owner.token}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            fields: { uid: { stringValue: "tampered-value" } }
          })
        }
      ),
      expected: 403
    },
    {
      name: "Unauthenticated user cannot read membership record",
      request: () => fetch(ownerUrl),
      expected: 403
    },
    {
      name: "Second user reads only their own record",
      request: () => fetch(strangerUrl, {
        headers: { Authorization: `Bearer ${stranger.token}` }
      }),
      expected: 200
    }
  ];

  for (const test of tests) {
    const response = await test.request();

    console.log(`${test.name}: HTTP ${response.status}`);

    assert(
      response.status === test.expected,
      `${test.name} (expected HTTP ${test.expected})`
    );
  }

  const noToken = await fetch(`${FN}/membershipStatus`, {
    method: "POST"
  });

  assert(
    noToken.status === 401,
    "Membership endpoint rejects requests without an authentication token"
  );

  console.log("\nALL EXPANDED MEMBERSHIP AND FIRESTORE TESTS PASSED.");
}

main().catch(error => {
  console.error("\nTEST FAILED:", error.message);
  process.exitCode = 1;
});
