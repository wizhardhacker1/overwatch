import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import fs from "node:fs";
import path from "node:path";
import { AreaChart, BarChart, DonutChart, Gauge, RingProgress, Sparkline } from "../components/charts";
import { isGrayColor, PALETTE } from "../lib/palette";

function colors(html: string): string[] {
  return [...html.matchAll(/(?:stroke|fill)="([^"]+)"/g)].map((match) => match[1]).filter((value) => value.startsWith("#") || value.startsWith("rgb"));
}

const BLUE_CYAN = /#22[dD]3[eE][eE]|#3[bB]82[fF]6|rgba\(34,\s*211,\s*238|rgba\(59,\s*130,\s*246|(?:^|[\s"'])(?:bg|text|border|from|to)-(?:blue|sky|cyan|indigo)-/;

describe("chart color regression", () => {
  it("renders charts without blue or cyan series colors", () => {
    const html = [
      renderToStaticMarkup(createElement(Sparkline, { values: [1, 3, 2, 5], tone: "white" })),
      renderToStaticMarkup(createElement(AreaChart, { values: [2, 4, 3], tone: "blue" })),
      renderToStaticMarkup(createElement(BarChart, { values: [2, 5, 3], labels: ["A", "B", "C"], tone: "white" })),
      renderToStaticMarkup(createElement(DonutChart, { slices: [{ label: "Bugs", value: 2, tone: "red" }, { label: "Feat", value: 5, tone: "green" }] })),
      renderToStaticMarkup(createElement(Gauge, { value: 82, label: "PASS", tone: "green" })),
      renderToStaticMarkup(createElement(RingProgress, { value: 75, tone: "amber" })),
    ].join("\n");
    const found = colors(html);
    expect(found.length).toBeGreaterThan(6);
    for (const color of found) {
      expect(color.toLowerCase()).not.toMatch(/22d3ee|3b82f6/);
    }
    expect(html).toContain(PALETTE.white);
    expect(html).toContain(PALETTE.green);
    expect(html).toContain("chart-line");
    expect(html).toContain("chart-bar");
    expect(isGrayColor("#FFFFFF")).toBe(true);
  });

  it("keeps UI chrome free of blue and cyan tokens", () => {
    const roots = ["app", "components", "lib/palette.ts", "public/logo.svg"];
    const files: string[] = [];
    const walk = (entry: string) => {
      const full = path.join(process.cwd(), entry);
      const stat = fs.statSync(full);
      if (stat.isDirectory()) {
        for (const child of fs.readdirSync(full)) walk(path.join(entry, child));
        return;
      }
      if (/\.(css|tsx|ts|svg)$/.test(entry)) files.push(full);
    };
    for (const root of roots) walk(root);
    const hits = files.flatMap((file) => {
      const text = fs.readFileSync(file, "utf8");
      return BLUE_CYAN.test(text) ? [path.relative(process.cwd(), file)] : [];
    });
    expect(hits).toEqual([]);
  });
});
