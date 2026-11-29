export function pointerMatrix(canvas){const r=canvas.getBoundingClientRect(),rotated=window.innerHeight>window.innerWidth;return {left:r.left,top:r.top,width:r.width,height:r.height,rotated};}
export function logicalPointer(canvas,x,y,m=pointerMatrix(canvas)){
 const W=m.rotated?m.height:m.width,H=m.rotated?m.width:m.height,scale=Math.min(W/1400,H/620);
 const px=m.rotated?y-m.top:x-m.left,py=m.rotated?m.width-(x-m.left):y-m.top;
 return {x:(px-(W-1400*scale)/2)/scale,y:(py-(H-620*scale)/2)/scale};
}
export class FullscreenController {
 constructor(onError=()=>{},onOrientation=()=>{}){this.onError=onError;this.onOrientation=onOrientation;this.attempted=false;this.failures=[];
 document.addEventListener('fullscreenchange',()=>this.sync());window.addEventListener('resize',()=>this.sync());window.visualViewport?.addEventListener('resize',()=>this.sync());this.sync();}
 get portrait(){return window.innerHeight>window.innerWidth;}
 get active(){return !!document.fullscreenElement;}
 async enter(first=false){if(first&&this.attempted)return false;this.attempted=true;if(this.active)return true;
 try{if(!document.documentElement.requestFullscreen)throw Error('Fullscreen API unavailable');await document.documentElement.requestFullscreen({navigationUI:'hide'});
 try{await window.screen?.orientation?.lock?.('landscape');}catch(e){this.failures.push({api:'orientation.lock',reason:String(e)});}this.sync();return true;
 }catch(e){this.failures.push({api:'requestFullscreen',reason:String(e)});this.onError('浏览器未进入全屏，仍可继续玩；右下角可重试。');this.sync();return false;}}
 async toggle(){if(this.active){try{await document.exitFullscreen?.();}catch(e){this.failures.push({api:'exitFullscreen',reason:String(e)});}this.sync();}else await this.enter();}
 sync(){const w=window.visualViewport?.width||window.innerWidth,h=window.visualViewport?.height||window.innerHeight;
 const root=document.documentElement;root.style.setProperty('--game-w',Math.max(w,h)+'px');root.style.setProperty('--game-h',Math.min(w,h)+'px');root.classList.toggle('portrait-mode',h>w);root.classList.toggle('short-game',Math.min(w,h)<=450);
 for(const b of document.querySelectorAll('[data-fullscreen]')){b.textContent=this.active?'⛶ 退出全屏':'⛶ 全屏';b.setAttribute('aria-label',this.active?'退出全屏':'进入全屏');}this.onOrientation(this.portrait);}
}
