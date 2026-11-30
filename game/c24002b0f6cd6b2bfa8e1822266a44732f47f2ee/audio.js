async function fetchAudioResource(path){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);try{const response=await fetch(path,{signal:controller.signal});if(!response.ok)throw Error('音频资源暂未加载');return await response.arrayBuffer();}finally{clearTimeout(timer);}}
import {crossSectionAt} from './sections.js';
export function audioRecipe(map,food,amount,event={}){
  const profile=map.foods.find(x=>x.food_id===(food.id||food));if(!profile)return [];
  const id=food.id||food,u=event.position??.5,section=crossSectionAt(food,u),regions=event.regions||section.regions;
  const area=Math.max(0,event.area??section.area),cal=profile.calibration||{};
  const stage=event.stage||'composite',output=[];
  for(const [i,layer] of profile.layers.entries()){
    const trigger=layer.role==='entry'?'contact':'separate';if(stage!=='composite'&&trigger!==stage)continue;
    let regional=1;const cue=layer.cue_id;
    if(cue.includes('nut'))regional=regions.nut||0;
    if(cue.includes('yolk'))regional=regions.yolk||0;
    if(cue.includes('seed'))regional=id==='red_bean_mochi'?regions.cream:Math.max(.05,regions.seed||regions.cavity||0);
    if(cue==='wet_gel')regional=['century_egg','milk_pudding'].includes(id)?1:Math.max(.03,regions.seed||regions.cavity||0);
    if(cue.includes('cream'))regional=id==='avocado'?1-(regions.pit||0)*.4:id==='century_egg'?(regions.yolk||0):id==='cheese'?1:(regions.cream||0);
    if(cue==='fine_crumb'&&id==='boiled_egg')regional=regions.yolk||0;
    if(cue.includes('core')||cue.includes('pit'))regional=regions.pit||0;
    if(layer.region)regional*=Math.max(0,regions[layer.region]||0);
    if(layer.exclude_regions)regional*=Math.max(0,1-layer.exclude_regions.reduce((n,k)=>n+(regions[k]||0),0));
    // Empty geometric intersections do not make material sounds.
    regional*=Math.sqrt(area);
    if(layer.role==='entry')regional*=.65+.35*(1-Math.sin(Math.PI*u));
    if(regional<=.001)continue;
    const rate=(cal.playback_rate||1)/(1+Math.min(.8,amount)*(cal.thickness_duration||.3));
    output.push({cue,files:layer.actual_audio_files,gain:(layer.gain??layer.initial_relative_gain??.5)*(cal.gain??1)*regional*(.78+Math.sqrt(amount)*.45),rate,delay:trigger==='contact'?0:(stage==='composite'?.045:0)+(layer.role==='detail'?(cal.detail_offset||.02):0),tilt:cal.spectral_tilt||0});
  }
  if(['avocado','peach'].includes(id)&&regions.pit>0&&(stage==='contact'||stage==='composite')){const job=map.cue_jobs.find(x=>x.cue_id==='firm_body');output.push({cue:'firm_body',files:job.actual_audio_files,gain:.16*regions.pit,rate:.96,delay:0,tilt:-.2});}
  if(stage==='board_contact'||stage==='composite'){
    const material=map.board_material_by_id?.[event.boardId]||'wood',cue=material==='plastic'?'board_plastic':'board_wood';const job=map.cue_jobs.find(x=>x.cue_id===cue);
    if(job)output.push({cue,files:job.actual_audio_files,gain:.055*Math.sqrt(area),rate:1,delay:stage==='composite'?.32:0,tilt:0});
  }
  return output;
}
// Pending fetch/decode tasks share a promise. No sound event waits for loading:
// an absent buffer drops that event, so a previous scene can never sound later.
export class AudioManager {
  constructor(settings,onError=()=>{}) {
    Object.assign(this,{settings,onError,context:null,music:null,map:null,mapPromise:null,eventMap:null,eventPromise:null,unlockPromise:null,failed:false,currentFoodId:null,foodRequest:0,auditionId:0,decodeConcurrency:3,cacheLimit:64,runningLoads:0});
    this.buffers=new Map();this.raw=new Map();this.pending=new Map();this.resourceStates=new Map();this.loadQueue=[];this.currentPaths=new Set();
    this.active=new Set();this.retiring=new Set();this.voices=new Map();this.seen=new Set();this.eventVoices=new Map();this.eventTimes=new Map();
  }
  async getMap() {
    if(!this.mapPromise)this.mapPromise=fetch('audio-s3-recipes.json').then(r=>{if(!r.ok)throw Error('音效配置未加载');return r.json();}).then(m=>this.map=m).catch(e=>{this.mapPromise=null;throw e;});
    return this.mapPromise;
  }
  trimCache() {
    for(const cache of [this.buffers,this.raw])for(const key of cache.keys()) {
      if(cache.size<=this.cacheLimit)break;
      if(key==='assets/audio/bgm.mp3'||this.currentPaths.has(key)||this.pending.has(key))continue;
      cache.delete(key);if(!this.buffers.has(key)&&!this.raw.has(key))this.resourceStates.delete(key);
    }
  }
  loadBuffer(path) {
    if(this.buffers.has(path)){const b=this.buffers.get(path);this.buffers.delete(path);this.buffers.set(path,b);return Promise.resolve(b);}
    if(this.pending.has(path))return this.pending.get(path);
    this.resourceStates.set(path,{state:'queued'});
    const task=new Promise((resolve,reject)=>this.loadQueue.push({path,resolve,reject}));this.pending.set(path,task);this.pumpLoads();return task;
  }
  pumpLoads() {
    while(this.runningLoads<this.decodeConcurrency&&this.loadQueue.length) {
      const task=this.loadQueue.shift();this.runningLoads++;this.resourceStates.set(task.path,{state:'loading'});
      this.fetchDecode(task.path).then(b=>{this.resourceStates.set(task.path,{state:b?'ready':'fetched'});task.resolve(b);},e=>{this.resourceStates.set(task.path,{state:'retryable_failure'});task.reject(e);}).finally(()=>{this.pending.delete(task.path);this.runningLoads--;this.trimCache();this.pumpLoads();});
    }
  }
  async fetchDecode(path) {
    let bytes=this.raw.get(path);
    if(!bytes)bytes=await fetchAudioResource(path);
    if(!this.context){this.raw.set(path,bytes);return null;}
    const buffer=await this.context.decodeAudioData(bytes.slice(0));this.buffers.set(path,buffer);this.raw.delete(path);return buffer;
  }
  foodPaths(map,foodId) {
    const profile=map.foods.find(f=>f.food_id===foodId);if(!profile)throw Error('缺少音效配方：'+foodId);
    const files=new Set(profile.layers.flatMap(l=>l.actual_audio_files));
    for(const cue of ['board_wood','board_plastic'])for(const f of map.cue_jobs.find(c=>c.cue_id===cue)?.actual_audio_files||[])files.add(f);
    return files;
  }
  async ensureFood(foodId) {
    const request=++this.foodRequest;this.currentFoodId=foodId;
    try {
      const map=await this.getMap(),files=this.foodPaths(map,foodId);
      if(request===this.foodRequest)this.currentPaths=files;
      const results=await Promise.allSettled([...files].map(p=>this.loadBuffer(p)));
      if(['avocado','peach'].includes(foodId))await this.ensureEvents();
      const failure=results.find(r=>r.status==='rejected');if(failure)throw failure.reason;
      if(request===this.foodRequest)this.failed=false;return true;
    }catch(e){if(request===this.foodRequest){this.failed=true;this.onError(e);}return false;}
  }
  async retryCurrent(foodId=this.currentFoodId) {
    if(!await this.unlock())return false;
    // Failed requests have no cached promise; the same current files are retried.
    return foodId?this.ensureFood(foodId):true;
  }
  unlock() {
    if(this.unlockPromise)return this.unlockPromise;
    const work=async()=>{try {
      if(!this.context){const C=window.AudioContext||window.webkitAudioContext;this.context=new C();const c=this.context;
        this.output=c.createDynamicsCompressor();this.output.threshold.value=-5;this.output.knee.value=5;this.output.ratio.value=12;this.output.connect(c.destination);
        this.musicGain=c.createGain();this.duckGain=c.createGain();this.sfxGain=c.createGain();this.musicGain.connect(this.duckGain).connect(this.output);this.sfxGain.connect(this.output);this.duckGain.gain.value=1;this.apply();}
      await this.context.resume();
      let buffer=await this.loadBuffer('assets/audio/bgm.mp3');
      // A pre-gesture fetch may have completed without a context. Decode its
      // retained bytes now, rather than constructing an empty, stuck source.
      if(!buffer)buffer=await this.fetchDecode('assets/audio/bgm.mp3');
      if(!buffer)throw Error('背景音乐尚未解码');
      this.apply();
      if(!this.music){const source=this.context.createBufferSource();source.buffer=buffer;source.loop=true;source.connect(this.musicGain);source.start();this.music=source;}
      void this.getMap().catch(e=>{this.failed=true;this.onError(e);});
      return true;
    }catch(e){this.failed=true;this.onError(e);return false;}};
    this.unlockPromise=work().finally(()=>this.unlockPromise=null);return this.unlockPromise;
  }
  resetRound(){this.foodRequest++;this.seen.clear();this.eventTimes.clear();this.stopEffects();}
  fadeSource(src) {
    const voice=this.voices.get(src),t=this.context.currentTime;
    if(!voice)return;
    const g=voice.gain.gain;
    if(g.cancelAndHoldAtTime)g.cancelAndHoldAtTime(t);else {g.cancelScheduledValues?.(t);g.setValueAtTime?.(g.value,t);}
    g.linearRampToValueAtTime(0,t+.012);try{src.stop(t+.013);}catch{}
    this.active.delete(src);this.retiring.add(src);
    for(const set of this.eventVoices.values())set.delete(src);
  }
  stopEffects(){for(const src of [...this.active])this.fadeSource(src);this.eventVoices.clear();}
  apply(){if(!this.context)return;const t=this.context.currentTime,g=(on,v)=>on?Math.pow(v/100,1.5):0;this.musicGain.gain.setTargetAtTime(g(this.settings.musicEnabled,this.settings.musicVolume),t,.025);this.sfxGain.gain.setTargetAtTime(g(this.settings.sfxEnabled,this.settings.sfxVolume),t,.015);if(!this.settings.sfxEnabled||!this.settings.sfxVolume)this.stopEffects();}
  startVoice(buffer,{gain:level,rate=1,delay=0,tilt=0},name) {
    // Ten sustained voices plus at most two stolen 12ms tails. When the tail
    // slots are full, drop this layer instead of adding an unbounded source.
    if(this.active.size+this.retiring.size>=12)return false;
    if(this.active.size>=10){if(this.retiring.size>=2)return false;this.fadeSource(this.active.values().next().value);}
    const c=this.context,src=c.createBufferSource(),gain=c.createGain(),filter=c.createBiquadFilter?.();
    src.buffer=buffer;if(src.playbackRate)src.playbackRate.value=rate;
    const begin=c.currentTime+delay,duration=Math.max(.025,(buffer.duration||.35)/rate),end=begin+duration,attack=Math.min(.006,duration*.15),release=Math.min(.025,duration*.25);
    gain.gain.value=0;gain.gain.setValueAtTime?.(0,begin);gain.gain.linearRampToValueAtTime(level,begin+attack);gain.gain.setValueAtTime?.(level,Math.max(begin+attack,end-release));gain.gain.linearRampToValueAtTime(0,end);
    if(filter){filter.type='highshelf';filter.frequency.value=2300;filter.gain.value=tilt*6;src.connect(filter).connect(gain).connect(this.sfxGain);}else src.connect(gain).connect(this.sfxGain);
    src.onended=()=>{this.active.delete(src);this.retiring.delete(src);this.voices.delete(src);if(name)this.eventVoices.get(name)?.delete(src);src.disconnect();gain.disconnect();filter?.disconnect();};
    this.voices.set(src,{gain});this.active.add(src);
    if(name){if(!this.eventVoices.has(name))this.eventVoices.set(name,new Set());this.eventVoices.get(name).add(src);}
    src.start(begin);return true;
  }
  duck(level=.72,hold=.16) {
    const t=this.context.currentTime,d=this.duckGain.gain;
    if(d.cancelAndHoldAtTime)d.cancelAndHoldAtTime(t);else {d.cancelScheduledValues?.(t);d.setValueAtTime?.(d.value,t);}
    d.linearRampToValueAtTime(level,t+.035);d.setValueAtTime?.(level,t+hold);d.linearRampToValueAtTime(1,t+hold+.22);
  }
  remember(key){this.seen.add(key);if(this.seen.size>250)this.seen.delete(this.seen.values().next().value);}
  play(food,amount,event={}) {
    const c=this.context;if(!c||c.state!=='running'||!this.map||!this.settings.sfxEnabled||!this.settings.sfxVolume)return false;
    const cutId=event.cutId??'direct:'+ ++this.auditionId,key=cutId+':'+(event.stage||'composite');if(this.seen.has(key))return false;this.remember(key);
    let played=0;
    for(const layer of audioRecipe(this.map,food,amount,event)){
      const path=layer.files[Math.floor(Math.random()*layer.files.length)],buffer=this.buffers.get(path);
      if(!buffer){this.failed=true;continue;}
      if(this.startVoice(buffer,{...layer,rate:layer.rate*(.98+Math.random()*.04)}))played++;
    }
    if(played&&event.stage!=='board_contact')this.duck();return played>0;
  }
  async ensureEvents() {
    if(!this.eventPromise)this.eventPromise=fetch('assets/audio-events-s2.json').then(r=>{if(!r.ok)throw Error('备料声音未加载');return r.json();}).then(m=>this.eventMap=m).catch(e=>{this.eventPromise=null;throw e;});
    const map=await this.eventPromise,files=Object.values(map.events).flatMap(e=>e.files);
    for(const p of files)this.currentPaths.add(p);const results=await Promise.allSettled(files.map(p=>this.loadBuffer(p)));const fail=results.find(r=>r.status==='rejected');if(fail)throw fail.reason;
  }
  stopEvent(name){for(const src of [...this.eventVoices.get(name)||[]])this.fadeSource(src);this.eventVoices.delete(name);}
  playEvent(name,eventId) {
    const c=this.context,def=this.eventMap?.events[name];if(!c||c.state!=='running'||!def||!this.settings.sfxEnabled||!this.settings.sfxVolume)return false;
    const key='prep:'+eventId+':'+name,now=c.currentTime;if(this.seen.has(key)||now-(this.eventTimes.get(name)??-100)<(def.throttleMs||0)/1000)return false;
    // Remember even missing resources; they must not replay a stale action.
    this.remember(key);const file=def.files[Math.floor(Math.random()*def.files.length)],buffer=this.buffers.get(file);if(!buffer){this.failed=true;return false;}
    this.eventTimes.set(name,now);this.stopEvent(name);
    const played=this.startVoice(buffer,{gain:def.gain},name);if(played)this.duck(def.duckGain||.84,(def.duckHoldMs||180)/1000);return played;
  }
  async suspend(){this.stopEffects();if(this.context?.state==='running')await this.context.suspend();}
  async resume(){if(this.context)return this.unlock();return false;}
}
