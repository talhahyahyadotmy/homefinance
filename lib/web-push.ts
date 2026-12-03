import {
  createCipheriv,
  createECDH,
  createHmac,
  createPrivateKey,
  createSign,
  randomBytes,
} from "node:crypto";

export type PushSubscriptionRecord = {
  endpoint: string;
  p256dh: string;
  auth_key: string;
};

export type PushNotificationPayload = {
  title: string;
  body: string;
  url?: string;
  tag?: string;
};

export type PushDispatchResult = {
  attempted: number;
  delivered: number;
  prunedEndpoints: string[];
  skippedReason?: string;
};

function toBase64Url(buf: Buffer | Uint8Array): string {
  return Buffer.from(buf)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function fromBase64Url(str: string): Buffer {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (str.length % 4)) % 4);
  return Buffer.from(padded, "base64");
}

function hkdfExtract(salt: Buffer, ikm: Buffer): Buffer {
  return createHmac("sha256", salt).update(ikm).digest();
}

function hkdfExpand(prk: Buffer, info: Buffer, length: number): Buffer {
  const out = createHmac("sha256", prk)
    .update(Buffer.concat([info, Buffer.from([1])]))
    .digest();
  return out.subarray(0, length);
}

/**
 * Pure Node.js RFC 8291 (aes128gcm) Web Push payload encryption.
 * Zero external dependencies, RM0.
 */
export function encryptWebPushPayload(
  plaintext: string,
  userPublicKeyB64Url: string,
  userAuthB64Url: string,
): Buffer {
  const uaPublic = fromBase64Url(userPublicKeyB64Url);
  const authSecret = fromBase64Url(userAuthB64Url);
  if (uaPublic.length !== 65 || uaPublic[0] !== 0x04) {
    throw new Error("Invalid P-256 subscriber public key");
  }
  if (authSecret.length !== 16) {
    throw new Error("Invalid Web Push auth secret");
  }

  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const ecdhSecret = ecdh.computeSecret(uaPublic);
  const salt = randomBytes(16);

  // RFC 8291 §3.3 IKM derivation
  const prkKey = hkdfExtract(authSecret, ecdhSecret);
  const keyInfo = Buffer.concat([
    Buffer.from("WebPush: info\0", "utf8"),
    uaPublic,
    asPublic,
  ]);
  const ikm = hkdfExpand(prkKey, keyInfo, 32);

  // RFC 8188 CEK + Nonce derivation
  const prk = hkdfExtract(salt, ikm);
  const cek = hkdfExpand(prk, Buffer.from("Content-Encoding: aes128gcm\0", "utf8"), 16);
  const nonce = hkdfExpand(prk, Buffer.from("Content-Encoding: nonce\0", "utf8"), 12);

  // Single record padded with 0x02 delimiter
  const record = Buffer.concat([Buffer.from(plaintext, "utf8"), Buffer.from([0x02])]);
  const cipher = createCipheriv("aes-128-gcm", cek, nonce);
  const encrypted = Buffer.concat([cipher.update(record), cipher.final(), cipher.getAuthTag()]);

  // RFC 8188 header: salt(16) || rs(4, BE=4096) || idlen(1=65) || keyid(65)
  const header = Buffer.alloc(16 + 4 + 1 + asPublic.length);
  salt.copy(header, 0);
  header.writeUInt32BE(4096, 16);
  header.writeUInt8(asPublic.length, 20);
  asPublic.copy(header, 21);

  return Buffer.concat([header, encrypted]);
}

/**
 * Pure Node.js RFC 8292 VAPID ES256 JWT signer.
 * Accepts raw 32-byte base64url VAPID private key + 65-byte base64url uncompressed public key.
 */
export function createVapidAuthHeader(
  endpoint: string,
  subject: string,
  publicKeyB64Url: string,
  privateKeyB64Url: string,
  ttlSeconds = 12 * 3600,
): string {
  const audience = new URL(endpoint).origin;
  const pub = fromBase64Url(publicKeyB64Url);
  const priv = fromBase64Url(privateKeyB64Url);
  if (pub.length !== 65 || pub[0] !== 0x04 || priv.length !== 32) {
    throw new Error("Invalid VAPID P-256 keypair");
  }

  const header = toBase64Url(Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const exp = Math.floor(Date.now() / 1000) + Math.min(Math.max(60, ttlSeconds), 24 * 3600);
  const body = toBase64Url(Buffer.from(JSON.stringify({ aud: audience, exp, sub: subject })));
  const unsigned = `${header}.${body}`;

  const keyObject = createPrivateKey({
    key: {
      kty: "EC",
      crv: "P-256",
      x: toBase64Url(pub.subarray(1, 33)),
      y: toBase64Url(pub.subarray(33, 65)),
      d: toBase64Url(priv),
    },
    format: "jwk",
  });

  const signer = createSign("SHA256");
  signer.update(unsigned);
  signer.end();
  const signature = signer.sign({ key: keyObject, dsaEncoding: "ieee-p1363" });
  const jwt = `${unsigned}.${toBase64Url(signature)}`;
  return `vapid t=${jwt}, k=${publicKeyB64Url}`;
}

export function vapidConfig() {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() ?? "";
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim() ?? "";
  const subject = process.env.VAPID_SUBJECT?.trim() || "mailto:admin@myzaimu.app";
  const configured = Boolean(publicKey && privateKey);
  return { configured, publicKey, privateKey, subject };
}

export async function sendWebPushToSubscriptions(
  subscriptions: PushSubscriptionRecord[],
  payload: PushNotificationPayload,
): Promise<PushDispatchResult> {
  const cfg = vapidConfig();
  if (!cfg.configured) {
    return { attempted: 0, delivered: 0, prunedEndpoints: [], skippedReason: "vapid_not_configured" };
  }
  if (!subscriptions.length) {
    return { attempted: 0, delivered: 0, prunedEndpoints: [], skippedReason: "no_subscriptions" };
  }

  const serialized = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: payload.url ?? "/dashboard/notifications",
    tag: payload.tag ?? "zaimu-payment",
  });

  let delivered = 0;
  const prunedEndpoints: string[] = [];

  await Promise.all(
    subscriptions.map(async (sub) => {
      try {
        const url = new URL(sub.endpoint);
        if (url.protocol !== "https:") return;
        const encrypted = encryptWebPushPayload(serialized, sub.p256dh, sub.auth_key);
        const authorization = createVapidAuthHeader(
          sub.endpoint,
          cfg.subject,
          cfg.publicKey,
          cfg.privateKey,
        );

        const res = await fetch(sub.endpoint, {
          method: "POST",
          headers: {
            Authorization: authorization,
            "Content-Encoding": "aes128gcm",
            "Content-Type": "application/octet-stream",
            "Content-Length": String(encrypted.length),
            TTL: "86400",
            Urgency: "high",
          },
          body: new Uint8Array(encrypted),
        });

        if (res.status >= 200 && res.status < 300) {
          delivered += 1;
        } else if (res.status === 404 || res.status === 410) {
          prunedEndpoints.push(sub.endpoint);
        }
      } catch {
        // Non-blocking: payment already persisted safely in Postgres + In-App Inbox
      }
    }),
  );

  return { attempted: subscriptions.length, delivered, prunedEndpoints };
}
