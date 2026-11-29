/** Shared solid, projection and pixel picking. A cut is a plane through this solid,
 * never an alpha sprite clipped to a rectangle with an oval pasted on top. */
import {modelFor,crossSectionAt,renderSection,sectionTexture} from './sections.js';
export const VIEW=Object.freeze({x:.48,y:.24});
export {PIT_GEOMETRY} from './pit-geometry.js';
import {PIT_GEOMETRY} from './pit-geometry.js';
import polygonContains from './vendor/d3-polygon-contains.js';
import {LOTUS_CHANNELS} from './void-geometry.js';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const canvas=(w,h)=>{const c=document.createElement('canvas');c.width=Math.max(1,Math.ceil(w));c.height=Math.max(1,Math.ceil(h));return c;};
export function imagePixels(image,rotation=0,size=512){
 const swap=Math.abs(Math.sin(rotation))>.5,w=swap?image.height:image.width,h=swap?image.width:image.height,s=Math.min(1,size/Math.max(w,h)),c=canvas(w*s,h*s),ctx=c.getContext('2d');
 ctx.translate(c.width/2,c.height/2);ctx.rotate(rotation);ctx.drawImage(image,-image.width*s/2,-image.height*s/2,image.width*s,image.height*s);
 return {width:c.width,height:c.height,data:ctx.getImageData(0,0,c.width,c.height).data,canvas:c};
}
const DEPTH_TO_WIDTH=Object.freeze({spiced_tofu_dry:1/2.553,mackerel:1/3.269,salmon:1/1.959,luncheon_meat:1/1.86,pork_belly:1/1.908,chicken_breast:1/2,celery:1/2.963});
const sample=(im,u,v)=>{if(!im||u<0||u>1||v<0||v>1)return -1;return (clamp(Math.floor(v*im.height),0,im.height-1)*im.width+clamp(Math.floor(u*im.width),0,im.width-1))*4;};
// Filter the actual projected texel footprint, rather than enlarging a source
// edge row or blurring the complete food. Fine, front-facing watercolor stays
// at level 0; foreshortened side surfaces use correctly sized mip levels.
const organMaterials=new Map();
function organMaterial(color){if(organMaterials.has(color))return organMaterials.get(color);const c=canvas(1,1),ctx=c.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,1,1);const tex={width:1,height:1,data:ctx.getImageData(0,0,1,1).data};organMaterials.set(color,tex);return tex;}
const mipMaps=new Map();let mipCacheBytes=0;
export const textureCacheStats=()=>({entries:mipMaps.size,bytes:mipCacheBytes,max_entries:32,max_bytes:48*1024*1024});
function mipLevels(texture){
 let cached=mipMaps.get(texture);if(cached){mipMaps.delete(texture);mipMaps.set(texture,cached);return cached.levels;}let levels;
 const first={width:texture.width,height:texture.height,data:new Float32Array(texture.width*texture.height*4)};
 for(let n=0;n<texture.width*texture.height;n++){const k=n*4,a=texture.data[k+3]/255;for(let c=0;c<3;c++)first.data[k+c]=texture.data[k+c]*a;first.data[k+3]=texture.data[k+3];}
 levels=[first];while(levels.at(-1).width>1||levels.at(-1).height>1){const a=levels.at(-1),b={width:Math.max(1,Math.ceil(a.width/2)),height:Math.max(1,Math.ceil(a.height/2))};b.data=new Float32Array(b.width*b.height*4);
  for(let y=0;y<b.height;y++)for(let x=0;x<b.width;x++){const d=(y*b.width+x)*4;for(let k=0;k<4;k++){let sum=0;for(let dy=0;dy<2;dy++)for(let dx=0;dx<2;dx++)sum+=a.data[(Math.min(a.height-1,y*2+dy)*a.width+Math.min(a.width-1,x*2+dx))*4+k];b.data[d+k]=sum*.25;}}levels.push(b);
 }const bytes=levels.reduce((n,l)=>n+l.data.byteLength,0);mipMaps.set(texture,{levels,bytes});mipCacheBytes+=bytes;while(mipMaps.size>32||mipCacheBytes>48*1024*1024){const key=mipMaps.keys().next().value;mipCacheBytes-=mipMaps.get(key).bytes;mipMaps.delete(key);}return levels;
}
const textureFrames=new WeakMap();
function textureFrame(tex){let box=textureFrames.get(tex);if(box)return box;let x0=tex.width,y0=tex.height,x1=0,y1=0;for(let y=0;y<tex.height;y++)for(let x=0;x<tex.width;x++)if(tex.data[(y*tex.width+x)*4+3]>=80){x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);}box={x0,y0,width:x1-x0,height:y1-y0};textureFrames.set(tex,box);return box;}

function filteredChannel(level,x,y,channel){
 x=clamp(x,0,level.width-1);y=clamp(y,0,level.height-1);const x0=Math.floor(x),y0=Math.floor(y),x1=Math.min(level.width-1,x0+1),y1=Math.min(level.height-1,y0+1),fx=x-x0,fy=y-y0,data=level.data,W=level.width;
 return data[(y0*W+x0)*4+channel]*(1-fx)*(1-fy)+data[(y0*W+x1)*4+channel]*fx*(1-fy)+data[(y1*W+x0)*4+channel]*(1-fx)*fy+data[(y1*W+x1)*4+channel]*fx*fy;
}

function exteriorMask(image,size=256){
 const raw=imagePixels(image,0,size),W=raw.width,H=raw.height,d=raw.data;let x0=W,y0=H,x1=0,y1=0;
 for(let y=0;y<H;y++)for(let x=0;x<W;x++)if(d[(y*W+x)*4+3]>=80){x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);}
 const outside=new Uint8Array(W*H),queue=[];for(let x=0;x<W;x++)queue.push(x,(H-1)*W+x);for(let y=0;y<H;y++)queue.push(y*W,y*W+W-1);
 for(let i=0;i<queue.length;i++){const at=queue[i];if(outside[at]||d[at*4+3]>=80)continue;outside[at]=1;const x=at%W;for(const n of [x?at-1:-1,x<W-1?at+1:-1,at-W,at+W])if(n>=0&&n<W*H&&!outside[n])queue.push(n);}
 return {W,H,outside,x0,y0,width:x1-x0+1,height:y1-y0+1};
}

function componentAt(food,u,v){const parts=food.componentProfile?.[Math.min(127,Math.floor(u*128))];if(!parts)return {parts,part:null};let part=null,distance=Infinity;for(const p of parts){const d=v<p.range[0]?p.range[0]-v:v>p.range[1]?v-p.range[1]:0;if(d<distance){part=p;distance=d;}}if(distance>.025)return {parts,part:null};const anatomy=food.rules?.parts?.find(p=>['leaf','petiole'].includes(p.type)&&u>=p.start&&u<=p.end),required=food.rules?.parts?.some(p=>p.required&&u>=p.start&&u<=p.end);if(anatomy&&!required&&part)part={...part,tissue:anatomy.type==='petiole'?'stem':'leaf',standalone:true};return {parts,part};}

function enclosedPores(image){
 const im=imagePixels(image,0,192),{width:W,height:H,data}=im,visited=new Uint8Array(W*H),pores=[];
 for(let at=0;at<W*H;at++){if(visited[at]||data[at*4+3]>40)continue;const q=[at];visited[at]=1;let edge=false,sx=0,sy=0;
  for(let i=0;i<q.length;i++){const p=q[i],x=p%W,y=Math.floor(p/W);sx+=x;sy+=y;edge||=x===0||x===W-1||y===0||y===H-1;for(const n of [x?p-1:-1,x<W-1?p+1:-1,p-W,p+W])if(n>=0&&n<W*H&&!visited[n]&&data[n*4+3]<=40){visited[n]=1;q.push(n);}}
  if(!edge&&q.length>3){const x=sx/q.length,y=sy/q.length,rx=2*Math.sqrt(q.reduce((n,p)=>n+(p%W-x)**2,0)/q.length)/W,ry=2*Math.sqrt(q.reduce((n,p)=>n+(Math.floor(p/W)-y)**2,0)/q.length)/H;pores.push({x:x/W,y:y/H,rx:Math.max(.008,rx),ry:Math.max(.008,ry),angle:0});}
 }return pores;
}
export class FoodVolume {
 constructor(food,proxy,face,flesh,stem){
  this.food=food;this.faceImage=face;this.model=modelFor(food);this.skin=imagePixels(proxy,0,1024);this.pit=PIT_GEOMETRY[food.id];this.flesh=flesh?imagePixels(flesh,this.pit?.faceRotation??this.model.assetTransform.rotation):null;this.faces=new Map();this.cache=new Map();this.pieces=new Map();this.pieceCacheBytes=0;this.pieceCacheLimit=128*1024*1024;this.atlases=new Map();this.rayBuilds=0;this.rasterBuilds=0;this.rasterTimings=[];this.pixelDensity=1.35;this.maxDepth=Math.max(...(food.sectionDepthProfile||[1]))*(DEPTH_TO_WIDTH[food.id]||1);
  if(food.id==='shiitake')this.maxDepth=.55;
  this.box=['block','loaf'].includes(this.model.silhouette);this.pit=PIT_GEOMETRY[food.id];this.profiles=Array.from({length:1025},(_,i)=>{const s=this.section(i/1024),span=Math.max(.001,(s.intervals.at(-1)?.[1]||0)-(s.intervals[0]?.[0]||0));return s.intervals.map(([a,b])=>({a,b,cy:(a+b)/2,iy:2/Math.max(.00001,b-a),rz:Math.max(.003,s.depth/2*Math.min(1,(b-a)/span)*(DEPTH_TO_WIDTH[food.id]||1)),part:food.id==='shiitake'?'cap':undefined}));});
  this.organFieldFlags=new Uint8Array(128*512);for(let x=0;x<128;x++){const parts=food.componentProfile?.[x];if(!parts?.some(p=>p.tissue!=='body'))continue;for(let y=0;y<512;y++){const {part}=componentAt(food,(x+.5)/128,(y+.5)/512);if(part&&part.tissue!=='body'&&(part.standalone||!(parts.some(p=>p.tissue==='body'&&p.range[0]<part.range[0])&&parts.some(p=>p.tissue==='body'&&p.range[1]>part.range[1]))))this.organFieldFlags[x*512+y]=1;}}
  const voids=food.id==='lotus_root'?LOTUS_CHANNELS:food.id==='tofu_puff'?enclosedPores(face):[],facePixels=imagePixels(face,0,512),frame=textureFrame(facePixels),ox=frame.x0/facePixels.width,oy=frame.y0/facePixels.height,fx=frame.width/facePixels.width,fy=frame.height/facePixels.height;this.voids=voids.map((p,i)=>({...p,x:(p.x-ox)/fx,y:(p.y-oy)/fy,rx:p.rx/fx,ry:p.ry/fy,c:Math.cos(p.angle),s:Math.sin(p.angle),u:.30+(i*.173)%.4,ru:.24+(i%3)*.035,through:food.id==='lotus_root'}));
  this.sourceProjectedSkin=true;this.aspect=proxy.width/proxy.height;this.wholeFootprint=exteriorMask(proxy,1024);{const m=this.wholeFootprint;for(let n=0;n<m.outside.length;n++)m.outside[n]=this.skin.data[n*4+3]<16?1:0;}this.sectionDomains=new Map();
  if(DEPTH_TO_WIDTH[food.id])this.crossMask=exteriorMask(face);
  if(food.sectionContour&&!['shiitake','avocado','peach'].includes(food.id)){const W=256,H=256,outside=new Uint8Array(W*H);for(let y=0;y<H;y++)for(let x=0;x<W;x++)outside[y*W+x]=food.sectionContour.rings.some(r=>polygonContains(r,[(x+.5)/W,(y+.5)/H]))?0:1;this.crossMask={W,H,outside,x0:0,y0:0,width:W,height:H};}
  if(food.id==='shiitake'){this.mushroomFace=imagePixels(face,0,1024);const m=this.mushroomFace,b=textureFrame(m),W=m.width,H=m.height;this.capFrame=b;this.capColumnTop=new Int16Array(W);this.capColumnBottom=new Int16Array(W);for(let x=0;x<W;x++){let top=H,bottom=0;for(let y=0;y<H;y++)if(m.data[(y*W+x)*4+3]>=80){top=Math.min(top,y);bottom=Math.max(bottom,y);}this.capColumnTop[x]=top;this.capColumnBottom[x]=bottom;}this.capRoof=new Float32Array(257);this.capUnder=new Float32Array(257);const edgeBottom=(this.capColumnBottom[b.x0+1]+this.capColumnBottom[b.x0+b.width-1])/2;for(let i=0;i<=256;i++){const r=i/256,x1=Math.round(b.x0+b.width*(.5-r*.498)),x2=Math.round(b.x0+b.width*(.5+r*.498)),top=(this.capColumnTop[x1]+this.capColumnTop[x2])/2,bottom=(this.capColumnBottom[x1]+this.capColumnBottom[x2])/2;this.capRoof[i]=Math.max(.008,(edgeBottom-top)/b.width*.98);this.capUnder[i]=Math.max(0,(edgeBottom-bottom)/b.width*.98);}this.capBodies=Array.from({length:1025},(_,i)=>{const t=Math.sqrt(Math.max(0,1-((i/1024-.5)/.49)**2)),a=.5-.49*t,b=.5+.49*t;return {a,b,cy:.5,iy:2/Math.max(.001,b-a),rz:.275,part:'cap'};});}
  if(food.id==='lotus_root'){const N=256;this.channelMask=new Uint8Array(N*N);for(let y=0;y<N;y++)for(let x=0;x<N;x++){const vx=(x+.5)/N,vy=(y+.5)/N;for(const p of this.voids){const dx=vx-p.x,dy=vy-p.y;if(((dx*p.c+dy*p.s)/p.rx)**2+((-dx*p.s+dy*p.c)/p.ry)**2<1){this.channelMask[y*N+x]=1;break;}}}}
 }
 setPrep(half,pit){if(half)this.open=imagePixels(half,this.pit?.faceRotation??this.model.assetTransform.rotation);if(pit)this.pitImage=imagePixels(pit,this.pit?.faceRotation??this.model.assetTransform.rotation);this.cache.clear();}
 section(u){const k=clamp(Math.floor(u*127),0,127),t=u*127-k,a=this.food.sectionProfile?.[k]||crossSectionAt(this.food,u).intervals,b=this.food.sectionProfile?.[Math.min(127,k+1)]||a;
  const intervals=a.length===b.length?a.map((r,i)=>[r[0]+(b[i][0]-r[0])*t,r[1]+(b[i][1]-r[1])*t]):a;
  const ds=this.food.sectionDepthProfile,depth=ds?ds[k]+((ds[Math.min(127,k+1)]||ds[k])-ds[k])*t:crossSectionAt(this.food,u).depthScale;
  return {intervals,depth};
 }
 sectionDomain(u){
  const key=Math.round(u*40);if(this.sectionDomains.has(key))return this.sectionDomains.get(key);
  const tex=imagePixels(sectionTexture(this.food,this.faceImage,key/40),0,256),frame=textureFrame(tex),domain={tex,frame};this.sectionDomains.set(key,domain);return domain;
 }
 field(u,v,z,H,half=false){
  if(u<0||u>1||v<0||v>1)return null;if(this.wholeFootprint&&half){const m=this.wholeFootprint,px=Math.floor(u*m.W),py=Math.floor(v*m.H);if(m.outside[py*m.W+px])return null;}if(this.wholeFootprint&&!half){const m=this.wholeFootprint,px=Math.floor((u-VIEW.x*z/H/this.aspect)*m.W),py=Math.floor((v-VIEW.y*z/H)*m.H);if(px<0||px>=m.W||py<0||py>=m.H||m.outside[py*m.W+px])return null;}const solids=this.profiles[clamp(Math.round(u*1024),0,1024)],Z=z/H;
  if(this.food.id==='shiitake'){
   // Prepared cap, no stem. Cap edge rests on the board-facing underside;
   // each YZ cut intersects the same continuous shallow dome/shell.
   const radial=((u-.5)/.49)**2+((v-.5)/.49)**2;if(radial>1)return null;
   const radiusIndex=Math.min(256,Math.round(Math.sqrt(radial)*256)),roof=this.capRoof[radiusIndex],under=this.capUnder[radiusIndex];
   return Z>=under&&Z<=roof?this.capBodies[clamp(Math.round(u*1024),0,1024)]:null;
  }
  if(this.food.id==='camembert'){const b=solids.find(b=>v>=b.a&&v<=b.b);if(!b||Math.abs(Z)>.14)return null;if(this.crossMask){const m=this.crossMask,x=Math.floor((v-b.a)/(b.b-b.a)*(m.width-1)),y=Math.floor((.5-Z/.28)*(m.height-1));if(m.outside[y*m.W+x])return null;}return b;}
  for(const body of solids){const {a,b,cy,iy,rz}=body;if(v<a||v>b)continue;const yy=(v-cy)*iy,zz=Z/rz;
   const isOrgan=this.organFieldFlags[clamp(Math.floor(u*128),0,127)*512+clamp(Math.floor(v*512),0,511)];
   if(this.crossMask&&!half&&!isOrgan&&(this.food.id!=='celery'||u>=.22)){const m=this.crossMask,xx=this.model.faceTangent==='x'?(yy+1)*.5:.5-zz*.5,yyy=this.model.faceTangent==='x'?.5-zz*.5:(yy+1)*.5,mx=Math.floor(m.x0+xx*(m.width-1)),my=Math.floor(m.y0+yyy*(m.height-1));if(Math.abs(yy)>1||Math.abs(zz)>1||m.outside[my*m.W+mx])continue;}
   else if(this.box?yy**6+zz**6>1:yy*yy+zz*zz>1)continue;
   if(this.voids.length){const vx=((v-cy)*iy+1)/2,vy=(1-Z/rz)/2;if(this.channelMask){if(this.channelMask[clamp(Math.floor(vy*256),0,255)*256+clamp(Math.floor(vx*256),0,255)])continue;}else{let air=false;for(const p of this.voids){const dx=vx-p.x,dy=vy-p.y,xx=(dx*p.c+dy*p.s)/p.rx,yy=(-dx*p.s+dy*p.c)/p.ry,q=xx*xx+yy*yy+((u-p.u)/p.ru)**2;if(q<1){air=true;break;}}if(air)continue;}}
   if(!half&&!isOrgan){const {tex,frame}=this.sectionDomain(u),tx=this.model.faceTangent==='x'?(yy+1)*.5:.5-zz*.5,ty=this.model.faceTangent==='x'?.5-zz*.5:(yy+1)*.5,px=frame.x0+tx*frame.width,py=frame.y0+ty*frame.height;if(filteredChannel(tex,px,py,3)<16)continue;}
   if(half&&Z>0)continue;
   if(half&&this.pit){const p=this.pit,q=((u-p.center)/p.rx)**2+((v-p.y)/p.ry)**2+(Z/p.rz)**2;if(q<1)return null;}
   return body;
  }return null;
 }
 atlas(L,H,half,flip){
  const density=this.pixelDensity,key=[L,H,half,flip,density].join(':');if(this.atlases.has(key))return this.atlases.get(key);
  const R=H*this.maxDepth/2,left=Math.floor((-VIEW.x*(half?0:R)-2)*density)/density,top=Math.floor((-H/2-VIEW.y*(half?0:R)-2)*density)/density,w=Math.ceil((L+VIEW.x*R+2-left)*density),h=Math.ceil((H/2+VIEW.y*R+2-top)*density),size=w*h;
  const a={L,H,half,flip,density,R,left,top,w,h,front:new Float32Array(size),back:new Float32Array(size),counts:new Uint8Array(size).fill(255),extra:new Map()};this.atlases.set(key,a);while(this.atlases.size>4)this.atlases.delete(this.atlases.keys().next().value);return a;
 }
 ray(a,n,sx,sy){
  if(a.counts[n]!==255)return;this.rayBuilds++;const {L,H,half,flip,R}=a,near=half?0:R,far=-R,step=(near-far)/48;
  const inside=z=>{const u=(sx+VIEW.x*z)/L,v=.5+(sy+VIEW.y*z)/H;return !!this.field(u,flip?1-v:v,z,H,half);};
  const segments=[];let previous=near,was=inside(near),entry=near;
  for(let k=1;k<=48;k++){
   const z=k===48?far:near-k*step,solid=inside(z);
   if(solid!==was){let lo=z,hi=previous;for(let j=0;j<7;j++){const mid=(lo+hi)/2;if(inside(mid)===solid)lo=mid;else hi=mid;}if(solid)entry=lo;else segments.push(entry,hi);}
   if(k===48&&solid)segments.push(entry,far);previous=z;was=solid;
  }
  a.counts[n]=segments.length/2;if(segments.length){a.front[n]=segments[0];a.back[n]=segments[1];if(segments.length>2)a.extra.set(n,new Float32Array(segments));}
 }
 faceAt(u){const size=Math.round(192*this.pixelDensity/1.35),k=Math.round(u*1024)+':'+size;if(this.faces.has(k))return this.faces.get(k);const c=canvas(size,size);c.getContext('2d').drawImage(sectionTexture(this.food,this.faceImage,u),0,0,size,size);const f={width:size,height:size,data:c.getContext('2d').getImageData(0,0,size,size).data};this.faces.set(k,f);while(this.faces.size>32)this.faces.delete(this.faces.keys().next().value);return f;}
 pieceKey(piece){return piece.pieceId+':'+piece.tissueMaskState+':'+(piece.halfIndex||0);}
 retainPieces(pieces){const ids=new Set(pieces.map(p=>p.pieceId));for(const [key,p] of this.pieces)if(!ids.has(p.pieceId)){this.pieceCacheBytes-=p.bytes;this.pieces.delete(key);}}
 rememberPiece(piece,key,render){const identity=this.pieceKey(piece),old=this.pieces.get(identity);if(old)this.pieceCacheBytes-=old.bytes;this.pieces.delete(identity);const bytes=render.pixels.byteLength+render.depth.byteLength+render.sources.byteLength+render.canvas.width*render.canvas.height*4;this.pieces.set(identity,{pieceId:piece.pieceId,key,render,bytes});this.pieceCacheBytes+=bytes;while(this.pieces.size>512||this.pieceCacheBytes>this.pieceCacheLimit){const first=this.pieces.keys().next().value;this.pieceCacheBytes-=this.pieces.get(first).bytes;this.pieces.delete(first);}return render;}
 render(piece,L,H){
  const [lo,hi]=piece.sourceInterval,half=piece.tissueMaskState==='half_pitted',key=[lo.toFixed(8),hi.toFixed(8),half,piece.halfIndex||0,L.toFixed(2),H.toFixed(2),this.pixelDensity].join(':');const identity=this.pieceKey(piece),retained=this.pieces.get(identity);if(retained?.key===key){this.pieces.delete(identity);this.pieces.set(identity,retained);return retained.render;}if(this.cache.has(key))return this.rememberPiece(piece,key,this.cache.get(key));const started=performance.now();
  this.rasterBuilds++;const flip=half&&piece.halfIndex===1,atlas=this.atlas(L,H,half,flip),{R,density}=atlas,pad=2,left=Math.floor((lo*L-VIEW.x*(half?0:R)-pad)*density)/density,right=hi*L+VIEW.x*R+pad,top=atlas.top,bottom=H/2+VIEW.y*R+pad;
  if(!atlas.base&&(lo>0||hi<1)&&!atlas.buildingBase){atlas.buildingBase=true;this.render({pieceId:'geometry-base',sourceInterval:[0,1],tissueMaskState:piece.tissueMaskState,halfIndex:piece.halfIndex},L,H);atlas.buildingBase=false;}
  const w=Math.max(1,Math.ceil((right-left)*density)),h=Math.max(1,Math.ceil((bottom-top)*density)),cv=canvas(w,h),ctx=cv.getContext('2d'),im=ctx.createImageData(w,h),depth=new Float32Array(w*h).fill(-Infinity),sources=new Float32Array(w*h).fill(-1),offset=Math.round((left-atlas.left)*density);
  const materials=[],materialIds=new Map(),material=new Uint8Array(w*h),uv=new Float32Array(w*h*2),shades=new Float32Array(w*h);
  const rgba32=new Uint32Array(im.data.buffer,im.data.byteOffset,w*h),base=atlas.base;
  const face=hi<.999999&&!half?this.faceAt(hi):null;
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
   const sx=left+(i+.5)/density,sy=top+(j+.5)/density,gx=offset+i;if(gx<0||gx>=atlas.w||j>=atlas.h)continue;if(this.wholeFootprint&&!half){const m=this.wholeFootprint,px=Math.floor(sx/L*m.W),py=Math.floor((.5+sy/H)*m.H);if(px<0||px>=m.W||py<0||py>=m.H||m.outside[py*m.W+px])continue;}const n=j*atlas.w+gx;
   if(base){const u=base.sources[n];if(u>=lo&&u<hi){const index=j*w+i;rgba32[index]=base.rgba32[n];depth[index]=base.depth[n];sources[index]=u;continue;}if(u>=0&&u<lo)continue;}
   this.ray(atlas,n,sx,sy);const count=atlas.counts[n];if(!count)continue;
   const cutNear=(hi*L-sx)/VIEW.x,cutFar=(lo*L-sx)/VIEW.x,segments=count>1?atlas.extra.get(n):null;let z,far,entry,found=false;
   for(let k=0;k<count;k++){entry=segments?segments[k*2]:atlas.front[n];const exit=segments?segments[k*2+1]:atlas.back[n];z=Math.min(entry,cutNear);far=Math.max(exit,cutFar);if(z>=far){found=true;break;}}
   if(!found)continue;let u=(sx+VIEW.x*z)/L,v=.5+(sy+VIEW.y*z)/H,body=this.field(u,flip?1-v:v,z,H,half),cut=cutNear<=entry+.00005&&hi<.999999;
   if(!body){const probe=Math.max(far,z-.04),pu=(sx+VIEW.x*probe)/L,pv=.5+(sy+VIEW.y*probe)/H;body=this.field(pu,flip?1-pv:pv,probe,H,half);}if(!body)continue;
   let tex=this.skin,tu=u,tv=flip?1-v:v,shade=1,chart='body';
   if(half){
    // The top, the cavity cup and the transverse end are parts of one solid.
    tex=this.flesh||this.open||this.skin;
    if(z<-.7&&!cut){const p=this.pit,cavity=p&&Math.abs(((u-p.center)/p.rx)**2+((tv-p.y)/p.ry)**2+(z/H/p.rz)**2-1)<.12;tex=cavity?(this.open||tex):this.skin;shade=cavity?.78+.22*Math.max(0,1+z/(H*.3)):.88+.12*(1+z/R);}
    if(cut)shade*=.95;
   }else if(cut&&this.food.id==='avocado'&&this.flesh){tex=this.flesh;shade=.96+.04*z/R;
   }else if(cut&&face){tex=face;const vv=(v-body.a)/(body.b-body.a),zz=.5-z/(2*H*body.rz);if(this.model.faceTangent==='x'){tu=vv;tv=zz;}else{tu=zz;tv=vv;}}
   if(this.sourceProjectedSkin&&!cut&&!half){chart='source-painted-relief';tex=this.skin;tu=sx/L;tv=.5+sy/H;}
   if(cut&&!half){const {parts:components,part:organ}=componentAt(this.food,u,v);if(organ&&organ.tissue!=='body'){const surface=!organ.standalone&&components.some(p=>p.tissue==='body'&&p.range[0]<organ.range[0])&&components.some(p=>p.tissue==='body'&&p.range[1]>organ.range[1]),top=H*body.rz*Math.sqrt(Math.max(0,1-((v-body.cy)*body.iy)**2));if(!surface||z>=top-H*.025){chart='organ';tex=organMaterial(organ.color||'#809256');tu=.5;tv=.5;}}}
   if(this.pit&&this.flesh&&cut){
    // A transverse half-fruit cap is a YZ material plane, not one stretched
    // source-X column of the longitudinal display artwork. Real skin forms
    // the thin outer shell; the finite pit cavity stays in field().
    const yy=((flip?1-v:v)-body.cy)*body.iy,zz=z/(H*body.rz);
    if(yy*yy+zz*zz>.94){chart='fruit-rind';tex=this.skin;tu=u;tv=flip?1-v:v;}
    else{chart='fruit-flesh-cross';tex=this.flesh;tu=this.pit.center+(u-this.pit.center)*.25+zz*.15;tv=this.pit.y+yy*.28;}
   }
   if(half&&!cut&&(tex===this.flesh||tex===this.open)){const k=sample(tex,tu,tv);if(k<0||tex.data[k+3]<16){chart='fruit-rind';tex=this.skin;tu=u;tv=flip?1-v:v;}}
   if(this.mushroomFace&&cut){tex=this.mushroomFace;const nx=(u-.5)/.49,ny=(v-.5)/.49,index=Math.min(256,Math.round(Math.hypot(nx,ny)*256)),roof=this.capRoof[index],under=this.capUnder[index],fraction=clamp((z/H-under)/Math.max(.001,roof-under),0,1),x=clamp(Math.round(this.capFrame.x0+(ny+1)*.5*this.capFrame.width),0,tex.width-1),y=this.capColumnTop[x]+(1-fraction)*(this.capColumnBottom[x]-this.capColumnTop[x]);tu=(x+.5)/tex.width;tv=(y+.5)/tex.height;}
   if(tex===face){const frame=textureFrame(tex);tu=(frame.x0+tu*frame.width+.5)/tex.width;tv=(frame.y0+tv*frame.height+.5)/tex.height;}
   if(tu<0||tu>1||tv<0||tv>1)continue;
   let charts=materialIds.get(tex);if(!charts){charts=new Map();materialIds.set(tex,charts);}let id=charts.get(chart);if(!id){id=materials.push({tex,chart,levels:null});charts.set(chart,id);}const index=j*w+i;
   material[index]=id;uv[index*2]=tu*tex.width-.5;uv[index*2+1]=tv*tex.height-.5;shades[index]=shade;depth[index]=z;sources[index]=u;
  }
  const filterLevels=new Array(12).fill(0),missingMaterial=new Uint8Array(w*h);let missingMaterialCount=0;const missingSamples=[];
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
   const n=j*w+i,id=material[n];if(!id)continue;const m=materials[id-1],levels=m.levels||(m.levels=mipLevels(m.tex)),x=uv[n*2],y=uv[n*2+1];
   const dx=i+1<w&&material[n+1]===id?n+1:i&&material[n-1]===id?n-1:n,dy=j+1<h&&material[n+w]===id?n+w:j&&material[n-w]===id?n-w:n;
   const footprint=Math.max(1,Math.hypot(uv[dx*2]-x,uv[dx*2+1]-y),Math.hypot(uv[dy*2]-x,uv[dy*2+1]-y)),lod=Math.min(levels.length-1,Math.log2(footprint)),lo=Math.floor(lod),hi=Math.min(levels.length-1,lo+1),t=lod-lo,a=levels[lo],b=levels[hi],scaleA=2**lo,scaleB=2**hi;filterLevels[lo]++;
   const alpha=filteredChannel(a,(x+.5)/scaleA-.5,(y+.5)/scaleA-.5,3)*(1-t)+filteredChannel(b,(x+.5)/scaleB-.5,(y+.5)/scaleB-.5,3)*t;
   if(alpha<.5){missingMaterial[n]=1;missingMaterialCount++;if(missingSamples.length<12)missingSamples.push({chart:m.chart,tu:(x+.5)/m.tex.width,tv:(y+.5)/m.tex.height,source:sources[n],z:depth[n],pixel:[i,j]});depth[n]=-Infinity;sources[n]=-1;continue;}
   for(let k=0;k<3;k++)im.data[n*4+k]=(filteredChannel(a,(x+.5)/scaleA-.5,(y+.5)/scaleA-.5,k)*(1-t)+filteredChannel(b,(x+.5)/scaleB-.5,(y+.5)/scaleB-.5,k)*t)*shades[n]*255/alpha;im.data[n*4+3]=255;
  }
  let interiorMissing=0;for(let j=1;j<h-1;j++)for(let i=1;i<w-1;i++){const n=j*w+i;if(!missingMaterial[n])continue;let enclosed=true;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const m=n+dy*w+dx;if(!missingMaterial[m]&&!im.data[m*4+3])enclosed=false;}if(enclosed)interiorMissing++;}

  // Resolve silhouette coverage at subpixels. Texture filtering cannot repair
  // a binary staircase in the volume mask; real pores and cut planes must
  // contribute to coverage too, without feathering the entire sprite.
  const solid=new Uint8Array(w*h);for(let n=0;n<w*h;n++)solid[n]=im.data[n*4+3]>0?1:0;
  const subHit=(sx,sy)=>{if(this.wholeFootprint&&!half){const m=this.wholeFootprint,px=Math.floor(sx/L*m.W),py=Math.floor((.5+sy/H)*m.H);if(px<0||px>=m.W||py<0||py>=m.H||m.outside[py*m.W+px])return false;}const near=Math.min(half?0:R,(hi*L-sx)/VIEW.x),far=Math.max(-R,(lo*L-sx)/VIEW.x);if(near<far)return false;
   for(let k=0;k<=24;k++){const z=near+(far-near)*k/24,u=(sx+VIEW.x*z)/L,v=.5+(sy+VIEW.y*z)/H;if(this.field(u,flip?1-v:v,z,H,half))return true;}return false;};
  for(let j=1;j<h-1;j++)for(let i=1;i<w-1;i++){const n=j*w+i;if(missingMaterial[n])continue;const neighbors=[n-1,n+1,n-w,n+w],edge=solid[n]?neighbors.some(m=>!solid[m]):neighbors.some(m=>solid[m]);if(!edge)continue;
   const sx=left+(i+.5)/density,sy=top+(j+.5)/density;let count=0;for(const dy of [-.25,.25])for(const dx of [-.25,.25])if(subHit(sx+dx/density,sy+dy/density))count++;
   if(count&&!solid[n]){const m=neighbors.find(k=>solid[k]);for(let k=0;k<3;k++)im.data[n*4+k]=im.data[m*4+k];depth[n]=depth[m];sources[n]=sources[m];}im.data[n*4+3]=count*255/4;
   if(!count){depth[n]=-Infinity;sources[n]=-1;}
  }

  let minX=w,minY=h,maxX=0,maxY=0;for(let j=0;j<h;j++)for(let i=0;i<w;i++)if(im.data[(j*w+i)*4+3]>40){minX=Math.min(minX,i);minY=Math.min(minY,j);maxX=Math.max(maxX,i+1);maxY=Math.max(maxY,j+1);}
  const opaqueBounds=minX<=maxX&&minY<=maxY?{left:left+minX/density,right:left+maxX/density,top:top+minY/density,bottom:top+maxY/density}:{left:lo*L,right:lo*L,top:0,bottom:0};
  ctx.putImageData(im,0,0);const result={filtering:{method:'premultiplied-alpha projected-footprint trilinear mipmaps; no edge extension or whole-image blur',levels:filterLevels,missing_material_pixels:missingMaterialCount,missing_samples:missingSamples,unpainted_tissue_interior_pixels:interiorMissing},canvas:cv,left,top,width:w/density,height:h/density,density,depth,sources,pixels:im.data,rgba32,L,H,lo,hi,half,flip,opaqueBounds};if(lo===0&&hi===1)atlas.base=result;this.rememberPiece(piece,key,result);this.cache.set(key,result);while(this.cache.size>16)this.cache.delete(this.cache.keys().next().value);this.rasterTimings.push(performance.now()-started);if(this.rasterTimings.length>64)this.rasterTimings.shift();return result;
 }
 pick(render,x,y){const i=Math.floor((x-render.left)*render.density),j=Math.floor((y-render.top)*render.density);if(i<0||i>=render.canvas.width||j<0||j>=render.canvas.height)return null;const n=j*render.canvas.width+i,u=render.sources[n];return u<0?null:{u:clamp(u,render.lo,render.hi),z:render.depth[n]};}
 pitPosition(L,H){const p=this.pit;return {x:p.center*L,y:(.5-p.y)*H,z:0,rx:p.rx*L,ry:p.ry*H,rz:p.rz*H};}
 drawPit(ctx,render,originX,y,lift=0,dx=0,dy=0){
  const texture=this.pitImage;if(!this.pit||!texture)return;const p=this.pitPosition(render.L,render.H),density=render.density;p.y+=dy;
  const cached=this.pitFrame;if(cached&&cached.render===render&&cached.lift===lift&&cached.dx===dx&&cached.dy===dy){ctx.drawImage(cached.canvas,originX+cached.left,y+cached.top,cached.width,cached.height);return;}
  const left=p.x-p.rx-VIEW.x*(p.rz+lift)+dx,top=p.y-p.ry-VIEW.y*(p.rz+lift),w=Math.ceil((p.rx*2+VIEW.x*p.rz*2)*density),h=Math.ceil((p.ry*2+VIEW.y*p.rz*2)*density),cv=canvas(w,h),c=cv.getContext('2d'),im=c.createImageData(w,h);
  const ax=VIEW.x/p.rx,ay=VIEW.y/p.ry,az=1/p.rz,A=ax*ax+ay*ay+az*az,renderWidth=render.canvas.width,renderHeight=render.canvas.height;
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
   const sx=left+(i+.5)/density,sy=top+(j+.5)/density,bx=(sx-p.x-dx+VIEW.x*lift)/p.rx,by=(sy-p.y+VIEW.y*lift)/p.ry,B=2*(ax*bx+ay*by),C=bx*bx+by*by-1,D=B*B-4*A*C;if(D<0)continue;
   const z=(-B+Math.sqrt(D))/(2*A),Z=z+lift,X=sx+VIEW.x*Z-dx,Y=sy+VIEW.y*Z;
   const ix=Math.floor((sx-render.left)*density),iy=Math.floor((sy-render.top)*density);if(render.depth&&ix>=0&&ix<renderWidth&&iy>=0&&iy<renderHeight&&render.depth[iy*renderWidth+ix]>Z+.05)continue;
   const k=sample(texture,.5+(X-p.x)/(p.rx*2),.5-(Y-p.y)/(p.ry*2));if(k<0)continue;const d=(j*w+i)*4;im.data[d]=texture.data[k];im.data[d+1]=texture.data[k+1];im.data[d+2]=texture.data[k+2];im.data[d+3]=texture.data[k+3];
  }
  c.putImageData(im,0,0);this.pitFrame={render,lift,dx,dy,canvas:cv,left,top,width:w/density,height:h/density};ctx.drawImage(cv,originX+left,y+top,w/density,h/density);
 }
}
