import {CutEngine,HomeLoop,FoodBag,ShuffleBag} from './engine.js';
import {textureCacheStats} from './volume.js';
import {Scene,loadImage,assetURL,imageQueue,imageMeasurements} from './renderer.js';
import {AudioManager} from './audio.js';
import {FullscreenController,pointerMatrix,logicalPointer} from './fullscreen.js';
import {Tutorials,PitHelp} from './tutorials.js';
import {HomeDemo,clothVisibility} from './home-demo.js';
import {sectionForPiece,crossSectionAt,sectionCacheStats} from './sections.js';

const $=id=>document.getElementById(id);
const query=new URLSearchParams(globalThis.location?.search||window.location?.search||'');
const demo=/^(home_[ABC]|board_[AB])$/.test(query.get('demo')||'')?query.get('demo'):null;
let homeDemo=null,homeWarmToken=0,pitHelp=new PitHelp(),pitLoading=0,pauseCopy=null,pauseIndex=0;let s4copy={};
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const defaults={foodId:'cucumber',boardId:'board_short_handle_wood',knifeId:'knife_navy_chef',clothId:'cloth_blue_gingham',mode:'random',musicEnabled:true,musicVolume:25,sfxEnabled:true,sfxVolume:80};
let prefs={...defaults};
try {prefs={...defaults,...JSON.parse(localStorage.getItem('slow-slicing-preferences')||'{}')};}catch{}
for(const k of ['musicVolume','sfxVolume']) prefs[k]=Math.max(0,Math.min(100,Number(prefs[k])||0));
for(const k of ['musicEnabled','sfxEnabled']) prefs[k]=typeof prefs[k]==='boolean'?prefs[k]:true;
const save=()=>{try{localStorage.setItem('slow-slicing-preferences',JSON.stringify(prefs));}catch{}};
let toastTimer,hintTimer,pitVisible=0,pitFeedbackRemaining=0;
const normalTip='点哪儿切哪儿；拖刀选位置，点刀再切';const tutorials=new Tutorials();let operation=0,previewRequest=0,foodBag=null,gestureSerial=0,roundLoading=false,changeFromCut=false,changeOrigin=null;
function randomFood(){const id=foodBag.next(prefs.foodId);try{localStorage.setItem('slice-food-bag-s3',JSON.stringify(foodBag.snapshot()));}catch{}return id;}
function loading(text,cancel){$('load-status').hidden=!text;$('load-status').textContent=text||'';if(cancel){const b=document.createElement('button');b.textContent='取消';b.onclick=cancel;$('load-status').append(b);}}
function guidance(text){$('gesture-tip').textContent=text;$('gesture-tip').classList.remove('used');}
function learnedReslice(){tutorials.learn('reslice_inplace_v1');}
function toast(text){$('toast').textContent=text;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,4000);}
const audio=new AudioManager(prefs,()=>toast('声音暂未加载好，可在声音设置中点“重新加载”。'));
const prepScene=new Scene($('preview-canvas'),reduced),gameScene=new Scene($('game-canvas'),reduced);
let catalog=[],screen='home',engine=null,overlay=null,pointer=null,resultShown=false,filter='全部',previousFocus=null;
const homeLoop=new HomeLoop();
let boardOptions=[['board_short_handle_wood','短柄木板'],['board_pale_oval','浅木椭圆']];
let knifeOptions=[['knife_navy_chef','厨师刀'],['knife_wood_cleaver','中式菜刀']];
let clothOptions=[['cloth_blue_gingham','晴空蓝格'],['cloth_lilac_gingham','淡紫细格'],['cloth_neutral_solid','素色织纹']];
let kitchen={},copyBags={},copyState={};
try{copyState=JSON.parse(localStorage.getItem('slice-copy-bags')||'{}');}catch{}
const fullscreen=new FullscreenController(toast,()=>{clearPointer();});
function drawCopy(id,pool){const bag=copyBags[pool];if(!bag)return;const item=bag.next();$(id).textContent=item.en||item.text;copyState[pool]=bag.snapshot();try{localStorage.setItem('slice-copy-bags',JSON.stringify(copyState));}catch{}}
const foodById=id=>catalog.find(f=>f.id===id)||catalog[0];
function currentConfig(){return {foodId:prefs.foodId,boardId:prefs.boardId,knifeId:prefs.knifeId,clothId:prefs.clothId,mode:prefs.mode};}
function backdrop(element,id){element.style.backgroundImage='url("'+assetURL('assets/kitchen/'+id+'.webp')+'")';const cloth=kitchen.cloths?.find(c=>c.id===id);element.style.backgroundSize=(cloth?.repeatSize||410)+'px '+Math.round((cloth?.repeatSize||410)*(cloth?.repeatAspect||1))+'px';}
function screenTo(name) {
  operation++;pitLoading=0;gameScene.token++;prepScene.token++;previewRequest++;roundLoading=false;loading(null);if(name==='prep')drawCopy('prep-caption','chinese_flavor');
  if(name==='home'){drawCopy('home-slice','home_english');if(homeDemo&&!homeDemo.ready)void warmHomeDemo();}else{homeWarmToken++;imageQueue.cancelPrefetch(1);}
  screen=name;if(name!=='cutting'){$('pass-result').hidden=true;$('pit-panel').hidden=true;}
  for(const s of ['home','prep','cutting']) $(s).hidden=s!==name;
  clearPointer();
}
function clearPointer(){gameScene.dragPiece=null;if(pointer?.kind==='knife'&&pointer.drag){gameScene.freeKnife=pointer.initialFreeKnife;gameScene.knifeX=pointer.initialKnifeX;}audio.stopEvent?.('cut-around');const id=pointer?.id;pointer=null;if(id!==undefined&&$('game-canvas').hasPointerCapture?.(id))$('game-canvas').releasePointerCapture(id);engine?.clearIntent();}
function showModal(html,kind,wide=false) {
  if($('modal').hidden)previousFocus=document.activeElement;
  clearPointer();overlay=kind;
  $('modal-card').className='modal-card'+(wide?' food-picker':'');
  $('modal-card').innerHTML=html;$('modal').hidden=false;$('app').inert=true;document.body.style.overflow='hidden';
  $('modal-card').focus();
}
function closeModal() {
  if(roundLoading){operation++;gameScene.token++;roundLoading=false;loading(null);}
  $('modal').hidden=true;overlay=null;$('app').inert=false;document.body.style.overflow='';
  if(previousFocus?.isConnected)previousFocus.focus({preventScroll:true});
}
function modalHead(title){return '<div class="modal-head"><h2 id="modal-title">'+title+'</h2><button class="close-button" id="modal-close" aria-label="关闭">×</button></div>';}

function soundSettings(returnTo=overlay==='pause'?'pause':null) {
  const wasPaused=engine?.paused||false;
  if(screen==='cutting'&&engine){engine.interrupt();audio.stopEffects();}
  const part=(kind,label)=>'<div class="sound-block"><div class="sound-line"><h3>'+label+'</h3><button id="'+kind+'-toggle" class="toggle" aria-pressed="'+prefs[kind+'Enabled']+'">'+(prefs[kind+'Enabled']?'已开启 ✓':'已关闭')+'</button></div><label class="range-line"><span class="sr-label" hidden>'+label+'音量</span><input id="'+kind+'-volume" aria-label="'+label+'音量" type="range" min="0" max="100" step="1" value="'+prefs[kind+'Volume']+'"><output id="'+kind+'-value">'+prefs[kind+'Volume']+'%</output></label></div>';
  showModal(modalHead('声音，刚刚好')+part('music','背景音乐')+part('sfx','切割音效')+'<p class="sound-help">音乐轻一点，把咔嚓留给食材。</p><button id="sound-done" class="primary-button">调好了</button>'+(audio.failed?'<button id="audio-retry" class="quiet-button">重新加载声音</button>':''),'sound');
  const done=()=>{if(returnTo==='pause'){showPause('resume');}else{closeModal();if(engine)engine.paused=wasPaused;}};
  $('modal-close').onclick=done;$('sound-done').onclick=done;
  for(const kind of ['music','sfx']) {
    $(kind+'-toggle').onclick=()=>{
      prefs[kind+'Enabled']=!prefs[kind+'Enabled'];
      $(kind+'-toggle').setAttribute('aria-pressed',prefs[kind+'Enabled']);
      $(kind+'-toggle').textContent=prefs[kind+'Enabled']?'已开启 ✓':'已关闭';
      save();audio.apply();void audio.unlock();
    };
    $(kind+'-volume').oninput=e=>{prefs[kind+'Volume']=+e.target.value;$(kind+'-value').value=prefs[kind+'Volume']+'%';save();audio.apply();};
  }
  if($('audio-retry'))$('audio-retry').onclick=async()=>{const ok=await audio.retryCurrent(engine?.food.id||prefs.foodId);if(ok){toast('声音已准备好。');soundSettings(returnTo);}};
}
for(const b of document.querySelectorAll('.sound-open'))b.onclick=()=>soundSettings();

function showPause(reason='manual') {
  if(!engine)return;
  clearPointer();engine.interrupt();audio.stopEffects();
  const lines=s4copy.pause?.items?.map(x=>x.text)||['休息一下，也很好','伸个懒腰吧','不必一口气切完','准备好了，我们再开始'];
  if(reason!=='resume'||!pauseCopy)pauseCopy=reason==='background'?lines[0]:lines[pauseIndex++%4];
  showModal(modalHead('先停一小会儿')+'<p class="result-description">'+pauseCopy+'</p><div class="modal-actions"><button id="resume" class="primary-button">继续切菜</button><button id="pause-sound" class="secondary-button">声音设置</button><button id="pause-restart" class="secondary-button">重切这份</button><button id="pause-food" class="secondary-button">换种食材</button><button id="pause-prep" class="secondary-button">结束这份，换个搭配</button><button id="pause-home" class="quiet-button">回首页</button></div>','pause');
  const resume=()=>{closeModal();engine.paused=false;void audio.resume();};
  $('resume').onclick=resume;$('modal-close').onclick=resume;
  $('pause-sound').onclick=()=>soundSettings('pause');$('pause-restart').onclick=()=>void startRound(engine.config);
  $('modal-card').classList.add('pause-card');$('pause-food').onclick=showChangeFood;
  $('pause-prep').onclick=()=>confirmExit('prep');
  $('pause-home').onclick=()=>confirmExit('home');
}
function confirmExit(destination) {
  showModal(modalHead('这份先切到这里？')+'<p class="result-description">离开后，这一份未切完的食材会收起。</p><div class="modal-actions"><button id="keep-cutting" class="primary-button">继续切这份</button><button id="leave-round" class="secondary-button">收起，'+(destination==='home'?'回首页':'换个搭配')+'</button></div>','confirm');
  $('keep-cutting').onclick=()=>showPause('resume');$('modal-close').onclick=()=>showPause('resume');
  $('leave-round').onclick=()=>{closeModal();engine=null;audio.stopEffects();if(destination==='prep')void enterPrep();else screenTo('home');};
}
function showResult() {
  resultShown=true;clearPointer();engine.completionClosed=false;
  $('pass-result').hidden=false;
  $('pass-result').innerHTML='<span>切好了，接下来呢？</span><button id="again">再切一次</button><button id="next">换种食材</button><button id="new-combination">换搭配</button><button id="result-home">回首页</button><button id="result-close" aria-label="关闭完成操作条">×</button>';
  $('result-close').onclick=()=>{engine.completionClosed=true;$('pass-result').hidden=true;};$('again').onclick=()=>void startRound(engine.config);
  $('next').onclick=showChangeFood;
  $('new-combination').onclick=()=>void enterPrep();
  $('result-home').onclick=()=>{engine=null;screenTo('home');};
}
function renderPitHelp(){
 const allowed=screen==='cutting'&&engine?.core&&!engine.core.stored&&!engine.prep;
 $('pit-panel').hidden=!allowed||pitHelp.state!=='offer';$('pit-help').hidden=!allowed||pitHelp.state!=='entry';
 if(allowed&&pitHelp.state==='offer'&&!$('pit-accept')){
  $('pit-panel').innerHTML='<span class="pit-prompt">'+s4copy.fixed.pit_prompt+'</span><button id="pit-accept">'+s4copy.fixed.pit_accept+'</button><button id="pit-decline">'+s4copy.fixed.pit_decline+'</button>';
  $('pit-accept').onclick=startPitHelp;$('pit-decline').onclick=()=>{if(pitHelp.acknowledge(true)){tutorials.offer('pit_later',s4copy.fixed.pit_decline_hint,3);guidance(s4copy.fixed.pit_decline_hint);}tutorials.learn('pit');renderPitHelp();};
 }
}
async function startPitHelp(){
 if(!engine?.core||!['offer','entry'].includes(pitHelp.state))return;
 const current=engine,token=operation,request=++pitLoading;clearPointer();
 const cancel=()=>{pitLoading=0;loading(null);renderPitHelp();};
 try{loading('正在准备取核工具…',cancel);await gameScene.ensurePrep();if(current!==engine||token!==operation||request!==pitLoading)return;
  if(!engine.startPrep())return;pitHelp.acknowledge();tutorials.learn('pit');renderPitHelp();$('pass-result').hidden=true;audio.stopEffects();guidance(s4copy.step_defaults[engine.food.id+'_around']);
 }catch{toast('取核工具未加载，点处理果核可重试。');renderPitHelp();}finally{if(request===pitLoading){pitLoading=0;loading(null);}}
}
$('pit-help').onclick=startPitHelp;

function renderOptions(targetId,list,key,type='') {
  const target=$(targetId);target.replaceChildren();
  for(const [id,label] of list) {
    const button=document.createElement('button');button.className='option '+type+'-option';button.setAttribute('aria-pressed',prefs[key]===id);
    if(type==='cloth')button.innerHTML='<span class="swatch" style="background-image:url('+assetURL(kitchen.cloths?.find(c=>c.id===id)?.thumb||'assets/kitchen/'+id+'.webp')+')"></span><span>'+label+'</span>';
    else button.innerHTML='<img src="'+assetURL('assets/kitchen/'+id+'.webp')+'" alt=""><span>'+label+'</span>';
    button.onclick=()=>{if(screen!=='prep'||overlay)return;prefs[key]=id;save();renderPrepOptions();void refreshPreview();};
    target.append(button);
  }
}
function renderPrepOptions(){
  renderOptions('board-options',boardOptions,'boardId','board');
  renderOptions('knife-options',knifeOptions,'knifeId','knife');
  renderOptions('cloth-options',clothOptions,'clothId','cloth');
}
async function refreshPreview() {
  const request=++previewRequest,food=foodById(prefs.foodId),config=currentConfig();prefs.foodId=food.id;
  $('prep-note').textContent=prefs.mode==='random'?'或许，你想切这个？':'这次切什么？';
  $('chosen-name').textContent=food.name;$('chosen-text').textContent=food.description;
  $('random-mode').setAttribute('aria-pressed',prefs.mode==='random');$('choose-mode').setAttribute('aria-pressed',prefs.mode==='choose');
  $('change-food').textContent=prefs.mode==='random'?'↻':'＋';
  $('change-food').setAttribute('aria-label',prefs.mode==='random'?'随机换一个食物':'挑一种食物');
  backdrop($('prep-stage'),prefs.clothId);$('begin').disabled=true;
  try {await prepScene.set(food,config,null,kitchen);if(request!==previewRequest||screen!=='prep')return;void audio.ensureFood(food.id);$('begin').disabled=false;}
  catch(error){if(request!==previewRequest)return;toast('素材加载失败，可重新点选重试。');$('begin').disabled=true;}
}
async function enterPrep() {engine=null;screenTo('prep');renderPrepOptions();save();await refreshPreview();}
async function selectFood(id) {if(changeFromCut){await startRound({...engine.config,foodId:id});return;}if(screen!=='prep')return;prefs.foodId=id;save();closeModal();await refreshPreview();}
function showFoodPicker() {
  if(screen!=='prep'&&!changeFromCut)return;
  const filters=['全部','蔬菜','水果','肉蛋海鲜','豆乳制品','面点零食'];
  showModal(modalHead('今天切什么？')+'<div class="filter-row">'+filters.map(f=>'<button data-filter="'+f+'" aria-pressed="'+(filter===f)+'">'+f+'</button>').join('')+'</div><div id="food-grid" class="food-grid"></div>','picker',true);
  const grid=$('food-grid');
  for(const food of catalog.filter(f=>filter==='全部'||f.category===filter)){
    const b=document.createElement('button');b.className='food-tile';b.setAttribute('aria-pressed',food.id===prefs.foodId);
    b.innerHTML='<img src="'+assetURL(food.pickerThumb||food.whole)+'" alt=""><span>'+food.name+'</span>';b.onclick=()=>void selectFood(food.id);grid.append(b);
  }
  $('modal-close').onclick=()=>{closeModal();if(changeFromCut)cancelFoodChange();};
  for(const b of document.querySelectorAll('[data-filter]'))b.onclick=()=>{filter=b.dataset.filter;showFoodPicker();};
}
function cancelFoodChange(){closeModal();changeFromCut=false;if(changeOrigin==='pause')showPause('resume');else if(engine){engine.paused=false;if(changeOrigin==='result')$('pass-result').hidden=engine.completionClosed;}}
function showChangeFood(){
 if(!engine)return;changeOrigin=overlay==='pause'?'pause':engine.firstCompleted?'result':'cutting';engine.interrupt();audio.stopEffects();changeFromCut=true;
 showModal(modalHead('换种食材')+'<div class="modal-actions"><button id="food-choose" class="primary-button">自己挑</button><button id="food-random" class="secondary-button">随机来一个</button><button id="food-cancel" class="quiet-button">继续切这份</button></div>','change-food');
 $('food-choose').onclick=showFoodPicker;$('food-random').onclick=()=>void startRound({...engine.config,foodId:randomFood()});
 $('food-cancel').textContent=changeOrigin==='pause'?'返回暂停':'继续这份';$('food-cancel').onclick=cancelFoodChange;$('modal-close').onclick=cancelFoodChange;
}
async function startRound(config=currentConfig()) {
 if(!catalog.length)return;const token=++operation,oldEngine=engine,oldPaused=engine?.paused;
 roundLoading=true;if(oldEngine)oldEngine.interrupt();clearPointer();const food=foodById(config.foodId),candidate=new CutEngine(food,{...config,boardLayoutVariant:demo?.startsWith('board_')?demo.slice(-1):'B'});imageQueue.cancelPrefetch(1);
 const cancel=()=>{operation++;gameScene.token++;roundLoading=false;loading(null);if(oldEngine)oldEngine.paused=oldPaused;};
 loading('正在准备'+food.name+'…',cancel);void audio.unlock();
 try{
  await gameScene.set(food,candidate.config,candidate,kitchen);if(token!==operation)return;
  roundLoading=false;loading(null);closeModal();engine=candidate;resultShown=false;changeFromCut=false;changeOrigin=null;
  screen='cutting';for(const name of ['home','prep','cutting'])$(name).hidden=name!==screen;
  $('pass-result').hidden=true;$('pit-panel').hidden=true;$('cut-food-name').textContent=food.name;$('cut-material').textContent=food.description;
  prefs.foodId=food.id;save();drawCopy('cut-caption','cutting_flavor');audio.resetRound();
  pitFeedbackRemaining=0;pitHelp=new PitHelp(!!tutorials.seen.pit);$('pit-panel').replaceChildren();renderPitHelp();pauseCopy=null;tutorials.reset();tutorials.offer('normal',normalTip,3);guidance(tutorials.seen.normal?'':normalTip);
  backdrop($('game-stage'),config.clothId);gameScene.resize();$('game-canvas').focus({preventScroll:true});
  void audio.ensureFood(food.id); // Sound never gates visual readiness or input.
 }catch(error){if(token!==operation)return;roundLoading=false;loading(null);if(oldEngine)oldEngine.paused=oldPaused;toast('这份素材未加载，原来的局面已保留，可重新选择重试。');}
}
function canBoard(){return screen==='cutting'&&engine&&!engine.paused&&!overlay&&!roundLoading&&!pitLoading&&gameScene.ready;}
function canInput(){return !engine?.prep&&canBoard()&&engine.remaining>0;}
const canvas=$('game-canvas');
canvas.addEventListener('pointerdown',event=>{
  if(event.button!==0||!event.isPrimary||!canBoard()||pointer)return;
  const p=gameScene.point(event);
  if(engine.prep){
    if(!['cut_around','extract'].includes(engine.prep.stage))return;
    const extract=engine.prep.stage==='extract';
    if(extract&&!gameScene.prepHit(p))return;
    event.preventDefault();pointer={id:event.pointerId,kind:'prep',lastX:event.clientX,lastY:event.clientY,matrix:pointerMatrix(canvas)};canvas.setPointerCapture(event.pointerId);return;
  }
  const knife=gameScene.knifeHit(p),hit=knife?null:gameScene.solidHit(p);
  if(!knife&&!hit)return;if(hit&&(!engine.canMove(hit.piece)||engine.animation))return;
  event.preventDefault();pointer={id:event.pointerId,kind:knife?'knife':'food',sessionId:engine.sessionId,targetLineageId:(hit?.piece||engine.active)?.targetLineageId,startX:event.clientX,startY:event.clientY,drag:false,anchor:engine.preview,initialKnifeX:gameScene.knifeX,initialKnifeY:gameScene.freeKnife?.y??gameScene.centerY,initialFreeKnife:gameScene.freeKnife?{...gameScene.freeKnife}:null,matrix:pointerMatrix(canvas),startPoint:p,hit,offset:hit?{x:hit.slot.x-p.x,y:hit.slot.y-p.y}:{x:0,y:0},intentId:engine.sessionId+':pointer:'+event.pointerId+':'+(++gestureSerial)};
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener('pointermove',event=>{
  if(!pointer){if(canBoard())canvas.style.cursor=gameScene.pieceHit(gameScene.point(event))?'grab':'crosshair';return;}if(pointer.id!==event.pointerId||!canBoard())return;
  if(pointer.kind==='prep'){const d=Math.hypot(event.clientX-pointer.lastX,event.clientY-pointer.lastY);pointer.lastX=event.clientX;pointer.lastY=event.clientY;engine.advancePrep(d/(Math.max(.3,gameScene.scale)*(engine.prep?.stage==='extract'?180:410)));return;}
  if(Math.hypot(event.clientX-pointer.startX,event.clientY-pointer.startY)>=6)pointer.drag=true;
  if(!pointer.drag)return;const q=logicalPointer(canvas,event.clientX,event.clientY,pointer.matrix);
  if(pointer.kind==='food'){if(engine.animation)return;canvas.style.cursor='grabbing';gameScene.dragPiece=pointer.hit.piece;gameScene.dragPoint={x:q.x+pointer.offset.x,y:q.y+pointer.offset.y};gameScene.dirty=true;return;}
  if(pointer.kind==='knife'&&!engine.animation){const point={x:pointer.initialKnifeX+q.x-pointer.startPoint.x,y:pointer.initialKnifeY+q.y-pointer.startPoint.y};if(gameScene.presentationTarget(point)){engine.cancelQueue('knife-drag');gameScene.freeKnife={...point,targetId:null};gameScene.knifeX=point.x;gameScene.dirty=true;}}
});
canvas.addEventListener('pointerup',event=>{
  if(!pointer||pointer.id!==event.pointerId)return;const gesture=pointer,p=logicalPointer(canvas,event.clientX,event.clientY,pointer.matrix);pointer=null;canvas.style.cursor='crosshair';gameScene.dirty=true;
  if(canvas.hasPointerCapture(event.pointerId))canvas.releasePointerCapture(event.pointerId);
  if(gesture.kind==='prep'){audio.stopEvent('cut-around');return;}
  if(!canBoard())return;
  if(gesture.drag){
    if(gesture.kind==='food'){gameScene.dragPiece=null;const piece=gesture.hit.piece,wasTarget=piece===engine.active,freeBefore=gameScene.freeKnife?{...gameScene.freeKnife}:null,knifeBefore={x:gameScene.knifeX,y:gameScene.freeKnife?.y??gameScene.centerY,targetId:null},drop=gameScene.findDrop(piece,{x:p.x+gesture.offset.x,y:p.y+gesture.offset.y},false,true);
      if(drop&&engine.movePiece(piece.pieceId,drop)){tutorials.learn('move_slice_v1');if(piece.subject){gameScene.freeKnife=null;gameScene.layout();}else gameScene.freeKnife=wasTarget?knifeBefore:freeBefore;gameScene.dirty=true;}else toast('这里放不下这块食物，换个空位置试试。');}
    if(gesture.kind==='knife'&&gameScene.freeKnife)gameScene.positionAt(gameScene.freeKnife);return;
  }
  if(Math.hypot(event.clientX-gesture.startX,event.clientY-gesture.startY)>10)return;
  let success=false;
  if(gesture.kind==='knife'){if(!gameScene.freeKnife||gameScene.freeKnife.targetId===engine.active?.pieceId)success=engine.request('knife',undefined,{intentId:gesture.intentId,sessionId:gesture.sessionId,targetLineageId:gesture.targetLineageId});}
  else if(gesture.hit){const hit=gesture.hit;if((hit.piece.subject||engine.canReslice(hit.piece))&&gameScene.selectHit(hit)){success=engine.request('food',hit.local,{intentId:gesture.intentId,sessionId:gesture.sessionId,targetLineageId:gesture.targetLineageId});}}
  if(success)gameScene.dirty=true;
});
canvas.addEventListener('pointercancel',event=>{if(pointer?.id===event.pointerId){if(pointer?.kind==='knife'&&pointer.drag){engine.pendingWidth=null;engine.preview=engine.constrain(engine.remaining-engine.lastCutWidth);gameScene.knifeX=pointer.initialKnifeX;gameScene.freeKnife=pointer.initialFreeKnife;}clearPointer();}});
canvas.addEventListener('lostpointercapture',()=>{if(pointer)clearPointer();});
document.addEventListener('keydown',event=>{
  if(event.code==='Escape'){
    if(overlay){if($('modal-close'))$('modal-close').click();else if(overlay==='result')return;}
    else if(screen==='cutting')showPause();
  }
  if(event.code==='Space'&&!event.repeat&&canInput()&&(event.target===canvas||event.target===document.body)){
    event.preventDefault();if((!gameScene.freeKnife||gameScene.freeKnife.targetId===engine.active?.pieceId)&&engine.request('knife'))gameScene.dirty=true;
  }
  if(event.key==='Tab'&&overlay) {
    const focusable=[...$('modal-card').querySelectorAll('button:not([disabled]),input:not([disabled])')];
    if(!focusable.length)return;
    const first=focusable[0],last=focusable.at(-1);
    if(event.shiftKey&&(document.activeElement===first||document.activeElement===$('modal-card'))){event.preventDefault();last.focus();}
    else if(!event.shiftKey&&(document.activeElement===last||document.activeElement===$('modal-card'))){event.preventDefault();first.focus();}
  }
});
$('modal').addEventListener('pointerdown',e=>e.stopPropagation());
$('pause').onclick=()=>showPause();
$('prep-home').onclick=()=>screenTo('home');
$('start').onclick=()=>{if(!catalog.length)return;void fullscreen.enter(true);void audio.unlock();void enterPrep();};
$('random-mode').onclick=()=>{if(screen!=='prep')return;prefs.mode='random';save();void refreshPreview();};
$('choose-mode').onclick=()=>{if(screen!=='prep')return;prefs.mode='choose';save();void refreshPreview();showFoodPicker();};
$('change-food').onclick=()=>{if(prefs.mode==='choose')showFoodPicker();else{prefs.foodId=randomFood();save();void refreshPreview();}};
$('begin').onclick=()=>{if(screen==='prep'&&!overlay&&!$('begin').disabled)void startRound();};
for(const b of document.querySelectorAll('[data-fullscreen]'))b.onclick=()=>void fullscreen.toggle();
$('portrait-exit').onclick=()=>{if(fullscreen.active)void document.exitFullscreen?.();};
$('board-page').onclick=()=>{if(!canBoard())return;const pages=gameScene.pages();gameScene.boardPage=pages[(pages.indexOf(gameScene.boardPage)+1)%pages.length];const piece=engine.boardPieces.find(p=>(p.boardAnchor?.page||0)===gameScene.boardPage);if(piece)engine.selectPiece(piece.pieceId);gameScene.layout();gameScene.dirty=true;};
$('option-scroll').addEventListener('scroll',()=>{const state=clothVisibility($('option-scroll'),$('cloth-options'));if(state.seenLater){tutorials.learn('cloth_scroll');$('cloth-scroll-hint').hidden=true;}});
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){
    clearPointer();void audio.suspend();
    if(screen==='cutting'&&engine){engine.interrupt();if(!overlay)showPause('background');}
  }else void audio.resume();
});
window.addEventListener('blur',()=>{if(screen==='cutting'&&engine&&!overlay){engine.interrupt();showPause('background');}});
window.addEventListener('resize',()=>{clearPointer();prepScene.resize();gameScene.resize();});
if(typeof ResizeObserver!=='undefined'){const observer=new ResizeObserver(()=>{prepScene.resize();gameScene.resize();});observer.observe($('prep-stage'));observer.observe($('game-stage'));}

function makeRow(ids){const line=document.createElement('div');line.className='food-row';for(const id of ids){const item=document.createElement('div');item.className='food-cell';const im=new Image();im.decoding='async';im.alt='';im.src=assetURL(foodById(id).homeThumb);im.dataset.foodId=id;item.append(im);line.append(item);}return line;}
function buildWall(){
 const buckets=['蔬菜','水果','肉蛋海鲜','豆乳制品','面点零食'].map(c=>catalog.filter(f=>f.category===c)),ids=[];while(buckets.some(b=>b.length)){for(const bucket of buckets)if(bucket.length)ids.push(bucket.shift().id);}homeLoop.reset(ids);
 homeDemo=new HomeDemo(ids,demo?.startsWith('home_')?demo:'home_B');renderWall();if(homeDemo)void warmHomeDemo();
}
function renderWall(){const wall=$('food-wall');wall.replaceChildren();const rows=homeDemo?(homeDemo.variant==='home_C'?Array.from({length:3},(_,r)=>(homeDemo.switched?homeDemo.next:homeDemo.visible).slice(r*8,r*8+8)):homeDemo.strip):Array.from({length:3},(_,r)=>homeLoop.visible.slice(r*8,r*8+8));for(const row of rows)wall.append(makeRow(row));}
async function warmHomeDemo(){const token=++homeWarmToken;try{await Promise.all(homeDemo.upcoming.map(id=>loadImage(foodById(id).homeThumb,1)));if(token===homeWarmToken)homeDemo.ready=true;}catch{if(token===homeWarmToken)setTimeout(()=>void warmHomeDemo(),1500);}}
function setupDemo(){
 if(!demo)return;const panel=document.createElement('nav');panel.id='demo-controls';panel.className='demo-controls';
 const labels={home_A:'首页 A · 整组水平轮播',home_B:'首页 B · 连续传送带',home_C:'首页 C · 整屏同步淡换',board_A:'菜板 A · 原位自然聚拢',board_B:'菜板 B · 轻分区留位'};
 panel.innerHTML='<a href="demos.html">全部Demo</a><span>'+labels[demo]+'</span><button id="demo-reset">重播</button>';
 if(demo.startsWith('board_')){const select=document.createElement('select');select.id='demo-food';select.setAttribute('aria-label','代表食物');for(const id of ['cucumber','carrot','peach','avocado','beef_shank','toast','filled_chocolate','melon']){const op=document.createElement('option');op.value=id;op.textContent=foodById(id).name;select.append(op);}select.value=query.get('food')||'cucumber';select.onchange=()=>void startRound({...currentConfig(),foodId:select.value});panel.append(select);}
 if(demo==='home_B'){const label=document.createElement('label');label.textContent='速度';const input=document.createElement('input');input.type='range';input.min='.5';input.max='1.5';input.step='.1';input.value='1';input.setAttribute('aria-label','播放速度');input.oninput=()=>homeDemo.speed=+input.value;label.append(input);panel.append(label);}
 $('landscape-root').append(panel);$('demo-reset').onclick=()=>{if(demo.startsWith('home_')){homeDemo=new HomeDemo(homeLoop.values,demo);renderWall();void warmHomeDemo();}else void startRound({...currentConfig(),foodId:$('demo-food').value});};
}
let last=0;
function frame(now) {
  const dt=last?Math.min((now-last)/1000,.05):0;last=now;
  if(!document.hidden){
    if(screen==='home'){
      if(homeDemo){const state=homeDemo.update(dt,!!overlay,reduced);if(state.changed)renderWall();for(const row of $('food-wall').children){row.style.transform='translateX('+state.x+'%)';row.style.opacity=state.opacity;}if(state.committed)void warmHomeDemo();}else{const before=homeLoop.step;homeLoop.update(dt,!!overlay,reduced);if(before!==homeLoop.step)renderWall();for(const i of homeLoop.changed){const cell=document.querySelectorAll('.food-cell')[i];if(cell)cell.style.opacity=homeLoop.opacity;}}
    }
    if(screen==='cutting'&&engine&&!engine.paused){
      engine.update(dt);
      for(const event of engine.drainEvents()){
        if(event.type==='begin')gameScene.begin();
        if(event.type==='contact'){gameScene.contact(event.slice);tutorials.learn('normal');if(event.slice.parentWasSubject===false)learnedReslice();}if(event.type==='targetRestored'){gameScene.freeKnife=null;gameScene.layout();}if(event.type==='settle'){tutorials.offer('move_slice_v1','按住切下来的食物，在菜板上换个位置试试',2);if(!engine.firstCompleted&&engine.canReslice(event.slice))tutorials.offer('reslice_inplace_v1','这块还能接着切，想切哪儿就点哪儿',1);}
        if(event.type==='blockedByPit'){audio.playEvent('blocked',event.cutId);pitHelp.blocked(event.intentId);renderPitHelp();}
        if(event.type==='prepProgress'&&event.stage==='cut_around'&&pointer?.kind==='prep')audio.playEvent('cut-around',engine.prep.id+':'+Math.floor(event.progress*10));
        if(event.type==='prepOpen'){audio.stopEvent('cut-around');audio.playEvent('open',engine.sessionId+':open');guidance('轻轻扭开，露出果核。');}
        if(event.type==='prepExtract')guidance(s4copy.step_defaults[engine.food.id+'_extract']);
        if(event.type==='pitReleased'){audio.playEvent('extract',engine.sessionId+':extract');guidance('果核放进小碗里。');}
        if(event.type==='pitStored')audio.playEvent('bowl-drop',engine.sessionId+':stored');
        if(event.type==='prepComplete'){pitHelp.removed();renderPitHelp();guidance('');if(engine.firstCompleted&&!engine.completionClosed)$('pass-result').hidden=false;gameScene.layout(true);gameScene.boardPage=gameScene.boardSlot(engine.active).page;gameScene.dirty=true;}

        if(['contact','separate','board_contact','settle'].includes(event.type)){const section=sectionForPiece(engine.food,event.slice,event.slice.edge);audio.play(engine.food,event.slice.amount,{cutId:event.cutId,position:event.slice.edge,area:section.area,regions:section.regions,stage:event.type,boardId:engine.config.boardId});}
      }
      if(engine.firstCompleted&&engine.completedAge>=.15&&!resultShown&&!overlay)showResult();
      renderPitHelp();
      if(engine.firstCompleted)tutorials.dismiss('reslice_inplace_v1');
      if(!overlay&&pitFeedbackRemaining>0)pitFeedbackRemaining=Math.max(0,pitFeedbackRemaining-dt);
      const tip=tutorials.update(dt,!overlay&&!roundLoading&&!pitLoading,!$('pit-panel').hidden||!$('pass-result').hidden||!!engine.prep||pitFeedbackRemaining>0);
      if(!engine.prep&&$('pit-panel').hidden){if(!$('pass-result').hidden)guidance('');else if(pitFeedbackRemaining>0)guidance('似乎碰到了硬角色，需要帮忙吗？');else if(tip)guidance(tip.text);else guidance('');}
      $('board-page').hidden=true;
      gameScene.update(dt);

    }
  }
  if(screen==='prep'){const visible=!overlay&&!tutorials.seen.cloth_scroll&&clothVisibility($('option-scroll'),$('cloth-options')).needsHint;$('cloth-scroll-hint').hidden=!visible;}
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
async function boot(){
  $('start').disabled=true;
  try{
    const response=await fetch('assets/catalog.json');if(!response.ok)throw Error('catalog');
    catalog=(await response.json()).filter(f=>f.ready);
    if(!catalog.length)throw Error('No foods');
    const [k,copy,imagePaths,rules,contours]=await Promise.all([fetch('assets/kitchen-v4.json').then(r=>r.json()),fetch('assets/copy-s4.json').then(r=>r.json()),fetch('assets/image-s3-map.json').then(r=>r.json()),fetch('assets/food-rules-s5.json').then(r=>{if(!r.ok)throw Error('S5食物参数未加载');return r.json();}),fetch('assets/section-contours-s5.json').then(r=>{if(!r.ok)throw Error('食材截面轮廓未加载');return r.json();})]);window.__SLICING_IMAGE_PATHS=imagePaths;
    for(const f of catalog){if(!rules.foods[f.id])throw Error('缺少S5食物参数：'+f.id);f.rules=rules.foods[f.id];f.sectionContour=contours.foods[f.id];}s4copy=copy;kitchen=k;boardOptions=k.boards.map(x=>[x.id,x.label]);knifeOptions=k.knives.map(x=>[x.id,x.label]);clothOptions=k.cloths.map(x=>[x.id,x.label]);
    if(prefs.clothId==='cloth_neutral_solid')prefs.clothId='cloth_blue_gingham';
    let bagState={};try{bagState=JSON.parse(localStorage.getItem('slice-food-bag-s3')||'{}');}catch{}foodBag=new FoodBag(catalog.map(f=>f.id),bagState);
    for(const key of ['home_english','chinese_flavor'])copyBags[key]=new ShuffleBag(copy[key].items,copyState[key]);
    copyBags.cutting_flavor=new ShuffleBag([...copy.chinese_flavor.items,{text:'大块可以继续切。小块通常就是这么来的。'},{text:'切下来的食物可以自由挪动。它们没有固定工位。'}],copyState.cutting_flavor);
    drawCopy('home-slice','home_english');
    for(const [key,options] of [['boardId',boardOptions],['knifeId',knifeOptions],['clothId',clothOptions]])if(!options.some(([id])=>id===prefs[key]))prefs[key]=options[0][0];
    if(!['choose','random'].includes(prefs.mode))prefs.mode='random';
    if(!catalog.some(f=>f.id===prefs.foodId))prefs.foodId=catalog[0].id;
    buildWall();setupDemo();
    $('start').disabled=false;
    if(demo?.startsWith('board_')){const id=query.get('food')||'cucumber';prefs.foodId=foodById(id).id;void startRound(currentConfig());}void loadImage('assets/kitchen/start-bubble.png').catch(()=>{});
    const warm=()=>{if(screen!=='home')return;for(const id of homeLoop.visible)void loadImage(foodById(id).homeThumb,0).catch(()=>{});};if(window.requestIdleCallback)window.requestIdleCallback(warm);else setTimeout(warm,500);
  }catch(error){toast('图片尚未加载完成，请刷新重试。');console.error(error);}
  try{await document.fonts.load('400 20px Liansheng','开始切吧随机切自己挑');}catch{toast('字体暂未加载，已使用系统字体。');}
}
document.addEventListener('pointerdown',()=>{void audio.unlock();},{capture:true});document.addEventListener('keydown',e=>{if(e.key==='Enter'||e.code==='Space')void audio.unlock();},{capture:true});
void boot();
Object.defineProperty(window,'slicingStatus',{get:()=>Object.freeze({screen,overlay,foodCount:catalog.length,phase:engine?.phase,animation:engine?.animation?{...engine.animation}:null,paused:engine?.paused,sessionId:engine?.sessionId,active:engine?.active,firstCompleted:engine?.firstCompleted,completionClosed:engine?.completionClosed,originalSubject:engine?.originalSubject,board:engine?.boardPieces,inputLog:engine?.inputLog,shelf:engine?.slices,core:engine?.core,prep:engine?.prep,prepTarget:gameScene.prepTarget(),demo,pitHelp:{state:pitHelp.state,hits:pitHelp.hits},homeDemo:homeDemo?{variant:homeDemo.variant,visible:homeDemo.visible,upcoming:homeDemo.upcoming,step:homeDemo.step}:null,totalMass:engine?.totalMass,lastCutWidth:engine?.lastCutWidth,pendingWidth:engine?.pendingWidth,queued:!!engine?.queued,knifeX:gameScene.knifeX,knifePose:gameScene.ready&&engine?gameScene.knifeGeometry():null,drawnKnifePose:gameScene.lastKnifeDraw,volumeView:{x:.48,y:.24},origin:gameScene.origin,length:gameScene.length,height:gameScene.height,centerY:gameScene.centerY,resources:{images:imageQueue.stats(),image_timings:[...imageMeasurements.values()].slice(-12),scene_ready_ms:gameScene.lastReadyMs,sections:sectionCacheStats(),geometry:gameScene.volume?{texture_cache:textureCacheStats(),atlases:gameScene.volume.atlases.size,ray_builds:gameScene.volume.rayBuilds,raster_builds:gameScene.volume.rasterBuilds,aux_rasters:gameScene.volume.cache.size,piece_rasters:gameScene.volume.pieces.size,piece_cache_bytes:gameScene.volume.pieceCacheBytes,piece_cache_limit:gameScene.volume.pieceCacheLimit,raster_timings_ms:[...gameScene.volume.rasterTimings]}:null,audio:{buffers:audio.buffers.size,pending:audio.pending.size,voices:audio.active.size+audio.retiring.size}},portrait:fullscreen.portrait,remaining:engine?.remaining,cutCount:engine?.cutCount,sliceCount:engine?.slices.length,config:engine?.config,fontLoaded:[...document.fonts].some(f=>f.family==='Liansheng'&&f.status==='loaded'),audioReady:audio.buffers.size>0,audioState:audio.context?.state,bgmStarted:!!audio.music})});
// Read-only pixel inspection for reproducible browser input; no game state mutation.
if(query.get('qa')==='1')Object.defineProperty(window,'slicingPoint',{value:(pieceId,sourceU)=>{
 const piece=engine?.allPieces.find(p=>p.pieceId===pieceId);if(!piece||!gameScene.ready)return null;
 const slot=piece.location==='right'?{...gameScene.slicePosition(piece),scale:piece.spawnScale||1}:gameScene.boardSlot(piece),L=gameScene.baseLength*slot.scale,r=gameScene.pieceRender(piece,slot.scale),origin=slot.x-(piece.front+piece.back)*L/2,W=r.canvas.width,H=r.canvas.height,candidates=[];
 for(let j=2;j<H-2;j+=3)for(let i=2;i<W-2;i+=3){const n=j*W+i,u=r.sources[n];if(r.pixels[n*4+3]<200||u<0)continue;const score=Math.abs(u-sourceU)*1000+Math.abs(j-H/2)/H;candidates.push({score,x:origin+r.left+(i+.5)/r.density,y:slot.y+r.top+(j+.5)/r.density});}
 candidates.sort((a,b)=>a.score-b.score);for(const p of candidates){const hit=gameScene.solidHit(p);if(hit?.piece.pieceId!==pieceId||gameScene.knifeHit(p))continue;const safe=[[-2,0],[2,0],[0,-2],[0,2],[-2,-2],[2,2]].every(([dx,dy])=>{const q={x:p.x+dx,y:p.y+dy};return gameScene.solidHit(q)?.piece.pieceId===pieceId&&!gameScene.knifeHit(q);});if(safe)return {x:p.x,y:p.y,source:hit.source,pieceId};}return null;
}});
