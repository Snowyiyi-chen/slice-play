export function canvasPoint(rect, clientX, clientY, width=1400, height=620) {
  const scale = Math.min(rect.width/width,rect.height/height);
  return { x:(clientX-rect.left-(rect.width-width*scale)/2)/scale, y:(clientY-rect.top-(rect.height-height*scale)/2)/scale };
}
export function foodDimensions(food) {
  const aspect = food.aspect || 3;
  const length = Math.min(520, Math.max(230, 200*aspect));
  return { length, height:length/aspect };
}
export function bodyOrigin(remaining,length) { return 470-remaining*length/2; }
export function profileAt(food,position) {
  const p=food.profile;
  if(!p?.length) return [0,1];
  return p[Math.min(p.length-1,Math.max(0,Math.floor(position*p.length)))];
}
export function foodHit(food,remaining,origin,point) {
  const {length,height}=foodDimensions(food);
  const local=(point.x-origin)/length;
  if(local<0||local>remaining) return false;
  const [top,bottom]=profileAt(food,local);
  const y=(point.y-290)/height+.5;
  return y>=top && y<=bottom;
}
