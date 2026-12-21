import {
  type FormEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { normalizeToPubkey } from "applesauce-core/helpers";
import { Link, navigate, useLocation } from "./router.tsx";

const NAV: {
  to: string;
  label: string;
  description: string;
  blurb: string;
  icon: string;
  match: (path: string) => boolean;
}[] = [
  {
    to: "/",
    label: "Overview",
    description: "Storage and activity",
    blurb: "Check storage use, recent uploads and retention.",
    icon: "M2 12h5l3-9 4 18 3-9h5",
    match: (p) => p === "/",
  },
  {
    to: "/content",
    label: "Content",
    description: "Files and owners",
    blurb: "Find stored files and inspect their ownership and metadata.",
    icon: "M4 4h6l2 3h8v13H4z",
    match: (p) => p.startsWith("/content") || p.startsWith("/blobs"),
  },
  {
    to: "/users",
    label: "Users",
    description: "Accounts and usage",
    blurb: "Review storage use and reports by account.",
    icon: "M8 7a4 4 0 1 0 8 0 4 4 0 1 0-8 0M4 21a8 7 0 0 1 16 0",
    match: (p) => p.startsWith("/users"),
  },
  {
    to: "/reports",
    label: "Reports",
    description: "Flags and decisions",
    blurb: "Review flagged files and past decisions.",
    icon: "M5 21V4q4-3 8 0t7 0v10q-3 3-7 0t-8 0",
    match: (p) => p.startsWith("/reports"),
  },
  {
    to: "/moderation",
    label: "Moderation",
    description: "Bans and cleanup",
    blurb: "Manage restricted accounts and files taken offline.",
    icon: "M12 2 3 6v5q0 7 9 11 9-4 9-11V6zM9 12l2 2 4-5",
    match: (p) => p.startsWith("/moderation"),
  },
  {
    to: "/rules",
    label: "Storage rules",
    description: "Access and retention",
    blurb: "Preview upload permissions and expiry before applying rules.",
    icon: "M4 4h16v6H4zM4 14h16v6H4zM7 7h1m-1 10h1",
    match: (p) => p.startsWith("/rules"),
  },
  {
    to: "/settings",
    label: "Settings",
    description: "Server configuration",
    blurb: "Inspect the configuration in use on this server.",
    icon:
      "M3 6h5m4 0h9M3 12h11m4 0h3M3 18h5m4 0h9M8 4h4v4H8zM14 10h4v4h-4zM8 16h4v4H8z",
    match: (p) => p.startsWith("/settings"),
  },
];

/** Resolve a search box entry to a console path: blob hash, pubkey/npub, or content search. */
export function resolveSearch(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  const hash = value.toLowerCase().match(/[0-9a-f]{64}/)?.[0];
  if (/^[0-9a-f]{64}$/i.test(value) || (hash && /^https?:\/\//.test(value))) {
    return `/blobs/${hash}`;
  }
  if (/^(npub1|nprofile1)/.test(value)) {
    try {
      const pubkey = normalizeToPubkey(value);
      if (pubkey) return `/users/${pubkey}`;
    } catch { /* fall through to content search */ }
  }
  return `/content?q=${encodeURIComponent(value)}`;
}

function GlobalSearch() {
  const [value, setValue] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        input.current?.focus();
      }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const target = resolveSearch(value);
    if (target) {
      navigate(target);
      setValue("");
      input.current?.blur();
    }
  };
  return (
    <form onSubmit={submit} className="w-full min-w-0 max-w-sm" role="search">
      <label className="input w-full">
        <span className="sr-only">Search</span>
        <input
          ref={input}
          type="search"
          placeholder="Search hash, blob URL, npub, or MIME type"
          value={value}
          onChange={(e) =>
            setValue(e.target.value)}
        />
        <kbd className="kbd kbd-sm">⌘K</kbd>
      </label>
    </form>
  );
}

export function Layout({ children }: { children: ReactNode }) {
  const { path } = useLocation();
  const drawer = useRef<HTMLInputElement>(null);
  const scroll = useRef<HTMLElement>(null);
  const section = NAV.find((item) => item.match(path));
  // Close the mobile drawer after navigating.
  useEffect(() => {
    if (drawer.current) drawer.current.checked = false;
    scroll.current?.scrollTo(0, 0);
  }, [path]);

  return (
    <div className="drawer lg:drawer-open lc-console">
      <input
        id="admin-drawer"
        type="checkbox"
        className="drawer-toggle"
        ref={drawer}
      />
      <div className="drawer-content lc-workspace">
        <header className="admin-header-bar">
          <button
            type="button"
            onClick={() => {
              if (drawer.current) drawer.current.checked = true;
            }}
            className="btn btn-ghost btn-square lg:hidden"
            aria-label="Open menu"
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path d="M3 5h18M3 12h18M3 19h18" />
            </svg>
          </button>
          <div>
            <h1>{section?.label ?? "Blossom"}</h1>
            <p>{section?.blurb}</p>
          </div>
          <GlobalSearch />
        </header>
        <main ref={scroll} className="lc-grid-bg">
          {children}
        </main>
      </div>
      <div className="drawer-side z-30">
        <label
          htmlFor="admin-drawer"
          aria-label="Close menu"
          className="drawer-overlay"
        />
        <aside className="lc-rail">
          <Link to="/" className="lc-brand">
            <i className="lc-product" />Obelisk <em>Blossom</em>
          </Link>
          <nav className="lc-links" aria-label="Management">
            {NAV.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className="lc-nav-item"
                aria-current={item === section ? "page" : undefined}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d={item.icon} />
                </svg>
                <span>
                  {item.label}
                  <small>{item.description}</small>
                </span>
              </Link>
            ))}
          </nav>
          <div className="lc-rail-bottom">
            <div className="lc-identity">
              <span className="lc-avatar">AD</span>
              <span>
                Administrator<small>HTTP Basic Auth</small>
              </span>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
