import { AppLayout } from "./layout";

function GoogleButton(props: { label: string }) {
  return (
    <>
      <a href="/auth/google" className="btn" style="width: 100%; margin-bottom: 14px;">
        <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="#4285F4"
            d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
          />
          <path
            fill="#34A853"
            d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
          />
          <path
            fill="#FBBC05"
            d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
          />
          <path
            fill="#EA4335"
            d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
          />
        </svg>
        <span>{props.label}</span>
      </a>
      <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 14px;">
        <span style="flex: 1; height: 1px; background: var(--border);" />
        <span className="muted" style="font-size: 12px;">or</span>
        <span style="flex: 1; height: 1px; background: var(--border);" />
      </div>
    </>
  );
}

export function LoginPage(props: { appName: string; error?: string; identifier?: string }) {
  return (
    <AppLayout title={`Sign in | ${props.appName}`}>
      <div className="container" style="max-width: 440px; padding-top: 56px;">
        <div className="card">
          <h1 style="margin: 0 0 6px; font-size: 22px;">Sign in</h1>
          <p className="muted" style="margin: 0 0 18px;">
            Manage your links and publish updates to your static page.
          </p>
          {props.error ? <div className="alert-error">{props.error}</div> : null}
          <GoogleButton label="Continue with Google" />
          <form method="post" action="/login">
            <div className="field">
              <label htmlFor="identifier">Email or Username</label>
              <input
                id="identifier"
                name="identifier"
                type="text"
                required
                autoComplete="username"
                value={props.identifier ?? ""}
                placeholder="theatreclub or club@example.com"
              />
            </div>
            <div className="field">
              <label htmlFor="password">Password</label>
              <input
                id="password"
                name="password"
                type="password"
                required
                autoComplete="current-password"
              />
            </div>
            <button type="submit" className="btn btn-primary" style="width: 100%;">
              Sign in
            </button>
          </form>
          <p className="muted" style="margin: 16px 0 0; text-align: center;">
            New here? <a href="/signup">Create your page</a>
          </p>
        </div>
      </div>
    </AppLayout>
  );
}

export function SignupPage(props: {
  appName: string;
  error?: string;
  username?: string;
  email?: string;
  displayName?: string;
}) {
  return (
    <AppLayout title={`Sign up | ${props.appName}`}>
      <div className="container" style="max-width: 460px; padding-top: 40px;">
        <div className="card">
          <h1 style="margin: 0 0 6px; font-size: 22px;">Create your page</h1>
          <p className="muted" style="margin: 0 0 18px;">
            Pick your public username and start adding links.
          </p>
          {props.error ? <div className="alert-error">{props.error}</div> : null}
          <GoogleButton label="Continue with Google" />
          <form method="post" action="/signup">
            <div className="field">
              <label htmlFor="username">Public Username (your URL: /username)</label>
              <input
                id="username"
                name="username"
                type="text"
                required
                minLength={3}
                maxLength={32}
                pattern="[a-z0-9][a-z0-9_-]{1,30}[a-z0-9]"
                className="mono"
                value={props.username ?? ""}
                placeholder="theatreclub"
              />
            </div>
            <div className="field">
              <label htmlFor="displayName">Display Name</label>
              <input
                id="displayName"
                name="displayName"
                type="text"
                required
                maxLength={80}
                value={props.displayName ?? ""}
                placeholder="University Theatre Club"
              />
            </div>
            <div className="field">
              <label htmlFor="email">Email</label>
              <input
                id="email"
                name="email"
                type="email"
                required
                autoComplete="email"
                value={props.email ?? ""}
                placeholder="club@example.com"
              />
            </div>
            <div className="field">
              <label htmlFor="password">Password (8+ characters)</label>
              <input
                id="password"
                name="password"
                type="password"
                required
                minLength={8}
                maxLength={128}
                autoComplete="new-password"
              />
            </div>
            <button type="submit" className="btn btn-primary" style="width: 100%;">
              Create Account
            </button>
          </form>
          <p className="muted" style="margin: 16px 0 0; text-align: center;">
            Already have an account? <a href="/login">Sign in</a>
          </p>
        </div>
      </div>
    </AppLayout>
  );
}

export function GoogleUsernamePage(props: {
  appName: string;
  email: string;
  username: string;
  displayName: string;
  error?: string;
}) {
  return (
    <AppLayout title={`Choose Username | ${props.appName}`}>
      <div className="container" style="max-width: 460px; padding-top: 56px;">
        <div className="card">
          <h1 style="margin: 0 0 6px; font-size: 22px;">Finish setting up your page</h1>
          <p className="muted" style="margin: 0 0 18px;">
            Signed in as <strong>{props.email}</strong>. Pick the public URL for your links page.
          </p>
          {props.error ? <div className="alert-error">{props.error}</div> : null}
          <form method="post" action="/auth/google/username">
            <div className="field">
              <label htmlFor="username">Public Username (your URL: /username)</label>
              <input
                id="username"
                name="username"
                type="text"
                required
                minLength={3}
                maxLength={32}
                pattern="[a-z0-9][a-z0-9_-]{1,30}[a-z0-9]"
                className="mono"
                value={props.username}
                placeholder="theatreclub"
              />
            </div>
            <div className="field">
              <label htmlFor="displayName">Display Name</label>
              <input
                id="displayName"
                name="displayName"
                type="text"
                required
                maxLength={80}
                value={props.displayName}
              />
            </div>
            <button type="submit" className="btn btn-primary" style="width: 100%;">
              Create My Page
            </button>
          </form>
        </div>
      </div>
    </AppLayout>
  );
}
