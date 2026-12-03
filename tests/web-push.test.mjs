import test from "node:test";
import assert from "node:assert/strict";
import { createECDH, createVerify, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  createVapidAuthHeader,
  encryptWebPushPayload,
  sendWebPushToSubscriptions,
} from "../lib/web-push.ts";

const root = resolve(import.meta.dirname, "..");
const read = (rel) => readFileSync(resolve(root, rel), "utf8");

function b64url(buf) {
  return Buffer.from(buf)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

test("encryptWebPushPayload produces valid RFC 8188/8291 aes128gcm binary header and ciphertext", () => {
  const receiver = createECDH("prime256v1");
  receiver.generateKeys();
  const uaPub = b64url(receiver.getPublicKey());
  const auth = b64url(randomBytes(16));

  const payload = JSON.stringify({
    title: "Zaimu · Bayaran Bil",
    body: "Pasangan anda merekodkan Unifi Fibre (RM 149.00)",
    url: "/dashboard/notifications",
  });

  const encrypted = encryptWebPushPayload(payload, uaPub, auth);
  assert.ok(Buffer.isBuffer(encrypted));
  // Header is 16 (salt) + 4 (rs=4096) + 1 (idlen=65) + 65 (ephemeral pubkey) = 86 bytes
  assert.equal(encrypted.readUInt32BE(16), 4096);
  assert.equal(encrypted.readUInt8(20), 65);
  assert.equal(encrypted[21], 0x04); // uncompressed P-256 point
  // Ciphertext must contain payload + 1 delimiter + 16-byte GCM auth tag
  assert.ok(encrypted.length >= 86 + Buffer.byteLength(payload, "utf8") + 17);
});

test("encryptWebPushPayload rejects malformed subscriber public keys and auth secrets", () => {
  assert.throws(() => encryptWebPushPayload("hi", "invalid", b64url(randomBytes(16))));
  const receiver = createECDH("prime256v1");
  receiver.generateKeys();
  assert.throws(() => encryptWebPushPayload("hi", b64url(receiver.getPublicKey()), "short"));
});

test("createVapidAuthHeader signs valid ES256 JWT verifiable against the VAPID public key", () => {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  const pubRaw = ecdh.getPublicKey();
  const privRaw = ecdh.getPrivateKey();
  const pubB64 = b64url(pubRaw);
  const privB64 = b64url(privRaw);

  const headerStr = createVapidAuthHeader(
    "https://fcm.googleapis.com/fcm/send/example-token",
    "mailto:admin@myzaimu.app",
    pubB64,
    privB64,
  );

  assert.match(headerStr, /^vapid t=[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+, k=/);
  const token = headerStr.slice("vapid t=".length, headerStr.indexOf(", k="));
  const [hPart, pPart, sPart] = token.split(".");
  const claims = JSON.parse(Buffer.from(pPart, "base64url").toString("utf8"));
  assert.equal(claims.aud, "https://fcm.googleapis.com");
  assert.equal(claims.sub, "mailto:admin@myzaimu.app");
  assert.ok(typeof claims.exp === "number" && claims.exp > Math.floor(Date.now() / 1000));

  const verifier = createVerify("SHA256");
  verifier.update(`${hPart}.${pPart}`);
  verifier.end();
  const verified = verifier.verify(
    {
      key: {
        kty: "EC",
        crv: "P-256",
        x: b64url(pubRaw.subarray(1, 33)),
        y: b64url(pubRaw.subarray(33, 65)),
      },
      format: "jwk",
      dsaEncoding: "ieee-p1363",
    },
    Buffer.from(sPart, "base64url"),
  );
  assert.equal(verified, true);
});

test("sendWebPushToSubscriptions skips cleanly without throwing when VAPID keys are unset", async () => {
  const origPub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const origPriv = process.env.VAPID_PRIVATE_KEY;
  delete process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  delete process.env.VAPID_PRIVATE_KEY;
  try {
    const res = await sendWebPushToSubscriptions(
      [{ endpoint: "https://fcm.googleapis.com/fcm/send/x", p256dh: "a", auth_key: "b" }],
      { title: "Test", body: "Body" },
    );
    assert.equal(res.delivered, 0);
    assert.equal(res.skippedReason, "vapid_not_configured");
  } finally {
    if (origPub !== undefined) process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = origPub;
    if (origPriv !== undefined) process.env.VAPID_PRIVATE_KEY = origPriv;
  }
});

test("B04 migration covers all household outflow kinds and enforces RLS on push_subscriptions", () => {
  const sql = read("supabase/migrations/20261203060000_b04_partner_notifications_and_push.sql");
  assert.match(sql, /kind in \('commitment_payment', 'expense', 'debt_repayment'\)/);
  assert.match(sql, /create table if not exists public\.push_subscriptions/);
  assert.match(sql, /alter table public\.push_subscriptions enable row level security/);
  assert.match(sql, /m\.user_id <> new\.actor_id/);
  assert.match(sql, /and ps\.user_id <> v_uid/);
  assert.match(sql, /revoke all on function public\.uat_get_partner_push_subscriptions\(uuid\) from public, anon, authenticated/);
});
