# Overwatch metrics

All formulas use the signed-in user's connected data. If a source is missing, Overwatch shows sample data or `not_configured` rather than inventing a live number.

## DORA

Let `days` be the selected window (7, 14, or 30). Default sample window is 14.

- **Deployment frequency** = `deployments / days`, rounded to 1 decimal. A deployment is a successful pipeline/Actions run in the current implementation.
- **Lead time for changes** = median hours from first commit (or PR open if commit time is missing) to merge/deploy.
- **Change failure rate** = `failed deployments / total deployments * 100`, rounded to a whole percent.
- **MTTR** = median hours from incident open to restore. Sample incidents and failed deploys feed this until live incident data exists.

## PR cycle time

Median hours for:

- **Coding**: first commit → PR opened
- **Pickup**: PR opened → first review
- **Review**: first review → merge
- **Merge**: PR opened → merge

## Code quality

- **Coverage**: last uploaded percent for the user, or `not_configured`.
- **Alert counts**: open code-scanning, Dependabot, and secret-scanning alerts grouped by severity.
- **Open bugs**: count of open quality/security items used as the bug proxy when a dedicated bug tracker is not connected.
- **Bug ratio**: `bugs / max(open PRs, 1) * 100`.
- **PR size**: additions + deletions → `xs < 10`, `s < 50`, `m < 200`, `l < 500`, else `xl`.
- **Review coverage**: percent of PRs with at least one reviewer.

## Sprint

- **Progress** = `completed / committed * 100`.
- **Milestone progress** = `closed issues / (open + closed) * 100`.
- Jira uses the active sprint on the first board. If Jira is not connected, Overwatch falls back to GitHub milestones.

## Pipeline

- Stage status maps GitHub/Bitbucket job conclusions to queued, running, passed, failed, skipped.
- Running progress = `elapsed / typical duration`, clamped to 4–96%.
- Pass rate = successful completed runs / completed runs.
- Mean duration = average completed run length in seconds. P90 is the 90th percentile of those durations.
- Failed runs last 24h counts completed failures whose created time is within 24 hours.
- Flaky test rate = percent of repos that recorded both a success and a failure in the current window.
- Release readiness = `0.35*passRate + 0.25*sprintProgress + 0.20*(100-bugRatio) + 0.20*(100-changeFailureRate)`.

## Health

- Probe success is an HTTP 2xx from a public https URL within 5 seconds.
- Private, link-local, metadata, and DNS-rebinding targets are rejected.
