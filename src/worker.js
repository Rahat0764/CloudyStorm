// Multi-core CPU Web Worker pool (self-contained Blob Workers — zero external network requests).
// Offloads Bengal Delta terrain + Boro Nodi + Char islands + Khal canals height grids,
// 96^3 3D cloud voxel volumes, and 6-archetype Bangladeshi jungle + homestead orchard generation!

const WORKER_SRC=`
const {sin,cos,PI,abs,max,min,sqrt,exp,floor,pow,hypot,atan2}=Math,tau=PI*2;
const clamp=(x,a=0,b=1)=>max(a,min(b,x));
const L=32768;
let data=null,villages=[];

const KHAL_ZS=[-1520,920,-5650,4450];
const CHARS=[[-1920,52,250,58],[-480,-54,265,62],[420,48,240,56],[2680,-50,280,64],[-6450,52,270,60]];
const BRIDGES_Z=[-1150,-5350,1550,4250,-7750];

function n(x,y){
 let a=floor(x),b=floor(y),u=x-a,v=y-b;u=u*u*(3-2*u);v=v*v*(3-2*v);
 let i=a&511,j=(a+1)&511,k=(b&511)*512,l=((b+1)&511)*512;
 return ((data[k+i]*(1-u)+data[k+j]*u)*(1-v)+(data[l+i]*(1-u)+data[l+j]*u)*v)/255;
}
function lake(x,z){return hypot((x+350)/1180,(z+3350)/1420);}
function roadAt(z){return 520+260*sin(z*tau/8192)+90*sin(z*tau/2048);}
function riverX(z){return -520+390*sin(z*tau/16384+.42)+185*sin(z*tau/4096-.75)+70*sin(z*tau/1024);}
function riverHalf(z){return 178+46*sin(z*tau/8192+1.1);}
function khalZAt(x,kz0){return kz0+155*sin(x*tau/8192+kz0*.001)+58*sin(x*tau/2048);}

function distToSeg(px,pz,ax,az,bx,bz){
 const vx=bx-ax,vz=bz-az,wx=px-ax,wz=pz-az;
 const len2=vx*vx+vz*vz;
 const t=len2>1e-4?clamp((wx*vx+wz*vz)/len2,0,1):0;
 return hypot(px-(ax+t*vx),pz-(az+t*vz));
}

function distToGramRoad(wx,wz){
 let best=1e9;
 for(let i=0;i<villages.length;i++){
  const vx=villages[i][0],vz=villages[i][1];
  if(abs(wz-vz)>340&&abs(wx-vx)>900)continue;
  // Village internal cross-lanes + feeder brick road connecting village to highway roadAt(vz)
  const rdx=roadAt(vz);
  const targetX=abs(vx-rdx)<1400?rdx:(vx>0?vx-320:vx+320);
  best=min(best,distToSeg(wx,wz,vx,vz,targetX,vz));
  best=min(best,distToSeg(wx,wz,vx-130,vz,vx+130,vz));
  best=min(best,distToSeg(wx,wz,vx,vz-130,vx,vz+130));
 }
 return best;
}

function height(x,z){
 x-=L*Math.round(x/L);z-=L*Math.round(z/L);
 const u=x/L,v=z/L;
 // Authentic Flat Bengal Alluvial Delta Floodplain (6.4m..13.8m) + distant subtle horizon tilas (>4.4km out)
 const plain=6.4+4.6*n(u*24+7,v*24+3)+2.2*n(u*96+11,v*96+5)+.85*n(u*256+19,v*256+13);
 const edgeT=clamp((abs(x)-4400)/6200,0,1);
 const tila=edgeT*edgeT*(26+54*n(u*48+23,v*48+19)+16*n(u*160+5,v*160+29));
 let h=plain+tila;

 // Haor / Beel wetland basin (-350, -3350)
 const basin=lake(x,z)+.08*(n(x/520,z/600)-.5);
 if(basin<1.18){
  const bt=clamp((basin-.24)/.94,0,1),sb=bt*bt*(3-2*bt);
  h=min(h,-12.5+(h+12.5)*sb);
 }

 // Flood-safe Airport Embankment Plateau at (865, 32, -3350)
 const pad=clamp(max((abs(x-865)-150)/260,(abs(z+3350)-820)/300),0,1);
 const spad=pad*pad*(3-2*pad);
 h=32+(h-32)*spad;

 // Wide Meandering Bangladeshi Boro Nodi + Alluvial Char Sandbar Islands
 const rx=riverX(z),rDist=abs(x-rx),rHalf=riverHalf(z);
 if(rDist<rHalf*2.15){
  const bed=-10.5-3.6*n(x/180+17,z/180+29);
  let tIn=clamp((rDist-rHalf*.72)/(rHalf*.52),0,1);
  tIn=tIn*tIn*(3-2*tIn);
  const levee=min(h,7.6+1.6*n(x/220+3,z/220+9));
  let carved=bed+(levee-bed)*tIn;
  // Emergent sandy/grassy Char islands inside wide bends (leaving deep navigation channel alongside!)
  for(let c=0;c<CHARS.length;c++){
   const cz=CHARS[c][0];
   if(abs(z-cz)>CHARS[c][2]*1.25)continue;
   const cx=rx+CHARS[c][1];
   const cd=hypot((x-cx)/CHARS[c][3],(z-cz)/CHARS[c][2]);
   if(cd<1.18){
    const ct=1-clamp(cd/1.18,0,1),sc=ct*ct*(3-2*ct);
    const charTop=2.35+.55*n(x/95+11,z/95+7);
    carved=max(carved,bed+(charTop-bed)*sc);
   }
  }
  const outer=clamp((rDist-rHalf*1.18)/(rHalf*.95),0,1);
  const sOuter=outer*outer*(3-2*outer);
  h=min(h,carved*(1-sOuter)+h*sOuter);
 }

 // Winding Tributary Khal Canals feeding across paddy fields into the Boro Nodi
 if(abs(x)<3650){
  for(let k=0;k<KHAL_ZS.length;k++){
   const kz=khalZAt(x,KHAL_ZS[k]),kd=abs(z-kz);
   if(kd<92){
    const kt=clamp((kd-18)/46,0,1),sk=kt*kt*(3-2*kt);
    const kCarve=-4.2+(min(h,7.4)+4.2)*sk;
    const kOut=clamp((kd-52)/40,0,1),so=kOut*kOut*(3-2*kOut);
    h=min(h,kCarve*(1-so)+h*so);
   }
  }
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
 out[off]=hue2rgb(h+1/3);out[off+1]=hue2rgb(h);out[off+2]=hue2rgb(h-1/3);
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

// Strict obstacle clearance mask: guarantees NO tree ever spawns in Boro Nodi, Char channels,
// Haor/Beel, Khal canals, Runway 36/18 + ILS corridor, Highway, Bridges, or Gram er Rasta!
function isWildBlocked(wx,wz,ty,allowVillageRing=false){
 if(ty<3.6||ty>220)return true;
 if(abs(wx-865)<185&&abs(wz+3350)<1840)return true; // Airport + approach lights clear!
 if(abs(wx-roadAt(wz))<26)return true;               // Main highway clear!
 if(abs(wx-riverX(wz))<riverHalf(wz)+18)return true; // River & chars clear of big trees!
 if(lake(wx,wz)<1.14)return true;                    // Haor/beel shoreline clear!
 for(let k=0;k<KHAL_ZS.length;k++){
  if(abs(wx)<3700&&abs(wz-khalZAt(wx,KHAL_ZS[k]))<48)return true; // Khal canals & banks clear!
 }
 for(let b=0;b<BRIDGES_Z.length;b++){
  if(abs(wz-BRIDGES_Z[b])<38&&abs(wx-riverX(BRIDGES_Z[b]))<340)return true;
 }
 if(distToGramRoad(wx,wz)<14)return true;            // All village brick roads clear!
 if(!allowVillageRing){
  for(let v=0;v<villages.length;v++){
   if(hypot(wx-villages[v][0],wz-villages[v][1])<158)return true; // Inner homestead compounds clear!
  }
 }
 return false;
}

// 6 Archetypes: 0=Bot(36), 1=Aam/Kathal(380), 2=Narkel(240), 3=Supari(260), 4=Bansh-jhar(160), 5=Kola(180)
const MAX_BOT=36,MAX_AAM=380,MAX_NAR=240,MAX_SUP=260,MAX_BAM=160,MAX_KOL=180;

function buildForestChunk(a,b){
 let s=((a*7039+b*11023+131)>>>0)||7;
 const rand=()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};
 const botM=new Float32Array(MAX_BOT*16),botC=new Float32Array(MAX_BOT*3);
 const aamM=new Float32Array(MAX_AAM*16),aamC=new Float32Array(MAX_AAM*3);
 const narM=new Float32Array(MAX_NAR*16),narC=new Float32Array(MAX_NAR*3);
 const supM=new Float32Array(MAX_SUP*16),supC=new Float32Array(MAX_SUP*3);
 const bamM=new Float32Array(MAX_BAM*16),bamC=new Float32Array(MAX_BAM*3);
 const kolM=new Float32Array(MAX_KOL*16),kolC=new Float32Array(MAX_KOL*3);
 let cBot=0,cAam=0,cNar=0,cSup=0,cBam=0,cKol=0;

 const slopeOk=(tx,tz,ty)=>abs(height(tx+7,tz)-ty)<2.6&&abs(height(tx-7,tz)-ty)<2.6&&abs(height(tx,tz+7)-ty)<2.6;

 const place=(kind,tx,ty,tz,size,yaw)=>{
  if(kind===0){
   if(cBot>=MAX_BOT)return;
   writeMatY(botM,cBot,tx,ty,tz,size*.92,size*.78,size*.92,yaw);
   hslToRgb(.31+(rand()-.5)*.04,.54+rand()*.12,.25+rand()*.07,botC,cBot*3);cBot++;
  }else if(kind===1){
   if(cAam>=MAX_AAM)return;
   // Alternate Aam (wide mango dome) & Kathal (upright glossy jackfruit dome)!
   const isKathal=rand()<.42;
   const sx=isKathal?size*.76:size*.96,sy=isKathal?size*1.04:size*.86;
   writeMatY(aamM,cAam,tx,ty,tz,sx,sy,sx,yaw);
   hslToRgb((isKathal?.33:.28)+(rand()-.5)*.05,.58+rand()*.14,(isKathal?.25:.29)+rand()*.09,aamC,cAam*3);cAam++;
  }else if(kind===2){
   if(cNar>=MAX_NAR)return;
   writeMatY(narM,cNar,tx,ty,tz,size*.74,size*.96,size*.74,yaw);
   hslToRgb(.27+(rand()-.5)*.04,.56+rand()*.14,.32+rand()*.09,narC,cNar*3);cNar++;
  }else if(kind===3){
   if(cSup>=MAX_SUP)return;
   writeMatY(supM,cSup,tx,ty,tz,size*.66,size*1.02,size*.66,yaw);
   hslToRgb(.28+(rand()-.5)*.04,.58+rand()*.12,.34+rand()*.08,supC,cSup*3);cSup++;
  }else if(kind===4){
   if(cBam>=MAX_BAM)return;
   writeMatY(bamM,cBam,tx,ty,tz,size*.78,size*.95,size*.78,yaw);
   hslToRgb(.25+(rand()-.5)*.05,.60+rand()*.14,.34+rand()*.10,bamC,cBam*3);cBam++;
  }else{
   if(cKol>=MAX_KOL)return;
   writeMatY(kolM,cKol,tx,ty,tz,size*.85,size*.88,size*.85,yaw);
   hslToRgb(.24+(rand()-.5)*.04,.68+rand()*.12,.38+rand()*.09,kolC,cKol*3);cKol++;
  }
 };

 const inChunk=(tx,tz)=>tx>=a*1000&&tx<(a+1)*1000&&tz>=b*1000&&tz<(b+1)*1000;

 // 1. Organized Village Homestead Perimeter Orchards (Pukur-par Narkel & Kola, Supari rows, Bansh-jhar, Landmark Bot Gach!)
 for(let v=0;v<villages.length;v++){
  const vx0=villages[v][0],vz0=villages[v][1];
  const vx=vx0+L*Math.round(((a+.5)*1000-vx0)/L);
  const vz=vz0+L*Math.round(((b+.5)*1000-vz0)/L);
  if(abs(vx-(a+.5)*1000)>780||abs(vz-(b+.5)*1000)>780)continue;

  // Iconic Village Bot-tola (Giant Banyan beside mosque/bazaar plaza at vx-108, vz+18)
  const bx=vx-108,bz=vz+18;
  if(inChunk(bx,bz)){
   const by=height(bx,bz);
   if(by>4.2&&slopeOk(bx,bz,by))place(0,bx,by,bz,23,v*1.7);
  }

  // Leaning Narkel (Coconut) & Kola (Banana) trees around the village Pukur Par at (vx+64, vz-56)
  const pxC=vx+64,pzC=vz-56;
  for(let k=0;k<12;k++){
   const ang=k*tau/12+.2,tx=pxC+cos(ang)*26,tz=pzC+sin(ang)*31;
   if(!inChunk(tx,tz))continue;
   const wx=tx-L*Math.round(tx/L),wz=tz-L*Math.round(tz/L),ty=height(tx,tz);
   if(ty<4.2||distToGramRoad(wx,wz)<10)continue;
   // Lean coconut palm inward over the pond water!
   if(k%2===0)place(2,tx,ty,tz,15+rand()*4,atan2(-(tz-pzC),-(tx-pxC)));
   else place(5,tx,ty,tz,7.5+rand()*2,rand()*tau);
  }

  // Safe inner homestead shade trees between Bari compounds (clear of all Bari plots, lanes, Masjid & Pukur!)
  const INNER_TREES=[
   [-24,-24,1,15],[-24,24,2,16],[24,24,1,16],[26,-24,3,15],
   [-72,-20,4,13],[76,20,4,13],[-74,82,1,16],[76,84,2,16],
   [-18,80,5,8],[18,80,5,8],[-122,-22,1,17],[126,18,1,17],
  ];
  for(let t=0;t<INNER_TREES.length;t++){
   const it=INNER_TREES[t],tx=vx+it[0],tz=vz+it[1];
   if(!inChunk(tx,tz))continue;
   const ty=height(tx,tz);
   if(ty>4.2&&slopeOk(tx,tz,ty))place(it[2],tx,ty,tz,it[3]+rand()*2,rand()*tau);
  }

  // Neat Bangladeshi Homestead Outer Orchard Belt (radius 138m..218m: Supari groves, Aam/Kathal, Bansh-jhar & Kola!)
  for(let k=0;k<72;k++){
   const ang=k*tau/72+(rand()-.5)*.05,rad=138+(k%4)*20+rand()*10;
   const tx=vx+cos(ang)*rad,tz=vz+sin(ang)*rad;
   if(!inChunk(tx,tz))continue;
   const wx=tx-L*Math.round(tx/L),wz=tz-L*Math.round(tz/L),ty=height(tx,tz);
   if(isWildBlocked(wx,wz,ty,true)||!slopeOk(tx,tz,ty))continue;
   const pick=k%6;
   if(pick===0)place(4,tx,ty,tz,13+rand()*4,rand()*tau); // Bansh-jhar bamboo clump
   else if(pick===1||pick===2){
    // Mini Supari (betel nut) 3-tree orchard row!
    for(let r=0;r<3;r++){
     const sx=tx+r*4.5*cos(ang+1.5),sz=tz+r*4.5*sin(ang+1.5);
     if(inChunk(sx,sz))place(3,sx,height(sx,sz),sz,14+rand()*4,rand()*tau);
    }
   }else if(pick===3)place(2,tx,ty,tz,15+rand()*5,rand()*tau); // Narkel
   else if(pick===4)place(5,tx,ty,tz,7.5+rand()*2.5,rand()*tau); // Kola
   else place(1,tx,ty,tz,15+rand()*5,rand()*tau); // Aam / Kathal
  }
 }

 // 2. Riparian Riverbank & Khal-Par Gallery Belt (leaning Narkel palms, Bansh-jhar bamboo & Kola along water margins!)
 for(let step=18;step<1000;step+=36){
  const tz=b*1000+step+(rand()-.5)*14;
  const wz=tz-L*Math.round(tz/L);
  const rx=riverX(wz),rHalf=riverHalf(wz);
  for(const side of [-1,1]){
   const wx=rx+side*(rHalf+26+rand()*48);
   const tx=a*1000+((wx%1000)+1000)%1000;
   if(abs((tx-L*Math.round(tx/L))-wx)<2){
    const ty=height(tx,tz);
    if(!isWildBlocked(wx,wz,ty,false)&&slopeOk(tx,tz,ty)){
     const p=rand();
     if(p<.42)place(2,tx,ty,tz,15+rand()*5,side>0?PI:0);
     else if(p<.68)place(4,tx,ty,tz,13+rand()*4,rand()*tau);
     else if(p<.86)place(5,tx,ty,tz,7.5+rand()*2.5,rand()*tau);
     else place(1,tx,ty,tz,15+rand()*5,rand()*tau);
    }
   }
  }
  // Shady Bangladeshi roadside Aam/Kathal & Narkel avenue along main delta highway
  const rdx=roadAt(wz);
  for(const side of [-1,1]){
   const wx=rdx+side*(30+rand()*9);
   const tx=a*1000+((wx%1000)+1000)%1000;
   if(abs((tx-L*Math.round(tx/L))-wx)<2&&rand()<.62){
    const ty=height(tx,tz);
    if(!isWildBlocked(wx,wz,ty,false)&&slopeOk(tx,tz,ty)){
     place(rand()<.65?1:2,tx,ty,tz,14+rand()*5,rand()*tau);
    }
   }
  }
 }

 // 3. Khal-Par Tropical Groves along Tributary Canals
 for(let k=0;k<KHAL_ZS.length;k++){
  for(let step=24;step<1000;step+=44){
   const tx=a*1000+step+(rand()-.5)*14;
   const wx=tx-L*Math.round(tx/L);
   if(abs(wx)>3550)continue;
   const kz=khalZAt(wx,KHAL_ZS[k]);
   for(const side of [-1,1]){
    const wz=kz+side*(54+rand()*28);
    const tz=b*1000+((wz%1000)+1000)%1000;
    if(abs((tz-L*Math.round(tz/L))-wz)<2){
     const ty=height(tx,tz);
     if(!isWildBlocked(wx,wz,ty,false)&&slopeOk(tx,tz,ty)){
      const p=rand();
      place(p<.42?2:p<.72?5:4,tx,ty,tz,p<.42?15+rand()*4:p<.72?7.5+rand()*2:12+rand()*4,rand()*tau);
     }
    }
   }
  }
 }

 // 4. Dense Bangladeshi Tropical Jungle Groves ('Ghono Jongol') interleaved with open Dhan-Khet Paddy Fields!
 for(let j=0;j<46;j++){
  const X=(a+rand())*1000,Z=(b+rand())*1000,h0=height(X,Z);
  if(h0<4.0||h0>190)continue;
  // Multi-scale Bengal landscape mosaic: ~65% lush tropical jungle groves + ~35% open emerald Dhan-Khet vistas!
  const groveNoise=n((X/L)*220+31,(Z/L)*220+17);
  if(groveNoise<.27)continue;
  const groveR=58+rand()*72;
  const wX=X-L*Math.round(X/L),wZ=Z-L*Math.round(Z/L);
  if(rand()<.48&&!isWildBlocked(wX,wZ,h0,false)&&slopeOk(X,Z,h0)){
   place(0,X,h0,Z,19+rand()*6,rand()*tau);
  }
  for(let k=0;k<36;k++){
   const tx=X+(rand()+rand()-1)*groveR,tz=Z+(rand()+rand()-1)*groveR;
   if(!inChunk(tx,tz))continue;
   const ty=height(tx,tz),wx=tx-L*Math.round(tx/L),wz=tz-L*Math.round(tz/L);
   if(isWildBlocked(wx,wz,ty,false)||!slopeOk(tx,tz,ty))continue;
   const p=rand(),yaw=rand()*tau;
   if(p<.44)place(1,tx,ty,tz,13+rand()*7,yaw);      // Aam & Kathal canopy
   else if(p<.64)place(2,tx,ty,tz,14+rand()*6,yaw); // Narkel palms
   else if(p<.80)place(3,tx,ty,tz,13+rand()*6,yaw); // Supari palms
   else if(p<.91)place(4,tx,ty,tz,12+rand()*4,yaw); // Bansh-jhar bamboo
   else place(5,tx,ty,tz,7+rand()*3,yaw);           // Kola understory
  }
 }

 return {
  cBot,cAam,cNar,cSup,cBam,cKol,
  botM:botM.slice(0,cBot*16),botC:botC.slice(0,cBot*3),
  aamM:aamM.slice(0,cAam*16),aamC:aamC.slice(0,cAam*3),
  narM:narM.slice(0,cNar*16),narC:narC.slice(0,cNar*3),
  supM:supM.slice(0,cSup*16),supC:supC.slice(0,cSup*3),
  bamM:bamM.slice(0,cBam*16),bamC:bamC.slice(0,cBam*3),
  kolM:kolM.slice(0,cKol*16),kolC:kolC.slice(0,cKol*3),
 };
}

self.onmessage=e=>{
 const m=e.data;
 if(m.cmd==='init'){data=m.data;villages=m.villages||[];return;}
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
   res.botM.buffer,res.botC.buffer,res.aamM.buffer,res.aamC.buffer,
   res.narM.buffer,res.narC.buffer,res.supM.buffer,res.supC.buffer,
   res.bamM.buffer,res.bamC.buffer,res.kolM.buffer,res.kolC.buffer,
  ]);
 }
};
`

export function createWorkerPool(noiseData,villages){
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
    w.postMessage({cmd:'init',data:noiseData,villages})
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
