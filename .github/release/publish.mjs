import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { getIDToken, setSecret } from '@actions/core'
import { publish } from 'libnpmpublish'

const registry = 'https://registry.npmjs.org/'
const packageName = '@lynx-lab/deep-links'
const repository = 'PopLocker714/lynx-deep-links'
const repositoryUrl = `https://github.com/${repository}`
const oidcPackage = packageName.replace('/', '%2f')
const archivePath = process.argv[2]
const expectedSha256 = process.env.EXPECTED_SHA256 ?? ''

if (
    process.env.GITHUB_ACTIONS !== 'true' ||
    process.env.GITHUB_REPOSITORY !== repository ||
    process.env.GITHUB_REF !== 'refs/heads/main'
) {
    throw new Error('Publication requires the GitHub Actions workflow on main')
}
if (!archivePath || !/^[0-9a-f]{64}$/.test(expectedSha256)) {
    throw new Error('Publication requires the archive and its accepted SHA-256')
}

const archive = readFileSync(archivePath)
const sha256 = createHash('sha256').update(archive).digest('hex')
if (sha256 !== expectedSha256) {
    throw new Error('Archive changed before publication')
}
const metadata = JSON.parse(
    execFileSync('tar', ['-xzOf', '-', 'package/package.json'], {
        input: archive,
        encoding: 'utf8',
    }),
)
if (
    metadata.name !== packageName ||
    metadata.private === true ||
    metadata.repository?.url !== repositoryUrl ||
    (metadata.tag !== undefined && metadata.tag !== 'next') ||
    !/^\d+\.\d+\.\d+-rc\.[1-9]\d*$/.test(metadata.version)
) {
    throw new Error('Expected a public Deep Links release candidate')
}

const idToken = await getIDToken('npm:registry.npmjs.org').catch(() => {
    throw new Error('Cannot obtain GitHub OIDC identity for npm')
})
const response = await fetch(`${registry}-/npm/v1/oidc/token/exchange/package/${oidcPackage}`, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(30_000),
    headers: { Authorization: `Bearer ${idToken}`, Accept: 'application/json' },
}).catch(() => {
    throw new Error('Cannot reach npm OIDC exchange')
})
if (!response.ok) {
    throw new Error(`npm OIDC exchange failed: HTTP ${response.status}`)
}
const { token } = await response.json()
if (typeof token !== 'string' || token.length === 0) {
    throw new Error('npm OIDC exchange returned no token')
}
setSecret(token)

await publish(metadata, archive, {
    registry,
    '//registry.npmjs.org/:_authToken': token,
    access: 'public',
    defaultTag: 'next',
    provenance: true,
    fetchRetries: 0,
})
console.log(`Published ${packageName}@${metadata.version} to next, SHA-256 ${sha256}`)
