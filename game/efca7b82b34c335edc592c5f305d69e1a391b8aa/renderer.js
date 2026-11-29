import {WORLD_SCALE,KNIFE_DIMENSIONS} from './world-scale.js';
import {ResourceQueue} from './resources.js';
import {FoodVolume,VIEW,imagePixels} from './volume.js';
import {logicalPointer} from './fullscreen.js';
import {clamp} from './engine.js';
import {modelFor,registerSectionFlesh,registerSectionEnds} from './sections.js';
export const imageQueue=new ResourceQueue(3,96);
export const imageCache=imageQueue.entries;
export const imageMeasurements=new Map();
export const assetURL=path=>window.__SLICING_ASSETS?.[path]||window.__SLICING_IMAGE_PATHS?.[path]||path;
export function loadImage(path,priority=10){return imageQueue.load(path,()=>new Promise((resolve,reject)=>{
 const started=performance.now(),i=new Image();const timer=setTimeout(()=>reject(Error('图片加载超时：'+path)),15000);
 i.onload=async()=>{try{const loaded=performance.now();await i.decode?.();const resource=globalThis.performance?.getEntriesByName?.(assetURL(path)).at(-1);imageMeasurements.delete(path);imageMeasurements.set(path,{path,load_event_ms:loaded-started,decode_wait_ms:performance.now()-loaded,download_ms:resource?resource.responseEnd-resource.startTime:null});while(imageMeasurements.size>96)imageMeasurements.delete(imageMeasurements.keys().next().value);clearTimeout(timer);resolve(i);}catch(e){clearTimeout(timer);reject(e);}};i.onerror=()=>{clearTimeout(timer);reject(Error('图片加载失败：'+path));};i.decoding='async';i.src=assetURL(path);
}),priority);}
const ease=x=>1-(1-clamp(x,0,1))**3;
export class Scene {
  constructor(canvas,reduced=false){this.canvas=canvas;this.ctx=canvas.getContext('2d');this.reduced=reduced;this.ready=false;this.token=0;this.particles=[];this.boardPage=0;this.centerY=290;this.knifeX=640;this.dirty=true;this.resize();}
  resize(){const raw=this.canvas.getBoundingClientRect(),r=window.innerHeight>window.innerWidth?{width:raw.height,height:raw.width}:raw,dpr=Math.min(window.devicePixelRatio||1,1.75);if(r.width>0&&r.height>0){const scale=Math.min(r.width/1400,r.height/620)*dpr;this.canvas.width=Math.max(700,Math.round(1400*scale));this.canvas.height=Math.round(this.canvas.width*620/1400);}if(this.volume)this.volume.pixelDensity=Math.max(1.35,Math.min(2,Math.ceil(this.canvas.width/1400*4)/4));this.draw();}
  async set(food,config,engine=null,kitchen={}){
    const token=++this.token,started=performance.now();
    const [whole,face,board,knife,flesh,ends,stem]=await Promise.all([loadImage(food.gameWhole||food.whole),loadImage(engine?(food.gameFace||food.face):food.face),loadImage('assets/kitchen/'+config.boardId+'.webp'),loadImage('assets/kitchen/'+config.knifeId+'.webp'),food.sectionFlesh?loadImage(food.sectionFlesh):Promise.resolve(null),Promise.all((food.endFaces||[]).map(path=>loadImage(path))),food.stemFace?loadImage(food.stemFace):Promise.resolve(null)]);if(token!==this.token)return;
    Object.assign(this,{whole,face,board,knife,food,config,engine});this.boardPage=0;this.particles=[];this.knifeSpec=kitchen.knives?.find(k=>k.id===config.knifeId)||{};this.boardSpec=kitchen.boards?.find(k=>k.id===config.boardId)||{};registerSectionFlesh(food.id,flesh);registerSectionEnds(food.id,ends);this.knifePixels=imagePixels(knife);this.boardPixels=imagePixels(board,0,1024);this.model=modelFor(food);
    // Keep the source whole in preparation; the cutting proxy retains all visible tissue.
    this.proxy=whole;
    {
      const b=this.model.bodyBounds||[0,0,1,1];const w=(b[2]-b[0])*whole.width,h=(b[3]-b[1])*whole.height;
      const rotation=this.model.assetTransform?.rotation||0,swap=Math.abs(Math.sin(rotation))>.5;
      const p=document.createElement('canvas');p.width=Math.round(swap?h:w);p.height=Math.round(swap?w:h);const pc=p.getContext('2d');pc.translate(p.width/2,p.height/2);pc.rotate(rotation);if(this.model.assetTransform?.flipX)pc.scale(-1,1);pc.drawImage(whole,b[0]*whole.width,b[1]*whole.height,w,h,-w/2,-h/2,w,h);this.proxy=p;
    }
    const aspect=this.proxy.width/this.proxy.height;this.length=food.displayLength||Math.min(520,Math.max(235,205*aspect));this.height=this.length/aspect;
    if(this.height>265){this.length*=265/this.height;this.height=265;}
    this.baseLength=this.length;this.baseHeight=this.height;
    this.volumes||=new Map();const sourceKey=[food.gameWhole||food.whole,food.stemFace,food.gameFace||food.face,food.sectionFlesh,this.model.assetTransform.rotation,this.model.assetTransform.flipX].join('|'),cached=this.volumes.get(food);
    for(const {volume} of this.volumes.values())volume.retainPieces([]);
    this.volume=engine?(cached?.sourceKey===sourceKey?cached.volume:new FoodVolume(food,this.proxy,face,flesh,stem)):null;
    if(engine){this.volumes.delete(food);this.volumes.set(food,{sourceKey,volume:this.volume});while(this.volumes.size>3)this.volumes.delete(this.volumes.keys().next().value);}
    this.origin=520-this.length/2;this.knifeX=this.origin+this.length*(engine?engine.preview:1)+45*(engine?0:1);this.freeKnife=null;
    this.shadowCache=new Map();this.shadowBytes=0;
    this.props={};this.propsPromise=null;this.detachedPit=null;
    this.lastReadyMs=performance.now()-started;this.ready=true;this.dirty=true;this.resize();return true;
  }
  async ensurePrep(){if(this.propsPromise)return this.propsPromise;const token=this.token,foodId=this.food.id;
    this.propsPromise=Promise.all(['prep_spoon','prep_scrap_bowl',foodId+'_pit',foodId+'_half_open',foodId+'_turn_pose'].map(async id=>[id,await loadImage('assets/prep/'+id+'.webp')])).then(entries=>{if(token===this.token){this.props=Object.fromEntries(entries);this.volume?.setPrep(this.props[this.food.id+'_half_open'],this.props[this.food.id+'_pit']);this.dirty=true;}return token===this.token;}).catch(e=>{this.propsPromise=null;throw e;});return this.propsPromise;}
  point(e){return logicalPointer(this.canvas,e.clientX,e.clientY);}
  get scale(){const r=this.canvas.getBoundingClientRect();return window.innerHeight>window.innerWidth?Math.min(r.height/1400,r.width/620):Math.min(r.width/1400,r.height/620);}
  boardSlot(piece){
    if(!piece.boardAnchor)piece.boardAnchor={origin:520-this.baseLength/2,y:290,scale:1,page:0};
    const a=piece.boardAnchor;return {x:a.origin+(piece.front+piece.back)*this.baseLength*a.scale/2,y:a.y,scale:a.scale,page:a.page};
  }
  arrangeBoard(){
    // Initialize only newly opened halves. Existing W pieces keep their transforms.
    const pieces=this.engine.boardPieces,unplaced=pieces.filter(p=>!p.boardAnchor);for(let i=0;i<unplaced.length;i++){
      const p=unplaced[i],parent=this.engine.prep?.piece?.boardAnchor,scale=parent?.scale||1,L=this.baseLength*scale,width=(p.back-p.front)*L,x=520+(i-(unplaced.length-1)/2)*(width+18),y=290;
      p.boardAnchor={origin:x-(p.front+p.back)*L/2,y,scale,page:0};
    }
  }
  pages(){return [...new Set((this.engine?.boardPieces||[]).map(p=>p.boardAnchor?.page||0))].sort((a,b)=>a-b);}
  layout(rearrange=false){if(rearrange)this.arrangeBoard();if(!this.engine?.active)return;const p=this.boardSlot(this.engine.active);this.boardPage=p.page;this.length=this.baseLength*p.scale;this.height=this.baseHeight*p.scale;this.centerY=p.y;this.origin=p.x-this.engine.remaining*this.length/2;if(!this.engine.animation&&!this.freeKnife)this.knifeX=this.origin+this.engine.preview*this.length;}
  selectHit(hit){if(!hit)return false;const p=hit.piece,slot=hit.slot;if(p.location==='right')p.boardAnchor={origin:slot.x-(p.front+p.back)*this.baseLength*slot.scale/2,y:slot.y,scale:slot.scale,page:slot.page};if(!this.engine.selectPiece(p.pieceId))return false;this.freeKnife=null;this.layout();return true;}
  positionAt(point){if(!this.presentationTarget(point))return false;const hit=this.solidHit(point);if(hit&&(hit.piece.subject||this.engine.canReslice(hit.piece))){if(!this.selectHit(hit))return false;this.engine.aim((point.x-this.origin)/this.length);this.freeKnife={x:this.origin+this.engine.preview*this.length,y:point.y,targetId:this.engine.active.pieceId};this.knifeX=this.freeKnife.x;}else{this.freeKnife={x:point.x,y:point.y,targetId:null};this.knifeX=point.x;this.engine.clearIntent();}this.dirty=true;return true;}
  pieceRender(piece,scale=1){return this.volume.render(piece,this.baseLength*scale,this.baseHeight*scale);}
  pickBody(piece,point,x,y,scale=1){const L=this.baseLength*scale,r=this.pieceRender(piece,scale),o=x-(piece.front+piece.back)*L/2;return this.volume.pick(r,point.x-o,point.y-y);}
  solidHit(point){
    if(!this.engine)return null;let best=null;
    for(const piece of [...this.engine.boardPieces,...this.engine.slices]){
      if(this.dragPiece===piece)continue;const right=piece.location==='right',slot=right?{...this.slicePosition(piece),scale:piece.spawnScale||1,page:this.boardPage}:this.boardSlot(piece);if(slot.page!==this.boardPage)continue;
      const hit=this.pickBody(piece,point,slot.x,slot.y,slot.scale);if(hit&&(!best||hit.z>=best.z))best={piece,local:hit.u-piece.front,source:hit.u,slot,z:hit.z};
    }return best;
  }
  boardHit(point){const hit=this.solidHit(point);return hit&&hit.piece.location!=='right'?hit:null;}
  local(p){return (p.x-this.origin)/this.length;}
  hit(p,assist=true){return !!this.boardHit(p);}
  knifeHit(p){
    if(!this.engine||this.engine.prep)return false;
    const g=this.knifeGeometry(),pad=Math.max(8,22/Math.max(.2,this.scale)-g.handleW/2);
    if(Math.abs(p.x-g.gripX)<g.handleW/2+pad&&p.y>=g.handleY-4&&p.y<=g.handleY+g.handleH+4&&!this.solidHit(p))return true;
    // Invert the same full-tool projection used for blade AND handle.
    const right=this.knifeSpec.id==='knife_bread',sign=right?1:-1,Z0=g.edgeZ+(right?g.standHeight:0),u=(p.x-g.x+VIEW.x*Z0)/(sign*VIEW.x*g.standHeight),v=(p.y-g.baseY+VIEW.y*Z0-sign*VIEW.y*g.standHeight*u)/g.kh;
    if(u<0||u>1||v<0||v>1)return false;const im=this.knifePixels,x=Math.min(im.width-1,Math.floor(u*im.width)),y=Math.min(im.height-1,Math.floor(v*im.height));if(im.data[(y*im.width+x)*4+3]<40)return false;
    const food=this.solidHit(p),Z=(g.x-p.x)/VIEW.x;return !food||food.z<=Z+.1;
  }
  position(x){this.freeKnife=null;this.knifeX=this.origin+clamp(x,0,this.engine?.remaining??1)*this.length;this.dirty=true;}
  begin(){const a=this.engine?.animation;if(!a||Number.isFinite(a.sceneX))return;a.sceneOrigin=this.origin;a.sceneLength=this.length;a.sceneParentAnchor={...this.engine.active?.boardAnchor};a.sceneX=this.origin+a.end*this.length;a.sceneY=this.freeKnife?.targetId===this.engine.active?.pieceId?this.freeKnife.y:this.centerY;this.freeKnife=null;this.knifeX=a.sceneX;}
  contact(slice){
    this.volume?.retainPieces(this.engine.allPieces);
    const variant=this.config?.boardLayoutVariant||'base',a=slice.boardAnchor||{origin:this.origin-this.engine.sourceLo*this.length,y:this.centerY,scale:this.length/this.baseLength,page:0};
    slice.worldLength=this.baseLength;slice.spawnScale=a.scale;slice.spawnX=a.origin+(slice.front+slice.back)*this.baseLength*a.scale/2;slice.spawnY=a.y;slice.poseExposed=false;
    const b=this.bodyBounds(slice,slice.spawnX,slice.spawnY,a.scale),active=this.engine.active,slot=active?this.boardSlot(active):null,w=active?this.bodyBounds(active,slot.x,slot.y,slot.scale):null;
    const gap=9,desired={x:slice.spawnX+Math.max(12,w?w.right-b.left+gap:12),y:slice.spawnY+(variant==='B'?Math.min(96,Math.max(42,120-this.height*.18)):variant==='A'?3:6)},planned=[];
    let valid=true,cursor=this.bodyBounds(slice,desired.x,desired.y,a.scale);
    // Open just enough space between actual silhouettes. Only neighbouring
    // detached slices from this cut row are nudged; W blocks never move.
    for(const p of [...this.engine.slices].filter(p=>p!==slice&&p.restX!==undefined&&Math.abs((p.boardAnchor?.origin??0)-a.origin)<.1&&Math.abs((p.boardAnchor?.y??0)-a.y)<.1).sort((p,q)=>p.restX-q.restX)){
      let x=p.restX,y=p.restY,q=this.bodyBounds(p,x,y,p.spawnScale||1);
      if(q.top<cursor.bottom+gap&&q.bottom>cursor.top-gap&&q.left<cursor.right+gap&&q.right>cursor.left){x+=cursor.right+gap-q.left;q=this.bodyBounds(p,x,y,p.spawnScale||1);}
      if(![[q.left,q.top],[q.right,q.top],[q.left,q.bottom],[q.right,q.bottom]].every(([x,y])=>this.presentationTarget({x,y})))valid=false;
      planned.push({p,x,y});cursor=q;
    }
    const target=this.bodyBounds(slice,desired.x,desired.y,a.scale);if(![[target.left,target.top],[target.right,target.top],[target.left,target.bottom],[target.right,target.bottom]].every(([x,y])=>this.presentationTarget({x,y})))valid=false;
    const obstacles=[...this.engine.boardPieces,...this.engine.slices.filter(p=>p!==slice&&!planned.some(q=>q.p===p))];for(const candidate of [{p:slice,x:desired.x,y:desired.y},...planned]){const q=this.bodyBounds(candidate.p,candidate.x,candidate.y,candidate.p.spawnScale||1);if(obstacles.some(p=>{const slot=p.location==='right'?{...this.slot(p),scale:p.spawnScale||1}:this.boardSlot(p),b=this.bodyBounds(p,slot.x,slot.y,slot.scale);return q.left<b.right+5&&q.right>b.left-5&&q.top<b.bottom+5&&q.bottom>b.top-5;}))valid=false;}
    if(valid){for(const {p,x,y} of planned)if(x!==p.restX||y!==p.restY){p.slideFrom=p.displayX??p.restX;p.slideYFrom=p.displayY??p.restY;p.slideAge=0;p.restX=x;p.restY=y;}slice.restX=desired.x;slice.restY=desired.y;}
    else{const target={x:Math.min(1100,desired.x),y:Math.max(170,Math.min(440,desired.y))},drop=this.findDrop(slice,target,false,true)||this.findDrop(slice,{x:target.x,y:target.y+14},true,true);if(drop){slice.restX=drop.origin+(slice.front+slice.back)*this.baseLength*drop.scale/2;slice.restY=drop.y;}else{slice.restX=slice.spawnX+10;slice.restY=slice.spawnY+12;}}
    this.dirty=true;
    if(this.reduced)return;const family=this.food.family,count=this.food.motion?.crumbs??2;
    for(let i=0;i<count;i++)this.particles.push({x:slice.spawnX,y:290+(Math.random()-.5)*this.height*.5,vx:(Math.random()-.2)*65,vy:(Math.random()-.7)*65,age:0,life:.6,size:1+Math.random()*2});this.particles=this.particles.slice(-40);
  }
  update(dt){if(!this.ready)return;const moving=!!(this.engine?.animation||this.engine?.prep||this.dragPiece||this.particles.length||this.engine?.slices.some(p=>!p.settled||(p.slideAge??1)<.18));if(!moving&&!this.dirty&&!this.wasMoving)return;this.wasMoving=moving;this.dirty=false;for(const p of this.engine?.slices||[])if(p.slideAge!==undefined)p.slideAge+=dt;for(const p of this.particles){p.age+=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=80*dt;}this.particles=this.particles.filter(p=>p.age<p.life);this.draw();}
  fit(im,x,y,w,h,context=this.ctx){const s=Math.min(w/im.width,h/im.height),dw=im.width*s,dh=im.height*s;context.drawImage(im,x+(w-dw)/2,y+(h-dh)/2,dw,dh);}
  drawBoard(){const W=this.canvas.width,H=this.canvas.height;if(!this.boardLayer||this.boardLayer.width!==W||this.boardLayer.height!==H||this.boardLayerImage!==this.board){const layer=document.createElement('canvas');layer.width=W;layer.height=H;const c=layer.getContext('2d');c.setTransform(W/1400,0,0,H/620,0,0);c.shadowColor='#7a582817';c.shadowBlur=15;c.shadowOffsetY=9;this.fit(this.board,55,33,WORLD_SCALE.boardWidth,WORLD_SCALE.boardHeight,c);this.boardLayer=layer;this.boardLayerImage=this.board;}this.ctx.save();this.ctx.setTransform(1,0,0,1,0,0);this.ctx.drawImage(this.boardLayer,0,0);this.ctx.restore();}
  drawPieceShadow(r,origin,y){const density=this.canvas.width/1400,key=density;let cached=this.shadowCache.get(r);if(cached?.key!==key){if(cached)this.shadowBytes-=cached.bytes;const pad=20/density,layer=document.createElement('canvas');layer.width=Math.ceil((r.width+pad*2)*density);layer.height=Math.ceil((r.height+pad*2)*density);const c=layer.getContext('2d');c.setTransform(density,0,0,density,0,0);c.shadowColor='#6e4d2b20';c.shadowBlur=5;c.shadowOffsetY=3;c.drawImage(r.canvas,pad,pad,r.width,r.height);c.shadowBlur=0;c.shadowOffsetY=0;c.globalCompositeOperation='destination-out';c.drawImage(r.canvas,pad,pad,r.width,r.height);cached={key,canvas:layer,pad,bytes:layer.width*layer.height*4};this.shadowCache.delete(r);this.shadowCache.set(r,cached);this.shadowBytes+=cached.bytes;while(this.shadowCache.size>192||this.shadowBytes>32*1024*1024){const first=this.shadowCache.keys().next().value;this.shadowBytes-=this.shadowCache.get(first).bytes;this.shadowCache.delete(first);}}else{this.shadowCache.delete(r);this.shadowCache.set(r,cached);}this.ctx.drawImage(cached.canvas,origin+r.left-cached.pad,y+r.top-cached.pad,cached.canvas.width/density,cached.canvas.height/density);}
  knifeGeometry(){
    const a=this.engine?.animation,H=this.height,R=H*(this.volume?.maxDepth||1)/2,dimensions=KNIFE_DIMENSIONS[this.knifeSpec.id]||KNIFE_DIMENSIONS.knife_navy_chef,kh=dimensions.length,split=this.knifeSpec.handleSplit??.62,bounds=this.knifeSpec.handleBounds||[.2,split,.8,1];
    const progress=a?clamp(a.elapsed/.09,0,1):0,rise=a?clamp((a.elapsed-.10)/.06,0,1):0,around=this.engine?.prep?.stage==='cut_around'?this.engine.prep.progress:null,down=a?Math.sin(progress*Math.PI/2)*(1-rise):around!==null ? .12+.05*(1-Math.cos(around*Math.PI*8)) : 0;
    const blockedZ=this.engine?.core?H*this.engine.core.areaRatio*.5:0,edgeZ=R+20-down*(R+20+(a?.blocked?-blockedZ:R)),standHeight=dimensions.bladeHeight,x=around!==null?(this.engine.prep.piece.boardAnchor?.origin??this.origin-this.engine.sourceLo*this.length)+this.engine.core.hi*this.length:(a?.sceneX??this.freeKnife?.x??this.knifeX),y=(a?.sceneY??this.freeKnife?.y??this.centerY)+H/2+18-kh*split+(around!==null?7*Math.sin(around*Math.PI*8):0);
    // One source-space joint drives both projections, including right-edged bread knives.
    const rightEdge=this.knifeSpec.id==='knife_bread',jointU=(bounds[0]+bounds[2])/2,gripZ=edgeZ+standHeight*(rightEdge?1-jointU:jointU);
    const handleH=kh*(1-split),handleW=dimensions.handleWidth,gripX=x-VIEW.x*gripZ,handleY=y+kh*split-VIEW.y*gripZ;
    return {x,edgeZ,standHeight,gripZ,gripX,y:y-VIEW.y*(edgeZ+standHeight),left:x-VIEW.x*(edgeZ+standHeight),right:x-VIEW.x*edgeZ,bladeH:kh*split,bladeW:VIEW.x*standHeight,handleY,handleH,handleW,split,bounds,kh,baseY:y,down};
  }
  uprightKnifeSprite(g){
    const density=this.canvas.width/1400,key=[this.knifeSpec.id,g.kh,g.standHeight,density,'one-rigid-tool-v2'].join('|');
    if(this.knifeSprite?.key===key&&this.knifeSprite.source===this.knife)return this.knifeSprite;
    // The complete source, including bolster and grip, lies in one upright YZ
    // plane. Translating its Z origin is the only cutting motion; no separate
    // handle crop, nonmatching shear, hinge, or knife-face rotation is allowed.
    const left=Math.floor(-VIEW.x*g.standHeight-8),top=Math.floor(-VIEW.y*g.standHeight-8),right=8,bottom=Math.ceil(g.kh+8),layer=document.createElement('canvas');layer.width=Math.ceil((right-left)*density);layer.height=Math.ceil((bottom-top)*density);const c=layer.getContext('2d'),im=this.knife,iw=im.width,ih=im.height,rightEdge=this.knifeSpec.id==='knife_bread',sign=rightEdge?1:-1,Z0=rightEdge?g.standHeight:0;
    c.setTransform(density,0,0,density,-left*density,-top*density);c.save();c.transform(sign*VIEW.x*g.standHeight/iw,sign*VIEW.y*g.standHeight/iw,0,g.kh/ih,-VIEW.x*Z0,-VIEW.y*Z0);c.drawImage(im,0,0);c.restore();
    return this.knifeSprite={key,source:this.knife,canvas:layer,left,top,width:layer.width/density,height:layer.height/density,density};
  }
  drawKnife(){
    const g=this.knifeGeometry();this.lastKnifeDraw={...g,cutId:this.engine?.animation?.cutId||null,sourceEdge:this.engine?.animation?.sourceEdge,sceneX:this.engine?.animation?.sceneX,expectedFromPiece:this.engine?.animation?.sceneParentAnchor?.origin+(this.engine?.animation?.sourceEdge||0)*this.baseLength*(this.engine?.animation?.sceneParentAnchor?.scale||1)};const sprite=this.uprightKnifeSprite(g),tx=g.x-VIEW.x*g.edgeZ,ty=g.baseY-VIEW.y*g.edgeZ,left=tx+sprite.left,top=ty+sprite.top,masked=!!(this.engine?.animation||this.engine?.prep?.stage==='cut_around')&&g.down>.02;
    if(!masked){this.ctx.drawImage(sprite.canvas,left,top,sprite.width,sprite.height);return;}
    const density=sprite.density,layer=this.knifeLayer||(this.knifeLayer=document.createElement('canvas'));layer.width=sprite.canvas.width;layer.height=sprite.canvas.height;const W=layer.width,H=layer.height,c=layer.getContext('2d');c.drawImage(sprite.canvas,0,0);
    const mask=this.knifeMaskLayer||(this.knifeMaskLayer=document.createElement('canvas'));mask.width=W;mask.height=H;const mc=mask.getContext('2d'),im=mc.createImageData(W,H),data=im.data,count=W*H,depth=this.knifeDepthGrid?.length===count?this.knifeDepthGrid:new Float32Array(count);this.knifeDepthGrid=depth;depth.fill(-Infinity);
    const occluders=(this.occluders||[]).filter(o=>o.origin+o.r.left<left+sprite.width&&o.origin+o.r.left+o.r.width>left&&o.y+o.r.top<top+sprite.height&&o.y+o.r.top+o.r.height>top);
    for(const o of occluders){const r=o.r,rw=r.canvas.width,rh=r.canvas.height,x0=Math.max(0,Math.ceil((o.origin+r.left-left)*density-.5)),x1=Math.min(W,Math.ceil((o.origin+r.left+r.width-left)*density-.5)),y0=Math.max(0,Math.ceil((o.y+r.top-top)*density-.5)),y1=Math.min(H,Math.ceil((o.y+r.top+r.height-top)*density-.5));for(let y=y0;y<y1;y++){const j=Math.floor((top+(y+.5)/density-o.y-r.top)*r.density);if(j<0||j>=rh)continue;for(let x=x0;x<x1;x++){const i=Math.floor((left+(x+.5)/density-o.origin-r.left)*r.density);if(i<0||i>=rw)continue;const z=r.depth[j*rw+i],n=y*W+x;if(z>depth[n])depth[n]=z;}}}
    for(let y=0;y<H;y++)for(let x=0;x<W;x++){const n=y*W+x,sx=left+(x+.5)/density,sy=top+(y+.5)/density,Z=(g.x-sx)/VIEW.x;if(depth[n]<=Z+.1)data[n*4+3]=255;}
    mc.putImageData(im,0,0);c.globalCompositeOperation='destination-in';c.drawImage(mask,0,0);c.globalCompositeOperation='source-over';this.ctx.drawImage(layer,left,top,sprite.width,sprite.height);
    this.lastKnifeMask={pixels:count,overlapping_pieces:occluders.length,left,top,density,width:W,height:H};
  }
  slot(piece){const t=piece.slideFrom!==undefined&&piece.slideAge<.18?ease(piece.slideAge/.18):1,x=piece.slideFrom!==undefined?piece.slideFrom+(piece.restX-piece.slideFrom)*t:piece.restX,y=piece.slideYFrom!==undefined?piece.slideYFrom+(piece.restY-piece.slideYFrom)*t:piece.restY;piece.displayX=x;piece.displayY=y;return {x:x??piece.spawnX??830,y:y??piece.spawnY??290};}
  slicePosition(piece){const slot=this.slot(piece),t=this.reduced?1:ease(Math.max(0,piece.age-.035)/Math.max(.1,piece.settleDuration-.035));return {x:(piece.spawnX??slot.x)*(1-t)+slot.x*t,y:(piece.spawnY??slot.y)*(1-t)+slot.y*t};}
  pieceHit(point){if(!this.engine||this.engine.prep)return null;const hit=this.solidHit(point);return hit&&this.engine.canMove(hit.piece)?hit.piece:null;}
  boardRect(){const scale=Math.min(WORLD_SCALE.boardWidth/this.board.width,WORLD_SCALE.boardHeight/this.board.height),width=this.board.width*scale,height=this.board.height*scale;return {left:55+(1290-width)/2,top:33+(552-height)/2,width,height};}
  presentationTarget(point){const b=this.boardRect(),im=this.boardPixels;for(const [dx,dy] of [[0,0],[12,0],[-12,0],[0,12],[0,-12],[9,9],[-9,9],[9,-9],[-9,-9]]){const x=Math.floor((point.x+dx-b.left)/b.width*im.width),y=Math.floor((point.y+dy-b.top)/b.height*im.height);if(x<0||x>=im.width||y<0||y>=im.height||im.data[(y*im.width+x)*4+3]<200)return false;}return true;}
  boardZone(){const scale=Math.min(WORLD_SCALE.boardWidth/this.board.width,WORLD_SCALE.boardHeight/this.board.height),w=this.board.width*scale,h=this.board.height*scale,left=55+(1290-w)/2,top=33+(552-h)/2;return (this.boardSpec.cutZonePolygon||[[.17,.2],[.88,.2],[.94,.74],[.18,.78]]).map(([x,y])=>[left+x*w,top+y*h]);}
  dropTarget(point){const poly=this.boardZone();let inside=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const [xi,yi]=poly[i],[xj,yj]=poly[j];if((yi>point.y)!==(yj>point.y)&&point.x<(xj-xi)*(point.y-yi)/(yj-yi)+xi)inside=!inside;}return inside;}
  bodyBounds(piece,x,y,scale=1){
    if(this.volume){const r=this.pieceRender(piece,scale),o=x-(piece.front+piece.back)*this.baseLength*scale/2;const b=r.opaqueBounds;return {left:o+b.left,right:o+b.right,top:y+b.top,bottom:y+b.bottom};}
    return {left:x-(piece.back-piece.front)*this.baseLength*scale/2,right:x+(piece.back-piece.front)*this.baseLength*scale/2,top:y-this.baseHeight*scale/2,bottom:y+this.baseHeight*scale/2};
  }
  findDrop(piece,point,allowStack=false,presentation=false){
    const accepts=p=>presentation?this.presentationTarget(p):this.dropTarget(p);if(!accepts(point))return null;const scale=piece.spawnScale||piece.boardAnchor?.scale||1,shape=this.bodyBounds(piece,0,0,scale),width=shape.right-shape.left,height=shape.bottom-shape.top;
    const current=piece.location==='right'?this.slot(piece):this.boardSlot(piece),offsets=[[0,0],[0,290-point.y],[current.x-point.x,current.y-point.y]];
    // Exact obstacle edges and the original slot prevent a coarse candidate
    // grid from missing a narrow, valid gap between existing pieces.
    for(const p of [...this.engine.boardPieces,...(allowStack?[]:this.engine.slices)]){if(p===piece)continue;const slot=p.location==='right'?{...this.slot(p),scale:p.spawnScale||1}:this.boardSlot(p),b=this.bodyBounds(p,slot.x,slot.y,slot.scale);for(const x of [b.right+8-shape.left,b.left-8-shape.right])for(const y of [point.y,current.y])offsets.push([x-point.x,y-point.y]);for(const y of [b.bottom+8-shape.top,b.top-8-shape.bottom])for(const x of [point.x,current.x])offsets.push([x-point.x,y-point.y]);}
    for(let ring=1;ring<=3;ring++)for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]])offsets.push([dx*ring*(width+14),dy*ring*(height*.55+14)]);
    const rect=this.boardRect(),zone=presentation?[[rect.left+rect.width*.14,rect.top],[rect.left+rect.width,rect.top+rect.height]]:this.boardZone(),xs=zone.map(p=>p[0]),ys=zone.map(p=>p[1]);for(let y=Math.min(...ys)-shape.top+12;y<Math.max(...ys)-shape.bottom-12;y+=24)for(let x=Math.min(...xs)-shape.left+12;x<Math.max(...xs)-shape.right-12;x+=Math.max(24,width/3))offsets.push([x-point.x,y-point.y]);
    offsets.sort((a,b)=>a[0]**2+a[1]**2-b[0]**2-b[1]**2);
    for(const [dx,dy] of offsets){const x=point.x+dx,y=point.y+dy,b=this.bodyBounds(piece,x,y,scale);if(![[b.left,b.top],[b.left,b.bottom],[b.right,b.top],[b.right,b.bottom]].every(([x,y])=>accepts({x,y})))continue;
      const overlap=[...this.engine.boardPieces,...(allowStack?[]:this.engine.slices)].some(p=>{if(p===piece)return false;const slot=p.location==='right'?{...this.slot(p),scale:p.spawnScale||1}:this.boardSlot(p),q=this.bodyBounds(p,slot.x,slot.y,slot.scale);return b.left<q.right+8&&b.right>q.left-8&&b.top<q.bottom+8&&b.bottom>q.top-8;});
      if(!overlap)return {origin:x-(piece.front+piece.back)*this.baseLength*scale/2,y,scale,page:0};
    }return null;
  }
  drawPieceBody(piece,x,y,scale=1,press=0,edge=0,shadow=false){
    piece.transform={...piece.transform,x,y,scale};const r=this.pieceRender(piece,scale),origin=x-(piece.front+piece.back)*this.baseLength*scale/2;
    if(shadow)this.drawPieceShadow(r,origin,y);
    this.ctx.drawImage(r.canvas,origin+r.left,y+r.top,r.width,r.height);
    this.occluders?.push({r,origin,y});
    return {render:r,origin,y};
  }
  bowlGeometry(){const r=this.detachedPit||{L:this.baseLength,H:this.baseHeight},p=this.volume?.pitPosition(r.L,r.H),pitWidth=p?2*Math.hypot(p.rx,VIEW.x*p.rz):0,scale=Math.max(1,pitWidth*WORLD_SCALE.bowlOpeningToPit/148),x=198,y=465;return {x,y,scale,pitWidth,openingWidth:148*scale,left:x-100*scale,top:y-80*scale,width:200*scale,height:160*scale};}
  drawBowlRim(){const c=this.ctx,b=this.bowlGeometry();c.save();c.beginPath();c.ellipse(b.x,b.y,96*b.scale,78*b.scale,0,0,Math.PI*2);c.ellipse(b.x,b.y-7*b.scale,74*b.scale,58*b.scale,0,0,Math.PI*2);c.clip('evenodd');this.fit(this.props.prep_scrap_bowl,b.left,b.top,b.width,b.height);c.restore();}
  drawBowl(){
    const e=this.engine;if(!e?.bowlVisible||!this.props.prep_scrap_bowl)return;const b=this.bowlGeometry();this.fit(this.props.prep_scrap_bowl,b.left,b.top,b.width,b.height);
    if(e.core?.stored&&this.detachedPit){const r=this.detachedPit,p=this.volume.pitPosition(r.L,r.H);this.volume.drawPit(this.ctx,r,b.x-p.x,b.y-p.y);this.drawBowlRim();}
  }
  prepLayout(){
    const p=this.engine?.prep;if(!p)return null;const piece=p.piece,start=piece.boardAnchor||{origin:this.origin-piece.front*this.length,y:this.centerY,scale:1},L=this.baseLength*start.scale,H=this.baseHeight*start.scale;
    if(!p.placement){
      const halves=[0,1].map(halfIndex=>({...piece,tissueMaskState:'half_pitted',halfIndex})),rasters=halves.map(h=>this.pieceRender(h,start.scale)),distance=(rasters[0].opaqueBounds.right-rasters[1].opaqueBounds.left+18)/2,mid=(piece.front+piece.back)*L/2;
      const overlap=(a,b)=>a.left<b.right+8&&a.right>b.left-8&&a.top<b.bottom+8&&a.bottom>b.top-8,inside=b=>[[b.left,b.top],[b.left,b.bottom],[b.right,b.top],[b.right,b.bottom]].every(([x,y])=>this.dropTarget({x,y})),others=this.engine.boardPieces.filter(q=>q!==piece).map(q=>{const a=this.boardSlot(q);return this.bodyBounds(q,a.x,a.y,a.scale);});
      const candidates=[];for(let dy=-80;dy<=80;dy+=16)for(let dx=-240;dx<=240;dx+=16)candidates.push({dx,dy});candidates.sort((a,b)=>a.dx*a.dx+a.dy*a.dy-b.dx*b.dx-b.dy*b.dy);
      let chosen={dx:0,dy:0},bounds=[];
      for(const candidate of candidates){const trial=halves.map((h,i)=>this.bodyBounds(h,start.origin+mid+(i?distance:-distance)+candidate.dx,start.y+candidate.dy,start.scale));if(trial.every(b=>inside(b)&&others.every(o=>!overlap(b,o)))){chosen=candidate;bounds=trial;break;}}
      if(!bounds.length)bounds=halves.map((h,i)=>this.bodyBounds(h,start.origin+mid+(i?distance:-distance),start.y,start.scale));
      p.placement={distance,...chosen};p.halfAnchors=[{...start,origin:start.origin-distance+chosen.dx,y:start.y+chosen.dy},{...start,origin:start.origin+distance+chosen.dx,y:start.y+chosen.dy}];
      // Preserve existing W transforms. Opening may gently push detached end
      // pieces away, instead of concealing them inside the newly opened fruit.
      p.clearance=[];const fixed=[...others,...bounds],slices=[...this.engine.slices].sort((a,b)=>a.restX-b.restX);
      for(const s of slices){const from={x:s.restX??s.spawnX,y:s.restY??s.spawnY},scale=s.spawnScale||1;let target={...from},box=this.bodyBounds(s,target.x,target.y,scale);
        if(fixed.some(b=>overlap(box,b))){
          const right=Math.max(...bounds.map(b=>b.right)),leftShift=right+10-box.left,spots=[{x:from.x+leftShift,y:from.y}];for(let r=1;r<=8;r++)for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]])spots.push({x:from.x+dx*r*38,y:from.y+dy*r*28});spots.sort((a,b)=>(a.x-from.x)**2+(a.y-from.y)**2-(b.x-from.x)**2-(b.y-from.y)**2);
          for(const spot of spots){const b=this.bodyBounds(s,spot.x,spot.y,scale);if(inside(b)&&fixed.every(o=>!overlap(b,o))){target=spot;box=b;break;}}
        }
        fixed.push(box);p.clearance.push({piece:s,from,to:target});
      }
    }
    const open=p.stage==='cut_around'?0:p.stage==='open'?ease(p.elapsed/.55):1,{distance,dx,dy}=p.placement;
    for(const q of p.clearance){q.piece.restX=q.from.x+(q.to.x-q.from.x)*open;q.piece.restY=q.from.y+(q.to.y-q.from.y)*open;q.piece.slideAge=1;}
    return {piece,a:{...start,origin:start.origin+dx*open,y:start.y+dy*open},L,H,open,offset:distance*open};
  }
  prepTarget(){const q=this.prepLayout();if(!q)return null;const p=this.volume.pitPosition(q.L,q.H);return {x:q.a.origin+q.offset+p.x,y:q.a.y+p.y,z:p.z};}
  prepHit(point){const t=this.prepTarget();if(!t)return false;const p=this.volume.pitPosition(this.length,this.height);return ((point.x-t.x)/Math.max(35,p.rx+12))**2+((point.y-t.y)/Math.max(35,p.ry+12))**2<1.4;}
  drawPrep(){
    const e=this.engine,p=e.prep,c=this.ctx,q=this.prepLayout(),{piece,a,L,H,offset}=q;
    if(p.stage==='cut_around'){
      this.drawPieceBody(piece,a.origin+(piece.front+piece.back)*L/2,a.y,a.scale);
      c.save();c.strokeStyle='#fff2cc';c.lineWidth=2;c.setLineDash([7,5]);c.beginPath();c.ellipse(a.origin+L*.5,a.y,L*.28,H*.46,0,-Math.PI/2,-Math.PI/2+2*Math.PI*p.progress);c.stroke();c.restore();this.drawKnife();return;
    }
    let right;
    for(let i=0;i<2;i++){
      const half={...piece,tissueMaskState:'half_pitted',halfIndex:i},x=a.origin+(i?offset:-offset)+(piece.front+piece.back)*L/2;
      const result=this.drawPieceBody(half,x,a.y,a.scale);if(i===1)right=result;
    }
    this.detachedPit=this.detachedPit||{L,H,density:1.35,canvas:{width:0,height:0},depth:null,left:0,top:0};
    const release=p.stage==='extract'?ease(Math.max(0,(p.progress-.45)/.55)):p.stage==='store'?1:0;
    if(p.stage!=='store'){
      if(this.food.id==='avocado'&&p.stage==='extract'&&p.progress>0){const target=this.prepTarget(),pit=this.volume.pitPosition(L,H),w=54*WORLD_SCALE.spoonMultiplier,h=145*WORLD_SCALE.spoonMultiplier,arrive=1-clamp(p.progress/.25,0,1);this.fit(this.props.prep_spoon,target.x+release*16-w/2+arrive*55,target.y-VIEW.y*release*100+pit.ry*.5-h*.2,w,h);}
      this.volume.drawPit(c,right.render,right.origin,right.y,release*100,release*16);
    }else{
      const t=ease(p.elapsed/.75),pit=this.volume.pitPosition(L,H),bowl=this.bowlGeometry(),dx=16+(bowl.x-right.origin-pit.x-16)*t,dy=(bowl.y-right.y-pit.y)*t,lift=100*(1-t)+35*Math.sin(Math.PI*t);
      this.volume.drawPit(c,right.render,right.origin,right.y,lift,dx,dy);
      if(t>.88)this.drawBowlRim();
    }
  }
  drawSlices(){const c=this.ctx,e=this.engine;
    for(const s of [...(e?.slices||[])].sort((a,b)=>(a.restX??a.spawnX)-(b.restX??b.spawnX))){
      const slot=this.slot(s),t=this.reduced?1:ease(Math.max(0,s.age-.035)/Math.max(.1,s.settleDuration-.035)),x=(s.spawnX??this.knifeX)*(1-t)+slot.x*t,bounce=this.reduced?0:Math.sin(t*Math.PI)*({crisp:2,spring:1.5,crumb:0,fiber:0,wet:0,sticky:0}[this.food.family]||0),y=(s.spawnY??290)*(1-t)+slot.y*t-bounce;
      if(this.dragPiece?.pieceId===s.pieceId)continue;
      c.save();
      // The severed tissue starts at its exact former coordinates. A short
      // opening and a small tip reveal the face; there is no shelf teleport.
      const scale=s.spawnScale||1,tip=this.reduced?1:ease(Math.max(0,s.age-.035)/.22);
      c.translate(x,y);const deform=Math.sin(t*Math.PI)*({milk_pudding:.012,tofu:.004,fish_ball:.008,beef_ball:.006,red_bean_mochi:.014}[this.food.id]||0);c.scale(1,1+deform);c.translate(-x,-y);
      this.drawPieceBody(s,x,y,scale,0,0,true);
      c.restore();
    }
  }
  draw(){
    const c=this.ctx;if(!c)return;c.setTransform(this.canvas.width/1400,0,0,this.canvas.height/620,0,0);c.clearRect(0,0,1400,620);if(!this.ready)return;
    this.drawBoard();
    const e=this.engine,rem=e?.remaining??1,a=e?.animation;this.occluders=[];
    this.drawBowl();
    if(e)this.layout();
    if(e?.prep){this.prepLayout();this.drawSlices();for(const piece of e.boardPieces){if(piece===e.prep.piece)continue;const slot=this.boardSlot(piece);if(slot.page===this.boardPage)this.drawPieceBody(piece,slot.x,slot.y,slot.scale);}this.drawPrep();return;}

    if(e){for(const piece of e.boardPieces){const slot=this.boardSlot(piece);if(slot.page!==this.boardPage||this.dragPiece===piece)continue;const selected=piece===e.active,t=selected&&a?clamp(a.elapsed/.16,0,1):0,wave=Math.sin(t*Math.PI),press=(e.motion.pressure||.01)*wave;
      this.drawPieceBody(piece,slot.x,slot.y,slot.scale,press,a?.sourceEdge??0);
      }
    }else c.drawImage(this.proxy,this.origin,290-this.height/2,this.length,this.height);
    this.drawSlices();
    if(this.dragPiece)this.drawPieceBody(this.dragPiece,this.dragPoint.x,this.dragPoint.y,this.dragPiece.spawnScale||this.dragPiece.boardAnchor?.scale||1);
    if(!e){const dimensions=KNIFE_DIMENSIONS[this.knifeSpec.id]||KNIFE_DIMENSIONS.knife_navy_chef,h=dimensions.length,w=h*this.knife.width/this.knife.height,x=this.origin+this.length+24;c.save();if(this.knifeSpec.id==='knife_bread'){c.translate(2*x+w,0);c.scale(-1,1);}this.fit(this.knife,x,290-h/2,w,h);c.restore();return;}
    this.drawKnife();
  }
}
