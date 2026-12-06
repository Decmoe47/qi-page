import { readFile, writeFile } from 'node:fs/promises'

const packageJson = JSON.parse(await readFile('package.json', 'utf8'))
const manifestPath = 'public/manifest.json'
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))

manifest.version = packageJson.version
await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)

const settingsPath = 'settings.html'
const settings = await readFile(settingsPath, 'utf8')
const versionLabel = /(<span id="version">)[^<]*(<\/span>)/
if (!versionLabel.test(settings)) {
  throw new Error('Could not find the version label in settings.html')
}

const updated = settings.replace(versionLabel, `$1${packageJson.version}$2`)
await writeFile(settingsPath, updated)
console.log(`Synced extension version to ${packageJson.version}`)
