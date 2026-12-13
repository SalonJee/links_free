import { SELF } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it, vi } from "vitest";
import { hashPassword, signSessionToken, verifyPassword, verifySessionToken } from "../src/lib/crypto";
import { kvKeyForUsername } from "../src/lib/staticPage";
import { normalizeAndValidateHttpUrl, validateHttpUrl, validateUsername } from "../src/lib/validation";

describe("validation helpers", () => {
  it("blocks reserved usernames and invalid formats", () => {
    expect(validateUsername("login")).not.toBeNull();
    expect(validateUsername("dashboard")).not.toBeNull();
    expect(validateUsername("ab")).not.toBeNull();
    expect(validateUsername("-bad")).not.toBeNull();
    expect(validateUsername("theatreclub")).toBeNull();
    expect(validateUsername("theatre-club_26")).toBeNull();
  });

  it("allows only http and https URLs and normalizes bare domains", () => {
    expect(validateHttpUrl("javascript:alert(1)")).not.toBeNull();
    expect(validateHttpUrl("not a url")).not.toBeNull();
    expect(validateHttpUrl("not-a-url")).not.toBeNull();
    expect(normalizeAndValidateHttpUrl("monkeytype.com")).toEqual({
      url: "https://monkeytype.com/",
      error: null,
    });
    expect(validateHttpUrl("https://tickets.campus.edu/show")).toBeNull();
  });
});

describe("crypto helpers", () => {
  it("hashes and verifies passwords with PBKDF2", async () => {
    const hash = await hashPassword("super-secret-pass");
    expect(hash.startsWith("pbkdf2_sha256$")).toBe(true);
    expect(await verifyPassword("super-secret-pass", hash)).toBe(true);
    expect(await verifyPassword("wrong-pass", hash)).toBe(false);
  });

  it("signs and verifies HMAC session tokens", async () => {
    const secret = "test-session-secret-0123456789abcdef";
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const token = await signSessionToken({ sub: "user-123", exp }, secret);
    const verified = await verifySessionToken(token, secret);
    expect(verified).toEqual({ sub: "user-123", exp });
    expect(await verifySessionToken(`${token}tampered`, secret)).toBeNull();
  });
});

describe("LinkFree end-to-end flow", () => {
  it("allows signup, link management, static KV publish, and public serving", async () => {
    const signupBody = new URLSearchParams({
      username: "theatreclub",
      displayName: "University Theatre Club",
      email: "club@campus.edu",
      password: "stage-lights-99",
    });

    const signupRes = await SELF.fetch("http://localhost/signup", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Origin: "http://localhost",
      },
      body: signupBody.toString(),
      redirect: "manual",
    });

    expect(signupRes.status).toBe(302);
    expect(signupRes.headers.get("Location")).toBe("/dashboard");

    const cookieHeader = signupRes.headers.get("Set-Cookie") ?? "";
    const sessionCookie = cookieHeader.split(";")[0] ?? "";
    expect(sessionCookie).toContain("linkfree_session=");

    // Duplicate username should be rejected
    const dupRes = await SELF.fetch("http://localhost/signup", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Origin: "http://localhost",
      },
      body: new URLSearchParams({
        username: "theatreclub",
        displayName: "Another Club",
        email: "other@campus.edu",
        password: "password123",
      }).toString(),
    });
    expect(dupRes.status).toBe(409);

    // Create a link via API
    const createLinkRes = await SELF.fetch("http://localhost/api/links", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: sessionCookie,
        Origin: "http://localhost",
      },
      body: JSON.stringify({
        title: "Spring Musical Tickets",
        url: "https://tickets.campus.edu/spring",
      }),
    });
    expect(createLinkRes.status).toBe(201);

    // Publish static page to KV
    const publishRes = await SELF.fetch("http://localhost/api/publish", {
      method: "POST",
      headers: {
        Cookie: sessionCookie,
        Origin: "http://localhost",
      },
    });
    expect(publishRes.status).toBe(200);

    // Verify KV holds pre-rendered static HTML
    const cachedHtml = await env.PAGES_KV.get(kvKeyForUsername("theatreclub"));
    expect(cachedHtml).not.toBeNull();
    expect(cachedHtml).toContain("University Theatre Club");
    expect(cachedHtml).toContain("Spring Musical Tickets");

    // Verify public route serves static HTML
    const publicRes = await SELF.fetch("http://localhost/theatreclub");
    expect(publicRes.status).toBe(200);
    expect(publicRes.headers.get("Content-Type")).toContain("text/html");
    const publicHtml = await publicRes.text();
    expect(publicHtml).toContain("https://tickets.campus.edu/spring");
  });

  it("isolates links and static pages across multiple users", async () => {
    const signupUser = async (username: string, displayName: string, email: string) => {
      const res = await SELF.fetch("http://localhost/signup", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Origin: "http://localhost",
        },
        body: new URLSearchParams({
          username,
          displayName,
          email,
          password: "password123",
        }).toString(),
        redirect: "manual",
      });
      expect(res.status).toBe(302);
      return (res.headers.get("Set-Cookie") ?? "").split(";")[0] ?? "";
    };

    const cookieA = await signupUser("musicclub", "Music Club", "music@campus.edu");
    const cookieB = await signupUser("chessclub", "Chess Club", "chess@campus.edu");

    const createLinkRes = await SELF.fetch("http://localhost/api/links", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookieA,
        Origin: "http://localhost",
      },
      body: JSON.stringify({
        title: "Jazz Night",
        url: "https://music.campus.edu/jazz",
      }),
    });
    expect(createLinkRes.status).toBe(201);
    const { link } = (await createLinkRes.json()) as { link: { id: string } };

    // User B cannot modify or delete User A's link
    const hijackRes = await SELF.fetch(`http://localhost/api/links/${link.id}`, {
      method: "DELETE",
      headers: {
        Cookie: cookieB,
        Origin: "http://localhost",
      },
    });
    expect(hijackRes.status).toBe(404);

    // Both users publish independent public pages
    expect(
      (
        await SELF.fetch("http://localhost/api/publish", {
          method: "POST",
          headers: { Cookie: cookieA, Origin: "http://localhost" },
        })
      ).status
    ).toBe(200);
    expect(
      (
        await SELF.fetch("http://localhost/api/publish", {
          method: "POST",
          headers: { Cookie: cookieB, Origin: "http://localhost" },
        })
      ).status
    ).toBe(200);

    const pageA = await (await SELF.fetch("http://localhost/musicclub")).text();
    const pageB = await (await SELF.fetch("http://localhost/chessclub")).text();
    expect(pageA).toContain("Jazz Night");
    expect(pageB).toContain("Chess Club");
    expect(pageB).not.toContain("Jazz Night");
  });

  it("completes Google OAuth PKCE onboarding and signs in returning Google users", async () => {
    const startRes = await SELF.fetch("http://localhost/auth/google", { redirect: "manual" });
    expect(startRes.status).toBe(302);

    const authRedirect = new URL(startRes.headers.get("Location") ?? "");
    expect(authRedirect.origin).toBe("https://accounts.google.com");
    const state = authRedirect.searchParams.get("state") ?? "";
    expect(state.length).toBeGreaterThan(10);
    expect(authRedirect.searchParams.get("code_challenge_method")).toBe("S256");

    const oauthCookie = (startRes.headers.get("Set-Cookie") ?? "").split(";")[0] ?? "";
    expect(oauthCookie).toContain("linkfree_google_oauth=");

    const realFetch = globalThis.fetch;
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : input.toString();
      if (url === "https://oauth2.googleapis.com/token") {
        return new Response(JSON.stringify({ access_token: "mock-google-token" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url === "https://openidconnect.googleapis.com/v1/userinfo") {
        return new Response(
          JSON.stringify({
            sub: "google-sub-999",
            email: "dramaclub@gmail.com",
            email_verified: true,
            name: "Drama Club",
            picture: "https://example.com/drama.png",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return realFetch(input, init);
    });

    try {
      const callbackRes = await SELF.fetch(
        `http://localhost/auth/google/callback?code=auth-code-1&state=${encodeURIComponent(state)}`,
        {
          headers: { Cookie: oauthCookie },
          redirect: "manual",
        }
      );
      expect(callbackRes.status).toBe(302);
      expect(callbackRes.headers.get("Location")).toBe("/auth/google/username");

      const pendingCookie = (callbackRes.headers.get("Set-Cookie") ?? "")
        .split(/,(?=[^;]+=)/)
        .map((c) => c.trim().split(";")[0] ?? "")
        .find((c) => c.startsWith("linkfree_google_pending="));
      expect(pendingCookie).toBeTruthy();

      // Finish onboarding by choosing username
      const finishRes = await SELF.fetch("http://localhost/auth/google/username", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Cookie: pendingCookie ?? "",
          Origin: "http://localhost",
        },
        body: new URLSearchParams({
          username: "dramaclub",
          displayName: "KU Drama Club",
        }).toString(),
        redirect: "manual",
      });
      expect(finishRes.status).toBe(302);
      expect(finishRes.headers.get("Location")).toBe("/dashboard");

      const row = await env.DB.prepare(
        "SELECT username, google_id, email_verified, avatar_url FROM users WHERE username = ?"
      )
        .bind("dramaclub")
        .first<{ username: string; google_id: string; email_verified: number; avatar_url: string }>();
      expect(row).toEqual({
        username: "dramaclub",
        google_id: "google-sub-999",
        email_verified: 1,
        avatar_url: "https://example.com/drama.png",
      });

      const cachedHtml = await env.PAGES_KV.get(kvKeyForUsername("dramaclub"));
      expect(cachedHtml).toContain("KU Drama Club");

      // Returning Google user skips username screen and logs straight in
      const startReturnRes = await SELF.fetch("http://localhost/auth/google", { redirect: "manual" });
      const returnState = new URL(startReturnRes.headers.get("Location") ?? "").searchParams.get("state") ?? "";
      const returnOauthCookie = (startReturnRes.headers.get("Set-Cookie") ?? "").split(";")[0] ?? "";

      const returnCallbackRes = await SELF.fetch(
        `http://localhost/auth/google/callback?code=auth-code-2&state=${encodeURIComponent(returnState)}`,
        {
          headers: { Cookie: returnOauthCookie },
          redirect: "manual",
        }
      );
      expect(returnCallbackRes.status).toBe(302);
      expect(returnCallbackRes.headers.get("Location")).toBe("/dashboard");
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
