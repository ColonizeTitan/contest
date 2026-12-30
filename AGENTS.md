# Deploying Colonize Titan

Cloudflare Pages accepts the contents of `site/` directly. No compilation or ZIP
is required. Only create a ZIP for a requested archive or manual dashboard upload.
Run commands from the repository root.

## Normal workflow from pull request to production

For every change, including documentation, follow the full process through
merge and production deployment unless the user specifies a different scope
such as a draft, PR only, or preview. Never push directly to `main` or
deploy a feature branch to production.

1. Test locally, inspect the diff, and push the intended commits to a feature
   branch. Open a non-draft PR against `main` describing the change and tests.
2. Watch the PR for automatic review, comments, and checks. Confirm the review
   covers the latest head SHA. If no review starts, post `@codex review` as a
   top-level PR comment. Keep watching until the review finishes. Silence,
   a pending reaction, and passing tests do not count as a completed review.
3. Read the findings and address them as needed. Test the fixes, push them
   to the same branch, and explain how each finding was handled. Resolve
   addressed threads. If a finding does not apply, explain why on the PR.
4. After each round of fixes, post a new top-level PR comment containing
   `@codex review` to request another review. A commit message does not
   substitute for the comment. Repeat steps 2–4 until the latest revision
   has a completed review and no outstanding actionable findings.
5. Confirm required checks and approvals are satisfied. Merge through GitHub
   using the reviewed head SHA as the expected head. If the head changes,
   return to step 2. After the merge, deploy and verify production as below.

If review, checks, or approvals are blocked, keep the PR open, report the
blocker and any outstanding findings, and leave production unchanged.

## Keep GitHub and Cloudflare Pages in sync

For production, fetch `origin/main` after the merge.
Verify the PR is included, test the clean checkout of the merged revision,
and deploy from that exact SHA. For a requested preview, use the reviewed
PR head. Record the previous deployment for rollback before publishing.

Check the Pages deployment source against the intended SHA. If deployment
or verification fails, retry safely and report any remaining mismatch.
Report the PR, review status, GitHub commit, and deployment URL.

## Before deployment

- Use production for the normal workflow. Clarify the target if ambiguous.
- Review `git status --short --ignored --untracked-files=all -- site/` and the
  changes to be released. Wrangler uploads the local directory, including files
  outside Git. Keep secrets, test output and local configuration out of it.
- In Codex Cloud, use the installed Wrangler in each shell with
  `export PATH="/workspace/.contest-tools/node_modules/.bin:$PATH" XDG_CONFIG_HOME=/tmp/contest-config WRANGLER_SEND_METRICS=false`.
  Elsewhere, use `npx wrangler` in place of `wrangler`.
- Use the environment's `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
  Never print or commit credentials. Preserve the existing production D1
  binding `DB` and Pages secret `ADMIN_KEY`.

## Test locally

Start Pages with local D1 and a disposable admin key.

```sh
wrangler pages dev site --d1 DB=local --binding ADMIN_KEY="$(openssl rand -hex 24)" --port 8788
```

In a second shell, run the smoke check below with `BASE=http://127.0.0.1:8788`.
Test the changed behavior before publishing.

## Publish

Use an explicit branch because the local checkout may be on `work`. The branch
flag selects the Pages target. It does not fetch or switch Git branches.

**Production** serves https://colonizetitan.org from the Pages project
`colonizetitan`. Record the current deployment for rollback, then publish.

```sh
wrangler pages deployment list --project-name colonizetitan --environment production
wrangler pages deploy site --project-name colonizetitan --branch main
```

**Preview** uses a non-production branch. Its `DB` binding is the separate D1
database `colonizetitan-preview`, which holds test data only. Never connect a
preview to production D1. Preview has no `ADMIN_KEY` unless one is set in the
Pages settings, so admin requests return 503 without it.

```sh
wrangler pages deploy site --project-name colonizetitan --branch preview
```

## Verify

For production, set `BASE=https://colonizetitan.org`. For a preview, use the
URL Wrangler returned and run only the homepage check unless D1 is configured.

```sh
set -eo pipefail
curl -fsSL "${BASE:?}/" | grep -i 'Colonize Titan' >/dev/null
curl -fsS "$BASE/api/grants" | node -e '
  const data = JSON.parse(require("node:fs").readFileSync(0, "utf8"))
  require("node:assert/strict")(Array.isArray(data.rounds) && Array.isArray(data.ledger) && data.balances)'
```

Check the released change on the target URL. Report the deployment URL,
target and verification results, including any failed or skipped checks.
