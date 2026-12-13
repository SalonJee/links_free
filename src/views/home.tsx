import type { UserRow } from "../types";
import { AppLayout } from "./layout";

export function HomePage(props: { appName: string; user: UserRow | null }) {
  return (
    <AppLayout title={props.appName}>
      <div className="container" style="max-width: 640px; padding-top: 64px;">
        <div className="card" style="padding: 32px;">
          <h1 style="margin: 0 0 8px; font-size: 28px;">{props.appName}</h1>
          <p className="muted" style="margin: 0 0 24px; font-size: 15px;">
            Free, fast link pages published as static HTML on Cloudflare Workers.
          </p>
          <div style="display: flex; flex-wrap: wrap; gap: 10px;">
            {props.user ? (
              <>
                <a className="btn btn-primary" href="/dashboard">
                  Open Dashboard
                </a>
                <a className="btn" href={`/${props.user.username}`}>
                  {`View /${props.user.username}`}
                </a>
              </>
            ) : (
              <>
                <a className="btn btn-primary" href="/login">
                  Sign in
                </a>
                <a className="btn" href="/signup">
                  Sign up
                </a>
              </>
            )}
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
