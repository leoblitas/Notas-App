import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.apuntes.app',
  appName: 'Apuntes',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
    backgroundColor: '#ffffff',
  },
  plugins: {
    CapacitorSQLite: {
      androidIsEncryption: false,
    },
    GoogleAuth: {
      scopes: ['profile', 'email', 'https://www.googleapis.com/auth/drive.file'],
      serverClientId: 'REEMPLAZAR_CON_TU_CLIENT_ID_WEB.apps.googleusercontent.com',
      forceCodeForRefreshToken: true,
    },
  },
};

export default config;
