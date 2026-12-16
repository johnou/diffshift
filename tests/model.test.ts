import test from 'node:test'
import assert from 'node:assert/strict'
import {
  align,
  exclusionFilter,
  gitFile,
  localReview,
  position,
  fromSources,
  totals,
} from '../src/model.ts'
import { example } from '../src/example.ts'
import { analyze } from '../src/analyze.ts'
import { pace, multipliers } from '../src/pace.ts'
import { locate, gitlab } from '../src/gitlab.ts'

test('multi-file imports, added and removed line numbering, context labels, CRLF', () => {
  const text = `diff --git a/a b/a
--- a/a
+++ b/a
@@ -2,3 +2,4 @@ function load
 keep
-gone
+new
+another
 end
@@ -10 +11 @@
-x
+y
diff --git a/b b/b
new file mode 100755
--- /dev/null
+++ b/b
@@ -0,0 +1 @@
+start
\\ No newline at end of file
`
  const review = localReview(text.replaceAll('\n', '\r\n'))
  assert.deepEqual(totals(review.files), { added: 4, removed: 2 })
  assert.equal(review.files[0].hunks[0].label, '@@ -2,3 +2,4 @@ function load')
  assert.deepEqual(
    review.files[0].hunks[0].lines.map((l) => [l.old, l.next]),
    [
      [2, 2],
      [3, undefined],
      [undefined, 3],
      [undefined, 4],
      [4, 5],
    ],
  )
  assert.equal(review.files[1].status, 'Added')
  assert.equal(review.files[1].mode, '+x')
  assert.equal(review.files[1].hunks[0].lines.at(-1)?.kind, 'meta')
})
test('rename, mode, binary and deleted files stay visible', () => {
  const review = localReview(`diff --git a/a b/b
similarity index 100%
rename from a
rename to b
diff --git a/icon.png b/icon.png
Binary files a/icon.png and b/icon.png differ
diff --git a/c b/c
old mode 100644
new mode 100755
diff --git a/d b/d
deleted file mode 100644
--- a/d
+++ /dev/null
@@ -1 +0,0 @@
-removed
`)
  assert.equal(review.files[0].status, 'Renamed')
  assert.match(review.files[1].notice!, /Binary/)
  assert.equal(review.files[2].mode, '100644 → 100755')
  assert.equal(review.files[3].path, 'd')
  assert.equal(review.files[3].status, 'Deleted')
  assert.throws(() => localReview('not a diff'), /No changes/)
})
test('mailbox patch with version trailer and repeated changes to the same file', () => {
  const patch = `From c5d1d53ad Mon Sep 17 00:00:00 2001
Subject: [PATCH] update
---
 src/main.js | 2 +-
 1 file changed, 1 insertion(+), 1 deletion(-)

diff --git a/src/main.js b/src/main.js
--- a/src/main.js
+++ b/src/main.js
@@ -1 +1 @@
-old
+new
--\x20
2.45.0

`
  const result = localReview(patch + patch)
  assert.equal(result.files.length, 2)
  assert.notEqual(result.files[0].id, result.files[1].id)
})
test('exports are importable as a single multi-file diff', () => {
  const files = example().files
  const imported = localReview(files.map((f) => f.raw).join('')).files
  assert.deepEqual(totals(imported), totals(files))
  assert.deepEqual(
    imported.map((f) => f.path),
    files.map((f) => f.path),
  )
})
test('aligns replacement blocks, keeps line offsets when ignoring whitespace', () => {
  const f = fromSources('a.ts', 'const x=1\nfoo\n', 'const x = 1\nfoo\n', 1)
  const lines = f.hunks[0].lines
  assert.equal(align(lines, false, false).length, 3)
  assert.equal(align(lines, true, false).length, 2)
  assert.equal(align(lines, true, true)[0].left?.kind, 'same')
})
test('extensions, wildcards, directory globs and literal special characters', () => {
  const excluded = exclusionFilter('.png, **/generated/**, tests/*.spec.?s, *.min.js, a+b.ts\ncache/')
  for (const path of [
    'logo.PNG',
    'src/a.png',
    'generated/a.ts',
    'a/b/generated/q/u',
    'tests/login.spec.ts',
    'foo.min.js',
    'a+b.ts',
    'cache/build.txt',
  ])
    assert.ok(excluded(path), path)
  for (const path of [
    'png.ts',
    'a/generated.ts',
    'tests/unit/test.spec.js',
    'min.js',
    'aab.ts',
    'src/cache/file',
  ])
    assert.ok(!excluded(path), path)
})
test('adaptive speed handles declarations, imports, setters and branching logic', () => {
  for (const text of [
    'import { a } from "lib"',
    'from db import row',
    'const retries = 4',
    'private int retries;',
    'public void setName(String name) {',
    'this.name = name;',
  ])
    assert.ok(multipliers[pace(text)] > 1, text)
  for (const text of ['if (x > 0) {', 'const x = a && b', 'await queues.flush()'])
    assert.ok(multipliers[pace(text)] < 1, text)
})
test('analysis checks added syntax, skips strings, deleted lines and context, falls back on fragments', () => {
  const f = fromSources(
    'one.ts',
    'debugger;\n',
    'const foo: any = "debugger";\nif (a == b) run();\ntry { foo(); } catch {}\n',
    2,
  )
  assert.deepEqual(
    analyze(f)
      .map((a) => a.title)
      .sort(),
    ['Empty catch block', 'Explicit any', 'Loose equality'],
  )
  const fragment = gitFile(
    { old_path: 'x.ts', new_path: 'x.ts', diff: '@@ -4,0 +5,2 @@\n+  console.log(x);\n+}' },
    0,
  )
  assert.equal(analyze(fragment)[0].line, 5)
})
test('nested projects, instances under a subpath, safe URLs', () => {
  const result = locate(
    'https://host.example/lab/org/api/p/-/merge_requests/8/diffs?foo=1#test',
    'https://host.example/lab',
  )
  assert.equal(result.project, 'org/api/p')
  assert.equal(result.iid, 8)
  for (const link of [
    'http://host/example/a/-/merge_requests/2',
    'https://user@host/example/a/-/merge_requests/2',
    'https://host/example/a',
    'https://host/example/a/-/merge_requests/12junk',
  ])
    assert.throws(() => locate(link))
})
test('line positions send the appropriate side of each change and both paths', () => {
  const refs = { head_sha: 'head', base_sha: 'base', start_sha: 'start' }
  const file = gitFile(
    {
      old_path: 'old',
      new_path: 'new',
      renamed_file: true,
      diff: '@@ -5,2 +5,2 @@\n before\n-old\n+new',
    },
    2,
  )
  const [same, del, add] = file.hunks[0].lines
  assert.equal(position({ file, line: del }, refs).new_line, undefined)
  assert.equal(position({ file, line: add }, refs).old_line, undefined)
  assert.deepEqual(position({ file, line: same }, refs), {
    ...refs,
    old_path: 'old',
    new_path: 'new',
    position_type: 'text',
    old_line: 5,
    new_line: 5,
  })
})
test('follows pages, reports truncated files, prevents a mixed revision', async (t) => {
  let changed = false,
    reading = 0
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    assert.match(url, /^https:\/\/host\/api\/v4\/projects\/org%2Fapp\/merge_requests\/5/)
    assert.equal(options.redirect, 'error')
    assert.equal(new Headers(options.headers).get('PRIVATE-TOKEN'), 'mock-token')
    if (url.includes('/diffs?')) {
      const end = url.endsWith('page=2')
      return Response.json([{ old_path: 'x', new_path: 'x', diff: '', too_large: true }], {
        headers: { 'x-next-page': end ? '' : '2' },
      })
    }
    if (url.endsWith('/approvals')) return Response.json({ user_has_approved: true })
    if (url.includes('?')) return Response.json([])
    reading++
    return Response.json({
      author: { name: 'A' },
      diff_refs: { head_sha: 'head', base_sha: 'base' },
      sha: changed && reading % 2 === 0 ? 'other' : 'head',
    })
  })
  const api = gitlab('https://host/org/app/-/merge_requests/5', 'mock-token')
  const result = await api.load()
  assert.equal(result.files.length, 2)
  assert.equal(result.approved, true)
  assert.ok(result.warning)
  changed = true
  await assert.rejects(api.load(), /changed during loading/)
})
test('a truncated GitLab hunk does not prevent reviewing other files', () => {
  const broken = gitFile({ old_path: 'x', new_path: 'x', diff: '@@ -1,2 +1,2 @@\n-x\n+y' }, 1)
  assert.match(broken.notice!, /incomplete/)
  assert.match(broken.raw, /\+y/)
})
test('image review positions keep pixel coordinates and omit line numbers', () => {
  const refs = { head_sha: 'head', base_sha: 'base', start_sha: 'start' }
  const file = gitFile({ old_path: 'icon.png', new_path: 'icon.png', diff: '' }, 0)
  const point = { x: 22, y: 15, width: 100, height: 90 }
  assert.deepEqual(position({ file, point }, refs), {
    ...refs,
    ...point,
    position_type: 'image',
    old_path: 'icon.png',
    new_path: 'icon.png',
  })
})
