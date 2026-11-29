import {PIT_GEOMETRY} from './pit-geometry.js';
/**
 * Food-local section models. u spans edible body, never decoration or PNG margin.
 * New sections reuse pigment from the supplied face, but resample actual internal
 * regions (pit/yolk/cavity/seeds/laminae/inclusions) according to the cut plane.
 */
const bound=(n,a=0,b=1)=>Math.max(a,Math.min(b,n));
const ellipse=(u,center=.5,radius=.5)=>Math.sqrt(Math.max(0,1-((u-center)/radius)**2));
const centerBand=(u,left=.15,right=.85)=>ellipse(u,(left+right)/2,(right-left)/2);
const positions=[.08,.3,.5,.7,.92];
const DEFAULT_BOUNDS=[.005,.005,.995,.995];
const D={
 shrimp:{shape:'arched',type:'muscle',color:'#f4e1ce',grain:3},
 luncheon_meat:{shape:'block',type:'uniform',color:'#dba69f'},
 chicken_breast:{shape:'fillet',type:'muscle',color:'#efd0c6',grain:7},
 pork_belly:{shape:'block',type:'strata',color:'#f2d9c2',rings:5},
 mackerel:{shape:'fillet',type:'muscle',color:'#cbaf9e',grain:6},
 fish_ball:{shape:'round',type:'uniform',color:'#e3dfd3'},
 beef_ball:{shape:'round',type:'grain',color:'#9e8471',grain:14},
 spiced_tofu_dry:{shape:'block',type:'uniform',color:'#dbcba7'},
 tofu_puff:{shape:'block',type:'holes',holes:7,color:'#bc9559'},
 milk_pudding:{shape:'block',type:'uniform',color:'#eeeae1'},
 camembert:{shape:'cylinder',type:'uniform',color:'#e7dbc0'},
 mozzarella_ball:{shape:'round',type:'fibers',grain:5,color:'#e9e5d9'},
 blue_cheese:{shape:'block',type:'veins',color:'#748a79',grain:18},
 butter:{shape:'block',type:'uniform',color:'#eed18b'},
 croissant:{shape:'arched',type:'holes',holes:9,color:'#be925c'},
 macaron:{shape:'round',type:'macaron_layers',region:[.5,.5,.83,.28],insert:[.085,.36,.83,.28],flesh:[.3,.15,.1,.1],color:'#d5a9ad'},
  tomato:{shape:'round',cutMode:'longitudinal',type:'chambers',flesh:[.47,.44,.08,.09],region:[.5,.5,.69,.69],lobes:5,color:'#d34834',seed:'#e6b54e'},
  cucumber:{shape:'cylinder',type:'chambers',flesh:[.18,.4,.1,.12],region:[.5,.52,.58,.61],lobes:3,color:'#a8ba5c',seed:'#e9e7ac',bounds:[.035,.005,.995,.995]},
  purple_onion:{shape:'round',type:'rings',flesh:[.43,.45,.09,.08],color:'#bd6d9a',bounds:[.15,.005,.93,.995],rings:8},
  carrot:{shape:'carrot',type:'radial',color:'#c96a2d',bounds:[.285,.005,.995,.995],exclusions:[{x:[0,.285],reason:'leaf and petiole'}]},
  lotus_root:{shape:'cylinder',type:'holes',flesh:[.44,.38,.08,.07],region:[.5,.5,.85,.85],holes:7,color:'#766128'},
  okra:{shape:'taper',type:'chambers',lobes:5,color:'#8caa59',seed:'#e8edc0',flesh:[.44,.22,.09,.08],region:[.5,.5,.65,.65],bounds:[.12,.005,.995,.995]},
  yellow_pepper:{shape:'round',cutMode:'transverse',type:'hollow',color:'#e6ae32',seed:'#faf0bf',flesh:[.13,.4,.1,.08],region:[.5,.51,.65,.65],lobes:3,bounds:[.03,.12,.98,.995]},
  pumpkin:{shape:'round',cutMode:'longitudinal',type:'hollow',color:'#eaa32e',seed:'#f7e6a3',flesh:[.14,.44,.09,.1],region:[.5,.51,.59,.63],lobes:5,bounds:[.02,.05,.98,.995]},
  eggplant:{shape:'pear',type:'grain',color:'#bcb678',bounds:[.28,.005,.995,.995],grain:9},
  purple_sweet_potato:{shape:'root',type:'fibers',color:'#dda9c9',grain:14},
  beetroot:{shape:'round',type:'rings',color:'#cb517b',rings:7,bounds:[.17,.16,.53,.89],exclusions:[{x:[.53,1],reason:'leaf stalks and leaves'},{x:[0,.17],reason:'thin root tail'}]},
  corn:{shape:'cylinder',type:'kernels',color:'#e5ad3d',bounds:[.025,.005,.995,.995]},
  cabbage:{shape:'round',cutMode:'longitudinal',type:'laminae',color:'#c6d58f',rings:8},
  shiitake:{shape:'mushroom',type:'gills',color:'#ab865c',cutMode:'transverse',proxy:'mushroom_cap_only',rotation:0},
  kiwi:{shape:'round',type:'seedring',flesh:[.2,.45,.08,.1],region:[.5,.5,.65,.68],color:'#4e5630',seed:'#373d26'},
  dragonfruit:{shape:'round',type:'grain',color:'#3d3e33',grain:22,bounds:[.20,.07,.82,.92]},
  apple:{shape:'round',cutMode:'longitudinal',type:'core',flesh:[.2,.4,.09,.12],region:[.5,.5,.22,.61],color:'#b7844c',seed:'#6f512c'},
  orange:{shape:'round',cutMode:'transverse',type:'segments',flesh:[.33,.27,.08,.08],region:[.5,.5,.78,.78],color:'#f9e8b5',lobes:10},
  watermelon:{shape:'round',bounds:[.07,.005,.995,.995],exclusions:[{x:[0,.07],reason:'stem'}],type:'seedring',flesh:[.42,.42,.07,.08],region:[.5,.5,.78,.78],color:'#e37969',seed:'#423c2d'},
  avocado:{shape:'pear',cutMode:'transverse',rotation:0,type:'pit',flesh:[.34,.32,.08,.12],region:[.5,.59,.57,.47],insert:[.25,.36,.5,.46],color:'#a6be69'},
  fig:{shape:'pear',type:'seedheart',flesh:[.18,.48,.06,.1],region:[.5,.62,.69,.6],color:'#bd6570',seed:'#efd4b6',cutMode:'longitudinal',rotation:Math.PI/2,bounds:[.09,.005,.995,.995]},
  strawberry:{shape:'berry',type:'seedheart',flesh:[.2,.36,.08,.08],region:[.5,.49,.42,.57],color:'#e2a5a0',seed:'#b9685d',bounds:[.19,.04,.995,.98]},
  starfruit:{shape:'cylinder',type:'core',flesh:[.43,.25,.08,.08],region:[.5,.5,.44,.44],color:'#cfb15b',seed:'#a37d36'},
  pineapple:{shape:'cylinder',type:'core',flesh:[.29,.35,.1,.1],region:[.5,.5,.38,.4],color:'#f4e8a8',bounds:[.235,.005,.995,.995]},
  salmon:{shape:'fillet',type:'muscle',color:'#f8d5b9',grain:7},
  boiled_egg:{shape:'egg',cutMode:'longitudinal',rotation:Math.PI/2,type:'yolk',flesh:[.16,.35,.08,.1],region:[.5,.55,.66,.61],insert:[.21,.28,.58,.57],color:'#efeae0'},
  beef_shank:{shape:'cylinder',type:'fascia',color:'#ead7c3',grain:8},
  century_egg:{shape:'egg',cutMode:'longitudinal',rotation:Math.PI/2,type:'yolk',flesh:[.15,.45,.08,.1],region:[.5,.55,.72,.67],insert:[.18,.23,.64,.65],color:'#9e7136'},
  toast:{shape:'loaf',type:'uniform',color:'#e6cd9d'},
  swiss_roll:{shape:'cylinder',type:'spiral',color:'#faf1d8'},
  cheese:{shape:'block',type:'holes',holes:4,flesh:[.15,.18,.1,.1],region:[.5,.5,.8,.72],color:'#c89b41'},
  tofu:{shape:'block',type:'uniform',color:'#ece6d9'},
  nougat:{shape:'block',type:'nuts',flesh:[.38,.04,.08,.1],region:[.5,.5,.94,.89],color:'#eadfc2'},
  taro:{shape:'root',type:'fibers',color:'#baa8bc',grain:22},
  red_bean_mochi:{shape:'round',type:'filling',flesh:[.43,.11,.1,.08],region:[.5,.59,.81,.66],insert:[.14,.32,.73,.58],color:'#e2c9cd'},
  latiao:{shape:'cylinder',type:'fibers',color:'#b78b4b',grain:18},
  lemon:{shape:'round',bounds:[.025,.005,.995,.995],type:'segments',flesh:[.28,.29,.08,.09],region:[.5,.5,.78,.78],color:'#f8f1c8',lobes:9},
  pomegranate:{shape:'round',bounds:[.12,.005,.995,.995],exclusions:[{x:[0,.12],reason:'dry floral crown'}],type:'chambers',flesh:[.49,.1,.08,.1],region:[.5,.52,.8,.77],color:'#c55264',seed:'#e7a3a6',lobes:6},
  papaya:{shape:'pear',type:'hollow',flesh:[.2,.4,.08,.1],region:[.5,.5,.52,.63],color:'#dc894e',seed:'#343831',lobes:8},
  peach:{shape:'round',cutMode:'longitudinal',type:'pit',flesh:[.18,.42,.1,.1],region:[.5,.51,.5,.59],insert:[.28,.24,.45,.55],color:'#edd8b2'},
  melon:{shape:'round',bounds:[.07,.005,.995,.995],exclusions:[{x:[0,.07],reason:'stem'}],type:'hollow',flesh:[.18,.41,.09,.1],region:[.5,.5,.49,.58],color:'#c5cb91',seed:'#eee3bc',lobes:7},
  garlic:{shape:'round',bounds:[.045,.005,.74,.995],exclusions:[{x:[.74,1],reason:'dry neck'}],type:'cloves',flesh:[.38,.27,.08,.08],region:[.5,.52,.81,.78],color:'#d0bca7',lobes:7},
  ginger:{shape:'branched',type:'fibers',color:'#bda46f',grain:17},
  celery:{shape:'cylinder',type:'celery',color:'#a4bd74',bounds:[.015,.005,.78,.995],exclusions:[{x:[.78,1],reason:'leafy top'}]},
  red_chili:{shape:'taper',type:'hollow',flesh:[.19,.4,.08,.1],region:[.5,.5,.57,.64],color:'#cf4436',seed:'#efe0a8',lobes:3,bounds:[.23,.005,.995,.995]},
  bamboo_shoot:{shape:'cone',type:'bamboo',color:'#d6c597',cutMode:'transverse',rotation:0,bounds:[.07,.005,.99,.995]},
  filled_chocolate:{shape:'block',type:'filling',flesh:[.12,.3,.08,.1],region:[.5,.5,.7,.65],insert:[.18,.19,.65,.64],color:'#74513d'},
  mille_crepe:{shape:'block',type:'layers',color:'#d3b98e',rings:12},
};

export function modelFor(food) {
  const id=typeof food==='string'?food:food.id,d=D[id]||{};
  const bodyBounds=[0,0,1,1];
  return {
    foodId:id,cutMode:d.cutMode||'transverse',faceTangent:['tomato','apple','pumpkin','cabbage','shiitake'].includes(id)?'x':d.cutMode==='longitudinal'?'y':'x',bodyBounds:[...bodyBounds],
    assetTransform:{rotation:d.rotation||0,flipX:['beetroot','celery'].includes(id),proxy:d.proxy||'cropped_whole'},
    cuttableMask:{type:d.shape==='branched'?'alpha_body_components':'body_polygon',bodyBounds:[...bodyBounds],polygon:[[0,0],[1,0],[1,1],[0,1]],alphaThreshold:32,excludeTransparentGaps:true},
    nonCuttableRegions:[],
    sectionKeyframes:positions.map(u=>({u,...internalState(id,u)})),
    crossSectionAt:'crossSectionAt(food,u)',materialFamily:typeof food==='string'?null:food.family,
    sectionType:d.type||'uniform',silhouette:d.shape||'round'
  };
}

function internalState(id,u) {
  const d=D[id]||{},mid=centerBand(u,.12,.88);
  const regions={pit:0,yolk:0,seed:0,cavity:0,nut:0,fiber:0,cream:0};
  if(d.type==='pit'){const pit=PIT_GEOMETRY[id];regions.pit=pit?centerBand(u,pit.center-pit.rx,pit.center+pit.rx):0;}
  if(d.type==='yolk')regions.yolk=centerBand(u,.23,.78);
  if(['chambers','seedring','core','seedheart'].includes(d.type)||['dragonfruit','eggplant'].includes(id))regions.seed=id==='apple'?centerBand(u,.32,.68):mid;
  if(d.type==='hollow') {regions.cavity=centerBand(u,.16,.87);regions.seed=regions.cavity*.7;}
  if(d.type==='holes')regions.cavity=id==='croissant'?.48*centerBand(u,.13,.87):id==='tofu_puff'?.42*centerBand(u,.08,.92):(id==='lotus_root'?.28:.1)*(.72+.28*Math.sin(Math.PI*u)**2);
  if(id==='filled_chocolate')regions.nut=centerBand(u,.10,.90)*.22;
  if(d.type==='nuts')regions.nut=nutIntersections(u).reduce((sum,n)=>sum+n.radius*n.radius,0)*5;
  if(['fibers','muscle','laminae','gills','bamboo'].includes(d.type))regions.fiber=.35+.55*Math.sin(Math.PI*u)**2;
  if(['filling','spiral','macaron_layers'].includes(d.type)||id==='mille_crepe')regions.cream=centerBand(u,id==='macaron'?.12:.03,id==='macaron'?.88:.97);
  return {regions,seedScale:id==='apple'?regions.seed:mid,coreScale:regions.pit||regions.yolk||regions.cream||mid};
}

export function crossSectionAt(food,position) {
  const id=typeof food==='string'?food:food.id,d=D[id]||{},u=bound(Number.isFinite(position)?position:0);
  const internal=internalState(id,u);
  let scale;
  switch(d.shape){
    case 'carrot':scale=.94*Math.pow(1-u,.55)+.045;break;
    case 'taper':scale=.94*Math.pow(1-u,.55)+.06;break;
    case 'cone':scale=.2+.8*Math.sin(Math.PI*u)**.6;break;
    case 'cylinder':scale=.48+.52*Math.min(1,Math.min(u,1-u)/.13);break;
    case 'loaf':case 'block':scale=.92+.08*Math.sin(Math.PI*u);break;
    case 'fillet':scale=.45+.55*(1-u);break;
    case 'pear':scale=(.35+.65*Math.sin(Math.PI*u)**.55)*(.77+.3*u);break;
    case 'egg':scale=.22+.78*Math.sin(Math.PI*u)**.6;break;
    case 'root':scale=.14+.86*Math.sin(Math.PI*u)**.56;break;
    case 'berry':scale=.18+.82*(1-u)**.45;break;
    case 'mushroom':scale=.18+.82*Math.sin(Math.PI*u)**.42;break;
    case 'branched':scale=.7+.23*Math.sin(3*Math.PI*u+.5)**2;break;
    default:scale=.12+.88*Math.sin(Math.PI*u)**.56;
  }
  let intervals=d.shape==='branched'&&u>.24&&u<.53?[[.08,.4],[.59,.94]]:[[.5-scale/2,.5+scale/2]];
  if(typeof food==='object'&&food.sectionProfile?.length){const sample=food.sectionProfile[Math.min(food.sectionProfile.length-1,Math.floor(u*food.sectionProfile.length))];if(sample){intervals=sample;scale=sample.length?sample.at(-1)[1]-sample[0][0]:0;}}
  const solidFraction=bound(1-internal.regions.cavity*(d.type==='hollow'?.44:1)-(d.type==='celery'?.42:0),.16,1);
  const sampleIndex=typeof food==='object'?Math.min(127,Math.floor(u*128)):0;
  const tissue=typeof food==='object'?food.tissueProfile?.[sampleIndex]:null;
  if(tissue){internal.regions.leaf=tissue.leaf||0;internal.regions.stem=tissue.stem||0;internal.regions.root=tissue.root||0;
    if(tissue.body<.25){for(const k of ['pit','yolk','seed','cavity','nut','cream'])internal.regions[k]*=tissue.body;}}
  const depthScale=typeof food==='object'?(food.sectionDepthProfile?.[Math.min(127,Math.floor(u*128))]??scale):scale;
  const area=bound(intervals.reduce((sum,[a,b])=>sum+(b-a)**2,0)*solidFraction*(scale?depthScale/scale:0));
  return {u,shapeScale:scale,depthScale,area,solidFraction,intervals,tissue,...internal,sectionType:d.type||'uniform',cutMode:d.cutMode||'transverse'};
}

function nutIntersections(u){
  const nuts=[{cx:.23,cy:.33,z:.22,depth:.18,rx:.15,ry:.10,angle:-.55},{cx:.65,cy:.29,z:.48,depth:.24,rx:.17,ry:.105,angle:-.28},{cx:.4,cy:.68,z:.74,depth:.16,rx:.13,ry:.09,angle:.5},{cx:.76,cy:.69,z:.16,depth:.14,rx:.09,ry:.06,angle:-.6},{cx:.22,cy:.65,z:.55,depth:.21,rx:.09,ry:.065,angle:.4}];
  return nuts.map(n=>({...n,radius:ellipse(u,n.z,n.depth)})).filter(n=>n.radius>0);
}
function canvasOf(w,h){
  if(typeof OffscreenCanvas!=='undefined')return new OffscreenCanvas(w,h);
  if(typeof document!=='undefined'){const c=document.createElement('canvas');c.width=w;c.height=h;return c;}
  return null;
}
function oval(c,x,y,rx,ry,rotation=0){c.beginPath();c.ellipse(x,y,Math.max(.01,rx),Math.max(.01,ry),rotation,0,Math.PI*2);}
function patch(c,im,rect,x,y,w,h){
  const iw=im.naturalWidth||im.width,ih=im.naturalHeight||im.height;
  c.drawImage(im,rect[0]*iw,rect[1]*ih,rect[2]*iw,rect[3]*ih,x,y,w,h);
}
function pigment(c,im,d,W,H,region=d.region||[.5,.5,.8,.8]){
  const [cx,cy,ww,hh]=region;
  c.save();oval(c,cx*W,cy*H,ww*W/2,hh*H/2);c.clip();
  patch(c,im,d.flesh||[.43,.37,.08,.1],(cx-ww/2)*W,(cy-hh/2)*H,ww*W,hh*H);
  c.restore();
}
const cache=new Map();
const fleshImages=new Map(),endImages=new Map();
export function registerSectionEnds(id,images){if(images?.length){endImages.delete(id);endImages.set(id,images);while(endImages.size>8)endImages.delete(endImages.keys().next().value);}}
export function registerSectionFlesh(id,image){if(image){fleshImages.delete(id);fleshImages.set(id,image);while(fleshImages.size>8)fleshImages.delete(fleshImages.keys().next().value);}}

function finitePores(c,W,H,u,id){
 const image=c.getImageData(0,0,W,H),src=new Uint8ClampedArray(image.data),visited=new Uint8Array(W*H),holes=[];
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){const n=y*W+x;if(visited[n]||src[n*4+3]>40)continue;let edge=false;const pixels=[],q=[n];visited[n]=1;
 for(let j=0;j<q.length;j++){const at=q[j],xx=at%W,yy=Math.floor(at/W);pixels.push(at);if(xx===0||yy===0||xx===W-1||yy===H-1)edge=true;for(const next of [at-1,at+1,at-W,at+W])if(next>=0&&next<W*H&&!visited[next]&&src[next*4+3]<=40){visited[next]=1;q.push(next);}}
 if(!edge&&pixels.length>3)holes.push(pixels);
 }
 for(let i=0;i<holes.length;i++){const hole=holes[i],cx=hole.reduce((n,p)=>n+p%W,0)/hole.length,cy=hole.reduce((n,p)=>n+Math.floor(p/W),0)/hole.length,depth=.24+(i%3)*.035,center=.30+((i*.173)% .4),factor=ellipse(u,center,depth);let sample=0;
 for(let j=0;j<W*H;j++){const xx=j%W,yy=Math.floor(j/W);if(src[j*4+3]>220&&Math.abs(xx-cx)<5&&yy<cy-3){sample=j*4;}}
 for(const at of hole){const n=at*4;image.data[n]=src[sample]||232;image.data[n+1]=src[sample+1]||219;image.data[n+2]=src[sample+2]||183;image.data[n+3]=255;}
 if(factor>0){const points=new Set(hole);for(const at of hole){const xx=at%W,yy=Math.floor(at/W),sx=Math.round(cx+(xx-cx)/factor),sy=Math.round(cy+(yy-cy)/factor);if(points.has(sy*W+sx))image.data[at*4+3]=0;}}
 }
 c.putImageData(image,0,0);
}

function dynamicFace(food,im,u){
  let entries=cache.get(im);if(!entries){entries=new Map();cache.set(im,entries);if(cache.size>3)cache.delete(cache.keys().next().value);}
  const index=Math.round(u*40),key=food.id+':'+index;
  if(entries.has(key))return entries.get(key);
  const W=256,H=Math.max(80,Math.round(W*(im.naturalHeight||im.height)/(im.naturalWidth||im.width)));
  const canvas=canvasOf(W,H);if(!canvas)return im;
  const c=canvas.getContext('2d'),d=D[food.id]||{},state=crossSectionAt(food,index/40),s=state.seedScale;
  c.drawImage(im,0,0,W,H);
  const region=d.region||[.5,.5,.8,.8],cx=region[0]*W,cy=region[1]*H,rw=region[2]*W,rh=region[3]*H;
  const base=fleshImages.get(food.id);
  const drawBase=()=>{if(base){c.clearRect(0,0,W,H);c.drawImage(base,0,0,W,H);}else pigment(c,im,d,W,H);};
  const drawInsertion=(amount,round=false)=>{
    drawBase();
    if(amount>.015){
      const width=rw*amount,height=rh*(food.id==='macaron'?Math.min(1,amount*3):amount);
      c.save();oval(c,cx,cy,width/2,height/2);c.clip();
      patch(c,im,d.insert||[region[0]-region[2]/2,region[1]-region[3]/2,region[2],region[3]],cx-width/2,cy-height/2,width,height);c.restore();
    }
  };
  switch(d.type){
    case 'pit':drawInsertion(state.regions.pit,food.id==='avocado');break;
    case 'yolk':drawInsertion(state.regions.yolk);break;
    case 'filling':drawInsertion(state.regions.cream);break;
    case 'macaron_layers':{
      if(endImages.has(food.id))break;
      // Only the actual painted cream pixels change; the shell is never overpainted twice.
      const pixels=c.getImageData(0,0,W,H),src=new Uint8ClampedArray(pixels.data),fraction=state.regions.cream;
      for(let yy=Math.floor(H*.25);yy<H*.78;yy++)for(let xx=0;xx<W;xx++){
        const n=(yy*W+xx)*4,r=src[n],g=src[n+1],b=src[n+2];
        if(src[n+3]>80&&r>160&&g/r>.72&&b/r>.45&&Math.abs(xx/W-.5)>.46*fraction){
          const sy=Math.floor(H*(.20+.08*((xx*7+yy*3)%17)/17)),si=(sy*W+xx)*4;
          if(src[si+3]>80){pixels.data[n]=src[si];pixels.data[n+1]=src[si+1];pixels.data[n+2]=src[si+2];}
        }
      }c.putImageData(pixels,0,0);break;
    }
    case 'nuts':{
      drawBase();
      const nuts=nutIntersections(state.u);
      for(let i=0;i<nuts.length;i++){
        const n=nuts[i],nw=n.rx*W*n.radius*2,nh=n.ry*H*n.radius*2;
        c.save();c.translate(n.cx*W,n.cy*H);c.rotate(n.angle);oval(c,0,0,nw/2,nh/2);c.clip();
        patch(c,im,i%3===0?[.13,.10,.2,.2]:[.51,.12,.38,.30],-nw/2,-nh/2,nw,nh);c.restore();
      }break;
    }
    case 'hollow':{
      if(base){
        drawBase();
        const amount=state.regions.cavity;
        if(amount>.01){c.save();oval(c,cx,cy,rw*.5*amount,rh*.5*amount);c.clip();patch(c,im,[region[0]-region[2]/2,region[1]-region[3]/2,region[2],region[3]],cx-rw*.5*amount,cy-rh*.5*amount,rw*amount,rh*amount);c.restore();}
      }else if(state.regions.cavity<.7){
        // Near the ends, painted wall tissue covers the shrinking hollow region.
        c.save();c.globalAlpha=1-state.regions.cavity; pigment(c,im,d,W,H);c.restore();
      }
      break;
    }
    case 'chambers':{
      if(base&&s<.99){drawBase();if(s>.01){c.save();oval(c,cx,cy,rw*.5*s,rh*.5*s);c.clip();patch(c,im,[region[0]-region[2]/2,region[1]-region[3]/2,region[2],region[3]],cx-rw*.5*s,cy-rh*.5*s,rw*s,rh*s);c.restore();}}break;
    }
    case 'seedring':case 'core':case 'seedheart':{
      if(base&&s<.99){drawBase();if(s>.01){c.save();oval(c,cx,cy,rw*.5*s,rh*.5*s);c.clip();patch(c,im,[region[0]-region[2]/2,region[1]-region[3]/2,region[2],region[3]],cx-rw*.5*s,cy-rh*.5*s,rw*s,rh*s);c.restore();}}break;
    }
    case 'holes':{
      if(food.id==='lotus_root'){const pixels=c.getImageData(0,0,W,H);for(let yy=0;yy<H;yy++)for(let xx=0;xx<W;xx++){const n=(yy*W+xx)*4,rr=(xx/W-.5)**2+(yy/H-.5)**2;if(rr<.205&&pixels.data[n]<165&&pixels.data[n+1]<145&&pixels.data[n+2]<105)pixels.data[n+3]=0;}c.putImageData(pixels,0,0);}
      if(['cheese','tofu_puff'].includes(food.id))finitePores(c,W,H,state.u,food.id);
      break;
    }
    case 'segments':{
      // Citrus ends contain more white pith; midplanes expose large separate vesicles.
      if(s<.95){
        c.save();c.globalAlpha=(1-s)*.7;c.strokeStyle=d.color;c.lineWidth=W*(.035+(1-s)*.04);
        oval(c,W*.5,H*.5,W*.39,H*.39);c.stroke();c.restore();
      }
      c.fillStyle=d.color;c.globalAlpha=.65;
      oval(c,W*.5,H*.5,W*(.015+.04*(1-s)),H*(.015+.04*(1-s)));c.fill();c.globalAlpha=1;break;
    }
    case 'rings':case 'cloves':case 'laminae':{
      // Changing lamina count and offsets reveal different layer intersections.
      if(d.type==='cloves'||d.type==='laminae')break;
      c.save();c.globalAlpha=.16;c.strokeStyle=d.color;c.lineWidth=W*.007;
      const count=Math.round((d.rings||7)*(.45+.55*s));
      for(let i=1;i<=count;i++){
        const r=i/(count+1)*.4;
        oval(c,W*(.5+.025*Math.sin(state.u*4+i)),H*.51,W*r,H*r*(.85+.1*Math.sin(i+state.u)),.03*i);c.stroke();
      }c.restore();break;
    }
    case 'fibers':case 'grain':case 'muscle':case 'radial':case 'kernels':case 'gills':case 'spiral':case 'layers':case 'bamboo':{
      c.save();c.globalAlpha=d.type==='grain'?.38:.22;c.strokeStyle=d.color;c.fillStyle=d.color;c.lineWidth=W*.005;
      const count=d.grain||d.rings||12;
      for(let i=0;i<count;i++){
        const a=i*2.399963+state.u*.4,r=.12+.29*((i*.618033+state.u*.22)%1);
        const px=W*(.5+Math.cos(a)*r),py=H*(.5+Math.sin(a)*r);
        if(d.type==='grain'||d.type==='bamboo'){oval(c,px,py,W*.005,H*.009,a);c.fill();}
        else if(d.type==='layers'){const yy=H*(.13+i/count*.74);c.beginPath();c.moveTo(W*.13,yy);c.bezierCurveTo(W*.35,yy+Math.sin(i+state.u*5)*5,W*.6,yy-3,W*.87,yy+2);c.stroke();}
        else {c.beginPath();c.moveTo(px,py);c.lineTo(px+Math.cos(a+.8)*W*.045,py+Math.sin(a+.8)*H*.055);c.stroke();}
      }c.restore();break;
    }
  }
  const ends=endImages.get(food.id),distance=Math.min(state.u,1-state.u);
  if(ends&&distance<.28){const t=bound((distance-.12)/.16),weight=1-t*t*(3-2*t);c.save();c.globalCompositeOperation='destination-out';c.globalAlpha=weight;c.fillRect(0,0,W,H);c.globalCompositeOperation='lighter';c.drawImage(ends[state.u<.5?0:1],0,0,W,H);c.restore();}
  // Original painted silhouette controls every new internal layer.
  if(!['cheese','tofu_puff'].includes(food.id)){c.globalCompositeOperation='destination-in';c.drawImage(im,0,0,W,H);c.globalCompositeOperation='source-over';}
  entries.set(key,canvas);while(entries.size>45)entries.delete(entries.keys().next().value);
  return canvas;
}

// Raw body material for the volume renderer. Component silhouettes/leaf overlays
// are already handled by its single solid; do not assemble a second sprite here.
export function sectionTexture(food,faceImage,u){return dynamicFace(food,faceImage,u);}

export function renderSection(ctx,food,faceImage,u,x,y,w,h) {
  const state=crossSectionAt(food,u);
  if(!(w>0&&h>0)||!faceImage||!state.intervals.length)return state;
  const horizontal=modelFor(food).faceTangent==='x',top=state.intervals[0][0],span=state.intervals.at(-1)[1]-top;
  const geometry=([a,b])=>horizontal?{x:x+w*(a-top)/span,y,w:w*(b-a)/span,h}:{x,y:y+h*(a-top)/span,w,h:h*(b-a)/span};
  const material=(range,tissue,color,surface=false)=>{const r=geometry(range),thin=tissue==='leaf'?.055:.35;if(surface){if(horizontal)r.y-=h*.44;else r.x-=w*.44;}ctx.save();ctx.fillStyle=color||'#809256';oval(ctx,r.x+r.w/2,r.y+r.h/2,r.w*(horizontal?.5:thin),r.h*(horizontal?thin:.5));ctx.fill();ctx.strokeStyle=tissue==='root'?'#d5c5a2':'#c4d59b';ctx.lineWidth=Math.max(.5,Math.min(w,h)*.025);ctx.stroke();ctx.restore();};
  const components=food.componentProfile?.[Math.min(food.componentProfile.length-1,Math.floor(state.u*food.componentProfile.length))];
  if(state.tissue&&state.tissue.body<.3&&!components){for(const range of state.intervals)material(range,state.regions.root>.3?'root':'stem',state.tissue.color);return state;}
  const sprite=dynamicFace(food,faceImage,state.u);
  if(components?.some(p=>p.tissue!=='body')){
    const body=components.filter(p=>p.tissue==='body');
    // Leaves laid over a fruit do not split its flesh into repeated miniature fruits.
    for(const interval of state.intervals){const actual=body.filter(p=>p.range[1]>interval[0]&&p.range[0]<interval[1]);if(actual.length){const r=geometry([Math.max(interval[0],actual[0].range[0]),Math.min(interval[1],actual.at(-1).range[1])]);ctx.drawImage(sprite,r.x,r.y,r.w,r.h);}}
    const organs=[];for(const part of components.filter(p=>p.tissue!=='body')){const previous=organs.at(-1);if(previous&&previous.tissue===part.tissue&&part.range[0]-previous.range[1]<.012)previous.range[1]=part.range[1];else organs.push({...part,range:[...part.range]});}
    for(const part of organs){const surface=body.some(p=>p.range[0]<part.range[0])&&body.some(p=>p.range[1]>part.range[1]);material(part.range,part.tissue,part.color,surface);}return state;
  }
  if(state.intervals.length>1){for(const range of state.intervals){const r=geometry(range);ctx.drawImage(sprite,r.x,r.y,r.w,r.h);}}
  else ctx.drawImage(sprite,x,y,w,h);
  return state;
}

export const sectionModelIds=Object.freeze(Object.keys(D));

export function sectionForPiece(food,piece,u){
 const state=crossSectionAt(food,u);
 if(piece?.tissueMaskState==='half_pitted'){state.regions={...state.regions,pit:0};state.area*=.5;state.pitted=true;const pit=PIT_GEOMETRY[food.id];state.cavityScale=pit?centerBand(u,pit.center-pit.rx,pit.center+pit.rx):0;state.area*=1-.24*state.cavityScale**2;}
 return state;
}
export function renderPieceSection(ctx,food,image,piece,u,x,y,w,h){
 const state=sectionForPiece(food,piece,u);
 if(!state.pitted){renderSection(ctx,food,image,u,x,y,w,h);return state;}
 const cw=256,ch=Math.min(768,Math.max(80,Math.round(cw*h/w))),key=food.id+':'+Math.round(u*128)+':'+ch+':'+(piece.halfIndex||0);
 let tmp=pittedCache.get(key);
 if(!tmp){
 const sprite=fleshImages.get(food.id)||dynamicFace(food,image,0);tmp=canvasOf(cw,ch);const c=tmp.getContext('2d');
 c.drawImage(sprite,0,0,cw,ch);const amount=state.cavityScale;
 if(amount>0){c.globalCompositeOperation='destination-out';c.beginPath();
 for(let i=0;i<=64;i++){const a=i/64*Math.PI*2,rough=food.id==='peach'?1+.08*Math.sin(a*7)+.035*Math.cos(a*13):1+.035*Math.cos(a*3);
 const xx=cw*.015+Math.cos(a)*cw*.31*amount*rough,yy=ch*.56+Math.sin(a)*ch*(food.id==='peach'?.28:.23)*amount*rough;i?c.lineTo(xx,yy):c.moveTo(xx,yy);}c.closePath();c.fill();}
 pittedCache.set(key,tmp);while(pittedCache.size>96)pittedCache.delete(pittedCache.keys().next().value);
 }
 ctx.drawImage(tmp,x,y,w,h);return state;
}
const pittedCache=new Map();
export const sectionCacheStats=()=>({faces:[...cache.values()].reduce((n,m)=>n+m.size,0),pitted:pittedCache.size});
