// Build portable glibc Linux archives on Linux or macOS. The CLI only uses
// Node built-ins. Do not ship Electron, native GUI modules or node_modules.
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const { execFileSync } = require('node:child_process')
const { version } = require('../package.json')
const nodeVersion = 'v24.24.0'
// https://nodejs.org/dist/v24.24.0/SHASUMS256.txt
const checksums = {
  arm64: '1d72b6c0f94bed300f455af7a57c373b1b899cf6768c51176b336a200db5de31',
  x64: 'e18f625c59096773a08eabc889e41a9b44a265478ca3ad36441b66f8216dde17',
}
const sources = [
  'cli',
  'copy',
  'conflict',
  'discovery',
  'disk',
  'file-sort',
  'i18n',
  'linux',
  'network',
  'service',
  'transport',
  'updates',
  'zerotier',
]
const hash = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex')
function buildLinux() {
  fs.mkdirSync('build/node', { recursive: true })
  fs.mkdirSync('dist', { recursive: true })
  const files = Object.entries(checksums).map(([arch, expected]) => {
    const base = 'node-' + nodeVersion + '-linux-' + arch
    const archive = base + '.tar.xz',
      cache = path.resolve('build/node', archive)
    if (!fs.existsSync(cache)) {
      execFileSync(
        'curl',
        [
          '-fsSL',
          '--retry',
          '2',
          '--max-time',
          '180',
          'https://nodejs.org/dist/' + nodeVersion + '/' + archive,
          '-o',
          cache + '.download',
        ],
        { stdio: 'inherit' },
      )
      if (hash(cache + '.download') !== expected)
        throw Error('Node.js SHA-256 mismatch: ' + archive)
      fs.renameSync(cache + '.download', cache)
    }
    if (hash(cache) !== expected) throw Error('Node.js SHA-256 mismatch: ' + archive)
    const folder = 'ZeroFile-Linux-' + arch
    const dir = path.join('dist', folder)
    fs.rmSync(dir, { recursive: true, force: true })
    fs.mkdirSync(path.join(dir, 'src'), { recursive: true })
    execFileSync('tar', [
      '-xJf',
      cache,
      '-C',
      dir,
      '--strip-components=1',
      base + '/bin/node',
      base + '/LICENSE',
    ])
    fs.renameSync(dir + '/LICENSE', dir + '/LICENSE.node')
    fs.chmodSync(dir + '/bin/node', 0o755)
    fs.copyFileSync('zerofile', dir + '/zerofile')
    fs.chmodSync(dir + '/zerofile', 0o755)
    for (const file of sources) fs.copyFileSync('src/' + file + '.js', dir + '/src/' + file + '.js')
    fs.cpSync('src/locales', dir + '/src/locales', { recursive: true })
    fs.cpSync('scripts/systemd', dir + '/systemd', { recursive: true })
    fs.copyFileSync('README.md', dir + '/README.md')
    if (fs.existsSync('docs')) fs.cpSync('docs', dir + '/docs', { recursive: true })
    fs.writeFileSync(dir + '/VERSION', version + '\n')
    execFileSync('tar', ['-czf', folder + '.tar.gz', folder], {
      cwd: 'dist',
      env: { ...process.env, COPYFILE_DISABLE: '1' },
    })
    return dir + '.tar.gz'
  })
  fs.writeFileSync(
    'dist/SHA256SUMS-linux',
    files.map((f) => hash(f) + '  ' + path.basename(f) + '\n').join(''),
  )
  return files
}
if (require.main === module) console.log(buildLinux())
module.exports = { buildLinux }
