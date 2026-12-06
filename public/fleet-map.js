const tiles=new Map();
const currentPoints=new WeakMap();
const interactiveMaps=new WeakSet();
const tileSize=256;
const defaultCentre={lat:53.5,lon:-1.5};
let centre=null,zoom=7;

function project(point,level){
  const cap=Math.max(-85.0511,Math.min(85.0511,point.lat))*Math.PI/180;
  const size=tileSize*2**level;
  return {x:(point.lon+180)/360*size,y:(1-Math.asinh(Math.tan(cap))/Math.PI)/2*size};
}
function unproject(x,y,level){
  const size=tileSize*2**level;
  return {lon:((x/size*360)%360+360)%360-180,lat:Math.atan(Math.sinh(Math.PI*(1-2*y/size)))*180/Math.PI};
}
function chooseView(points,width,height){
  if(!points.length){centre=defaultCentre;zoom=7;return}
  const base=points.map(point=>project(point,0)),xs=base.map(p=>p.x),ys=base.map(p=>p.y);
  const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
  const fit=Math.min((width-75)/Math.max(maxX-minX,0.001),(height-75)/Math.max(maxY-minY,0.001));
  zoom=Math.max(3,Math.min(13,Math.floor(Math.log2(fit))));
  centre=unproject((minX+maxX)/2,(minY+maxY)/2,0);
}
export function fleetMapView(action,point){
  if(action==='fit'){centre=null;return}
  if(action==='focus'&&point){centre={lat:point.lat,lon:point.lon};zoom=13;return}
  if(action==='in')zoom=Math.min(17,zoom+1);
  if(action==='out')zoom=Math.max(3,zoom-1);
  if(['north','south','west','east'].includes(action)){
    const p=project(centre||defaultCentre,zoom),distance=120;
    const dx=action==='west'?-distance:action==='east'?distance:0;
    const dy=action==='north'?-distance:action==='south'?distance:0;
    centre=unproject(p.x+dx,Math.max(1,Math.min(tileSize*2**zoom-1,p.y+dy)),zoom);
  }
}
function moveMap(dx,dy){
  const p=project(centre||defaultCentre,zoom);
  centre=unproject(p.x+dx,Math.max(1,Math.min(tileSize*2**zoom-1,p.y+dy)),zoom);
}
function zoomAt(delta,x,y,bounds){
  const next=Math.max(3,Math.min(17,zoom+delta));
  if(next===zoom)return;
  const offset={x:x-bounds.left-bounds.width/2,y:y-bounds.top-bounds.height/2};
  const middle=project(centre||defaultCentre,zoom),scale=2**(next-zoom);
  zoom=next;
  const size=tileSize*2**zoom;
  centre=unproject((middle.x+offset.x)*scale-offset.x,Math.max(1,Math.min(size-1,(middle.y+offset.y)*scale-offset.y)),zoom);
}
export function bindFleetMap(canvas,redraw){
  if(!canvas||interactiveMaps.has(canvas))return;
  interactiveMaps.add(canvas);
  const pointers=new Map();
  let pinchDistance=0,wheelDelta=0;
  const touchSpan=()=>{
    const [a,b]=pointers.values();
    return b?Math.hypot(a.x-b.x,a.y-b.y):0;
  };
  canvas.addEventListener('pointerdown',event=>{
    if(event.pointerType==='mouse'&&event.button!==0)return;
    canvas.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
    pinchDistance=touchSpan();
  });
  canvas.addEventListener('pointermove',event=>{
    const before=pointers.get(event.pointerId);
    if(!before)return;
    pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
    if(pointers.size===1)moveMap(before.x-event.clientX,before.y-event.clientY);
    else{
      const [a,b]=pointers.values(),span=touchSpan();
      moveMap((before.x-event.clientX)/2,(before.y-event.clientY)/2);
      if(pinchDistance&&span>0&&(span/pinchDistance>1.26||pinchDistance/span>1.26)){
        zoomAt(span>pinchDistance?1:-1,(a.x+b.x)/2,(a.y+b.y)/2,canvas.getBoundingClientRect());
        pinchDistance=span;
      }
    }
    redraw();
  });
  const end=event=>{pointers.delete(event.pointerId);pinchDistance=touchSpan()};
  for(const type of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(type,end);
  canvas.addEventListener('wheel',event=>{
    event.preventDefault();
    wheelDelta+=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?200:1);
    if(Math.abs(wheelDelta)<38)return;
    zoomAt(wheelDelta<0?1:-1,event.clientX,event.clientY,canvas.getBoundingClientRect());
    wheelDelta=0;
    redraw();
  },{passive:false});
  canvas.addEventListener('keydown',event=>{
    const actions={ArrowUp:'north',ArrowDown:'south',ArrowLeft:'west',ArrowRight:'east','+':'in','=':'in','-':'out'};
    if(!Object.hasOwn(actions,event.key))return;
    event.preventDefault();fleetMapView(actions[event.key]);redraw();
  });
}
export function drawFleetMap(canvas,points,route=[],fixes=[]){
  if(!canvas)return;
  currentPoints.set(canvas,{points,route,fixes});
  const bounds=canvas.getBoundingClientRect(),width=Math.floor(bounds.width),height=Math.floor(bounds.height);
  if(width<80||height<80)return;
  const ratio=Math.min(2,devicePixelRatio||1);
  const targetWidth=Math.round(width*ratio),targetHeight=Math.round(height*ratio);
  if(canvas.width!==targetWidth||canvas.height!==targetHeight){canvas.width=targetWidth;canvas.height=targetHeight}
  const context=canvas.getContext('2d');
  if(!context)return;
  if(!centre)chooseView(route.length||fixes.length?[...route,...fixes,...points.filter(point=>point.selected)]:points,width,height);
  context.setTransform(ratio,0,0,ratio,0,0);
  context.fillStyle='#edf2f5';context.fillRect(0,0,width,height);
  const middle=project(centre,zoom),left=Math.floor(middle.x-width/2),top=Math.floor(middle.y-height/2);
  const world=2**zoom;
  for(let x=Math.floor(left/tileSize);x<=Math.floor((left+width)/tileSize);x++){
    for(let y=Math.max(0,Math.floor(top/tileSize));y<=Math.min(world-1,Math.floor((top+height)/tileSize));y++){
      const normalizedX=(x%world+world)%world,key=zoom+'/'+normalizedX+'/'+y;
      let image=tiles.get(key);
      if(!image){
        image=new Image();
        image.referrerPolicy='strict-origin-when-cross-origin';
        image.onload=()=>{if(canvas.isConnected){const active=currentPoints.get(canvas);drawFleetMap(canvas,active.points,active.route,active.fixes)}};
        image.src='https://tile.openstreetmap.org/'+key+'.png';
        tiles.set(key,image);
        if(tiles.size>100)tiles.delete(tiles.keys().next().value);
      }
      const tileX=x*tileSize-left,tileY=y*tileSize-top;
      if(image.complete&&image.naturalWidth)context.drawImage(image,tileX,tileY,tileSize,tileSize);
      else{
        context.strokeStyle='#dbe5eb';context.strokeRect(tileX,tileY,tileSize,tileSize);
      }
    }
  }
  if(fixes.length){
    context.beginPath();context.fillStyle='#52677f';
    for(const fix of fixes){
      const projected=project(fix,zoom),x=projected.x-left,y=projected.y-top;
      if(x<-3||y<-3||x>width+3||y>height+3)continue;
      context.moveTo(x+2.7,y);context.arc(x,y,2.7,0,Math.PI*2);
    }
    context.fill();
  }
  if(route.length){
    context.beginPath();
    context.lineWidth=4;context.strokeStyle='#1a60c7';context.lineJoin='round';context.lineCap='round';
    let segment=null;
    for(const fix of route){
      const point=project(fix,zoom);
      if(segment===fix.segment)context.lineTo(point.x-left,point.y-top);
      else context.moveTo(point.x-left,point.y-top);
      segment=fix.segment;
    }
    context.stroke();
    for(const fix of [route[0],route.at(-1)]){
      const point=project(fix,zoom);
      context.beginPath();context.arc(point.x-left,point.y-top,6,0,Math.PI*2);
      context.fillStyle='#1a60c7';context.fill();context.lineWidth=2;context.strokeStyle='#fff';context.stroke();
    }
  }
  for(const point of [...points].sort((a,b)=>Number(a.urgent)-Number(b.urgent))){
    const position=project(point,zoom),x=position.x-left,y=position.y-top;
    if(x<-24||x>width+24||y<-24||y>height+24)continue;
    if(point.selected){
      context.beginPath();context.arc(x,y,16,0,Math.PI*2);
      context.strokeStyle='#1a60c7';context.lineWidth=3;context.stroke();
    }
    context.beginPath();context.arc(x,y,12,0,Math.PI*2);
    context.fillStyle=point.playback?'#6a35a6':point.urgent?'#b42434':point.fresh?'#0c7557':'#54677a';context.fill();
    context.lineWidth=2.5;context.strokeStyle='#fff';context.stroke();
    context.font='700 10px system-ui';context.textAlign='center';context.textBaseline='middle';context.fillStyle='#fff';
    context.fillText(point.urgent?'!':point.label.split(' ').map(part=>part[0]).slice(0,2).join(''),x,y);
    context.font='600 12px system-ui';context.textBaseline='top';
    const labelWidth=context.measureText(point.label).width+10;
    context.fillStyle='#fff';context.fillRect(x-labelWidth/2,y+15,labelWidth,18);
    context.fillStyle='#172438';context.fillText(point.label,x,y+17);
  }
}
