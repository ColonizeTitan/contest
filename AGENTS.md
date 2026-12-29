# Deploying Colonize Titan

Cloudflare Pages accepts the contents of `site/` directly. No compilation or ZIP
is required. Only create a ZIP for a requested archive or manual dashboard upload.
Run commands from the repository root.

## Keep GitHub and Cloudflare Pages in sync

Never deploy without pushing to the repository, and never push without deploying.
Treat the two actions as one release, including documentation-only changes.
If the target or permission for either action is unclear, ask before doing either.

1. Test locally, commit all intended changes, and verify that the working tree
   is clean. Record the commit SHA and the current Pages deployment for rollback.
2. Push the commit to the corresponding GitHub branch (`main` for production)
   and verify the remote branch points to that SHA. If the push fails, stop
   before deploying.
3. Deploy `site/` from that same commit to the matching Pages environment.
   Verify the target URL and check the Pages deployment source against the
   pushed SHA. Report both the GitHub commit and the Pages deployment URL.

If deployment or verification fails after the push, retry safely. Report any
remaining mismatch immediately with the affected SHA and deployment URL.
Keep the release open until both sides match and verification passes.

## Check for automatic code reviews

After every push, check the pushed commits on GitHub for automated review
comments, check runs, and reviews on any associated pull request. Recheck
after deployment to allow time for asynchronous reviews. Report the review
status, link to any findings, and flag unresolved issues. If no review appears,
say so explicitly. Passing tests or a successful deployment do not confirm
that a review ran.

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
