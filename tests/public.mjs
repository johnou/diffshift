import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage()
  page.on('pageerror', console.error)
  page.on('response', (r) => {
    if (r.url().includes('gitlab.com/api/')) console.log(r.status(), new URL(r.url()).pathname)
  })
  await page.goto(
    process.env.DIFFSHIFT_URL ||
      process.env.DIFFINITY_URL ||
      process.env.DIFFER_URL ||
      'http://127.0.0.1:4173',
  )
  await page.getByText('Open diff', { exact: true }).click()
  await page
    .locator('dialog input')
    .first()
    .fill('https://gitlab.com/gitlab-org/cli/-/merge_requests/1000')
  await page.locator('dialog button.primary').click()
  await page.waitForSelector('.iid:text("!1000"),[role=alert]', { timeout: 20000 })
  const error = page.locator('[role=alert]')
  if (await error.count()) throw Error(await error.innerText())
  const n = await page.locator('.tree-file').count()
  assert(n > 0)
  console.log(n, 'files loaded in Chrome', await page.locator('.warning').allTextContents())
  await page.getByTitle('Compare revisions').click()
  await page.locator('.commits .popup button').last().click()
  await page.waitForSelector('.loading', { state: 'hidden', timeout: 20000 })
  console.log(
    'Commit',
    await page.locator('.commits .plain').innerText(),
    await page.locator('.toast').allTextContents(),
  )
  assert.notEqual(await page.locator('.commits .plain').innerText(), 'All commits')
} finally {
  await browser.close()
}
