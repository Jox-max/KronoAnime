import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.kronoanime.app',
  appName: 'KronoAnime',
  webDir: 'dist',
  server: {
    url: 'https://jox-max.github.io/KronoAnime/',
    allowNavigation: ['jox-max.github.io', '*.github.io'],
  },
};

export default config;
