# Diffshift

[![Build, test and deploy](https://github.com/johnou/diffshift/actions/workflows/build.yml/badge.svg)](https://github.com/johnou/diffshift/actions/workflows/build.yml)

Diffshift is an installable code review app for GitLab merge requests and local patches. It starts with an interactive sample review in dark mode. Use the sun or moon in the top bar to switch themes.

**[Open Diffshift](https://just.johno.it/diffshift/)** on GitHub Pages. Choose **Settings → Install app** when available, or use your browser's install command. The hosted app connects directly to GitLab. For a self-managed instance that blocks cross-origin requests, use the local proxy below.

## Run locally

Use Node 22.18+ and npm. From this directory, run the following commands.

```sh
npm ci
npm run build
npm run preview -- --host 127.0.0.1
```

Open [Diffshift](http://127.0.0.1:4173/) and choose **Settings → Install app** when available, or use your browser's install command. For development, run `npm run dev`. The service worker runs only in the production build.

The same build in `dist/` can be served at the root of an HTTPS origin or in a subdirectory with a trailing slash. Serve `sw.js` with revalidation enabled. The service worker precaches app assets, fonts, icons and the analysis worker. After the first online visit you can reopen the app and load local files offline. Keep the local server running for the first visit, updates and any configured GitLab proxy.

## Open a review

1. Choose **Open diff** or press **Ctrl/⌘ O**. Paste a GitLab merge request URL, including any nested project groups. URLs ending in `/diffs` work.
2. For private projects use a personal access token with `read_api`. Publishing reviews, approving and managing discussions require `api` access and the appropriate project permissions. Some public projects also require authentication for discussions or revision history. See [GitLab token scopes](https://docs.gitlab.com/security/tokens/access_token_scopes/).
3. Confirm the GitLab host shown in the dialog before entering a token. Diffshift sends it in the PRIVATE-TOKEN header and keeps it in memory for the open review. Reloading or replacing the review clears the token.
4. To share the merge request, click the project in the top bar and choose **Copy Diffshift link**. The link opens the import dialog with the MR URL filled in. It contains the project path and MR number, so share it only with appropriate recipients. A localhost link requires Diffshift running at the same address on the recipient's device.

You can also drop a unified diff, upload a `.diff` or `.patch` file, or paste a patch. For a local branch, try `git diff main...HEAD > review.diff`. Email patches with multiple commits are displayed in patch order. Local files contain only the supplied hunks. Reviewing a GitLab URL enables fetching full source, discussions, revision history and raster images when permitted.

### Self-managed GitLab

Direct mode uses the GitLab REST API from the browser and requires HTTPS and cross-origin access. For a server that restricts cross-origin calls, set the exact GitLab base URL in a local `.env.local` file, then rebuild and restart the preview server.

```dotenv
GITLAB_URL=https://gitlab.example.org
```

Include the installation subpath if applicable. Vite development and preview servers then forward requests under `/gitlab-api/api/v4/projects/` to that fixed upstream, stripping `/gitlab-api`. Other hosts still use direct mode. No token belongs in the build configuration. For a shared deployment configure the same path mapping in your HTTPS reverse proxy. Restrict its upstream to your trusted instance and avoid logging credentials or caching API responses. The Vite preview server is for local use.

## Review workflow

- **Filter files** with `/`. The adjacent filter button also excludes extensions like `.lock` and patterns like `*.test.ts`, `src/generated/**` and `**/vendor/**`. Rules are case-insensitive. Use a comma or a new line between patterns. Clear all exclusions with **Reset → Apply filters**.
- **Navigate** with J and K, mark a file viewed with V and fold it with C. Switch between unified and split views with S. Press Ctrl/⌘ F to search the loaded code, including rows outside the viewport. The preferences menu includes wrapping, whitespace handling, font size, single-file review and patch download.
- **Read hands-free** with Space. Change the base rate with minus and plus or the rate menu. A toggles adaptive pacing. Imports, declarations and simple accessors move faster. Conditions and analysis findings slow the scroll. The pace label shows the inferred category and effective speed. Wheel or touch input pauses scrolling.
- **Inspect findings** with Analysis. A local worker checks added lines. It parses self-contained JS and TS hunks with Babel and uses text checks for partial hunks and other supported languages. These checks do not run the submitted code or perform project-wide type checking. They can miss problems or flag valid code.
- **Compare revisions** using All commits. Select a commit, a saved MR version, or a pair of snapshots. A hunk's expand icon fetches the complete file pair at the selected revisions. Text expansion is limited to 4 MB per side and raster previews to 16 MB. GitLab may omit content from very large diffs, and full source may require additional permissions. See [GitLab merge request diffs](https://docs.gitlab.com/api/merge_requests/#list-merge-request-diffs).
- **Review changes** by clicking line numbers, the file menu or a point on a new raster image. Drafts stay in memory until you submit or discard them. Use the current MR comparison to publish, or export notes as Markdown. Replies and resolution changes are immediate when you click the corresponding GitLab action. Submission posts each draft as a [discussion](https://docs.gitlab.com/api/discussions/) and sends any [approval](https://docs.gitlab.com/api/merge_request_approvals/) last, bound to the reviewed SHA. Submission is not atomic. After an interrupted request, check GitLab before retrying.
- **Keep track of progress** using Viewed. Auto-scroll marks expanded text files as it passes them and finishes the last file at the bottom. Manual scrolling, jumps, collapsed files and files without a text diff leave progress unchanged. Use **Reset review progress** beside the file count to clear all viewed marks in the current comparison, including hidden files, and return to the start. Progress is local to the device. Browser storage retains preferences, exclusion patterns and file fingerprints. Source, tokens, comments and drafts are excluded from persistent app storage. Export local reviews before closing.

## Scope

Diffshift covers the changes and review workflow. It does not replace GitLab project administration, editing, merging, CI management or conflict resolution. Native draft synchronization, blocking change requests, applying suggestions, multiline comment ranges and GitLab's licensed scanner reports still require GitLab. Discussion text is displayed as plain text. Open the project menu and choose **View on GitLab** to access the original MR.

## Verification

Run `npm test` for parsing, analysis, filtering, adaptive pacing and API tests. After `npm run build`, use `npm run test:browser` with Google Chrome installed. The test starts its own local preview and uses a temporary browser profile. It checks installation, offline reload, both themes, responsive layouts, 10,000-line scrolling and simulated GitLab workflows. Set `DIFFSHIFT_URL` to test an existing preview.

The [GitHub Actions workflow](.github/workflows/build.yml) runs both test suites and builds the app on pushes, pull requests and manual runs. It tests the production build at `/diffshift/` and keeps the downloadable `diffshift` artifact for 14 days. The workflow needs no GitLab credentials.

## GitHub Pages

Set **Settings → Pages → Build and deployment → Source** to **GitHub Actions**. Successful pushes and manual runs on `main` publish the tested `dist/` directory. Pull requests only build and test. The site inherits the account's custom domain.

With the preview running, the optional `node tests/public.mjs` check opens a public GitLab CLI merge request and a commit in Chrome without credentials. It performs only reads and depends on GitLab.com availability.

## License

Diffshift is available under the [MIT License](LICENSE). The production build includes `LICENSE` and `THIRD-PARTY-NOTICES.md` for the bundled libraries and fonts. Keep both files with redistributed builds.
