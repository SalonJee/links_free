import type { Child } from "hono/jsx";

const BASE_CSS = `
  :root {
    color-scheme: light dark;
    --bg: #0b0b0f;
    --card: #14141b;
    --border: #272734;
    --fg: #f4f4f6;
    --muted: #a1a1b2;
    --primary: #f59e0b;
    --primary-fg: #09090b;
    --danger: #ef4444;
    --success: #22c55e;
  }
  @media (prefers-color-scheme: light) {
    :root {
      --bg: #f7f7f8;
      --card: #ffffff;
      --border: #e4e4e7;
      --fg: #18181b;
      --muted: #52525b;
      --primary: #18181b;
      --primary-fg: #ffffff;
    }
  }
  *, *::before, *::after { box-sizing: border-box; }
  body {
    margin: 0;
    min-height: 100vh;
    background: var(--bg);
    color: var(--fg);
    font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    line-height: 1.5;
  }
  a { color: inherit; }
  .container { max-width: 960px; margin: 0 auto; padding: 24px 16px 48px; }
  .card {
    background: var(--card);
    border: 1px solid var(--border);
    border-radius: 14px;
    padding: 20px;
  }
  .btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 9px 14px;
    border-radius: 9px;
    border: 1px solid var(--border);
    background: transparent;
    color: var(--fg);
    font-size: 13px;
    font-weight: 600;
    text-decoration: none;
    cursor: pointer;
  }
  .btn:hover { opacity: 0.88; }
  .btn-primary {
    background: var(--primary);
    color: var(--primary-fg);
    border-color: transparent;
  }
  .btn-danger {
    color: var(--danger);
  }
  .btn-sm { padding: 6px 10px; font-size: 12px; }
  label { display: block; font-size: 12px; color: var(--muted); margin-bottom: 5px; font-weight: 500; }
  input, select, textarea {
    width: 100%;
    padding: 9px 12px;
    border-radius: 9px;
    border: 1px solid var(--border);
    background: var(--bg);
    color: var(--fg);
    font: inherit;
    font-size: 14px;
  }
  .field { margin-bottom: 14px; }
  .alert-error {
    padding: 10px 12px;
    border-radius: 9px;
    border: 1px solid var(--danger);
    color: var(--danger);
    font-size: 13px;
    margin-bottom: 14px;
  }
  .muted { color: var(--muted); font-size: 13px; }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
`;

export function AppLayout(props: { title: string; children: Child }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{props.title}</title>
        <style dangerouslySetInnerHTML={{ __html: BASE_CSS }} />
      </head>
      <body>{props.children}</body>
    </html>
  );
}
