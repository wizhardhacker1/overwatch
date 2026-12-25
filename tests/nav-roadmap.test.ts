import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function read(file: string) {
  return fs.readFileSync(path.join(process.cwd(), file), "utf8");
}

describe("nav and roadmap links", () => {
  it("keeps a single Roadmap link and no per-app nav section", () => {
    const shell = read("components/Shell.tsx");
    expect(shell).toContain('["/roadmap", "Roadmap"]');
    expect(shell).not.toContain("App roadmaps");
    expect(shell).not.toContain("/projects/${app.id}/roadmap");
    expect(shell).toContain('aria-current={active ? "page" : undefined}');
    expect(shell).toContain("aria-expanded");
  });

  it("puts a roadmap tab, breadcrumbs, and app switcher on each project", () => {
    const project = read("app/(app)/projects/[id]/page.tsx");
    const roadmap = read("app/(app)/projects/[id]/roadmap/page.tsx");
    const index = read("app/(app)/roadmap/page.tsx");
    expect(project).toContain("/roadmap`}");
    expect(project).toContain("Roadmap");
    expect(roadmap).toContain('aria-label="Breadcrumb"');
    expect(roadmap).toContain('aria-label="Switch app roadmap"');
    expect(roadmap).toContain("/projects/${event.target.value}/roadmap");
    expect(index).toContain("/projects/${project.id}/roadmap");
    expect(index).toContain("Roadmaps by project");
  });
});
