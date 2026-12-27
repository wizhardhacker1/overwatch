"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Logo } from "./Logo";

const GROUPS = [
  {
    label: "Command",
    links: [
      ["/", "Overview"],
      ["/projects", "Projects"],
      ["/roadmap", "Roadmap"],
    ],
  },
  {
    label: "Delivery",
    links: [
      ["/delivery", "Delivery"],
      ["/quality", "Quality"],
      ["/sprint", "Sprint"],
      ["/ci", "CI/CD"],
      ["/pulls", "Pull Requests"],
    ],
  },
  {
    label: "Fleet",
    links: [
      ["/apps", "Apps"],
      ["/repos", "Repos"],
      ["/health", "Health"],
      ["/security", "Security"],
      ["/agents", "Agents"],
      ["/utilization", "Utilization"],
    ],
  },
  {
    label: "System",
    links: [
      ["/chat", "Chat"],
      ["/wizard", "Wizard"],
      ["/profile", "Profile"],
      ["/users", "Users"],
      ["/settings", "Settings"],
    ],
  },
] as const;

function NavIcon({ name }: { name: string }) {
  return (
    <svg className="nav-icon" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M8 4.5v3.2l2 1.2" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <title>{name}</title>
    </svg>
  );
}

function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  if (href === "/projects") return pathname === "/projects" || /^\/projects\/[^/]+$/.test(pathname);
  return pathname === href || pathname.startsWith(`${href}/`);
}

function reposNeedAttention(payload: { repos?: Array<{ status?: string }> } | null) {
  return (payload?.repos ?? []).some((repo) => repo.status === "needs_attention" || repo.status === "at_risk");
}

export function Shell({
  appName,
  children,
}: {
  appName: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [attention, setAttention] = useState(false);

  useEffect(() => {
    setCollapsed(window.localStorage.getItem("ow-nav-collapsed") === "1");
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function loadStatus() {
      try {
        const response = await fetch("/api/dashboard", { credentials: "same-origin" });
        if (!response.ok) return;
        const json = (await response.json()) as { repos?: Array<{ status?: string }> };
        if (!cancelled) setAttention(reposNeedAttention(json));
      } catch {
        if (!cancelled) setAttention(false);
      }
    }
    loadStatus();
    const timer = setInterval(loadStatus, 60_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  function toggleNav() {
    setCollapsed((value) => {
      const next = !value;
      window.localStorage.setItem("ow-nav-collapsed", next ? "1" : "0");
      return next;
    });
  }

  async function refreshNow() {
    const response = await fetch("/api/refresh", { method: "POST", credentials: "same-origin" });
    if (!response.ok) return;
    window.location.reload();
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
    router.push("/login");
    router.refresh();
  }

  return (
    <div className={`app-shell${collapsed ? " nav-collapsed" : ""}`}>
      <header className="top-header">
        <Logo name={appName} size={48} />
        <div className="header-telemetry">
          <span className={`status-badge ${attention ? "alert" : "nominal"}`}>
            <i className="pulse" />
            {attention ? "ATTENTION REQUIRED" : "SYSTEMS NOMINAL"}
          </span>
          <span id="sync-status">TELEMETRY LIVE</span>
          <button className="ghost" type="button" onClick={() => refreshNow()}>
            Refresh now
          </button>
        </div>
      </header>
      <aside className="nav" aria-label="Primary">
        <div className="nav-top">
          <button className="nav-toggle" type="button" onClick={toggleNav} aria-expanded={!collapsed} aria-controls="primary-nav">
            {collapsed ? "Expand" : "Collapse"}
          </button>
        </div>
        <nav id="primary-nav">
          {GROUPS.map((group) => (
            <div className="nav-group" key={group.label}>
              <div className="nav-label">{group.label}</div>
              {group.links.map(([href, label]) => {
                const active = isActive(pathname, href);
                return (
                  <Link key={href} href={href} className={active ? "active" : ""} aria-current={active ? "page" : undefined} title={label}>
                    <NavIcon name={label} />
                    <span>{label}</span>
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="nav-foot">
          <button className="linkish" onClick={logout} type="button">
            Sign out
          </button>
          <div>FLIGHT CONSOLE</div>
        </div>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
