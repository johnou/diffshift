import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import { appendFileSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const notices = 'THIRD-PARTY-NOTICES.md'

// Optionally forward API calls to one configured GitLab instance, including
// installations hosted under a subpath. No server credentials are involved.
export default defineConfig(({ mode }) => {
  const instance = (
    process.env.GITLAB_URL ||
    loadEnv(mode, process.cwd(), 'GITLAB_URL').GITLAB_URL ||
    ''
  ).replace(/\/+$/, '')
  if (instance) {
    const url = new URL(instance)
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash)
      throw Error('GITLAB_URL must be an HTTPS base URL without credentials, query or fragment.')
  }
  const proxy = instance
    ? {
        '^/gitlab-api/api/v4/projects/': {
          target: instance,
          changeOrigin: true,
          followRedirects: false,
          rewrite: (path: string) => path.replace(/^\/gitlab-api/, ''),
        },
      }
    : undefined
  return {
    // Keep the downloadable build usable at both / and the Pages project path.
    base: './',
    define: { __INSTANCE__: JSON.stringify(instance) },
    build: { license: { fileName: notices } },
    server: { proxy },
    preview: { proxy },
    plugins: [
      react(),
      {
        name: 'diffshift-licenses',
        apply: 'build',
        generateBundle() {
          this.emitFile({ type: 'asset', fileName: 'LICENSE', source: readFileSync('LICENSE', 'utf8') })
        },
        writeBundle({ dir }) {
          // Vite's main bundle report omits the analysis worker and font assets.
          const extra = [
            '@babel/parser',
            '@fontsource-variable/inter',
            '@fontsource-variable/jetbrains-mono',
          ]
          for (const name of extra) {
            const license = readFileSync(join('node_modules', name, 'LICENSE'), 'utf8')
            appendFileSync(join(dir!, notices), '\n## ' + name + '\n\n' + license + '\n')
          }
        },
      },
      {
        name: 'diffshift-offline',
        apply: 'build',
        generateBundle(_, bundle) {
          const paths = [
            './',
            ...Object.keys(bundle).filter((key) => key.startsWith('assets/')),
            ...readdirSync('public'),
          ]
          const worker = readFileSync('worker.js', 'utf8')
          const hash = createHash('sha256')
            .update(worker)
            .update(readFileSync('index.html'))
            .update(JSON.stringify(paths))
          for (const file of readdirSync('public')) hash.update(readFileSync('public/' + file))
          this.emitFile({
            type: 'asset',
            fileName: 'sw.js',
            source:
              'const VERSION="' +
              hash.digest('hex').slice(0, 12) +
              '", FILES=' +
              JSON.stringify(paths) +
              ';\n' +
              worker,
          })
        },
      },
    ],
  }
})
