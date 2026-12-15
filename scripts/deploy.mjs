#!/usr/bin/env node
// Deploys CodeSlopes to Firebase from this machine: `npm run deploy`. It is what .github/workflows/deploy.yml did on
// every push to main until GitHub Actions was turned off on every prismhead26 repo (2026-12-15). The difference that
// matters: GitHub's secrets are gone, so the values come from your own .env (gitignored) and a service account key
// file you point GOOGLE_APPLICATION_CREDENTIALS at (or service-account.json here, also gitignored). This script only
// checks that each key is set; it never prints, copies or writes a value.
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const root = join(import.meta.dirname, '..')
const win = process.platform === 'win32'
const die = (m) => {
	console.error(`\nSTOP: ${m}`)
	process.exit(1)
}
const run = (cmd, args, env = process.env) => {
	console.log(`\n> ${cmd} ${args.join(' ')}`)
	const r = spawnSync(win ? `${cmd}.cmd` : cmd, args, { cwd: root, stdio: 'inherit', env, shell: win })
	if (r.status !== 0) die(`${cmd} ${args.join(' ')} failed`)
}

// The keys deploy.yml wrote into .env from GitHub secrets.
const REQUIRED = [
	'NEXT_PUBLIC_FIREBASE_API_KEY', 'NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN', 'NEXT_PUBLIC_FIREBASE_PROJECT_ID',
	'NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET', 'NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID', 'NEXT_PUBLIC_FIREBASE_APP_ID',
	'NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID', 'OPENAI_API_KEY', 'NEXT_PUBLIC_RECAPTCHA_SITE_KEY', 'RECAPTCHA_SECRET_KEY',
]
const envFile = join(root, '.env')
if (!existsSync(envFile)) die('no .env here. Copy .env.example to .env and fill in the values (it is gitignored).')
const set = new Set(
	readFileSync(envFile, 'utf8')
		.split(/\r?\n/)
		.map((l) => l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.+?)\s*$/))
		.filter((m) => m && m[2] !== '' && m[2] !== '""' && m[2] !== "''")
		.map((m) => m[1]),
)
const missing = REQUIRED.filter((k) => !set.has(k))
if (missing.length) die(`.env has no value for: ${missing.join(', ')}`)

const key = process.env.GOOGLE_APPLICATION_CREDENTIALS ?? (existsSync(join(root, 'service-account.json')) ? join(root, 'service-account.json') : null)
if (!key || !existsSync(resolve(root, key)))
	die('no service account key: set GOOGLE_APPLICATION_CREDENTIALS to its file, or put it at service-account.json here (gitignored)')
const tracked = spawnSync('git', ['ls-files', '--error-unmatch', '.env', 'service-account.json'], { cwd: root }).status === 0
if (tracked) die('.env or service-account.json is tracked by git: untrack it before deploying')

run('npm', ['ci'])
run('npm', ['run', 'lint'])
// No tests here, as deploy.yml ran none: the Jest suite has failed on main since before 2026-12-15 (6 of 9 suites:
// TransformStream is missing under jsdom, and a date test depends on the time zone). `npm run check` shows them;
// once they pass, add run('npm', ['test', '--', '--ci']) here.
// Advisory, as in deploy.yml: listed, never blocking.
spawnSync(win ? 'npm.cmd' : 'npm', ['audit', '--audit-level=high'], { cwd: root, stdio: 'inherit', shell: win })
const env = { ...process.env, GOOGLE_APPLICATION_CREDENTIALS: resolve(root, key) }
run('npx', ['--yes', 'firebase-tools', 'experiments:enable', 'webframeworks'], env)
run('npx', ['--yes', 'firebase-tools', 'deploy', '--only', 'hosting,firestore,functions,storage', '--force'], env)
console.log('\nDeployed.')
