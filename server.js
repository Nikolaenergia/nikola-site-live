const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { abre, monta, MUDA } = require('./agenda.js');

const dir = __dirname;
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml',
  '.woff': 'font/woff',
  '.bin': 'application/octet-stream'
};
// Tipos que ficam bem menores comprimidos
const APERTA = new Set(['.html', '.js', '.css', '.svg', '.json', '.txt', '.xml', '.bin']);

// Arquivos do servidor que nao devem ser servidos ao publico
const BLOQUEADOS = new Set(['/server.js', '/agenda.js', '/blog/agenda.json', '/package.json', '/package-lock.json', '/README.md']);

// URLs antigas dos blogs: redireciona 301 para as reais
const REDIRECIONA = {
  '/index.html': '/',
  '/blog/lei-14300-fio-b.html': '/blog-lei14300.html',
  '/privacidade': '/privacidade.html',
  '/blog': '/blog.html',
  '/blog/': '/blog.html',
  '/blog/energia-solar-vale-a-pena-2026.html': '/blog-solar2026.html',
  '/blog/bateria-x-gerador.html': '/blog-bateria-gerador.html'
};

// so roda codigo do proprio site. Pixel da Meta ou outra ferramenta de fora precisa entrar aqui
const INLINE = crypto.createHash('sha256').update("document.documentElement.className='js'").digest('base64');
const SEGURANCA = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'sha256-" + INLINE + "'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; " +
    "media-src 'self' blob:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self' https://wa.me; frame-ancestors 'self'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Strict-Transport-Security': 'max-age=15552000'
};

const PAGINA_404 = '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">' +
  '<meta name="viewport" content="width=device-width,initial-scale=1">' +
  '<meta name="robots" content="noindex"><title>Página não encontrada | Nikola Energia</title>' +
  '<link rel="stylesheet" href="/css/artigo.css">' +
  '<style>body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:M,Arial,sans-serif;' +
  'background:linear-gradient(135deg,#1E2C8F,#6529B4 46%,#8F33CC);color:#fff;text-align:center;padding:24px}h1{color:#fff;margin:0 0 14px}' +
  'p{margin:0 0 28px}a{display:inline-block;background:#FFC400;color:#1A1D2E;text-decoration:none;font-weight:800;padding:16px 30px;border-radius:99px}</style></head>' +
  '<body><div><h1>Caiu a luz nessa página.</h1><p>Esse endereço não existe. O resto do site está aceso.</p>' +
  '<a href="/">Voltar para a Nikola Energia</a></div></body></html>';

function naoAchou(res) {
  res.writeHead(404, { ...SEGURANCA, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(PAGINA_404);
}

// O blog solta 3 textos por semana sozinho: a data de cada um esta em blog/agenda.json
const agenda = abre(dir);
// so pra teste: AGORA=2027-02-01 finge que hoje e outro dia
const FINGE = process.env.AGORA ? Date.parse(process.env.AGORA + 'T12:00:00-03:00') : 0;
const agora = () => FINGE || Date.now();

// Cada arquivo e lido e comprimido uma vez so, depois fica na memoria
const memoria = new Map();
function pega(file, st, p, ok, erro) {
  // pagina que muda com a agenda ganha uma copia nova cada vez que sai um texto
  const n = MUDA(p) ? agenda.quantos(agora()) : -1;
  const chave = file + '|' + st.size + '|' + st.mtimeMs + '|' + n;
  if (memoria.has(chave)) return ok(memoria.get(chave));
  fs.readFile(file, (err, data) => {
    if (err) return erro();
    if (n >= 0) data = Buffer.from(monta(p, data.toString('utf8'), agenda.no_ar(n)));
    const item = { data, etag: '"' + crypto.createHash('sha1').update(data).digest('hex').slice(0, 16) + '"', br: null, gz: null };
    if (!APERTA.has(path.extname(file).toLowerCase())) { memoria.set(chave, item); return ok(item); }
    zlib.brotliCompress(data, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: file.endsWith('.bin') ? 11 : 9 } }, (e1, br) => {
      zlib.gzip(data, { level: 9 }, (e2, gz) => { if (!e1) item.br = br; if (!e2) item.gz = gz; memoria.set(chave, item); ok(item); });
    });
  });
}

const server = http.createServer((req, res) => {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { ...SEGURANCA, Allow: 'GET, HEAD' }); return res.end(); }
    const [caminho, busca] = (req.url || '/').split('?');
    let p = decodeURIComponent(caminho).replace(/[\\/]+/g, '/'); // '//server.js' e '/%2fserver.js' furavam a lista de bloqueados
    if (REDIRECIONA[p]) { res.writeHead(301, { ...SEGURANCA, Location: REDIRECIONA[p] }); return res.end(); }
    if (p === '/' || p === '') p = '/index.html';
    if (BLOQUEADOS.has(p) || p.includes('\0') || p.split('/').some(s => s.startsWith('.'))) return naoAchou(res);
    if (agenda.futuro(p, agora())) return naoAchou(res); // ainda nao chegou o dia
    const file = path.join(dir, p);
    if (!file.startsWith(dir + path.sep)) { res.writeHead(403, SEGURANCA); return res.end('forbidden'); }
    fs.stat(file, (e, st) => {
      if (e || !st.isFile()) return naoAchou(res);
      pega(file, st, p, (item) => {
        const ext = path.extname(file).toLowerCase(), aceita = String(req.headers['accept-encoding'] || '');
        const h = { ...SEGURANCA, 'Content-Type': MIME[ext] || 'application/octet-stream', ETag: item.etag, Vary: 'Accept-Encoding' };
        h['Cache-Control'] = ext === '.html' ? 'no-cache' : (busca || '').startsWith('v=') ? 'public, max-age=31536000, immutable' : 'public, max-age=86400';
        if (req.headers['if-none-match'] === item.etag) { res.writeHead(304, h); return res.end(); }
        if (ext === '.mp4') {
          // video em pedacos: o Safari do iPhone so toca se o servidor responder por faixa
          h['Accept-Ranges'] = 'bytes';
          const f = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || ''), n = item.data.length;
          if (f && (f[1] || f[2])) {
            const de = f[1] ? +f[1] : Math.max(0, n - +f[2]), ate = f[1] && f[2] ? Math.min(+f[2], n - 1) : n - 1;
            if (de >= n || de > ate) { res.writeHead(416, { ...h, 'Content-Range': 'bytes */' + n }); return res.end(); }
            h['Content-Range'] = 'bytes ' + de + '-' + ate + '/' + n; h['Content-Length'] = ate - de + 1;
            res.writeHead(206, h); return res.end(req.method === 'HEAD' ? undefined : item.data.subarray(de, ate + 1));
          }
        }
        let corpo = item.data;
        if (item.br && /\bbr\b/.test(aceita)) { corpo = item.br; h['Content-Encoding'] = 'br'; }
        else if (item.gz && /\bgzip\b/.test(aceita)) { corpo = item.gz; h['Content-Encoding'] = 'gzip'; }
        h['Content-Length'] = corpo.length;
        res.writeHead(200, h);
        res.end(req.method === 'HEAD' ? undefined : corpo);
      }, () => naoAchou(res));
    });
  } catch (e) {
    res.writeHead(400, SEGURANCA); res.end('requisicao invalida');
  }
});

const port = process.env.PORT || 8080;
server.listen(port, () => {
  console.log('Nikola site no ar na porta ' + port);
});
