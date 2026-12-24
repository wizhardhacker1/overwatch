"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

const LINKS = [
  ["/", "Overview"],
  ["/delivery", "Delivery"],
  ["/quality", "Quality"],
  ["/sprint", "Sprint"],
  ["/health", "Health"],
  ["/apps", "Apps"],
  ["/repos", "Repos"],
  ["/pulls", "Pull Requests"],
  ["/ci", "CI/CD"],
  ["/roadmap", "Roadmap"],
  ["/security", "Security"],
  ["/agents", "Agents"],
  ["/utilization", "Utilization"],
  ["/chat", "Chat"],
  ["/wizard", "Wizard"],
  ["/profile", "Profile"],
  ["/users", "Users"],
  ["/settings", "Settings"],
] as const;

export function Shell({
  appName,
  children,
}: {
  appName: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="app-shell">
      <aside className="nav">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            ◉
          </div>
          <div>
            <h1>{appName}</h1>
            <p>OPS</p>
          </div>
        </div>
        {LINKS.map(([href, label]) => (
          <Link key={href} href={href} className={pathname === href ? "active" : ""}>
            {label}
          </Link>
        ))}
        <div className="nav-foot">
          <button className="linkish" onClick={logout} type="button">
            Sign out
          </button>
          <div>SYSTEM STATUS · ONLINE</div>
        </div>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
