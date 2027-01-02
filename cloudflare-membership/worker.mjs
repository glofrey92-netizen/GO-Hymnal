const TRIAL_DAYS = 28;
const DAY_MS = 24 * 60 * 60 * 1000;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
    },
  });
}

function safeEqual(left, right) {
  if (typeof left !== "string" || typeof right !== "string") return false;
  const length = Math.max(left.length, right.length);
  let mismatch = left.length ^ right.length;
  for (let i = 0; i < length; i += 1) {
    mismatch |= (left.charCodeAt(i) || 0) ^ (right.charCodeAt(i) || 0);
  }
  return mismatch === 0;
}

async function requireInternalSecret(request, env) {
  const supplied = request.headers.get("X-Worker-Secret") || "";
  return Boolean(env.INTERNAL_API_SECRET) &&
    safeEqual(supplied, env.INTERNAL_API_SECRET);
}

async function handleMembershipStatus(request, env) {
  if (request.method !== "POST") {
    return json({ error: "Method not allowed." }, 405);
  }
  try {
      const authorization = request.headers.get("Authorization") || "";
      if (!authorization.startsWith("Bearer ")) {
        return json({ error: "Authentication is required." }, 401);
      }

      const token = authorization.slice(7).trim();
      if (!token) {
        return json({ error: "Authentication token is missing." }, 401);
      }

      if (!env.FIREBASE_API_KEY || !env.DB) {
        throw new Error("Worker configuration is incomplete.");
      }

      // Firebase validates the ID token and returns the account identity.
      const lookupResponse = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(env.FIREBASE_API_KEY)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ idToken: token }),
        }
      );

      if (!lookupResponse.ok) {
        return json({
          error: "Your session is invalid. Please sign in again.",
        }, 401);
      }

      const lookup = await lookupResponse.json();
      const account = lookup.users?.[0];

      if (!account || !account.localId || account.disabled) {
        return json({
          error: "This account is unavailable. Please sign in again.",
        }, 401);
      }

      // Firebase has already accepted this token through accounts:lookup.
      // Decode only to read auth_time; this is not independent verification.
      const tokenParts = token.split(".");
      if (tokenParts.length !== 3) {
        return json({
          error: "Your session is invalid. Please sign in again.",
        }, 401);
      }

      let tokenClaims;

      try {
        const encodedPayload = tokenParts[1]
          .replace(/-/g, "+")
          .replace(/_/g, "/")
          .padEnd(Math.ceil(tokenParts[1].length / 4) * 4, "=");

        tokenClaims = JSON.parse(atob(encodedPayload));
      } catch {
        return json({
          error: "Your session is invalid. Please sign in again.",
        }, 401);
      }

      const authTime = Number(tokenClaims.auth_time);
      const validSince = Number(account.validSince);

      if (
        !Number.isFinite(authTime) ||
        authTime <= 0 ||
        !Number.isFinite(validSince) ||
        validSince < 0 ||
        authTime < validSince
      ) {
        return json({
          error: "Your session is invalid. Please sign in again.",
        }, 401);
      }

      const uid = account.localId;
      const createdMillis = Number(account.createdAt);

      if (!Number.isFinite(createdMillis) || createdMillis <= 0) {
        throw new Error("Account creation time is unavailable.");
      }

      const createdAt = new Date(createdMillis).toISOString();
      const trialEndAt = new Date(
        createdMillis + TRIAL_DAYS * DAY_MS
      ).toISOString();

      // Create the trial once. Repeated requests never reset its dates.
      await env.DB.prepare(`
        INSERT OR IGNORE INTO memberships (
          uid,
          created_at,
          trial_start_at,
          trial_end_at,
          subscription_status,
          subscription_expiry_at,
          schema_version,
          updated_at
        ) VALUES (?, ?, ?, ?, 'none', NULL, 1, ?)
      `).bind(
        uid,
        createdAt,
        createdAt,
        trialEndAt,
        new Date().toISOString()
      ).run();

      const membership = await env.DB.prepare(`
        SELECT uid, trial_start_at, trial_end_at,
               subscription_status, subscription_expiry_at
        FROM memberships
        WHERE uid = ?
      `).bind(uid).first();

      if (!membership) {
        throw new Error("Membership record could not be loaded.");
      }

      const now = Date.now();
      const trialEndMillis = Date.parse(membership.trial_end_at);
      const expiryMillis = membership.subscription_expiry_at
        ? Date.parse(membership.subscription_expiry_at)
        : null;

      const trialActive =
        Number.isFinite(trialEndMillis) && now < trialEndMillis;

      const subscriptionActive =
        membership.subscription_status === "active" &&
        expiryMillis !== null &&
        Number.isFinite(expiryMillis) &&
        expiryMillis > now;

      const trialDaysRemaining = trialActive
        ? Math.max(0, Math.ceil((trialEndMillis - now) / DAY_MS))
        : 0;

      const entitlementStatus = subscriptionActive
        ? "active_subscription"
        : trialActive
          ? "trial"
          : "expired";

      return json({
        uid: membership.uid,
        trialStartAt: membership.trial_start_at,
        trialEndAt: membership.trial_end_at,
        trialDaysRemaining,
        isTrialActive: trialActive,
        subscriptionStatus: membership.subscription_status,
        subscriptionExpiryAt: membership.subscription_expiry_at,
        entitlementStatus,
      });
  } catch (error) {
    console.error("Membership request failed:", error);
    return json({
      error: "Unable to retrieve membership information.",
    }, 500);
  }
}

async function handleInternalRequest(request, env, pathname) {
  if (request.method !== "POST") {
    return json({ error: "Method not allowed." }, 405);
  }
  if (!await requireInternalSecret(request, env)) {
    return json({ error: "Not authorized." }, 401);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid request body." }, 400);
  }

  if (pathname === "/internal/deleteMembership") {
    const uid = typeof body.uid === "string" ? body.uid.trim() : "";
    if (!uid || uid.length > 128) {
      return json({ error: "A valid account UID is required." }, 400);
    }
    await env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS membership_audit (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        actor_uid TEXT NOT NULL,
        target_uid TEXT NOT NULL,
        action TEXT NOT NULL,
        previous_status TEXT,
        previous_expiry_at TEXT,
        new_status TEXT NOT NULL,
        new_expiry_at TEXT,
        created_at TEXT NOT NULL
      )
    `).run();
    await env.DB.prepare("DELETE FROM memberships WHERE uid = ?")
      .bind(uid).run();
    await env.DB.prepare(
      "DELETE FROM membership_audit WHERE target_uid = ? OR actor_uid = ?"
    ).bind(uid, uid).run();
    return json({ success: true, uid });
  }

  if (pathname === "/internal/admin/membership") {
    const actorUid = typeof body.actorUid === "string" ? body.actorUid.trim() : "";
    const targetUid = typeof body.targetUid === "string" ? body.targetUid.trim() : "";
    const status = body.subscriptionStatus;
    const expiry = body.subscriptionExpiryAt;

    if (!actorUid || actorUid.length > 128 ||
        !targetUid || targetUid.length > 128 ||
        !["active", "none"].includes(status)) {
      return json({ error: "Invalid membership update." }, 400);
    }

    let expiryIso = null;
    if (status === "active") {
      const expiryMillis = typeof expiry === "string" ? Date.parse(expiry) : NaN;
      if (!Number.isFinite(expiryMillis) || expiryMillis <= Date.now()) {
        return json({ error: "An active subscription requires a future expiry date." }, 400);
      }
      expiryIso = new Date(expiryMillis).toISOString();
    } else if (expiry !== null && expiry !== undefined && expiry !== "") {
      return json({ error: "A cancelled subscription cannot have an expiry date." }, 400);
    }

    const existing = await env.DB.prepare(`
      SELECT uid, subscription_status, subscription_expiry_at
      FROM memberships WHERE uid = ?
    `).bind(targetUid).first();

    if (!existing) {
      return json({ error: "No membership record exists for that account yet." }, 404);
    }

    await env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS membership_audit (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        actor_uid TEXT NOT NULL,
        target_uid TEXT NOT NULL,
        action TEXT NOT NULL,
        previous_status TEXT,
        previous_expiry_at TEXT,
        new_status TEXT NOT NULL,
        new_expiry_at TEXT,
        created_at TEXT NOT NULL
      )
    `).run();

    const updatedAt = new Date().toISOString();
    await env.DB.prepare(`
      UPDATE memberships
      SET subscription_status = ?,
          subscription_expiry_at = ?,
          updated_at = ?
      WHERE uid = ?
    `).bind(status, expiryIso, updatedAt, targetUid).run();

    await env.DB.prepare(`
      INSERT INTO membership_audit (
        actor_uid, target_uid, action, previous_status,
        previous_expiry_at, new_status, new_expiry_at, created_at
      ) VALUES (?, ?, 'membership_update', ?, ?, ?, ?, ?)
    `).bind(
      actorUid, targetUid, existing.subscription_status,
      existing.subscription_expiry_at, status, expiryIso, updatedAt
    ).run();

    return json({
      success: true,
      membership: {
        uid: targetUid,
        subscriptionStatus: status,
        subscriptionExpiryAt: expiryIso,
        updatedAt
      }
    });
  }

  return json({ error: "Not found." }, 404);
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "POST, OPTIONS",
          "Access-Control-Allow-Headers": "Authorization, Content-Type",
          "Access-Control-Max-Age": "86400",
        },
      });
    }

    const pathname = new URL(request.url).pathname;

    if (pathname === "/membershipStatus") {
      return handleMembershipStatus(request, env);
    }

    if (pathname === "/internal/deleteMembership" ||
        pathname === "/internal/admin/membership") {
      try {
        return await handleInternalRequest(request, env, pathname);
      } catch (error) {
        console.error("Internal membership request failed:", error);
        return json({ error: "Internal membership operation failed." }, 500);
      }
    }

    return json({ error: "Not found." }, 404);
  },
};
