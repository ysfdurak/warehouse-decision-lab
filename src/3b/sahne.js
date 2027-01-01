/* WDL 3B sahnesi. CSP satır içi betiğe izin vermediği için sayfadan ayrı dosyadadır (script-src 'self'). */
(function(){
'use strict';
/* Tuvale çizilen yazılar da __() ile çevrilir (yazının tanımlandığı yerde); burada T = THREE. */
var ondalik = function (v) { var s = v.toFixed(1); return window.DIL === 'en' ? s : s.replace('.', ','); };
var yukEl = document.getElementById('yukleniyor');
if (!window.THREE){ yukEl.textContent = __('3B kütüphanesi bulunamadı. 3b klasörünün eksiksiz kopyalandığını kontrol edin.'); return; }
var T = THREE, tuval = document.getElementById('sahne'), renderer;
try { renderer = new T.WebGLRenderer({canvas:tuval, antialias:true}); }
catch(e){ yukEl.textContent = __('Bu cihazda 3B çizim (WebGL) açılamadı.'); return; }
/* postMessage hedef kökeni: sayfa bir sunucudan (http/https) açıldıysa yalnız kendi kökeni. Çift tıklamayla (file://) açılan sayfanın kökeni
   tarayıcıda "null" (opak) sayılır ve yalnız '*' ile ulaşılabilir; bu durumda alıcı mesajın kaynağını (e.source) denetler. */
var HEDEF = location.protocol === 'file:' ? '*' : location.origin;
var PI = Math.PI, GOMULU = /[?&]wdl=1/.test(location.search), K_RMAX = 120, binaG = null;

/* ================= 1. Sahne, ışık, ortam yansıması ================= */
var BINA = {x1:-32, x2:32, z1:-22, z2:22, h:13.5}, GOZ = 2.7, ADIM = 2.8, DER = 1.1;   // göz açıklığı, göz adımı (dikme dahil), raf derinliği
renderer.setPixelRatio(Math.min(window.devicePixelRatio||1, 1.75));
renderer.outputEncoding = T.sRGBEncoding;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
var scene = new T.Scene(); scene.background = new T.Color(0x161a1f); scene.fog = new T.Fog(0x161a1f, 70, 190);
var kamera = new T.PerspectiveCamera(48, 1, 0.2, 400);
scene.add(new T.HemisphereLight(0xf4f7fb, 0x77716a, 0.6));
var gunes = new T.DirectionalLight(0xfff1dc, 0.8); gunes.position.set(14,46,20); gunes.castShadow = true; gunes.shadow.mapSize.set(2048,2048);
var sc = gunes.shadow.camera; sc.left=-40; sc.right=40; sc.top=32; sc.bottom=-32; sc.near=5; sc.far=90; gunes.shadow.bias=-0.0006; gunes.shadow.normalBias=0.04;
scene.add(gunes); scene.add(gunes.target);
/* metal ve boyalı yüzeylerin parlaması için küçük bir "depo içi" ortam haritası */
(function ortam(){ var s=new T.Scene(), B=T.MeshBasicMaterial;
  s.add(new T.Mesh(new T.BoxGeometry(40,16,40), new B({color:0x8d9399, side:T.BackSide})));
  var zem=new T.Mesh(new T.PlaneGeometry(40,40), new B({color:0x55585c})); zem.rotation.x=-PI/2; zem.position.y=-7.9; s.add(zem);
  for(var i=-2;i<=2;i++){ var l=new T.Mesh(new T.PlaneGeometry(4,26), new B({color:0xffffff})); l.rotation.x=PI/2; l.position.set(i*8,7.9,0); s.add(l); }
  var pm=new T.PMREMGenerator(renderer); scene.environment=pm.fromScene(s,0.04).texture; pm.dispose(); })();

function rastgele(tohum){ var a=(tohum|0)*2654435761|0; return function(){ a|=0; a=a+0x6D2B79F5|0; var t=Math.imul(a^a>>>15,1|a); t=t+Math.imul(t^t>>>7,61|t)^t; return ((t^t>>>14)>>>0)/4294967296; }; }
var rnd = rastgele(20261207);
function hash(k){ var x=Math.sin(k*127.1+311.7)*43758.5453; return x-Math.floor(x); }

/* ================= 2. Dokular (tuvalden) ================= */
function doku(w,h,ciz,tx,ty){ var c=document.createElement('canvas'); c.width=w; c.height=h; ciz(c.getContext('2d'),w,h);
  var t=new T.CanvasTexture(c); t.encoding=T.sRGBEncoding; t.anisotropy=4; if(tx){ t.wrapS=t.wrapT=T.RepeatWrapping; t.repeat.set(tx,ty); } return t; }
var betonDoku = doku(512,512,function(g,w,h){ g.fillStyle='#8f9296'; g.fillRect(0,0,w,h);
  for(var i=0;i<5200;i++){ g.fillStyle='rgba('+(rnd()>.5?'255,255,255':'0,0,0')+','+(0.02+rnd()*0.05)+')'; g.fillRect(rnd()*w,rnd()*h,1+rnd()*3,1+rnd()*3); }
  for(i=0;i<16;i++){ g.strokeStyle='rgba(40,40,40,'+(0.02+rnd()*0.035)+')'; g.lineWidth=5+rnd()*10; g.beginPath(); var y=rnd()*h; g.moveTo(0,y); g.bezierCurveTo(w*.3,y+rnd()*60-30,w*.6,y+rnd()*60-30,w,y+rnd()*40-20); g.stroke(); }
  g.strokeStyle='rgba(30,30,30,.45)'; g.lineWidth=2; g.strokeRect(1,1,w-2,h-2); }, 8, 5.5);
var duvarDoku = doku(256,256,function(g,w,h){ g.fillStyle='#d5d9dd'; g.fillRect(0,0,w,h);
  for(var x=0;x<w;x+=32){ g.fillStyle='rgba(0,0,0,.10)'; g.fillRect(x,0,2,h); g.fillStyle='rgba(255,255,255,.35)'; g.fillRect(x+2,0,2,h); }
  g.fillStyle='#8d9196'; g.fillRect(0,h-46,w,46); g.fillStyle='rgba(0,0,0,.25)'; g.fillRect(0,h-48,w,2); });
var koliDoku = doku(256,256,function(g,w,h){ g.fillStyle='#fff'; g.fillRect(0,0,w,h); g.strokeStyle='rgba(60,40,20,.55)'; g.lineWidth=3;
  for(var r=0;r<4;r++) for(var c=0;c<3;c++){ var ox=(r%2)*w/6; g.strokeRect(c*w/3-ox, r*h/4, w/3, h/4); }
  g.fillStyle='rgba(120,90,50,.18)'; for(r=0;r<4;r++) g.fillRect(0,r*h/4+h/8-4,w,8);
  g.fillStyle='#fff'; g.fillRect(w*0.62,h*0.56,w*0.26,h*0.16); g.fillStyle='#222'; for(var i=0;i<9;i++) g.fillRect(w*0.64+i*6,h*0.6,2+(i%3),h*0.08);   // palet etiketi
  g.fillStyle='rgba(255,255,255,.2)'; g.fillRect(0,0,w,h); });
var kutuDoku = doku(128,128,function(g,w,h){ g.fillStyle='#e2e2e2'; g.fillRect(0,0,w,h); g.fillStyle='rgba(60,40,20,.45)'; g.fillRect(0,0,w,4); g.fillRect(0,h-4,w,4); g.fillRect(0,0,4,h); g.fillRect(w-4,0,4,h);
  g.fillStyle='rgba(255,250,235,.9)'; g.fillRect(0,h/2-9,w,18); g.fillStyle='#fff'; g.fillRect(w*0.56,h*0.64,w*0.34,h*0.24); g.fillStyle='#222'; for(var i=0;i<8;i++) g.fillRect(w*0.6+i*4,h*0.69,1+(i%3),h*0.12); });
var tekKoliDoku = doku(128,128,function(g,w,h){ g.fillStyle='#c79a66'; g.fillRect(0,0,w,h); g.fillStyle='rgba(90,60,30,.25)'; g.fillRect(0,0,w,3); g.fillRect(0,h-3,w,3); g.fillRect(0,0,3,h); g.fillRect(w-3,0,3,h);
  g.fillStyle='rgba(230,205,150,.85)'; g.fillRect(0,h/2-9,w,18); g.fillStyle='#fff'; g.fillRect(w*0.56,h*0.64,w*0.34,h*0.24); g.fillStyle='#222'; for(var i=0;i<8;i++) g.fillRect(w*0.6+i*4,h*0.69,1+(i%3),h*0.12); });
var delikDoku = doku(32,64,function(g,w,h){ g.fillStyle='#fff'; g.fillRect(0,0,w,h); g.fillStyle='rgba(0,0,20,.55)'; g.fillRect(8,10,5,14); g.fillRect(19,10,5,14); g.fillRect(8,42,5,14); g.fillRect(19,42,5,14); });
var kirisDoku = doku(64,24,function(g,w,h){ g.fillStyle='#ee6a12'; g.fillRect(0,0,w,h); g.fillStyle='rgba(0,0,0,.18)'; g.fillRect(0,h-4,w,4); g.fillStyle='rgba(255,255,255,.12)'; g.fillRect(0,0,w,3); });
var seritDoku = doku(64,64,function(g,w,h){ g.fillStyle='#f2b200'; g.fillRect(0,0,w,h); g.fillStyle='#17181a'; for(var i=-2;i<4;i++){ g.beginPath(); g.moveTo(i*32,h); g.lineTo(i*32+16,h); g.lineTo(i*32+16+h,0); g.lineTo(i*32+h,0); g.fill(); } });
function yaziDoku(metin, zemin, renk){ return doku(256,128,function(g,w,h){ g.fillStyle=zemin; g.fillRect(0,0,w,h); g.strokeStyle=renk; g.lineWidth=8; g.strokeRect(4,4,w-8,h-8);
  g.fillStyle=renk; g.font='bold 84px system-ui,Arial,sans-serif'; g.textAlign='center'; g.textBaseline='middle'; g.fillText(metin,w/2,h/2+4); }); }

/* iki yüzünden de düz okunan tabela */
function tabela(g,metin,zemin,renk,w,h,x,y,z,ry){ var m=new T.MeshBasicMaterial({map:yaziDoku(metin,zemin,renk)}); [0,PI].forEach(function(a){ var t=new T.Mesh(new T.PlaneGeometry(w,h),m); t.position.set(x,y,z); t.rotation.y=(ry||0)+a; g.add(t); }); }

/* ================= 3. Malzemeler ve geometri yardımcıları ================= */
function Lm(renk,o){ o=o||{}; o.color=renk; return new T.MeshLambertMaterial(o); }
function S(renk,r,m,o){ o=o||{}; o.color=renk; o.roughness=r==null?0.55:r; o.metalness=m||0; return new T.MeshStandardMaterial(o); }
var boyaOnbellek={}; function boya(renk){ return boyaOnbellek[renk]||(boyaOnbellek[renk]=S(renk,0.45,0.05,{envMapIntensity:0.55})); }
var mat = {
  dikme:Lm(0x1f4f9c), capraz:Lm(0x2a5db0), kiris:Lm(0xffffff,{map:kirisDoku}), ahsap:Lm(0xb98b55), koli:Lm(0xffffff,{map:koliDoku}), tekKoli:Lm(0xffffff,{map:tekKoliDoku}), kutu:Lm(0xffffff,{map:kutuDoku}),
  serit:Lm(0xffffff,{map:seritDoku}), celik:S(0xb9c1c9,0.3,0.9), koyuCelik:S(0x3a3f45,0.45,0.75), lastik:S(0x141516,0.92,0,{side:T.DoubleSide}), plastik:S(0x1c1e21,0.6,0.05),
  gri:S(0x7a8087,0.55,0.4), beyaz:S(0xdfe3e7,0.5,0.1,{envMapIntensity:0.5}), dokum:S(0x2c2f33,0.65,0.35), bant:S(0x1b1c1e,0.85,0),
  isik:new T.MeshBasicMaterial({color:0xfff6d8}), kirmiziIsik:new T.MeshBasicMaterial({color:0xff3b30}), uyari:new T.MeshBasicMaterial({color:0xffa000}), yesilIsik:new T.MeshBasicMaterial({color:0x3ddc84})
};
function ekleM(g, geo, m, x,y,z){ var k=new T.Mesh(geo,m); k.position.set(x||0,y||0,z||0); k.castShadow=true; k.receiveShadow=true; g.add(k); return k; }
function kutu(g, w,h,d, m, x,y,z){ return ekleM(g, new T.BoxGeometry(w,h,d), m, x,y,z); }
function sil(g, r,h, m, x,y,z, eksen, r2){ var geo=new T.CylinderGeometry(r2==null?r:r2,r,h,16); if(eksen==='x') geo.rotateZ(PI/2); else if(eksen==='z') geo.rotateX(PI/2); return ekleM(g,geo,m,x,y,z); }
function kure(g, r, m, x,y,z){ return ekleM(g, new T.SphereGeometry(r,16,12), m, x,y,z); }
/* iki nokta arasında çubuk/boru */
function cubuk(g, a,b, t, m, yuvarlak){ var A=new T.Vector3(a[0],a[1],a[2]), B=new T.Vector3(b[0],b[1],b[2]), d=B.clone().sub(A), len=d.length();
  var geo=yuvarlak?new T.CylinderGeometry(t/2,t/2,len,10):new T.BoxGeometry(t,len,t), k=new T.Mesh(geo,m);
  k.position.copy(A).add(B).multiplyScalar(0.5); k.quaternion.setFromUnitVectors(new T.Vector3(0,1,0), d.normalize()); k.castShadow=true; g.add(k); return k; }
/* yandan görünüş profili ([x,y,(köşe yarıçapı)]) Z yönünde d kadar kalınlaştırılır: yuvarlak hatlı gövdeler */
function profil(g, pts, r, d, m, x,y,z){ var sh=new T.Shape(), n=pts.length;
  for(var i=0;i<n;i++){ var p=pts[i], a=pts[(i+n-1)%n], b=pts[(i+1)%n], ax=a[0]-p[0], ay=a[1]-p[1], bx=b[0]-p[0], by=b[1]-p[1], la=Math.hypot(ax,ay), lb=Math.hypot(bx,by), rr=Math.min(p[2]==null?r:p[2], la/2.01, lb/2.01);
    var q1=[p[0]+ax/la*rr, p[1]+ay/la*rr], q2=[p[0]+bx/lb*rr, p[1]+by/lb*rr];
    if(i===0) sh.moveTo(q1[0],q1[1]); else sh.lineTo(q1[0],q1[1]); sh.quadraticCurveTo(p[0],p[1],q2[0],q2[1]); }
  sh.closePath(); var pah=Math.min(0.018,d/6);
  var geo=new T.ExtrudeGeometry(sh,{depth:d-2*pah,bevelEnabled:true,bevelThickness:pah,bevelSize:pah,bevelSegments:2,curveSegments:5}); geo.translate(0,0,-(d-2*pah)/2);
  return ekleM(g,geo,m,x,y,z); }
function yk(g, w,h,d, r, m, x,y,z){ return profil(g, [[-w/2,-h/2],[w/2,-h/2],[w/2,h/2],[-w/2,h/2]], r, d, m, x,y,z); }   // yuvarlak köşeli kutu
function teker(g, r, w, x,z, jant){ var t=new T.Group(); t.position.set(x,r,z); var h=w/2, c=Math.min(0.045,r*0.22);
  var pr=[[r*0.55,-h],[r-c,-h],[r,-h+c],[r,h-c],[r-c,h],[r*0.55,h]].map(function(p){ return new T.Vector2(p[0],p[1]); });
  var geo=new T.LatheGeometry(pr,24); geo.rotateX(PI/2); ekleM(t,geo,mat.lastik);
  sil(t, r*0.6,w*0.9, jant||mat.celik, 0,0,0,'z'); sil(t, r*0.22,w+0.03, mat.koyuCelik, 0,0,0,'z'); g.add(t); return t; }
function birlesik(liste){ var p=[],n=[],u=[];
  liste.forEach(function(b){ var g=new T.BoxGeometry(b[0],b[1],b[2]); if(b[6]) g.rotateX(b[6]); g.translate(b[3],b[4],b[5]); g=g.toNonIndexed();
    Array.prototype.push.apply(p,g.attributes.position.array); Array.prototype.push.apply(n,g.attributes.normal.array); Array.prototype.push.apply(u,g.attributes.uv.array); });
  var G=new T.BufferGeometry(); G.setAttribute('position',new T.Float32BufferAttribute(p,3)); G.setAttribute('normal',new T.Float32BufferAttribute(n,3)); G.setAttribute('uv',new T.Float32BufferAttribute(u,2)); return G; }
/* aynı parçadan çok kopya: tek çizim çağrısı */
function toplu(ebeveyn, geo, m, kayit, golge){ if(!kayit.length) return null; var im=new T.InstancedMesh(geo,m,kayit.length), mx=new T.Matrix4(), q=new T.Quaternion();
  kayit.forEach(function(k,i){ mx.compose(new T.Vector3(k[0],k[1],k[2]), q, new T.Vector3(k[3]||1,k[4]||1,k[5]||1)); im.setMatrixAt(i,mx); if(k[6]) im.setColorAt(i,k[6]); });
  im.castShadow=!!golge; im.receiveShadow=true; ebeveyn.add(im); return im; }

var PALET_H = 0.144, CATAL_PAY = 0.11, CATAL_UST = 0.045;
var paletGeo = (function(){ var l=[], xs=[-0.35,0,0.35], zs=[-0.5275,0,0.5275];
  xs.forEach(function(x){ l.push([0.1,0.022,1.2, x,0.011,0]); zs.forEach(function(z){ l.push([0.1,0.078,0.145, x,0.061,z]); }); });
  zs.forEach(function(z){ l.push([0.8,0.022,0.145, 0,0.111,z]); });
  [-0.34,-0.17,0,0.17,0.34].forEach(function(x){ l.push([0.145,0.022,1.2, x,0.133,0]); }); return birlesik(l); })();
var birimKutu = new T.BoxGeometry(1,1,1), kirisGeo = new T.BoxGeometry(GOZ,0.12,0.05);
var yukRenk = [0xc79a66,0xb98a58,0xd4ad80,0xc79a66,0xe4e9ed,0xb98a58,0xa9bccd,0xd9c9a3].map(function(c){ return new T.Color(c); });
var KOLI_H=0.4;   // koli 60 × 40 × 40 cm: palette 4 kat × 4 koli = en çok 16
function koliDiz(l, x,y,z, adet, renk){ for(var i=0;i<Math.min(16,adet);i++){ var kat=Math.floor(i/4), q=i%4; l.push([x+(q%2?0.2:-0.2), y+PALET_H+KOLI_H*(kat+0.5), z+(q<2?-0.3:0.3), 0.385,KOLI_H-0.006,0.585, renk]); } }
function yukluPalet(yuk, renk, adet){ var g=new T.Group(); ekleM(g,paletGeo,mat.ahsap).receiveShadow=false;
  var n=adet!=null?adet:(yuk?Math.min(4,Math.ceil(yuk/0.3))*4:0); if(n){ var l=[]; koliDiz(l,0,0,0,n,new T.Color(renk||0xc79a66)); toplu(g,birimKutu,mat.kutu,l,true); } return g; }

/* ================= 4. Bina (sabit) ================= */
function cizgi(x1,x2,z1,z2,renk,en){ en=en||0.1; var w=Math.abs(x2-x1)||en, d=Math.abs(z2-z1)||en;
  var m=new T.Mesh(new T.PlaneGeometry(w,d), new T.MeshBasicMaterial({color:renk||0xd9a900, polygonOffset:true, polygonOffsetFactor:-2, polygonOffsetUnits:-2}));
  m.rotation.x=-PI/2; m.position.set((x1+x2)/2,0.006,(z1+z2)/2); (binaG||scene).add(m); }
var RAMPA=[-18,-6,6,18];
/* Bina yeniden kurulabilir: örnek yerleşimde rampalar ve tabelalar da çizilir; WDL planında yalnız zemin, duvar ve aydınlatma (kapı, alan, kolon plandan gelir). */
function binaKur(ornek){ if(binaG) scene.remove(binaG); binaG=new T.Group(); scene.add(binaG); var b=BINA, gx=b.x2-b.x1, gz=b.z2-b.z1;
  var zemin=new T.Mesh(new T.PlaneGeometry(gx,gz), S(0xd6d9dc,0.75,0.0,{map:betonDoku,envMapIntensity:0.3})); zemin.rotation.x=-PI/2; zemin.receiveShadow=true; zemin.name='zemin'; binaG.add(zemin);
  function duvar(w, x,z, ry){ var t=duvarDoku.clone(); t.needsUpdate=true; t.wrapS=T.RepeatWrapping; t.repeat.set(w/8,1);
    var d=new T.Mesh(new T.PlaneGeometry(w,b.h), Lm(0xffffff,{map:t})); d.position.set(x,b.h/2,z); d.rotation.y=ry; d.receiveShadow=true; binaG.add(d); }
  duvar(gx,0,b.z1,0); duvar(gx,0,b.z2,PI); duvar(gz,b.x1,0,PI/2); duvar(gz,b.x2,0,-PI/2);   // yalnız içe bakar: dışarıdan görünmez
  var g=new T.Group(); binaG.add(g);
  for(var z=b.z1+4; z<b.z2; z+=7.2){ kutu(g, gx,0.18,0.12, mat.gri, 0,b.h-0.3,z).castShadow=false;
    for(var x=b.x1+5; x<b.x2-2; x+=9){ var l=new T.Mesh(new T.BoxGeometry(3.2,0.06,0.22), mat.isik); l.position.set(x,b.h-0.55,z); g.add(l); } }
  if(ornek){
  RAMPA.forEach(function(x,i){ var kz=b.z2-0.03;
    var kapi=new T.Mesh(new T.PlaneGeometry(3,3.4), Lm(0x3a4047)); kapi.position.set(x,1.7,kz); kapi.rotation.y=PI; binaG.add(kapi);
    for(var s=0;s<8;s++){ var c=new T.Mesh(new T.PlaneGeometry(3,0.03), Lm(0x23272c)); c.position.set(x,0.4+s*0.4,kz-0.005); c.rotation.y=PI; binaG.add(c); }
    kutu(g, 0.16,3.6,0.1, mat.serit, x-1.6,1.8,kz-0.05); kutu(g, 0.16,3.6,0.1, mat.serit, x+1.6,1.8,kz-0.05); kutu(g, 3.4,0.16,0.1, boya(0xf2b200), x,3.5,kz-0.05);
    kutu(g, 0.25,0.5,0.12, mat.lastik, x-1.2,0.6,kz-0.07); kutu(g, 0.25,0.5,0.12, mat.lastik, x+1.2,0.6,kz-0.07);                // rampa tamponları
    var kopru=new T.Mesh(new T.PlaneGeometry(2.4,2.2), S(0x565b61,0.5,0.7,{polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3})); kopru.rotation.x=-PI/2; kopru.position.set(x,0.008,b.z2-1.2); kopru.receiveShadow=true; binaG.add(kopru);   // rampa köprüsü
    var t=new T.Mesh(new T.PlaneGeometry(1.2,0.6), new T.MeshBasicMaterial({map:yaziDoku('R0'+(i+1),'#14171b','#f5b301')})); t.position.set(x,4.2,kz-0.02); t.rotation.y=PI; binaG.add(t);
    cizgi(x-1.7,x-1.7,11,19); cizgi(x+1.7,x+1.7,11,19); cizgi(x-1.7,x+1.7,11,11);
  });
  cizgi(-30,22.6,-2.6,-2.6); cizgi(-30,22.6,9.4,9.4); cizgi(-1.75,-1.75,-20,-2.6); cizgi(3.95,3.95,-20,-2.6);
  /* koridor tabelaları */
  [['A',[-17.35,-11.9,-6.45],-1.6,1],['B',[-17.95,-13.7,-9.45,-5.2],3.8,-1]].forEach(function(B){ B[1].forEach(function(z,i){
    tabela(binaG,B[0]+'0'+(i+1),'#f5b301','#14171b',1.5,0.75,B[2],3.6,z,B[3]*PI/2);
    if(B[0]==='B') cizgi(3.8,29.8,z,z,0x2b6cb0,0.05); }); });
  /* sevkiyat hazırlık alanındaki zemin paletleri (dekor) */
  var zp=[], zy=[]; RAMPA.forEach(function(rx){ for(var c=-1;c<=1;c++) for(var r=0;r<5;r++){ if(rnd()<0.35) continue;
    var x=rx+c*1.0, z=12+r*1.45; zp.push([x,0,z]); koliDiz(zy,x,0,z, rnd()<0.5?16:4+((rnd()*12)|0), yukRenk[(rnd()*yukRenk.length)|0]); } });
  toplu(binaG,paletGeo,mat.ahsap,zp,false); toplu(binaG,birimKutu,mat.kutu,zy,true);
  }
  var cap=Math.hypot(gx,gz), ol=Math.max(1,cap/78); gunes.position.set(14*ol,46*ol,20*ol); sc.left=-40*ol; sc.right=40*ol; sc.top=32*ol; sc.bottom=-32*ol; sc.far=90*ol; sc.updateProjectionMatrix();
  scene.fog.near=Math.max(70,cap*0.9); scene.fog.far=Math.max(190,cap*2.6); kamera.far=Math.max(400,cap*4); kamera.updateProjectionMatrix(); K_RMAX=Math.max(120,cap*1.5); }
binaKur(!GOMULU);

/* ================= 5. PAKETLER =================
   Her paket kendi başına bir çizimdir: kur(o) bir grup döndürür, merkez noktası zeminde (0,0,0), +X ön/akış yönüdür.
   Sahne, {tip,x,z,ry,o} kayıtlarından oluşan bir listeden kurulur; aynı liste WDL planından da üretilebilir. */

/* ---- İnsan: kesitlerden örülen yumuşak hatlı gövde ve uzuvlar, çizilmiş yüz (göz, kaş, burun, ağız), saç, parmaklı el, iş ayakkabısı;
        baret + reflektörlü yelek (sivil:true → ofis kıyafeti). otur:true → başlangıç noktası koltuk üstü. Kişiden kişiye ten, saç ve kıyafet rengi değişir. ---- */
var TEN=[0xe0b08f,0xc98f62,0xd9a47a,0xa8734a,0xf0c7a8], SAC=[0x2b2118,0x3a2a1c,0x15110e,0x5a4632], PANT=[0x2b3a52,0x33373d,0x3b4a3f], GOMLEK=[0x44546a,0x5a6470,0x2f4f6f,0x6b4b3a,0x7a2e2e], insanSayac=0, lmO={}, yuzO={};
function LmC(r,cift){ var k=r+(cift?'d':''); return lmO[k]||(lmO[k]=Lm(r,cift?{side:T.DoubleSide}:{})); }
function css(h){ return '#'+('00000'+h.toString(16)).slice(-6); }
function yuzMat(ten,sac){ var k=ten+'_'+sac; if(yuzO[k]) return yuzO[k]; var Tn=css(ten), Sc=css(sac);
  var d=doku(512,256,function(c,w,h){ c.fillStyle=Tn; c.fillRect(0,0,w,h);
    c.fillStyle=Sc; c.fillRect(0,0,w,86); c.fillRect(0,0,152,196); c.fillRect(360,0,152,196);                         // saç: üst, yanlar, ense
    c.fillStyle=Tn; c.beginPath(); c.ellipse(256,130,106,66,0,0,7); c.fill();                                        // alın-yüz açıklığı
    c.fillStyle='rgba(120,40,30,.10)'; c.beginPath(); c.ellipse(214,146,22,14,0,0,7); c.fill(); c.beginPath(); c.ellipse(298,146,22,14,0,0,7); c.fill();   // yanak
    c.fillStyle='rgba(0,0,0,.07)'; c.beginPath(); c.ellipse(256,196,70,16,0,0,7); c.fill();                           // çene altı gölge
    [-1,1].forEach(function(s){ var x=256+s*29;
      c.strokeStyle=Sc; c.lineWidth=5; c.lineCap='round'; c.beginPath(); c.moveTo(x-s*15,105); c.quadraticCurveTo(x,98,x+s*14,104); c.stroke();        // kaş
      c.fillStyle='#f4f1ec'; c.beginPath(); c.ellipse(x,117,11,5.5,0,0,7); c.fill();                                  // göz akı
      c.fillStyle='#4a3324'; c.beginPath(); c.arc(x,117,5,0,7); c.fill(); c.fillStyle='#111'; c.beginPath(); c.arc(x,117,2.3,0,7); c.fill();
      c.fillStyle='rgba(255,255,255,.8)'; c.beginPath(); c.arc(x+1.6,115.4,1.1,0,7); c.fill();
      c.strokeStyle='rgba(40,25,18,.85)'; c.lineWidth=2; c.beginPath(); c.moveTo(x-12,116); c.quadraticCurveTo(x,109.5,x+12,116); c.stroke();          // üst göz kapağı
      c.fillStyle='rgba(60,30,20,.45)'; c.beginPath(); c.ellipse(256+s*7,144,3.2,1.8,0,0,7); c.fill(); });                                              // burun deliği
    c.strokeStyle='rgba(60,30,20,.28)'; c.lineWidth=2; c.beginPath(); c.moveTo(249,122); c.quadraticCurveTo(245,134,247,142); c.stroke();
    c.fillStyle='rgba(175,95,88,.55)'; c.beginPath(); c.ellipse(256,166,14,4.5,0,0,7); c.fill();                      // dudak
    c.strokeStyle='rgba(110,45,40,.9)'; c.lineWidth=2.5; c.beginPath(); c.moveTo(239,163); c.quadraticCurveTo(256,167.5,273,163); c.stroke(); });
  return yuzO[k]=Lm(0xffffff,{map:d}); }
/* kesit listesinden ([y, yarıçapX, yarıçapZ, kaydırmaX]) pürüzsüz yüzey örer */
function loft(par, kes, m, N){ N=N||14; kes=kes.slice().sort(function(a,b){ return a[0]-b[0]; }); var P=[], I=[], i, j, L=kes.length-1;
  kes.forEach(function(k){ for(j=0;j<N;j++){ var a=j/N*PI*2; P.push((k[3]||0)+k[1]*Math.cos(a), k[0], k[2]*Math.sin(a)); } });
  for(i=0;i<L;i++) for(j=0;j<N;j++){ var a0=i*N+j, a1=i*N+(j+1)%N; I.push(a0,a0+N,a1, a1,a0+N,a1+N); }
  var c0=P.length/3; P.push(kes[0][3]||0,kes[0][0],0, kes[L][3]||0,kes[L][0],0); for(j=0;j<N;j++){ I.push(c0,j,(j+1)%N, c0+1,L*N+(j+1)%N,L*N+j); }
  var geo=new T.BufferGeometry(); geo.setAttribute('position',new T.Float32BufferAttribute(P,3)); geo.setIndex(I); geo.computeVertexNormals();
  var k=new T.Mesh(geo,m); k.castShadow=true; par.add(k); return k; }
var kafaGeo=(function(){ var g=new T.SphereGeometry(0.1,24,18), p=g.attributes.position; for(var i=0;i<p.count;i++){ var y=p.getY(i); if(y<0){ var f=1-0.3*Math.pow(-y/0.1,1.5); p.setX(i,p.getX(i)*f); p.setZ(i,p.getZ(i)*f); } } g.computeVertexNormals(); return g; })();
var elGeo=birlesik([[0.085,0.09,0.03,0,-0.045,0],[0.018,0.07,0.024,-0.033,-0.122,0],[0.018,0.078,0.024,-0.011,-0.126,0],[0.018,0.074,0.024,0.011,-0.124,0],[0.018,0.062,0.024,0.033,-0.118,0],[0.022,0.062,0.026,0.056,-0.052,0]]);   // avuç, 4 parmak, başparmak
/* ---- Hazır insan modeli (iskeletli). Kol, ön kol ve bacak için görünmez "soket" grupları tutulur: eski kod bu grupların
        açılarını değiştirir, her karede kemikler o açılara göre yönlendirilir; ele takılanlar (terminal, ürün, bant makinesi) sokete bağlıdır. ---- */
var ROL={operator:'forklift-operator', toplayici:'order-picker', paketci:'packing-station-packer', amir:'shift-supervisor', cirak:'warehouse-apprentice'}, ROLSIRA=['toplayici','cirak','operator','paketci','amir'], KISI=[];
function kisiHazir(o, rol){ var ad=ROL[rol]||ROL.toplayici, m=modelKopya(ad); if(!m) return null; var g=new T.Group(), K={}, rest={}, tq=new T.Quaternion(), mx=null, idle=null, walk=null, n;
  m.traverse(function(b){ if(b.isBone) K[b.name]=b; if(b.isSkinnedMesh) b.frustumCulled=false; }); m.updateMatrixWorld(true);
  for(n in K) rest[n]={q:K[n].getWorldQuaternion(new T.Quaternion()), p:K[n].getWorldPosition(new T.Vector3())};
  if(!rest.Hips||!rest.LeftArm||!rest.LeftForeArm||!rest.LeftHand||!rest.LeftUpLeg||!rest.LeftLeg||!rest.LeftFoot) return null;
  function ry(a,b){ return rest[b].p.clone().sub(rest[a].p).normalize(); }
  var RY={}; ['Left','Right'].forEach(function(s){ RY[s+'Arm']=ry(s+'Arm',s+'ForeArm'); RY[s+'ForeArm']=ry(s+'ForeArm',s+'Hand'); RY[s+'UpLeg']=ry(s+'UpLeg',s+'Leg'); RY[s+'Leg']=ry(s+'Leg',s+'Foot'); });
  var Lu=rest.LeftArm.p.distanceTo(rest.LeftForeArm.p), dy=o.otur?0.09-rest.Hips.p.y:0;
  m.rotation.y=PI/2; m.position.y=dy; g.add(m);                                                    // modelin önü +Z, paketlerin önü +X
  g.bacak=[]; g.kol=[]; g.on=[];
  ['Left','Right'].forEach(function(s){ var p=rest[s+'Arm'].p, k=new T.Group(), on=new T.Group(); k.position.set(p.z,p.y+dy,-p.x); k.rotation.z=o.kol==null?0.08:o.kol; on.position.y=-Lu; on.rotation.z=o.dirsek==null?0.3:o.dirsek;
    k.add(on); g.add(k); g.kol.push(k); g.on.push(on); var bc=new T.Group(); g.add(bc); g.bacak.push(bc); });
  function ust(b){ tq.set(0,0,0,1); for(var q=b.parent; q&&q!==m; q=q.parent) tq.premultiply(q.quaternion); return tq; }
  var d=new T.Vector3(), ra=new T.Quaternion();
  function yonVer(k,x,y,z){ var b=K[k]; if(!b) return; d.set(x,y,z).normalize(); ra.setFromUnitVectors(RY[k],d).multiply(rest[k].q); b.quaternion.copy(ust(b).invert().multiply(ra)); }
  function duz(k){ var b=K[k]; if(b) b.quaternion.copy(ust(b).invert().multiply(rest[k].q)); }
  if(!o.otur&&ANIM[ad]&&ANIM[ad].length){ mx=new T.AnimationMixer(m); var c1=T.AnimationClip.findByName(ANIM[ad],'Idle'), c2=T.AnimationClip.findByName(ANIM[ad],'Walk'); if(c1){ idle=mx.clipAction(c1); idle.play(); } if(c2){ walk=mx.clipAction(c2); walk.play(); walk.setEffectiveWeight(0); } }
  g.adim=function(h){ if(walk){ walk.setEffectiveWeight(h); if(idle) idle.setEffectiveWeight(1-h); } };   // 0 = duruyor, 1 = yürüyor
  g.poz=function(dt){ if(mx) mx.update(dt);
    ['Left','Right'].forEach(function(s,i){ var yan=i?-1:1, a=g.kol[i].rotation.z, b=a+g.on[i].rotation.z;
      yonVer(s+'Arm', yan*0.16,-Math.cos(a),Math.sin(a)); yonVer(s+'ForeArm', yan*0.05,-Math.cos(b),Math.sin(b));
      if(o.otur){ yonVer(s+'UpLeg', yan*0.07,-0.12,1); yonVer(s+'Leg', 0,-1,0.1); duz(s+'Foot'); }
      else { var w=g.bacak[i].rotation.z; if(w||!mx){ yonVer(s+'UpLeg', 0,-Math.cos(w),Math.sin(w)); yonVer(s+'Leg', 0,-Math.cos(w*0.6),Math.sin(w*0.6)); duz(s+'Foot'); } } }); };
  g.poz(0); KISI.push(g); return g; }
function kisiGuncelle(dt){ for(var i=KISI.length-1;i>=0;i--){ var w=KISI[i], q=w; while(q&&q!==scene) q=q.parent; if(q){ w.olu=0; w.poz(dt); } else if((w.olu=(w.olu||0)+1)>600) KISI.splice(i,1); } }

function insan(o){ o=o||{};
  var hz=kisiHazir(o, o.rol||(o.sivil?'amir':(o.otur?'operator':ROLSIRA[(insanSayac++)%ROLSIRA.length]))); if(hz){ if(o.koli) kutu(hz, 0.4,0.4,0.6, mat.tekKoli, 0.46,(o.otur?0.05:0.9)+0.2,0); return hz; }
  var sd=o.tohum||(++insanSayac), sivil=!!o.sivil, g=new T.Group(), tenR=TEN[sd%5], sacR=SAC[(sd*3)%4], ten=LmC(tenR,true), sac=LmC(sacR), pant=LmC(PANT[(sd*7)%3],true), gomlek=LmC(GOMLEK[(sd*5)%5],true);
  var ust=LmC(sivil?GOMLEK[(sd*5)%5]:(o.yelek||0xd4e017),true), bant=LmC(0xe8edf0,true), el=sivil?ten:LmC(0x3a3d42), kask=S(o.kask||0xf4f4f4,0.35,0), taban;
  g.bacak=[]; g.kol=[]; g.on=[];
  function eklem(par,r,m,y){ var q=new T.Mesh(new T.SphereGeometry(r,12,10),m); q.position.y=y||0; q.castShadow=true; par.add(q); }
  function ustBacak(par){ loft(par,[[0,0.09,0.09],[-0.12,0.092,0.092],[-0.3,0.074,0.074],[-0.44,0.062,0.062]],pant); eklem(par,0.062,pant,-0.44); }
  function altBacak(par,len){ var f=len/0.38; loft(par,[[0,0.062,0.062],[-0.1*f,0.068,0.066],[-0.25*f,0.054,0.054],[-len,0.052,0.056]],pant); }
  function ayakkabi(par,x,y,z){ return profil(par, [[-0.09,0],[0.17,0],[0.19,0.035],[0.14,0.075],[0.03,0.1],[-0.07,0.1],[-0.09,0.05]], 0.02, 0.1, mat.plastik, x,y,z); }
  if(o.otur){ taban=0.05; var b=o.baldir==null?0.42:o.baldir;
    [-0.1,0.1].forEach(function(z){ var u=new T.Group(); u.position.set(-0.02,0.1,z); u.rotation.z=PI/2-0.06; ustBacak(u); g.add(u);
      var a=new T.Group(); a.position.set(0.42,0.13,z); altBacak(a,Math.max(0.06,b-0.08)); g.add(a); ayakkabi(g,0.42,0.13-b,z); });
  } else { taban=0.9;
    [-0.095,0.095].forEach(function(z){ var bc=new T.Group(); bc.position.set(0,0.9,z); ustBacak(bc); var a=new T.Group(); a.position.y=-0.44; altBacak(a,0.38); bc.add(a); ayakkabi(bc,0,-0.9,0); g.add(bc); g.bacak.push(bc); }); }
  var gv=new T.Group(); gv.position.y=taban; g.add(gv);
  loft(gv,[[-0.07,0.09,0.13],[0,0.112,0.168],[0.07,0.108,0.158],[0.12,0.102,0.146]],pant,16); loft(gv,[[0.085,0.111,0.16],[0.125,0.106,0.15]],mat.plastik,16);          // kalça, kemer
  var GK=[[0.1,0.108,0.152],[0.18,0.106,0.148],[0.3,0.122,0.172],[0.42,0.132,0.196],[0.5,0.118,0.205],[0.545,0.085,0.14],[0.575,0.052,0.06]]; loft(gv,GK,ust,18);       // bel-göğüs-omuz
  function gR(y){ for(var i=1;i<GK.length;i++) if(y<=GK[i][0]){ var a=GK[i-1], b=GK[i], t=(y-a[0])/(b[0]-a[0]); return [a[1]+(b[1]-a[1])*t, a[2]+(b[2]-a[2])*t]; } return [GK[6][1],GK[6][2]]; }
  if(!sivil){ [[0.165,0.205],[0.335,0.375]].forEach(function(q){ var r1=gR(q[0]), r2=gR(q[1]); loft(gv,[[q[0],r1[0]*1.025,r1[1]*1.02],[q[1],r2[0]*1.025,r2[1]*1.02]],bant,18); });   // yatay reflektörler
    [-0.085,0.085].forEach(function(z){ kutu(gv, 0.008,0.12,0.034, bant, 0.113,0.425,z); kutu(gv, 0.008,0.12,0.034, bant, -0.113,0.425,z); });  // omuz reflektörleri
    kutu(gv, 0.006,0.07,0.05, mat.beyaz, 0.134,0.43,0.12); }                                                                                                              // yaka kartı
  var yaka=ekleM(gv,new T.TorusGeometry(0.056,0.016,8,16),gomlek,0.004,0.572,0); yaka.rotation.x=PI/2;
  loft(gv,[[0.55,0.046,0.048,0.004],[0.625,0.044,0.046,0.008]],ten,12);                                                                                                  // boyun
  var kafa=ekleM(gv,kafaGeo,yuzMat(tenR,sacR),0.012,0.695,0); kafa.scale.set(0.95,1.16,0.88);
  kure(gv,0.016,ten,0.108,0.683,0).scale.set(1.1,1.35,0.9); [-0.089,0.089].forEach(function(z){ kure(gv,0.022,ten,0.008,0.69,z).scale.set(0.5,1.2,0.8); });           // burun, kulaklar
  var sc=ekleM(gv,new T.SphereGeometry(0.103,18,10,0,PI*2,0,PI*0.42),sac,0.006,0.7,0); sc.scale.set(0.98,1.17,0.9); sc.rotation.z=0.38;                                   // saç
  if(!sivil&&!o.kasksiz){ ekleM(gv,new T.SphereGeometry(0.124,20,10,0,PI*2,0,PI/2),kask,0,0.735,0).scale.set(1.12,0.92,1.04); sil(gv,0.136,0.012,kask,0,0.737,0);
    yk(gv, 0.09,0.012,0.17, 0.005, kask, 0.155,0.738,0); kutu(gv, 0.17,0.014,0.03, kask, 0,0.84,0); }                                                                    // baret
  [-0.215,0.215].forEach(function(z){ var k=new T.Group(); k.position.set(0,taban+0.49,z); eklem(k,0.062,gomlek); loft(k,[[0,0.058,0.058],[-0.1,0.056,0.056],[-0.28,0.045,0.045]],gomlek,12);
    var on=new T.Group(); on.position.y=-0.28; on.rotation.z=o.dirsek==null?0.3:o.dirsek; eklem(on,0.045,gomlek); loft(on,[[0,0.045,0.045],[-0.08,0.047,0.047],[-0.24,0.035,0.038]],gomlek,12);
    var e=new T.Mesh(elGeo,el); e.position.y=-0.235; e.rotation.y=z>0?PI/2:-PI/2; e.castShadow=true; on.add(e); k.add(on); g.on.push(on);                                 // avuç içi gövdeye bakar
    k.rotation.z=o.kol==null?0.08:o.kol; g.add(k); g.kol.push(k); });
  if(o.koli) kutu(g, 0.4,0.4,0.6, mat.tekKoli, 0.46,taban+0.2,0);
  if(o.olcek) g.scale.setScalar(o.olcek); return g; }

/* ---- Adres etiketi: barkod + KORİDOR-SIRA-KAT. Model A: koridorun bir yüzü tek, karşı yüzü çift sıra numarası alır. ---- */
function adresYaz(harf,kno,sira,kat){ return harf+('0'+kno).slice(-2)+'-'+('00'+sira).slice(-3)+'-'+('0'+kat).slice(-2); }
function etiketCiz(c, x,y, metin, ok){ c.fillStyle='#fff'; c.fillRect(x+1,y+1,126,30); c.strokeStyle='#222'; c.lineWidth=1; c.strokeRect(x+1.5,y+1.5,125,29);
  c.fillStyle='#111'; var bx=x+5, i=0; while(bx<x+33){ var w=1+((hash(metin.charCodeAt(i%metin.length)*7+i)*3)|0); c.fillRect(bx,y+5,w,22); bx+=w+1+((hash(i*3.3+metin.length)*2)|0); i++; }
  c.font='bold 13px ui-monospace,Menlo,Consolas,monospace'; c.textBaseline='middle'; c.fillText(metin,x+38,y+17);
  c.beginPath(); if(ok>0){ c.moveTo(x+121,y+8); c.lineTo(x+125,y+15); c.lineTo(x+117,y+15); } else { c.moveTo(x+121,y+24); c.lineTo(x+125,y+17); c.lineTo(x+117,y+17); } c.fill(); }
/* toplama gözündeki açık koli: içinden tekil ürün alınır */
function acikKoli(g, x,y,z){ var ic=Lm(0x6b4f2e), urun=[0x2f6fb5,0x2f6fb5,0x3d7fc6,0x2f6fb5,0x2a62a0,0x3d7fc6];
  kutu(g, 0.4,0.4,0.6, mat.tekKoli, x,y+0.2,z); kutu(g, 0.37,0.01,0.57, ic, x,y+0.402,z);
  kutu(g, 0.012,0.14,0.6, mat.tekKoli, x-0.235,y+0.44,z).rotation.z=0.6; kutu(g, 0.012,0.14,0.6, mat.tekKoli, x+0.235,y+0.44,z).rotation.z=-0.6;
  urun.forEach(function(r,i){ kutu(g, 0.13,0.05,0.15, Lm(r), x-0.09+(i%2)*0.18,y+0.41,z-0.18+Math.floor(i/2)*0.18); }); }

/* ---- Raf sırası (seçmeli palet rafı) ---- */
function rafKur(o){ var goz=o.goz||9, kat=o.kat||5, ar=o.aralik||2.05, d=DER, g=new T.Group(), r=rastgele(o.tohum||1), len=goz*ADIM, x0=-len/2;
  var H=(kat-1)*ar+1.1, zs=o.cift?[-0.675,0.675]:[0], bos={}, acik={}, harf=o.harf||'A'; (o.bos||[]).forEach(function(k){ bos[k]=1; }); (o.acik||[]).forEach(function(k){ var q=k.split('|'); acik[q[0]+'|'+q[1]]=+q[2]||1; });
  var dk=delikDoku.clone(); dk.needsUpdate=true; dk.wrapS=dk.wrapT=T.RepeatWrapping; dk.repeat.set(1,Math.round(H*5));
  var dikGeo=birlesik([[0.09,H,0.075,0,H/2,-(d/2-0.037)],[0.09,H,0.075,0,H/2,d/2-0.037],[0.16,0.012,0.14,0,0.006,-(d/2-0.037)],[0.16,0.012,0.14,0,0.006,d/2-0.037]]);
  var cl=[]; for(var y=0.25,i=0; y<H-0.2; y+=1.15,i++){ cl.push([0.04,0.04,d-0.15,0,y,0]); if(y+1.15<H-0.2){ var a=Math.atan2(1.15,d-0.15); cl.push([0.035,0.035,Math.hypot(1.15,d-0.15),0,y+0.575,0,(i%2?1:-1)*a]); } }
  var capGeo=birlesik(cl), cerceve=[], kiris=[], palet=[], yuk=[], koruma=[], ara=[], et=[];
  zs.forEach(function(zc,si){ var kno=(o.kno||1)+(o.cift?si:0), tek=o.cift?(si===1):(o.yuz!=='cift'), yuzler=o.cift?[si?1:-1]:[-1,1];
    for(var gz=0; gz<=goz; gz++) cerceve.push([x0+gz*ADIM,0,zc]);
    [x0-0.28, x0+len+0.28].forEach(function(x){ koruma.push([x,0.2,zc,0.14,0.4,d+0.1]); });
    for(gz=0; gz<goz; gz++){ var xc=x0+gz*ADIM+ADIM/2;
      for(var k=0;k<kat;k++){ var y=k*ar; if(k>0){ kiris.push([xc,y-0.06,zc-d/2+0.06]); kiris.push([xc,y-0.06,zc+d/2-0.06]); }
        for(var p=-1;p<=1;p++){ var dolu=r()<(k===0?0.93:0.84), bosPalet=r()<0.06, yh=0.55+r()*(ar-1.0), dx=(r()-.5)*0.04, dz=(r()-.5)*0.05, ri=(r()*yukRenk.length)|0, en=0.74+r()*0.04, boy=1.1+r()*0.06;
          var n=gz*3+p+1, sira=2*n+(tek?1:2), lx=xc+p*0.9+(k===0?-0.19:(k===1?0.19:0)), ly=Math.max(1,k)*ar-0.06;                    // zemin ve 1. kat etiketi ilk kirişte yan yana (↓ ↑)
          yuzler.forEach(function(s){ et.push([lx,ly,zc+s*(d/2-0.031),s,adresYaz(harf,kno,sira,k+1),k===0?-1:1]); });
          var ak=k===0?acik[gz+'|'+p]:0;
          if(ak){ palet.push([xc+p*0.9,0,zc]); koliDiz(yuk,xc+p*0.9,0,zc,8,yukRenk[0]); acikKoli(g, xc+p*0.9-0.2,PALET_H+2*KOLI_H,zc+ak*0.3); continue; }
          if(bos[gz+'|'+k+'|'+p]||!dolu) continue; var x=xc+p*0.9+dx, z=zc+dz; palet.push([x,y,z]);
          if(!bosPalet){ var f=(yh-0.55)/(ar-1.0); koliDiz(yuk,x,y,z, f>0.45?16:2+Math.floor(f/0.45*14), yukRenk[ri]); } } } }
  });
  if(o.cift) for(var gz=0; gz<=goz; gz++) for(y=1.2; y<H; y+=2.3) ara.push([x0+gz*ADIM,y,0,0.05,0.05,0.26]);       // sırt sırta bağlantı
  toplu(g,dikGeo,Lm(0x1f4f9c,{map:dk}),cerceve,true); toplu(g,capGeo,mat.capraz,cerceve,true); toplu(g,kirisGeo,mat.kiris,kiris,true);
  toplu(g,paletGeo,mat.ahsap,palet,false); toplu(g,birimKutu,mat.kutu,yuk,true); toplu(g,birimKutu,mat.serit,koruma,true); toplu(g,birimKutu,mat.capraz,ara,false);
  if(et.length){ var cols=8, rows=Math.ceil(et.length/cols), cv=document.createElement('canvas'); cv.width=1024; cv.height=rows*32; var c=cv.getContext('2d'); c.fillStyle='#fff'; c.fillRect(0,0,1024,cv.height);
    var P=[],U=[],N=[],I=[];                                                                                       // tüm etiketler tek dokuda, tek çizim çağrısı
    et.forEach(function(e,i){ var cx=(i%cols)*128, cy=Math.floor(i/cols)*32; etiketCiz(c,cx,cy,e[4],e[5]);
      var u0=cx/1024, u1=(cx+128)/1024, v1=1-cy/cv.height, v0=1-(cy+32)/cv.height, w=0.18, h=0.045, s=e[3], b=P.length/3;
      P.push(e[0]-w*s,e[1]-h,e[2], e[0]+w*s,e[1]-h,e[2], e[0]+w*s,e[1]+h,e[2], e[0]-w*s,e[1]+h,e[2]); U.push(u0,v0,u1,v0,u1,v1,u0,v1); N.push(0,0,s,0,0,s,0,0,s,0,0,s); I.push(b,b+1,b+2,b,b+2,b+3); });
    var eg=new T.BufferGeometry(); eg.setAttribute('position',new T.Float32BufferAttribute(P,3)); eg.setAttribute('uv',new T.Float32BufferAttribute(U,2)); eg.setAttribute('normal',new T.Float32BufferAttribute(N,3)); eg.setIndex(I);
    var tx=new T.CanvasTexture(cv); tx.encoding=T.sRGBEncoding; tx.generateMipmaps=false; tx.minFilter=T.LinearFilter; tx.anisotropy=4; g.add(new T.Mesh(eg, Lm(0xffffff,{map:tx}))); }
  var zm=o.cift?0.675+d/2+0.1:d/2+0.1; g.userData.sinir=new T.Box3(new T.Vector3(x0-0.4,0,-zm), new T.Vector3(-x0+0.4,H+0.5,zm)); return g; }

/* ---- Ortak: teleskopik direk ve çatal arabası ---- */
function direk(g, x, w, sh, n, m){ var kademe=[];
  for(var i=0;i<n;i++){ var k=new T.Group(), ww=w-i*0.17; k.position.set(x+i*0.06,0.1,0); var mm=i?mat.koyuCelik:m;
    [-1,1].forEach(function(s){ kutu(k, 0.11,sh,0.04, mm, 0,sh/2,s*ww/2); kutu(k, 0.03,sh,0.085, mm, -0.04,sh/2,s*(ww/2-0.02)); kutu(k, 0.03,sh,0.085, mm, 0.04,sh/2,s*(ww/2-0.02)); });   // U profil ray
    kutu(k, 0.06,0.1,ww, mat.koyuCelik, -0.02,sh-0.05,0); kutu(k, 0.06,0.1,ww, mat.koyuCelik, -0.02,0.32,0); if(sh>2.6) kutu(k, 0.06,0.08,ww, mat.koyuCelik, -0.02,sh/2,0);
    if(i===n-1){ [-0.1,0.1].forEach(function(z){ kutu(k, 0.012,sh-0.4,0.035, mat.plastik, 0.035,sh/2,z); }); }                                                   // kaldırma zincirleri
    g.add(k); kademe.push(k); }
  [-1,1].forEach(function(s){ sil(g, 0.035,sh*0.92, mat.celik, x-0.03,0.1+sh*0.46,s*(w/2-0.13)); });                                                              // kaldırma silindirleri
  cubuk(g,[x-0.08,0.5,0.05],[x-0.08,sh*0.8,0.05],0.022,mat.plastik,true);                                                                                           // hidrolik hortum
  return function(l){ kademe.forEach(function(k,i){ k.position.y=0.1+l*i/n; }); }; }
function catallar(boy, izgara){ var g=new T.Group();
  kutu(g, 0.04,0.09,1.0, mat.plastik, 0,0.08,0); kutu(g, 0.04,0.09,1.0, mat.plastik, 0,0.44,0); [-0.48,0,0.48].forEach(function(z){ kutu(g, 0.04,0.45,0.05, mat.plastik, 0,0.26,z); });
  if(izgara){ for(var z=-0.42;z<=0.43;z+=0.14) kutu(g, 0.025,izgara,0.025, mat.plastik, 0,0.48+izgara/2,z); kutu(g, 0.03,0.04,0.9, mat.plastik, 0,0.48+izgara,0); }
  [-0.2,0.2].forEach(function(z){ profil(g, [[0.02,0.5,0.005],[0.07,0.5,0.005],[0.07,CATAL_UST,0.03],[0.07+boy,0.014,0.004],[0.07+boy,0,0.004],[0.02,0,0.03]], 0.01, 0.1, mat.koyuCelik, 0,0,z); });   // incelen uçlu çatal
  return g; }
function tepeLambasi(g,x,y,z){ sil(g,0.05,0.03,mat.plastik,x,y,z); sil(g,0.045,0.09,mat.uyari,x,y+0.06,z); }

/* ---- Denge ağırlıklı forklift ---- */
function forkliftCizim(o){ var g=new T.Group(), m=boya(0xf2b200);
  profil(g, [[-0.76,0.3],[0.8,0.3],[0.8,0.78],[0.38,0.88],[-0.76,0.88]], 0.05, 1.04, m);                              // şasi
  profil(g, [[-1.34,0.42,0.14],[-0.74,0.3,0.03],[-0.74,1.12,0.03],[-1.1,1.12,0.1],[-1.34,0.86,0.16]], 0.1, 1.12, mat.dokum);   // döküm denge ağırlığı
  profil(g, [[-0.74,0.88],[0.04,0.88],[0.04,1.03],[-0.2,1.1],[-0.74,1.13]], 0.04, 0.96, m);                           // kaput
  profil(g, [[0.34,0.86],[0.78,0.8],[0.78,1.18],[0.52,1.3],[0.34,1.2]], 0.05, 0.9, m);                                // ön panel
  var st=kutu(g, 0.012,0.34,0.8, mat.serit, -1.352,0.72,0); st.castShadow=false;                                      // arka ikaz şeridi
  [-0.36,0.36].forEach(function(z){ kutu(g, 0.03,0.07,0.12, mat.kirmiziIsik, -1.345,1.0,z); });                       // stop lambaları
  yk(g, 0.48,0.1,0.46, 0.04, mat.plastik, -0.4,1.19,0); var ar=yk(g, 0.1,0.52,0.44, 0.04, mat.plastik, -0.67,1.47,0); ar.rotation.z=0.1;   // koltuk
  cubuk(g,[0.42,1.2,0],[0.22,1.5,0],0.045,mat.plastik,true); var dr=ekleM(g, new T.TorusGeometry(0.17,0.022,8,22), mat.plastik, 0.2,1.52,0); dr.rotation.y=PI/2; dr.rotation.z=-0.55;
  [-0.34,-0.26,-0.18].forEach(function(z){ cubuk(g,[0.5,1.26,z],[0.46,1.44,z],0.018,mat.koyuCelik,true); kure(g,0.025,mat.plastik,0.46,1.45,z); });   // hidrolik kollar
  teker(g,0.33,0.26,0.55,0.5,m); teker(g,0.33,0.26,0.55,-0.5,m); teker(g,0.26,0.2,-0.94,0.45,m); teker(g,0.26,0.2,-0.94,-0.45,m);
  [-0.5,0.5].forEach(function(z){ cubuk(g,[0.74,0.95,z],[0.5,2.18,z],0.065,mat.plastik); cubuk(g,[-0.8,1.1,z],[-0.74,2.18,z],0.065,mat.plastik); cubuk(g,[0.52,2.18,z],[-0.76,2.18,z],0.065,mat.plastik);
    sil(g,0.06,0.05,mat.plastik,0.62,1.9,z*1.12,'x'); sil(g,0.05,0.01,mat.isik,0.648,1.9,z*1.12,'x'); });             // koruyucu tavan direkleri, çalışma farları
  for(var x=-0.7;x<=0.5;x+=0.2) kutu(g, 0.035,0.035,1.0, mat.plastik, x,2.19,0);
  tepeLambasi(g,-0.7,2.21,0.36);
  var et=new T.Mesh(new T.PlaneGeometry(0.36,0.18), new T.MeshBasicMaterial({map:yaziDoku('FL-01','#14171b','#f5b301')})); et.position.set(-0.2,0.6,0.53); g.add(et);
  var dg=new T.Group(); dg.position.set(1.0,0,0); dg.rotation.z=0.06; g.add(dg);                                      // direk hafif geriye yatık
  var ayar=direk(dg,0,0.9,2.15,2,m), c=catallar(1.15,0.75); c.position.x=0.2; dg.add(c);
  if(o.yuklu!==false){ var yuk=yukluPalet(1.1,0xd4ad80); yuk.rotation.y=PI/2; yuk.position.set(0.7,CATAL_UST-CATAL_PAY,0); c.add(yuk); }
  if(o.kisi!==false){ var op=insan({otur:true,baldir:0.36,kol:0.55,dirsek:0.6,olcek:0.94,kask:0xf2b200}); op.position.set(-0.42,1.24,0); g.add(op); }
  g.kaldir=function(l){ ayar(l); c.position.y=0.06+l; }; g.kaldir(0.25); return g; }

/* ---- Reach truck ---- */
function reachCizim(o){ var g=new T.Group(), m=boya(0xe2531b);
  yk(g, 1.3,0.26,1.22, 0.04, m, -0.36,0.25,0);                                                                         // taban şasi
  profil(g, [[-1.0,0.14],[-0.58,0.14],[-0.58,1.25],[-0.9,1.25],[-1.0,1.1]], 0.05, 1.22, m);                           // arka tahrik ünitesi
  yk(g, 0.4,0.78,1.2, 0.04, mat.dokum, 0.08,0.76,0); kutu(g, 0.42,0.04,1.22, m, 0.08,1.17,0);                       // akü bölmesi
  kutu(g, 0.48,0.9,0.05, m, -0.34,0.83,-0.585); kutu(g, 0.48,0.3,0.05, m, -0.34,0.53,0.585);                        // kabin yan duvarı, giriş eşiği
  yk(g, 0.42,0.09,0.4, 0.035, mat.plastik, -0.34,0.76,-0.3); yk(g, 0.42,0.46,0.09, 0.035, mat.plastik, -0.34,1.02,-0.52);   // yana dönük koltuk
  yk(g, 0.3,0.16,0.4, 0.04, mat.plastik, 0.05,1.27,0.3); cubuk(g,[0.05,1.35,0.3],[0.05,1.46,0.3],0.02,mat.koyuCelik,true); kure(g,0.03,mat.plastik,0.05,1.47,0.3);   // kumanda kolu
  var ek=kutu(g, 0.02,0.14,0.2, new T.MeshBasicMaterial({color:0x9fe8ff}), -0.08,1.42,0.05); ek.rotation.z=0.3;      // gösterge ekranı
  [[0.22,0.57],[0.22,-0.57],[-0.95,0.57],[-0.95,-0.57]].forEach(function(p){ cubuk(g,[p[0],p[0]>0?1.18:1.25,p[1]],[p[0],2.28,p[1]],0.06,mat.plastik); });
  kutu(g, 1.24,0.05,0.06, mat.plastik, -0.365,2.28,0.57); kutu(g, 1.24,0.05,0.06, mat.plastik, -0.365,2.28,-0.57); for(var x=-0.9;x<=0.2;x+=0.18) kutu(g, 0.03,0.03,1.14, mat.plastik, x,2.29,0);
  tepeLambasi(g,-0.9,2.31,-0.45);
  [-0.55,0.55].forEach(function(z){ profil(g, [[0.25,0.07],[1.42,0.07],[1.42,0.16],[0.25,0.24]], 0.02, 0.15, m, 0,0,z); teker(g,0.135,0.11,1.24,z); });   // destek kolları, yük tekerleri
  teker(g,0.2,0.14,-0.72,0); teker(g,0.1,0.07,-0.2,0.4); teker(g,0.1,0.07,-0.2,-0.4);
  var st=kutu(g, 0.012,0.22,1.0, mat.serit, -1.008,0.32,0); st.castShadow=false;
  var dg=new T.Group(); g.add(dg); var ayar=direk(dg,0.42,0.82,3.2,3,m), c=catallar(1.15,0.6); c.position.x=0.66; dg.add(c);   // uzanan direk
  var yuk=yukluPalet(1.0,0xc79a66); yuk.rotation.y=PI/2; yuk.position.set(0.68,CATAL_UST-CATAL_PAY,0); c.add(yuk); if(o.yuklu===false) yuk.visible=false;
  if(o.kisi!==false){ var op=insan({otur:true,baldir:0.4,kol:0.5,dirsek:0.7,yelek:0xff7a1a}); op.position.set(-0.34,0.8,-0.3); op.rotation.y=-PI/2; g.add(op); }
  g.yuk=yuk; g.kaldir=function(l){ ayar(l); c.position.y=l; }; g.uzan=function(r){ dg.position.x=r; }; g.kaldir(0.2); return g; }

/* ---- VNA (dar koridor, döner çatallı, operatör yükselen) ---- */
function vnaCizim(o){ var g=new T.Group(), m=boya(0x2f8f5b);
  profil(g, [[-2.0,0.14],[0,0.14],[0,1.1],[-0.3,1.25],[-1.8,1.25],[-2.0,1.05]], 0.06, 1.36, m);                       // arka gövde (akü, tahrik)
  kutu(g, 1.2,0.02,1.2, mat.dokum, -1.05,1.26,0); yk(g, 1.95,0.2,1.36, 0.04, m, 0.97,0.2,0);                        // akü kapağı, ön şasi
  var st=kutu(g, 0.012,0.3,1.2, mat.serit, -2.02,0.4,0); st.castShadow=false; teker(g,0.2,0.14,-1.5,0); teker(g,0.17,0.12,1.65,0.6); teker(g,0.17,0.12,1.65,-0.6);
  [[-1.9,0.72],[-1.9,-0.72],[1.8,0.72],[1.8,-0.72]].forEach(function(p){ sil(g,0.075,0.06,mat.plastik,p[0],0.2,p[1]); });   // yan kılavuz makaraları
  tepeLambasi(g,-1.8,1.26,0.5);
  var ayar=direk(g,0.1,1.0,4.6,3,m), p=new T.Group(); p.position.x=0.4; g.add(p);                                      // yükselen platform
  yk(p, 1.0,0.08,1.3, 0.02, mat.dokum, 0.5,0.04,0); kutu(p, 0.05,1.0,1.3, m, 0.02,0.55,0);
  [[0.98,0.63],[0.98,-0.63],[0.05,0.63],[0.05,-0.63]].forEach(function(q){ kutu(p, 0.05,2.1,0.05, mat.plastik, q[0],1.05,q[1]); });
  kutu(p, 1.0,0.04,0.05, mat.plastik, 0.5,2.12,0.63); kutu(p, 1.0,0.04,0.05, mat.plastik, 0.5,2.12,-0.63); for(var x=0.08;x<=0.96;x+=0.175) kutu(p, 0.03,0.03,1.26, mat.plastik, x,2.13,0);
  [0.55,1.0].forEach(function(y){ kutu(p, 0.035,0.035,1.3, m, 0.98,y,0); kutu(p, 0.9,0.035,0.035, m, 0.5,y,0.63); kutu(p, 0.9,0.035,0.035, m, 0.5,y,-0.63); });   // korkuluk
  yk(p, 0.42,0.1,0.42, 0.035, mat.plastik, 0.35,0.6,0); yk(p, 0.1,0.46,0.42, 0.035, mat.plastik, 0.14,0.87,0);
  yk(p, 0.2,0.24,0.56, 0.04, mat.plastik, 0.86,0.98,0); kutu(p, 0.02,0.16,0.24, new T.MeshBasicMaterial({color:0x9fe8ff}), 0.76,1.16,0).rotation.z=-0.4;
  if(o.kisi!==false){ var op=insan({otur:true,baldir:0.45,kol:0.75,dirsek:0.55}); op.position.set(0.38,0.65,0); p.add(op); }
  yk(p, 0.14,0.3,1.45, 0.03, mat.dokum, 1.15,0.15,0);                                                                 // çatal kafasının kaydığı travers
  var kafa=new T.Group(); kafa.position.set(1.75,0,0.62); p.add(kafa);
  yk(kafa, 1.1,0.5,0.12, 0.03, mat.dokum, -0.05,0.25,0.06); kutu(kafa, 0.12,1.3,0.12, m, -0.5,0.65,0.06); kutu(kafa, 0.12,1.3,0.12, m, 0.4,0.65,0.06); sil(kafa,0.16,0.1,mat.koyuCelik,-0.05,0.05,0.06);
  var c=catallar(1.15,0); c.rotation.y=PI/2; c.position.set(-0.05,0.02,0); kafa.add(c);                              // çatallar koridora dik
  if(o.yuklu!==false){ var yuk=yukluPalet(1.15,0xa9bccd); yuk.position.set(-0.05,0.02+CATAL_UST-CATAL_PAY,-0.7); kafa.add(yuk); }
  g.kaldir=function(l){ g.lift=l; ayar(l); p.position.y=0.3+l; }; g.kaldir(o.kaldirma==null?0.3:o.kaldirma); return g; }

/* ---- Hazır 3B modeller: sayfanın yanındaki modeller/ klasöründen okunur (AWS RoboMaker Small Warehouse World, MIT-0 lisansı).
        Dosya gelmezse ya da gelene kadar kodla çizilen sürüm kullanılır. ---- */
var MODEL={};
function betikYukle(yol){ return new Promise(function(coz){ var e=document.createElement('script'); e.src=yol; e.onload=function(){ coz(true); }; e.onerror=function(){ coz(false); }; document.head.appendChild(e); }); }
function veriAl(ad){ var h=window.WDL3B_MODEL||{}, d=h[ad]; delete h[ad]; return d; }
/* Modeller modeller/*.js dosyalarından betik olarak yüklenir: çift tıklamayla (file://) açılan sayfada fetch çalışmaz. Dokular dosyaya gömülüdür. */
function modelYukle(ad){ return betikYukle('modeller/'+ad+'.js').then(function(){ var d=veriAl(ad); if(!d) return; var g=new T.Group(), tl=new T.TextureLoader();
  d.parcalar.forEach(function(q){ var geo=new T.BufferGeometry(); geo.setAttribute('position',new T.Float32BufferAttribute(q.P,3)); geo.setAttribute('normal',new T.Float32BufferAttribute(q.N,3)); if(q.U.length) geo.setAttribute('uv',new T.Float32BufferAttribute(q.U,2));
    var m=new T.MeshStandardMaterial({color:q.renk, roughness:0.62, metalness:0.08, envMapIntensity:0.5}); if(q.doku){ var t=tl.load(q.doku); t.encoding=T.sRGBEncoding; t.wrapS=t.wrapT=T.RepeatWrapping; t.anisotropy=4; m.map=t; }
    var k=new T.Mesh(geo,m); k.castShadow=true; k.receiveShadow=true; g.add(k); });
  MODEL[ad]=g; }).catch(function(){}); }
var ANIM={}, PF=['cargo-forklift-91f591','electric-pallet-stacker-5d9e8a','forklift-operator-base','man-up-order-picker-fd6029','order-picker-base','order-picking-cart-e9dabe','packing-bench-302f02','packing-station-packer-base','pallet-racking-bay-bf8fc7','reach-truck-40830f','roll-cage-trolley-0ccae7','roller-conveyor-run-738ae2','shift-supervisor-base','steel-building-column-e0bbbc','timber-eur-pallet-a1f655','warehouse-apprentice-base'];
/* Polyfork "Industrial Freight Yard" kitinden modeller (polyfork.dev, model dosyaları CC BY 4.0); glTF-JSON olarak gömülü */
function glbYukle(ad){ return betikYukle('modeller/pf/'+ad+'.js').then(function(){ var d=veriAl('pf/'+ad); if(!d||!T.GLTFLoader) return; return new Promise(function(coz){ new T.GLTFLoader().parse(JSON.stringify(d),'',function(g){
  g.scene.traverse(function(o){ if(o.isMesh){ o.castShadow=true; o.receiveShadow=true; if(o.material){ o.material.envMapIntensity=0.45; o.material.metalness=Math.min(o.material.metalness,0.3); } } });
  var kisa=ad.replace(/-[0-9a-f]{6}$/,'').replace(/-base$/,''); MODEL[kisa]=g.scene; ANIM[kisa]=g.animations||[]; coz(); }, function(){ coz(); }); }); }); }
function modelKopya(ad){ var m=MODEL[ad]; if(!m) return null; var iskelet=false; m.traverse(function(o){ if(o.isSkinnedMesh) iskelet=true; }); return iskelet&&T.SkeletonUtils?T.SkeletonUtils.clone(m):m.clone(); }
function hamKur(o){ var m=modelKopya(o.ad), g=new T.Group(); if(m){ m.rotation.y=o.don||0; m.scale.setScalar(o.olcek||1); g.add(m); if(ANIM[o.ad]&&ANIM[o.ad].length){ var mx=new T.AnimationMixer(m), kl=T.AnimationClip.findByName(ANIM[o.ad],o.anim||'Idle')||ANIM[o.ad][0], son=null; mx.clipAction(kl).play();
      g.guncelle=function(t){ if(son!==null) mx.update(Math.max(0,Math.min(0.1,t-son))); else mx.update(0); son=t; }; } } else kutu(g, 0.5,0.5,0.5, mat.gri, 0,0.25,0); return g; }
function hazirKur(ad, yedek){ return function(o){ var m=modelKopya(ad); if(m){ var g=new T.Group(); g.add(m); return g; } return yedek(o); }; }

/* ---- El transpaleti ---- */
function transpaletKur(o){ var g=new T.Group(), m=boya(0xc62828), hazir=modelKopya('PalletJackB');
  if(hazir){ hazir.scale.set(1.42,1.25,1.05); hazir.position.x=0.28; g.add(hazir); } else {
  [-0.19,0.19].forEach(function(z){ profil(g, [[0,0.045],[1.08,0.045],[1.16,0.06,0.01],[1.16,0.078,0.01],[1.08,0.09],[0,0.09]], 0.01, 0.16, m, 0,0,z); teker(g,0.04,0.09,1.04,z,mat.plastik); });
  profil(g, [[-0.12,0.05],[0.08,0.05],[0.08,0.3],[-0.02,0.42],[-0.2,0.42],[-0.22,0.2]], 0.04, 0.54, m);              // gövde
  sil(g,0.045,0.34,mat.celik,-0.1,0.56,0); sil(g,0.06,0.1,m,-0.1,0.42,0); teker(g,0.09,0.05,-0.13,0.07,mat.plastik); teker(g,0.09,0.05,-0.13,-0.07,mat.plastik);
  var kol=new T.Group(); kol.position.set(-0.1,0.5,0); kol.rotation.z=0.42; g.add(kol);                               // çekme kolu
  cubuk(kol,[0,0,0],[0,0.82,0],0.04,mat.plastik,true); cubuk(kol,[0,0.82,-0.13],[0,0.82,0.13],0.03,mat.plastik,true);
  cubuk(kol,[0,0.82,-0.13],[0,1.02,-0.1],0.03,mat.plastik,true); cubuk(kol,[0,0.82,0.13],[0,1.02,0.1],0.03,mat.plastik,true); cubuk(kol,[0,1.02,-0.1],[0,1.02,0.1],0.032,mat.plastik,true);
  kutu(kol, 0.03,0.1,0.03, mat.koyuCelik, 0.02,0.92,0);                                                                // indirme mandalı
  }
  if(o.yuklu){ var y=yukluPalet(0.9,0xd4ad80); y.rotation.y=PI/2; y.position.set(0.68,0.005,0); g.add(y); }
  if(o.kisi){ var k=insan({kol:0.6,dirsek:0.5,yelek:0xff7a1a,rol:'cirak'}); k.position.set(-0.86,0,0); k.bacak[0].rotation.z=0.25; k.bacak[1].rotation.z=-0.2; g.add(k); }
  return g; }

/* ---- Toplama arabası: 2 kat × 3 koli (3 alt + 3 üst) ---- */
function toplamaKur(o){ var g=new T.Group(), ic=Lm(0x6b4f2e), urun=[0x2f6fb5,0xc0392b,0x2e8b57,0xf2b200,0x8e44ad,0xdfe5ea], ar=new T.Group(); g.add(ar);
  [[-0.66,-0.32],[-0.66,0.32],[0.66,-0.32],[0.66,0.32]].forEach(function(q){ var ust=q[0]<0?1.1:0.98; cubuk(ar,[q[0],0.13,q[1]],[q[0],ust,q[1]],0.03,mat.celik,true);
    teker(ar,0.06,0.035,q[0]+0.03,q[1],mat.gri); kutu(ar, 0.07,0.03,0.07, mat.koyuCelik, q[0],0.135,q[1]); });
  [0.3,0.9].forEach(function(y,k){ yk(ar, 1.36,0.03,0.68, 0.01, mat.gri, 0,y,0); [0.33,-0.33].forEach(function(z){ cubuk(ar,[-0.66,y+0.07,z],[0.66,y+0.07,z],0.02,mat.celik,true); });
    cubuk(ar,[0.66,y+0.07,-0.32],[0.66,y+0.07,0.32],0.02,mat.celik,true);
    [-0.44,0,0.44].forEach(function(x,n){ kutu(ar, 0.4,0.4,0.6, mat.tekKoli, x,y+0.215,0); kutu(ar, 0.37,0.01,0.57, ic, x,y+0.417,0);                                 // 60×40×40 açık koli
      kutu(ar, 0.015,0.11,0.6, mat.tekKoli, x-0.215,y+0.455,0).rotation.z=0.45; kutu(ar, 0.015,0.11,0.6, mat.tekKoli, x+0.215,y+0.455,0).rotation.z=-0.45;
      kutu(ar, 0.22,0.07,0.34, Lm(urun[k*3+n]), x+0.02,y+0.39,0.02); }); });
  cubuk(ar,[-0.66,1.1,-0.32],[-0.8,1.1,-0.32],0.03,mat.celik,true); cubuk(ar,[-0.66,1.1,0.32],[-0.8,1.1,0.32],0.03,mat.celik,true); cubuk(ar,[-0.8,1.1,-0.34],[-0.8,1.1,0.34],0.035,mat.plastik,true);   // itme kolu
  kutu(ar, 0.02,0.28,0.2, mat.beyaz, -0.67,1.32,0).rotation.z=-0.2;                                                    // toplama listesi panosu
  yk(ar, 0.03,0.16,0.075, 0.012, mat.plastik, -0.74,1.22,0.16).rotation.z=-0.4; kutu(ar, 0.004,0.085,0.055, new T.MeshBasicMaterial({color:0x9fe8ff}), -0.722,1.228,0.16).rotation.z=-0.4;   // kola takılı el terminali
  if(o.kisi){ ar.position.x=0.5; var k=insan({kol:0.6,dirsek:0.55,rol:'toplayici'}); k.position.x=-0.72; g.add(k); g.kisi=k; }
  return g; }

/* ---- Hat paketleri: koli akışı ortak hız ve aralıkla çalışır; uç uca konunca kesintisiz görünür (o.faz = hattın başından uzaklık) ---- */
var AKIS={v:0.75, d:1.75}, HAT_Y=0.78, HAT_W=0.62;
function koliHavuzu(g,n){ var a=[]; for(var i=0;i<n;i++){ var m=ekleM(g,birimKutu,mat.tekKoli); m.visible=false; a.push(m); } return a; }
function akis(t,faz,boy,fn){ var b=((AKIS.v*t-faz)%AKIS.d+AKIS.d)%AKIS.d, i=0; for(var x=b; x<boy; x+=AKIS.d, i++) fn(x, Math.round((x+faz-AKIS.v*t)/AKIS.d), i); return i; }
function koliKoy(m,k,x,y,z){ var w=0.6, h=0.4, d=0.4; m.visible=true; m.scale.set(w,h,d); m.position.set(x,y+h/2,z); m.rotation.set(0,0,0); return h; }
function hatAyak(g,x,w){ [-1,1].forEach(function(s){ kutu(g, 0.05,HAT_Y-0.12,0.05, mat.gri, x,(HAT_Y-0.12)/2+0.02,s*(w/2-0.03)); kutu(g, 0.12,0.02,0.1, mat.koyuCelik, x,0.01,s*(w/2-0.03)); }); kutu(g, 0.035,0.035,w-0.06, mat.gri, x,0.22,0); }
function hatYan(g,x1,x2,w){ [-1,1].forEach(function(s){ kutu(g, x2-x1,0.13,0.035, mat.celik, (x1+x2)/2,HAT_Y-0.03,s*(w/2+0.018)); kutu(g, x2-x1,0.03,0.05, mat.celik, (x1+x2)/2,HAT_Y+0.045,s*(w/2+0.025)); });
  var n=Math.max(2,Math.round((x2-x1)/1.6)+1); for(var i=0;i<n;i++) hatAyak(g, x1+0.2+i*(x2-x1-0.4)/(n-1), w); }
function rulolar(g,x1,x2){ var geo=new T.CylinderGeometry(0.03,0.03,HAT_W,10); geo.rotateX(PI/2); var l=[]; for(var x=x1+0.06;x<x2;x+=0.11) l.push([x,HAT_Y-0.03,0]); toplu(g,geo,mat.celik,l,false); }
function isikKulesi(g,x,y,z){ sil(g,0.02,0.3,mat.koyuCelik,x,y+0.15,z); [mat.kirmiziIsik,mat.uyari,mat.yesilIsik].forEach(function(m,i){ sil(g,0.04,0.07,m,x,y+0.5-i*0.08,z); }); }

function konveyorKur(o){ var boy=o.boy||7, g=new T.Group(), ic=new T.Group(); ic.position.x=-boy/2; g.add(ic);
  kutu(ic, boy,0.035,HAT_W, mat.bant, boy/2,HAT_Y-0.018,0).castShadow=false; hatYan(ic,0,boy,HAT_W);
  [0,boy].forEach(function(x){ sil(ic,0.06,HAT_W,mat.celik,x,HAT_Y-0.06,0,'z'); });
  yk(ic, 0.34,0.24,0.24, 0.04, boya(0xe2531b), boy-0.5,HAT_Y-0.32,-(HAT_W/2+0.18)); sil(ic,0.09,0.2,mat.koyuCelik,boy-0.5,HAT_Y-0.32,-(HAT_W/2+0.4),'z');     // redüktörlü motor
  for(var x=1.2;x<boy;x+=2.4){ kutu(ic, 0.05,0.07,0.04, mat.plastik, x,HAT_Y+0.1,HAT_W/2+0.05); kutu(ic, 0.05,0.07,0.04, mat.plastik, x,HAT_Y+0.1,-(HAT_W/2+0.05)); }   // fotosel
  if(o.kisi){ var op=insan({kol:0.75,dirsek:0.6,yelek:0xff7a1a,koli:true,rol:'paketci'}); op.position.set(0.5,0,-0.85); op.rotation.y=-PI/2; ic.add(op); }
  var havuz=koliHavuzu(ic, Math.ceil(boy/AKIS.d)+1);
  g.guncelle=function(t){ havuz.forEach(function(m){ m.visible=false; }); akis(t,o.faz||0,boy,function(x,k,i){ koliKoy(havuz[i],k,x,HAT_Y,0); }); };
  return g; }

function desiKur(o){ var boy=3.4, g=new T.Group(), ic=new T.Group(); ic.position.x=-boy/2; g.add(ic);
  rulolar(ic,0,1.0); rulolar(ic,2.3,boy); hatYan(ic,0,1.0,HAT_W); hatYan(ic,2.3,boy,HAT_W);
  kutu(ic, 1.3,0.035,HAT_W, S(0x2b3a4a,0.8,0), 1.65,HAT_Y-0.018,0); yk(ic, 1.3,0.4,HAT_W+0.1, 0.03, boya(0x3f6fa8), 1.65,HAT_Y-0.26,0); yk(ic, 1.1,0.3,HAT_W-0.1, 0.02, mat.dokum, 1.65,0.17,0);   // tartı bandı
  [[1.2,-0.62],[1.2,0.62],[2.1,-0.62],[2.1,0.62]].forEach(function(q){ kutu(ic, 0.07,2.25,0.07, mat.beyaz, q[0],1.125,q[1]); kutu(ic, 0.16,0.015,0.16, mat.koyuCelik, q[0],0.008,q[1]); });
  kutu(ic, 0.97,0.07,0.07, mat.beyaz, 1.65,2.25,-0.62); kutu(ic, 0.97,0.07,0.07, mat.beyaz, 1.65,2.25,0.62); kutu(ic, 0.07,0.07,1.31, mat.beyaz, 1.2,2.25,0); kutu(ic, 0.07,0.07,1.31, mat.beyaz, 2.1,2.25,0); kutu(ic, 0.07,0.07,1.31, mat.beyaz, 1.65,2.25,0);
  yk(ic, 0.26,0.16,0.26, 0.03, mat.plastik, 1.65,2.14,0); sil(ic,0.05,0.03,S(0x224466,0.1,0.2),1.65,2.05,0);        // üst hacim sensörü
  [-0.58,0.58].forEach(function(z){ yk(ic, 0.14,0.2,0.09, 0.02, mat.plastik, 1.65,1.25,z); kutu(ic, 0.9,0.05,0.05, mat.beyaz, 1.65,1.25,z*1.07); });   // yan barkod okuyucular
  var lz=new T.Mesh(new T.BoxGeometry(0.02,0.004,HAT_W), mat.kirmiziIsik); lz.position.set(1.65,HAT_Y+0.004,0); ic.add(lz);
  isikKulesi(ic,2.1,2.28,0.62);
  kutu(ic, 0.06,1.45,0.06, mat.plastik, 2.45,0.725,0.9); yk(ic, 0.64,0.44,0.05, 0.02, mat.plastik, 2.45,1.62,0.9);
  var c2=document.createElement('canvas'); c2.width=256; c2.height=164; var cx=c2.getContext('2d'), et=new T.CanvasTexture(c2); et.encoding=T.sRGBEncoding;
  var ekran=new T.Mesh(new T.PlaneGeometry(0.58,0.38), new T.MeshBasicMaterial({map:et})); ekran.position.set(2.45,1.62,0.93); ic.add(ekran);
  var son=null; function yaz(k){ if(k===son) return; son=k; var w=60, h=40, d=40, desi=w*h*d/3000, kg=4+hash(k+7)*14;
    cx.fillStyle='#0c1a14'; cx.fillRect(0,0,256,164); cx.fillStyle='#7dffb0'; cx.font='bold 22px system-ui,Arial'; cx.fillText(__('DESİ İSTASYONU'),14,30); cx.font='20px system-ui,Arial'; cx.fillText(w+' × '+d+' × '+h+' cm',14,66);
    cx.font='bold 40px system-ui,Arial'; cx.fillText(__('{0} desi', [ondalik(desi)]),14,112); cx.font='22px system-ui,Arial'; cx.fillText(__('Tartı:')+' '+ondalik(kg)+' kg',14,146); et.needsUpdate=true; }
  yaz(0); var havuz=koliHavuzu(ic,3);
  g.guncelle=function(t){ havuz.forEach(function(m){ m.visible=false; }); akis(t,o.faz||0,boy,function(x,k,i){ koliKoy(havuz[i],k,x,HAT_Y,0); if(x>1.3&&x<2.6) yaz(k); }); };
  return g; }

function sutKur(c, Y0, run, drop, etiket, n){ var L=Math.hypot(run,drop), a=Math.atan2(drop,run), ym=Y0-0.03-drop/2, alt=Y0-drop-0.03;
  kutu(c, 0.9,0.025,L, mat.celik, 0,ym,run/2).rotation.x=a; [-0.45,0.45].forEach(function(x){ kutu(c, 0.025,0.16,L, mat.beyaz, x,ym+0.08,run/2).rotation.x=a; });
  [-0.42,0.42].forEach(function(x){ kutu(c, 0.04,alt,0.04, mat.gri, x,alt/2,run-0.05); if(drop>1) kutu(c, 0.04,ym-0.05,0.04, mat.gri, x,(ym-0.05)/2,run/2); });
  var kz=run+0.5, kf=modelKopya('roll-cage-trolley'); if(kf){ kf.position.set(0,0,kz); c.add(kf); } else {
  yk(c, 0.8,0.04,0.72, 0.01, mat.gri, 0,0.16,kz);                                                      // kafesli sevk arabası
  [[-0.4,-0.36],[0.4,-0.36],[-0.4,0.36],[0.4,0.36]].forEach(function(q){ cubuk(c,[q[0],0.16,kz+q[1]],[q[0],1.46,kz+q[1]],0.028,mat.celik,true); teker(c,0.05,0.035,q[0],kz+q[1],mat.gri); });
  for(var y=0.42;y<1.47;y+=0.26){ cubuk(c,[-0.4,y,kz+0.36],[0.4,y,kz+0.36],0.014,mat.celik,true); cubuk(c,[-0.4,y,kz-0.36],[-0.4,y,kz+0.36],0.014,mat.celik,true); cubuk(c,[0.4,y,kz-0.36],[0.4,y,kz+0.36],0.014,mat.celik,true); }
  for(var xx=-0.2;xx<=0.21;xx+=0.2) cubuk(c,[xx,0.18,kz+0.36],[xx,1.46,kz+0.36],0.012,mat.celik,true);
  }
  for(var k=0;k<2+n%3;k++) kutu(c, 0.39,0.4,0.6, mat.tekKoli, (k%2?0.2:-0.2),0.38+Math.floor(k/2)*0.4,kz);
  kutu(c, 0.04,1.9,0.04, mat.plastik, 0.52,0.95,run);
  tabela(c,etiket,'#14171b','#f5b301',0.6,0.3,0.52,2.0,run+0.03,0); }
function sorterBoy(o){ var ns=o.sut||4; return o.kat===2 ? 3.4+1.6+ns*2.4+0.6 : 1.6+ns*2.4; }
/* Sorter: göz (şut) sayısı ayarlı; çift katta üst kat beslemesi yükselen bantla yukarıdan yapılır, iki katın şutları da zemine iner */
function sorterKur(o){ var ns=o.sut||4, kat=o.kat===2?2:1, x0=kat===2?3.4:0, boy=sorterBoy(o), Y=HAT_Y, Y2=Y+1.55, g=new T.Group(), ic=new T.Group(); ic.position.x=-boy/2; g.add(ic);
  var alt=[], ust=[], egim=Math.atan2(Y2-Y,3.4); for(var i=0;i<ns;i++){ alt.push(x0+1.6+i*2.4); ust.push(x0+2.8+i*2.4); }
  function yatak(xa,xb,y,sutlar){ var l=xb-xa, xm=(xa+xb)/2, lam=[], pab=[]; yk(ic, l,0.3,0.86, 0.03, mat.dokum, xm,y-0.19,0);
    for(var x=xa+0.07;x<xb-0.05;x+=0.14) lam.push([x,y-0.03,0]); toplu(ic,new T.BoxGeometry(0.115,0.02,0.76),S(0xb9c0c7,0.5,0.5),lam,false);                      // lameller
    sutlar.forEach(function(cx){ for(var j=0;j<5;j++) pab.push([cx-0.7+j*0.14,y-0.005,-0.3+j*0.14]); }); toplu(ic,new T.BoxGeometry(0.1,0.035,0.07),mat.plastik,pab,false);   // saptırma pabuçları
    yk(ic, l,0.24,0.05, 0.02, mat.beyaz, xm,y+0.02,-0.45); kutu(ic, l,0.05,0.055, boya(0xe2531b), xm,y+0.02,-0.452); kutu(ic, l,0.08,0.05, mat.beyaz, xm,y-0.1,0.45); }
  yatak(0,boy,Y,alt); for(var x=0.4;x<boy;x+=1.7) hatAyak(ic,x,0.86);
  if(kat===2){ yatak(x0,boy,Y2,ust);
    var dx=[x0+0.15,boy-0.15]; alt.forEach(function(cx){ dx.push(cx+0.6); }); dx.forEach(function(x){ [-0.52,0.52].forEach(function(z){ kutu(ic, 0.08,Y2-0.34,0.08, mat.gri, x,(Y2-0.34)/2,z); kutu(ic, 0.2,0.015,0.2, mat.koyuCelik, x,0.008,z); }); });
    var Lb=Math.hypot(3.4,Y2-Y); kutu(ic, Lb,0.04,HAT_W, mat.bant, 1.7,(Y+Y2)/2-0.02,0).rotation.z=egim;                                                         // üst kata yükselen besleme bandı
    [-1,1].forEach(function(s){ kutu(ic, Lb,0.13,0.035, mat.celik, 1.7,(Y+Y2)/2-0.03,s*(HAT_W/2+0.018)).rotation.z=egim; }); kutu(ic, 0.05,(Y+Y2)/2-0.1,0.05, mat.gri, 1.7,((Y+Y2)/2-0.1)/2,0.5); kutu(ic, 0.05,(Y+Y2)/2-0.1,0.05, mat.gri, 1.7,((Y+Y2)/2-0.1)/2,-0.5); }
  yk(ic, 0.6,1.8,0.4, 0.03, mat.beyaz, 0.5,0.9,-1.0); kutu(ic, 0.02,0.3,0.26, new T.MeshBasicMaterial({color:0x9fe8ff}), 0.5,1.35,-0.795).rotation.y=PI/2; isikKulesi(ic,0.5,1.8,-1.0);   // kumanda panosu
  yk(ic, 0.6,0.5,0.5, 0.04, boya(0xc62828), boy+0.4,0.3,0); kutu(ic, 0.5,0.02,0.4, mat.plastik, boy+0.4,0.555,0);                                                // ret kasası
  [x0+0.9,boy-0.9].forEach(function(x){ kutu(ic, 0.08,1.0,0.08, boya(0xf2b200), x,0.5,0.78); sil(ic,0.04,0.04,mat.kirmiziIsik,x,1.02,0.78); });                  // acil stop direkleri
  alt.forEach(function(cx,n){ var c=new T.Group(); c.position.set(cx,0,0.45); ic.add(c); sutKur(c,Y,1.9,0.36,(kat===2?'A':'S')+(n+1),n); });
  if(kat===2) ust.forEach(function(cx,n){ var c=new T.Group(); c.position.set(cx,0,0.45); ic.add(c); sutKur(c,Y2,2.6,Y2-0.42,__('Ü{0}', [n+1]),n+1); });
  var havuz=koliHavuzu(ic, Math.ceil((boy+3)/AKIS.d)+1), nd=ns*kat;
  g.guncelle=function(t){ havuz.forEach(function(m){ m.visible=false; }); akis(t,o.faz||0,boy+3,function(x,k,i){ var m=havuz[i], hd=((k%nd)+nd)%nd, up=kat===2&&hd%2===1, ci=kat===2?Math.floor(hd/2):hd, cx=up?ust[ci]:alt[ci];
    if(x<cx){ if(!up) koliKoy(m,k,x,Y,0); else if(x<x0){ koliKoy(m,k,x,Y+(Y2-Y)*x/x0,0); m.rotation.z=egim; } else koliKoy(m,k,x,Y2,0); return; }
    var run=up?2.6:1.9, drop=up?Y2-0.42:0.36, q=(x-cx)/(up?2.2:1.6); if(q>1) return; var z=q*(run+0.4); koliKoy(m,k,cx,(up?Y2:Y)-Math.max(0,Math.min(1,(z-0.45)/run))*drop,z); m.rotation.x=z>0.5?Math.atan2(drop,run):0; }); };
  return g; }

/* ---- Dönemeç: 90° bant kavisi (sola ya da sağa). Başlangıç noktası giriş ucudur. ---- */
var DON_R=1.0;
function donemecKur(o){ var yon=o.yon===-1?-1:1, R=DON_R, W=HAT_W, g=new T.Group(), N=10, P=[], I=[], i;
  function nk(a,rho){ return [rho*Math.sin(a), -yon*R+yon*rho*Math.cos(a)]; }
  for(i=0;i<=N;i++){ var a=i/N*PI/2, p1=nk(a,R-W/2), p2=nk(a,R+W/2); P.push(p1[0],HAT_Y,p1[1], p2[0],HAT_Y,p2[1]); if(i<N){ var b=i*2; I.push(b,b+1,b+2,b+1,b+3,b+2); } }
  var geo=new T.BufferGeometry(); geo.setAttribute('position',new T.Float32BufferAttribute(P,3)); geo.setIndex(I); geo.computeVertexNormals();
  var bm=new T.Mesh(geo, S(0x1b1c1e,0.85,0,{side:T.DoubleSide})); bm.receiveShadow=true; g.add(bm);
  [R-W/2-0.02, R+W/2+0.02].forEach(function(rho){ for(i=0;i<N;i++){ var q1=nk(i/N*PI/2,rho), q2=nk((i+1)/N*PI/2,rho); cubuk(g,[q1[0],HAT_Y+0.045,q1[1]],[q2[0],HAT_Y+0.045,q2[1]],0.045,mat.celik); cubuk(g,[q1[0],HAT_Y-0.05,q1[1]],[q2[0],HAT_Y-0.05,q2[1]],0.07,mat.celik); } });
  [0.2,PI/4,PI/2-0.2].forEach(function(a){ [R-W/2+0.03,R+W/2-0.03].forEach(function(rho){ var q=nk(a,rho); kutu(g, 0.05,HAT_Y-0.12,0.05, mat.gri, q[0],(HAT_Y-0.12)/2+0.02,q[1]); }); });
  var havuz=koliHavuzu(g,2);
  g.guncelle=function(t){ havuz.forEach(function(m){ m.visible=false; }); akis(t,o.faz||0,PI*R/2,function(s,k,i){ var a=s/R, q=nk(a,R); koliKoy(havuz[i],k,q[0],HAT_Y,q[1]); havuz[i].rotation.y=yon*a; }); };
  return g; }

/* ---- Öbek toplama arabası: tekil ürünler karışık toplanır, sorter beslemesine götürülür ---- */
function obekKur(o){ var g=new T.Group(), ar=new T.Group(), r=rastgele(o.tohum||7), mavi=boya(0x2f6fb5), renk=[0xc0392b,0x2e8b57,0xf2b200,0x8e44ad,0xdfe5ea,0xe67e22,0x16a085,0x34495e]; g.add(ar);
  yk(ar, 1.12,0.05,0.68, 0.02, mat.koyuCelik, 0,0.2,0); [[-0.45,-0.27],[-0.45,0.27],[0.45,-0.27],[0.45,0.27]].forEach(function(q){ teker(ar,0.07,0.04,q[0],q[1],mat.gri); kutu(ar, 0.08,0.04,0.08, mat.koyuCelik, q[0],0.16,q[1]); });
  kutu(ar, 1.06,0.03,0.62, mavi, 0,0.245,0); [-0.31,0.31].forEach(function(z){ kutu(ar, 1.08,0.62,0.025, mavi, 0,0.55,z); kutu(ar, 1.12,0.04,0.05, mavi, 0,0.87,z); });
  [-0.53,0.53].forEach(function(x){ kutu(ar, 0.025,0.62,0.62, mavi, x,0.55,0); kutu(ar, 0.05,0.04,0.66, mavi, x,0.87,0); });
  for(var i=0;i<38;i++){ var w=0.1+r()*0.12, h=0.04+r()*0.08, d=0.1+r()*0.14, x=(r()-.5)*0.84, z=(r()-.5)*0.44, y=0.3+r()*0.5+(Math.abs(x)<0.3?r()*0.1:0);
    var m=kutu(ar, w,h,d, Lm(renk[(r()*renk.length)|0]), x,y,z); m.rotation.set(r()*0.8-0.4,r()*3,r()*0.8-0.4); }
  cubuk(ar,[-0.55,0.25,-0.3],[-0.66,1.06,-0.3],0.03,mat.celik,true); cubuk(ar,[-0.55,0.25,0.3],[-0.66,1.06,0.3],0.03,mat.celik,true); cubuk(ar,[-0.66,1.06,-0.32],[-0.66,1.06,0.32],0.035,mat.plastik,true);
  if(o.kisi){ ar.position.x=0.5; var k=insan({kol:0.6,dirsek:0.55,rol:'toplayici'}); k.position.x=-0.58; g.add(k); g.kisi=k; }
  return g; }

/* ---- Toplayıcı: el terminaliyle adres okutur, koliden ürün alır, ürünü okutur, arabaya koyar ---- */
function elTerminali(on){ var t=new T.Group(); t.position.set(0.025,-0.3,0); yk(t, 0.03,0.17,0.075, 0.012, mat.plastik, 0,-0.02,0); kutu(t, 0.004,0.09,0.058, new T.MeshBasicMaterial({color:0x9fe8ff}), 0.017,0,0);
  var geo=new T.BoxGeometry(0.004,1,0.1); geo.translate(0,-0.5,0); var isin=new T.Mesh(geo, new T.MeshBasicMaterial({color:0xff2a2a,transparent:true,opacity:0.5,depthWrite:false})); isin.position.y=-0.1; isin.visible=false; t.add(isin); on.add(t); return isin; }
function toplayiciKur(o){ var g=new T.Group(), k=insan({yelek:0xff7a1a,kask:0xf2b200,rol:'toplayici'}), isin=elTerminali(k.on[0]); g.add(k);
  var urun=kutu(k.on[1], 0.11,0.05,0.12, Lm(0x2f6fb5), 0.03,-0.33,0); urun.visible=false;
  var cv=document.createElement('canvas'); cv.width=256; cv.height=96; var c=cv.getContext('2d'), tx=new T.CanvasTexture(cv); tx.encoding=T.sRGBEncoding;
  var sp=new T.Sprite(new T.SpriteMaterial({map:tx})); sp.scale.set(1.2,0.45,1); sp.position.y=2.35; g.add(sp);                                                   // el terminali ekranı (balon)
  var adim=-1, MET=[[__('ADRES OKUT'),o.adres||'A01-001-01'],[__('KOLİDEN AL'),__('2 adet')],[__('ÜRÜN OKUT'),'2 / 2  ✓'],[__('ARABAYA KOY'),'Koli 3']];
  function yaz(i){ if(i===adim) return; adim=i; c.clearRect(0,0,256,96); c.fillStyle='#0c1a14'; c.fillRect(2,2,252,92); c.strokeStyle='#7dffb0'; c.lineWidth=3; c.strokeRect(3.5,3.5,249,89);
    c.fillStyle='#7dffb0'; c.font='bold 20px system-ui,Arial'; c.fillText((i+1)+'/4  '+MET[i][0],14,32); c.fillStyle='#fff'; c.font='bold 32px ui-monospace,Menlo,Consolas,monospace'; c.fillText(MET[i][1],14,74); tx.needsUpdate=true; }
  var donus=o.araba==null?-2.2:o.araba;
  g.guncelle=function(t){ var p=((t+(o.gecikme||0))%10)/10;
    k.kol[0].rotation.z=ara(p,[[0,0.1],[0.04,0.85],[0.2,0.85],[0.26,0.3],[0.46,0.3],[0.5,0.55],[0.64,0.55],[0.7,0.1],[1,0.1]]);
    k.on[0].rotation.z=ara(p,[[0,0.3],[0.04,0.9],[0.46,0.9],[0.5,1.0],[0.64,1.0],[0.7,0.5],[1,0.3]]);
    k.kol[1].rotation.z=ara(p,[[0,0.06],[0.22,0.06],[0.32,1.25],[0.38,1.25],[0.46,0.5],[0.64,0.5],[0.76,0.9],[0.86,0.9],[0.94,0.06],[1,0.06]]);
    k.on[1].rotation.z=ara(p,[[0,0.25],[0.22,0.25],[0.32,0.15],[0.38,0.15],[0.46,1.2],[0.64,1.2],[0.76,0.25],[1,0.25]]);
    k.rotation.z=-ara(p,[[0,0],[0.24,0],[0.32,0.25],[0.38,0.25],[0.45,0],[1,0]]);                                    // rafa doğru eğilme
    k.rotation.y=ara(p,[[0,0],[0.66,0],[0.76,donus],[0.88,donus],[0.97,0],[1,0]]);                                   // arabaya dönme
    var okut=(p>0.06&&p<0.2)||(p>0.52&&p<0.64); isin.visible=okut&&((t*5)%1<0.75); isin.scale.y=p<0.3?0.75:0.28;
    urun.visible=p>0.36&&p<0.84; yaz(p<0.22?0:p<0.46?1:p<0.66?2:p<0.9?3:0); };
  g.guncelle(0); return g; }

/* ---- Paketleme istasyonu: sorter yoksa desi öncesi; personel koliyi bantlayıp hatta verir (hat parçası) ---- */
function paketlemeKur(o){ var boy=2.6, g=new T.Group(), ic=new T.Group(), tz=-(HAT_W/2+0.5), xm=boy/2, kraft=Lm(0xc79a66); ic.position.x=-boy/2; g.add(ic);
  rulolar(ic,0,boy); hatYan(ic,0,boy,HAT_W);
  var tezgah=modelKopya('packing-bench'); if(tezgah){ tezgah.rotation.y=PI; tezgah.position.set(xm,0,tz); ic.add(tezgah); } else {
  yk(ic, 1.7,0.04,0.75, 0.01, Lm(0xcfb48a), xm,0.86,tz); [[-0.78,-0.32],[-0.78,0.32],[0.78,-0.32],[0.78,0.32]].forEach(function(q){ kutu(ic, 0.05,0.84,0.05, mat.koyuCelik, xm+q[0],0.42,tz+q[1]); });
  }
  kutu(ic, 1.6,0.03,0.65, mat.gri, xm,0.3,tz); kutu(ic, 0.9,0.2,0.55, kraft, xm-0.3,0.42,tz); kutu(ic, 0.5,0.14,0.5, kraft, xm+0.5,0.39,tz);          // alt rafta düz koli desteleri
  kutu(ic, 0.6,0.4,0.4, mat.tekKoli, xm,1.08,tz+0.05);                                                                                          // bantlanan koli
  sil(ic,0.055,0.05,Lm(0x9a6a2c),xm+0.45,0.93,tz+0.2,'x'); sil(ic,0.055,0.05,Lm(0x9a6a2c),xm+0.52,0.905,tz-0.1);                                   // yedek bant ruloları
  if(!tezgah){
  cubuk(ic,[xm+0.8,0.88,tz-0.25],[xm+0.8,1.32,tz-0.25],0.03,mat.koyuCelik,true); cubuk(ic,[xm+0.8,0.88,tz+0.25],[xm+0.8,1.32,tz+0.25],0.03,mat.koyuCelik,true); sil(ic,0.13,0.46,kraft,xm+0.8,1.32,tz,'z');   // dolgu kâğıdı rulosu
  }
  yk(ic, 0.22,0.15,0.22, 0.02, mat.plastik, xm-0.62,0.955,tz-0.18); kutu(ic, 0.1,0.002,0.08, mat.beyaz, xm-0.62,0.9,tz+0.0);                       // etiket yazıcı
  cubuk(ic,[xm-0.7,0.88,tz+0.3],[xm-0.7,1.3,tz+0.3],0.03,mat.koyuCelik,true); yk(ic, 0.42,0.28,0.03, 0.015, mat.plastik, xm-0.7,1.4,tz+0.3); kutu(ic, 0.38,0.24,0.004, new T.MeshBasicMaterial({color:0x9fd8ff}), xm-0.7,1.4,tz+0.283);   // ekran
  yk(ic, 0.4,0.5,0.4, 0.04, mat.plastik, xm+1.15,0.25,tz);                                                                                         // atık kutusu
  var k=null; if(o.kisi!==false){ k=insan({kol:0.7,dirsek:0.7,yelek:0xff7a1a,rol:'paketci'}); k.position.set(xm,0,tz-0.72); k.rotation.y=-PI/2; ic.add(k);
    yk(k.on[1], 0.05,0.12,0.04, 0.012, boya(0xc62828), 0.04,-0.3,0); sil(k.on[1],0.05,0.05,Lm(0x9a6a2c),0.07,-0.36,0,'z'); }                       // el tipi bant makinesi
  var havuz=koliHavuzu(ic,3);
  g.guncelle=function(t){ havuz.forEach(function(m){ m.visible=false; }); akis(t,o.faz||0,boy,function(x,kk,i){ koliKoy(havuz[i],kk,x,HAT_Y,0); });
    if(k){ var q=Math.sin(t*2.4); k.kol[1].rotation.z=0.72+0.12*q; k.on[1].rotation.z=0.75-0.25*q; k.kol[1].rotation.x=0.18*q; } };
  return g; }

/* ---- Operasyon masası ---- */
function masaKur(o){ var g=new T.Group();
  yk(g, 1.6,0.04,0.8, 0.01, Lm(0xcfb48a), 0,0.74,0); [[-0.74,-0.34],[-0.74,0.34],[0.74,-0.34],[0.74,0.34]].forEach(function(q){ kutu(g, 0.05,0.72,0.05, mat.koyuCelik, q[0],0.36,q[1]); }); kutu(g, 0.02,0.35,1.44, mat.gri, 0.72,0.5,0);
  sil(g,0.1,0.015,mat.plastik,0.3,0.768,0.0); kutu(g, 0.03,0.2,0.05, mat.plastik, 0.31,0.87,0); yk(g, 0.03,0.34,0.58, 0.012, mat.plastik, 0.28,1.1,0); kutu(g, 0.004,0.3,0.54, new T.MeshBasicMaterial({color:0x9fd8ff}), 0.263,1.1,0);   // monitör
  kutu(g, 0.14,0.02,0.42, mat.plastik, -0.18,0.77,0); yk(g, 0.1,0.03,0.06, 0.012, mat.plastik, -0.18,0.775,0.32);                                  // klavye, fare
  kutu(g, 0.3,0.012,0.22, mat.beyaz, 0.1,0.766,-0.3).rotation.y=0.2; kutu(g, 0.3,0.02,0.22, mat.beyaz, -0.3,0.77,-0.28);                            // evrak
  yk(g, 0.22,0.14,0.2, 0.02, mat.plastik, 0.45,0.83,0.27); yk(g, 0.16,0.06,0.2, 0.015, mat.plastik, 0.1,0.79,0.3);                                  // etiket yazıcı, telefon
  var sx=-0.82; yk(g, 0.46,0.07,0.46, 0.03, mat.plastik, sx,0.47,0); var ar=yk(g, 0.07,0.5,0.42, 0.03, mat.plastik, sx-0.23,0.8,0); ar.rotation.z=0.08; sil(g,0.03,0.32,mat.celik,sx,0.28,0);
  for(var i=0;i<5;i++){ var a=i/5*PI*2; cubuk(g,[sx,0.1,0],[sx+0.28*Math.cos(a),0.06,0.28*Math.sin(a)],0.035,mat.koyuCelik); kure(g,0.035,mat.plastik,sx+0.28*Math.cos(a),0.035,0.28*Math.sin(a)); }
  if(o.kisi){ var k=insan({otur:true,baldir:0.42,kol:0.5,dirsek:0.95,sivil:true}); k.position.set(sx-0.02,0.5,0); g.add(k); }
  return g; }

/* ---- Ofis: alt paneli dolu, üstü camlı bölme; içinde masalar ---- */
function ofisKur(o){ var en=o.en||5, boy=o.boy||4, g=new T.Group(), cam=S(0x9fd0e6,0.1,0,{transparent:true,opacity:0.28,depthWrite:false,side:T.DoubleSide}), hx=en/2, hz=boy/2;
  var zem=new T.Mesh(new T.PlaneGeometry(en,boy), Lm(0x6f7f8f,{polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2})); zem.rotation.x=-PI/2; zem.position.y=0.007; zem.receiveShadow=true; g.add(zem);
  function duvar(x1,z1,x2,z2){ var l=Math.hypot(x2-x1,z2-z1), a=Math.atan2(-(z2-z1),x2-x1), d=new T.Group(); d.position.set((x1+x2)/2,0,(z1+z2)/2); d.rotation.y=a; g.add(d);
    kutu(d, l,1.0,0.06, mat.beyaz, 0,0.5,0); kutu(d, l,1.4,0.02, cam, 0,1.7,0).castShadow=false; kutu(d, l,0.06,0.07, mat.celik, 0,2.43,0); kutu(d, l,0.04,0.07, mat.celik, 0,1.02,0);
    var n=Math.max(1,Math.round(l/1.25)); for(var i=0;i<=n;i++) kutu(d, 0.06,2.46,0.07, mat.celik, -l/2+i*l/n,1.23,0); }
  duvar(-hx,-hz,hx,-hz); duvar(-hx,-hz,-hx,hz); duvar(hx,-hz,hx,hz); duvar(-hx+1.0,hz,hx,hz);                                                       // ön yüzde 1 m kapı boşluğu
  kutu(g, 0.06,2.46,0.07, mat.celik, -hx,1.23,hz); var kp=new T.Group(); kp.position.set(-hx+0.03,0,hz); kp.rotation.y=-1.0; g.add(kp); kutu(kp, 0.94,2.1,0.03, cam, 0.47,1.05,0).castShadow=false; kutu(kp, 0.94,0.06,0.04, mat.celik, 0.47,2.1,0); kutu(kp, 0.04,0.14,0.06, mat.celik, 0.85,1.05,0);   // açık kapı
  tabela(g,__('OFİS'),'#14171b','#f5b301',1.2,0.6,-hx+0.5,2.8,hz+0.05,0);
  var n=Math.max(1,Math.floor((en-0.6)/2.2)); for(var i=0;i<n;i++){ var m=masaKur({kisi:o.kisi!==false&&i%2===0}); m.rotation.y=PI/2; m.position.set(-hx+1.3+i*(en-1.6)/Math.max(1,n-1||1)*(n>1?1:0)+(n===1?en/2-1.3:0),0,-hz+1.25); g.add(m); }
  yk(g, 0.9,1.9,0.45, 0.02, mat.gri, hx-0.6,0.95,-hz+0.3); kutu(g, 0.01,1.8,0.01, mat.koyuCelik, hx-0.6,0.95,-hz+0.53);                             // dosya dolabı
  return g; }

/* ---- Tel fens: 2 m yüksek tel örgü panel; boy ayarlı, uç uca ve köşeli eklenebilir ---- */
var telDoku=(function(){ var t=doku(64,64,function(g,w,h){ g.clearRect(0,0,w,h); g.strokeStyle='#aab2ba'; g.lineWidth=3; for(var i=0;i<=4;i++){ g.beginPath(); g.moveTo(i*16,0); g.lineTo(i*16,h); g.moveTo(0,i*16); g.lineTo(w,i*16); g.stroke(); } }); t.wrapS=t.wrapT=T.RepeatWrapping; return t; })();
var telMat=new T.MeshLambertMaterial({map:telDoku,transparent:true,alphaTest:0.35,side:T.DoubleSide});
function telPanel(g,w,h,x,y,z){ var geo=new T.PlaneGeometry(w,h), uv=geo.attributes.uv; for(var i=0;i<uv.count;i++) uv.setXY(i,uv.getX(i)*w/0.2,uv.getY(i)*h/0.2); var m=new T.Mesh(geo,telMat); m.position.set(x,y,z); g.add(m); return m; }
function fensKur(o){ var boy=o.boy||6, g=new T.Group(), ic=new T.Group(), n=Math.max(1,Math.ceil(boy/2)), pw=boy/n, sari=boya(0xf2b200); ic.position.x=-boy/2; g.add(ic);
  for(var i=0;i<=n;i++){ kutu(ic, 0.06,2.1,0.06, sari, i*pw,1.05,0); kutu(ic, 0.18,0.012,0.18, mat.koyuCelik, i*pw,0.006,0); }
  for(i=0;i<n;i++){ var x=i*pw+pw/2;
    if(o.kapi&&i===0){ var kp=new T.Group(); kp.position.set(0.04,0,0); kp.rotation.y=0.9; ic.add(kp); telPanel(kp,pw-0.1,1.9,(pw-0.1)/2,1.05,0); [0.1,2.0].forEach(function(y){ kutu(kp, pw-0.1,0.04,0.04, sari, (pw-0.1)/2,y,0); }); kutu(kp, 0.04,1.94,0.04, sari, pw-0.1,1.05,0); continue; }
    telPanel(ic,pw-0.06,1.9,x,1.05,0); kutu(ic, pw-0.06,0.035,0.035, mat.koyuCelik, x,2.0,0); kutu(ic, pw-0.06,0.035,0.035, mat.koyuCelik, x,0.1,0); }
  g.userData.sinir=new T.Box3(new T.Vector3(-boy/2-0.1,0,-0.25), new T.Vector3(boy/2+0.1,2.15,0.25)); return g; }

/* ---- Sosyal alan: masa-bank, otomat, sebil, dolaplar ---- */
function sosyalKur(o){ var en=o.en||5, boy=4, g=new T.Group(), hx=en/2, hz=boy/2, ahsap=Lm(0xc9a36b);
  var zem=new T.Mesh(new T.PlaneGeometry(en,boy), Lm(0x5f9070,{polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2})); zem.rotation.x=-PI/2; zem.position.y=0.007; zem.receiveShadow=true; g.add(zem);
  var n=Math.max(1,Math.floor(en/2.6)); for(var i=0;i<n;i++){ var x=-hx+en*(i+0.5)/n, z=0.55;
    yk(g, 1.6,0.04,0.7, 0.01, ahsap, x,0.74,z); [-0.55,0.55].forEach(function(s){ yk(g, 1.6,0.04,0.3, 0.01, ahsap, x,0.45,z+s); });
    [-0.65,0.65].forEach(function(dx){ kutu(g, 0.05,0.72,0.05, mat.koyuCelik, x+dx,0.36,z); kutu(g, 0.05,0.05,1.3, mat.koyuCelik, x+dx,0.42,z); });
    if(o.kisi!==false){ var k=insan({otur:true,baldir:0.4,kol:0.55,dirsek:0.9,yelek:i%2?0xd4e017:0xff7a1a,kasksiz:true,rol:i%2?'cirak':'operator'}); k.position.set(x-0.35,0.47,z-0.55); k.rotation.y=-PI/2; g.add(k);
      if(i===0){ var k2=insan({otur:true,baldir:0.4,kol:0.4,dirsek:1.0,kasksiz:true,rol:'toplayici'}); k2.position.set(x+0.3,0.47,z+0.55); k2.rotation.y=PI/2; g.add(k2); } sil(g,0.035,0.09,mat.beyaz,x-0.3,0.805,z-0.12); } }
  yk(g, 0.8,1.85,0.7, 0.03, boya(0x8e1f1f), -hx+0.5,0.925,-hz+0.4); kutu(g, 0.56,1.2,0.01, new T.MeshBasicMaterial({color:0xcfe9ff}), -hx+0.42,1.15,-hz+0.755); kutu(g, 0.14,0.3,0.01, mat.plastik, -hx+0.8,1.1,-hz+0.755);   // otomat
  yk(g, 0.32,1.0,0.32, 0.03, mat.beyaz, -hx+1.35,0.5,-hz+0.3); sil(g,0.13,0.36,S(0x4aa3df,0.15,0,{transparent:true,opacity:0.6}),-hx+1.35,1.18,-hz+0.3);                                                           // sebil
  var dn=Math.max(3,Math.min(8,Math.floor((en-2.4)/0.32))); for(i=0;i<dn;i++){ yk(g, 0.3,1.8,0.45, 0.012, S(0x5d7388,0.5,0.3), hx-0.2-i*0.32,0.9,-hz+0.26); kutu(g, 0.02,0.08,0.01, mat.celik, hx-0.1-i*0.32,1.0,-hz+0.49); kutu(g, 0.16,0.02,0.01, mat.plastik, hx-0.2-i*0.32,1.55,-hz+0.49); }   // soyunma dolapları
  sil(g,0.17,0.5,mat.plastik,hx-0.3,0.25,hz-0.3,null,0.2);                                                                                           // çöp kovası
  sil(g,0.2,0.36,Lm(0xb5651d),-hx+0.35,0.18,hz-0.35,null,0.24); [[0,0.75,0],[0.14,0.6,0.08],[-0.12,0.62,-0.06],[0.02,0.98,0.02]].forEach(function(q){ kure(g,0.2,Lm(0x2e8b57),-hx+0.35+q[0],q[1],hz-0.35+q[2]); });   // saksı
  kutu(g, 0.05,2.2,0.05, mat.plastik, hx-0.1,1.1,hz-0.05); tabela(g,'MOLA','#1f6f43','#ffffff',1.2,0.6,hx-0.7,2.0,hz-0.05,0);
  g.userData.sinir=new T.Box3(new T.Vector3(-hx,0,-hz), new T.Vector3(hx,2.3,hz)); return g; }

/* ---- Bina kolonu: beton kolon, dibinde darbe koruması ---- */
function kolonKur(o){ var g=new T.Group(), H=BINA.h-0.35, hm=modelKopya('steel-building-column'); if(hm){ hm.scale.y=H/9.01; g.add(hm); return g; } kutu(g, 0.4,H,0.4, Lm(0xb9bcc0), 0,H/2,0); kutu(g, 0.48,1.2,0.48, mat.serit, 0,0.6,0); kutu(g, 0.6,0.3,0.6, mat.gri, 0,H-0.15,0);
  yk(g, 0.26,0.36,0.14, 0.03, boya(0xc62828), 0,1.55,0.27); kutu(g, 0.3,0.3,0.004, new T.MeshBasicMaterial({color:0xffffff}), 0,2.0,0.202);                                                                  // yangın söndürücü ve levhası
  return g; }

function insanPaket(o){ if(o.poz==='terminal'){ var k=insan({kol:0.5,dirsek:1.0,yelek:0xff7a1a,kask:0xf2b200,rol:o.rol}); elTerminali(k.on[0]); return k; }
  if(o.poz==='koli') return insan({kol:0.75,dirsek:0.6,koli:true,yelek:0xff7a1a,rol:o.rol}); if(o.poz==='oturan'){ var g=new T.Group(), s=insan({otur:true,baldir:0.42,kol:0.3,dirsek:0.9,rol:o.rol}); s.position.y=0.47; g.add(s); yk(g, 0.44,0.06,0.44, 0.02, mat.plastik, 0.02,0.44,0); sil(g,0.03,0.4,mat.celik,0.02,0.2,0); sil(g,0.22,0.03,mat.koyuCelik,0.02,0.015,0); return g; }
  return insan(o); }

/* ---- Ürün ayrıştırma sorterı: döngülü, taşıyıcılı sorter. Öbek toplanan ürün besleme istasyonundan bantla yukarı çıkar, taşıyıcıya biner,
        kendi gözünde (mağaza/sipariş) şuttan aşağıdaki koliye düşer. Çift katta iki katın şutları da zemindeki koli hattına iner.
        Dolan koli kapanıp sorterın altındaki çıkış bandına itilir; çıkış ucu konveyöre ve desi istasyonuna bağlanır. ---- */
function sorterUrunOlcu(o){ var n=Math.max(4,o.goz||20), ys=Math.ceil(n/2), Ls=1.3+ys*0.66+0.3, xs=-Ls/2+1.0, xe=Ls/2+1.6; return {n:n, ys:ys, Ls:Ls, xs:xs, xe:xe, yol:(xe-xs)+1.35+0.9}; }
function sorterUrunKur(o){ var q=sorterUrunOlcu(o), Ls=q.Ls, R=1.0, kat=o.kat===2?2:1, nb=o.besleme===2?2:1, nk=o.kapama==null?2:o.kapama, YK=[1.75,3.3], g=new T.Group(), P=2*Ls+2*PI*R, V=1.2, i, d;
  function yol(u){ u=((u%P)+P)%P; if(u<Ls) return [-Ls/2+u,-R,0]; u-=Ls; if(u<PI*R){ var a=u/R; return [Ls/2+R*Math.sin(a),-R*Math.cos(a),-a]; } u-=PI*R; if(u<Ls) return [Ls/2-u,R,PI]; u-=Ls; var b=u/R; return [-Ls/2-R*Math.sin(b),R*Math.cos(b),PI-b]; }
  /* gözler: iki düz kenar boyunca, dışa doğru */
  var goz=[]; for(i=0;i<q.ys;i++){ var gx=-Ls/2+1.63+i*0.66; goz.push({x:gx,s:-1,u:gx+Ls/2}); } for(i=0;i<q.ys;i++){ gx=-Ls/2+1.63+i*0.66; goz.push({x:gx,s:1,u:Ls+PI*R+(Ls/2-gx)}); }
  goz=goz.slice(0,q.n).length===q.n&&q.n%2?goz.slice(0,q.n):goz; goz.forEach(function(z,j){ z.kat=kat===2?j%2:0; z.no=j+1; });
  var katGoz=[goz.filter(function(z){ return z.kat===0; }), goz.filter(function(z){ return z.kat===1; })];
  /* pist: tek parça şerit + kenar profilleri + iç dikmeler */
  var hmat=S(0x23272c,0.7,0.2,{side:T.DoubleSide}), tasGeo=new T.BoxGeometry(0.54,0.035,0.56), deste=[];
  for(d=0;d<kat;d++){ var Y=YK[d], Pp=[], Ii=[], M=64, ornek=[];
    for(i=0;i<=M;i++){ var uu=i<=8?Ls*i/8:(i<=32?Ls+PI*R*(i-8)/24:(i<=40?Ls+PI*R+Ls*(i-32)/8:2*Ls+PI*R+PI*R*(i-40)/24)), pp=yol(uu), nx=Math.sin(pp[2]), nz=Math.cos(pp[2]); ornek.push([pp[0],pp[1],nx,nz]);
      Pp.push(pp[0]-nx*0.36,Y-0.03,pp[1]-nz*0.36, pp[0]+nx*0.36,Y-0.03,pp[1]+nz*0.36); if(i<M){ var b0=i*2; Ii.push(b0,b0+1,b0+2,b0+1,b0+3,b0+2); } }
    var pg=new T.BufferGeometry(); pg.setAttribute('position',new T.Float32BufferAttribute(Pp,3)); pg.setIndex(Ii); pg.computeVertexNormals(); var pm=new T.Mesh(pg,hmat); pm.receiveShadow=true; g.add(pm);
    for(i=0;i<M;i++){ [-0.39,0.39].forEach(function(k){ var a1=ornek[i], a2=ornek[i+1]; cubuk(g,[a1[0]+a1[2]*k,Y-0.06,a1[1]+a1[3]*k],[a2[0]+a2[2]*k,Y-0.06,a2[1]+a2[3]*k],0.11,k<0?boya(0xe2531b):mat.beyaz); }); }
    var Nc=Math.floor(P/0.62), tas=new T.InstancedMesh(tasGeo,S(0x15171a,0.8,0.1),Nc), urun=new T.InstancedMesh(birimKutu,Lm(0xffffff),Nc); tas.frustumCulled=urun.frustumCulled=false; tas.receiveShadow=true; urun.castShadow=true;
    for(i=0;i<Nc;i++) urun.setColorAt(i,yukRenk[0]); g.add(tas); g.add(urun); deste.push({Y:Y,Nc:Nc,tas:tas,urun:urun,goz:katGoz[d]}); }
  var Yust=YK[kat-1]; for(var px=-Ls/2;px<=Ls/2+0.01;px+=Ls/Math.max(2,Math.round(Ls/1.8))){ [-0.52,0.52].forEach(function(z){ kutu(g, 0.09,Yust-0.1,0.09, mat.gri, px,(Yust-0.1)/2,z); kutu(g, 0.22,0.015,0.22, mat.koyuCelik, px,0.008,z); }); if(kat===2) kutu(g, 0.06,0.06,1.1, mat.gri, px,YK[0]-0.2,0); kutu(g, 0.06,0.06,1.1, mat.gri, px,Yust-0.2,0); }
  [-Ls/2-0.5,Ls/2+0.5].forEach(function(x){ kutu(g, 0.09,Yust-0.1,0.09, mat.gri, x,(Yust-0.1)/2,0); });
  /* şutlar: alt kat kısa, üst kat dik ve uzun; hepsi zemindeki koli hattına iner */
  var renkU=[0xc0392b,0x2e8b57,0xf2b200,0x8e44ad,0xdfe5ea,0xe67e22,0x16a085,0x2f6fb5].map(function(c){ return new T.Color(c); });
  function sutGeo(Y){ var run=0.46, drop=Y-0.04-1.26, L=Math.hypot(run,drop), a=Math.atan2(drop,run), ym=(Y-0.04+1.26)/2, zm=1.32+run/2; return birlesik([[0.56,0.02,L,0,ym,zm,a],[0.02,0.16,L,-0.28,ym+0.07,zm,a],[0.02,0.16,L,0.28,ym+0.07,zm,a]]); }
  var sg=[sutGeo(YK[0]),sutGeo(YK[1])], koli=[], icler=[], dolu=[], rr=rastgele(o.tohum||3);
  goz.forEach(function(z){ var m=new T.Mesh(sg[z.kat],z.kat?mat.beyaz:mat.celik); m.position.x=z.x; if(z.s<0) m.rotation.y=PI; m.castShadow=true; g.add(m);
    koli.push([z.x,HAT_Y+0.2,z.s*2.05,0.6,0.4,0.4]); icler.push([z.x,HAT_Y+0.401,z.s*2.05,0.56,0.01,0.36]);
    for(var k=0;k<1+((rr()*3)|0);k++) dolu.push([z.x-0.15+rr()*0.3,HAT_Y+0.39+k*0.03,z.s*2.05+(rr()-.5)*0.14,0.26,0.06,0.2,renkU[(rr()*renkU.length)|0]]); });
  toplu(g,birimKutu,mat.tekKoli,koli,true); toplu(g,birimKutu,Lm(0x6b4f2e),icler,false); toplu(g,birimKutu,Lm(0xffffff),dolu,false);
  /* göz numaraları: tek dokuda */
  (function(){ var cv=document.createElement('canvas'), cols=8, rows=Math.ceil(goz.length/cols); cv.width=512; cv.height=rows*32; var c=cv.getContext('2d'), Pq=[],Uq=[],Nq=[],Iq=[];
    goz.forEach(function(z,j){ var cx=(j%cols)*64, cy=Math.floor(j/cols)*32; c.fillStyle='#14171b'; c.fillRect(cx,cy,64,32); c.strokeStyle='#f5b301'; c.lineWidth=2; c.strokeRect(cx+2,cy+2,60,28); c.fillStyle='#f5b301'; c.font='bold 20px system-ui,Arial'; c.textAlign='center'; c.textBaseline='middle'; c.fillText((z.no<10?'0':'')+z.no,cx+32,cy+17);
      var u0=cx/512,u1=(cx+64)/512,v1=1-cy/cv.height,v0=1-(cy+32)/cv.height, s=z.s, zz=s*2.42, y=HAT_Y-0.2, b=Pq.length/3; Pq.push(z.x-0.13*s,y-0.065,zz, z.x+0.13*s,y-0.065,zz, z.x+0.13*s,y+0.065,zz, z.x-0.13*s,y+0.065,zz); Uq.push(u0,v0,u1,v0,u1,v1,u0,v1); Nq.push(0,0,s,0,0,s,0,0,s,0,0,s); Iq.push(b,b+1,b+2,b,b+2,b+3); });
    var eg=new T.BufferGeometry(); eg.setAttribute('position',new T.Float32BufferAttribute(Pq,3)); eg.setAttribute('uv',new T.Float32BufferAttribute(Uq,2)); eg.setAttribute('normal',new T.Float32BufferAttribute(Nq,3)); eg.setIndex(Iq);
    var tx=new T.CanvasTexture(cv); tx.encoding=T.sRGBEncoding; g.add(new T.Mesh(eg,new T.MeshBasicMaterial({map:tx}))); })();
  /* koli hattı (rulolu tezgâh) ve altındaki çıkış bantları */
  var kl=q.ys*0.66+0.3, kx=-Ls/2+1.3+q.ys*0.33, rg=new T.CylinderGeometry(0.025,0.025,0.5,8), rul=[]; rg.rotateX(PI/2);
  [-1,1].forEach(function(s){ kutu(g, kl,0.08,0.58, mat.celik, kx,HAT_Y-0.07,s*2.05); kutu(g, kl,0.1,0.03, mat.serit, kx,HAT_Y-0.07,s*2.35).castShadow=false;
    for(var x=kx-kl/2+0.1;x<kx+kl/2;x+=0.11) rul.push([x,HAT_Y-0.025,s*2.05]); for(x=kx-kl/2+0.2;x<=kx+kl/2;x+=(kl-0.4)/Math.max(1,Math.round(kl/1.6))){ kutu(g, 0.05,HAT_Y-0.1,0.05, mat.gri, x,(HAT_Y-0.1)/2,s*1.82); kutu(g, 0.05,HAT_Y-0.1,0.05, mat.gri, x,(HAT_Y-0.1)/2,s*2.28); }
    var bl=q.xe-q.xs; kutu(g, bl,0.04,0.5, mat.bant, (q.xs+q.xe)/2,HAT_Y-0.02,s*1.35).castShadow=false; kutu(g, bl,0.12,0.03, mat.celik, (q.xs+q.xe)/2,HAT_Y-0.05,s*1.08);
    for(x=q.xs+0.3;x<q.xe;x+=1.7){ kutu(g, 0.05,HAT_Y-0.1,0.05, mat.gri, x,(HAT_Y-0.1)/2,s*1.12); kutu(g, 0.05,HAT_Y-0.1,0.05, mat.gri, x,(HAT_Y-0.1)/2,s*1.58); } });
  toplu(g,rg,mat.celik,rul,false);
  kutu(g, 0.5,0.04,3.2, mat.bant, q.xe,HAT_Y-0.021,0).castShadow=false; kutu(g, 0.03,0.12,3.2, mat.celik, q.xe-0.27,HAT_Y-0.05,0); kutu(g, 0.9,0.04,HAT_W, mat.bant, q.xe+0.45,HAT_Y-0.02,0).castShadow=false;
  [-1,1].forEach(function(s){ kutu(g, 0.9,0.13,0.035, mat.celik, q.xe+0.45,HAT_Y-0.03,s*(HAT_W/2+0.018)); kutu(g, 0.05,HAT_Y-0.1,0.05, mat.gri, q.xe+0.6,(HAT_Y-0.1)/2,s*0.28); kutu(g, 0.05,HAT_Y-0.1,0.05, mat.gri, q.xe,(HAT_Y-0.1)/2,s*1.5); });
  var cikan=koliHavuzu(g, Math.ceil(q.yol/AKIS.d)+1);
  /* besleme istasyonları: operatör + öbek arabası, ürün eğimli bantla pist seviyesine çıkar */
  var besleme=[];
  for(d=0;d<kat;d++) for(var j=0;j<nb;j++){ var bg=new T.Group(), Y=YK[d], len=d?3.9:2.4; bg.position.set(j?Ls/2-0.5:-Ls/2+0.5,0,j?R:-R); bg.rotation.y=j?PI:0; g.add(bg);
    var A=new T.Vector3(-len,0.92,-0.95-d*0.55), B=new T.Vector3(-0.15,Y+0.01,-0.42), yn=B.clone().sub(A), bl2=yn.length(), bm=kutu(bg, 0.46,0.04,bl2, mat.bant, (A.x+B.x)/2,(A.y+B.y)/2,(A.z+B.z)/2); bm.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),yn.clone().normalize());
    [-0.25,0.25].forEach(function(k){ var r2=kutu(bg, 0.03,0.1,bl2, mat.celik, (A.x+B.x)/2,(A.y+B.y)/2+0.03,(A.z+B.z)/2+k); r2.quaternion.copy(bm.quaternion); });
    [0.12,0.5,0.85].forEach(function(f){ var pt=A.clone().lerp(B,f); kutu(bg, 0.05,pt.y-0.05,0.05, mat.gri, pt.x,(pt.y-0.05)/2,pt.z); });
    yk(bg, 0.5,0.9,0.5, 0.03, mat.beyaz, A.x-0.05,0.45,A.z);                                                        // besleme tezgâhı
    var op=insan({kol:0.8,dirsek:0.5,rol:'paketci'}); op.position.set(A.x-0.72,0,A.z); bg.add(op); kutu(op.on[1], 0.2,0.05,0.16, Lm(0x2f6fb5), 0.03,-0.33,0);
    var ob=obekKur({tohum:7+d*3+j}); ob.position.set(A.x-0.6,0,A.z-1.05); ob.rotation.y=0.25; bg.add(ob);
    var pk=[]; for(i=0;i<3;i++){ var pm2=ekleM(bg,birimKutu,Lm(renkU[(i*3+d+j)%renkU.length].getHex())); pm2.scale.set(0.26,0.06,0.2); pk.push(pm2); } besleme.push({A:A,B:B,pk:pk}); }
  /* koli kapama personeli */
  for(i=0;i<nk;i++){ var s2=i%2?1:-1, ad=Math.ceil(nk/2), kp=insan({kol:0.7,dirsek:0.7,rol:'cirak'}); kp.position.set(-Ls/2+1.3+(Math.floor(i/2)+0.5)*(q.ys*0.66)/ad,0,s2*2.92); kp.rotation.y=s2>0?PI/2:-PI/2; g.add(kp);
    yk(kp.on[1], 0.05,0.12,0.04, 0.012, boya(0xc62828), 0.04,-0.3,0); sil(kp.on[1],0.05,0.05,Lm(0x9a6a2c),0.07,-0.36,0,'z'); }
  yk(g, 0.7,1.9,0.45, 0.03, mat.beyaz, -Ls/2-1.7,0.95,0); kutu(g, 0.02,0.34,0.3, new T.MeshBasicMaterial({color:0x9fe8ff}), -Ls/2-1.47,1.4,0); isikKulesi(g,-Ls/2-1.7,1.9,0);   // kumanda panosu
  /* hareket */
  var mx=new T.Matrix4(), qq=new T.Quaternion(), ek=new T.Vector3(0,1,0), v1=new T.Vector3(), sc=new T.Vector3(), SIFIR=new T.Vector3(0,0,0), uI=[0.95, Ls+PI*R+0.95];
  g.guncelle=function(t){
    deste.forEach(function(D,di){ for(var c=0;c<D.Nc;c++){ var U=c*P/D.Nc+V*t, tur=Math.floor(U/P), u=U-tur*P, pp=yol(u); qq.setFromAxisAngle(ek,pp[2]); mx.compose(v1.set(pp[0],D.Y-0.01,pp[1]),qq,sc.set(1,1,1)); D.tas.setMatrixAt(c,mx);
        var kim=c*131+tur*17+di*7, var_=hash(kim)<0.82, hed=D.goz.length?D.goz[(hash(kim+3)*D.goz.length)|0]:null, ust=null, renk=renkU[(hash(kim+5)*renkU.length)|0];
        if(var_&&hed&&u>=uI[0]){ if(u<hed.u) ust=[pp[0],D.Y+0.045,pp[1],pp[2]]; else if(u<hed.u+V*0.5){ var f=(u-hed.u)/(V*0.5); ust=[hed.x,D.Y+0.05-(D.Y-1.22)*f,hed.s*(1.0+0.95*f),0]; }
          else if(nb===2&&hed.s<0&&u>=uI[1]){ var h2=D.goz.filter(function(z){ return z.s>0; }), k2=kim+999; hed=h2.length?h2[(hash(k2+3)*h2.length)|0]:null; renk=renkU[(hash(k2+5)*renkU.length)|0];
            if(hed&&hash(k2)<0.8){ if(u<hed.u) ust=[pp[0],D.Y+0.045,pp[1],pp[2]]; else if(u<hed.u+V*0.5){ f=(u-hed.u)/(V*0.5); ust=[hed.x,D.Y+0.05-(D.Y-1.22)*f,hed.s*(1.0+0.95*f),0]; } } } }
        if(ust){ qq.setFromAxisAngle(ek,ust[3]); mx.compose(v1.set(ust[0],ust[1],ust[2]),qq,sc.set(0.28,0.07,0.22)); D.urun.setColorAt(c,renk); } else mx.compose(SIFIR,qq,sc.set(0,0,0));
        D.urun.setMatrixAt(c,mx); }
      D.tas.instanceMatrix.needsUpdate=true; D.urun.instanceMatrix.needsUpdate=true; if(D.urun.instanceColor) D.urun.instanceColor.needsUpdate=true; });
    besleme.forEach(function(b,bi){ b.pk.forEach(function(m,i){ var f=((t*0.45+i/3+bi*0.17)%1); m.position.copy(b.A).lerp(b.B,f); m.position.y+=0.05; }); });
    cikan.forEach(function(m){ m.visible=false; }); var bl=q.xe-q.xs;
    akis(t,o.faz||0,q.yol,function(x,k,i){ var s=((k%2)+2)%2?1:-1, m=cikan[i]; if(x<bl) koliKoy(m,k,q.xs+x,HAT_Y,s*1.35); else if(x<bl+1.35){ koliKoy(m,k,q.xe,HAT_Y,s*(1.35-(x-bl))); m.rotation.y=PI/2; } else koliKoy(m,k,q.xe+(x-bl-1.35),HAT_Y,0); }); };
  g.guncelle(0);
  g.userData.sinir=new T.Box3(new T.Vector3(-Ls/2-(kat===2?5.4:3.9),0,-3.4), new T.Vector3(q.xe+1.0,Yust+0.5,3.4)); return g; }

/* hat parçalarının giriş/çıkış uçları: "ucuna ekle" bunlarla hizalar */
var HAT={ konveyor:{boy:function(o){ return o.boy||7; }}, desi:{boy:function(){ return 3.4; }}, sorter:{boy:sorterBoy, son:true}, donemec:{egri:true}, paketleme:{boy:function(){ return 2.6; }}, fens:{boy:function(o){ return o.boy||6; }, fens:true},
  sorterUrun:{giris:function(){ return {x:0,z:0}; }, cikis:function(o){ var q=sorterUrunOlcu(o); return {x:q.xe+0.9,z:0,ry:0,yol:q.yol}; }} };
function hatGiris(tip,o){ if(HAT[tip].giris) return HAT[tip].giris(o); return HAT[tip].egri?{x:0,z:0}:{x:-HAT[tip].boy(o)/2,z:0}; }
function hatCikis(tip,o){ if(HAT[tip].cikis) return HAT[tip].cikis(o); if(HAT[tip].egri){ var y=o.yon===-1?-1:1; return {x:DON_R,z:-y*DON_R,ry:y*PI/2,yol:PI*DON_R/2}; } var b=HAT[tip].boy(o); return {x:b/2,z:0,ry:0,yol:b}; }
function dunya(n,p){ var c=Math.cos(n.ry), s=Math.sin(n.ry); return {x:n.x+p.x*c+p.z*s, z:n.z-p.x*s+p.z*c}; }

/* ---- Hazır araç modelleri. Direkleri tek parça olduğu için kaldırma hareketi yok; hareketli sürüm için paket ayarından "Çizim" seçilir. ---- */
function forkliftHazir(o){ var g=new T.Group(), m=modelKopya('cargo-forklift'); m.rotation.y=PI/2; g.add(m);
  if(o.yuklu!==false){ var y=yukluPalet(1.1,0xd4ad80); y.rotation.y=PI/2; y.position.set(1.2,1.14,0); g.add(y); }
  if(o.kisi!==false){ var op=insan({otur:true,kol:0.85,dirsek:0.4,rol:'operator'}); op.position.set(-0.42,0.75,0); g.add(op); } return g; }
function reachHazir(o){ var g=new T.Group(), m=modelKopya('reach-truck'); m.rotation.y=PI/2; g.add(m);
  if(o.yuklu!==false){ var y=yukluPalet(1.0,0xc79a66); y.rotation.y=PI/2; y.position.set(1.02,0.94,0); g.add(y); }
  if(o.kisi!==false){ var op=insan({otur:true,kol:0.8,dirsek:0.45,rol:'operator'}); op.position.set(-1.12,1.02,0); g.add(op); } return g; }
function vnaHazir(o){ var g=new T.Group(), m=modelKopya('man-up-order-picker'); m.rotation.y=PI/2; g.add(m); g.lift=2.2;
  if(o.yuklu!==false){ var y=yukluPalet(1.15,0xa9bccd); y.rotation.y=PI/2; y.position.set(1.2,2.88,0); g.add(y); }
  if(o.kisi!==false){ var op=insan({kol:0.7,dirsek:0.6,rol:'operator'}); op.position.set(0.2,3.0,0); g.add(op); } return g; }
function forkliftKur(o){ return (!o.cizim&&MODEL['cargo-forklift'])?forkliftHazir(o):forkliftCizim(o); }
function reachKur(o){ return (!o.cizim&&MODEL['reach-truck'])?reachHazir(o):reachCizim(o); }
function vnaKur(o){ return (!o.cizim&&MODEL['man-up-order-picker'])?vnaHazir(o):vnaCizim(o); }
/* ---- Elektrikli istif makinesi (yaya kumandalı) ---- */
function istifKur(o){ var g=new T.Group(), m=modelKopya('electric-pallet-stacker'); if(!m) return transpaletKur(o); m.rotation.y=-PI/2; g.add(m);    // modelin çatalları −Z'de
  if(o.yuklu){ var y=yukluPalet(1.0,0xd4ad80); y.rotation.y=PI/2; y.position.set(0.55,0.01,0); g.add(y); }
  if(o.kisi){ var k=insan({kol:0.7,dirsek:0.5,rol:'cirak'}); k.position.set(-1.55,0,0); g.add(k); } return g; }
function hazirSabit(ad,don){ return function(){ return hamKur({ad:ad,don:don||0}); }; }

/* ================= 5b. WDL planından gelen nesneler =================
   Bu paketler plan verisinden kurulur (WDL.scene3d.build), palette görünmez ve 3B'de taşınamaz: yerleri WDL'deki plandır.
   Ölçüler metredir; paket merkezi nesnenin merkezidir, +X nesnenin uzunluk eksenidir. */
function yaziSigdir(metin, zemin, renk, cerceve){ return doku(512,128,function(g,w,h){ if(zemin){ g.fillStyle=zemin; g.fillRect(0,0,w,h); }
  if(cerceve){ g.strokeStyle=renk; g.lineWidth=8; g.strokeRect(4,4,w-8,h-8); }
  g.fillStyle=renk; var p=84; g.font='bold '+p+'px system-ui,Arial,sans-serif'; var m=g.measureText(metin).width;
  if(m>w-40){ p=Math.max(22,Math.floor(p*(w-40)/m)); g.font='bold '+p+'px system-ui,Arial,sans-serif'; }
  g.textAlign='center'; g.textBaseline='middle'; g.fillText(metin,w/2,h/2+4); }); }
function levha(g,metin,w,x,y,z,ry){ var m=new T.MeshBasicMaterial({map:yaziSigdir(metin,'#14171b','#f5b301',true)}); [0,PI].forEach(function(a){ var t=new T.Mesh(new T.PlaneGeometry(w,w/4),m); t.position.set(x,y,z); t.rotation.y=(ry||0)+a; g.add(t); }); }
function zeminYazi(g,metin,w,x,z,don,renk){ var p=new T.Mesh(new T.PlaneGeometry(w,w/4), new T.MeshBasicMaterial({map:yaziSigdir(metin,null,renk||'#f5b301'),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4}));
  p.rotation.order='YXZ'; p.rotation.y=don||0; p.rotation.x=-PI/2; p.position.set(x,0.014,z); g.add(p); return p; }
function zeminDolgu(g,w,d,renk,op){ var p=new T.Mesh(new T.PlaneGeometry(w,d), new T.MeshBasicMaterial({color:renk,transparent:true,opacity:op,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3})); p.rotation.x=-PI/2; p.position.y=0.008; g.add(p); return p; }
function zeminCerceve(g,w,d,renk,en){ en=en||0.1; var m=new T.MeshBasicMaterial({color:renk,polygonOffset:true,polygonOffsetFactor:-5,polygonOffsetUnits:-5});
  [[w,en,0,-d/2+en/2],[w,en,0,d/2-en/2],[en,d,-w/2+en/2,0],[en,d,w/2-en/2,0]].forEach(function(q){ var p=new T.Mesh(new T.PlaneGeometry(q[0],q[1]),m); p.rotation.x=-PI/2; p.position.set(q[2],0.011,q[3]); g.add(p); }); }
function sinirKutu(g,w,h,d){ g.userData.sinir=new T.Box3(new T.Vector3(-w/2,0,-d/2), new T.Vector3(w/2,h,d/2)); return g; }

/* Koliler kendi ölçüsüyle dizilir: palet tabanına (0,8 × 1,2 m) sığdığı kadar yan yana, kat yüksekliğine kadar üst üste.
   16 koliyi aşan ya da sığmayan yük tek blok (streçli palet) olarak çizilir. */
var KOLI_SINIR=16;   // palette tek tek çizilen en çok koli (WDL parametresi; plan mesajıyla gelir)
function koliOlcuDiz(l, x,y,z, n, kw,kd,kh, maxH, renk){
  var a=Math.max(1,Math.floor(0.82/kw))*Math.max(1,Math.floor(1.22/kd)), b=Math.max(1,Math.floor(0.82/kd))*Math.max(1,Math.floor(1.22/kw)), don=b>a, w=don?kd:kw, d=don?kw:kd;
  var nx=Math.max(1,Math.floor(0.82/w)), nz=Math.max(1,Math.floor(1.22/d)), kat=Math.max(1,Math.floor(maxH/kh)), sig=nx*nz*kat;
  if(n<0) n=Math.min(KOLI_SINIR,sig);   // ölçüsü bilinmeyen yük: varsayılan koliyle dolu palet
  if(n>KOLI_SINIR||n>sig){ var hh=Math.max(kh,Math.min(maxH, Math.ceil(Math.min(n,sig)/(nx*nz))*kh)); l.push([x,y+PALET_H+hh/2,z,0.8,hh,1.2,renk]); return; }
  for(var i=0;i<n;i++){ var k=Math.floor(i/(nx*nz)), q=i%(nx*nz), ix=q%nx, iz=Math.floor(q/nx);
    l.push([x+(ix-(nx-1)/2)*w, y+PALET_H+kh*(k+0.5), z+(iz-(nz-1)/2)*d, Math.max(0.02,w-0.012),Math.max(0.02,kh-0.006),Math.max(0.02,d-0.012), renk]); } }

/* Adres etiketleri: 2048'lik gruplar halinde tek dokuda (her grup tek çizim çağrısı). e = [x,y,z,yüz(±1),metin,ok,yarıGenişlik] */
function etiketAtlas(g, et){ for(var bas=0; bas<et.length; bas+=2048){ var par=et.slice(bas,bas+2048), cols=8, rows=Math.ceil(par.length/cols), cv=document.createElement('canvas'); cv.width=1024; cv.height=rows*32;
    var c=cv.getContext('2d'); c.fillStyle='#fff'; c.fillRect(0,0,1024,cv.height); var P=[],U=[],N=[],I=[];
    par.forEach(function(e,i){ var cx=(i%cols)*128, cy=Math.floor(i/cols)*32; etiketCiz(c,cx,cy,e[4],e[5]);
      var u0=cx/1024, u1=(cx+128)/1024, v1=1-cy/cv.height, v0=1-(cy+32)/cv.height, w=e[6]||0.18, h=w/4, s=e[3], b=P.length/3;
      P.push(e[0]-w*s,e[1]-h,e[2], e[0]+w*s,e[1]-h,e[2], e[0]+w*s,e[1]+h,e[2], e[0]-w*s,e[1]+h,e[2]); U.push(u0,v0,u1,v0,u1,v1,u0,v1); N.push(0,0,s,0,0,s,0,0,s,0,0,s); I.push(b,b+1,b+2,b,b+2,b+3); });
    var eg=new T.BufferGeometry(); eg.setAttribute('position',new T.Float32BufferAttribute(P,3)); eg.setAttribute('uv',new T.Float32BufferAttribute(U,2)); eg.setAttribute('normal',new T.Float32BufferAttribute(N,3)); eg.setIndex(I);
    var tx=new T.CanvasTexture(cv); tx.encoding=T.sRGBEncoding; tx.generateMipmaps=false; tx.minFilter=T.LinearFilter; tx.anisotropy=4; g.add(new T.Mesh(eg, Lm(0xffffff,{map:tx}))); } }

/* ---- Plan rafı: boy × derinlik, göz, kat, kat yüksekliği ve gözdeki palet pozisyonu plandan; hücreler adreslerden.
        hucre = [göz, pozisyon, bölme, kat sırası, yüz('A'|'B'), kısa adres kodu, durum(0 boş · 1 sıfır stok · 2 stoklu), koli adedi|null, koli en, boy, yükseklik (m), renk sırası] ---- */
function rafPlanKur(o){ var boy=o.boy||13.5, d=o.der||1.1, goz=Math.max(1,o.goz||1), kat=Math.max(1,o.kat||1), ar=o.katY||1.5, poz=Math.max(1,o.poz||1), ns=Math.max(1,o.bolme||1), bw=boy/goz, x0=-boy/2, H=kat*ar, mini=o.tur==='minirack', g=new T.Group();
  var dk=delikDoku.clone(); dk.needsUpdate=true; dk.wrapS=dk.wrapT=T.RepeatWrapping; dk.repeat.set(1,Math.round(H*5));
  var dikGeo=birlesik([[0.09,H,0.075,0,H/2,-(d/2-0.037)],[0.09,H,0.075,0,H/2,d/2-0.037],[0.16,0.012,0.14,0,0.006,-(d/2-0.037)],[0.16,0.012,0.14,0,0.006,d/2-0.037]]);
  var cl=[]; for(var y=0.25,i=0; y<H-0.2; y+=1.15,i++){ cl.push([0.04,0.04,d-0.15,0,y,0]); if(y+1.15<H-0.2){ var a=Math.atan2(1.15,d-0.15); cl.push([0.035,0.035,Math.hypot(1.15,d-0.15),0,y+0.575,0,(i%2?1:-1)*a]); } }
  var capGeo=birlesik(cl), cerceve=[], kiris=[], palet=[], yuk=[], koruma=[], et=[], raflik=[], boyaL=[], gz, k, konan={}, yuzVar={A:0,B:0};
  for(gz=0; gz<=goz; gz++) cerceve.push([x0+gz*bw,0,0]);
  [x0-0.28, x0+boy+0.28].forEach(function(x){ koruma.push([x,0.2,0,0.14,0.4,d+0.1]); });
  for(gz=0; gz<goz; gz++){ var xm=x0+gz*bw+bw/2; for(k=mini?0:1; k<kat; k++){ var ky=k===0?0.1:k*ar-0.06; kiris.push([xm,ky,-d/2+0.06,bw-0.1,0.12,0.05],[xm,ky,d/2-0.06,bw-0.1,0.12,0.05]); if(mini) raflik.push([xm,ky+0.045,0,bw-0.1,0.03,d-0.12]); } }
  (o.hucre||[]).forEach(function(h){ yuzVar[h[4]]=1; });
  (o.hucre||[]).forEach(function(h){ var p=h[1], s=h[2], f=h[4]==='B'?1:-1, pw=bw/poz, cw=pw/ns, xp=x0+h[0]*bw+(p+0.5)*pw, xs=x0+h[0]*bw+p*pw+(s+0.5)*cw, y=h[3]*ar, renk=yukRenk[(h[11]||0)%yukRenk.length], ek=h[13]!=null; k=h[3];
    if(ek){ /* minirack eki: palet pozisyonunun içinde bölme × alt kat raflığı */
      var iw=pw/h[14], ih=(ar-0.16)/h[15], ix=x0+h[0]*bw+p*pw+(s+0.5)*iw, iy=y+(k===0?0.04:0)+h[13]*ih, ra='r'+h[0]+'|'+p+'|'+k+'|'+h[13];
      if(!konan[ra]){ konan[ra]=1; raflik.push([xp,iy+0.015,0,pw-0.06,0.03,d-0.12]); if(h[13]===0) [-1,1].forEach(function(q){ raflik.push([xp+q*(pw/2-0.04),y+(ar-0.16)/2,0,0.03,ar-0.2,d-0.14]); }); }
      if(o.etiket!==false&&h[5]) et.push([ix,iy+0.015,f*(d/2-0.05),f,h[5],1,Math.min(0.14,iw*0.42)]);
      if(h[12]!=null) boyaL.push([ix,iy+ih/2,f*(d/2+0.02),Math.max(0.05,iw-0.04),Math.max(0.05,ih-0.04),0.012,new T.Color(h[12])]);
      if(h[6]>=2){ var bh=Math.max(0.08,Math.min(ih-0.08,0.3)); yuk.push([ix,iy+0.03+bh/2,0,Math.max(0.05,iw-0.05),bh,d-0.3,renk]); }
      return; }
    if(o.etiket!==false&&h[5]){ var yw=Math.min(0.18,cw*0.42);
      if(mini) et.push([xs,(k===0?0.1:k*ar-0.06),f*(d/2-0.031),f,h[5],1,yw]);
      else et.push([xs+(ns===1?(k===0?-1:(k===1?1:0))*Math.min(0.19,cw*0.24):0), Math.max(1,k)*ar-0.06, f*(d/2-0.031), f, h[5], k===0?-1:1, ns===1&&k<2?Math.min(yw,cw*0.22):yw]); }
    if(h[12]!=null) boyaL.push([xs,y+ar/2-0.02,f*(d/2+0.02),Math.max(0.05,cw-0.08),Math.max(0.05,ar-0.2),0.012,new T.Color(h[12])]);
    if(!h[6]) return;
    if(mini||ns>1){ if(h[6]<2) return; var iki=yuzVar.A&&yuzVar.B, kd=iki?d/2-0.1:d-0.2, hh=Math.max(0.12,Math.min(ar-0.2,0.34)); yuk.push([xs,(k===0?0.16:k*ar)+hh/2+0.005,iki?f*d/4:0,Math.max(0.05,cw-0.05),hh,kd,renk]); return; }
    var an=h[0]+'|'+p+'|'+k; if(konan[an]) return; konan[an]=1; palet.push([xp,y,0]);
    if(h[6]<2) return;
    if(h[7]==null) koliDiz(yuk,xp,y,0,16,renk); else koliOlcuDiz(yuk,xp,y,0,h[7],h[8]||0.4,h[9]||0.6,h[10]||0.4,Math.max(0.2,ar-PALET_H-0.24),renk); });
  if(boyaL.length){ var bm=toplu(g,birimKutu,new T.MeshBasicMaterial({transparent:true,opacity:0.66,depthWrite:false}),boyaL,false); bm.receiveShadow=false; bm.renderOrder=2; }
  toplu(g,dikGeo,Lm(0x1f4f9c,{map:dk}),cerceve,true); toplu(g,capGeo,mat.capraz,cerceve,true); toplu(g,birimKutu,mat.kiris,kiris,true); toplu(g,birimKutu,mat.gri,raflik,true);
  toplu(g,paletGeo,mat.ahsap,palet,false); toplu(g,birimKutu,mat.kutu,yuk,true); toplu(g,birimKutu,mat.serit,koruma,true);
  if(et.length) etiketAtlas(g,et);
  g.userData.sinir=new T.Box3(new T.Vector3(x0-0.4,0,-d/2-0.1), new T.Vector3(-x0+0.4,H+0.5,d/2+0.1)); return g; }

function duvarKur(o){ var g=new T.Group(), h=o.h||8, en=Math.max(0.12,o.en||0.3); kutu(g, o.boy,h,en, Lm(0xcdd2d7,{side:T.BackSide}), 0,h/2,0).castShadow=false; return sinirKutu(g,o.boy,h,en); }   // arka yüz: dışarıdan bakınca içerisi görünür
function kapiKur(o){ var g=new T.Group(), w=o.boy||4, h=o.h||4.5, l=[];
  kutu(g,0.16,h,0.18,mat.serit,-w/2-0.08,h/2,0); kutu(g,0.16,h,0.18,mat.serit,w/2+0.08,h/2,0); kutu(g,w+0.32,0.18,0.18,boya(0xf2b200),0,h+0.09,0);
  var p=new T.Mesh(new T.PlaneGeometry(w,h), Lm(0x3a4047,{side:T.DoubleSide})); p.position.y=h/2; g.add(p);
  for(var s=0.4;s<h;s+=0.4) l.push([0,s,0,w,0.03,0.03]); toplu(g,birimKutu,Lm(0x23272c),l,false);
  if(o.ad) levha(g,o.ad,Math.min(Math.max(w,2.4),3.6),0,h+0.65,0,0);
  return sinirKutu(g,w+0.4,h+0.2,0.3); }
function alanKur(o){ var g=new T.Group(), R={receiving:0x2b6cb0,shipping:0x2e8b57,staging:0xe67e22,other:0x7a8087}[o.alt]||0x7a8087; zeminDolgu(g,o.boy,o.en,R,0.18); zeminCerceve(g,o.boy,o.en,R,0.12);
  if(o.ad) zeminYazi(g,o.ad,Math.min(o.boy*0.8,8,o.en*3),0,0,0,'#ffffff'); return sinirKutu(g,o.boy,0.05,o.en); }
function engelKur(o){ var g=new T.Group(), h=Math.max(0.3,o.h||2); kutu(g,o.boy,h,o.en,Lm(0x8b9299),0,h/2,0); kutu(g,o.boy+0.04,0.3,o.en+0.04,mat.serit,0,0.15,0);
  if(o.ad) levha(g,o.ad,Math.min(Math.max(o.boy,2),3.2),0,h+0.55,0,0); return sinirKutu(g,o.boy,h,o.en); }
function gecisKur(o){ var g=new T.Group(), h=BINA.h-0.5, w=o.boy, d=o.en; [[-1,-1],[1,-1],[-1,1],[1,1]].forEach(function(q){ kutu(g,0.14,h,0.14,boya(0xf2b200),q[0]*(w/2-0.07),h/2,q[1]*(d/2-0.07)); });
  kutu(g,w,0.14,d,mat.gri,0,h-0.07,0); kutu(g,w-0.3,0.08,d-0.3,mat.koyuCelik,0,0.04,0); zeminCerceve(g,w,d,0xf2b200,0.1); levha(g,o.ad||__('Kat geçişi'),Math.min(Math.max(w,2),3.2),0,3.2,d/2,0); return sinirKutu(g,w,h,d); }
/* üst kat döşemesi: yarı saydam, alt kat görünür kalsın; kenarında sarı korkuluk çizgisi */
function dosemeKur(o){ var g=new T.Group(), w=o.boy, d=o.en; kutu(g,w,0.22,d,new T.MeshLambertMaterial({color:0xb9bec4,transparent:true,opacity:0.5,depthWrite:false}),0,-0.12,0).castShadow=false;
  [[w,0.08,0,-d/2],[w,0.08,0,d/2],[0.08,d,-w/2,0],[0.08,d,w/2,0]].forEach(function(q){ kutu(g,q[0],0.1,q[1],boya(0xf2b200),q[2],0.05,q[3]); kutu(g,q[0],0.05,q[1],boya(0xf2b200),q[2],1.05,q[3]); });
  if(o.ad) levha(g,o.ad,Math.min(Math.max(w*0.2,2),4),-w/2+2.4,1.6,d/2,0); return sinirKutu(g,w,1.1,d); }
/* koridor: adresli koridorun iki ucunda zeminde ve tepede kodu; adressiz (ana/ara) koridorda kenar çizgileri */
function koridorKur(o){ var g=new T.Group(), L=o.boy, W=o.en;
  if(o.kod){ var tw=Math.min(Math.max(W*0.9,1.6),3.2); [-1,1].forEach(function(s){ zeminYazi(g,o.kod,tw,s*(L/2-Math.min(1.4,L/4)),0,s*PI/2); if(o.adresli) levha(g,o.kod,1.6,s*(L/2-0.3),Math.min(3.6,BINA.h-1),0,PI/2); }); }
  if(!o.adresli){ var m=new T.MeshBasicMaterial({color:0xd9a900,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}); [-1,1].forEach(function(s){ var p=new T.Mesh(new T.PlaneGeometry(L,0.1),m); p.rotation.x=-PI/2; p.position.set(0,0.006,s*W/2); g.add(p); }); }
  return sinirKutu(g,L,0.05,W); }

/* ---- Tur toplayıcısı: WDL toplama simülasyonundaki turu yürür. Arabadaki yük koli sayısıyla değil, toplanan hacmin araç hacmine oranıyla artar. ---- */
function turKur(o){ var g=new T.Group(), ar=new T.Group(), r=rastgele(11), renk=[0xc79a66,0xb98a58,0xd4ad80,0xe4e9ed,0xa9bccd,0xd9c9a3], yukler=[], top=0; g.add(ar);
  [[-0.66,-0.32],[-0.66,0.32],[0.66,-0.32],[0.66,0.32]].forEach(function(q){ var ust=q[0]<0?1.1:0.98; cubuk(ar,[q[0],0.13,q[1]],[q[0],ust,q[1]],0.03,mat.celik,true);
    teker(ar,0.06,0.035,q[0]+0.03,q[1],mat.gri); kutu(ar, 0.07,0.03,0.07, mat.koyuCelik, q[0],0.135,q[1]); });
  [0.3,0.9].forEach(function(y){ yk(ar, 1.36,0.03,0.68, 0.01, mat.gri, 0,y,0); [0.33,-0.33].forEach(function(z){ cubuk(ar,[-0.66,y+0.07,z],[0.66,y+0.07,z],0.02,mat.celik,true); });
    cubuk(ar,[0.66,y+0.07,-0.32],[0.66,y+0.07,0.32],0.02,mat.celik,true);
    for(var x=-0.62;;){ var w=0.2+r()*0.22, h=0.16+r()*0.3, d=0.36+r()*0.24; if(x+w>0.64) break; var m=kutu(ar,w,h,d,LmC(renk[(r()*renk.length)|0]),x+w/2,y+0.02+h/2,(r()-0.5)*0.06); m.visible=false; yukler.push([m,top]); top+=w*h*d; x+=w+0.02; } });
  cubuk(ar,[-0.66,1.1,-0.32],[-0.8,1.1,-0.32],0.03,mat.celik,true); cubuk(ar,[-0.66,1.1,0.32],[-0.8,1.1,0.32],0.03,mat.celik,true); cubuk(ar,[-0.8,1.1,-0.34],[-0.8,1.1,0.34],0.035,mat.plastik,true);
  kutu(ar, 0.02,0.28,0.2, mat.beyaz, -0.67,1.32,0).rotation.z=-0.2;
  ar.position.x=1.22; var k=insan({kol:0.6,dirsek:0.55,rol:'toplayici'}); k.position.x=0; g.add(k);
  var lazer=elTerminali(k.on[0]), urun=kutu(k.on[1], 0.11,0.05,0.12, Lm(0x2f6fb5), 0.03,-0.33,0); urun.visible=false;
  var cv=document.createElement('canvas'); cv.width=256; cv.height=96; var c=cv.getContext('2d'), tx=new T.CanvasTexture(cv); tx.encoding=T.sRGBEncoding;
  var sp=new T.Sprite(new T.SpriteMaterial({map:tx})); sp.scale.set(1.5,0.56,1); sp.position.y=2.45; sp.visible=false; g.add(sp); var sonYazi='', son={};
  function yaz(a,b){ if(a+'|'+b===sonYazi) return; sonYazi=a+'|'+b; c.clearRect(0,0,256,96); c.fillStyle='#0c1a14'; c.fillRect(2,2,252,92); c.strokeStyle='#7dffb0'; c.lineWidth=3; c.strokeRect(3.5,3.5,249,89);
    c.fillStyle='#7dffb0'; c.font='bold 20px system-ui,Arial'; c.fillText(a,14,32); c.fillStyle='#fff'; c.font='bold 30px ui-monospace,Menlo,Consolas,monospace'; var m=c.measureText(b).width; if(m>228) c.font='bold '+Math.floor(30*228/m)+'px ui-monospace,Menlo,Consolas,monospace'; c.fillText(b,14,72); tx.needsUpdate=true; }
  /* durak içi ilerleme (0..1): rafa dön → adresi okut → uzan, ürünü al → ürünü okut → arabaya dön, koy.
     Uzanma, adresin raf katına göre: zemin katta eğilir, üst katlarda kol yukarı kalkar (2. kattan yukarısı elle erişilmez; kol en üst açıda kalır). */
  g.ayarla=function(d){ son=d; var f=d.dolu==null?0:Math.max(0,Math.min(1,d.dolu)); yukler.forEach(function(q){ q[0].visible=f>0&&q[1]/top<f; }); g.yuru=!!d.yuru;
    if(d.durak){ yaz(d.durak[0],d.durak[1]); sp.visible=true; } else sp.visible=false;
    var p=d.durak&&d.ilerleme!=null?d.ilerleme:null;
    if(p==null||d.bak==null){ k.rotation.y=0; k.rotation.z=0; k.kol[0].rotation.z=0.6; k.kol[1].rotation.z=0.6; k.on[0].rotation.z=0.55; k.on[1].rotation.z=0.55; lazer.visible=false; urun.visible=false; return; }
    var don=d.bak-(d.ry||0); don=Math.atan2(Math.sin(don),Math.cos(don)); var kat=d.kat||0, uz=kat===0?0.75:(kat===1?1.45:2.3), egil=kat===0?0.3:0;
    k.rotation.y=ara(p,[[0,0],[0.1,don],[0.7,don],[0.82,0],[1,0]]);
    k.rotation.z=-ara(p,[[0,0],[0.3,0],[0.4,egil],[0.5,egil],[0.58,0],[1,0]]);
    k.kol[0].rotation.z=ara(p,[[0,0.6],[0.1,0.85],[0.26,0.85],[0.32,0.3],[0.56,0.3],[0.6,0.55],[0.7,0.55],[0.8,0.6],[1,0.6]]);
    k.on[0].rotation.z=ara(p,[[0,0.55],[0.1,0.9],[0.56,0.9],[0.6,1.0],[0.7,1.0],[0.8,0.55],[1,0.55]]);
    k.kol[1].rotation.z=ara(p,[[0,0.6],[0.28,0.2],[0.4,uz],[0.48,uz],[0.56,0.5],[0.7,0.5],[0.84,0.9],[0.92,0.9],[1,0.6]]);
    k.on[1].rotation.z=ara(p,[[0,0.55],[0.28,0.25],[0.4,0.15],[0.48,0.15],[0.56,1.2],[0.7,1.2],[0.84,0.25],[1,0.55]]);
    lazer.visible=((p>0.12&&p<0.26)||(p>0.6&&p<0.7)); lazer.scale.y=p<0.4?0.75:0.28; urun.visible=p>0.46&&p<0.9; };
  g.guncelle=function(t){ if(lazer.visible) lazer.material.opacity=(t*5)%1<0.75?0.5:0.08;
    if(k.adim) k.adim(g.yuru?1:0); else if(k.bacak){ var ad=g.yuru?Math.sin(t*5.2)*0.42:0; k.bacak[0].rotation.z=ad; k.bacak[1].rotation.z=-ad; } };
  g.ayarla(o); return g; }

var VAR=[[true,__('Var')],[false,__('Yok')]], YOK=[[false,__('Yok')],[true,__('Var')]], MODSEC=[[false,__('Hazır')],[true,__('Çizim (hareketli)')]];
var PAKET = {
  raf:{ad:__('Raf sırası'), kur:rafKur, o:{goz:4,kat:5,aralik:2.05,harf:'A',kno:1,yuz:'tek'}, ayar:[{k:'goz',ad:__('Göz'),min:1,max:20},{k:'kat',ad:__('Kat'),min:2,max:8},{k:'kno',ad:__('Koridor'),min:1,max:99},{k:'yuz',ad:__('Sıra'),sec:[['tek',__('Tek no')],['cift',__('Çift no')]]}]},
  rafCift:{ad:__('Çift raf'), tip:'raf', kur:rafKur, o:{goz:4,kat:5,aralik:2.05,cift:true,harf:'A',kno:1}},
  kolon:{ad:__('Kolon'), kur:kolonKur, o:{}},
  forklift:{ad:__('Forklift'), kur:forkliftKur, o:{}, ayar:[{k:'kisi',ad:__('Operatör'),sec:VAR},{k:'yuklu',ad:__('Yük'),sec:VAR},{k:'cizim',ad:__('Model'),sec:MODSEC}]},
  reach:{ad:__('Reach truck'), kur:reachKur, o:{}, ayar:[{k:'kisi',ad:__('Operatör'),sec:VAR},{k:'yuklu',ad:__('Yük'),sec:VAR},{k:'cizim',ad:__('Model'),sec:MODSEC}]},
  vna:{ad:'VNA', kur:vnaKur, o:{kaldirma:1.5}, ayar:[{k:'kisi',ad:__('Operatör'),sec:VAR},{k:'yuklu',ad:__('Yük'),sec:VAR},{k:'cizim',ad:__('Model'),sec:MODSEC}]},
  istif:{ad:__('Elektrikli istif makinesi'), kur:istifKur, o:{yuklu:true}, ayar:[{k:'kisi',ad:__('Personel'),sec:YOK},{k:'yuklu',ad:__('Yük'),sec:YOK}]},
  transpalet:{ad:__('El transpaleti'), kur:transpaletKur, o:{yuklu:true}, ayar:[{k:'kisi',ad:__('Personel'),sec:YOK},{k:'yuklu',ad:__('Yük'),sec:YOK}]},
  toplama:{ad:__('Toplama arabası (6 koli)'), kur:toplamaKur, o:{}, ayar:[{k:'kisi',ad:__('Toplayıcı'),sec:YOK}]},
  obek:{ad:__('Öbek toplama arabası'), kur:obekKur, o:{}, ayar:[{k:'kisi',ad:__('Toplayıcı'),sec:YOK}]},
  toplayici:{ad:__('Toplayıcı (el terminalli)'), kur:toplayiciKur, o:{}},
  insan:{ad:__('İnsan'), kur:insanPaket, o:{poz:'ayakta',rol:'toplayici'}, ayar:[{k:'rol',ad:__('Kişi'),sec:[['toplayici',__('Toplayıcı')],['operator',__('Operatör')],['paketci',__('Paketçi')],['amir',__('Vardiya amiri')],['cirak',__('Çırak')]]},{k:'poz',ad:__('Duruş'),sec:[['ayakta',__('Ayakta')],['terminal',__('El terminalli')],['koli',__('Koli taşıyor')],['oturan',__('Oturuyor')]]}]},
  konveyor:{ad:__('Konveyör'), kur:konveyorKur, o:{boy:5}, ayar:[{k:'boy',ad:'Boy (m)',min:1,max:30},{k:'kisi',ad:__('Personel'),sec:YOK}]},
  donemec:{ad:__('Dönemeç'), kur:donemecKur, o:{yon:1}, ayar:[{k:'yon',ad:__('Yön'),sec:[[1,__('Sola')],[-1,__('Sağa')]]}]},
  paketleme:{ad:__('Paketleme istasyonu'), kur:paketlemeKur, o:{}, ayar:[{k:'kisi',ad:__('Personel'),sec:VAR}]},
  desi:{ad:__('Desi istasyonu'), kur:desiKur, o:{}},
  sorterUrun:{ad:__('Sorter (ürün ayrıştırma)'), kur:sorterUrunKur, o:{goz:20,kat:1,besleme:1,kapama:2}, ayar:[{k:'goz',ad:__('Göz'),min:4,max:80,adim:2},{k:'kat',ad:__('Kat'),sec:[[1,__('Tek kat')],[2,__('Çift kat')]]},{k:'besleme',ad:__('Besleme (kat başı)'),sec:[[1,'1'],[2,'2']]},{k:'kapama',ad:__('Kapama personeli'),min:0,max:8}]},
  sorter:{ad:__('Sevk şutları (hat sonu)'), kur:sorterKur, o:{sut:3,kat:1}, ayar:[{k:'sut',ad:__('Göz'),min:1,max:12},{k:'kat',ad:__('Kat'),sec:[[1,__('Tek kat')],[2,__('Çift kat')]]}]},
  masa:{ad:__('Operasyon masası'), kur:masaKur, o:{kisi:true}, ayar:[{k:'kisi',ad:__('Personel'),sec:YOK}]},
  ofis:{ad:__('Ofis'), kur:ofisKur, o:{en:5,boy:4}, ayar:[{k:'en',ad:'En (m)',min:3,max:12},{k:'boy',ad:'Boy (m)',min:3,max:8},{k:'kisi',ad:__('Personel'),sec:VAR}]},
  sosyal:{ad:__('Sosyal alan'), kur:sosyalKur, o:{en:5}, ayar:[{k:'en',ad:'En (m)',min:3,max:12},{k:'kisi',ad:__('Personel'),sec:VAR}]},
  fens:{ad:__('Tel fens'), kur:fensKur, o:{boy:6}, ayar:[{k:'boy',ad:'Boy (m)',min:1,max:40},{k:'kapi',ad:__('Kapı'),sec:YOK}]},
  hazirMasa:{ad:__('Çalışma masası (hazır model)'), kur:hazirKur('DeskC',masaKur), o:{}}, konteyner:{ad:__('Çöp konteyneri (hazır model)'), kur:hazirKur('TrashCanC',function(){ var g=new T.Group(); yk(g, 1.3,1.1,0.8, 0.05, boya(0x2e8b57), 0,0.6,0); return g; }), o:{}},
  kasaYigini:{ad:__('Kasa yığını (hazır model)'), kur:hazirKur(__('Bucket'),function(){ var g=new T.Group(); kutu(g, 0.9,1.3,1.1, boya(0xf2b200), 0,0.65,0); return g; }), o:{}},
  kafes:{ad:__('Kafesli araba'), kur:hazirSabit('roll-cage-trolley'), o:{}}, toplamaHazir:{ad:__('Toplama arabası (hazır model)'), kur:hazirSabit('order-picking-cart',-PI/2), o:{}},
  tezgah:{ad:__('Paketleme tezgâhı'), kur:hazirSabit('packing-bench'), o:{}}, rafGozu:{ad:__('Raf gözü (hazır model)'), kur:hazirSabit('pallet-racking-bay'), o:{}},
  ruloHazir:{ad:__('Rulolu konveyör (hazır model)'), kur:hazirSabit('roller-conveyor-run'), o:{}}, euroPalet:{ad:__('Euro palet (hazır model)'), kur:hazirSabit('timber-eur-pallet'), o:{}},
  palet:{ad:__('Zemin paleti'), kur:function(o){ return yukluPalet(0,null,o.adet==null?16:o.adet); }, o:{adet:16}, ayar:[{k:'adet',ad:__('Koli'),min:1,max:16}]}
};

/* plan paketleri: palette görünmez */
['rafPlan','duvar','kapi','alan','engel','gecis','koridor','tur','doseme'].forEach(function(t,i){ PAKET[t]={ad:[__('Raf (plan)'),__('Duvar'),__('Kapı'),__('Operasyon alanı'),__('Engel'),__('Kat geçişi'),__('Koridor'),__('Tur toplayıcısı'),__('Kat döşemesi')][i], kur:[rafPlanKur,duvarKur,kapiKur,alanKur,engelKur,gecisKur,koridorKur,turKur,dosemeKur][i], o:{}, gizli:true}; });

/* ================= 6. Yerleşim: kayıt listesi ↔ sahne ================= */
var NESNE=[], KIMLIK={}, DEPO='wdl3b-yerlesim-v9';
function kopya(o){ return JSON.parse(JSON.stringify(o||{})); }
function kur(n){ if(n.g) scene.remove(n.g); var g=PAKET[n.tip].kur(n.o); g.position.set(n.x,n.y||0,n.z); g.rotation.y=n.ry||0;
  if(!g.userData.sinir){ var eski=g.rotation.y; g.rotation.y=0; g.position.set(0,0,0); g.updateMatrixWorld(true); g.userData.sinir=new T.Box3().setFromObject(g); g.position.set(n.x,n.y||0,n.z); g.rotation.y=eski; }
  g.userData.nesne=n; n.g=g; scene.add(g); return n; }
function ekle(k){ var n={tip:k.tip,x:k.x||0,z:k.z||0,ry:k.ry||0,o:kopya(k.o),id:k.id||null,sen:k.sen!==false,plan:!!k.plan,y:k.y||0}; NESNE.push(n); if(n.id) KIMLIK[n.id]=n; return kur(n); }
function cikar(n){ scene.remove(n.g); NESNE.splice(NESNE.indexOf(n),1); if(n.id&&KIMLIK[n.id]===n) delete KIMLIK[n.id]; }
function yerlesim(){ return NESNE.filter(function(n){ return !n.plan; }).map(function(n){ var k={tip:n.tip,x:+n.x.toFixed(2),z:+n.z.toFixed(2),ry:+n.ry.toFixed(4),o:n.o}; if(n.id){ k.id=n.id; if(!n.sen) k.sen=false; } return k; }); }
function kaydet(){ if(GOMULU){ if(PLAN) window.parent.postMessage({wdl3b:1,is:'ek',liste:yerlesim()},HEDEF); return; } esitle(); try{ var ham=JSON.stringify(yerlesim()); localStorage.setItem(DEPO, ham); HAM=ham; TEMEL=satirlar(); }catch(e){} }
/* İki sekme (1 Ocak 2027: eski listeyi tutan sekmenin kaydı ötekinin eklediği paketleri siliyordu). HAM: bu sekmenin en son gördüğü kayıt, TEMEL: o andaki paketler.
   Kayıt o zamandan beri değiştiyse ötekinin eklediği eklenir, sildiği çıkarılır; bu sekmenin kendi değişikliği kalır. Kayıt yoksa örnek yerleşim demektir. */
var HAM=null, TEMEL=[];
function satirlar(){ return yerlesim().map(function(k){ return JSON.stringify(k); }); }
function eksilen(a,b){ b=b.slice(); return a.filter(function(k){ var i=b.indexOf(k); if(i<0) return true; b.splice(i,1); return false; }); }   // a'da olup b'de olmayan (aynı paketten iki tane varsa ikisi de sayılır)
function esitle(){ var ham; if(GOMULU) return; try{ ham=localStorage.getItem(DEPO); }catch(e){ return; } if(ham===HAM) return;
  var o; try{ o=JSON.parse(ham||'null'); }catch(e){} if(!Array.isArray(o)) o=varsayilan();
  o=o.filter(function(k){ return k&&PAKET[k.tip]; }).map(function(k){ var s={tip:k.tip,x:+(k.x||0).toFixed(2),z:+(k.z||0).toFixed(2),ry:+(k.ry||0).toFixed(4),o:kopya(k.o)}; if(k.id){ s.id=k.id; if(k.sen===false) s.sen=false; } return JSON.stringify(s); });
  var giden=eksilen(TEMEL,o), gelen=eksilen(o,TEMEL), sahne=NESNE.filter(function(n){ return !n.plan; }), sira=satirlar();
  giden.forEach(function(k){ var i=sira.indexOf(k); if(i<0) return; if(secili===sahne[i]) sec2(null); cikar(sahne[i]); sahne.splice(i,1); sira.splice(i,1); });
  gelen.forEach(function(k){ k=JSON.parse(k); if(!k.id||!KIMLIK[k.id]) ekle(k); });   // aynı kimlikli paketi iki sekme de değiştirdiyse bu sekmeninki kalır
  HAM=ham; TEMEL=o; }
if(!GOMULU){ addEventListener('storage',function(e){ if(e.key===DEPO||e.key===null) esitle(); }); addEventListener('pageshow',function(e){ if(e.persisted) esitle(); }); }
function yukle(liste){ NESNE.slice().forEach(cikar); liste.forEach(function(k){ if(PAKET[k.tip]) ekle(k); }); }
function zincir(y, bas, liste){ var n=bas; liste.forEach(function(q){ var o=kopya(PAKET[q[0]].o), k; for(k in (q[1]||{})) o[k]=q[1][k]; var e=hatCikis(n.tip,n.o||{}), w=dunya(n,e); o.faz=((n.o&&n.o.faz)||0)+e.yol;
  var ry=n.ry+e.ry, d=dunya({x:0,z:0,ry:ry},hatGiris(q[0],o)); n={tip:q[0],x:w.x-d.x,z:w.z-d.z,ry:ry,o:o,id:q[2]}; y.push(n); }); }
function varsayilan(){ var y=[], A=[[1,'tek'],[1,'cift'],[2,'tek'],[2,'cift'],[3,'tek'],[3,'cift']];
  [-19.4,-15.3,-13.95,-9.85,-8.5,-4.4].forEach(function(z,i){ y.push({tip:'raf',x:-15.4,z:z,o:{goz:9,kat:5,aralik:2.05,tohum:i+1,harf:'A',kno:A[i][0],yuz:A[i][1],bos:i===2?['4|3|0']:undefined,acik:i===4?['2|0|1']:undefined}}); });
  [-19.4,-16.5,-15.15,-12.25,-10.9,-8.0,-6.65,-3.75].forEach(function(z,i){ y.push({tip:'raf',x:16.8,z:z,o:{goz:9,kat:6,aralik:2.05,tohum:20+i,harf:'B',kno:1+(i>>1),yuz:i%2?'cift':'tek'}}); });
  y.push({id:'fl',tip:'forklift',x:0,z:3.4}, {id:'rt',tip:'reach',x:-15.4,z:-11.9,ry:PI/2,o:{yuklu:false}}, {id:'vn',tip:'vna',x:14,z:-17.95},
    {id:'tp',tip:'transpalet',x:-9.5,z:10.6,ry:-PI/2+0.25,o:{yuklu:true,kisi:true}}, {tip:'transpalet',x:10.2,z:11.0,ry:2.2,o:{}},
    {id:'tk',tip:'toplama',x:-20,z:-17.35,o:{kisi:true}}, {tip:'toplama',x:-20.1,z:-6.7,o:{}}, {id:'ty',tip:'toplayici',x:-21.2,z:-7.42,ry:PI/2,o:{adres:'A03-015-01',araba:-2.2}},
    {id:'su',tip:'sorterUrun',x:26.5,z:6.8,ry:-PI/2,o:{goz:20,kat:2,besleme:1,kapama:2,faz:0}});
  zincir(y, y[y.length-1], [['konveyor',{boy:1}],['desi',{},'ds'],['konveyor',{boy:1.2}]]);
  [-24,-8,8,22].forEach(function(x){ y.push({tip:'kolon',x:x,z:-2.85},{tip:'kolon',x:x,z:9.9}); });
  /* sorter'sız küçük hat: paketleme → desi (sol duvar) */
  y.push({tip:'paketleme',x:-30.4,z:0.5,ry:-PI/2,o:{faz:0}}, {tip:'konveyor',x:-30.4,z:2.8,ry:-PI/2,o:{boy:2,faz:2.6}}, {tip:'desi',x:-30.4,z:5.5,ry:-PI/2,o:{faz:4.6}}, {tip:'konveyor',x:-30.4,z:7.95,ry:-PI/2,o:{boy:1.5,faz:8}},
    {tip:'istif',x:-3.5,z:11.8,ry:0.5,o:{yuklu:true,kisi:true}}, {tip:'insan',x:-25.0,z:8.9,ry:-0.7,o:{poz:'ayakta',rol:'amir'}}, {tip:'kafes',x:-22.5,z:10.2,ry:0.3,o:{}},
    {tip:'toplama',x:-28.2,z:-1.3,o:{}}, {tip:'masa',x:-26.6,z:7.6,ry:PI,o:{kisi:true}}, {tip:'konteyner',x:-27.6,z:3.6,ry:PI/2,o:{}}, {tip:'kasaYigini',x:30.6,z:20.4,o:{}}, {tip:'hazirMasa',x:-24.2,z:1.2,ry:PI/2,o:{}},
    {tip:'fens',x:-28.4,z:10.7,o:{boy:7}}, {tip:'fens',x:-24.9,z:13.2,ry:-PI/2,o:{boy:5}}, {tip:'sosyal',x:-28.4,z:13.0,o:{en:6}}, {tip:'ofis',x:-28.9,z:19.2,ry:PI,o:{en:6,boy:4}});
  return y; }
var kayitli=null; try{ HAM=localStorage.getItem(DEPO); kayitli=JSON.parse(HAM||'null'); }catch(e){}
if(!GOMULU){ yukle(Array.isArray(kayitli)&&kayitli.length?kayitli:varsayilan()); TEMEL=satirlar(); }
var rafPaleti=yukluPalet(1.0,0xc79a66); rafPaleti.position.set(-15.4,6.15,-13.95); rafPaleti.visible=false; scene.add(rafPaleti);

/* ================= 7. Kamera ================= */
var K={hedef:new T.Vector3(0,2,-4), r:62, th:0.55, ph:0.95}, istek=null, takip=null, v3=new T.Vector3();
function kameraKoy(){ K.ph=Math.max(0.12,Math.min(1.53,K.ph)); K.r=Math.max(2.5,Math.min(K_RMAX,K.r));
  kamera.position.set(K.hedef.x+K.r*Math.sin(K.ph)*Math.sin(K.th), K.hedef.y+K.r*Math.cos(K.ph), K.hedef.z+K.r*Math.sin(K.ph)*Math.cos(K.th)); kamera.lookAt(K.hedef); }
var GORUNUM=[
  {ad:__('Genel'), h:[0,2,-4], r:62, th:0.55, ph:0.95, bilgi:('' + __('{0}Genel görünüm.{1} Solda geniş koridorlu A bölgesi, sağda dar koridorlu VNA bölgesi, önde rampalar, sağ duvarda sevk hattı.', ['<b>', '</b>']))},
  {ad:__('Raf koridoru'), h:[-14,3.2,-11.9], r:15, th:1.57, ph:1.42, bilgi:('<b>A02 koridoru.</b> ' + __('3,0 m koridor, 2,7 m göz, gözde 3 euro palet, 5 kat; kirişlerde barkodlu adres etiketleri (koridor-sıra-kat).'))},
  {ad:__('Forklift'), id:'fl', y:1.2, r:7.5, th:0.7, ph:1.2, bilgi:('' + __('{0}Denge ağırlıklı forklift.{1} Rampa ile raf arası taşıma; yük alçakta, direk geriye yatık.', ['<b>', '</b>']))},
  {ad:__('Reach truck'), id:'rt', y:2.6, r:11, th:1.6, ph:1.2, bilgi:('' + __('{0}Reach truck.{1} Destek kolları arasında uzanan direk; 6,15 m kattaki palete çalışıyor.', ['<b>', '</b>']))},
  {ad:'VNA', id:'vn', y:function(n){ return 1.6+(n.g.lift||0)*0.75; }, r:9.5, th:1.57, ph:1.2, bilgi:('' + __('{0}VNA (dar koridor).{1} 1,8 m koridor, 6 kat; kabin yükle birlikte yükselir, çatallar yana döner.', ['<b>', '</b>']))},
  {ad:__('El transpaleti'), id:'tp', y:0.5, r:4.2, th:2.45, ph:1.15, bilgi:('' + __('{0}El transpaleti.{1} Sevkiyat hazırlık alanında zemin seviyesinde palet taşıma.', ['<b>', '</b>']))},
  {ad:__('Toplama arabası'), id:'tk', y:1.0, r:5.5, th:1.33, ph:1.12, bilgi:('' + __('{0}Toplama arabası.{1} 2 katlı, 3 alt + 3 üst 6 kolilik; toplayıcı A01 koridorunda yürüyerek topluyor.', ['<b>', '</b>']))},
  {ad:__('Toplayıcı'), h:[-21.0,1.25,-7.3], r:4.2, th:1.15, ph:1.15, bilgi:('' + __('{0}Toplayıcı.{1} El terminaliyle adres etiketini okutur, açık koliden ürün alır, ürünü okutur, arabadaki koliye koyar. Balon terminal ekranını gösterir.', ['<b>', '</b>']))},
  {ad:__('Paketleme'), h:[-29.6,1.0,2.6], r:7.5, th:1.2, ph:1.15, bilgi:('' + __('{0}Paketleme istasyonu.{1} Sorter yoksa arabayla gelen ürün burada kolilenir, personel bantlar; koli desi istasyonuna gider.', ['<b>', '</b>']))},
  {ad:__('Ofis + sosyal alan'), h:[-27.5,1.0,15.5], r:13, th:0.75, ph:1.0, bilgi:('' + __('{0}Ofis ve sosyal alan.{1} Camlı ofis, operasyon masası, tel fensle ayrılmış mola alanı; ana yol boyunca kolonlar.', ['<b>', '</b>']))},
  {ad:__('Sorter'), id:'su', y:1.7, r:15, th:-1.15, ph:1.0, bilgi:('' + __('{0}Sorter (ürün ayrıştırma).{1} Öbek toplanan ürün beslemeden bantla çıkar, taşıyıcıyla döner, kendi gözünde koliye düşer. İki katın şutları da zemine iner; dolan koli kapanıp alttaki çıkış bandına itilir.', ['<b>', '</b>']))},
  {ad:__('Konveyör + desi'), id:'ds', y:1.0, r:7, th:-1.15, ph:1.2, bilgi:('' + __('{0}Konveyör ve desi istasyonu.{1} Sorterdan çıkan kapalı koli ölçülür ve tartılır; ekran geçen kolinin desisini gösterir.', ['<b>', '</b>']))},
  {ad:__('Üstten plan'), h:[0,0,-1], r:74, th:0, ph:0.13, bilgi:('' + __('{0}Üstten plan.{1} WDL\'deki 2B yerleşimle aynı bakış.', ['<b>', '</b>']))}
];
var navK=document.getElementById('kameralar'), navP=document.getElementById('paketler'), secimEl=document.getElementById('secim'), bilgi=document.getElementById('bilgi');
function dugme(par, yazi, fn, sinif){ var b=document.createElement('button'); b.type='button'; b.textContent=yazi; if(sinif) b.className=sinif; b.addEventListener('click',fn); par.appendChild(b); return b; }
function gorunumKur(){ navK.innerHTML=''; GORUNUM.forEach(function(g,i){ dugme(navK,g.ad,function(){ sec(i); }).setAttribute('aria-pressed','false'); }); }
gorunumKur();
function sec(i){ var g=GORUNUM[i], n=g.id?KIMLIK[g.id]:null; if(g.id&&!n){ g=GORUNUM[0]; i=0; }
  takip=n?{n:n,y:g.y}:null; istek={h:g.h?new T.Vector3(g.h[0],g.h[1],g.h[2]):null, r:g.r, th:g.th, ph:g.ph};
  bilgi.innerHTML=g.bilgi; Array.prototype.forEach.call(navK.children,function(b,j){ b.setAttribute('aria-pressed', j===i?'true':'false'); }); }

/* ================= 8. Düzenleme: paket ekle, seç, sürükle, döndür, sil ================= */
var duzen=false, secili=null, cerceve=null, isin=new T.Raycaster(), fare=new T.Vector2(), zeminD=new T.Plane(new T.Vector3(0,1,0),0);
var IPUCU='' + __('{0}Düzenleme.{1} {2}Alttan paket seç, ekranın ortasına eklenir. Pakete dokunarak seç, seçiliyken sürükle. Konveyör seçiliyken “Ucuna” düğmeleri hattı uzatır.', ['<b>', '</b>', GOMULU?(__('Raf, koridor, duvar gibi plan nesneleri Depo Yerleşimi ekranında düzenlenir; burada ekipman, hat ve personel eklenir.') + ' '):'']);
function isinKur(e){ var r=tuval.getBoundingClientRect(); fare.set((e.clientX-r.left)/r.width*2-1, -(e.clientY-r.top)/r.height*2+1); isin.setFromCamera(fare,kamera); }
function vurulan(e){ isinKur(e); var v=isin.intersectObjects(NESNE.filter(function(n){ return !n.plan; }).map(function(n){ return n.g; }), true);
  for(var i=0;i<v.length;i++){ var o=v[i].object; if(!o.visible) continue; while(o&&!o.userData.nesne) o=o.parent; if(o) return o.userData.nesne; } return null; }
function zeminNoktasi(e){ isinKur(e); var p=new T.Vector3(); return isin.ray.intersectPlane(zeminD,p)?p:null; }
function sinirla(n){ n.x=Math.max(BINA.x1+0.5,Math.min(BINA.x2-0.5,Math.round(n.x*20)/20)); n.z=Math.max(BINA.z1+0.5,Math.min(BINA.z2-0.5,Math.round(n.z*20)/20)); n.g.position.set(n.x,n.y||0,n.z); n.g.rotation.y=n.ry; }
function degisti(n){ n.sen=false; kaydet(); }
function ucunaEkle(n,tip,ek,don){ var o=kopya(PAKET[tip].o), e=hatCikis(n.tip,n.o), w=dunya(n,e), k; for(k in (ek||{})) o[k]=ek[k]; if(!HAT[tip].fens) o.faz=(n.o.faz||0)+e.yol;
  var ry=n.ry+e.ry+(don||0), d=dunya({x:0,z:0,ry:ry},hatGiris(tip,o)); return ekle({tip:tip,x:w.x-d.x,z:w.z-d.z,ry:ry,o:o}); }
function sec2(n){ if(cerceve){ cerceve.parent&&cerceve.parent.remove(cerceve); cerceve=null; } secili=n; secimEl.innerHTML='';
  if(!n){ secimEl.hidden=true; if(duzen) bilgi.innerHTML=IPUCU; return; }
  cerceve=new T.Box3Helper(n.g.userData.sinir, 0xf5b301); n.g.add(cerceve);
  var P=PAKET[n.tip], ad=document.createElement('span'); ad.className='ad'; ad.textContent=n.o.cift?__('Çift raf'):P.ad; secimEl.appendChild(ad);
  dugme(secimEl,'⟲ 15°',function(){ n.ry+=PI/12; sinirla(n); degisti(n); }); dugme(secimEl,'⟳ 90°',function(){ n.ry-=PI/2; sinirla(n); degisti(n); });
  (P.ayar||[]).forEach(function(a){
    function uygula(v){ var hat=HAT[n.tip], g1=hat?dunya(n,hatGiris(n.tip,n.o)):null; n.o[a.k]=v; if(hat){ var g2=dunya(n,hatGiris(n.tip,n.o)); n.x+=g1.x-g2.x; n.z+=g1.z-g2.z; } kur(n); degisti(n); sec2(n); }   // hat parçasında giriş ucu yerinde kalır
    if(a.sec){ var ix=0; a.sec.forEach(function(q,i){ if(q[0]===n.o[a.k]) ix=i; }); dugme(secimEl,a.ad+': '+a.sec[ix][1]+' ⇄',function(){ uygula(a.sec[(ix+1)%a.sec.length][0]); }); return; }
    var k=document.createElement('span'); k.className='ayar'; var d=document.createElement('span'); d.textContent=a.ad+': '+(n.o[a.k]==null?a.min:n.o[a.k]); k.appendChild(d);
    function oyna(s){ var v=Math.max(a.min,Math.min(a.max,(n.o[a.k]==null?a.min:n.o[a.k])+s*(a.adim||1))); if(v!==n.o[a.k]) uygula(v); }
    dugme(k,'−',function(){ oyna(-1); }).setAttribute('aria-label',__('{0} azalt', [a.ad])); dugme(k,'+',function(){ oyna(1); }).setAttribute('aria-label',__('{0} artır', [a.ad])); secimEl.appendChild(k); });
  if(HAT[n.tip]&&!HAT[n.tip].son){ var ul=document.createElement('span'); ul.className='ad'; ul.textContent='Ucuna:'; secimEl.appendChild(ul);
    (HAT[n.tip].fens ? [[__('+ Düz'),'fens'],[__('+ Sola köşe'),'fens',null,PI/2],[__('+ Sağa köşe'),'fens',null,-PI/2]]
      : [[__('+ Düz'),'konveyor'],[__('+ Sola dön'),'donemec',{yon:1}],[__('+ Sağa dön'),'donemec',{yon:-1}],[__('+ Paketleme'),'paketleme'],[__('+ Desi'),'desi'],[__('+ Sevk şutları'),'sorter']]).forEach(function(q){
      dugme(secimEl,q[0],function(){ var m=ucunaEkle(n,q[1],q[2],q[3]); kaydet(); K.hedef.set(m.x,1,m.z); sec2(m); }); }); }
  dugme(secimEl,__('Kopyala'),function(){ var y=ekle({tip:n.tip,x:n.x+1.5,z:n.z+1.5,ry:n.ry,o:n.o}); if(y.o.tohum) y.o.tohum+=97; sinirla(y); kaydet(); sec2(y); });
  dugme(secimEl,__('Sil'),function(){ cikar(n); kaydet(); sec2(null); },'tehlike');
  secimEl.hidden=false; bilgi.innerHTML='<b>' + ad.textContent + '</b> ' + __('seçili. Sürükleyerek taşı; alttaki düğmelerle döndür, kopyala ya da sil.'); }
Object.keys(PAKET).forEach(function(tip){ var P=PAKET[tip]; if(P.gizli) return; dugme(navP,'+ '+P.ad,function(){ var o=kopya(P.o); if((P.tip||tip)==='raf') o.tohum=1+((Math.random()*9000)|0);
  var n=ekle({tip:P.tip||tip,x:K.hedef.x,z:K.hedef.z,ry:0,o:o}); sinirla(n); kaydet(); sec2(n); }); });
dugme(navP,__('Yerleşimi kopyala (JSON)'),function(){ var s=JSON.stringify(yerlesim()); try{ navigator.clipboard.writeText(s).then(function(){ bilgi.innerHTML='' + __('{0}Kopyalandı.{1} {2} paketlik yerleşim panoda.', ['<b>', '</b>', NESNE.length]); },function(){ bilgi.innerHTML=__('Pano izni verilmedi; yerleşim bu tarayıcıda kayıtlı duruyor.'); }); }catch(e){ bilgi.innerHTML=__('Pano kullanılamıyor; yerleşim bu tarayıcıda kayıtlı duruyor.'); } },'yardimci');
var sifirSayac=0; dugme(navP,GOMULU?__('Eklediklerimi sil'):__('Örnek yerleşime dön'),function(){ if(++sifirSayac<2){ bilgi.innerHTML=('' + __('{0}Emin misiniz?{1} Yaptığınız değişiklikler silinir. Onaylamak için bir kez daha dokunun.', ['<b>', '</b>'])); return; }
  sifirSayac=0; sec2(null); if(GOMULU){ NESNE.filter(function(n){ return !n.plan; }).forEach(cikar); kaydet(); bilgi.innerHTML=__('3B\'de eklenen paketler silindi; plan nesneleri duruyor.'); return; }
  try{ localStorage.removeItem(DEPO); }catch(e){} yukle(varsayilan()); HAM=null; TEMEL=satirlar(); bilgi.innerHTML=__('Örnek yerleşim geri yüklendi.'); },'yardimci');
var dzD=document.getElementById('duzenle');
dzD.addEventListener('click',function(){ duzen=!duzen; dzD.setAttribute('aria-pressed',duzen?'true':'false'); dzD.textContent=duzen?__('✓ Bitti'):__('✎ Düzenle'); navK.hidden=duzen; navP.hidden=!duzen; sifirSayac=0;
  if(duzen){ takip=null; istek=null; bilgi.innerHTML=IPUCU; } else { sec2(null); bilgi.innerHTML=GORUNUM[0].bilgi; } });

/* alt şeritler: oklar, fare tekerleği ve fareyle sürükleme ile yana kayar (dokunmatikte parmakla zaten kayar) */
function seritKur(el){ var bas=null, kaydi=false;
  el.addEventListener('wheel',function(e){ if(Math.abs(e.deltaY)>Math.abs(e.deltaX)){ el.scrollLeft+=e.deltaY; e.preventDefault(); } },{passive:false});
  el.addEventListener('pointerdown',function(e){ if(e.pointerType==='mouse'&&e.button===0){ bas={x:e.clientX,s:el.scrollLeft}; kaydi=false; } });
  window.addEventListener('pointermove',function(e){ if(bas){ var d=e.clientX-bas.x; if(Math.abs(d)>5) kaydi=true; if(kaydi) el.scrollLeft=bas.s-d; } });
  window.addEventListener('pointerup',function(){ bas=null; });
  el.addEventListener('click',function(e){ if(kaydi){ e.stopPropagation(); e.preventDefault(); kaydi=false; } },true); }
[navK,navP,secimEl].forEach(seritKur);
function okKaydir(y){ var el=duzen?navP:navK; el.scrollBy({left:y*Math.max(160,el.clientWidth*0.7),behavior:'smooth'}); }
document.getElementById('okSol').addEventListener('click',function(){ okKaydir(-1); }); document.getElementById('okSag').addEventListener('click',function(){ okKaydir(1); });

/* dokunma ve fare: tek parmak döndür, iki parmak yakınlaştır/kaydır, tekerlek yakınlaştır, sağ tuş kaydır */
var parmak={}, sonAra=0, sonOrta=null, surukle=null, basla=null;
function kaydir(dx,dy){ var s=K.r*0.0016; v3.set(Math.cos(K.th),0,-Math.sin(K.th)).multiplyScalar(-dx*s); K.hedef.add(v3); v3.set(Math.sin(K.th),0,Math.cos(K.th)).multiplyScalar(-dy*s); K.hedef.add(v3); takip=null; }
tuval.addEventListener('pointerdown',function(e){ tuval.setPointerCapture(e.pointerId); parmak[e.pointerId]={x:e.clientX,y:e.clientY,b:e.button,s:e.shiftKey}; istek=null; sonAra=0; sonOrta=null; basla={x:e.clientX,y:e.clientY,oynadi:false};
  surukle=null; if(duzen&&secili&&Object.keys(parmak).length===1&&vurulan(e)===secili){ var p=zeminNoktasi(e); if(p) surukle={dx:secili.x-p.x,dz:secili.z-p.z}; } });
tuval.addEventListener('pointermove',function(e){ var p=parmak[e.pointerId]; if(!p) return; var dx=e.clientX-p.x, dy=e.clientY-p.y; p.x=e.clientX; p.y=e.clientY;
  if(basla&&Math.hypot(e.clientX-basla.x,e.clientY-basla.y)>7) basla.oynadi=true; var ids=Object.keys(parmak);
  if(ids.length===1){ if(surukle){ var z=zeminNoktasi(e); if(z&&basla.oynadi){ secili.x=z.x+surukle.dx; secili.z=z.z+surukle.dz; sinirla(secili); secili.sen=false; } }
    else if(p.b===2||p.s) kaydir(dx,dy); else { K.th-=dx*0.006; K.ph-=dy*0.006; } }
  else if(ids.length===2){ surukle=null; var a=parmak[ids[0]], b=parmak[ids[1]], ara=Math.hypot(a.x-b.x,a.y-b.y), ox=(a.x+b.x)/2, oy=(a.y+b.y)/2;
    if(sonAra){ K.r*=sonAra/ara; kaydir(ox-sonOrta.x,oy-sonOrta.y); } sonAra=ara; sonOrta={x:ox,y:oy}; } });
function birak(e){ if(!parmak[e.pointerId]) return; delete parmak[e.pointerId]; sonAra=0; sonOrta=null;
  if(surukle&&basla&&basla.oynadi) kaydet(); else if(duzen&&basla&&!basla.oynadi&&e.type==='pointerup') sec2(vurulan(e)); surukle=null; }
tuval.addEventListener('pointerup',birak); tuval.addEventListener('pointercancel',birak);
tuval.addEventListener('wheel',function(e){ e.preventDefault(); K.r*=Math.exp(e.deltaY*0.0012); istek=null; },{passive:false});
tuval.addEventListener('contextmenu',function(e){ e.preventDefault(); });

/* ================= 9. Hareket ================= */
function ara(p,k){ for(var i=1;i<k.length;i++) if(p<=k[i][0]){ var a=k[i-1], b=k[i], t=(p-a[0])/(b[0]-a[0]); t=t*t*(3-2*t); return a[1]+(b[1]-a[1])*t; } return k[k.length-1][1]; }
var azalt=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches, oynuyor=!azalt, zaman=6, saat=new T.Clock(), hd=document.getElementById('hareket');
function hdYaz(){ hd.textContent=oynuyor?'⏸':'▶'; hd.setAttribute('aria-pressed',oynuyor?'true':'false'); hd.setAttribute('aria-label',oynuyor?__('Hareketi durdur'):__('Hareketi başlat')); }
hd.addEventListener('click',function(){ oynuyor=!oynuyor; hdYaz(); }); hdYaz();
var Lraf=6.15, Les=Lraf+CATAL_PAY-CATAL_UST;
function sen(id){ var n=KIMLIK[id]; return n&&n.sen?n:null; }
function canlandir(t){ var n, g;
  NESNE.forEach(function(q){ if(q.g.guncelle) q.g.guncelle(t); });
  if((n=sen('fl'))){ g=n.g; var vx=19.5*0.11*Math.cos(t*0.11), vz=1.2*0.22*Math.cos(t*0.22); g.position.set(19.5*Math.sin(t*0.11),0,3.4+1.2*Math.sin(t*0.22)); g.rotation.y=Math.atan2(-vz*(vx>=0?1:-1),Math.abs(vx)+0.6); }
  if((n=sen('rt'))&&n.g.uzan){ g=n.g; g.position.z=-11.41; var p=(t%24)/24;                                   // paleti 4. kata koy, boş çekil, geri al, indir
    g.kaldir(ara(p,[[0,0.2],[0.06,0.2],[0.3,Lraf+0.2],[0.4,Lraf+0.2],[0.44,Les],[0.46,Les-0.06],[0.56,Les-0.06],[0.58,Les],[0.62,Lraf+0.2],[0.7,Lraf+0.2],[0.94,0.2],[1,0.2]]));
    g.uzan(ara(p,[[0,0],[0.3,0],[0.4,1.2],[0.46,1.2],[0.5,0.35],[0.52,0.35],[0.56,1.2],[0.62,1.2],[0.7,0],[1,0]])); var rafta=p>0.44&&p<0.58; g.yuk.visible=!rafta; rafPaleti.visible=rafta; } else rafPaleti.visible=false;
  if((n=sen('vn'))){ n.g.position.x=17+9*Math.sin(t*0.09); if(n.g.kaldir) n.g.kaldir(4.6+4.3*Math.sin(t*0.13+1)); }
  if((n=sen('tk'))){ g=n.g; var u=(t%60)/60, tx, ty, yuru=1;                   // A01 koridorunda gidiş-dönüş
    if(u<0.46){ tx=-25+20*u/0.46; ty=0; } else if(u<0.5){ tx=-5; ty=PI*(u-0.46)/0.04; yuru=0.3; } else if(u<0.96){ tx=-5-20*(u-0.5)/0.46; ty=PI; } else { tx=-25; ty=PI*(1+(u-0.96)/0.04); yuru=0.3; }
    g.position.x=tx; g.rotation.y=ty; if(g.kisi){ if(g.kisi.adim) g.kisi.adim(yuru); else { var ad=Math.sin(t*5.2)*0.42*yuru; g.kisi.bacak[0].rotation.z=ad; g.kisi.bacak[1].rotation.z=-ad; } } }
}

/* ================= 10. Döngü ================= */
function boyut(){ var w=tuval.clientWidth, h=tuval.clientHeight; renderer.setSize(w,h,false); kamera.aspect=w/h; kamera.fov=w<h?62:48; kamera.updateProjectionMatrix(); }
window.addEventListener('resize',boyut); boyut();
function kare(){ requestAnimationFrame(kare); var dt=Math.min(saat.getDelta(),0.1); if(oynuyor) zaman+=dt; canlandir(zaman); var f=1-Math.exp(-dt*5);
  if(takip){ if(NESNE.indexOf(takip.n)<0) takip=null; else { takip.n.g.getWorldPosition(v3); v3.y=typeof takip.y==='function'?takip.y(takip.n):takip.y; K.hedef.lerp(v3,Math.min(1,f*1.6)); } }
  if(istek){ if(istek.h) K.hedef.lerp(istek.h,f); var dth=istek.th-K.th; dth=Math.atan2(Math.sin(dth),Math.cos(dth)); K.th+=dth*f; K.ph+=(istek.ph-K.ph)*f; K.r+=(istek.r-K.r)*f;
    if(Math.abs(dth)<0.002&&Math.abs(istek.r-K.r)<0.02&&Math.abs(istek.ph-K.ph)<0.002) istek=null; }
  kisiGuncelle(oynuyor?dt:0); kameraKoy(); renderer.render(scene,kamera); }
sec(0); K.r=istek.r; K.th=istek.th; K.ph=istek.ph; istek=null;
/* ================= 11. WDL bağlantısı (gömülü kullanım) =================
   WDL bu sayfayı ?wdl=1 ile bir çerçevede açar ve postMessage ile konuşur:
     WDL → 3B  {wdl3b:1, is:'plan', sahne, ekler}   plan nesneleri (kilitli) + kullanıcının 3B'de eklediği paketler
     WDL → 3B  {wdl3b:1, is:'tur', ...}             toplama turundaki anlık konum, doluluk, durak
     3B → WDL  {wdl3b:1, is:'hazir'}                sayfa hazır, plan bekliyor
     3B → WDL  {wdl3b:1, is:'ek', liste}            eklenen paketler değişti (WDL saklar) */
var PLAN=null, rotaG=null;
function esc(s){ return String(s).replace(/[&<>"]/g,function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]; }); }
function rotaCiz(nokta, durak, kot){ if(rotaG){ scene.remove(rotaG); rotaG=null; } if(!nokta||nokta.length<2) return; rotaG=new T.Group(); rotaG.position.y=kot||0; var P=[], I=[];
  for(var i=1;i<nokta.length;i++){ var a=nokta[i-1], b=nokta[i], dx=b[0]-a[0], dz=b[1]-a[1], L=Math.hypot(dx,dz); if(L<1e-6) continue; var nx=-dz/L*0.07, nz=dx/L*0.07, k=P.length/3;
    P.push(a[0]+nx,0.03,a[1]+nz, a[0]-nx,0.03,a[1]-nz, b[0]-nx,0.03,b[1]-nz, b[0]+nx,0.03,b[1]+nz); I.push(k,k+1,k+2,k,k+2,k+3); }
  var geo=new T.BufferGeometry(); geo.setAttribute('position',new T.Float32BufferAttribute(P,3)); geo.setIndex(I);
  rotaG.add(new T.Mesh(geo,new T.MeshBasicMaterial({color:0xff5a1f,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-6,polygonOffsetUnits:-6})));
  var dg=new T.CircleGeometry(0.2,18), dm=new T.MeshBasicMaterial({color:0xffffff,polygonOffset:true,polygonOffsetFactor:-8,polygonOffsetUnits:-8});
  (durak||[]).forEach(function(p){ var m=new T.Mesh(dg,dm); m.rotation.x=-PI/2; m.position.set(p[0],0.034,p[1]); rotaG.add(m); });
  scene.add(rotaG); }
function planGorunum(s){ var cap=Math.max(s.w,s.d); GORUNUM.length=0;
  GORUNUM.push({ad:__('Genel'), h:[0,2,0], r:cap*0.78+8, th:0.55, ph:0.95, bilgi:'<b>'+esc(s.ad)+'.</b> '+esc(s.ozet||'')+(s.renk==='occupancy'?(' · ' + __('{0}Doluluk:{1} gri sıfır stok, açık mavi stoklu, koyu mavi dolu, kırmızı kapasite aşımı.', ['<b>', '</b>'])):s.renk==='heat'?(' · ' + __('{0}Isı:{1} koyu turuncu = çok toplanan adres (sipariş satırı).', ['<b>', '</b>'])):'')});
  if(s.koridor) GORUNUM.push({ad:__('Koridor {0}', [s.koridor.kod]), h:[s.koridor.x,2.6+(s.koridor.y||0),s.koridor.z], r:Math.min(24,s.koridor.boy*0.5+5), th:s.koridor.th, ph:1.4, bilgi:'' + __('{0}{1} koridoru.{2} Kirişlerdeki etiketler WDL adres kodlarıdır; paletler ve koliler stok setinden gelir.', ['<b>', esc(s.koridor.kod), '</b>'])});
  GORUNUM.push({ad:__('Toplayıcıyı izle'), id:'tur', y:1.2, r:9.5, th:0.9, ph:0.62, bilgi:('' + __('{0}Toplama turu.{1} Toplayıcı WDL\'de hesaplanan rotayı yürür. Arabadaki yük, toplanan ürünlerin hacmi kadar artar.', ['<b>', '</b>']))});
  GORUNUM.push({ad:__('Üstten plan'), h:[0,0,0.01], r:cap*1.05+6, th:0, ph:0.13, bilgi:('' + __('{0}Üstten plan.{1} WDL\'deki 2B yerleşimle aynı bakış.', ['<b>', '</b>']))});
  gorunumKur(); }
function planYukle(s, ekler){ var ilk=!PLAN||PLAN.w!==s.w||PLAN.d!==s.d||PLAN.h!==s.h||PLAN.ad!==s.ad||PLAN.kat!==s.kat; PLAN=s; KOLI_SINIR=s.koliSinir>0?s.koliSinir:16; BINA.x1=-s.w/2; BINA.x2=s.w/2; BINA.z1=-s.d/2; BINA.z2=s.d/2; BINA.h=Math.max(6,s.h||10); binaKur(false);
  sec2(null); rotaCiz(null); NESNE.slice().forEach(cikar);
  s.nesne.forEach(function(k){ if(PAKET[k.tip]){ k.plan=true; ekle(k); } });
  (ekler||[]).forEach(function(k){ if(PAKET[k.tip]&&!PAKET[k.tip].gizli){ k.plan=false; ekle(k); } });
  document.querySelector('#ust .etiket').textContent=s.ad+(s.kat?' · '+s.kat:''); planGorunum(s);
  if(ilk){ sec(0); K.r=istek.r; K.th=istek.th; K.ph=istek.ph; K.hedef.copy(istek.h); istek=null; } else bilgi.innerHTML=GORUNUM[0].bilgi; }   // aynı plan yeniden çizilirken kamera yerinde kalır
/* d.kisiler: [{id, x,z,y, ry, yuru, dolu, durak, bak, kat, ilerleme}] — tek turda bir, vardiya oynatmada birkaç toplayıcı. İlk toplayıcının kimliği 'tur'dur (kamera onu izler). */
function turAn(d){ var eski=NESNE.filter(function(n){ return n.tip==='tur'; });
  if(d.bitir){ eski.forEach(cikar); rotaCiz(null); return; }
  if(d.rota!==undefined) rotaCiz(d.rota, d.duraklar, d.rotaY);
  var var_={}; (d.kisiler||[]).forEach(function(q){ var n=KIMLIK[q.id]; var_[q.id]=1;
    if(!n) n=ekle({tip:'tur',id:q.id,x:q.x,z:q.z,ry:q.ry||0,o:{},plan:true});
    n.x=q.x; n.z=q.z; n.y=q.y||0; if(q.ry!=null) n.ry=q.ry; n.g.position.set(n.x,n.y,n.z); n.g.rotation.y=n.ry;
    n.o.dolu=q.dolu; n.o.yuru=q.yuru; n.o.durak=q.durak||null; n.o.bak=q.bak; n.o.kat=q.kat; n.o.ilerleme=q.ilerleme; n.o.ry=n.ry; n.g.ayarla(n.o); });
  eski.forEach(function(n){ if(!var_[n.id]) cikar(n); });
  if(d.izle){ GORUNUM.forEach(function(g,i){ if(g.id==='tur') sec(i); }); } }
window.addEventListener('message',function(e){ if(e.source!==window.parent||!e.data||e.data.wdl3b!==1) return; if(HEDEF!=='*'&&e.origin!==HEDEF) return; var d=e.data;
  try{ if(d.is==='plan') planYukle(d.sahne,d.ekler); else if(d.is==='tur'&&PLAN) turAn(d); }
  catch(err){ bilgi.textContent=__('Plan çizilemedi: {0}', [err.message]); throw err; } });
Promise.all(['PalletJackB','DeskC','TrashCanC',__('Bucket')].map(modelYukle).concat(PF.map(glbYukle))).then(function(){ 
  NESNE.forEach(function(n){ if(n.tip!=='raf'&&!(n.plan&&n.tip!=='kolon'&&n.tip!=='tur')){ delete n.g.userData.sinir; kur(n); } }); if(secili) sec2(secili); window.WDL3B.modelHazir=Object.keys(MODEL); });
yukEl.remove(); kare();
if(GOMULU){ document.querySelector('#ust .etiket').textContent=__('Plan bekleniyor…'); window.parent.postMessage({wdl3b:1,is:'hazir'},HEDEF); }
/* dışarıdan kullanım (WDL bağlantısı ve test): paket kataloğu, yerleşim okuma/yazma */
window.WDL3B={planYukle:planYukle, turAn:turAn, PAKET:PAKET, ekle:function(k){ var n=ekle(k); kaydet(); return n; }, yerlesim:yerlesim, yukle:yukle, sec:sec, K:K,
  dur:function(t){ oynuyor=false; zaman=t; hdYaz(); }, ucunaEkle:ucunaEkle, NESNE:NESNE, bak:function(h,r,th,ph){ takip=null; istek=null; K.hedef.set(h[0],h[1],h[2]); K.r=r; K.th=th; K.ph=ph; }};
})();
