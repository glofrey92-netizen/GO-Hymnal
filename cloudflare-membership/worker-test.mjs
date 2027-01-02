import worker from "./worker.mjs";
import assert from "node:assert/strict";

const DAY = 86400000;
const createdAt = Date.now() - 2 * DAY;
const validAuthTime = Math.floor(Date.now() / 1000) - 3600;
const records = new Map();

function makeToken(authTime, identity) {
  const payload = Buffer.from(
    JSON.stringify({ auth_time: authTime, identity })
  ).toString("base64url");

  return `header.${payload}.signature`;
}

const tokenA = makeToken(validAuthTime, "account-A");
const tokenB = makeToken(validAuthTime, "account-B");
const revokedToken = makeToken(validAuthTime, "account-C");

const DB = {
  prepare(sql) {
    return {
      async run() {
        return {};
      },
      bind(...values) {
        return {
          async run() {
            if (sql.includes("INSERT OR IGNORE")) {
              const [uid, created, start, end, updated] = values;
              if (!records.has(uid)) {
                records.set(uid, {
                  uid,
                  created_at: created,
                  trial_start_at: start,
                  trial_end_at: end,
                  subscription_status: "none",
                  subscription_expiry_at: null,
                  updated_at: updated,
                });
              }
            } else if (sql.includes("DELETE FROM memberships")) {
              records.delete(values[0]);
            } else if (sql.includes("UPDATE memberships")) {
              const [status, expiry, updated, uid] = values;
              const record = records.get(uid);
              if (record) {
                record.subscription_status = status;
                record.subscription_expiry_at = expiry;
                record.updated_at = updated;
              }
            }
            return {};
          },

          async first() {
            return records.get(values[0]) || null;
          },
        };
      },
    };
  },
};

globalThis.fetch = async (_url, options) => {
  const { idToken } = JSON.parse(options.body);

  if (idToken === "bad-token") {
    return new Response("{}", { status: 400 });
  }

  const accounts = {
    [tokenA]: {
      localId: "user-A",
      createdAt: String(createdAt),
      validSince: String(validAuthTime - 3600),
      disabled: false,
    },

    [tokenB]: {
      localId: "user-B",
      createdAt: String(createdAt),
      validSince: String(validAuthTime - 3600),
      disabled: false,
    },

    [revokedToken]: {
      localId: "user-C",
      createdAt: String(createdAt),
      validSince: String(validAuthTime + 60),
      disabled: false,
    },
  };

  const account = accounts[idToken];

  return new Response(
    JSON.stringify({ users: account ? [account] : [] }),
    { status: 200 }
  );
};

const env = {
  FIREBASE_API_KEY: "test-key",
  DB,
  INTERNAL_API_SECRET: "internal-test-secret",
};

async function request(
  token,
  method = "POST",
  path = "/membershipStatus"
) {
  const headers = token
    ? { Authorization: `Bearer ${token}` }
    : {};

  return worker.fetch(
    new Request(`https://test.local${path}`, {
      method,
      headers,
    }),
    env
  );
}

function pass(label) {
  console.log("PASS:", label);
}

let response = await request(null);
assert.equal(response.status, 401);
pass("Missing authentication is rejected");

response = await request(tokenA, "GET");
assert.equal(response.status, 405);
pass("Non-POST requests are rejected");

response = await request(tokenA, "POST", "/wrong");
assert.equal(response.status, 404);
pass("Unknown paths are rejected");

response = await request("bad-token");
assert.equal(response.status, 401);
pass("Invalid Firebase token is rejected");

response = await request("not-a-jwt");
assert.equal(response.status, 401);
pass("Malformed session token is rejected");

response = await request(revokedToken);
assert.equal(response.status, 401);
pass("Token older than Firebase validSince is rejected");

response = await request(tokenA);
assert.equal(response.status, 200);

const first = await response.json();

assert.equal(first.uid, "user-A");
assert.equal(first.entitlementStatus, "trial");
assert.equal(first.isTrialActive, true);

assert.equal(
  Date.parse(first.trialEndAt) - Date.parse(first.trialStartAt),
  28 * DAY
);

pass("Account A receives an exact 28-day trial");

response = await request(tokenA);
const repeated = await response.json();

assert.equal(repeated.trialStartAt, first.trialStartAt);
assert.equal(repeated.trialEndAt, first.trialEndAt);

pass("Repeated sync does not reset trial dates");

response = await request(tokenB);
const second = await response.json();

assert.equal(second.uid, "user-B");
assert.equal(second.entitlementStatus, "trial");
assert.equal(records.size, 2);
assert.notEqual(first.uid, second.uid);

pass("Account B receives a separate membership record");

// Internal operations require the server-to-server secret.
response = await worker.fetch(
  new Request("https://test.local/internal/admin/membership", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      actorUid: "admin-A",
      targetUid: "user-A",
      subscriptionStatus: "active",
      subscriptionExpiryAt: new Date(Date.now() + 10 * DAY).toISOString(),
    }),
  }),
  env
);
assert.equal(response.status, 401);
pass("Internal membership administration rejects requests without the secret");

response = await worker.fetch(
  new Request("https://test.local/internal/admin/membership", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Worker-Secret": "internal-test-secret",
    },
    body: JSON.stringify({
      actorUid: "admin-A",
      targetUid: "user-A",
      subscriptionStatus: "active",
      subscriptionExpiryAt: new Date(Date.now() + 10 * DAY).toISOString(),
    }),
  }),
  env
);
assert.equal(response.status, 200);
assert.equal(records.get("user-A").subscription_status, "active");
pass("Protected administrator route updates a membership");

response = await worker.fetch(
  new Request("https://test.local/internal/deleteMembership", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Worker-Secret": "internal-test-secret",
    },
    body: JSON.stringify({ uid: "user-A" }),
  }),
  env
);
assert.equal(response.status, 200);
assert.equal(records.has("user-A"), false);
pass("Protected account cleanup removes only the specified membership");

console.log("\nALL WORKER TESTS PASSED.");
