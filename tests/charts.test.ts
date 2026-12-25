import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AreaChart, BarChart, DonutChart, Gauge, RingProgress, Sparkline } from "../components/charts";
import { isGrayColor, PALETTE } from "../lib/palette";

function colors(html: string): string[] {
  return [...html.matchAll(/(?:stroke|fill)="([^"]+)"/g)].map((match) => match[1]).filter((value) => value.startsWith("#") || value.startsWith("rgb"));
}

describe("chart color regression", () => {
  it("renders every chart with non-gray series colors", () => {
    const html = [
      renderToStaticMarkup(createElement(Sparkline, { values: [1, 3, 2, 5], tone: "cyan" })),
      renderToStaticMarkup(createElement(AreaChart, { values: [2, 4, 3], tone: "blue" })),
      renderToStaticMarkup(createElement(BarChart, { values: [2, 5, 3], labels: ["A", "B", "C"], tone: "violet" })),
      renderToStaticMarkup(createElement(DonutChart, { slices: [{ label: "Bugs", value: 2, tone: "red" }, { label: "Feat", value: 5, tone: "green" }] })),
      renderToStaticMarkup(createElement(Gauge, { value: 82, label: "PASS", tone: "green" })),
      renderToStaticMarkup(createElement(RingProgress, { value: 75, tone: "amber" })),
    ].join("\n");
    const found = colors(html);
    expect(found.length).toBeGreaterThan(6);
    for (const color of found) {
      if (["#1E293B", "#C8D0DC", "#E8EEF7", "#94A3B8", "#22272B", "#d5dbe0", "#FFFFFF", "#aeb6bd"].includes(color)) continue;
      expect(isGrayColor(color), color).toBe(false);
    }
    expect(html).toContain(PALETTE.cyan);
    expect(html).toContain(PALETTE.green);
    expect(html).toContain(PALETTE.violet);
    expect(html).toContain("chart-line");
    expect(html).toContain("chart-bar");
  });

  it("treats muted gray tokens as gray and palette colors as chromatic", () => {
    expect(isGrayColor("#c8c8ce")).toBe(true);
    expect(isGrayColor("#22D3EE")).toBe(false);
    expect(isGrayColor("#3B82F6")).toBe(false);
  });
});
