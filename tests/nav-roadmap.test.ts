import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function read(file: string) {
  return fs.readFileSync(path.join(process.cwd(), file), "utf8");
}

describe("nav and roadmap links", () => {
  it("groups the side nav and links each app roadmap", () => {
    const shell = read("components/Shell.tsx");
    expect(shell).toContain("App roadmaps");
    expect(shell).toContain("/projects/${app.id}/roadmap");
    expect(shell).toContain('aria-current={active ? "page" : undefined}');
    expect(shell).toContain("aria-expanded");
  });

  it("puts a roadmap tab and breadcrumbs on each project", () => {
    const project = read("app/(app)/projects/[id]/page.tsx");
    const roadmap = read("app/(app)/projects/[id]/roadmap/page.tsx");
    const index = read("app/(app)/roadmap/page.tsx");
    expect(project).toContain("/roadmap`}");
    expect(project).toContain("Roadmap");
    expect(roadmap).toContain('aria-label="Breadcrumb"');
    expect(index).toContain("/projects/${project.id}/roadmap");
  });
});
