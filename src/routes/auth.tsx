import { Hono } from "hono";
import {
  clearCookieAtPath,
  clearSessionCookie,
  getPublicOrigin,
  readSignedShortCookie,
  setSessionCookie,
  setSignedShortCookie,
  verifySameOrigin,
} from "../lib/auth";
import {
  generateRandomBase64Url,
  hashPassword,
  sha256Base64Url,
  timingSafeEqualStrings,
  verifyPassword,
} from "../lib/crypto";
import {
  createGoogleUser,
  createUser,
  getUserByEmail,
  getUserByGoogleId,
  getUserByLoginIdentifier,
  getUserByUsername,
  linkGoogleAccount,
} from "../lib/db";
import { publishUserPage } from "../lib/staticPage";
import {
  normalizeAndValidateOptionalHttpUrl,
  normalizeEmail,
  normalizeUsername,
  suggestUsernameFromEmail,
  validateEmail,
  validatePassword,
  validateUsername,
} from "../lib/validation";
import type { AppEnv } from "../types";
import { GoogleUsernamePage, LoginPage, SignupPage } from "../views/auth";

const GOOGLE_OAUTH_COOKIE = "linkfree_google_oauth";
const GOOGLE_PENDING_COOKIE = "linkfree_google_pending";
const GOOGLE_COOKIE_PATH = "/auth/google";

interface GoogleOAuthState {
  state: string;
  codeVerifier: string;
  exp: number;
}

interface GooglePendingSignup {
  googleId: string;
  email: string;
  displayName: string;
  avatarUrl: string;
  exp: number;
}

interface GoogleTokenResponse {
  access_token?: string;
}

interface GoogleUserInfo {
  sub?: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
}

export const authRoutes = new Hono<AppEnv>();

authRoutes.get("/login", (c) => {
  if (c.get("user")) {
    return c.redirect("/dashboard", 302);
  }
  const errCode = c.req.query("error");
  const errorMap: Record<string, string> = {
    google_not_configured: "Google Sign-In is not configured yet (set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET).",
    google_cancelled: "Google Sign-In was cancelled.",
    google_failed: "Google Sign-In failed. Please try again.",
    google_unverified: "Your Google account email must be verified to sign in.",
    account_inactive: "This account is inactive.",
  };
  return c.html(
    <LoginPage
      appName={c.env.APP_NAME || "LinkFree"}
      error={errCode ? errorMap[errCode] : undefined}
    />
  );
});

authRoutes.post("/login", async (c) => {
  const appName = c.env.APP_NAME || "LinkFree";
  if (!verifySameOrigin(c)) {
    return c.html(<LoginPage appName={appName} error="Invalid request origin." />, 403);
  }

  const body = await c.req.parseBody();
  const identifier = typeof body.identifier === "string" ? body.identifier.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";

  if (!identifier || !password) {
    return c.html(
      <LoginPage appName={appName} identifier={identifier} error="Please enter both username/email and password." />,
      400
    );
  }

  const user = await getUserByLoginIdentifier(c.env.DB, identifier);
  if (!user || user.is_active !== 1) {
    return c.html(
      <LoginPage appName={appName} identifier={identifier} error="Invalid credentials or inactive account." />,
      401
    );
  }

  if (!user.password_hash) {
    return c.html(
      <LoginPage
        appName={appName}
        identifier={identifier}
        error="This account uses Google Sign-In. Click Continue with Google above."
      />,
      401
    );
  }

  const valid = await verifyPassword(password, user.password_hash);
  if (!valid) {
    return c.html(
      <LoginPage appName={appName} identifier={identifier} error="Invalid credentials or inactive account." />,
      401
    );
  }

  await setSessionCookie(c, user.id);
  return c.redirect("/dashboard", 302);
});

authRoutes.get("/signup", (c) => {
  if (c.get("user")) {
    return c.redirect("/dashboard", 302);
  }
  return c.html(<SignupPage appName={c.env.APP_NAME || "LinkFree"} />);
});

authRoutes.post("/signup", async (c) => {
  const appName = c.env.APP_NAME || "LinkFree";
  if (!verifySameOrigin(c)) {
    return c.html(<SignupPage appName={appName} error="Invalid request origin." />, 403);
  }

  const body = await c.req.parseBody();
  const username = normalizeUsername(typeof body.username === "string" ? body.username : "");
  const displayName = typeof body.displayName === "string" ? body.displayName.trim() : "";
  const email = normalizeEmail(typeof body.email === "string" ? body.email : "");
  const password = typeof body.password === "string" ? body.password : "";

  const formProps = { appName, username, email, displayName };

  const usernameErr = validateUsername(username);
  if (usernameErr) {
    return c.html(<SignupPage {...formProps} error={usernameErr} />, 400);
  }
  if (!displayName || displayName.length > 80) {
    return c.html(<SignupPage {...formProps} error="Display name must be between 1 and 80 characters." />, 400);
  }
  const emailErr = validateEmail(email);
  if (emailErr) {
    return c.html(<SignupPage {...formProps} error={emailErr} />, 400);
  }
  const passwordErr = validatePassword(password);
  if (passwordErr) {
    return c.html(<SignupPage {...formProps} error={passwordErr} />, 400);
  }

  const [existingUsername, existingEmail] = await Promise.all([
    getUserByUsername(c.env.DB, username),
    getUserByEmail(c.env.DB, email),
  ]);
  if (existingUsername) {
    return c.html(<SignupPage {...formProps} error="That username is already taken." />, 409);
  }
  if (existingEmail) {
    return c.html(<SignupPage {...formProps} error="An account with that email already exists." />, 409);
  }

  const userId = crypto.randomUUID();
  const passwordHash = await hashPassword(password);

  const created = await createUser(c.env.DB, {
    userId,
    username,
    email,
    passwordHash,
    displayName,
  });

  if (!created) {
    return c.html(<SignupPage {...formProps} error="Could not create account. Please try again." />, 409);
  }

  await publishUserPage(c.env, userId);
  await setSessionCookie(c, userId);
  return c.redirect("/dashboard", 302);
});

authRoutes.get("/auth/google", async (c) => {
  if (c.get("user")) {
    return c.redirect("/dashboard", 302);
  }
  const clientId = c.env.GOOGLE_CLIENT_ID;
  const clientSecret = c.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    return c.redirect("/login?error=google_not_configured", 302);
  }

  const state = generateRandomBase64Url(24);
  const codeVerifier = generateRandomBase64Url(32);
  const codeChallenge = await sha256Base64Url(codeVerifier);
  const origin = getPublicOrigin(c.req.url, c.req.header("Host"));
  const redirectUri = `${origin}/auth/google/callback`;

  await setSignedShortCookie(
    c,
    GOOGLE_OAUTH_COOKIE,
    { state, codeVerifier },
    600,
    GOOGLE_COOKIE_PATH
  );

  const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", "openid email profile");
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set("code_challenge", codeChallenge);
  authUrl.searchParams.set("code_challenge_method", "S256");
  authUrl.searchParams.set("prompt", "select_account");

  return c.redirect(authUrl.toString(), 302);
});

authRoutes.get("/auth/google/callback", async (c) => {
  const clientId = c.env.GOOGLE_CLIENT_ID;
  const clientSecret = c.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    return c.redirect("/login?error=google_not_configured", 302);
  }

  const oauthCookie = await readSignedShortCookie<GoogleOAuthState>(c, GOOGLE_OAUTH_COOKIE);
  clearCookieAtPath(c, GOOGLE_OAUTH_COOKIE, GOOGLE_COOKIE_PATH);

  if (c.req.query("error")) {
    return c.redirect("/login?error=google_cancelled", 302);
  }

  const code = c.req.query("code") ?? "";
  const returnedState = c.req.query("state") ?? "";
  if (
    !oauthCookie ||
    !code ||
    !returnedState ||
    !(await timingSafeEqualStrings(returnedState, oauthCookie.state))
  ) {
    return c.redirect("/login?error=google_failed", 302);
  }

  const origin = getPublicOrigin(c.req.url, c.req.header("Host"));
  const redirectUri = `${origin}/auth/google/callback`;

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
      code_verifier: oauthCookie.codeVerifier,
    }).toString(),
  });

  if (!tokenRes.ok) {
    return c.redirect("/login?error=google_failed", 302);
  }

  const tokenData = (await tokenRes.json().catch(() => null)) as GoogleTokenResponse | null;
  if (!tokenData?.access_token) {
    return c.redirect("/login?error=google_failed", 302);
  }

  const userInfoRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });
  if (!userInfoRes.ok) {
    return c.redirect("/login?error=google_failed", 302);
  }

  const userInfo = (await userInfoRes.json().catch(() => null)) as GoogleUserInfo | null;
  if (!userInfo?.sub || !userInfo.email) {
    return c.redirect("/login?error=google_failed", 302);
  }
  if (userInfo.email_verified !== true) {
    return c.redirect("/login?error=google_unverified", 302);
  }

  const email = normalizeEmail(userInfo.email);
  const avatarCheck = normalizeAndValidateOptionalHttpUrl(userInfo.picture ?? "");
  const avatarUrl = avatarCheck.error ? "" : avatarCheck.url;

  const byGoogle = await getUserByGoogleId(c.env.DB, userInfo.sub);
  if (byGoogle) {
    if (byGoogle.is_active !== 1) {
      return c.redirect("/login?error=account_inactive", 302);
    }
    await setSessionCookie(c, byGoogle.id);
    return c.redirect("/dashboard", 302);
  }

  const byEmail = await getUserByEmail(c.env.DB, email);
  if (byEmail) {
    if (byEmail.is_active !== 1) {
      return c.redirect("/login?error=account_inactive", 302);
    }
    await linkGoogleAccount(c.env.DB, byEmail.id, userInfo.sub, avatarUrl);
    await setSessionCookie(c, byEmail.id);
    return c.redirect("/dashboard", 302);
  }

  const displayName = (userInfo.name ?? "").trim().slice(0, 80) || email.split("@")[0] || "LinkFree User";
  await setSignedShortCookie(
    c,
    GOOGLE_PENDING_COOKIE,
    {
      googleId: userInfo.sub,
      email,
      displayName,
      avatarUrl,
    },
    900,
    GOOGLE_COOKIE_PATH
  );

  return c.redirect("/auth/google/username", 302);
});

authRoutes.get("/auth/google/username", async (c) => {
  if (c.get("user")) {
    return c.redirect("/dashboard", 302);
  }
  const pending = await readSignedShortCookie<GooglePendingSignup>(c, GOOGLE_PENDING_COOKIE);
  if (!pending) {
    return c.redirect("/login?error=google_failed", 302);
  }

  return c.html(
    <GoogleUsernamePage
      appName={c.env.APP_NAME || "LinkFree"}
      email={pending.email}
      username={suggestUsernameFromEmail(pending.email)}
      displayName={pending.displayName}
    />
  );
});

authRoutes.post("/auth/google/username", async (c) => {
  const appName = c.env.APP_NAME || "LinkFree";
  if (!verifySameOrigin(c)) {
    return c.redirect("/login?error=google_failed", 302);
  }

  const pending = await readSignedShortCookie<GooglePendingSignup>(c, GOOGLE_PENDING_COOKIE);
  if (!pending) {
    return c.redirect("/login?error=google_failed", 302);
  }

  const body = await c.req.parseBody();
  const username = normalizeUsername(typeof body.username === "string" ? body.username : "");
  const displayName = typeof body.displayName === "string" ? body.displayName.trim() : "";

  const usernameErr = validateUsername(username);
  if (usernameErr) {
    return c.html(
      <GoogleUsernamePage
        appName={appName}
        email={pending.email}
        username={username}
        displayName={displayName}
        error={usernameErr}
      />,
      400
    );
  }

  if (!displayName || displayName.length > 80) {
    return c.html(
      <GoogleUsernamePage
        appName={appName}
        email={pending.email}
        username={username}
        displayName={displayName}
        error="Display name must be between 1 and 80 characters."
      />,
      400
    );
  }

  if (await getUserByUsername(c.env.DB, username)) {
    return c.html(
      <GoogleUsernamePage
        appName={appName}
        email={pending.email}
        username={username}
        displayName={displayName}
        error="That username is already taken. Please choose another."
      />,
      409
    );
  }

  const userId = crypto.randomUUID();
  const created = await createGoogleUser(c.env.DB, {
    userId,
    username,
    email: pending.email,
    googleId: pending.googleId,
    displayName,
    avatarUrl: pending.avatarUrl,
  });

  if (!created) {
    return c.html(
      <GoogleUsernamePage
        appName={appName}
        email={pending.email}
        username={username}
        displayName={displayName}
        error="Could not create account. Please try again."
      />,
      409
    );
  }

  clearCookieAtPath(c, GOOGLE_PENDING_COOKIE, GOOGLE_COOKIE_PATH);
  await publishUserPage(c.env, userId);
  await setSessionCookie(c, userId);
  return c.redirect("/dashboard", 302);
});

authRoutes.post("/logout", (c) => {
  if (!verifySameOrigin(c)) {
    return c.text("Invalid request origin.", 403);
  }
  clearSessionCookie(c);
  return c.redirect("/login", 302);
});
