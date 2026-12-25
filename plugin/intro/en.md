### Follow your first pull request

An independent community plugin. Open the dashboard to see your open PRs or follow another by number. Sign in with GitHub CLI on the host or configure a read-only fallback in desktop plugin details. Network reads go to api.github.com. No GitHub writes, changes to existing watchers or schedules.

### Skip individual watches

In Mine, choose Enable auto-follow and confirm once. Radar checks current and future open makecindy/cindy PRs by the signed-in account every two minutes. Initial setup records a baseline. A discussion hold stops Radar dispatch.

You can also opt into Smart route guard (off by default, uses local `control` permission). Pick one local Cindy custom smart route; when an idle dedicated task for an open PR uses an unavailable model or has <= 10% quota remaining, Radar binds it to your chosen smart route (or apply it manually with one tap). Existing smart routes, permissions, and route definitions are never modified, and no task delete/fork/rewind calls exist.

You can also opt into Auto-pause GitHub follow-up on hold (off by default, uses local `scheduler` permission). When an owned `makecindy/cindy` PR gets `awaiting-discussion`, Radar pauses its exact matching local GitHub follow-up schedule so comments or bots stop waking it. Once the hold label is verified removed and the PR is still open, Radar resumes that exact schedule back to GitHub without sending a duplicate wake. Only schedules paused by Radar are ever resumed; nothing is deleted, global settings are untouched, and other or manually paused schedules are ignored. Closed or merged PRs stay paused. Turning takeover off leaves a one-tap restore control.

For PRs without a managed GitHub schedule, once the hold lifts and the PR is verified open, the unique dedicated idle task linked to it can resume under your approved AI settings. Only material updates to commits, human reviews, threads, blocked checks and conflicts trigger further wakes. Release is not approval.

Missing links and competing watchers produce notifications only. Radar never creates a follow-up task or changes GitHub schedules. Busy tasks and transient quota failures can wait up to 24 hours. Up to 48 watches in total, including 24 manual. Individual choices, pauses and removals take precedence. Turning this off clears automatic work and keeps manual watches. Independent of mainline screening. Off by default.

### Check why a PR has not resumed

Tap Check follow-up on a PR, or ask “Check follow-up for Cindy PR #123” with an owned or watched number. One read checks the current head, CI, human reviews, unresolved threads, conflicts and blockers. It never binds or wakes a task.

To decide on each change, select Ask each time in Watching, then Choose original task and link a dedicated task. Confirm a subscription and wake budget in AI setup. After a hold is lifted or another material change occurs, tap Check follow-up. If eligible, choose Wake linked task or Skip this change. Both require Cindy confirmation. Waking costs one unit. Skipping uses none. Check again after changes or two minutes. For queued or uncertain deliveries, open the original task to verify. Radar will not resend. Existing automatic modes are unchanged.

### Open an existing task

Mine and Watching put open PRs without discussion holds first, before paginating. On-hold PRs follow, with finished ones last. Use Open task under a PR or choose from Linked tasks when several exist. Cindy confirms mobile navigation. Desktop navigation requires task viewing permission. Opening a task sends no messages and changes no follow-up settings.

Find bugs checks recent changes. Enable just the rule checks to collect leads. AI setup controls optional subscription use. Choose auto-follow for your PRs or bind individually.

### Check what is running

Confirmation replaces the activation form with an enabled state, model, usage, waiting reason and pause controls. A message near the bottom confirms the change. Enabled checks wait for valid quota and an idle computer. Use View quota or edit to change configuration.

### Expand coverage

Existing settings keep the incremental scope. In Find bugs or AI setup, choose Enable deep and behavior checks and confirm, or add only deep review. Check the scope again after pausing mainline or changing AI configuration. Stop an accepted run in its own task.

- Recent checks sample two of the latest 12 commits from the last seven days.
- Deep rounds alternate with recent checks. Each visits one of 12 public mobile or desktop module entry files, including older code. It compares file history with the parent and reads one eligible same-directory import if available. Files must be non-binary and at most 24 KB. Current, prior and related context sent to the model is capped at 15000, 6500 and 4800 characters respectively. Some sensitive lines are filtered. Coverage is partial.
- Behavior checks replay recognized changes to predicates with synthetic events for late results, repeated clicks, reconnects, sleep and resume, concurrent edits and thresholds. Built-in comparisons never execute downloaded source. Replay is model-free.

Rules alone create no tasks. Native decisions can rank candidates. With separately confirmed coverage, ACP uses a dedicated Review task for static inspection or a Replay task for writing and running offline tests with synthetic inputs. These ordinary ask-permission tasks may need approval. A separate workspace provides no OS-level isolation. Test reports and differences require manual verification before a repair checklist can be generated.

All scopes share a limit of one round per 30 minutes and six per rolling day. One model unit per round at most, using existing limits and reserves. Unknown quota blocks automatic model use.

### Totals and independent mainline checks

Mine counts all your open PRs in the repository. Watching covers the entire watch list. Only open PRs on hold count, once per PR. An unavailable count displays a dash.

In Find bugs, enable 0-token rule checks to read public changes, find possible duplicates and keep comparisons without a subscription, model calls, new tasks or PR wakes.

In AI setup, choose Antigravity and a specific model to inspect its subscription windows. Default routes, smart groups, remote providers and same-name APIs are excluded. Stale or incomplete readings block analysis. Saving preferences never starts it.

Refresh reads the latest snapshot available to Cindy. If stale, view usage in an existing Antigravity task and refresh here. Each window must have a reading less than three minutes old, a remaining percentage above the reserve and a valid reset time. When busy or waiting for fresh readings, enabled checks retry on the next poll without using a scan slot.

For recent changes, only after you choose Enable ACP mainline analysis and confirm, a new lead with sufficient quota and an idle host can create or reuse one visible Cindy PR Radar · Mainline task per selected model. Each delivery costs one unit. Full-turn token use cannot be capped. The task has an isolated working directory and ordinary ask permissions. It is instructed to classify public snippets without using tools. Uncertain receipts block more analysis without resending. Pause under Find bugs. Stop an accepted run in the task itself. Matching PR wakes require separate opt-in and previous binding.

### After a discussion hold

In Watching choose Notify only (default), One read-only recheck, Continuous follow-up or Ask each time on each PR. Choose the original dedicated idle local task and confirm, even during a hold. Existing links keep their selected mode. Keep other GitHub watchers in place and choose Notify only if there is competition.

While Cindy runs on the computer, Radar checks about every two minutes and badges changes. An observed hold stops new model work on that PR. With AI enabled, a verified removal on an open PR can wake the linked task. Removal is not approval. Continuous mode sends material changes to the same task, including new commits, current human reviews, unresolved threads, failed or blocked CI and conflicts. Local fixes and verification stay within previous authorization. PR follow-up makes no new tasks, claims, comments, pushes or merges.

Busy periods, cooldown and low quota keep the latest pending work for up to a day. Renewed holds, pause and stop clear pending work. Merge or closure ends monitoring. Inspect uncertain deliveries before relinking. Select Radar under task plugins with stop-on-failure to guard subsequent supported requests. In-flight requests cannot be recalled.

### Quota source

AI setup lists Codex, Claude Code and Antigravity. An ACP route or Gemini API alone cannot verify Antigravity quota. Each source has its own reserve. The rolling 24-hour limit is shared. Unified settings only save preferences. Confirm the local account and model in AI setup after changing source. Wakes require the same verified subscription as the task. A decision model is optional for wakes. No automatic spend for readings three minutes old or older, unclear billing, a route mismatch or busy tasks.

### Limits and evidence

Model use starts off. Enable spare capacity in the dashboard. Radar checks verifiable local subscription windows, keeps a reserve and yields to working tasks. One native decision or one wake counts as one unit against a rolling 24-hour cap. Units cannot cap token use within a resumed task. Manual triage remains available when quota is unknown. No automatic paid fallback.

Only public code, file paths, check names and change signals go to the selected decision model. Task lists, links and summaries verify identity and availability. Radar never forwards task history. Evidence stays on this computer. Never enter secrets. Copy the repair checklist for review in the original task after reproducing the issue.

### Independent mainline checks

Choose a local native subscription decision model in AI setup. Enable mainline and confirm. Open Find bugs for code excerpts, parent comparisons and possible duplicates. Up to six rounds per rolling day, at most once per half hour. Each incremental round samples up to two of the latest 12 commits from the past week, up to 30 files per commit. At most one decision per round within the shared unit limit. Recent checks send short public code excerpts. Insufficient quota stops model-based scanning. Record a reproduction and impact before copying a checklist. No automatic code changes or posts.

Link only idle, single-PR tasks without GitHub or other automatic followers. Detected followers, task activity or changed associations prevent a wake. Unlink in the dashboard. Separate manual allocations require confirmation and can incur charges.

### Plugin feedback · v1.8.0

[Check existing issues](https://github.com/armyja/pr-radar-community/issues) before you [report a bug or request a feature](https://github.com/armyja/pr-radar-community/issues/new/choose) in the separate community repository. Issues are public. Remove account details, task content, paths and credentials before submitting manually. No automatic reporting.
