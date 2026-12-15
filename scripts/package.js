// Build all portable releases from macOS.
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const crypto = require('node:crypto')
const { execFileSync } = require('node:child_process')
const { version } = require('../package.json')
const electron = require('../node_modules/electron/package.json').version
const run = (cmd, ...args) => execFileSync(cmd, args, { stdio: 'inherit' })
const copy = (src, dst) => fs.cpSync(src, dst, { recursive: true, verbatimSymlinks: true })
const mac = 'dist/ZeroFile.app',
  win = 'dist/ZeroFile-Windows-x64'
const macDir = mac + '/Contents'
const mkdir = (p) => fs.mkdirSync(p, { recursive: true })
const hash = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex')
mkdir('build')
mkdir('dist')
function native(test = false) {
  run(
    'clang++',
    '-fobjc-arc',
    '-std=c++17',
    '-bundle',
    '-undefined',
    'dynamic_lookup',
    '-framework',
    'Cocoa',
    '-framework',
    'UniformTypeIdentifiers',
    '-mmacosx-version-min=12.0',
    '-I',
    path.resolve(path.dirname(process.execPath), '../include/node'),
    test ? 'test/PromiseTest.mm' : 'native/PromiseDrag.mm',
    '-o',
    test ? 'build/PromiseTest.node' : 'build/PromiseDrag.node',
  )
}
function sources(dir) {
  mkdir(dir)
  for (const p of ['src', 'ui', 'package.json']) copy(p, dir + '/' + p)
}
function docs(dir) {
  copy('README.md', dir + '/README.md')
  copy('docs', dir + '/docs')
}
function macBundle() {
  native()
  mkdir('build/icon.iconset')
  for (const sz of [16, 32, 128, 256, 512])
    for (const scale of [1, 2])
      run(
        'sips',
        '-Z',
        String(sz * scale),
        'ui/icon.png',
        '--out',
        'build/icon.iconset/icon_' + sz + 'x' + sz + (scale === 2 ? '@2x' : '') + '.png',
      )
  run('iconutil', '-c', 'icns', 'build/icon.iconset', '-o', 'build/icon.icns')
  fs.rmSync(mac, { recursive: true, force: true })
  run('ditto', 'node_modules/electron/dist/Electron.app', mac)
  const res = macDir + '/Resources'
  fs.unlinkSync(res + '/default_app.asar')
  // Keep the Electron framework and sandbox helpers, link an app-specific entry point.
  // Shared executable UUIDs confuse macOS Local Network privacy (Apple TN3179).
  const original = macDir + '/MacOS/Electron'
  const executable = macDir + '/MacOS/ZeroFile'
  run(
    'clang++',
    '-std=c++17',
    '-mmacosx-version-min=12.0',
    '-F' + macDir + '/Frameworks',
    '-framework',
    'Electron Framework',
    '-Wl,-rpath,@executable_path/../Frameworks',
    'native/ZeroFileMain.cc',
    '-o',
    executable,
  )
  const uuid = (file) =>
    execFileSync('dwarfdump', ['--uuid', file], { encoding: 'utf8' }).match(
      /UUID: ([0-9A-F-]+)/i,
    )?.[1]
  if (!uuid(executable) || uuid(original) === uuid(executable))
    throw Error('Missing or shared ZeroFile Mach-O UUID')
  fs.unlinkSync(original)
  copy('build/icon.icns', res + '/electron.icns')
  sources(res + '/app')
  docs(res + '/app')
  copy('build/PromiseDrag.node', res + '/app/build/PromiseDrag.node')
  const plist = macDir + '/Info.plist'
  for (const [k, v] of Object.entries({
    CFBundleDisplayName: 'ZeroFile',
    CFBundleName: 'ZeroFile',
    CFBundleIdentifier: 'com.zerofile.desktop',
    CFBundleExecutable: 'ZeroFile',
    CFBundleVersion: version,
    CFBundleShortVersionString: version,
    LSApplicationCategoryType: 'public.app-category.utilities',
  }))
    run('plutil', '-replace', k, '-string', v, plist)
  run('plutil', '-remove', 'ElectronAsarIntegrity', plist)
  run(
    'plutil',
    '-insert',
    'NSLocalNetworkUsageDescription',
    '-string',
    require('../src/locales/en.json').localNetwork,
    plist,
  )
  run('plutil', '-replace', 'CFBundleDevelopmentRegion', '-string', 'en', plist)
  for (const language of require('../src/i18n').supported) {
    const text = require('../src/locales/' + language + '.json').localNetwork
    const folders = {
      'zh-Hans': ['zh-Hans', 'zh_CN'],
      'zh-Hant': ['zh-Hant', 'zh_TW'],
      pt: ['pt', 'pt_BR', 'pt_PT'],
    }
    for (const folder of folders[language] || [language]) {
      const lproj = path.join(res, folder + '.lproj')
      mkdir(lproj)
      fs.writeFileSync(
        path.join(lproj, 'InfoPlist.strings'),
        '"NSLocalNetworkUsageDescription" = ' + JSON.stringify(text) + ';\n',
      )
    }
  }
  fs.writeFileSync(
    res + '/zerofile',
    '#!/bin/sh\nhere="$(cd "$(dirname "$0")" && pwd)"\nexport ELECTRON_RUN_AS_NODE=1\nexec "$here/../MacOS/ZeroFile" "$here/app/src/cli.js" "$@"\n',
    { mode: 0o755 },
  )
  copy('node_modules/electron/dist/LICENSE', res + '/LICENSE.electron')
  copy('node_modules/electron/dist/LICENSES.chromium.html', res + '/LICENSES.chromium.html')
  run('codesign', '--force', '--deep', '--sign', '-', mac)
  run('codesign', '--verify', '--deep', '--strict', mac)
  const zip = 'dist/ZeroFile-macOS-' + process.arch + '.zip'
  fs.rmSync(zip, { force: true })
  run('ditto', '-c', '-k', '--keepParent', mac, zip)
  return zip
}
async function windows() {
  const artifact = 'electron-v' + electron + '-win32-x64.zip'
  let archive = path.join(os.homedir(), 'Library/Caches/electron', artifact)
  if (!fs.existsSync(archive))
    archive = await (
      await import('@electron/get')
    ).downloadArtifact({
      artifactName: 'electron',
      platform: 'win32',
      arch: 'x64',
      version: electron,
    })
  if (hash(archive) !== require('../node_modules/electron/checksums.json')[artifact])
    throw Error('Electron checksum failed')
  fs.rmSync(win, { recursive: true, force: true })
  run('unzip', '-qo', archive, '-d', win)
  fs.unlinkSync(win + '/resources/default_app.asar')
  sources(win + '/resources/app')
  docs(win)
  copy('native/Drop.cs', win + '/resources/app/native/Drop.cs')
  run('magick', 'ui/icon.png', '-define', 'icon:auto-resize=256,128,64,48,32,16', 'build/icon.ico')
  const pe = await import('pe-library'),
    edit = await import('resedit')
  const exe = pe.NtExecutable.from(fs.readFileSync(win + '/electron.exe'), { ignoreCert: true })
  const res = pe.NtExecutableResource.from(exe)
  const icon = edit.Data.IconFile.from(fs.readFileSync('build/icon.ico'))
  const group = edit.Resource.IconGroupEntry.fromEntries(res.entries)[0]
  edit.Resource.IconGroupEntry.replaceIconsForResource(
    res.entries,
    group.id,
    group.lang,
    icon.icons.map((i) => i.data),
  )
  for (const vi of edit.Resource.VersionInfo.fromEntries(res.entries)) {
    vi.setFileVersion(...version.split('.').map(Number), 0, 1033)
    vi.setStringValues(
      { lang: 1033, codepage: 1200 },
      {
        ProductName: 'ZeroFile',
        FileDescription: 'ZeroFile',
        CompanyName: 'ZeroFile',
        OriginalFilename: 'ZeroFile.exe',
        InternalName: 'ZeroFile',
        ProductVersion: version,
      },
    )
    vi.outputToResourceEntries(res.entries)
  }
  res.outputResource(exe)
  fs.writeFileSync(win + '/ZeroFile.exe', Buffer.from(exe.generate()))
  fs.unlinkSync(win + '/electron.exe')
  fs.writeFileSync(
    win + '/zerofile.cmd',
    '@echo off\r\nsetlocal\r\nset ELECTRON_RUN_AS_NODE=1\r\n"%~dp0ZeroFile.exe" "%~dp0resources\\app\\src\\cli.js" %*\r\nexit /b %errorlevel%\r\n',
  )
  const zip = win + '.zip'
  fs.rmSync(zip, { force: true })
  execFileSync('zip', ['-qr', '-1', path.basename(zip), path.basename(win)], { cwd: 'dist' })
  return zip
}
async function build() {
  if (process.argv[2] === 'native') return native()
  if (process.argv[2] === 'drag-test') {
    if (process.platform === 'darwin') native(true)
    return
  }
  const files = [process.argv[2] === 'mac' ? win + '.zip' : await windows(), macBundle()].filter(
    (f) => fs.existsSync(f),
  )
  if (process.argv[2] !== 'mac') files.push(...require('./package-linux').buildLinux())
  fs.writeFileSync(
    'dist/SHA256SUMS',
    files.map((f) => hash(f) + '  ' + path.basename(f) + '\n').join(''),
  )
  console.log(files)
}
build().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
