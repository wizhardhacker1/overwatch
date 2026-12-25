import { withSessionUser } from "@/lib/auth";
import {
  buildWorkflow,
  controlSnapshot,
  debugBundle,
  decidePromotion,
  dispatchRollback,
  inspectEnvironments,
  listRunners,
  localReplay,
  oidcBundle,
  openTemplatePr,
  requestPromotion,
  saveFlaky,
  saveGate,
  saveGitops,
  saveRollout,
  saveTemplate,
  setFlakyStatus,
  runnerSnippet,
} from "@/lib/cicd-control";
import { guardMutation, guardRead } from "@/lib/guard";

function fail(error: unknown) {
  const message = error instanceof Error ? error.message : "cicd_failed";
  const status = message === "not_found" ? 404 : message === "forbidden" ? 403 : 400;
  return Response.json({ error: message }, { status });
}

export async function GET(request: Request) {
  const gate = await guardRead(request);
  if (gate instanceof Response) return gate;
  return withSessionUser(gate, async () => {
    try {
      const url = new URL(request.url);
      const view = url.searchParams.get("view");
      const repo = url.searchParams.get("repo") ?? "";
      if (view === "runners") return Response.json(await listRunners(repo), { headers: { "cache-control": "no-store" } });
      if (view === "environments") return Response.json(await inspectEnvironments(repo), { headers: { "cache-control": "no-store" } });
      return Response.json(controlSnapshot(), { headers: { "cache-control": "no-store" } });
    } catch (error) {
      return fail(error);
    }
  });
}

export async function POST(request: Request) {
  const gate = await guardMutation(request);
  if (gate instanceof Response) return gate;
  return withSessionUser(gate, async () => {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body.action !== "string") return Response.json({ error: "invalid_action" }, { status: 400 });
    try {
      switch (body.action) {
        case "save-template":
          return Response.json(saveTemplate(String(body.slug ?? ""), String(body.yaml ?? "")));
        case "build-workflow":
          return Response.json({
            yaml: buildWorkflow({
              slug: String(body.slug ?? "smart-caching"),
              runtime: body.runtime as "node" | "python" | "go" | "docker" | undefined,
              cache: body.cache !== false,
              matrixOs: Array.isArray(body.matrixOs) ? body.matrixOs.map(String) : undefined,
              matrixRuntime: Array.isArray(body.matrixRuntime) ? body.matrixRuntime.map(String) : undefined,
            }),
          });
        case "open-pr":
          return Response.json(
            await openTemplatePr({
              repo: String(body.repo ?? ""),
              branch: String(body.branch ?? ""),
              path: String(body.path ?? ""),
              yaml: String(body.yaml ?? ""),
            }),
          );
        case "runner-snippet":
          return Response.json({ snippet: runnerSnippet(String(body.label ?? "self-hosted")) });
        case "save-rollout":
          return Response.json(
            await saveRollout({
              projectId: String(body.projectId ?? ""),
              strategy: String(body.strategy ?? ""),
              stages: String(body.stages ?? ""),
              maxErrorRate: Number(body.maxErrorRate ?? 1),
              maxP95Ms: Number(body.maxP95Ms ?? 500),
              healthUrl: String(body.healthUrl ?? ""),
              repo: String(body.repo ?? ""),
              workflow: String(body.workflow ?? ""),
            }),
          );
        case "rollback":
          return Response.json(await dispatchRollback(String(body.id ?? "")));
        case "save-gitops":
          return Response.json(
            saveGitops({
              projectId: String(body.projectId ?? ""),
              repo: String(body.repo ?? ""),
              branch: String(body.branch ?? "main"),
              manifestPath: String(body.manifestPath ?? ""),
              cluster: String(body.cluster ?? ""),
              namespace: String(body.namespace ?? ""),
              tool: String(body.tool ?? ""),
            }),
          );
        case "save-gate":
          return Response.json(
            saveGate({
              environment: String(body.environment ?? ""),
              windowStart: String(body.windowStart ?? ""),
              windowEnd: String(body.windowEnd ?? ""),
              approvers: String(body.approvers ?? ""),
            }),
          );
        case "request-promotion":
          return Response.json(requestPromotion(String(body.projectId ?? ""), String(body.environment ?? "")));
        case "decide-promotion":
          return Response.json(decidePromotion(String(body.id ?? ""), body.decision === "rejected" ? "rejected" : "approved", String(body.note ?? "")));
        case "save-flaky":
          return Response.json(saveFlaky(String(body.repo ?? ""), String(body.testName ?? "")));
        case "flaky-status":
          setFlakyStatus(String(body.id ?? ""), String(body.status ?? ""));
          return Response.json({ ok: true });
        case "oidc":
          return Response.json(oidcBundle(String(body.provider ?? ""), String(body.repo ?? "")));
        case "debug-snippet":
          return Response.json({ yaml: debugBundle(Array.isArray(body.actors) ? body.actors.map(String) : []) });
        case "replay":
          return Response.json({ command: localReplay(String(body.repo ?? ""), String(body.workflow ?? "ci.yml"), String(body.job ?? "test")) });
        default:
          return Response.json({ error: "invalid_action" }, { status: 400 });
      }
    } catch (error) {
      return fail(error);
    }
  });
}
