import { AppLayout } from "./layout";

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
