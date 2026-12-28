// Runs the layout on random landscapes (a topic stands for a REST call too) and checks the result.   node test/landscape-layout-fuzz.mjs
// Checks: boxes don't overlap, no line runs through a box, lines end on their service,
// no line is missing, duplicated or doubles back.
import fs from 'node:fs';
const src=fs.readFileSync(new URL('../lib/microservice-landscape.js',import.meta.url),'utf8');
// The layout is private to the script, so cut it out between these two markers.
const body=src.slice(src.indexOf("const PORT_SPACING"),src.indexOf("  // ───────────────────────────── Elements"));
const layout=new Function(body+';return layout')();
let seed=1; const R=n=>{seed=(seed*48271)%2147483647;return seed%n};
let bad={},maxMs=0,runs=2000;
const fail=(k,i)=>{(bad[k]??=[]).push(i)};
for(let i=0;i<runs;i++){
  const n=1+R(14),m=R(14);
  const ss=Array.from({length:n},(_,k)=>({id:'s'+k,w:150+R(120),h:40+R(200),col:R(12)==0?1+R(5):0}));
  const pick=k=>[...new Set(Array.from({length:k},()=>'s'+R(n)))];
  const ts=Array.from({length:m},(_,k)=>{let f=pick(R(3)),t=pick(R(4));if(!f.length&&!t.length)f=['s0'];return{id:'t'+k,w:70+R(100),h:22,from:f,to:t}});
  const t0=performance.now(); const L=layout(ss,ts); maxMs=Math.max(maxMs,performance.now()-t0);
  const N=[...L.nodes];
  for(const [,b] of N) if(![b.x,b.y,b.w,b.h].every(Number.isFinite)||b.x<0||b.y<0||b.x+b.w>L.width+1||b.y+b.h>L.height+1) fail('bounds',i);
  for(let a=0;a<N.length;a++)for(let b=a+1;b<N.length;b++){const p=N[a][1],q=N[b][1];if(p.x<q.x+q.w&&q.x<p.x+p.w&&p.y<q.y+q.h&&q.y<p.y+p.h)fail('overlap',i)}
  if(L.edges.length!==ts.reduce((a,t)=>a+t.from.length+t.to.length,0)) fail('edgecount',i);
  if(new Set(L.edges.map(e=>e.d)).size!==L.edges.length) fail('duplicate line',i);
  for(const e of L.edges){
    const tok=e.d.match(/[MHC]|-?[\d.]+(?:e-?\d+)?/g); let x,y,j=0,pts=[],lastDx=0; const line=(X,Y)=>{pts.push([X,Y])};
    const sgn=[];
    while(j<tok.length){const c=tok[j++];
      if(c=='M'){x=+tok[j++];y=+tok[j++];line(x,y)}
      else if(c=='H'){const X=+tok[j++];if(X!==x)sgn.push(Math.sign(X-x));for(let k=1;k<=20;k++)line(x+(X-x)*k/20,y);x=X}
      else{const [a,b,c2,d2,X,Y]=tok.slice(j,j+=6).map(Number);sgn.push(Math.sign(X-x));for(let k=1;k<=20;k++){const u=k/20,v=1-u;line(v**3*x+3*v*v*u*a+3*v*u*u*c2+u**3*X,v**3*y+3*v*v*u*b+3*v*u*u*d2+u**3*Y)}x=X;y=Y}}
    if(new Set(sgn).size>1) fail('direction flips',i);
    for(const [id,b] of N) if(pts.some(([X,Y])=>X>b.x+1&&X<b.x+b.w-1&&Y>b.y+1&&Y<b.y+b.h-1)) fail('line through box',i);
    const sv=L.nodes.get(e.service),end=e.role=='produces'?pts[0]:pts.at(-1);
    if(end[1]<sv.y||end[1]>sv.y+sv.h||Math.min(Math.abs(end[0]-sv.x),Math.abs(end[0]-sv.x-sv.w))>1) fail('port off box',i);
  }
}
console.log({runs,maxMs:maxMs.toFixed(1),bad:Object.fromEntries(Object.entries(bad).map(([k,v])=>[k,[v.length,v.slice(0,5)]]))});
process.exitCode=Object.keys(bad).length?1:0;
