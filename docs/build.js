'use strict';

/**
 * Genera los entregables PDF a partir de las plantillas de docs/src:
 *   - docs/entregables/Informe_Tecnico_AndesFlow.pdf   (informe, máx. 20 páginas)
 *   - docs/entregables/Presentacion_AndesFlow.pdf      (diapositivas)
 *   - docs/entregables/Presentacion_AndesFlow.html     (presentación navegable para grabar el video)
 *
 * Uso:  node docs/build.js
 *       node docs/build.js --repo https://github.com/usuario/andesflow --video https://youtu.be/XXXX --deploy https://andesflow.onrender.com
 * Los enlaces se guardan en docs/config.json para futuras ejecuciones. Requiere Google Chrome o Microsoft Edge.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = __dirname;
const configPath = path.join(root, 'config.json');
const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));

// --- argumentos ---
const args = process.argv.slice(2);
const flag = (name) => { const i = args.indexOf(`--${name}`); return i > -1 ? args[i + 1] : undefined; };
let changed = false;
for (const [arg, key] of [['repo', 'repoUrl'], ['video', 'videoUrl'], ['deploy', 'deployUrl']]) {
  const value = flag(arg);
  if (value) { config[key] = value.trim(); changed = true; }
}
if (changed) fs.writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`, 'utf8');

// --- utilidades ---
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const link = (url, pending) => (url ? `<a href="${esc(url)}">${esc(url)}</a>` : `<span class="pending">PENDIENTE: ${esc(pending)}</span>`);
const svgs = (html) => html.replace(/<!--SVG:([\w-]+)-->/g, (_, name) => fs.readFileSync(path.join(root, 'diagrams', `${name}.svg`), 'utf8').replace(/^<\?xml[^>]*>\s*/, ''));

const team = config.team || [];
const teamNames = team.map((m) => m.name).join(' · ');
const teamRows = team.length === 1
  ? `El trabajo fue desarrollado por <strong>${esc(team[0].name)}</strong> (${esc(team[0].role)}), quien asumió la comunicación, la coordinación y todas las fases del proyecto. El repositorio conserva el historial de commits como evidencia del trabajo.`
  : `Equipo: ${team.map((m) => `<strong>${esc(m.name)}</strong> (${esc(m.role)})`).join('; ')}. El líder es responsable de la comunicación y de la entrega en el LMS; el historial de commits evidencia la contribución de cada integrante.`;

const common = {
  '{{AUTHOR}}': esc(teamNames), '{{TEAM_NAMES}}': esc(teamNames), '{{PROGRAM}}': esc(config.program), '{{COURSE}}': esc(config.course),
  '{{INSTITUTION}}': esc(config.institution), '{{ACTIVITY}}': esc(config.activity), '{{DATE}}': esc(config.date),
};
const fill = (html, map) => Object.entries(map).reduce((acc, [k, v]) => acc.split(k).join(v), html);

// --- Chrome / Edge ---
function findBrowser() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter(Boolean);
  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) throw new Error('No se encontró Chrome o Edge. Define CHROME_PATH con la ruta del ejecutable.');
  return found;
}
const browser = findBrowser();

function toPdf(htmlFile, pdfFile) {
  const url = `file:///${htmlFile.replace(/\\/g, '/')}`;
  // Se imprime en una ruta temporal corta (Windows limita las rutas a 260 caracteres) y luego se copia.
  const tmp = path.join(os.tmpdir(), `andesflow-${process.pid}-${path.basename(pdfFile)}`);
  const res = spawnSync(browser, ['--headless=new', '--disable-gpu', '--no-pdf-header-footer', `--print-to-pdf=${tmp}`, url], { encoding: 'utf8', timeout: 120000 });
  if (res.status !== 0 || !fs.existsSync(tmp)) {
    throw new Error(`No se pudo generar ${path.basename(pdfFile)} (estado ${res.status}, ${res.error ? res.error.message : (res.stderr || '').slice(-300)})`);
  }
  fs.copyFileSync(tmp, pdfFile);
  fs.unlinkSync(tmp);
  const raw = fs.readFileSync(pdfFile).toString('latin1');
  const pages = (raw.match(/\/Type\s*\/Page[^s]/g) || []).length;
  return pages;
}

// --- salida ---
const buildDir = path.join(root, '.build');
const outDir = path.join(root, 'entregables');
fs.mkdirSync(buildDir, { recursive: true });
fs.mkdirSync(outDir, { recursive: true });

// Informe
const css = fs.readFileSync(path.join(root, 'src', 'informe.css'), 'utf8');
let informe = fs.readFileSync(path.join(root, 'src', 'informe.html'), 'utf8').replace('/*CSS*/', css);
informe = svgs(informe);
informe = fill(informe, {
  ...common,
  '{{TEAM_ROWS}}': teamRows,
  '{{REPO_LINK}}': link(config.repoUrl, 'pega aquí el enlace del repositorio de GitHub'),
  '{{VIDEO_LINK}}': link(config.videoUrl, 'pega aquí el enlace del video de YouTube (no listado)'),
  '{{DEPLOY_LINK}}': config.deployUrl ? link(config.deployUrl, '') : 'Listo para la nube: Dockerfile y render.yaml incluidos en el repositorio',
});
const informeHtml = path.join(buildDir, 'informe.html');
fs.writeFileSync(informeHtml, informe, 'utf8');
const informePdf = path.join(outDir, 'Informe_Tecnico_AndesFlow.pdf');
const informePages = toPdf(informeHtml, informePdf);

// Presentación
let deck = fs.readFileSync(path.join(root, 'src', 'presentacion.html'), 'utf8');
deck = svgs(deck);
deck = fill(deck, {
  ...common,
  '{{REPO_TEXT}}': config.repoUrl ? esc(config.repoUrl) : '(se completa al publicar el repositorio)',
  '{{DEPLOY_TEXT}}': config.deployUrl ? esc(config.deployUrl) : 'Dockerfile + render.yaml (listo para desplegar)',
});
const deckHtml = path.join(outDir, 'Presentacion_AndesFlow.html');
fs.writeFileSync(deckHtml, deck, 'utf8');
const deckPdf = path.join(outDir, 'Presentacion_AndesFlow.pdf');
const deckPages = toPdf(deckHtml, deckPdf);

console.log(`Informe:       ${path.relative(process.cwd(), informePdf)}  (${informePages} páginas, máximo permitido: 20)`);
console.log(`Presentación:  ${path.relative(process.cwd(), deckPdf)}  (${deckPages} diapositivas)`);
const pending = [['repoUrl', 'repositorio'], ['videoUrl', 'video de YouTube']].filter(([k]) => !config[k]);
if (pending.length) console.log(`Aviso: faltan enlaces (${pending.map((p) => p[1]).join(', ')}). Ejecuta: node docs/build.js --repo <url> --video <url>`);
if (informePages > 20) { console.error('El informe supera las 20 páginas.'); process.exitCode = 1; }
