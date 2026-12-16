import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { preview } from 'vite'

const browser = await chromium.launchPersistentContext('', {
  channel: 'chrome',
  headless: true,
  viewport: { width: 1440, height: 940 },
})
const page = await browser.newPage()
const errors = []
page.on('pageerror', (e) => {
  errors.push(e)
  console.error(e)
})
page.on('console', (m) => {
  if (['warning', 'error'].includes(m.type())) console.log(m.text().slice(0, 200))
})
page.setDefaultTimeout(15000)
const url = process.env.DIFFSHIFT_URL || process.env.DIFFINITY_URL || process.env.DIFFER_URL
let server
const click = (name) => page.getByRole('button', { name, exact: true }).first().click()
const shot = async (label) => {
  const path = join(tmpdir(), 'diffshift-' + label + '.png')
  await page.screenshot({ path })
  console.log(path)
}
try {
  if (!url) server = await preview({ base: '/diffshift/', preview: { host: '127.0.0.1', port: 0 } })
  await page.goto(url || server.resolvedUrls.local[0])
  const base = new URL('./', page.url()).href
  if (!url) assert.equal(new URL(base).pathname, '/diffshift/')
  await page.evaluate(() => document.fonts.ready)
  await page.waitForSelector('.analysis .count:text("3")')
  assert.equal(await page.locator('.brand').innerText(), 'Diffshift')
  assert.match(await page.title(), / · Diffshift$/)
  const manifest = await page.evaluate(async () =>
    (await fetch(document.querySelector('link[rel=manifest]').href)).json(),
  )
  assert.equal(manifest.short_name, 'Diffshift')
  assert.equal(manifest.name, 'Diffshift — Code review')
  assert.equal(new URL(manifest.start_url, base).href, base)
  assert.equal(new URL(manifest.scope, base).href, base)
  assert.equal(await page.locator('.brand img').evaluate((img) => img.src), base + 'mark.svg')
  for (const icon of manifest.icons) assert.ok(new URL(icon.src, base).href.startsWith(base))
  await shot('desktop')
  await click('Switch to light mode')
  await page.setViewportSize({ width: 1280, height: 800 })
  await shot('light')
  await click('Switch to dark mode')
  await page.setViewportSize({ width: 393, height: 852 })
  await page.waitForTimeout(200)
  await shot('mobile')
  await click('Show file browser')
  await page.getByTitle('src/services/RateLimiter.ts', { exact: true }).first().click()
  await page.waitForTimeout(200)
  await shot('jump')
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.reload()
  const $ = (s) => page.locator(s).first()
  const progress = (count) => page.waitForSelector(`progress[value="${count}"]`)
  async function resetProgress() {
    await click('Reset review progress')
    await click('Reset progress')
    await progress(0)
  }
  assert.ok(await $('.dark').isVisible())
  await click('Code analysis, 3 findings')
  await $('.finding').click()
  await $('.focused').waitFor()
  assert.match(await $('.focused').innerText(), /console.debug/)
  await click('Split')
  await page.waitForTimeout(200)
  await shot('split')
  await click('Unified')
  await click('Exclude files and patterns')
  await page.getByText('.json', { exact: true }).click()
  await $('dialog textarea').fill('.json, **/middleware/**, *.test.ts')
  await click('Apply filters')
  assert.equal(await $('.side-title .count').innerText(), '8')
  await click('Exclude files and patterns')
  await click('Reset')
  await click('Apply filters')
  await $('#files').fill('clientKey')
  assert.equal(await $('.side-title .count').innerText(), '1')
  await $('.viewed').click()
  await page.getByRole('switch', { name: 'Hide viewed files' }).click()
  await click('Clear filters')
  await $('#files').fill('rateLimit.ts')
  await $('.tree-file').click()
  await $('#files').fill('')
  await $('.tree-file').click()
  await page.waitForTimeout(200)
  await click('Faster')
  await click('Start auto-scroll')
  await page.waitForTimeout(650)
  assert.ok((await $('.scroll').evaluate((el) => el.scrollTop)) > 10)
  await click('Pause auto-scroll')
  assert.equal(await $('progress').getAttribute('value'), '1')
  await click('Find in diff')
  await $('#find').fill('allowED')
  await $('.focused').waitFor()
  assert.match((await $('.focused').innerText()).toLowerCase(), /allowed/)
  await click('Next match')
  await click('Close search')
  await click('Compare revisions')
  await page.getByText('Enforce limits on API routes').click()
  assert.equal(await $('.side-title .count').innerText(), '4')
  await click('Compare revisions')
  await page.getByText('All commits (3)').click()
  await page.waitForTimeout(200)
  await $('.tree-file[title="README.md"]').click()
  await page.waitForTimeout(200)
  await shot('end')
  assert.equal(await $('.tree-file.active').getAttribute('title'), 'README.md')
  await click('Switch to light mode')
  await page.reload()
  assert.ok(await $('.light').isVisible())
  assert.equal(await $('progress').getAttribute('value'), '1')
  await click('Open diff')
  await click('Paste diff')
  const patch = ['alpha', 'beta', 'gamma']
    .map((name) =>
      [
        `diff --git a/${name}.ts b/${name}.ts`,
        `--- a/${name}.ts`,
        `+++ b/${name}.ts`,
        '@@ -0,0 +1,12 @@',
        ...Array.from({ length: 12 }, (_, i) => `+import './module${i}'`),
      ].join('\n'),
    )
    .join('\n')
  await $('dialog textarea').fill(patch)
  await $('dialog button.primary').click()
  await page.waitForSelector('h1:text("Pasted diff")')
  await progress(0)
  await click('Scroll speed')
  await click('4×')
  await click('Collapse beta.ts')
  await click('Start auto-scroll')
  await progress(2)
  await page.getByRole('button', { name: 'Start auto-scroll' }).waitFor()
  assert.deepEqual(
    await page.locator('.tree-file.seen').evaluateAll((nodes) => nodes.map((n) => n.title)),
    ['alpha.ts', 'gamma.ts'],
  )
  await click('Reset review progress')
  await click('Cancel')
  await progress(2)
  await resetProgress()
  assert.equal(await $('.scroll').evaluate((el) => el.scrollTop), 0)
  await click('Expand beta.ts')
  await page.getByRole('switch', { name: 'Hide viewed files' }).click()
  await click('Find in diff')
  await $('#find').fill('module0')
  await $('.focused').waitFor()
  await click('Start auto-scroll')
  await progress(1)
  await $('.tree-file.active[title="beta.ts"]').waitFor()
  await progress(3)
  await $('.no-files').waitFor()
  await resetProgress()
  assert.equal(await page.locator('.tree-file').count(), 3)
  console.log('Passed automatic review progress, hidden files and reset')
  console.log('Preparing 10k lines')
  const long =
    '--- a/b.txt\n+++ b/b.txt\n@@ -0,0 +1,10000 @@\n' +
    Array.from({ length: 10000 }, (_, i) => '+line ' + (i + 1)).join('\n')
  await click('Open diff')
  await click('Upload file')
  await $('input[type=file]').setInputFiles({
    name: 'large.diff',
    mimeType: 'text/x-diff',
    buffer: Buffer.from(long),
  })
  await page.waitForSelector('h1:text("large.diff")')
  assert.ok((await page.locator('.row.code').count()) < 100)
  await $('.scroll').evaluate((el) => (el.scrollTop = el.scrollHeight))
  console.log('Jumped to bottom')
  await page.getByText('line 10000', { exact: true }).waitFor()
  await progress(0)
  console.log('Passed interface, local import and virtual scrolling')
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
  assert.equal(await page.evaluate(() => navigator.serviceWorker.controller.scriptURL), base + 'sw.js')
  const cdp = await page.context().newCDPSession(page)
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors')
  assert.deepEqual(installabilityErrors, [])
  await page.context().setOffline(true)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.analysis .count:text("3")')
  await page.context().setOffline(false)
  console.log('Passed Chrome installability, offline reload and static analysis')
  const calls = []
  const refs = { head_sha: 'abcd', start_sha: 'abbc', base_sha: 'abc1' }
  const mr = {
    title: 'Update settings',
    author: { name: 'Alice' },
    source_branch: 'fix',
    target_branch: 'main',
    state: 'opened',
    changes_count: '1',
    sha: 'abcd',
    diff_refs: refs,
  }
  const file = {
    old_path: 'test.js',
    new_path: 'test.js',
    diff: '@@ -1 +1 @@\n-const a = 0;\n+const a = 1;\n',
  }
  await page.route('https://gitlab.example/**', async (route) => {
    const req = route.request()
    const path = new URL(req.url()).pathname
    const body = req.postDataJSON()
    const method = req.method()
    calls.push({ path, body, method, token: req.headers()['private-token'] })
    let json = []
    if (path.endsWith('/5')) json = mr
    if (path.endsWith('/diffs')) json = [file, { old_path: 'icon.png', new_path: 'icon.png', diff: '' }]
    if (path.endsWith('/commits')) json = [{ id: 'aabb', title: 'Prior commit' }]
    if (path.endsWith('/compare')) {
      assert.equal(new URL(req.url()).search, '?from=aabb&to=abcd&straight=true')
      json = { diffs: [file] }
    }
    if (path.endsWith('/icon.png/raw'))
      return route.fulfill({ path: 'public/icon-192.png', contentType: 'image/png' })
    if (path.endsWith('/test.js/raw'))
      return route.fulfill({ body: req.url().endsWith('abcd') ? 'const a = 1;\n' : 'const a = 0;\n' })
    if (path.endsWith('/discussions') && method === 'POST')
      json = {
        id: 'note-1',
        notes: [
          {
            id: 1,
            body: body.body,
            author: { name: 'Reviewer' },
            position: body.position,
            resolvable: true,
          },
        ],
      }
    if (path.endsWith('/notes')) json = { id: 2, body: body.body, author: { name: 'Reviewer' } }
    await route.fulfill({ json })
  })
  await click('Open diff')
  await $('dialog input').fill('https://gitlab.example/company/group/app/-/merge_requests/5')
  await $('dialog input[type="password"]').fill('fake-review-token')
  await $('dialog button.primary').click()
  await page.getByText(mr.title).waitFor()
  await page
    .context()
    .grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(base).origin })
  await page.locator('.breadcrumb').click()
  await click('Copy Diffshift link')
  await page.locator('dialog').waitFor({ state: 'hidden' })
  const shared = new URL(await page.evaluate(() => navigator.clipboard.readText()))
  assert.equal(
    new URLSearchParams(shared.hash.slice(1)).get('mr'),
    'https://gitlab.example/company/group/app/-/merge_requests/5',
  )
  shared.hash = ''
  assert.equal(shared.href, base)
  await click('Compare revisions')
  await click('Compare two revisions…')
  await click('Compare')
  await click('Return to all commits')
  await click('Compare images')
  await page.getByAltText('New image').click()
  await click('Comment')
  await $('dialog pre, dialog .location').waitFor()
  assert.match(await $('dialog .location').innerText(), /icon.png · \(/)
  await click('Close')
  await click('Expand file context')
  await click('Show changes only')
  assert.equal(await page.locator('.cell mark').count(), 2)
  await $('.add .add-comment').click()
  await $('dialog textarea').fill('Please check this.')
  await click('Save draft')
  await click('Start auto-scroll')
  await progress(1)
  await page.getByRole('button', { name: 'Start auto-scroll' }).waitFor()
  assert.equal(await $('.tree-file.seen').getAttribute('title'), 'test.js')
  assert.equal(await page.locator('.tree-file.seen').count(), 1)
  await resetProgress()
  await $('.review-actions .primary').click()
  await click('Approve')
  await click('Submit to GitLab')
  await page.getByText('Approved', { exact: true }).waitFor()
  assert.ok(calls.every((c) => c.token === 'fake-review-token'))
  const posted = calls.filter((c) => c.method === 'POST')
  assert.equal(posted.length, 2)
  assert.equal(posted[0].path, '/api/v4/projects/company%2Fgroup%2Fapp/merge_requests/5/discussions')
  assert.deepEqual(posted[0].body.position, {
    ...refs,
    position_type: 'text',
    old_path: 'test.js',
    new_path: 'test.js',
    new_line: 1,
  })
  assert.deepEqual(posted[1].body, { sha: 'abcd' })
  await click('Discussions')
  await click('Reply')
  await $('dialog textarea').fill('Response')
  await click('Reply on GitLab')
  await page.getByText('Response', { exact: true }).waitFor()
  await click('Resolve on GitLab')
  await page.getByText('Resolved', { exact: true }).waitFor()
  const stored = await page.evaluate(async () =>
    JSON.stringify([
      localStorage,
      sessionStorage,
      await Promise.all(
        (await caches.keys()).map(async (key) =>
          (await (await caches.open(key)).keys()).map((r) => r.url),
        ),
      ),
    ]),
  )
  assert.doesNotMatch(stored, /fake-review-token|gitlab.example|Please check this|Update settings/)
  console.log('Passed mocked GitLab review, replies, approval and storage checks')
  assert.deepEqual(errors, [])
} catch (e) {
  console.log(e)
  await shot('failure').catch(() => {})
  throw e
} finally {
  await Promise.all([browser.close(), server?.close()])
}
