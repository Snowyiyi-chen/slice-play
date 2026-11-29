import {PIT_GEOMETRY} from './pit-geometry.js';
export const clamp = (x,lo,hi)=>Math.max(lo,Math.min(hi,x));
let sessionSequence=0;
export class CutEngine {
  constructor(food,config={}){
    this.food=food;this.config=Object.freeze({...config,foodId:food.id});
    this.roundId=++sessionSequence;this.sessionId='food:'+this.roundId;this.serial=0;this.pieceSerial=0;this.pass=0;
    this.events=[];this.boardPieces=[];this.clock=0;this.intentSerial=0;this.acceptedIntents=new Set();this.inputLog=[];this.lastKnifeAt=-Infinity;this.slices=[];this.retired=[];this.phase='READY';this.paused=false;this.animation=null;this.queued=null;
    this.rules=food.rules||{defaultStep:.06,remnantThreshold:.05,requiredInterval:[0,1],parts:[]};
    this.defaultStep=this.rules.defaultStep*(this.rules.requiredInterval[1]-this.rules.requiredInterval[0]);this.lastCutWidth=this.defaultStep;this.preview=1-this.defaultStep;this.pendingWidth=null;this.explicitPosition=false;this.completedAge=0;this.cutCount=0;this.prep=null;
    this.firstCompleted=false;this.completionClosed=false;this.intentQueue=[];
    const pit=PIT_GEOMETRY[food.id];this.core=pit?{id:this.sessionId+':pit',center:pit.center,lo:pit.center-pit.rx,hi:pit.center+pit.rx,state:'enclosed',prompted:false,stored:false,bowlMass:0,areaRatio:4*pit.ry*pit.rz}:null;
    this.bowlVisible=false;this.active=this.makePiece(0,1,null);this.active.subject=true;this.active.location='active';this.boardPieces.push(this.active);
    this.preview=this.defaultKnifePosition;
    this.duration=.16; // Contact and separation finish before the next 6 Hz gesture; settling is independent.
    this.motion=food.motion||{profile:food.motionProfile||'soft_slice',pressure:.015,draw:8,crumbs:2};
  }
  makePiece(lo,hi,parent,fraction=1,tissue='whole'){
    const core=this.core&&!this.core.stored&&lo<=this.core.center&&hi>=this.core.center?this.core:null;
    const piece={pieceId:this.sessionId+':p'+(++this.pieceSerial),originFoodId:this.food.id,originSessionId:this.sessionId,parentPieceId:parent,
      sourceInterval:[lo,hi],cutAxis:'original-x',transform:{rotation:0,scale:1},tissueMaskState:tissue,massFraction:fraction,
      geometryMask:{type:'source_alpha_columns',range:[lo,hi],profileId:this.food.id},physicalScale:this.food.physicalScale||180,part:'original-tissue',subject:false,processed:false,coreIdIfAny:core?.id||null,coreState:tissue==='half_pitted'?'removed':core?.state||'none',location:'right',age:0,settled:false,settleDuration:.48,
      front:lo,back:hi,edge:lo,amount:hi-lo,index:0,exposedAt:this.clock};piece.targetLineageId=piece.pieceId;Object.defineProperty(piece,'canReslice',{enumerable:true,get:()=>this.canReslice(piece)});return piece;
  }
  get remaining(){return this.active?this.active.sourceInterval[1]-this.active.sourceInterval[0]:0;}
  get sourceLo(){return this.active?.sourceInterval[0]||0;}
  get currentTarget(){return this.active;}
  get originalSubject(){return this.boardPieces.find(p=>p.subject&&!p.processed)||this.boardPieces.find(p=>p.subject)||null;}
  get allPieces(){return [...this.boardPieces,...this.slices];}
  get pendingSubjects(){return this.boardPieces.filter(p=>p.subject&&!p.processed);}
  get defaultKnifePosition(){const end=this.cutCount===0&&this.active?.subject?Math.min(this.active.back,this.rules.requiredInterval[1]):this.active?.back||0;return this.constrain(end-this.sourceLo-this.lastCutWidth);}
  sourceU(local){return this.sourceLo+local;}
  massOf(piece){
    if(!piece)return 0;const weights=this.food.massProfile;
    if(!weights?.length)return ((piece.back-piece.front)-(piece.tissueMaskState==='half_pitted'?this.coreMassBetween(piece.front,piece.back):0))*piece.massFraction;
    const n=weights.length,total=weights.reduce((a,b)=>a+b,0)||1;
    let mass=0;for(let i=0;i<n;i++)mass+=Math.max(0,Math.min(piece.back,(i+1)/n)-Math.max(piece.front,i/n))*n*weights[i];
    return (mass/total-(piece.tissueMaskState==='half_pitted'?this.coreMassBetween(piece.front,piece.back):0))*piece.massFraction;
  }
  coreMassBetween(lo,hi){if(!this.core)return 0;const {center,areaRatio}=this.core,r=(this.core.hi-this.core.lo)/2,a=Math.max(lo,this.core.lo),b=Math.min(hi,this.core.hi);if(b<=a)return 0;const volume=this.food.massProfile?.length?this.food.massProfile.reduce((n,v)=>n+v,0)/this.food.massProfile.length:1;return areaRatio*((b-a)-((b-center)**3-(a-center)**3)/(3*r*r))/Math.max(1e-8,volume);}
  get consumed(){return this.slices.reduce((sum,p)=>sum+this.massOf(p),0);}
  get totalMass(){return (this.core?.bowlMass||0)+this.consumed+this.boardPieces.reduce((sum,p)=>sum+this.massOf(p),0);}
  trace(event,detail={}){this.inputLog.push({event,time:this.clock,sessionId:this.sessionId,...detail});if(this.inputLog.length>400)this.inputLog.shift();}
  selectPiece(id){
    if(this.animation||this.prep||this.paused)return false;
    let piece=this.boardPieces.find(p=>p.pieceId===id);
    if(!piece){piece=this.slices.find(p=>p.pieceId===id);if(!this.canReslice(piece))return false;const x=piece.displayX??piece.restX,y=piece.displayY??piece.restY,scale=piece.spawnScale||piece.boardAnchor?.scale||1;if(Number.isFinite(x)&&Number.isFinite(y))piece.boardAnchor={origin:x-(piece.front+piece.back)*(piece.worldLength||this.food.displayLength||piece.physicalScale)*scale/2,y,scale,page:piece.boardAnchor?.page||0};this.slices.splice(this.slices.indexOf(piece),1);this.boardPieces.push(piece);this.reindex();}
    if(this.active===piece)return true;this.clearIntent();
    if(this.active)this.active.location='board';this.active=piece;piece.location='active';this.pendingWidth=null;this.preview=this.defaultKnifePosition;this.phase='READY';return true;
  }
  movePiece(id,anchor){
    if(this.prep||this.animation||this.paused||!anchor||!['origin','y','scale'].every(k=>Number.isFinite(anchor[k]))||anchor.scale<=0)return false;
    const piece=this.allPieces.find(p=>p.pieceId===id);if(!this.canMove(piece))return false;
    if(piece.subject)this.clearIntent();else this.cancelQueue('piece-moved');piece.boardAnchor={...anchor};
    if(piece.location==='right'){piece.restX=anchor.origin+(piece.front+piece.back)*(piece.worldLength||this.food.displayLength||piece.physicalScale)*anchor.scale/2;piece.restY=anchor.y;piece.spawnX=piece.displayX=piece.restX;piece.spawnY=piece.displayY=piece.restY;piece.spawnScale=anchor.scale;piece.slideFrom=undefined;piece.slideYFrom=undefined;}
    if(piece.subject)this.selectPiece(id);this.events.push({type:'pieceMoved',piece,followsKnife:!!piece.subject});return true;
  }
  replaceBoard(old,children){const i=this.boardPieces.indexOf(old);if(i>=0)this.boardPieces.splice(i,1,...children);}

  canReslice(piece){
    if(!piece||(!piece.settled&&piece.location==='right'))return false;
    const width=piece.back-piece.front,modelLength={cucumber:280,carrot:240,celery:270,red_chili:190,latiao:250,nougat:200,filled_chocolate:200,mille_crepe:210}[this.food.id]||180;
    const minLength={crumb:28,wet:24,crisp:24,fiber:27,leaf:26,sticky:30,dense:26,spring:25}[this.food.family]||25;
    return width*modelLength>=minLength&&width>=.065&&this.massOf(piece)>1e-5;
  }
  canMove(piece){return !!piece&&piece.originSessionId===this.sessionId&&(piece.location!=='right'||piece.settled);}
  constrain(x){const epsilon=Math.min(.00005,this.remaining/4);return this.remaining>0?clamp(x,epsilon,Math.max(epsilon,this.remaining-epsilon)):0;}
  aim(x){if(this.paused||this.prep||this.remaining<=0)return false;this.cancelQueue('knife-repositioned');this.preview=this.constrain(x);this.pendingWidth=this.remaining-this.preview;this.explicitPosition=true;if(!this.animation)this.phase='PREVIEW';return true;}
  cancel(){if(this.phase==='PREVIEW')this.phase='READY';}
  request(type='knife',x,metadata={}){
    if(this.paused||this.prep||this.remaining<=.0001)return false;
    if((metadata.sessionId&&metadata.sessionId!==this.sessionId)||(metadata.targetLineageId&&metadata.targetLineageId!==this.active.targetLineageId)){this.trace('cancelled',{intentId:metadata.intentId,reason:'gesture-target-changed'});return false;}
    if(type==='food'&&(!Number.isFinite(x)||x<0||x>this.remaining))return false;
    const id=metadata.intentId||this.sessionId+':intent:'+ ++this.intentSerial;
    if(this.acceptedIntents.has(id))return false;
    if(this.animation&&this.intentQueue.length>=3){this.trace('rejected',{intentId:id,reason:'bounded-queue-full'});return false;}
    this.acceptedIntents.add(id);if(this.acceptedIntents.size>512)this.acceptedIntents.delete(this.acceptedIntents.values().next().value);
    if(type==='food'){this.pendingWidth=null;this.preview=this.constrain(x);}
    const repeated=type==='knife'&&!this.lastAttemptBlocked&&this.clock-this.lastKnifeAt<=.6;if(type==='knife')this.lastKnifeAt=this.clock;
    const intent={type,x,sourceX:type==='food'?this.sourceU(x):(this.explicitPosition||this.lastAttemptBlocked)?this.sourceU(this.preview):null,pieceId:this.active.pieceId,id,repeated,preview:this.preview,requestedAt:this.clock,...metadata};this.explicitPosition=false;this.pendingWidth=null;
    this.trace('accepted',{intentId:id,pieceId:intent.pieceId});
    if(this.animation){this.intentQueue.push(intent);this.queued=this.intentQueue[0];return true;}return this.begin(intent);
  }
  cut(x){return x===undefined?this.request('knife'):this.request('food',x);}
  begin(intent){
    if(this.remaining<=0)return false;
    if(intent.pieceId&&intent.pieceId!==this.active.pieceId){this.trace('cancelled',{intentId:intent.id,reason:'target-retired'});return false;}
    const from=this.cutCount===0&&this.active.subject?Math.min(this.remaining,this.rules.requiredInterval[1]-this.sourceLo):this.remaining;
    let end=intent.sourceX!==null&&intent.sourceX!==undefined?this.constrain(intent.sourceX-this.sourceLo):from>this.lastCutWidth+1e-8?from-this.lastCutWidth:from/2;
    end=this.constrain(end);
    const u=this.sourceU(end),blocked=!!(this.core&&!this.core.stored&&this.active.coreIdIfAny===this.core.id&&u>this.core.lo&&u<this.core.hi);
    const parts=this.rules.parts||[];if(parts.some(p=>p.cuttable===false&&u>=p.start&&u<=p.end)&&!parts.some(p=>p.cuttable&&u>=p.start-1e-8&&u<=p.end+1e-8)){this.trace('cancelled',{intentId:intent.id,reason:'non-cuttable-part'});return false;}
    this.preview=end;this.pendingWidth=null;
    this.animation={normalWidth:this.cutCount===0&&this.active.subject&&intent.sourceX==null?this.lastCutWidth:null,elapsed:0,duration:blocked?.19:this.duration,intentId:intent.id,from:this.remaining,end,sourceEdge:u,committed:false,separated:false,blocked,cutId:this.sessionId+':'+(++this.serial)};
    this.phase='BUSY';this.events.push({type:'begin',cutId:this.animation.cutId});this.trace('begin',{intentId:intent.id,pieceId:this.active.pieceId,cutId:this.animation.cutId});return true;
  }
  cancelQueue(reason){for(const q of this.intentQueue||[])this.trace('cancelled',{intentId:q.id,reason});this.intentQueue=[];this.queued=null;}
  clearIntent(){this.cancelQueue('interrupted');this.pendingWidth=null;this.explicitPosition=false;this.lastKnifeAt=-Infinity;this.cancel();if(this.animation&&(!this.animation.committed||this.animation.blocked)){this.animation=null;this.phase=this.firstCompleted?'PASS_DONE':this.remaining?'READY':'DRAINING';}this.preview=this.defaultKnifePosition;}
  interrupt(){this.clearIntent();this.paused=true;}
  swapPiece(id){
    const piece=this.allPieces.find(p=>p.pieceId===id);if(!this.canReslice(piece)||!this.selectPiece(id))return false;this.pass++;this.events.push({type:'pieceSwap',piece});return true;
  }
  reindex(){this.slices.forEach((p,i)=>p.index=i);}
  startPrep(){
    if(this.animation?.blocked)this.animation=null;
    if(!this.core||this.core.stored||this.prep||this.animation)return false;
    if(this.active?.coreIdIfAny!==this.core.id){const b=this.boardPieces.find(p=>p.coreIdIfAny===this.core.id);if(b)this.selectPiece(b.pieceId);else{const p=this.slices.find(p=>p.coreIdIfAny===this.core.id);if(!p||!this.swapPiece(p.pieceId))return false;}}
    this.clearIntent();this.bowlVisible=true;this.prep={id:this.sessionId+':prep',stage:'cut_around',progress:0,elapsed:0,piece:this.active};this.phase='PREPPING';
    this.events.push({type:'prepStart'});return true;
  }
  advancePrep(delta){
    const p=this.prep;if(!p||this.paused||!['cut_around','extract'].includes(p.stage))return false;
    p.progress=clamp(p.progress+Math.max(0,delta),0,1);this.events.push({type:'prepProgress',stage:p.stage,progress:p.progress});
    if(p.progress>=1){p.elapsed=0;if(p.stage==='cut_around'){p.stage='open';this.events.push({type:'prepOpen'});}else{p.stage='store';this.core.state='released';this.events.push({type:'pitReleased'});}}
    return true;
  }
  finishPrep(){
    const p=this.prep,old=p.piece,[lo,hi]=old.sourceInterval;this.core.bowlMass=this.coreMassBetween(lo,hi)*old.massFraction;this.retired.push(old.pieceId);
    const left=this.makePiece(lo,hi,old.pieceId,old.massFraction/2,'half_pitted'),right=this.makePiece(lo,hi,old.pieceId,old.massFraction/2,'half_pitted');
    left.halfIndex=0;right.halfIndex=1;left.coreIdIfAny=right.coreIdIfAny=null;left.coreState=right.coreState='removed';left.location='active';right.settled=true;right.age=1;
    left.subject=right.subject=old.subject;left.processed=right.processed=false;
    if(p.halfAnchors?.length===2){left.boardAnchor={...p.halfAnchors[0]};right.boardAnchor={...p.halfAnchors[1]};}
    else if(old.boardAnchor){const a=old.boardAnchor,L=(this.food.displayLength||old.physicalScale)*a.scale,offset=(hi-lo)*L/2+14;left.boardAnchor={...a,origin:a.origin-offset};right.boardAnchor={...a,origin:a.origin+offset};}
    this.replaceBoard(old,[left,right]);right.location='board';this.active=left;this.reindex();this.prep=null;this.phase='READY';this.preview=this.constrain(this.remaining-this.lastCutWidth);this.events.push({type:'prepComplete'});
  }
  update(dt){
    if(this.paused)return;this.clock+=dt;
    for(const p of this.slices){p.age+=dt;if(!p.settled&&p.age>=p.settleDuration){p.settled=true;this.events.push({type:'settle',slice:p,cutId:p.cutId});}}

    if(this.prep){const p=this.prep;if(['open','store'].includes(p.stage)){p.elapsed+=dt;if(p.stage==='open'&&p.elapsed>=.55){p.stage='extract';p.progress=0;p.elapsed=0;this.core.state='exposed';this.events.push({type:'prepExtract'});}else if(p.stage==='store'&&p.elapsed>=.75){this.core.state='stored';this.core.stored=true;this.events.push({type:'pitStored'});this.finishPrep();}}return;}
    if(this.phase==='PASS_DONE')this.completedAge+=dt;
    const a=this.animation;
    if(a){a.elapsed+=dt;
      if(!a.committed&&a.elapsed>=.09){
        a.committed=true;
        if(a.blocked){this.lastAttemptBlocked=true;this.cancelQueue('pit-blocked');this.core.blockedHits=(this.core.blockedHits||0)+1;const first=this.core.blockedHits===3;if(first)this.core.prompted=true;this.events.push({type:'blockedByPit',cutId:a.cutId,intentId:a.intentId,blockedHits:this.core.blockedHits,first,coreId:this.core.id});}
        else{
          this.lastAttemptBlocked=false;const old=this.active,[lo,hi]=old.sourceInterval,edge=lo+a.end;
          this.retired.push(old.pieceId);const piece=this.makePiece(edge,hi,old.pieceId,old.massFraction,old.tissueMaskState);
          piece.boardAnchor=old.boardAnchor?{...old.boardAnchor}:undefined;
          Object.assign(piece,{parentWasSubject:!!old.subject,cutId:a.cutId,position:(edge+hi)/2,halfIndex:old.halfIndex,settleDuration:.48+(this.food.family==='sticky'?.12:0)});
          this.active=a.end>0?this.makePiece(lo,edge,old.pieceId,old.massFraction,old.tissueMaskState):null;
          if(this.active){this.active.boardAnchor=old.boardAnchor?{...old.boardAnchor}:undefined;this.active.location='active';this.active.halfIndex=old.halfIndex;this.active.subject=old.subject;this.active.processed=old.processed;this.active.targetLineageId=old.targetLineageId;}
          this.replaceBoard(old,this.active?[this.active]:[]);
          this.intentQueue=this.intentQueue.filter(q=>{if(q.pieceId!==old.pieceId)return true;if(this.active&&(q.sourceX===null||q.sourceX<edge)){q.pieceId=this.active.pieceId;return true;}this.trace('cancelled',{intentId:q.id,reason:'target-cut-away'});return false;});this.queued=this.intentQueue[0]||null;
          this.trace('committed',{intentId:a.intentId,cutId:a.cutId,pieceId:old.pieceId});
          const actualWidth=a.from-a.end,[rlo,rhi]=this.rules.requiredInterval||[0,1],requiredSpan=rhi-rlo;
          const normalWidth=a.normalWidth??actualWidth;if(normalWidth<=Math.min(this.defaultStep*3,requiredSpan*.25)+1e-8)this.lastCutWidth=normalWidth;
          if(this.active?.subject&&!this.active.processed&&Math.max(0,Math.min(edge,rhi)-Math.max(lo,rlo))<=this.rules.remnantThreshold*requiredSpan+1e-8){this.active.processed=true;this.cancelQueue('subject-processed');}
          a.slice=piece;this.slices.push(piece);this.reindex();this.cutCount++;
          this.events.push({type:'contact',slice:piece,cutId:a.cutId});if(this.remaining===0)this.queued=null;
        }
      }
      if(a.committed&&!a.blocked&&!a.boardContact&&a.elapsed>=.12){a.boardContact=true;this.events.push({type:'board_contact',slice:a.slice,cutId:a.cutId});}
      if(a.committed&&!a.blocked&&!a.separated&&a.elapsed>=.135){a.separated=true;this.events.push({type:'separate',slice:a.slice,cutId:a.cutId});}
      if(a.elapsed>=a.duration){this.animation=null;const target=(!this.active||this.active.processed||(!this.active.subject&&!this.canReslice(this.active)))?(this.pendingSubjects[0]||this.originalSubject):null;if(target&&target!==this.active){if(this.active)this.active.location='board';this.active=target;target.location='active';this.cancelQueue('target-complete');this.events.push({type:'targetRestored',piece:target});}this.phase=this.firstCompleted?'PASS_DONE':this.remaining>0?'READY':'DRAINING';this.preview=a.blocked?a.end:this.constrain(this.remaining-this.lastCutWidth);const intent=this.intentQueue.shift();this.queued=this.intentQueue[0]||null;if(intent&&this.remaining>0&&this.clock-intent.requestedAt<=.55)this.begin(intent);else if(intent)this.trace('cancelled',{intentId:intent.id,reason:'expired'});}
    }
    if(!this.firstCompleted&&this.cutCount>0&&this.pendingSubjects.length===0&&!this.animation&&this.slices.every(p=>p.settled)){this.firstCompleted=true;this.phase='PASS_DONE';this.events.push({type:'complete'});}
  }
  drainEvents(){return this.events.splice(0);}
}
export function nextFood(catalog,previousId,random=Math.random){const p=catalog.filter(f=>f.id!==previousId);return p[Math.floor(random()*p.length)]||catalog[0];}
export class HomeLoop {
 constructor(values=[]){this.elapsed=0;this.step=0;this.offset=0;this.opacity=1;this.values=values;this.cursor=0;this.visible=[];this.changed=[];if(values.length)this.reset(values);}
 reset(values){this.values=[...values];this.cursor=0;this.step=0;this.visible=Array.from({length:24},()=>this.values[this.cursor++%this.values.length]);return this.visible;}
 advance(){const columns=Array.from({length:6},(_,i)=>(this.step*6+i)%8),indices=columns.flatMap(c=>[c,c+8,c+16]);
 const retained=new Set(this.visible.filter((_,i)=>!indices.includes(i)));this.changed=indices;
 for(const i of indices){let candidate;for(let attempts=0;attempts<this.values.length;attempts++){candidate=this.values[this.cursor++%this.values.length];if(!retained.has(candidate))break;}this.visible[i]=candidate;retained.add(candidate);}this.step++;return this.visible;}
 update(dt,paused=false,reduced=false){if(paused)return this.offset;this.elapsed+=dt;while(this.elapsed>=2){this.elapsed-=2;this.advance();}this.opacity=reduced?1:Math.min(1,.5+this.elapsed/1.2);return this.step;}
}
export class FoodBag {
 constructor(ids,saved={},random=Math.random){this.ids=[...new Set(ids)];this.random=random;this.last=saved.last||null;this.queue=[...new Set(saved.queue||[])].filter(id=>this.ids.includes(id));if(saved.catalog?.join('|')!==this.ids.join('|'))this.queue=[];}
 refill(avoid){this.queue=[...this.ids];for(let i=this.queue.length-1;i>0;i--){const j=Math.floor(this.random()*(i+1));[this.queue[i],this.queue[j]]=[this.queue[j],this.queue[i]];}this.avoid(avoid||this.last);}
 avoid(id){if(this.queue.at(-1)!==id)return;const i=this.queue.findIndex(x=>x!==id);if(i>=0)[this.queue[i],this.queue[this.queue.length-1]]=[this.queue.at(-1),this.queue[i]];}
 next(current){if(!this.queue.length)this.refill(current||this.last);this.avoid(current||this.last);if(this.queue.length===1&&this.queue[0]===current)this.refill(current);this.last=this.queue.pop();return this.last;}
 snapshot(){return {queue:[...this.queue],last:this.last,catalog:this.ids};}
}
export class ShuffleBag {
  constructor(values,saved={},random=Math.random){this.values=values;this.random=random;this.queue=(saved.queue||[]).filter(i=>Number.isInteger(i)&&i>=0&&i<values.length);this.last=saved.last??-1;}
  next(){
    if(!this.queue.length){this.queue=this.values.map((_,i)=>i);for(let i=this.queue.length-1;i>0;i--){const j=Math.floor(this.random()*(i+1));[this.queue[i],this.queue[j]]=[this.queue[j],this.queue[i]];}if(this.queue.at(-1)===this.last&&this.queue.length>1)[this.queue[0],this.queue[this.queue.length-1]]=[this.queue.at(-1),this.queue[0]];}
    this.last=this.queue.pop();return this.values[this.last];
  }
  snapshot(){return {queue:[...this.queue],last:this.last};}
}
