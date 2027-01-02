part({ title: 'Дошки над капсулою', note: 'Наведи на низ і веди по назвах: дошки випливають з-під капсули.', css: `
.st{position:relative;height:236px;border-radius:20px;background:var(--bg);overflow:hidden;touch-action:pan-y;transition:background .25s}
.pill{position:absolute;bottom:14px;left:50%;display:flex;gap:2px;padding:5px;border-radius:99px;background:var(--pan);border:1px solid var(--panedge);font-size:13px;font-weight:600;white-space:nowrap;opacity:0;transform:translateX(-50%) translateY(8px) scale(.98);filter:blur(calc(var(--mb)*1.6));transition:filter .3s ease-out,opacity .22s,transform .28s var(--ease)}.pill.in{opacity:1;filter:none;transform:translateX(-50%)}
.pill u{position:absolute;left:0;top:5px;bottom:5px;border-radius:99px;background:var(--tint);transition:translate .265s var(--ease),width .265s var(--ease)}.pill button{position:relative;padding:7px 12px;border-radius:99px;display:flex;align-items:center;gap:7px;color:var(--mut)}.pill button.cur{color:var(--ink)}.pill i{width:8px;height:8px;border-radius:50%;background:var(--c)}
canvas{position:absolute;left:calc(50% - 320px);bottom:33px;width:640px;height:200px;cursor:pointer}
.st::after{content:'';position:absolute;left:50%;bottom:7px;width:36px;height:4px;margin-left:-18px;border-radius:2px;background:var(--ink);opacity:0;transition:opacity .25s}.st.hid::after{opacity:.2;transition-delay:.3s}`,
html: `<div class="st"><canvas></canvas><div class="pill"></div></div>`,
run(root) {
const W=640,H=200,CW=176,CH=112,PITCH=192,CX=W/2,CY=H/2,dpr=Math.min(3,devicePixelRatio||1);
const mk=(w,h)=>{const c=document.createElement('canvas');c.width=Math.round(w);c.height=Math.round(h);return c};
const st=root.querySelector('.st'),pill=root.querySelector('.pill'),cv=root.querySelector('canvas');cv.width=W*dpr;cv.height=H*dpr;const g=cv.getContext('2d');
const imgs=['arrival','dune','hobbit','emma','city','runner','solaris','spirited'].map(n=>{const i=new Image;i.src=IMG[n];return i});
const day=()=>Ice.style.theme==='day',on=a=>(day()?'#141c2c':'#ffffff')+a;
// Дошка малюється один раз у картинку.
const R=(c,x,y,w,h,r,f)=>{c.fillStyle=f;c.beginPath();c.roundRect(x,y,w,h,r);c.fill()};
const tile=(c,x,y,w,h,draw)=>{c.save();c.beginPath();c.roundRect(x,y,w,h,6);c.clip();R(c,x,y,w,h,0,day()?'#eef0f4':'#1a2234');c.translate(x,y);draw(c,w,h);c.restore()};
const covers=n=>(c,w,h)=>{for(let i=0;i<4;i++){const im=imgs[n+i],cw=w/4;if(!im.naturalWidth){R(c,i*cw+1,0,cw-1,h,0,['#c9ced2','#d98a3d','#dfe6cf','#8c2323'][i]);continue}const s=Math.max(cw/im.width,h/im.height);c.save();c.beginPath();c.rect(i*cw+(i?1:0),0,cw-(i?1:0),h);c.clip();c.drawImage(im,i*cw+(cw-im.width*s)/2,(h-im.height*s)/2,im.width*s,im.height*s);c.restore()}};
const rows=d=>(c,w,h)=>{for(let i=0;i*15+8<h;i++){const y=8+i*15;R(c,7,y,8,8,2,d?(i==1?'#2f9e6f':on('30')):['#7350a0','#4568a8','#3a8a78'][i%3]);R(c,20,y,(w-29)*[.8,.55,.9,.65,.75][i%5],2.6,1,on('80'));R(c,20,y+5,(w-29)*[.5,.7,.4,.6,.45][i%5],2,1,on('30'))}};
const time=(c,w,h)=>{for(let x=14;x<w;x+=18)R(c,x,0,.6,h,0,on('17'));R(c,10,16,34,14,3,'#4166b4');R(c,52,38,46,14,3,'#34806e');R(c,70,60,34,14,3,'#824e96');R(c,w*.42,0,1.6,h,0,'#8eacff')};
const sun=(c,w,h)=>{c.fillStyle='#f0c15a';c.beginPath();c.arc(w/2,22,8,0,7);c.fill();R(c,w/2-9,38,18,5,2,on('90'));for(const y of [54,65,76])R(c,7,y,8,2.4,1,on('45')),R(c,w-15,y,8,2.4,1,on('80'))};
const ideas=(c,w,h)=>[[6,6,46,34],[58,6,46,50],[110,6,46,26],[6,46,46,46],[58,62,46,30],[110,38,46,46]].forEach(([x,y,a,b])=>{R(c,x,y,a,b,4,day()?'#f6dfe8':'#2e3b58');R(c,x+6,y+7,a-14,2.6,1,on('80'));R(c,x+6,y+13,a-22,2.4,1,on('40'))});
const B=[['Головна','#8eacff',[[0,0,118,100,time],[122,0,42,100,rows()]]],['Хобі','#a0188f',[[0,0,100,58,covers(0)],[104,0,60,58,rows()],[0,62,100,38,rows()],[104,62,60,38,covers(4)]]],['Ідеї','#7c5cf0',[[0,0,164,100,ideas]]],['Daily','#159a76',[[0,0,38,100,sun],[42,0,78,100,rows(1)],[124,0,40,100,rows()]]]];
const card=b=>{const c=mk(CW*dpr,CH*dpr),x=c.getContext('2d');x.scale(dpr,dpr);R(x,0,0,CW,CH,13,day()?'#fcfcfd':'#0f1523');x.strokeStyle=on('1f');x.beginPath();x.roundRect(.5,.5,CW-1,CH-1,12.5);x.stroke();for(const [a,y,w,h,d] of b[2])tile(x,a+6,y+6,w,h,d);return c};
const still=matchMedia('(prefers-reduced-motion: reduce)').matches;
const cl=t=>t<0?0:t>1?1:t,sst=(a,b,v)=>{const t=cl((v-a)/(b-a));return t*t*(3-2*t)};
// Усе рахується в цілих пікселях екрана, тому кружечки й картинка завжди чіткі.
const PW=Math.round(W*dpr),PH=Math.round(H*dpr);cv.width=PW;cv.height=PH;
const align=()=>{cv.style.translate='none';const b=cv.getBoundingClientRect(),s=v=>Math.round(v*dpr)/dpr-v;cv.style.translate=s(b.left)+'px '+s(b.top)+'px'};
align();addEventListener('resize',align);
const DW=Math.round(CW*dpr),DH=Math.round(CH*dpr),cell=Math.max(2,Math.round(4*dpr)),FULL=cell+.6,LEAST=1.45*dpr,EDGE=3,LET=.3;
// Кружечки належать дошці, а не екрану: кожен тримає свій шматочок картинки й возить його з собою.
const dots=B.map(()=>{const l=[];for(let j=0,y=cell>>1;y<DH+cell;j++,y+=cell)for(let i=0,x=cell>>1;x<DW+cell;i++,x+=cell)if((i+j)%2===0){const a=Math.random()*6.283,q=Math.random();l.push({x,y,ax:Math.cos(a),ay:Math.sin(a),far:.6+.7*q,late:Math.random()-.5,k:.05+.07*Math.random(),ph:a,ox:0,oy:0,vx:0,vy:0})}return l});
const read=c=>c.getContext('2d').getImageData(0,0,DW,DH).data;
const out=g.createImageData(PW,PH),op=out.data,cov=new Float32Array(PW*PH),frm=new Float32Array(PW*PH*4),acc=new Float32Array(PW*PH*4),sum=new Float32Array(PW*4+8);
let cards=[],pics=[],wind=0,at=1,goal=1,loose=0,open=1,openGoal=0,last=0,raf=0;
const base=x=>sst(66,284,Math.abs(x-CX));
// Вода штовхає воду: дошки випливають з-під капсули. Усі точки спершу сховані за нею, фронт жене їх угору й у боки,
// вони збиваються в гребінь, а кожна, доїхавши до свого місця, трохи проскакує його й повертається. Зникнення — та сама хвиля назад.
const FROM=H-2,SLOT=.4,WAIT=100,TF=1100+WAIT,FAR=350,AHEAD=230,CREST=24,OVER=7;
const front=t=>FAR*(1-Math.pow(1-Math.max(0,t-WAIT)/(TF-WAIT),1.7)),size=v=>v<0?1.3*sst(-AHEAD,14,v):1+.3*(1-sst(15,90,v));
let T=0,F=0;
const clock=ms=>{T=openGoal?Math.max(0,T-ms*(F>270?9:2.4)):still?TF:Math.min(TF,T+ms);F=front(T);open=1-T/TF;
 // Капсула з'являється сама, як і раніше, а ховається, коли дошки вже запливли під неї.
 pill.classList.toggle('in',!openGoal||T>WAIT+60)};
// Розмиття руху для хвилі: готовий кадр кілька разів накладається сам на себе, розтягнутий від капсули, на стільки, скільки хвиля
// пробігла за кадр. Лише там, де котиться гребінь: дошка за ним уже стоїть і лишається різкою. Це робить відеокарта.
const Y0=Math.max(0,Math.round((CY-CH/2-24)*dpr)),Y1=Math.min(PH,Math.round((CY+CH/2+60)*dpr)),lay=mk(PW,PH),lx=lay.getContext('2d');
const smear=(F,gone)=>{lx.putImageData(out,0,0);g.clearRect(0,0,PW,PH);g.drawImage(lay,0,0);
 const n=Math.min(8,3+Math.ceil(gone/2.5)),cx=CX*dpr,cy=FROM*dpr;
 for(const [back,part] of [[70,.25],[48,.5],[26,.75],[6,1]]){const R=Math.max(0,F-back);
  g.save();g.beginPath();g.rect(0,0,PW,PH);g.ellipse(cx,cy,R/(1-SLOT)*dpr,R*dpr,0,0,7);g.clip('evenodd');
  g.clearRect(0,0,PW,PH);g.globalCompositeOperation='lighter';g.globalAlpha=1/n;
  for(let i=0;i<n;i++){const k=1-Math.min(gone,15)*.7*part/Math.max(40,F)*(i/(n-1)-.5);g.setTransform(k,0,0,k,cx*(1-k),cy*(1-k));g.drawImage(lay,0,0)}
  g.restore()}};
let drawnT=0,soft=!still;
const draw=(now,dt=1)=>{
 soft=!still&&!st.getRootNode().host.classList.contains('crisp');
 if(T<=WAIT){acc.fill(0);op.fill(0);g.clearRect(0,0,PW,PH);drawnT=T;return}
 const F=front(T),gone=Math.abs(F-front(drawnT)),wave=soft&&gone>.6&&F<330;drawnT=T;
 frm.fill(0);paint(frm,F,now,dt,wind);
 const pos=(CX-CW/2-at*PITCH)*dpr,part=pos-Math.floor(pos+.002);
 smooth(part<.004?0:part,!soft?0:Math.min(20*dpr,Math.max(0,Math.abs(wind)*dpr*.65-.1)),!soft?1:1-Math.pow(.76-.64*Math.min(1,Math.max(Math.abs(wind)/5,wave?gone/11:0)),dt));
 if(wave)smear(F,gone);else g.putImageData(out,0,0)};
const paint=(to,F,now,dt,wind)=>{
 cov.fill(0);
 // Ціла частина зсуву стрічки малюється піксель у піксель, дробова й розмиття додаються наприкінці.
 const whole=Math.floor((CX-CW/2-at*PITCH)*dpr+.002);
 const top=Math.round((CY-CH/2)*dpr),IN=Math.ceil(2*dpr);
 pics.forEach((pic,n)=>{const left=whole+Math.round(n*PITCH*dpr);if(left<-DW||left>PW)return;
 for(const d of dots[n]){
  const X=(left+d.x)/dpr,Y=(top+d.y)/dpr,rx=(X-CX)*(1-SLOT),ry=FROM-Y,home=Math.hypot(rx,ry),v=F-home;if(v<=-AHEAD){d.fresh=1;continue}
  // aim — куди точка летить (з проскоком), ride — наскільки її ще несе фронт.
  const aim=home+OVER*Math.exp(-v*v/1800),crest=.01+CREST*d.far*Math.min(1,F/45),u=aim-F,ride=u>0?1-Math.exp(-u/crest):0,push=u>0?F+crest*ride-home:aim-home;
  const side=cl(base(X)*(1+loose*.6)+loose);
  let t=sst(.06,1,side);t=cl(t+d.late*.55*t*(1-t));
  // Відпущений кружечок відходить від свого місця на дошці, а притягання повертає його назад.
  const go=t<=LET?0:(t-LET)/(1-LET);let tx=0,ty=0;
  if(go){const s=go*go*(3-2*go)*d.far*dpr;tx=Math.round(s*(9*Math.max(-1,Math.min(1,(X-CX)/80))+5*d.ax));ty=Math.round(s*5*d.ay)}
  if(t>=1||d.fresh){d.ox=tx;d.oy=ty;d.vx=d.vy=0;d.fresh=0;if(t>=1)continue}
  if(go||d.ox||d.oy){
   d.vx=(d.vx+(tx-d.ox)*d.k*dt+wind*dpr*.05*go*d.far)*Math.pow(.74,dt);d.vy=(d.vy+(ty-d.oy)*d.k*dt)*Math.pow(.74,dt);
   d.ox+=d.vx*dt;d.oy+=d.vy*dt;
   if(Math.abs(d.ox-tx)+Math.abs(d.oy-ty)+Math.abs(d.vx)+Math.abs(d.vy)<.12){d.ox=tx;d.oy=ty;d.vx=d.vy=0}}
  // Крайній кружечок не зникає раптом: увесь рівномірно прозорішає, а край лишається різким.
  // Точка вже вдома, а сусіди зімкнуті: просто копіюємо її клітинку, без кола. Так малювати втричі дешевше.
  if(t<=0&&v>0&&Math.abs(push)<.45&&!d.ox&&!d.oy){
   const ax=Math.max(0,d.x-(cell>>1),-left),bx=Math.min(DW,d.x-(cell>>1)+cell*2,PW-left),ay=Math.max(0,d.y-(cell>>1)),by=Math.min(DH,d.y-(cell>>1)+cell);
   for(let q=ay;q<by;q++)for(let p=ax,s=(q*DW+ax)*4,i=(q+top)*PW+left+ax;p<bx;p++,s+=4,i++){const A=pic[s+3];if(!A||cov[i]>=50)continue;cov[i]=50;const h=A/255,k=i*4;to[k]=pic[s]*h;to[k+1]=pic[s+1]*h;to[k+2]=pic[s+2]*h;to[k+3]=A}
   continue}
  let rad=FULL*Math.pow(1-t,.85)*(1-.3*go)*size(v)*(1+(still?0:.07*go*Math.sin(now/700+d.ph)));
  const see=sst(.45,2,rad/dpr);if(see<.02)continue;if(rad<LEAST)rad=LEAST;
  // Шматочок картинки зсувається разом із кружечком, піксель у піксель.
  // Що ближче до середини, то міцніше він тримається свого місця: там дошка завжди ціла.
  const w=sst(0,.45,go),mx=left+Math.round(d.ox*w+(push*rx/home+7*d.ax*ride)*dpr),my=top+Math.round(d.oy*w+(4*d.ay*ride-push*ry/home)*dpr),x=mx+d.x,y=my+d.y,own=Math.max(sst(.05,.4,go),sst(0,.3,ride)),R1=rad+.5/EDGE,rr=rad*rad,sh=EDGE/2/rad;
  const x0=Math.max(0,Math.ceil(x-R1)),x1=Math.min(PW-1,Math.floor(x+R1)),y0=Math.max(0,Math.ceil(y-R1)),y1=Math.min(PH-1,Math.floor(y+R1));
  for(let q=y0;q<=y1;q++)for(let p=x0;p<=x1;p++){
   const c=(rr-(p-x)*(p-x)-(q-y)*(q-y))*sh+.5,i=q*PW+p;if(c<=0||c*see<=cov[i])continue;
   // Кружечок на самому краю дошки лишається круглим: те, що за краєм, він бере з сусіднього пікселя.
   let u=p-mx,v=q-my,a=1;if(u<0||v<0||u>=DW||v>=DH){a=own;u=u<0?IN:u>=DW?DW-1-IN:u;v=v<0?IN:v>=DH?DH-1-IN:v}
   if(!a)continue;const s=(v*DW+u)*4,k=i*4;a*=pic[s+3];if(!a)continue;cov[i]=c*see;
   const z=a*see*(c<1?c:1),h=z/255;to[k]=pic[s]*h;to[k+1]=pic[s+1]*h;to[k+2]=pic[s+2]*h;to[k+3]=z}}})};
// Розмиття руху. len: наскільки стрічка зсунулась за кадр, стільки й розмазуємо вздовж руху. mix: новий кадр
// перетікає з попереднього, тому останнє вирівнювання не стрибає по пікселю. Коли все стоїть, картинка різка.
const smooth=(part,len,mix)=>{
 if(part||len>.05){const over=1/(1+len),sh=part+len/2,row=PW*4;
  for(let y=Y0;y<Y1;y++){const o=y*row;let r=0,v=0,b=0,A=0,lo=-1,hi=0;
   for(let x=0,k=0;x<PW;x++,k+=4){const z=frm[o+k+3];if(z){r+=frm[o+k];v+=frm[o+k+1];b+=frm[o+k+2];A+=z;if(lo<0)lo=x;hi=x}
    sum[k+4]=r;sum[k+5]=v;sum[k+6]=b;sum[k+7]=A}
   if(lo<0)continue;
   lo=Math.max(0,lo-Math.ceil(len)-1);hi=Math.min(PW-1,hi+Math.ceil(len)+2);
   for(let x=lo;x<=hi;x++){let a=x-sh,z=a+1+len;if(a<0)a=0;if(z>PW)z=PW;if(z<0)z=0;
    const ia=a|0,iz=z|0,fa=a-ia,fz=z-iz,ga=1-fa,gz=1-fz,p=ia*4,P=ia<PW?p+4:p,q=iz*4,Q=iz<PW?q+4:q,e=o+x*4;
    frm[e]=(sum[q]*gz+sum[Q]*fz-sum[p]*ga-sum[P]*fa)*over;frm[e+1]=(sum[q+1]*gz+sum[Q+1]*fz-sum[p+1]*ga-sum[P+1]*fa)*over;
    frm[e+2]=(sum[q+2]*gz+sum[Q+2]*fz-sum[p+2]*ga-sum[P+2]*fa)*over;frm[e+3]=(sum[q+3]*gz+sum[Q+3]*fz-sum[p+3]*ga-sum[P+3]*fa)*over}}}
 for(let k=Y0*PW*4,end=Y1*PW*4;k<end;k+=4){const n=frm[k+3],w=acc[k+3];if(n<.4&&w<.4){if(w){acc[k]=acc[k+1]=acc[k+2]=acc[k+3]=0;op[k+3]=0}continue}
  const A=acc[k+3]=w+(n-w)*mix,z=255/A;
  op[k]=(acc[k]+=(frm[k]-acc[k])*mix)*z;op[k+1]=(acc[k+1]+=(frm[k+1]-acc[k+1])*mix)*z;op[k+2]=(acc[k+2]+=(frm[k+2]-acc[k+2])*mix)*z;op[k+3]=A}};
let seen=false;
const tick=now=>{raf=0;step(now)};
const step=now=>{const dt=Math.max(1,Math.min(40,now-(last||now-16)))/16.7;last=now;
 const p=at;at+=(goal-at)*(1-Math.pow(.885,dt));if(Math.abs(goal-at)<.0008)at=goal;
 loose+=(Math.min(.2,Math.abs(at-p)/dt*4)-loose)*(1-Math.pow(.9,dt));
 clock(dt*16.7);
 wind+=((at-p)*PITCH-wind)*.5;draw(now,Math.min(dt,2));if(seen&&!(openGoal&&open>=1))raf=requestAnimationFrame(tick);else last=0};
const wake=()=>{if(!raf)raf=requestAnimationFrame(tick)};
new IntersectionObserver(l=>{seen=l[0].isIntersecting;if(seen&&cards.length){wake();begin()}},{threshold:.6}).observe(st);
let snap;const to=(x,rest)=>{goal=Math.max(0,Math.min(B.length-1,x));clearTimeout(snap);snap=setTimeout(()=>goal=rest??Math.round(goal),200);wake()};
const mark=document.createElement('u');pill.append(mark);const bs=B.map((b,i)=>{const e=document.createElement('button');e.innerHTML=`<i style="--c:${b[1]}"></i>${b[0]}`;if(!i)e.className='cur';pill.append(e);return e});
const cur=i=>{chosen=i;bs.forEach((b,j)=>b.classList.toggle('cur',i===j));mark.style.width=bs[i].offsetWidth+'px';mark.style.translate=bs[i].offsetLeft+'px'};
const by=x=>{const m=bs.map(b=>{const r=b.getBoundingClientRect();return r.left+r.width/2});if(x<=m[0])return 0;for(let i=1;i<m.length;i++)if(x<m[i]){const p=(x-m[i-1])/(m[i]-m[i-1]);return i-1+p*p*(3-2*p)}return m.length-1};
let demo=true,chosen=0,begun=false;
const show=()=>{st.classList.remove('hid');openGoal=0;wake()},hide=()=>{st.classList.add('hid');openGoal=1;wake()};
st.onpointerenter=e=>{demo=false;if(e.pointerType!=='mouse'||!openGoal)return;if(open>=1)at=goal=chosen;show()};
// Стрічка рушає за курсором, лише коли він відійшов достатньо далеко від місця, де стояв. Ближче — вона стоїть на своїй дошці.
// Відстань рахується в частках кроку між сусідніми назвами (100 = одна дошка), тому не залежить від екрана й масштабу.
const limit=65;let from=null,chase=false,rest=0;
const pitch=()=>{const m=i=>{const r=bs[i].getBoundingClientRect();return r.left+r.width/2};return (m(bs.length-1)-m(0))/(bs.length-1)};
const under=x=>{let k=0,n=1e9;bs.forEach((b,i)=>{const r=b.getBoundingClientRect(),q=Math.max(r.left-x,x-r.right,0);if(q<n){n=q;k=i}});return k};
pill.onpointerleave=()=>{from=null;chase=false;clearTimeout(rest)};
pill.onpointermove=e=>{demo=false;const x=e.clientX,k=under(x);openGoal=0;
 if(from===null){from=x;chase=false;if(open>=1)at=k;to(k,k)}
 const gone=Math.abs(x-from)/pitch()*100;if(gone>=limit)chase=true;if(chase)to(by(x),k);
 // Курсор зупинився: стаємо на дошку під ним, і відлік відстані починається звідси.
 clearTimeout(rest);rest=setTimeout(()=>{from=x;chase=false;to(k,k)},200)};

st.onpointerleave=e=>{if(e.pointerType==='mouse')hide()};
bs.forEach((b,i)=>b.onclick=()=>{cur(i);openGoal=0;to(i)});
cv.onclick=e=>{const r=cv.getBoundingClientRect(),i=Math.round(at+(e.clientX-r.left-r.width/2)/PITCH);if(i>=0&&i<B.length){cur(i);to(i)}};
st.addEventListener('wheel',e=>{e.preventDefault();demo=false;openGoal=0;to(goal+(e.deltaY||e.deltaX)/260)},{passive:false});
const begin=()=>{if(begun)return;begun=true;if(still)return;const at1=(t,f)=>setTimeout(()=>demo&&f(),t);at1(1500,()=>to(2));at1(3100,()=>to(3));at1(4900,()=>to(1));at1(6700,hide)};
cur(0);const redraw=()=>{cards=B.map(card);pics=cards.map(read);acc.fill(0);wake()};addEventListener('theme',()=>cards.length&&redraw());
Promise.race([Promise.allSettled(imgs.map(i=>i.decode())),new Promise(d=>setTimeout(d,1200))]).then(()=>{redraw();if(seen)begin()});
} });
