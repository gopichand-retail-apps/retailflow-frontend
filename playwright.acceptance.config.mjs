import original from './playwright.config.ts'

export default {
  ...original,
  testDir: './acceptance',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  use: { ...original.use, reducedMotion: 'reduce' },
}
