/** S4 playback controller. Production uses the user-approved home_B conveyor. */
export class HomeDemo {
 constructor(ids,variant='home_A') {this.ids=[...new Set(ids)];this.variant=variant;this.cursor=0;this.step=0;this.elapsed=0;this.speed=1;this.visible=this.take(24);this.next=null;this.ready=false;this.switched=false;this.prepare();}
 take(n,avoid=[]) {const used=new Set(avoid),result=[];for(let i=0;result.length<n&&i<this.ids.length*3;i++){const id=this.ids[this.cursor++%this.ids.length];if(!used.has(id)){used.add(id);result.push(id);}}return result;}
 prepare(){const one=this.variant==='home_B',keep=[];for(let r=0;r<3;r++)keep.push(...this.visible.slice(r*8+(one?1:6),r*8+8));const fresh=this.take(one?3:18,this.visible),next=[];for(let r=0;r<3;r++)next.push(...this.visible.slice(r*8+(one?1:6),r*8+8),...fresh.slice(r*(one?1:6),(r+1)*(one?1:6)));this.next=next;this.ready=false;this.switched=false;return fresh;}
 get upcoming(){return this.next.filter(id=>!this.visible.includes(id));}
 get strip(){const extra=this.variant==='home_B'?1:6;return Array.from({length:3},(_,r)=>[...this.visible.slice(r*8,r*8+8),...this.next.slice(r*8+8-extra,(r+1)*8)]);}
 update(dt,paused=false,reduced=false){if(paused)return {...(this.lastFrame||{x:0,opacity:1}),changed:false,committed:false};const hold=this.variant==='home_B'?0:2,duration=this.variant==='home_B'?3.5/this.speed:.4;this.elapsed=Math.min(this.elapsed+dt,hold+(this.ready?duration:0));const p=this.ready?Math.max(0,(this.elapsed-hold)/duration):0;let changed=false;
 if(this.variant==='home_C'&&p>=.5&&!this.switched){this.switched=true;changed=true;}
 const state={x:reduced||this.variant==='home_C'?0:-(this.variant==='home_B'?12.5:75)*p,opacity:this.variant==='home_C'&&!reduced?Math.abs(1-p*2):1,changed};
 if(p>=1-1e-9){this.visible=this.next;this.elapsed=0;this.step++;this.prepare();state.changed=true;state.committed=true;state.x=0;state.opacity=1;}
 this.lastFrame=state;return state;}
}
export function clothVisibility(scroll,cloth){const s=scroll.getBoundingClientRect(),c=cloth.getBoundingClientRect();return {needsHint:scroll.scrollHeight>scroll.clientHeight+2&&c.bottom>s.bottom+2,seenLater:c.bottom<=s.bottom+2&&c.bottom>s.top+4&&scroll.scrollTop>0};}
