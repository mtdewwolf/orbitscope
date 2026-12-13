import { readdirSync, renameSync, statSync } from 'node:fs'
import { join } from 'node:path'

// Android AAPT2 strips the .gz suffix and decompresses any *.gz asset during APK packaging.
// Rename *.gz -> *.gz.bin in the synced Capacitor assets directory so AAPT2 keeps the
// compressed payloads intact and Capacitor's WebViewLocalServer serves them as binary files.
const root = new URL('../android/app/src/main/assets/public', import.meta.url).pathname

let renamed = 0
function walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    const st = statSync(full)
    if (st.isDirectory()) {
      walk(full)
    } else if (name.endsWith('.gz')) {
      renameSync(full, full + '.bin')
      renamed++
    }
  }
}

walk(root)
console.log(`Prepared Android assets: renamed ${renamed} .gz files to .gz.bin`)
