// Regroupement du robot des infos du club pour Node (bibliothèques laissées dans node_modules)
export default {
  input: 'scripts/notify-club.ts',
  platform: 'node',
  external: [/^web-push/],
  output: { file: '.notify-build/notify-club.mjs', format: 'esm' },
};
