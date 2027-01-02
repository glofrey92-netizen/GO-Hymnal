const { setGlobalOptions } = require("firebase-functions");
const { defineSecret } = require("firebase-functions/params");
const { timingSafeEqual } = require("node:crypto");
const { onRequest } = require("firebase-functions/v2/https");
const logger = require("firebase-functions/logger");
const { initializeApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const {
  getFirestore,
  Timestamp,
  FieldValue,
} = require("firebase-admin/firestore");

initializeApp();

const db = getFirestore();
const auth = getAuth();
const TRIAL_DAYS = 28;

setGlobalOptions({ maxInstances: 10 });

function timestampToMillis(value) {
  if (value && typeof value.toMillis === "function") {
    return value.toMillis();
  }
  return null;
}

function toIso(value) {
  const millis = timestampToMillis(value);
  return millis === null ? null : new Date(millis).toISOString();
}

exports.membershipStatus = onRequest(
  {
    region: "us-central1",
    cors: true,
  },
  async (req, res) => {
    res.set("Cache-Control", "no-store");

    if (req.method !== "POST") {
      return res.status(405).json({
        error: "Method not allowed.",
      });
    }

    try {
      const authorization = req.get("Authorization") || "";

      if (!authorization.startsWith("Bearer ")) {
        return res.status(401).json({
          error: "Authentication is required.",
        });
      }

      const token = authorization.substring(7).trim();

      if (!token) {
        return res.status(401).json({
          error: "Authentication token is missing.",
        });
      }

      const decoded = await auth.verifyIdToken(token, true);
      const uid = decoded.uid;

      const account = await auth.getUser(uid);

      if (!account.metadata.creationTime) {
        throw new Error("Account creation time is unavailable.");
      }

      const accountCreatedAt = new Date(
        account.metadata.creationTime
      );

      const accountCreatedMillis = accountCreatedAt.getTime();

      if (!Number.isFinite(accountCreatedMillis)) {
        throw new Error("Invalid account creation time.");
      }

      const userRef = db.collection("users").doc(uid);

      const membership = await db.runTransaction(async transaction => {
        const snapshot = await transaction.get(userRef);

        const existing = snapshot.exists ? snapshot.data() : {};

        const storedStart = timestampToMillis(
          existing.trialStartAt
        );

        const storedEnd = timestampToMillis(
          existing.trialEndAt
        );

        const startMillis =
          storedStart !== null
            ? storedStart
            : accountCreatedMillis;

        const endMillis =
          storedEnd !== null
            ? storedEnd
            : startMillis + TRIAL_DAYS * 24 * 60 * 60 * 1000;

        const trialStartAt =
          Timestamp.fromMillis(startMillis);

        const trialEndAt =
          Timestamp.fromMillis(endMillis);

        const data = {
          uid,
          createdAt:
            existing.createdAt ||
            Timestamp.fromDate(accountCreatedAt),
          trialStartAt,
          trialEndAt,
          subscriptionStatus:
            existing.subscriptionStatus || "none",
          subscriptionExpiryAt:
            existing.subscriptionExpiryAt || null,
          schemaVersion: 1,
          updatedAt: FieldValue.serverTimestamp(),
        };

        transaction.set(userRef, data, { merge: true });

        return {
          trialStartAt,
          trialEndAt,
          subscriptionStatus: data.subscriptionStatus,
          subscriptionExpiryAt: data.subscriptionExpiryAt,
        };
      });

      const now = Date.now();

      const trialStartMillis =
        timestampToMillis(membership.trialStartAt);

      const trialEndMillis =
        timestampToMillis(membership.trialEndAt);

      const subscriptionExpiryMillis =
        timestampToMillis(membership.subscriptionExpiryAt);

      const subscriptionActive =
        membership.subscriptionStatus === "active" &&
        subscriptionExpiryMillis !== null &&
        subscriptionExpiryMillis > now;

      const trialActive =
        trialEndMillis !== null &&
        now < trialEndMillis;

      const trialDaysRemaining = trialActive
        ? Math.max(
            0,
            Math.ceil(
              (trialEndMillis - now) / (24 * 60 * 60 * 1000)
            )
          )
        : 0;

      let entitlementStatus = "expired";

      if (subscriptionActive) {
        entitlementStatus = "active_subscription";
      } else if (trialActive) {
        entitlementStatus = "trial";
      }

      return res.status(200).json({
        uid,
        trialStartAt: toIso(membership.trialStartAt),
        trialEndAt: toIso(membership.trialEndAt),
        trialDaysRemaining,
        isTrialActive: trialActive,
        subscriptionStatus: membership.subscriptionStatus,
        subscriptionExpiryAt: toIso(
          membership.subscriptionExpiryAt
        ),
        entitlementStatus,
      });

    } catch (error) {
      logger.error("Membership status request failed", error);

      const code = error.code || "";

      if (
        code === "auth/id-token-expired" ||
        code === "auth/invalid-id-token" ||
        code === "auth/id-token-revoked" ||
        code === "auth/user-disabled" ||
        code === "auth/argument-error"
      ) {
        return res.status(401).json({
          error: "Your session is invalid. Please sign in again.",
        });
      }

      return res.status(500).json({
        error: "Unable to retrieve membership information.",
      });
    }
  }
);


// Cloudflare D1 remains the single source of truth for membership.
// These server-only secrets are never shipped to the Android client.
const MEMBERSHIP_WORKER_SECRET = defineSecret("MEMBERSHIP_WORKER_SECRET");
const SUPER_ADMIN_BOOTSTRAP_SECRET = defineSecret("SUPER_ADMIN_BOOTSTRAP_SECRET");
const MEMBERSHIP_WORKER_URL =
  "https://go-hymnal-membership.glofrey92.workers.dev";

function sendMethodError(res) {
  return res.status(405).json({ error: "Method not allowed." });
}

function readBearerToken(req) {
  const authorization = req.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ")) return "";
  return authorization.slice(7).trim();
}

async function verifyRecentUser(req) {
  const token = readBearerToken(req);
  if (!token) {
    const error = new Error("Authentication is required.");
    error.status = 401;
    throw error;
  }

  const decoded = await auth.verifyIdToken(token, true);
  const now = Math.floor(Date.now() / 1000);
  const authTime = Number(decoded.auth_time);

  if (
    !Number.isFinite(authTime) ||
    authTime <= 0 ||
    authTime > now + 60 ||
    now - authTime > 5 * 60
  ) {
    const error = new Error(
      "For security, please sign in again before continuing."
    );
    error.status = 401;
    throw error;
  }

  return { token, decoded };
}

function constantTimeSecretMatch(provided, expected) {
  if (typeof provided !== "string" || typeof expected !== "string") {
    return false;
  }
  const left = Buffer.from(provided, "utf8");
  const right = Buffer.from(expected, "utf8");
  if (left.length !== right.length || left.length === 0) return false;
  return timingSafeEqual(left, right);
}

async function callMembershipWorker(path, payload) {
  const response = await fetch(`${MEMBERSHIP_WORKER_URL}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Worker-Secret": MEMBERSHIP_WORKER_SECRET.value(),
    },
    body: JSON.stringify(payload),
  });

  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(
      result.error || "The membership service could not complete the request."
    );
    error.status = response.status;
    throw error;
  }
  return result;
}

// Account deletion is deliberately ordered so that a failed remote cleanup
// never results in deleting the Firebase Authentication account.
exports.deleteAccount = onRequest(
  {
    region: "us-central1",
    cors: true,
    secrets: [MEMBERSHIP_WORKER_SECRET],
  },
  async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (req.method !== "POST") return sendMethodError(res);

    try {
      const { decoded } = await verifyRecentUser(req);
      const uid = decoded.uid;

      // The UID comes only from the verified Firebase ID token.
      await callMembershipWorker("/internal/deleteMembership", { uid });

      // Remove any server-side account document and all its subcollections.
      const userRef = db.collection("users").doc(uid);
      await db.recursiveDelete(userRef);

      await auth.deleteUser(uid);

      return res.status(200).json({ success: true });
    } catch (error) {
      logger.error("Secure account deletion failed", error);
      return res.status(error.status || 500).json({
        error: error.status
          ? error.message
          : "Account deletion could not be completed. Your account has not been deleted.",
      });
    }
  }
);

// One-time bootstrap. The designated account must authenticate, have a
// verified email, and provide a high-entropy secret held only in Secret Manager.
exports.bootstrapSuperAdmin = onRequest(
  {
    region: "us-central1",
    cors: true,
    secrets: [SUPER_ADMIN_BOOTSTRAP_SECRET],
  },
  async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (req.method !== "POST") return sendMethodError(res);

    let uid = "";
    try {
      const { decoded } = await verifyRecentUser(req);
      uid = decoded.uid;

      if (
        String(decoded.email || "").trim().toLowerCase() !==
          "glofrey92@gmail.com" ||
        decoded.email_verified !== true
      ) {
        return res.status(403).json({
          error: "This account is not authorized for Super Administrator setup.",
        });
      }

      const suppliedSecret = String(req.body?.bootstrapSecret || "");
      const expectedSecret = SUPER_ADMIN_BOOTSTRAP_SECRET.value();

      if (!constantTimeSecretMatch(suppliedSecret, expectedSecret)) {
        return res.status(403).json({
          error: "The one-time administrator setup code is invalid.",
        });
      }

      const account = await auth.getUser(uid);
      if (
        account.disabled ||
        account.email?.toLowerCase() !== "glofrey92@gmail.com" ||
        account.emailVerified !== true
      ) {
        return res.status(403).json({
          error: "The designated verified account could not be confirmed.",
        });
      }

      const bootstrapRef = db.collection("_system").doc("superAdminBootstrap");
      await db.runTransaction(async transaction => {
        const snapshot = await transaction.get(bootstrapRef);
        if (snapshot.exists) {
          const error = new Error(
            "Super Administrator setup has already been used."
          );
          error.status = 409;
          throw error;
        }
        transaction.create(bootstrapRef, {
          status: "in_progress",
          uid,
          startedAt: FieldValue.serverTimestamp(),
        });
      });

      try {
        await auth.setCustomUserClaims(uid, {
          ...(account.customClaims || {}),
          superAdmin: true,
        });

        await bootstrapRef.set({
          status: "completed",
          uid,
          completedAt: FieldValue.serverTimestamp(),
        }, { merge: true });
      } catch (error) {
        const snapshot = await bootstrapRef.get().catch(() => null);
        if (
          snapshot?.exists &&
          snapshot.data()?.status === "in_progress" &&
          snapshot.data()?.uid === uid
        ) {
          await bootstrapRef.delete().catch(() => {});
        }
        throw error;
      }

      return res.status(200).json({ success: true });
    } catch (error) {
      logger.error("Super Administrator bootstrap failed", error);
      return res.status(error.status || 500).json({
        error: error.status
          ? error.message
          : "Super Administrator setup could not be completed.",
      });
    }
  }
);

// All membership administration is gated by a verified Firebase custom claim.
// The Cloudflare Worker accepts these updates only from this trusted backend.
exports.adminMembership = onRequest(
  {
    region: "us-central1",
    cors: true,
    secrets: [MEMBERSHIP_WORKER_SECRET],
  },
  async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (req.method !== "POST") return sendMethodError(res);

    try {
      const token = readBearerToken(req);
      if (!token) {
        return res.status(401).json({ error: "Authentication is required." });
      }

      const decoded = await auth.verifyIdToken(token, true);
      if (decoded.superAdmin !== true) {
        return res.status(403).json({ error: "Super Administrator access is required." });
      }

      const targetIdentity = String(req.body?.targetIdentity || "").trim();
      const subscriptionStatus = req.body?.subscriptionStatus;
      const subscriptionExpiryAt =
        req.body?.subscriptionExpiryAt ?? null;

      if (
        !targetIdentity ||
        targetIdentity.length > 320 ||
        !["active", "none"].includes(subscriptionStatus)
      ) {
        return res.status(400).json({ error: "Invalid membership update." });
      }

      // Resolve an email address to its Firebase UID on the trusted backend.
      const targetAccount = targetIdentity.includes("@")
        ? await auth.getUserByEmail(targetIdentity.toLowerCase())
        : await auth.getUser(targetIdentity);
      const targetUid = targetAccount.uid;

      let expiry = null;
      if (subscriptionStatus === "active") {
        const millis = typeof subscriptionExpiryAt === "string"
          ? Date.parse(subscriptionExpiryAt)
          : NaN;
        if (!Number.isFinite(millis) || millis <= Date.now()) {
          return res.status(400).json({
            error: "An active subscription requires a future expiry date.",
          });
        }
        expiry = new Date(millis).toISOString();
      } else if (subscriptionExpiryAt !== null) {
        return res.status(400).json({
          error: "A cancelled subscription cannot have an expiry date.",
        });
      }

      const result = await callMembershipWorker(
        "/internal/admin/membership",
        {
          actorUid: decoded.uid,
          targetUid,
          subscriptionStatus,
          subscriptionExpiryAt: expiry,
        }
      );

      return res.status(200).json(result);
    } catch (error) {
      logger.error("Administrator membership update failed", error);
      return res.status(error.status || 500).json({
        error: error.status
          ? error.message
          : "Membership administration could not be completed.",
      });
    }
  }
);
