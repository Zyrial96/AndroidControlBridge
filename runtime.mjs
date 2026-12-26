import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import { constants } from 'node:fs'
import { randomUUID } from 'node:crypto'

export const data = path.resolve(process.env.BRIDGE_DATA || '/data')
export const inbox = path.join(data, 'inbox')
export const profile = path.join(data, 'profile')
export const socketPath = process.env.BRIDGE_SOCKET || path.join(data, 'remote/phone.sock')
const chrome = process.env.CHROME_BIN || '/usr/bin/google-chrome'

export function preflight(create = false) {
  try { fs.accessSync(chrome, constants.X_OK) }
  catch { throw Error('Chrome is missing or not executable. Set CHROME_BIN to an executable Chromium 153+ browser.') }
  if (!fs.existsSync('wasmdroid/local/release.json')) throw Error('Missing WasmDroid v0.0.1 manifest. Run from the project root.')
  if (Buffer.byteLength(socketPath) > 102 || !path.isAbsolute(socketPath))
    throw Error('BRIDGE_SOCKET needs a short absolute path in a private folder (102 bytes maximum).')
  try {
    if (!fs.lstatSync(data).isDirectory()) throw Error()
    fs.accessSync(data, constants.R_OK | constants.W_OK | constants.X_OK)
  } catch { throw Error('BRIDGE_DATA must be a writable directory owned by the service account.') }
  if (create) {
    if (!process.env.BRIDGE_DATA || data === '/data' || process.env.BRIDGE_OFFLINE !== '1')
      throw Error('Only --init-lab with private BRIDGE_DATA and BRIDGE_OFFLINE=1 may start empty.')
    if (fs.existsSync(profile) || fs.existsSync(path.join(data, 'instance.json')))
      throw Error('Lab already exists. Restore its saved state or select a new, empty directory.')
  } else {
    if (!fs.existsSync(path.join(profile, 'Default')))
      throw Error('Saved Chrome profile missing. Restore your backup or use --init-lab with a new lab.')
    if (fs.existsSync(path.join(data, 'instance.json')) && process.env.BRIDGE_OFFLINE !== '1')
      throw Error('Lab restart requires BRIDGE_OFFLINE=1.')
  }
}

export async function boot(create = false) {
  preflight(create)
  if (create) {
    fs.writeFileSync(path.join(data, 'instance.json'), JSON.stringify({lab: randomUUID()}), {flag: 'wx', mode: 0o600})
    fs.mkdirSync(profile, {mode: 0o700})
  }
  const offline = process.env.BRIDGE_OFFLINE === '1'
  const context = await chromium.launchPersistentContext(profile, {
    chromiumSandbox: true, executablePath: chrome, viewport: {width: 1360, height: 1100},
    args: ['--enable-unsafe-swiftshader', '--disable-background-timer-throttling', '--disable-dev-shm-usage',
           '--disable-background-networking', ...(offline ? ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] : [])]
  })
  const page = context.pages()[0]
  try {
    if (offline) await context.route(/^https?:\/\//, route =>
      new URL(route.request().url()).origin === 'http://127.0.0.1:8497' ? route.continue() : route.abort())
    let supported = true
    await page.route('http://127.0.0.1:8497/assets/android-DA4Iv_QD.js', async route => {
      const response = await route.fetch()
      const key = 'ux(`row-apps`).onclick='
      const source = await response.text()
      if (!source.includes(key)) {
        supported = false
        return route.abort()
      }
      await route.fulfill({response, body: source.replace(key, 'window.phone=e,' + key)})
    })
    await page.goto('http://127.0.0.1:8497')
    // Restore must never fall back to a blank phone after a failed save.
    const expected = create ? 'Start' : 'Continue my phone'
    await page.getByText(expected, {exact: true}).click({timeout: 90000}).catch(() => {
      throw Error(supported ? 'Missing “' + expected + '”. Check the Chrome profile and WasmDroid release.' : 'Unsupported WasmDroid page version.')
    })
    await page.waitForFunction(() => window.phone && document.body.innerText.includes('Running'), null, {timeout: 180000})
    return {context, page}
  } catch (error) {
    await context.close()
    throw error
  }
}

export function selectedLab(expected) {
  if (!expected || process.env.BRIDGE_OFFLINE!=='1' || !process.env.BRIDGE_DATA ||
      data==='/data' || fs.lstatSync(data).isSymbolicLink() || !fs.lstatSync(profile).isDirectory()) return false
  const marker=path.join(data,'instance.json')
  try {
    return fs.lstatSync(marker).isFile() && JSON.parse(fs.readFileSync(marker,'utf8')).lab===expected
  } catch { return false }
}
