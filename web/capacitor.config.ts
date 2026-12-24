import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.nutriplano.mobile',
  appName: 'NutriPlano',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  ios: {
    contentInset: 'automatic',
  },
  android: {
    backgroundColor: '#F6F4ED',
    // Permite que o app empacotado (origem https://localhost) acesse uma API HTTP
    // na rede local durante testes (ex.: http://10.0.2.2:4000 no emulador).
    // Em produção, use VITE_API_URL com HTTPS.
    allowMixedContent: true,
  },
};

export default config;
