export class Tutorials {
 constructor(storage=globalThis.localStorage){this.storage=storage;this.key='slice_tutorial_s4_v1';try{this.seen=JSON.parse(storage?.getItem(this.key)||'{}');this.progress=JSON.parse(storage?.getItem('slice_tutorial_progress_s5')||'{}');}catch{this.seen={};this.progress={};}this.current=null;this.queue=[];}
 learn(id,kind='performed'){if(this.seen[id]&&this.progress[id]?.[kind])return;this.seen[id]=true;this.progress[id]={...this.progress[id],[kind]:true};try{this.storage?.setItem(this.key,JSON.stringify(this.seen));this.storage?.setItem('slice_tutorial_progress_s5',JSON.stringify(this.progress));}catch{}}
 offer(id,text,priority=0){if(this.seen[id]||this.current?.id===id||this.queue.some(q=>q.id===id))return;this.queue.push({id,text,priority,visible:0});this.queue.sort((a,b)=>b.priority-a.priority);if(this.current&&priority>this.current.priority){this.queue.push(this.current);this.current=null;this.queue.sort((a,b)=>b.priority-a.priority);}}
 update(dt,visible=true,override=false){if(!visible||override)return this.current;if(!this.current)this.current=this.queue.shift()||null;if(this.current){this.current.visible+=dt;if(this.current.visible>=3){this.learn(this.current.id,'reminded');this.current=this.queue.shift()||null;}}return this.current;}
 dismiss(id){this.queue=this.queue.filter(q=>q.id!==id);if(this.current?.id===id)this.current=null;}
 reset(){this.current=null;this.queue=[];}
}
/** One authoritative UI state. Only explicit acknowledgement consumes pit teaching. */
export class PitHelp {
 constructor(learned=false){this.learned=learned;this.hits=0;this.ids=new Set();this.state='hidden';this.declined=false;}
 blocked(id){if(this.ids.has(id))return this.state;this.ids.add(id);this.hits++;if(this.state==='hidden'&&(this.learned||this.hits>=3))this.state=this.learned?'entry':'offer';return this.state;}
 acknowledge(decline=false){if(this.state!=='offer'&&this.state!=='entry')return false;this.learned=true;this.state='entry';const first=decline&&!this.declined;this.declined||=decline;return first;}
 removed(){this.state='removed';}
}
