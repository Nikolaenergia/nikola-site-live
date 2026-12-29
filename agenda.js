// A programacao do blog. Cada texto tem uma data; antes dela o site responde que a pagina nao existe.
// Pra mudar uma data: blog/agenda.json. Pra tirar um texto do ar: "d": "2099-01-01".
const fs = require('fs');
const path = require('path');

const HORA = 'T00:00:00-03:00'; // meia-noite em Sao Paulo
const MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const dataBr = (d) => { const [a, m, dia] = d.split('-').map(Number); return dia + (dia === 1 ? 'º' : '') + ' de ' + MES[m - 1] + ' de ' + a; };

function abre(dir) {
  let L = [];
  try { L = JSON.parse(fs.readFileSync(path.join(dir, 'blog', 'agenda.json'), 'utf8')); } catch (e) { console.error('agenda do blog nao abriu:', e.message); }
  L = L.map((p) => ({ ...p, t0: Date.parse(p.d + HORA) })).sort((a, b) => a.t0 - b.t0);
  const datas = new Map(L.map((p) => ['/blog/' + p.s + '.html', p.t0]));
  return {
    // quantos ja sairam ate este instante
    quantos: (agora) => { let n = 0; while (n < L.length && L[n].t0 <= agora) n++; return n; },
    // pagina de texto que ainda nao chegou no dia
    futuro: (p, agora) => datas.has(p) && datas.get(p) > agora,
    // do mais novo pro mais velho
    no_ar: (n) => L.slice(0, n).reverse()
  };
}

const card = (p, i, pre) => '<a class="card" data-c="' + esc(p.c) + '" style="--i:' + (i % 3) + '" href="' + pre + 'blog/' + p.s + '.html"><img class="arte" src="' + pre + 'img/b-' + p.a + '.jpg" width="720" height="450" alt="" loading="lazy" decoding="async"><div class="cc"><span class="selo">' + esc(p.c) + '</span><h3>' + esc(p.t) + '</h3><p>' + esc(p.r) + '</p><b class="ir">Ler texto</b></div></a>';

const troca = (h, marca, novo) => { const a = '<!--' + marca + '-->', b = '<!--/' + marca + '-->', i = h.indexOf(a), j = h.indexOf(b); return i < 0 || j < 0 ? h : h.slice(0, i + a.length) + novo(h.slice(i + a.length, j)) + h.slice(j); };

// preenche a pagina com o que ja esta no ar
function monta(arq, h, L) {
  if (arq === '/index.html') {
    // os 6 mais novos; enquanto nao ha 6, os guias completam. o resto o feed busca sozinho
    return troca(h, 'novos', (velho) => { const guias = velho.match(/<a class="card guia"[\s\S]*?<\/a>/g) || []; return '\n    ' + [...L.slice(0, 6).map((p, i) => card(p, i, '')), ...guias].slice(0, 6).join('\n    ') + '\n  '; });
  }
  if (arq === '/blog.html') {
    const cats = [...new Set(L.map((p) => p.c))];
    h = troca(h, 'filtros', () => (L.length < 6 ? '' : '<div class="chips" role="group" aria-label="Assuntos"><button type="button" aria-pressed="true" data-f="">Tudo</button>' + cats.map((c) => '<button type="button" aria-pressed="false" data-f="' + esc(c) + '">' + esc(c) + '</button>').join('') + '</div>'));
    return troca(h, 'lista', () => '\n' + L.map((p, i) => card(p, i, '')).join('\n') + '\n');
  }
  if (arq === '/sitemap.xml') return troca(h, 'posts', () => L.map((p) => '\n  <url>\n    <loc>https://nikolaenergia.com.br/blog/' + p.s + '.html</loc>\n    <lastmod>' + p.d + '</lastmod>\n    <priority>0.6</priority>\n  </url>').join('') + '\n  ');
  const m = /^\/blog\/([a-z0-9-]+)\.html$/.exec(arq);
  if (m) {
    const eu = L.find((p) => p.s === m[1]), resto = L.filter((p) => p !== eu), perto = eu ? [...resto.filter((p) => p.c === eu.c), ...resto.filter((p) => p.c !== eu.c)] : resto;
    return troca(h, 'mais', (velho) => { const guias = velho.match(/<a class="card guia"[\s\S]*?<\/a>/g) || []; return '\n' + [...perto.slice(0, 2).map((p, i) => card(p, i, '../')), ...guias].slice(0, 2).join('\n') + '\n'; });
  }
  return h;
}
const MUDA = (p) => p === '/index.html' || p === '/blog.html' || p === '/sitemap.xml' || /^\/blog\/[a-z0-9-]+\.html$/.test(p);

module.exports = { abre, monta, MUDA, card, esc, dataBr };
