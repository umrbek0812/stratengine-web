import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const webRoot = resolve(__dirname, '..');
const repoRoot = resolve(webRoot, '..');
const publicDir = join(webRoot, 'public');

function ensureDir(dir) {
  mkdirSync(dir, { recursive: true });
}

// 1. Self-host highs WASM files under web/public/wasm/highs/
const highsSrc = join(webRoot, 'node_modules', 'highs', 'build');
const highsDst = join(publicDir, 'wasm', 'highs');
if (existsSync(highsSrc)) {
  ensureDir(highsDst);
  for (const name of readdirSync(highsSrc)) {
    if (name.endsWith('.wasm') || name.endsWith('.js')) {
      cpSync(join(highsSrc, name), join(highsDst, name), { force: true });
    }
  }
  console.log('[sync-assets] Copied highs WASM assets to public/wasm/highs/');
} else {
  console.warn('[sync-assets] highs build directory not found at', highsSrc);
}

// 2. Self-host Pyodide runtime assets if installed (Phase 2+)
const pyodideSrc = join(webRoot, 'node_modules', 'pyodide');
const pyodideDst = join(publicDir, 'wasm', 'pyodide');
if (existsSync(pyodideSrc)) {
  ensureDir(pyodideDst);
  const keepNames = [
    'pyodide.mjs',
    'pyodide.js',
    'pyodide.asm.js',
    'pyodide.asm.wasm',
    'python_stdlib.zip',
    'pyodide-lock.json',
  ];
  for (const name of readdirSync(pyodideSrc)) {
    const srcPath = join(pyodideSrc, name);
    if (statSync(srcPath).isFile() && (keepNames.includes(name) || name.endsWith('.whl'))) {
      cpSync(srcPath, join(pyodideDst, name), { force: true });
    }
  }
  console.log('[sync-assets] Copied Pyodide runtime assets to public/wasm/pyodide/');
}

// 3. Mirror solver_core/ (pure Python) into web/public/solver_core/ with manifest.json (Phase 2+)
const solverSrc = join(repoRoot, 'solver_core');
const solverDst = join(publicDir, 'solver_core');
if (existsSync(solverSrc)) {
  const pyFiles = [];
  function walkCopy(srcDir, dstDir) {
    ensureDir(dstDir);
    for (const entry of readdirSync(srcDir)) {
      if (entry === 'tests' || entry === '__pycache__' || entry.endsWith('.pyc') || entry.startsWith('.')) {
        continue;
      }
      const fullSrc = join(srcDir, entry);
      const fullDst = join(dstDir, entry);
      const st = statSync(fullSrc);
      if (st.isDirectory()) {
        walkCopy(fullSrc, fullDst);
      } else if (entry.endsWith('.py')) {
        cpSync(fullSrc, fullDst, { force: true });
        pyFiles.push(relative(solverSrc, fullSrc).replaceAll('\\', '/'));
      }
    }
  }
  walkCopy(solverSrc, solverDst);
  pyFiles.sort();
  if (pyFiles.length > 0) {
    writeFileSync(
      join(solverDst, 'manifest.json'),
      JSON.stringify({ version: '2.0.0', files: pyFiles }, null, 2),
      'utf8',
    );
    console.log(`[sync-assets] Mirrored ${pyFiles.length} solver_core/*.py files with manifest.json`);
  }
}
