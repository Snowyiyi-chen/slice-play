/** One promise per path, retryable failures, priority queue and bounded settled cache. */
export class ResourceQueue {
 constructor(limit=3,capacity=80){this.limit=limit;this.capacity=capacity;this.entries=new Map();this.waiting=[];this.running=0;this.peak=0;}
 load(key,loader,priority=0){let e=this.entries.get(key);if(e&&e.state!=='failed'){e.used=Date.now();if(e.state==='queued'){e.priority=Math.max(e.priority,priority);this.waiting.sort((a,b)=>b.priority-a.priority);}return e.promise;}
 e={key,state:'queued',priority,used:Date.now(),loader};e.promise=new Promise((resolve,reject)=>Object.assign(e,{resolve,reject}));this.entries.set(key,e);this.waiting.push(e);this.waiting.sort((a,b)=>b.priority-a.priority);this.pump();return e.promise;}
 pump(){while(this.running<this.limit&&this.waiting.length){const e=this.waiting.shift();e.state='loading';this.running++;this.peak=Math.max(this.peak,this.running);Promise.resolve().then(e.loader).then(value=>{e.state='ready';e.value=value;e.resolve(value);},error=>{e.state='failed';e.error=String(error);e.reject(error);}).finally(()=>{this.running--;this.trim();this.pump();});}}
 trim(){const settled=[...this.entries.values()].filter(e=>['ready','failed'].includes(e.state)).sort((a,b)=>a.used-b.used);while(this.entries.size>this.capacity&&settled.length)this.entries.delete(settled.shift().key);}
 retry(key){if(this.entries.get(key)?.state==='failed')this.entries.delete(key);}
 cancelPrefetch(maxPriority=0){for(const e of this.waiting.filter(e=>e.priority<=maxPriority)){this.entries.delete(e.key);e.state='cancelled';e.reject(new Error('低优先级预取已取消'));}this.waiting=this.waiting.filter(e=>e.state!=='cancelled');}
 stats(){return {entries:this.entries.size,running:this.running,waiting:this.waiting.length,peak:this.peak,failed:[...this.entries.values()].filter(x=>x.state==='failed').map(x=>x.key)};}
}
