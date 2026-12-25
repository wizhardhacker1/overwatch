import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("chart layout", () => {
  it("keeps delivery charts inside the cycle-time card", () => {
    const page = fs.readFileSync(path.join(process.cwd(), "app/(app)/delivery/page.tsx"), "utf8");
    const css = fs.readFileSync(path.join(process.cwd(), "app/globals.css"), "utf8");
    const charts = fs.readFileSync(path.join(process.cwd(), "components/charts.tsx"), "utf8");
    expect(page).toContain('className="panel"');
    expect(page).toContain('className="chart-frame"');
    expect(page.indexOf("chart-frame")).toBeGreaterThan(page.indexOf("PR CYCLE TIME"));
    expect(css).toMatch(/\.chart-frame\s*\{[^}]*overflow:\s*hidden/);
    expect(css).toMatch(/\.spark\s*\{[^}]*height:\s*48px/);
    expect(charts).toContain('height="48"');
  });
});
