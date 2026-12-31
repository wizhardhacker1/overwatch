# Changelog

## Unreleased

- Optional authenticator-app MFA (TOTP) with recovery codes, two-step login, admin reset, and a CLI lockout fallback.
- Profile MFA confirm uses a form submit so mouse click and Enter both work, with errors shown next to the MFA controls.
- Admin Users page can delete a user or reset a password; new and reset accounts must change the temporary password after login.
- CI can upload coverage with a signed bot webhook so the Code Quality card leaves `not_configured`.
- Opt-in public HTTPS with Caddy, Let's Encrypt, optional IP allowlist, and proxy-aware CSRF, Secure cookies, and HSTS.
- Side nav keeps a single Roadmap link. Per-app roadmaps stay on the global Roadmap page, project Roadmap tabs, and a compact app switcher.
- Public HTTPS keeps the app off published port 3000 and restores outbound DNS and internet access for GitHub and provider checks.
- Page loads reuse a derived encryption key, coalesce in-flight GitHub fetches, and load repository data with a concurrency limit.
- On-click project analysis, a working Add to roadmap action, a CI/CD capability matrix, and the SpaceX black/white palette.
- UI chrome, icons, buttons, and charts use the SpaceX black and white palette, with muted pass/fail colors only.
- Project analysis accepts longer JSON replies and shows a clear error when a model response is truncated or malformed.
- CI/CD is a GitHub Actions control plane with templates, runners, rollouts, GitOps targets, promotion gates, OIDC generators, flaky-test quarantine, and DORA bottlenecks.
- Repo health counts only open pull requests, explains needs-attention reasons, and can refresh live GitHub data on demand.
- Full-width mission header with a larger Overwatch emblem, and SpaceX flight-console telemetry traces on Overview and CI/CD.
- Public HTTPS host ports can be overridden with `CADDY_HTTP_PORT` and `CADDY_HTTPS_PORT`. CI binds 18080/18443 so the runner does not collide with host port 443. Host checks strip the request port so a non-default HTTPS port still matches `OVERWATCH_DOMAIN`.

## v1.0.0 — 2026-12-24

First release of Overwatch, the delivery command center for engineering managers, Scrum Masters, and DevOps.

### Added

- Username/password auth, admin and user roles, encrypted per-user credentials, CSRF, login lockout, and first-run setup.
- Overview, Delivery, Quality, Sprint, Health, CI/CD, Roadmap, Apps, Repos, Pull Requests, Security, Agents, Utilization, Chat, Wizard, Profile, Users, and Settings.
- Projects grid and per-project pages with features, ideas voting, timeline, and scoped metrics.
- Token-lean Ask Overwatch chat with direct metric answers, compact context, cache, and optional daily token budgets.
- Mission-control visual system, original logo, self-hosted fonts, and colored charts.
- Docker image, setup scripts, GitHub Actions CI, and vulnerability gates.

### Security

- AES-256-GCM secrets, SSRF allowlists, webhook HMAC and replay protection, and per-user data isolation.
