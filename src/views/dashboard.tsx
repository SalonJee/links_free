import type { LinkRow, UserRow } from "../types";
import { AppLayout } from "./layout";

const DASHBOARD_CSS = `
  .topbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding-bottom: 16px;
    margin-bottom: 20px;
    border-bottom: 1px solid var(--border);
  }
  .share-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 20px;
  }
  .grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: 20px;
  }
  @media (min-width: 780px) {
    .grid { grid-template-columns: 5fr 7fr; align-items: start; }
  }
  .link-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 12px;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--bg);
  }
  .link-row.disabled { opacity: 0.55; }
  .link-meta { min-width: 0; flex: 1; }
  .link-title { font-weight: 600; font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .link-url { font-size: 12px; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .row-actions { display: flex; gap: 6px; flex-shrink: 0; }
  .status-pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    color: var(--muted);
  }
  .dot { width: 8px; height: 8px; border-radius: 9999px; background: var(--success); display: inline-block; }
  .dot.dirty { background: var(--primary); }
  #toast {
    position: fixed;
    bottom: 20px;
    right: 20px;
    padding: 10px 14px;
    border-radius: 10px;
    background: var(--card);
    border: 1px solid var(--border);
    font-size: 13px;
    display: none;
    z-index: 50;
  }
`;

export function DashboardPage(props: {
  appName: string;
  origin: string;
  user: UserRow;
  links: LinkRow[];
}) {
  const publicUrl = `${props.origin}/${props.user.username}`;
  const bootstrapJson = JSON.stringify({
    username: props.user.username,
    displayName: props.user.display_name,
    bio: props.user.bio,
    avatarUrl: props.user.avatar_url,
    theme: props.user.theme,
    publishedAt: props.user.published_at,
    links: props.links.map((l) => ({
      id: l.id,
      title: l.title,
      url: l.url,
      isEnabled: l.is_enabled === 1,
    })),
  }).replace(/</g, "\\u003c");

  const clientScript = `
    (function () {
      const initial = JSON.parse(document.getElementById("bootstrap-data").textContent || "{}");
      let links = initial.links || [];
      let dirty = false;

      const linksList = document.getElementById("links-list");
      const statusText = document.getElementById("publish-status-text");
      const statusDot = document.getElementById("publish-dot");
      const toastEl = document.getElementById("toast");
      let toastTimer = null;

      function toast(msg) {
        toastEl.textContent = msg;
        toastEl.style.display = "block";
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => { toastEl.style.display = "none"; }, 2400);
      }

      function setDirty(isDirty, publishedAt) {
        dirty = isDirty;
        if (dirty) {
          statusDot.classList.add("dirty");
          statusText.textContent = "Unpublished changes — click Publish Changes to update static page";
        } else {
          statusDot.classList.remove("dirty");
          statusText.textContent = publishedAt ? ("Static page published (" + new Date(publishedAt).toLocaleString() + ")") : "Static page live";
        }
      }

      async function api(path, method, body) {
        const res = await fetch(path, {
          method,
          headers: { "Content-Type": "application/json" },
          body: body ? JSON.stringify(body) : undefined
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || "Request failed");
        }
        return data;
      }

      function renderLinks() {
        linksList.textContent = "";
        if (links.length === 0) {
          const empty = document.createElement("p");
          empty.className = "muted";
          empty.textContent = "No links yet. Add your first link above.";
          linksList.appendChild(empty);
          return;
        }

        links.forEach((link, idx) => {
          const row = document.createElement("div");
          row.className = "link-row" + (link.isEnabled ? "" : " disabled");

          const meta = document.createElement("div");
          meta.className = "link-meta";

          const titleEl = document.createElement("div");
          titleEl.className = "link-title";
          titleEl.textContent = link.title;

          const urlEl = document.createElement("div");
          urlEl.className = "link-url mono";
          urlEl.textContent = link.url;

          meta.appendChild(titleEl);
          meta.appendChild(urlEl);

          const actions = document.createElement("div");
          actions.className = "row-actions";

          const upBtn = document.createElement("button");
          upBtn.type = "button";
          upBtn.className = "btn btn-sm";
          upBtn.textContent = "↑";
          upBtn.disabled = idx === 0;
          upBtn.onclick = () => moveLink(idx, -1);

          const downBtn = document.createElement("button");
          downBtn.type = "button";
          downBtn.className = "btn btn-sm";
          downBtn.textContent = "↓";
          downBtn.disabled = idx === links.length - 1;
          downBtn.onclick = () => moveLink(idx, 1);

          const toggleBtn = document.createElement("button");
          toggleBtn.type = "button";
          toggleBtn.className = "btn btn-sm";
          toggleBtn.textContent = link.isEnabled ? "On" : "Off";
          toggleBtn.onclick = () => toggleLink(link);

          const editBtn = document.createElement("button");
          editBtn.type = "button";
          editBtn.className = "btn btn-sm";
          editBtn.textContent = "Edit";
          editBtn.onclick = () => editLink(link);

          const delBtn = document.createElement("button");
          delBtn.type = "button";
          delBtn.className = "btn btn-sm btn-danger";
          delBtn.textContent = "Delete";
          delBtn.onclick = () => removeLink(link.id);

          actions.append(upBtn, downBtn, toggleBtn, editBtn, delBtn);
          row.append(meta, actions);
          linksList.appendChild(row);
        });
      }

      async function moveLink(idx, dir) {
        const target = idx + dir;
        if (target < 0 || target >= links.length) return;
        const copy = [...links];
        [copy[idx], copy[target]] = [copy[target], copy[idx]];
        try {
          await api("/api/links/reorder", "POST", { orderedIds: copy.map((l) => l.id) });
          links = copy;
          renderLinks();
          setDirty(true);
        } catch (err) {
          toast(err.message);
        }
      }

      async function toggleLink(link) {
        try {
          const next = !link.isEnabled;
          await api("/api/links/" + encodeURIComponent(link.id), "PATCH", { isEnabled: next });
          link.isEnabled = next;
          renderLinks();
          setDirty(true);
        } catch (err) {
          toast(err.message);
        }
      }

      async function editLink(link) {
        const nextTitle = window.prompt("Link title:", link.title);
        if (nextTitle === null) return;
        const nextUrl = window.prompt("Link URL (e.g. https://... or monkeytype.com):", link.url);
        if (nextUrl === null) return;
        try {
          const res = await api("/api/links/" + encodeURIComponent(link.id), "PATCH", {
            title: nextTitle.trim(),
            url: nextUrl.trim()
          });
          link.title = nextTitle.trim();
          link.url = res.url || nextUrl.trim();
          renderLinks();
          setDirty(true);
          toast("Link updated");
        } catch (err) {
          toast(err.message);
        }
      }

      async function removeLink(id) {
        try {
          await api("/api/links/" + encodeURIComponent(id), "DELETE");
          links = links.filter((l) => l.id !== id);
          renderLinks();
          setDirty(true);
          toast("Link deleted");
        } catch (err) {
          toast(err.message);
        }
      }

      document.getElementById("add-link-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        const titleEl = document.getElementById("new-link-title");
        const urlEl = document.getElementById("new-link-url");
        try {
          const data = await api("/api/links", "POST", {
            title: titleEl.value.trim(),
            url: urlEl.value.trim()
          });
          links.push(data.link);
          titleEl.value = "";
          urlEl.value = "";
          renderLinks();
          setDirty(true);
          toast("Link added");
        } catch (err) {
          toast(err.message);
        }
      });

      document.getElementById("profile-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        try {
          await api("/api/profile", "PUT", {
            displayName: document.getElementById("displayName").value.trim(),
            bio: document.getElementById("bio").value.trim(),
            avatarUrl: document.getElementById("avatarUrl").value.trim(),
            theme: document.getElementById("theme").value
          });
          setDirty(true);
          toast("Profile saved — click Publish Changes to update static page");
        } catch (err) {
          toast(err.message);
        }
      });

      document.getElementById("publish-btn").addEventListener("click", async () => {
        try {
          await api("/api/profile", "PUT", {
            displayName: document.getElementById("displayName").value.trim(),
            bio: document.getElementById("bio").value.trim(),
            avatarUrl: document.getElementById("avatarUrl").value.trim(),
            theme: document.getElementById("theme").value
          });
          const res = await api("/api/publish", "POST");
          setDirty(false, res.publishedAt);
          toast("Static page published!");
        } catch (err) {
          toast(err.message);
        }
      });

      document.getElementById("copy-url-btn").addEventListener("click", async () => {
        const url = document.getElementById("public-url-text").textContent;
        try {
          await navigator.clipboard.writeText(url);
          toast("Copied public link!");
        } catch {
          toast("Copy failed — copy the URL manually");
        }
      });

      renderLinks();
      setDirty(false, initial.publishedAt);
    })();
  `;

  return (
    <AppLayout title={`Dashboard | ${props.appName}`}>
      <style dangerouslySetInnerHTML={{ __html: DASHBOARD_CSS }} />
      <div className="container">
        <header className="topbar">
          <div>
            <strong>{props.appName}</strong>
            <span className="muted mono" style="margin-left: 10px;">{`@${props.user.username}`}</span>
          </div>
          <form method="post" action="/logout" style="margin: 0;">
            <button type="submit" className="btn btn-sm">Sign out</button>
          </form>
        </header>

        <section className="card share-bar">
          <div style="min-width: 0;">
            <div className="status-pill">
              <span id="publish-dot" className="dot" />
              <span id="publish-status-text">Static page live</span>
            </div>
            <div id="public-url-text" className="mono" style="margin-top: 4px; font-weight: 600; word-break: break-all;">
              {publicUrl}
            </div>
          </div>
          <div style="display: flex; flex-wrap: wrap; gap: 8px;">
            <button id="copy-url-btn" type="button" className="btn">Copy Link</button>
            <a className="btn" href={`/${props.user.username}`} target="_blank" rel="noopener noreferrer">
              View Public Page ↗
            </a>
            <button id="publish-btn" type="button" className="btn btn-primary">
              Publish Changes
            </button>
          </div>
        </section>

        <div className="grid">
          <section className="card">
            <h2 style="margin: 0 0 14px; font-size: 16px;">Profile &amp; Theme</h2>
            <form id="profile-form">
              <div className="field">
                <label htmlFor="displayName">Display Name</label>
                <input id="displayName" name="displayName" required maxLength={80} value={props.user.display_name} />
              </div>
              <div className="field">
                <label htmlFor="bio">Bio</label>
                <textarea id="bio" name="bio" rows={3} maxLength={240}>{props.user.bio}</textarea>
              </div>
              <div className="field">
                <label htmlFor="avatarUrl">Avatar Image URL (optional)</label>
                <input id="avatarUrl" name="avatarUrl" type="text" value={props.user.avatar_url} placeholder="https://example.com/avatar.png" />
              </div>
              <div className="field">
                <label htmlFor="theme">Page Theme</label>
                <select id="theme" name="theme">
                  <option value="stage" selected={props.user.theme === "stage"}>Midnight Stage</option>
                  <option value="paper" selected={props.user.theme === "paper"}>Clean Paper (Light)</option>
                  <option value="sunset" selected={props.user.theme === "sunset"}>Warm Spotlight</option>
                </select>
              </div>
              <button type="submit" className="btn" style="width: 100%;">
                Save Profile Draft
              </button>
            </form>
          </section>

          <section className="card">
            <h2 style="margin: 0 0 14px; font-size: 16px;">Links</h2>
            <form id="add-link-form" style="display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 16px;">
              <input id="new-link-title" type="text" required maxLength={100} placeholder="Title (e.g. Buy Tickets)" style="flex: 1 1 160px;" />
              <input id="new-link-url" type="text" required placeholder="monkeytype.com or https://..." style="flex: 2 1 200px;" />
              <button type="submit" className="btn btn-primary">+ Add</button>
            </form>
            <div id="links-list" style="display: flex; flex-direction: column; gap: 10px;" />
          </section>
        </div>
      </div>

      <div id="toast" role="status" aria-live="polite" />
      <script id="bootstrap-data" type="application/json" dangerouslySetInnerHTML={{ __html: bootstrapJson }} />
      <script dangerouslySetInnerHTML={{ __html: clientScript }} />
    </AppLayout>
  );
}
