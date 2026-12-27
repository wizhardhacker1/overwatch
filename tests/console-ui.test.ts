import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function read(file: string) {
  return fs.readFileSync(path.join(process.cwd(), file), "utf8");
}

describe("spacex console ui", () => {
  it("puts the enlarged logo and telemetry controls in a full-width header", () => {
    const shell = read("components/Shell.tsx");
    const logo = read("components/Logo.tsx");
    const css = read("app/globals.css");
    expect(shell).toContain('className="top-header"');
    expect(shell).toContain("<Logo name={appName} size={48} />");
    expect(shell).toContain("SYSTEMS NOMINAL");
    expect(shell).toContain("ATTENTION REQUIRED");
    expect(shell).toContain("TELEMETRY LIVE");
    expect(shell).toContain("Refresh now");
    expect(shell.indexOf("top-header")).toBeLessThan(shell.indexOf('className="nav"'));
    expect(shell).not.toContain("<Logo name={appName} compact={collapsed} />");
    expect(logo).toContain("MISSION CONTROL");
    expect(css).toMatch(/\.top-header\s*\{[^}]*grid-column:\s*1\s*\/\s*-1/);
    expect(css).toContain("#FF2E43");
    expect(css).toContain(".status-badge.alert");
  });
});
