// Multi-core CPU Web Worker pool (self-contained Blob Workers — zero external network requests).
// Offloads 8-octave terrain + continuous river height grids, 96^3 3D cloud voxel volumes,
// and biome-organized forest chunk matrix/colour generation off the main UI/WebGL thread!

const WORKER_SRC=`
const {sin,cos,PI,abs,max,min,sqrt,exp,floor,pow,hypot}=Math,tau=PI*2;
const clamp=(x,a=0,b=1)=>max(a,min(b,x));
const L=32768;
let data=null,villages=[],windmills=[];

function n(x,y){
 let a=floor(x),b=floor(y),u=x-a,v=y-b;u=u*u*(3-2*u);v=v*v*(3-2*v);
 let i=a&511,j=(a+1)&511,k=(b&511)*512,l=((b+1)&511)*512;
 return ((data[k+i]*(1-u)+data[k+j]*u)*(1-v)+(data[l+i]*(1-u)+data[l+j]*u)*v)/255;
}
function lake(x,z){return hypot((x+350)/1250,(z+3350)/1500);}
function roadAt(z){return 520+260*sin(z*tau/8192)+90*sin(z*tau/2048);}
function riverX(z){return -520+380*sin(z*tau/16384+.42)+185*sin(z*tau/4096-.75)+75*sin(z*tau/1024);}
function height(x,z){
 x-=L*Math.round(x/L);z-=L*Math.round(z/L);
 let u=x/L,v=z/L,river=abs(sin(PI*(u-.030*sin(v*tau*3)-.008*sin(v*tau*9))));
 let f=0;
 for(let k=8;k<=512;k*=2)f+=(1-abs(n(u*k+23,v*k+19)*2-1))*pow(8/k,.87);
 const hills=clamp((river-.075)*1.85);
 const ridge=50+620*pow(hills,1.9);
 const rolling=26+58*n(u*36+7,v*36+3)+22*n(u*144+11,v*144+5);
 let base=rolling+ridge*f*.52-88*exp(-river*river*260);
 const basin=lake(x,z)+.10*(n(x/520,z/600)-.5);
 let h=min(base,(basin-.99)*96+pow(max(0,basin-1.32),2)*1900);
 const pad=clamp(max((abs(x-865)-150)/260,(abs(z+3350)-820)/300));
 const valley=clamp(max((abs(x-865)-420)/1500,(abs(z+2970)-2600)/1400));
 h=min(h,58+max(0,z+2160)*.02+valley*valley*1500);
 h=32+(h-32)*pad*pad*(3-2*pad);
 const rDist=abs(x-riverX(z));
 const rHalf=56+16*sin(z*tau/8192+1.1);
 if(rDist<rHalf*4.2){
  const bed=-9.5-3.8*n(x/180+17,z/180+29);
  const bankT=clamp((rDist-rHalf*.64)/(rHalf*2.8),0,1);
  const sBank=bankT*bankT*(3-2*bankT);
  const terrace=min(h,18+sBank*26);
  let tIn=clamp((rDist-rHalf*.48)/(rHalf*.92),0,1);
  tIn=tIn*tIn*(3-2*tIn);
  const carved=bed+(terrace-bed)*tIn;
  const outer=clamp((rDist-rHalf*1.35)/(rHalf*2.85),0,1);
  const sOuter=outer*outer*(3-2*outer);
  h=min(h,carved*(1-sOuter)+h*sOuter);
 }
 return h;
}

function hslToRgb(h,s,l,out,off){
 h=((h%1)+1)%1;
 const q=l<.5?l*(1+s):l+s-l*s,p=2*l-q;
 const hue2rgb=t=>{
  if(t<0)t+=1;if(t>1)t-=1;
  if(t<1/6)return p+(q-p)*6*t;
  if(t<1/2)return q;
  if(t<2/3)return p+(q-p)*(2/3-t)*6;
  return p;
 };
 out[off]=hue2rgb(h+1/3);
 out[off+1]=hue2rgb(h);
 out[off+2]=hue2rgb(h-1/3);
}

function writeMatY(arr,idx,tx,ty,tz,sx,sy,sz,yaw){
 const o=idx*16,c=cos(yaw),s=sin(yaw);
 arr[o]=c*sx; arr[o+1]=0;  arr[o+2]=-s*sx;arr[o+3]=0;
 arr[o+4]=0;  arr[o+5]=sy; arr[o+6]=0;    arr[o+7]=0;
 arr[o+8]=s*sz;arr[o+9]=0; arr[o+10]=c*sz;arr[o+11]=0;
 arr[o+12]=tx;arr[o+13]=ty;arr[o+14]=tz;  arr[o+15]=1;
}

function buildCloud(seedVal){
 let s=seedVal>>>0;
 const rand=()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};
 const w=96,area=w*w,field=new Uint8Array(w*area*2);
 function billow(x,y,z,r,level){
  for(let k=max(1,floor(z-r));k<min(w-1,z+r);k++)
  for(let j=max(1,floor(y-r));j<min(w-1,y+r);j++)
  for(let i=max(1,floor(x-r));i<min(w-1,x+r);i++){
   const a=2*(k*area+j*w+i),d=r*r-(x-i)*(x-i)-(y-j)*(y-j)-(z-k)*(z-k);
   if(d>0)field[a]=max(field[a],min(255,55*d/r));
  }
  if(level)for(let i=0;i<10;i++){
   const th=tau*rand(),h=rand()*2-1,f=sqrt(1-h*h);
   billow(x+.87*r*f*cos(th),y+.86*r*h,z+.87*r*f*sin(th),r*(.28+.24*rand()),level-1);
  }
 }
 for(let j=0;j<16;j++)billow(20+56*rand(),26+rand()*14,25+rand()*46,10+rand()*6,2);
 for(let j=0;j<9;j++)billow(34+rand()*28,37+rand()*22,34+rand()*28,14+rand()*6,3);
 for(let z=1;z<w-1;z++)for(let y=1;y<w-1;y++)for(let x=1;x<w-1;x++){
  const a=2*(z*area+y*w+x);
  let depth=0;
  for(let k=1;k<min(x,(w-1-y)*1.42,z*2,48);k+=2){
   depth+=field[a+2*(-k+Math.round(.7*k)*w-floor(.5*k)*area)];
   if(depth>4200)break;
  }
  field[a+1]=255*exp(-depth/1040);
 }
 return field;
}

function isBlocked(wx,wz,ty){
 if(ty<3.4||ty>710)return true;
 if(abs(wx-865)<145&&abs(wz+3350)<1780)return true;
 if(abs(wx-roadAt(wz))<32)return true;
 for(let v=0;v<villages.length;v++){
  if(hypot(wx-villages[v][0],wz-villages[v][1])<245)return true;
 }
 for(let m=0;m<windmills.length;m++){
  if(hypot(wx-windmills[m][0],wz-windmills[m][1])<115)return true;
 }
 return false;
}

function buildForestChunk(a,b){
 let s=((a*7039+b*11023+131)>>>0)||7;
 const rand=()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};
 const pineM=new Float32Array(620*16),pineC=new Float32Array(620*3);
 const leafM=new Float32Array(620*16),leafC=new Float32Array(620*3);
 const popM=new Float32Array(320*16),popC=new Float32Array(320*3);
 const trkM=new Float32Array(1560*16);
 let pc=0,lc=0,qc=0,tc=0;

 const placeTree=(tx,ty,tz,size,preferKind)=>{
  if(tc>=1560)return;
  const yaw=rand()*tau;
  const kind=preferKind>=0?preferKind:rand();
  if(kind<.40+ty/1450&&preferKind!==1&&preferKind!==2){
   if(pc>=620)return;
   writeMatY(trkM,tc++,tx,ty+size*.12,tz,size*.085,size*.26,size*.085,yaw);
   writeMatY(pineM,pc,tx,ty+size*.45,tz,size*.33,size*.60,size*.33,yaw);
   hslToRgb(.36+(rand()-.5)*.06,.48+rand()*.14,.23+rand()*.10,pineC,pc*3);
   pc++;
  }else if(preferKind===2||(preferKind<0&&kind>.85)){
   if(qc>=320)return;
   writeMatY(trkM,tc++,tx,ty+size*.15,tz,size*.085,size*.32,size*.085,yaw);
   writeMatY(popM,qc,tx,ty+size*.78,tz,size*.36,size*.68,size*.36,yaw);
   hslToRgb(.25+(rand()-.5)*.05,.56+rand()*.14,.33+rand()*.10,popC,qc*3);
   qc++;
  }else{
   if(lc>=620)return;
   writeMatY(trkM,tc++,tx,ty+size*.17,tz,size*.11,size*.36,size*.11,yaw);
   writeMatY(leafM,lc,tx,ty+size*.68,tz,size*.43,size*.45,size*.43,yaw);
   if(rand()<.065)hslToRgb(.05+rand()*.08,.74,.48+rand()*.10,leafC,lc*3);
   else hslToRgb(.27+(rand()-.5)*.08,.56+rand()*.16,.31+rand()*.13,leafC,lc*3);
   lc++;
  }
 };

 // 1. Organized Riparian Gallery Trees along Winding Riverbanks + Tree-lined Highway Avenues
 for(let step=25;step<1000;step+=48){
  const tz=b*1000+step+(rand()-.5)*16;
  const wz=tz-L*Math.round(tz/L);
  // Riverbank gallery groves (poplars & lush oaks)
  const rx=riverX(wz);
  for(const side of [-1,1]){
   const wx=rx+side*(74+rand()*68);
   const chunkA=floor((wx+L*Math.round((a*1000-wx)/L))/1000);
   const tx=a*1000+((wx%1000)+1000)%1000;
   if(abs((tx-L*Math.round(tx/L))-wx)<2){
    const ty=height(tx,tz);
    if(!isBlocked(wx,wz,ty)&&ty<34){
     placeTree(tx,ty,tz,13+rand()*11,rand()<.42?2:1);
    }
   }
  }
  // Picturesque roadside poplar avenues
  const rdx=roadAt(wz);
  for(const side of [-1,1]){
   const wx=rdx+side*(37+rand()*10);
   const tx=a*1000+((wx%1000)+1000)%1000;
   if(abs((tx-L*Math.round(tx/L))-wx)<2){
    const ty=height(tx,tz);
    if(!isBlocked(wx,wz,ty)&&ty<140&&rand()<.65){
     placeTree(tx,ty,tz,13+rand()*8,rand()<.68?2:1);
    }
   }
  }
 }

 // 2. Natural Clustered Woodland Groves & Alpine Conifer Slopes
 for(let j=0;j<32;j++){
  const X=(a+rand())*1000,Z=(b+rand())*1000,h=height(X,Z);
  if(h<6||h>685)continue;
  const groveR=95+rand()*85;
  for(let k=0;k<42;k++){
   const tx=X+(rand()+rand()-1)*groveR,tz=Z+(rand()+rand()-1)*groveR,ty=height(tx,tz),size=12+rand()*13;
   const wx=tx-L*Math.round(tx/L),wz=tz-L*Math.round(tz/L);
   if(isBlocked(wx,wz,ty))continue;
   // Avoid steep sheer rock faces so trees sit naturally on soil terraces
   if(abs(height(tx+10,tz)-ty)>11||abs(height(tx,tz+10)-ty)>11)continue;
   placeTree(tx,ty,tz,size,-1);
  }
 }
 return {
  pc,lc,qc,tc,
  pineM:pineM.slice(0,pc*16),pineC:pineC.slice(0,pc*3),
  leafM:leafM.slice(0,lc*16),leafC:leafC.slice(0,lc*3),
  popM:popM.slice(0,qc*16),popC:popC.slice(0,qc*3),
  trkM:trkM.slice(0,tc*16),
 };
}

self.onmessage=e=>{
 const m=e.data;
 if(m.cmd==='init'){data=m.data;villages=m.villages||[];windmills=m.windmills||[];return;}
 if(m.cmd==='terrain'){
  const xz=m.xz,count=xz.length>>1,out=new Float32Array(count);
  for(let i=0;i<count;i++)out[i]=height(xz[i*2],xz[i*2+1]);
  self.postMessage({id:m.id,out},[out.buffer]);
 }else if(m.cmd==='cloud'){
  const field=buildCloud(m.seed);
  self.postMessage({id:m.id,field},[field.buffer]);
 }else if(m.cmd==='forest'){
  const res=buildForestChunk(m.a,m.b);
  self.postMessage({id:m.id,res},[
   res.pineM.buffer,res.pineC.buffer,res.leafM.buffer,res.leafC.buffer,
   res.popM.buffer,res.popC.buffer,res.trkM.buffer
  ]);
 }
};
`

export function createWorkerPool(noiseData,villages,windmills=[]){
 const hw=typeof navigator!=='undefined'?(navigator.hardwareConcurrency||4):2
 const threads=Math.max(1,Math.min(4,hw-1||2))
 const workers=[]
 const pending=new Map()
 let nextId=1,rr=0

 if(typeof Worker!=='undefined'&&typeof Blob!=='undefined'&&typeof URL!=='undefined'){
  try{
   const url=URL.createObjectURL(new Blob([WORKER_SRC],{type:'text/javascript'}))
   const failAll=()=>{
    while(workers.length){try{workers.pop().terminate()}catch{}}
    for(const [,cb] of pending)cb({})
    pending.clear()
   }
   for(let i=0;i<threads;i++){
    const w=new Worker(url)
    w.onmessage=e=>{
     const {id,...payload}=e.data
     const cb=pending.get(id)
     if(cb){pending.delete(id);cb(payload)}
    }
    w.onerror=e=>{e?.preventDefault?.();failAll()}
    w.onmessageerror=()=>failAll()
    w.postMessage({cmd:'init',data:noiseData,villages,windmills})
    workers.push(w)
   }
  }catch{}
 }

 function run(msg,transfer=[]){
  if(!workers.length)return Promise.resolve(null)
  return new Promise(resolve=>{
   const id=nextId++
   pending.set(id,resolve)
   const w=workers[rr++%workers.length]
   w.postMessage({...msg,id},transfer)
  })
 }

 return {
  threads:workers.length,
  available:workers.length>0,
  computeTerrain(posAttr){
   const count=posAttr.count,xz=new Float32Array(count*2)
   for(let i=0;i<count;i++){xz[i*2]=posAttr.getX(i);xz[i*2+1]=posAttr.getZ(i)}
   return run({cmd:'terrain',xz},[xz.buffer]).then(r=>r?.out||null)
  },
  computeCloud(seed){
   return run({cmd:'cloud',seed}).then(r=>r?.field||null)
  },
  computeForest(a,b){
   return run({cmd:'forest',a,b}).then(r=>r?.res||null)
  },
 }
}
