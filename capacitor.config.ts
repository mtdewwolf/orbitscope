import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'io.github.mtdewwolf.orbitscope',
  appName: 'OrbitScope',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  android: {
    backgroundColor: '#02040b',
    allowMixedContent: false,
    webContentsDebuggingEnabled: false,
  },
}

export default config
