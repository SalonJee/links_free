import { Hono } from "hono";
import { clearSessionCookie, setSessionCookie, verifySameOrigin } from "../lib/auth";
import { hashPassword, verifyPassword } from "../lib/crypto";
import {
  createUser,
  getUserByEmail,
  getUserByLoginIdentifier,
  getUserByUsername,
} from "../lib/db";
import { publishUserPage } from "../lib/staticPage";
import {
  normalizeEmail,
  normalizeUsername,
  validateEmail,
  validatePassword,
  validateUsername,
} from "../lib/validation";
import type { AppEnv } from "../types";
import { LoginPage, SignupPage } from "../views/auth";

export const authRoutes = new Hono<AppEnv>();

authRoutes.get("/login", (c) => {
  if (c.get("user")) {
    return c.redirect("/dashboard", 302);
  }
  return c.html(<LoginPage appName={c.env.APP_NAME || "LinkFree"} />);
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

authRoutes.post("/logout", (c) => {
  if (!verifySameOrigin(c)) {
    return c.text("Invalid request origin.", 403);
  }
  clearSessionCookie(c);
  return c.redirect("/login", 302);
});
