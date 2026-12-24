import { build } from 'esbuild';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';

await rm('dist', { recursive: true, force: true });
await mkdir('dist/renderer', { recursive: true });

const common = { bundle: true, logLevel: 'warning', legalComments: 'none' };
await Promise.all([
  build({ ...common, entryPoints: ['src/main/main.ts'], outfile: 'dist/main.cjs', platform: 'node', format: 'cjs', target: 'node22', external: ['electron'] }),
  build({ ...common, entryPoints: ['src/preload/preload.ts'], outfile: 'dist/preload.cjs', platform: 'node', format: 'cjs', target: 'node22', external: ['electron'] }),
  build({ ...common, entryPoints: ['src/renderer/app.ts'], outfile: 'dist/renderer/app.js', platform: 'browser', format: 'iife', target: 'chrome130' })
]);

const styles = ['base', 'layout', 'components'];
const css = await Promise.all(styles.map((name) => readFile(`src/renderer/styles/${name}.css`, 'utf8')));
await writeFile('dist/renderer/styles.css', css.join('\n'));
await cp('src/renderer/index.html', 'dist/renderer/index.html');
await cp(process.platform === 'linux' ? 'build/icon-linux.png' : 'build/icon.png', 'dist/icon.png');
