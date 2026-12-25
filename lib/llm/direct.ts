import { truncateTitle } from "../safe";
import type { DashboardSnapshot } from "../types";

type OpsLike = {
  dora: { deploymentFrequency: number; leadTimeHours: number | null; changeFailureRate: number | null; mttrHours: number | null };
  quality: { bugsOpen: number; bugRatio: number; coverage: number | null; coverageStatus: string };
  sprint: { name: string; committed: number; completed: number; progress: number; atRisk?: boolean; split?: { bug: number; feature: number; debt: number } };
  health: { pipelinePassRate: number | null };
};

function todayUtc(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

function failedToday(snapshot: DashboardSnapshot, now = new Date()) {
  const day = todayUtc(now);
  return snapshot.ci.filter((run) => run.conclusion === "failure" && run.createdAt.slice(0, 10) === day);
}

export function answerDirectly(question: string, snapshot: DashboardSnapshot, ops: OpsLike, now = new Date()): string | null {
  const q = question.toLowerCase().replace(/[?!.]+$/g, "").trim();

  if (/^(which|what) builds failed today$/.test(q) || q === "which builds failed today") {
    const failed = failedToday(snapshot, now);
    if (!failed.length) return "No builds failed today.";
    const lines = failed.slice(0, 8).map((run) => `${run.repo} ${truncateTitle(run.name, 40)}`);
    return `${failed.length} build${failed.length === 1 ? "" : "s"} failed today: ${lines.join("; ")}.`;
  }

  if (/spending too much time on bugs|too much time on bugs|bug (load|ratio|time)/.test(q)) {
    const ratio = ops.quality.bugRatio;
    const bugs = ops.quality.bugsOpen;
    const split = ops.sprint.split;
    const heavy = ratio >= 25 || bugs >= 5;
    const splitText = split ? ` Sprint mix is ${split.bug} bug / ${split.feature} feature / ${split.debt} debt.` : "";
    return `${heavy ? "Yes" : "No"}. Bug ratio is ${ratio}% with ${bugs} open bugs.${splitText}`;
  }

  if (/release pipeline healthy|pipeline healthy|is (our|the) pipeline/.test(q)) {
    const pass = ops.health.pipelinePassRate;
    const failed = snapshot.ci.filter((run) => run.conclusion === "failure");
    const cfr = ops.dora.changeFailureRate;
    const healthy = (pass ?? 0) >= 90 && failed.length <= 1 && (cfr ?? 0) <= 15;
    const failText = failed.length
      ? ` Failing: ${failed
          .slice(0, 4)
          .map((run) => `${run.repo} ${truncateTitle(run.name, 32)}`)
          .join("; ")}.`
      : " No failing runs in the latest snapshot.";
    return `${healthy ? "Yes" : "No"}. Pipeline pass rate is ${pass ?? "n/a"}%, change failure rate is ${cfr ?? "n/a"}%.${failText}`;
  }

  if (/on track to hit sprint|sprint goals|sprint on track/.test(q)) {
    const sprint = ops.sprint;
    const onTrack = !sprint.atRisk && sprint.progress >= 60;
    return `${onTrack ? "Yes" : "No"}. ${sprint.name} is ${sprint.progress}% complete (${sprint.completed}/${sprint.committed})${sprint.atRisk ? ", marked at risk" : ""}.`;
  }

  if (/^(what is|what's) (our |the )?deployment frequency$/.test(q)) {
    return `Deployment frequency is ${ops.dora.deploymentFrequency} deploys/day. Lead time ${ops.dora.leadTimeHours ?? "n/a"}h, MTTR ${ops.dora.mttrHours ?? "n/a"}h.`;
  }

  return null;
}
