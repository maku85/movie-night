// Stand-in for Neon Auth (Better Auth) for the local environment. Plain Node, no dependencies.
// The app talks to it through NEON_AUTH_BASE_URL like it would to the real service; nothing in
// src/ knows it exists. Only the endpoints the @neondatabase/auth SDK calls are implemented:
// anything else is a 404 written to the log, so an SDK upgrade that needs more shows up at once.
import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname } from "node:path";

const PORT = Number(process.env.PORT ?? 3990);
const DATA_FILE = process.env.AUTH_DATA_FILE ?? "/data/users.json";
// Development-only secret. Tokens are stateless, so restarting the container keeps people signed in.
const TOKEN_SECRET = process.env.AUTH_TOKEN_SECRET ?? "local-only-fake-auth-token-secret";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const COOKIE_NAME = "__Secure-neon-auth.session_token";

/** @type {Map<string, {id: string, email: string, name: string, passwordHash: string, createdAt: string}>} */
const users = new Map();
/** @type {{fail: string, status: number, times: number}[]} */
let failures = [];

function load() {
  if (!existsSync(DATA_FILE)) {
    return;
  }
  for (const user of JSON.parse(readFileSync(DATA_FILE, "utf8"))) {
    users.set(user.email, user);
  }
}

function save() {
  mkdirSync(dirname(DATA_FILE), { recursive: true });
  const tmp = `${DATA_FILE}.tmp`;
  writeFileSync(tmp, JSON.stringify([...users.values()], null, 2));
  renameSync(tmp, DATA_FILE);
}

function hashPassword(password) {
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${scryptSync(password, salt, 32).toString("hex")}`;
}

function verifyPassword(password, stored) {
  const [salt, hash] = stored.split(":");
  const expected = Buffer.from(hash, "hex");
  const actual = scryptSync(password, Buffer.from(salt, "hex"), 32);
  return timingSafeEqual(expected, actual);
}

// Deterministic, so profiles keep a valid auth_user_id after the auth volume is wiped and the
// users are created again.
function userIdFor(email) {
  return `local-${createHash("sha256").update(email).digest("hex").slice(0, 24)}`;
}

function sign(payload) {
  return createHmac("sha256", TOKEN_SECRET).update(payload).digest("base64url");
}

function issueToken(userId) {
  const payload = `${userId}.${Date.now() + SESSION_TTL_MS}`;
  return `${payload}.${sign(payload)}`;
}

/** The user behind a token, or null when it is malformed, forged or expired. */
function userFromToken(token) {
  const parts = token?.split(".") ?? [];
  if (parts.length !== 3) {
    return null;
  }
  const [userId, expires, signature] = parts;
  const expected = Buffer.from(sign(`${userId}.${expires}`));
  const given = Buffer.from(signature);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return null;
  }
  if (Number(expires) < Date.now()) {
    return null;
  }
  return [...users.values()].find((user) => user.id === userId) ?? null;
}

function tokenFromRequest(req) {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === COOKIE_NAME) {
      return decodeURIComponent(rest.join("="));
    }
  }
  return null;
}

function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    image: null,
    emailVerified: true,
    createdAt: user.createdAt,
    updatedAt: user.createdAt,
  };
}

function sessionFor(user, token) {
  const now = new Date().toISOString();
  return {
    id: `session-${user.id}`,
    userId: user.id,
    token,
    expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
    createdAt: now,
    updatedAt: now,
  };
}

function sessionCookie(token, maxAgeSeconds) {
  return `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAgeSeconds}; HttpOnly; Secure; SameSite=Lax`;
}

function send(res, status, body, headers = {}) {
  res.writeHead(status, { "Content-Type": "application/json", ...headers });
  res.end(body === undefined ? "" : JSON.stringify(body));
}

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString("utf8");
  return text ? JSON.parse(text) : {};
}

/** Consumes one scheduled failure for this endpoint, if there is one. */
function takeFailure(endpoint) {
  const failure = failures.find((f) => f.times > 0 && (f.fail === endpoint || f.fail === "all"));
  if (!failure) {
    return null;
  }
  failure.times -= 1;
  return failure;
}

function signedIn(res, user) {
  const token = issueToken(user.id);
  send(
    res,
    200,
    { token, user: publicUser(user) },
    {
      "Set-Cookie": sessionCookie(token, SESSION_TTL_MS / 1000),
    },
  );
}

const routes = {
  "POST /sign-up/email": async (req, res) => {
    const { email, name, password } = await readJson(req);
    if (typeof email !== "string" || typeof name !== "string" || typeof password !== "string") {
      return send(res, 400, { code: "VALIDATION_ERROR", message: "Invalid body" });
    }
    const key = email.toLowerCase();
    if (users.has(key)) {
      return send(res, 422, {
        code: "USER_ALREADY_EXISTS",
        message: "User already exists. Use another email.",
      });
    }
    const user = {
      id: userIdFor(key),
      email: key,
      name,
      passwordHash: hashPassword(password),
      createdAt: new Date().toISOString(),
    };
    users.set(key, user);
    save();
    signedIn(res, user);
  },

  "POST /sign-in/email": async (req, res) => {
    const { email, password } = await readJson(req);
    const user = typeof email === "string" ? users.get(email.toLowerCase()) : undefined;
    if (!user || typeof password !== "string" || !verifyPassword(password, user.passwordHash)) {
      return send(res, 401, {
        code: "INVALID_EMAIL_OR_PASSWORD",
        message: "Invalid email or password",
      });
    }
    signedIn(res, user);
  },

  "GET /get-session": (req, res) => {
    const token = tokenFromRequest(req);
    const user = token ? userFromToken(token) : null;
    // Better Auth answers 200 with a JSON `null` when nobody is signed in.
    if (!user) {
      return send(res, 200, null);
    }
    // Better Auth sends the session cookie back when it extends the session (`updateAge`). The fake
    // does it on every call, so a page that reads the session while rendering, where cookies
    // cannot be written, always meets the case (Neon Auth's adapter writes it with `cookies()`).
    send(
      res,
      200,
      { session: sessionFor(user, token), user: publicUser(user) },
      { "Set-Cookie": sessionCookie(token, SESSION_TTL_MS / 1000) },
    );
  },

  "POST /sign-out": (_req, res) => {
    send(res, 200, { success: true }, { "Set-Cookie": sessionCookie("", 0) });
  },

  "GET /__health": (_req, res) => send(res, 200, { ok: true }),

  // Debug only: { "fail": "sign-in" | "sign-up" | "get-session" | "all", "status": 429, "times": 1 }
  "POST /__control": async (req, res) => {
    const body = await readJson(req);
    failures = body.fail
      ? [{ fail: body.fail, status: body.status ?? 503, times: body.times ?? 1 }]
      : [];
    send(res, 200, { failures });
  },
};

const endpointOf = (pathname) =>
  pathname.replace(/^\//, "").replace("/email", "").replace("/", "-");

const server = createServer(async (req, res) => {
  const { pathname } = new URL(req.url ?? "/", "http://localhost");
  const route = routes[`${req.method} ${pathname}`];
  if (!route) {
    console.log(`404 ${req.method} ${pathname}`);
    return send(res, 404, { code: "NOT_FOUND", message: "Not found" });
  }
  try {
    const failure = pathname.startsWith("/__") ? null : takeFailure(endpointOf(pathname));
    if (failure) {
      console.log(`${req.method} ${pathname} -> ${failure.status} (scheduled failure)`);
      return send(res, failure.status, { code: "FAKE_FAILURE", message: "Scheduled failure" });
    }
    await route(req, res);
    if (!pathname.startsWith("/__")) {
      console.log(`${req.method} ${pathname} -> ${res.statusCode}`);
    }
  } catch (error) {
    console.log(`500 ${req.method} ${pathname}: ${error instanceof Error ? error.message : error}`);
    if (!res.headersSent) {
      send(res, 500, { code: "INTERNAL_ERROR", message: "Internal error" });
    }
  }
});

load();
server.listen(PORT, () => console.log(`fake-auth listening on :${PORT} (${users.size} users)`));
