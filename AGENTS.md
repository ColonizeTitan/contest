# Deploying Colonize Titan

Cloudflare Pages accepts the contents of `site/` directly. No compilation or ZIP
is required. Only create a ZIP for a requested archive or manual dashboard upload.
Run commands from the repository root.

## Open a pull request and wait for review

Never push directly to `main`, including for documentation changes. Push a
feature branch and open a non-draft pull request against `main`. Branch
pushes are for review and must not trigger a deployment.

1. Test locally, inspect the diff, and push only the intended commits. Link
   the PR and describe the behavior changes and tests.
2. After opening the PR and after each new push, check GitHub for automatic
   reviews, comments, and checks on the latest head SHA. If an automatic
   review does not start, request one with `@codex review` in a PR comment.
3. Wait for review to finish before merging or deploying. Read the feedback,
   address actionable findings, retest, and obtain review of any new commits.
   Passing tests, a pending reaction, and silence do not count as review.
   If review is missing or outstanding issues remain, keep the PR open,
   report the status and findings, and leave the deployment unchanged.
4. Merge through GitHub only when authorized, review is complete, and
   required checks pass. Verify the reviewed head SHA before merging.

## Keep GitHub and Cloudflare Pages in sync

For an authorized production release, fetch `origin/main` after the merge.
Verify the PR is included, test the clean checkout of the merged revision,
and deploy from that exact SHA. For a requested preview, use the reviewed
PR head. Record the previous deployment for rollback before publishing.

Check the Pages deployment source against the intended SHA. If deployment
or verification fails, retry safely and report any remaining mismatch.
Report the PR, review status, GitHub commit, and deployment URL.

## Before deployment

- Deploy only when the user requests it. Clarify the target if ambiguous.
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

**Preview** uses a non-production branch. Preview currently lacks `DB` and
`ADMIN_KEY`, so expect API requests to return 503. Verify the static site and
test database features locally. Never connect a preview to production D1.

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
