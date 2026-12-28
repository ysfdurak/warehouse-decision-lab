/*
 * Rota yöntemleri kesin en kısa yolla (29 Aralık 2026). Kaynaklar:
 *  - Bartholdi ve Hackman, Warehouse & Distribution Science 0.98.1, Şekil 10.8-10.13: 4 koridorlu çözülmüş örnek.
 *  - Ratliff ve Rosenthal 1983: tek blokta kesin en kısa toplama turu (kesin()); küçük turda bütün sıralamaları deneyen
 *    ayrı bir hesapla (enkisa()) doğrulanır. İkisi de yalnız testtedir, uygulama kullanmaz.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
require(path.join(__dirname, '..', 'src', 'i18n', 'i18n.js'));
['util', 'geometry', 'addressFormat', 'capacity', 'model', 'history', 'templates', 'validation', 'ops', 'addressing', 'stock', 'network', 'orders', 'slotting', 'picking', 'routing']
  .forEach((f) => require(path.join(__dirname, '..', 'src', 'core', f + '.js')));
const N = globalThis.WDL.network, PK = globalThis.WDL.picking;

function depo(k,L,W,picks,endAisle){ // picks: [koridor, derinlik]
  const objects={},nodes=[],adj=[];const ek=(n)=>{nodes.push(n);adj.push([]);return nodes.length-1};const bag=(a,b,w)=>{adj[a].push({to:b,w});adj[b].push({to:a,w})};
  const uc=[],sku={};
  for(let i=0;i<k;i++){const a={id:'A'+i,type:'aisle',code:'A'+i,x:0,y:i*W,length:L,width:1,rotation:0,addressable:true};objects[a.id]=a;const s=N.segOf(a);
    const ts=[...new Set([0,L,...picks.filter(p=>p[0]===i).map(p=>p[1])])].sort((x,y)=>x-y);
    const ids=ts.map(t=>ek({x:s.s.x+s.d.x*t,y:s.s.y+s.d.y*t,aisleId:a.id}));for(let j=1;j<ids.length;j++)bag(ids[j-1],ids[j],ts[j]-ts[j-1]);
    uc.push([ids[0],ids[ids.length-1]]);picks.forEach((p,q)=>{if(p[0]===i)sku['S'+q]=[ids[ts.indexOf(p[1])]]});
    if(i){bag(uc[i-1][0],uc[i][0],W);bag(uc[i-1][1],uc[i][1],W)}}
  return {g:{nodes,adj,cache:{}},plan:{objects},sku,s:uc[0][0],e:uc[endAisle][0]};
}
function enkisa(d){const p=[...new Set(Object.values(d.sku).map(x=>x[0]))],n=p.length,D=(a,b)=>N.dijkstra(d.g,a).dist[b];
  const M=p.map(a=>p.map(b=>D(a,b))),S=p.map(a=>D(d.s,a)),E=p.map(a=>D(a,d.e)),F=1<<n,t=new Float64Array(F*n).fill(Infinity);
  for(let i=0;i<n;i++)t[(1<<i)*n+i]=S[i];
  for(let m=1;m<F;m++)for(let i=0;i<n;i++){const v=t[m*n+i];if(v===Infinity)continue;for(let j=0;j<n;j++)if(!(m>>j&1)){const q=(m|1<<j)*n+j,y=v+M[i][j];if(y<t[q])t[q]=y}}
  let b=Infinity;for(let i=0;i<n;i++)b=Math.min(b,t[(F-1)*n+i]+E[i]);return b}
// kitabin yontemi: koridorlar sirayla, ayni koridora donulmez
function kitap(k,L,W,picks){let on=0,ar=Infinity;for(let i=0;i<k;i++){const t=picks.filter(p=>p[0]===i).map(p=>p[1]);const mx=t.length?Math.max(...t):0,mn=t.length?Math.min(...t):L,w=i<k-1?W:0;
   const o=Math.min(on+2*mx,ar+L)+w,a=Math.min(on+L,ar+2*(L-mn))+w;on=o;ar=a}return on}
// Ratliff-Rosenthal 1983: tek blok, baslangic=bitis = koridor 0 on uc
function kesin(k,L,W,picks){
  const by=Array.from({length:k},()=>[]);picks.forEach(p=>by[p[0]].push(p[1]));by.forEach(t=>t.sort((a,b)=>a-b));
  let son=0;by.forEach((t,i)=>{if(t.length)son=i});
  const f=x=>x==='U'?'E':'U',z=x=>x==='0'?'E':x;let S={'000':0},best=Infinity;const koy=(T,s,v)=>{if(!(T[s]<=v))T[s]=v};
  for(let i=0;i<=son;i++){const t=by[i],V={};
    for(const [s,v] of Object.entries(S)){let [a,b,c]=s;c=+c;if(i===0){b='E';c=1}   // depo: on ucta dugum
      if(!t.length)koy(V,a+b+c,v);
      koy(V,f(a)+f(b)+'1',v+L);koy(V,z(a)+z(b)+'1',v+2*L);
      if(t.length){const mx=t[t.length-1],mn=t[0];
        koy(V,a+z(b)+(b==='0'?c+1:c),v+2*mx);koy(V,z(a)+b+(a==='0'?c+1:c),v+2*(L-mn));
        let g=0;for(let j=1;j<t.length;j++)g=Math.max(g,t[j]-t[j-1]);
        if(t.length>1)koy(V,z(a)+z(b)+(c+(a==='0')+(b==='0')),v+2*(L-g))}}
    if(i===son){for(const [s,v] of Object.entries(V))if(s[2]==='1'&&s[0]!=='U'&&s[1]!=='U')best=Math.min(best,v);break}
    const H={};for(const [s,v] of Object.entries(V)){const [a,b,c]=s;
      if(a==='U'&&b==='U')koy(H,'UU'+c,v+2*W);
      if(a!=='U'&&b!=='U'){if(c==='1'&&b==='E')koy(H,'0E1',v+2*W);if(c==='1'&&a==='E')koy(H,'E01',v+2*W);
        const y=+c+(a==='0')+(b==='0');if(y<=2)koy(H,'EE'+y,v+4*W)}}
    S=H}
  return best}

const rota = (d, y) => PK.STRATEGIES[y].fn(d.g, d.s, d.e, d.sku, { plan: d.plan }).distance;
const uretec = (seed) => () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
function duraklar(r, k, n, L) {
  const pk = [], v = new Set();
  while (pk.length < n) { const a = Math.floor(r() * k), t = 1 + Math.floor(r() * (L - 1)); if (!v.has(a + '|' + t)) { v.add(a + '|' + t); pk.push([a, t]); } }
  return pk;
}

test('Bartholdi ve Hackman örneği: kitabın yolu 60, WDL aynı uzunluğu bulur; kısıtsız en kısa 58', () => {
  const P = [[0, 4], [1, 8], [1, 1], [2, 6], [2, 4], [3, 9]], d = depo(4, 12, 4, P, 3);
  assert.equal(kitap(4, 12, 4, P), 60);
  assert.equal(enkisa(d), 58);
  assert.equal(rota(d, 'best'), 60);
  assert.equal(rota(d, 'sshape'), 60);
});

test('kesin yöntem küçük turlarda bütün sıralamaları deneyen hesapla aynı (300 depo)', () => {
  const r = uretec(5);
  for (let q = 0; q < 300; q++) {
    const k = 2 + Math.floor(r() * 7), n = 2 + Math.floor(r() * 7), L = 10 + Math.floor(r() * 30), pk = duraklar(r, k, n, L);
    assert.ok(Math.abs(enkisa(depo(k, L, 4, pk, 0)) - kesin(k, L, 4, pk)) < 1e-6);
  }
});

test('hiçbir yöntem kesin en kısadan kısa değil; "en iyisini seç" ortalamada en çok %3 uzun', () => {
  const r = uretec(9);
  for (const [k, n] of [[10, 20], [10, 60], [20, 40]]) {
    let o = 0, b = 0;
    for (let q = 0; q < 40; q++) {
      const pk = duraklar(r, k, n, 40), d = depo(k, 40, 4, pk, 0), x = kesin(k, 40, 4, pk);
      ['nearest', 'nearest2opt', 'sshape', 'flexs', 'largestgap'].forEach((y) => assert.ok(rota(d, y) >= x - 1e-6, y));
      o += x; b += rota(d, 'best');
    }
    assert.ok(b / o < 1.03, k + ' koridor, ' + n + ' durak: ' + (b / o));
  }
});

test('Esnek S (R7.32): kitabın yolunu bulur, S-şeklinden uzun olmaz, her durağı bir kez toplar; dönüş kapalıyken uzar', () => {
  const RT = globalThis.WDL.routing, P = [[0, 4], [1, 8], [1, 1], [2, 6], [2, 4], [3, 9]], r = uretec(21);
  assert.ok(rota(depo(4, 12, 4, P, 3), 'flexs') <= 60 + 1e-6);
  let kati = 0, acik = 0, kapali = 0;
  try {
    for (let q = 0; q < 150; q++) {
      const k = 1 + Math.floor(r() * 12), n = 1 + Math.floor(r() * 20), pk = duraklar(r, k, n, 40), d = depo(k, 40, 4, pk, 0);
      const s = PK.STRATEGIES.flexs.fn(d.g, d.s, d.e, d.sku, { plan: d.plan }), S = rota(d, 'sshape');
      assert.equal(new Set(s.seq.map((x) => x.sku)).size, n); assert.equal(s.seq.length, n);
      assert.ok(s.distance <= S + 1e-6, s.distance + ' > ' + S); assert.ok(s.distance >= kesin(k, 40, 4, pk) - 1e-6);
      RT.DEFAULTS.flexReturn = 0; const z = rota(d, 'flexs'); RT.DEFAULTS.flexReturn = 1;
      assert.ok(z >= s.distance - 1e-6 && z <= S + 1e-6); kati += S; acik += s.distance; kapali += z;
    }
  } finally { RT.DEFAULTS.flexReturn = 1; }
  assert.ok(acik < kapali && acik < 0.95 * kati);
});
