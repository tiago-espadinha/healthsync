// Runs `ng build` or `ng serve` with the Supabase settings compiled in. Vite's own
// loader reads them, so both apps follow the same files and precedence. Without them
// the app is guest-only.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { loadEnv } from 'vite';

const [command, ...args] = process.argv.slice(2);
const settings = loadEnv(command === 'serve' ? 'development' : 'production', process.cwd(), 'VITE_');

const defines = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY'].flatMap((name) => [
  '--define',
  `import.meta.env.${name}=${JSON.stringify(settings[name] ?? '')}`,
]);

const cli = createRequire(import.meta.url).resolve('@angular/cli/bin/ng.js');
const { status } = spawnSync(process.execPath, [cli, command, ...args, ...defines], {
  stdio: 'inherit',
});
process.exit(status ?? 1);
