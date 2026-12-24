"use client";

import { statusDot, useDashboard } from "@/components/useDashboard";

export default function AppsPage() {
  const { data } = useDashboard<any>();
  if (!data) return <p className="muted">Loading products…</p>;
  return (
    <>
      <h2>Apps / Products</h2>
      <p className="muted">Repos grouped by config/products.json. Future integrations stay as extension slots.</p>
      <div className="repo-grid">
        {data.products.map((product: any) => (
          <article className="panel" key={product.id}>
            <div>
              <span className={`dot ${statusDot(product.status)}`} />
              {product.name}
            </div>
            <div className="muted">Release {product.latestRelease ?? "none"}</div>
            <div>Open PRs {product.openPrs}</div>
            <div>Failed runs {product.failedRuns}</div>
            <div>Alerts {product.alerts}</div>
            <div className="dim">{product.repos.join(", ") || "No matching repos"}</div>
          </article>
        ))}
      </div>
      <section className="panel">
        <h3>Planned integrations</h3>
        {data.futureIntegrations.map((slot: any) => (
          <div className="row" key={slot.id}>
            <div>
              <div>{slot.title}</div>
              <div className="dim">{slot.description}</div>
            </div>
            <div className="muted">{slot.status}</div>
          </div>
        ))}
      </section>
    </>
  );
}
