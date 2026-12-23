(() => {
'use strict';
const $ = selector => document.querySelector(selector);
const query = new URLSearchParams(location.search);
const drafts = new PlaintextDrafts.Store();
const storageUser = window.outerLoop?.sessionContext?.username || '';
const documents = new Map();
let recoveryWarning = '';
let movingDocument=null;
let editorPinching=false;
const state = {target:query.get('target') || 'host', targets:[], active:null, replacing:false, pickerPath:'~', pickerSelected:null, pickerVersion:0};
function status(text){$('#status').textContent=text;$('#start-overlay-status').textContent=$('#start-overlay').open?text:'';}
function configurePopoverDismissal(){
 const panels=[$('#start-overlay'),$('#document-menu'),$('#document-info')].filter(Boolean);
 let dismissing=false;
 function consume(event){event.preventDefault();event.stopImmediatePropagation();}
 document.addEventListener('pointerdown',event=>{
  dismissing=false;
  if(document.querySelector('dialog:modal'))return;
  if(event.pointerType==='touch'&&(event.clientX<=32||event.clientX>=innerWidth-32))return;
  const open=panels.find(panel=>panel.open);
  if(!open||open.contains(event.target)||(open.id==='start-overlay'&&(movingDocument?$('#path'):$('#home')).contains(event.target)))return;
  dismissing=true;
  for(const panel of panels){if(panel instanceof HTMLDialogElement)panel.close();else panel.open=false;}
  consume(event);
 },{capture:true,passive:false});
 for(const type of ['pointerup','mousedown','mouseup','click','touchstart','touchend']){
  document.addEventListener(type,event=>{
   if(!dismissing||(type==='click'&&event.detail===0))return;
   consume(event);
   if(type==='click')dismissing=false;
  },{capture:true,passive:false});
 }
 document.addEventListener('pointercancel',()=>{dismissing=false;},true);
}
configurePopoverDismissal();
for(const type of ['pointerdown','mousedown']){
 $('#save').addEventListener(type,event=>{
  if(document.activeElement===$('#editor'))event.preventDefault();
 });
}
function configureDocumentChrome(){
 const viewport=window.visualViewport;
 const root=document.documentElement,main=$('main'),editor=$('#editor');
 const probe=document.createElement('div');
 probe.setAttribute('aria-hidden','true');
 probe.style.cssText='position:fixed;left:0;top:0;visibility:hidden;pointer-events:none;width:env(safe-area-inset-left,0px);height:env(safe-area-inset-right,0px)';
 document.body.append(probe);
 configureLandscapeRail(probe);
 if(!viewport)return;
 const chrome=$('#document-chrome');
 function positionBars(){
  const obscured=Math.max(0,root.clientHeight-viewport.height);
  const overscroll=Math.max(0,window.scrollY+viewport.height-root.scrollHeight);
  const displacement=-probe.getBoundingClientRect().top-overscroll;
  const top=Math.max(0,Math.min(obscured,displacement));
  chrome.style.translate=top?'0 '+top+'px':'';
 }
 function releaseHeight(){main.style.minHeight='';}
 function holdVisiblePage(){
  main.style.minHeight=Math.max(0,window.scrollY+root.clientHeight)+'px';
 }
 editor.addEventListener('beforeinput',()=>{
  if(viewport.height>=root.clientHeight||editor.selectionStart!==editor.selectionEnd)return releaseHeight();
  holdVisiblePage();
 });
 editor.addEventListener('blur',releaseHeight);
 window.addEventListener('orientationchange',releaseHeight);
 window.addEventListener('scroll',()=>{
  if(main.style.minHeight&&window.scrollY+root.clientHeight<parseFloat(main.style.minHeight)){
   holdVisiblePage();
  }
  positionBars();
 });
 new ResizeObserver(positionBars).observe(editor);
 viewport.addEventListener('scroll',positionBars);
 viewport.addEventListener('resize',positionBars);
 window.addEventListener('pageshow',positionBars);
 positionBars();
}
function configureLandscapeRail(probe){
 const root=document.documentElement;
 function update(){
  const bounds=probe.getBoundingClientRect(),left=bounds.width,right=bounds.height;
  const angle=((screen.orientation?.angle??window.orientation??0)+360)%360;
  const side=angle===90?'right':angle===270?'left':null;
  const inset=side==='left'?left:right;
  const fullWidth=innerWidth>=Math.max(screen.width,screen.height)-2;
  const enabled=side&&inset>=52&&fullWidth&&matchMedia('(pointer:coarse)').matches;
  if(enabled)root.dataset.rail=side;else delete root.dataset.rail;
  const height=window.visualViewport?.height??innerHeight;
  const overflow=!!enabled&&(innerHeight-height>100||height<160);
  root.toggleAttribute('data-rail-overflow',overflow);
  if(overflow)$('#document-info').open=false;
  root.style.setProperty('--visible-height',height+'px');
 }
 let scheduled=false;
 function schedule(){if(!scheduled){scheduled=true;requestAnimationFrame(()=>{scheduled=false;update();});}}
 new ResizeObserver(schedule).observe(probe);
 for(const event of ['resize','orientationchange','pageshow','load'])window.addEventListener(event,schedule);
 screen.orientation?.addEventListener('change',schedule);
 window.visualViewport?.addEventListener('resize',schedule);
 update();schedule();
}
configureDocumentChrome();
function configureEditorFocusScrolling(){
 const editor=$('#editor'),viewport=window.visualViewport;
 if(!viewport)return;
 let scheduled=false,height=viewport.height;
 function revealCaret(){
  if(scheduled||document.activeElement!==editor)return;
  scheduled=true;
  requestAnimationFrame(()=>{
   scheduled=false;
   if(document.activeElement!==editor)return;
   const mirror=document.createElement('div'),style=getComputedStyle(editor);
   for(const name of style)mirror.style.setProperty(name,style.getPropertyValue(name));
   mirror.style.cssText+=';position:absolute;left:0;top:0;visibility:hidden;pointer-events:none;height:auto;min-height:0;max-height:none;overflow:hidden;';
   mirror.style.width=editor.getBoundingClientRect().width+'px';
   mirror.setAttribute('aria-hidden','true');
   const caret=editor.selectionDirection==='backward'?editor.selectionStart:editor.selectionEnd;
   mirror.append(document.createTextNode(editor.value.slice(0,caret)));
   const tail=document.createElement('span');
   tail.textContent=editor.value.slice(caret)||'\u200b';
   mirror.append(tail);document.body.append(mirror);
   const rect=tail.getClientRects()[0];
   if(!rect){mirror.remove();return;}
   const top=editor.getBoundingClientRect().top+rect.top-mirror.getBoundingClientRect().top;
   const bottom=top+(parseFloat(style.lineHeight)||parseFloat(style.fontSize)*1.5);
   const topLimit=contentTopLimit();
   const bottomLimit=viewport.offsetTop+viewport.height-12;
   mirror.remove();
   if(bottom>bottomLimit)window.scrollBy({top:bottom-bottomLimit,behavior:'instant'});
   else if(top<topLimit)window.scrollBy({top:top-topLimit,behavior:'instant'});
  });
 }
 function focusWithoutScrolling(){
  if(editorPinching)return;
  if(document.activeElement!==editor&&!editor.disabled)editor.focus({preventScroll:true});
 }
 editor.addEventListener('pointerup',focusWithoutScrolling);
 editor.addEventListener('mousedown',focusWithoutScrolling);
 viewport.addEventListener('resize',()=>{
  const next=viewport.height;
  if(next<height)revealCaret();
  height=next;
 });
}
configureEditorFocusScrolling();
function configureTextSize(){
 const editor=$('#editor'),key='plaintext.textScale',minimum=.25,maximum=3;
 let scale=1,frame=null,pending=null,saveTimer=null,releaseTimer=null,touchPinch=null,gesturePinch=null;
 try{const stored=Number(localStorage.getItem(key));if(Number.isFinite(stored)&&stored>=minimum&&stored<=maximum)scale=stored;}catch{}
 function persist(){try{localStorage.setItem(key,String(scale));}catch{}}
 function apply(value,anchorY=null){
  if(!Number.isFinite(value))return;
  const next=Math.max(minimum,Math.min(maximum,value)),rect=editor.getBoundingClientRect();
  const fraction=!Number.isFinite(anchorY)?null:(anchorY-rect.top)/Math.max(1,rect.height);
  scale=next;document.documentElement.style.setProperty('--text-scale',String(scale));
  $('#text-size-reset').textContent=Math.round(scale*100)+'%';
  $('#text-smaller').disabled=scale<=minimum;$('#text-larger').disabled=scale>=maximum;
  if(fraction!==null){const after=editor.getBoundingClientRect();window.scrollBy({top:after.top+fraction*after.height-anchorY,behavior:'instant'});}
 }
 function flush(){if(frame!==null)cancelAnimationFrame(frame);frame=null;if(pending){const value=pending;pending=null;apply(value.scale,value.y);}}
 function queue(value,y){pending={scale:value,y};if(frame===null)frame=requestAnimationFrame(()=>{frame=null;flush();});}
 function begin(){clearTimeout(releaseTimer);editorPinching=true;flush();return scale;}
 function end(){flush();persist();releaseTimer=setTimeout(()=>{editorPinching=false;},250);}
 function available(){return !editor.disabled&&!$('#start-overlay').open&&!document.querySelector('dialog:modal');}
 function step(amount){flush();apply(Math.round((scale+amount)*100)/100);persist();}
 $('#text-smaller').onclick=()=>step(-.1);$('#text-larger').onclick=()=>step(.1);
 $('#text-size-reset').onclick=()=>{flush();apply(1);persist();};
 for(const button of document.querySelectorAll('.text-size-controls button'))button.addEventListener('pointerdown',event=>{if(document.activeElement===editor)event.preventDefault();});
 editor.addEventListener('wheel',event=>{
  if(!event.ctrlKey||!available())return;
  if(touchCount||touchBlocked)return;
  event.preventDefault();if(gesturePinch)return;
  const delta=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?innerHeight:1);
  queue((pending?.scale??scale)*Math.exp(-delta*.01),event.clientY);
  clearTimeout(saveTimer);saveTimer=setTimeout(()=>{flush();persist();},150);
 },{passive:false});
 function touches(event){
  const a=event.touches[0],b=event.touches[1];
  return {distance:Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY),y:(a.clientY+b.clientY)/2};
 }
 // WebKit can deliver gesturestart before the second touchstart. Track
 // fingers for the whole document, including a third finger outside the editor.
 let touchCount=0,touchBlocked=false;
 function cancelTouchPinch(){
  const pinch=touchPinch;touchPinch=null;
  if(!pinch?.active)return;
  if(frame!==null)cancelAnimationFrame(frame);
  frame=null;pending=null;
  if(scale!==pinch.scale){
   apply(pinch.scale);
   window.scrollTo({left:pinch.x,top:pinch.y,behavior:'instant'});
  }
  end();
 }
 for(const name of ['touchstart','touchmove','touchend','touchcancel']){
  document.addEventListener(name,event=>{
   touchCount=event.touches.length;
   if(touchCount&&gesturePinch){gesturePinch=null;end();}
   if(touchCount>2||name==='touchcancel'){
    touchBlocked=true;cancelTouchPinch();
   }
   if(touchCount<2&&touchPinch){
    const active=touchPinch.active;touchPinch=null;
    if(active)end();
   }
   if(!touchCount)touchBlocked=false;
  },{capture:true,passive:true});
 }
 editor.addEventListener('touchstart',event=>{
  if(touchBlocked||event.touches.length!==2||!available())return;
  const point=touches(event);
  touchPinch={distance:Math.max(1,point.distance),active:false};
 },{passive:true});
 editor.addEventListener('touchmove',event=>{
  if(!touchPinch||touchBlocked||event.touches.length!==2||!available())return;
  const point=touches(event);
  if(!touchPinch.active){
   // Allow the initial contacts to land without consuming system gestures.
   if(Math.abs(point.distance-touchPinch.distance)<6||!event.cancelable)return;
   Object.assign(touchPinch,{active:true,scale:begin(),x:window.scrollX,y:window.scrollY});
  }
  event.preventDefault();
  queue(touchPinch.scale*point.distance/touchPinch.distance,point.y);
 },{passive:false});
 editor.addEventListener('gesturestart',event=>{
  if(touchCount||touchBlocked||!available())return;
  event.preventDefault();gesturePinch={scale:begin()};
 },{passive:false});
 editor.addEventListener('gesturechange',event=>{
  if(touchCount||touchBlocked||!gesturePinch)return;event.preventDefault();
  if(gesturePinch&&Number.isFinite(event.scale))queue(gesturePinch.scale*event.scale,event.clientY);
 },{passive:false});
 editor.addEventListener('gestureend',event=>{
  if(touchCount||touchBlocked||!gesturePinch)return;event.preventDefault();
  if(gesturePinch){gesturePinch=null;end();}
 },{passive:false});
 window.addEventListener('pagehide',()=>{rememberDocumentView();flush();persist();});
 apply(scale);
}
configureTextSize();
const wrapLinesKey='plaintext.wrapLines';
function setLineWrapping(enabled){
 $('#editor').setAttribute('wrap',enabled?'soft':'off');
 $('#wrap-lines').setAttribute('aria-pressed',String(enabled));
 if(enabled)$('#editor').scrollLeft=0;
}
let wrapLines=true;
try{wrapLines=localStorage.getItem(wrapLinesKey)!=='false';}catch{}
setLineWrapping(wrapLines);
$('#wrap-lines').onclick=()=>{
 wrapLines=!wrapLines;setLineWrapping(wrapLines);
 try{localStorage.setItem(wrapLinesKey,String(wrapLines));}catch{}
};
function contentTopLimit(){
 const bar=$('#find-bar'),base=document.documentElement.dataset.rail?0:$('.document-toolbar').getBoundingClientRect().bottom;
 return Math.max(base,bar.hidden?0:bar.getBoundingClientRect().bottom)+12;
}
const find=(()=>{
 const editor=$('#editor'),bar=$('#find-bar'),input=$('#find-input'),count=$('#find-status'),root=document.documentElement;
 const overlay=document.createElement('div');overlay.id='find-highlights';overlay.setAttribute('aria-hidden','true');editor.after(overlay);
 let matches=[],query='',current=-1,origin={start:0,end:0,direction:'none'},folded=null,frame=null;
 const isOpen=()=>!bar.hidden;
 function foldText(text){
  const chunks=[],starts=[],ends=[];
  for(let i=0;i<text.length;){
   const code=text.codePointAt(i),size=code>0xffff?2:1;
   let folded;
   if(code<128)folded=code>=65&&code<=90?String.fromCharCode(code+32):text[i];
   else folded=text.slice(i,i+size).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
   for(let k=0;k<folded.length;k++){starts.push(i);ends.push(i+size);}
   chunks.push(folded);i+=size;
  }
  return {source:text,text:chunks.join(''),starts,ends};
 }
 function compute(){
  query=input.value;matches=[];current=-1;
  const text=editor.value,needle=foldText(query).text;
  if(!needle)return;
  if(folded?.source!==text)folded=foldText(text);
  for(let at=folded.text.indexOf(needle);at>=0;at=folded.text.indexOf(needle,at+needle.length)){
   const start=folded.starts[at];let end=folded.ends[at+needle.length-1];
   while(end<text.length&&/\p{M}/u.test(text[end]))end++;
   if(matches.length&&start<matches[matches.length-1].end)continue;
   matches.push({start,end});
  }
  current=selectedIndex();
 }
 function selectedIndex(){
  const start=editor.selectionStart,end=editor.selectionEnd;
  let low=0,high=matches.length;
  while(low<high){const middle=(low+high)>>1;if(matches[middle].start<start)low=middle+1;else high=middle;}
  return matches[low]?.start===start&&matches[low].end===end?low:-1;
 }
 function updateStatus(){
  count.textContent=!query?'':!matches.length?'No matches':current>=0?`${current+1} of ${matches.length}`:matches.length===1?'1 match':`${matches.length} matches`;
  $('#find-previous').disabled=$('#find-next').disabled=!matches.length;
 }
 function render(){
  if(frame!==null){cancelAnimationFrame(frame);frame=null;}
  if(!isOpen()||!matches.length){overlay.removeAttribute('style');overlay.replaceChildren();return;}
  const style=getComputedStyle(editor);
  overlay.removeAttribute('style');
  for(const name of style)overlay.style.setProperty(name,style.getPropertyValue(name));
  const bounds=editor.getBoundingClientRect();
  Object.assign(overlay.style,{display:'block',position:'relative',flex:'none',width:bounds.width+'px',height:bounds.height+'px',
   minHeight:'0',maxHeight:'none',margin:'0',marginTop:-bounds.height+'px',overflow:'hidden',pointerEvents:'none',background:'transparent',color:'transparent',webkitTextFillColor:'transparent',borderColor:'transparent',boxShadow:'none',outline:'none',zIndex:'1',transform:'none'});
  for(const name of ['font-size','line-height']){
   const wanted=parseFloat(style.getPropertyValue(name));
   for(let attempt=0;attempt<2;attempt++){
    const actual=parseFloat(getComputedStyle(overlay).getPropertyValue(name)),specified=parseFloat(overlay.style.getPropertyValue(name));
    if(!(wanted>0&&actual>0&&specified>0)||Math.abs(actual-wanted)<0.01)break;
    overlay.style.setProperty(name,specified*wanted/actual+'px');
   }
  }
  const text=editor.value,fragment=document.createDocumentFragment();let last=0;
  for(const [index,match] of matches.entries()){
   fragment.append(text.slice(last,match.start));
   const mark=document.createElement('mark');mark.textContent=text.slice(match.start,match.end);
   if(index===current)mark.className='current';
   fragment.append(mark);last=match.end;
  }
  fragment.append(text.slice(last)+'​');
  overlay.replaceChildren(fragment);overlay.scrollLeft=editor.scrollLeft;
 }
 function schedule(){if(isOpen()&&frame===null)frame=requestAnimationFrame(()=>{frame=null;render();});}
 function reveal(){
  const mark=overlay.querySelector('mark.current');if(!mark)return;
  if(editor.getAttribute('wrap')==='off'){
   const bounds=editor.getBoundingClientRect(),rect=mark.getBoundingClientRect(),inset=32;
   if(rect.left<bounds.left+inset)editor.scrollLeft-=bounds.left+inset-rect.left;
   else if(rect.right>bounds.right-inset)editor.scrollLeft+=rect.right-bounds.right+inset;
   overlay.scrollLeft=editor.scrollLeft;
  }
  const rect=mark.getBoundingClientRect(),viewport=window.visualViewport;
  const top=contentTopLimit(),bottom=(viewport?viewport.offsetTop+viewport.height:innerHeight)-12;
  if(rect.top<top||rect.bottom>bottom)window.scrollBy({top:rect.top-(top+Math.max(0,(bottom-top-rect.height)/2)),behavior:'instant'});
 }
 function select(index){
  current=index;const match=matches[index];
  editor.setSelectionRange(match.start,match.end,'forward');
  render();reveal();updateStatus();
 }
 function restoreOrigin(){
  const length=editor.value.length;
  editor.setSelectionRange(Math.min(origin.start,length),Math.min(origin.end,length),origin.direction);
  current=-1;render();updateStatus();
 }
 function searchFromOrigin(){
  compute();
  if(!matches.length){restoreOrigin();return;}
  const index=matches.findIndex(match=>match.start>=origin.start);
  select(index<0?0:index);
 }
 function captureOrigin(){origin={start:editor.selectionStart,end:editor.selectionEnd,direction:editor.selectionDirection};}
 function setVisible(visible){
  if(isOpen()===visible)return;
  const before=bar.hidden?0:bar.offsetHeight;
  bar.hidden=!visible;root.toggleAttribute('data-find',visible);
  const after=bar.hidden?0:bar.offsetHeight;
  if(window.scrollY>0)window.scrollBy({top:after-before,behavior:'instant'});
 }
 function seedFromSelection(){
  const selected=editor.value.slice(editor.selectionStart,editor.selectionEnd);
  if(selected&&!/[\r\n]/.test(selected))input.value=selected;
 }
 function open(seed){
  if(editor.disabled)return;
  const wasOpen=isOpen();
  if(!wasOpen||document.activeElement!==input)captureOrigin();
  if(seed&&document.activeElement!==input)seedFromSelection();
  setVisible(true);
  input.focus({preventScroll:true});input.select();
  if(!wasOpen||input.value!==query||selectedIndex()<0)searchFromOrigin();
  else{current=selectedIndex();render();updateStatus();}
 }
 function close(){
  if(!isOpen())return;
  const focusEditor=bar.contains(document.activeElement)||document.activeElement===document.body;
  if(frame!==null){cancelAnimationFrame(frame);frame=null;}
  setVisible(false);render();
  if(focusEditor&&!editor.disabled)editor.focus({preventScroll:true});
 }
 function step(direction){
  if(editor.disabled)return;
  if(!input.value){open(false);return;}
  setVisible(true);compute();
  if(!matches.length){render();updateStatus();return;}
  const start=editor.selectionStart,end=editor.selectionEnd;
  let index=current;
  if(index>=0)index=(index+direction+matches.length)%matches.length;
  else if(direction<0){index=matches.findLastIndex(match=>match.start<start);if(index<0)index=matches.length-1;}
  else{index=matches.findIndex(match=>match.start>=end);if(index<0)index=0;}
  select(index);
  origin={start:matches[index].start,end:matches[index].end,direction:'forward'};
 }
 function useSelection(){
  if(editor.disabled)return;
  seedFromSelection();
  if(isOpen()){captureOrigin();searchFromOrigin();}
  else{compute();updateStatus();}
 }
 function contentChanged(){
  if(!query)return;
  compute();updateStatus();schedule();
 }
 input.addEventListener('input',()=>{if(isOpen())searchFromOrigin();});
 input.addEventListener('keydown',event=>{
  if(event.key!=='Enter'||event.isComposing||event.metaKey||event.ctrlKey||event.altKey)return;
  event.preventDefault();step(event.shiftKey?-1:1);
 });
 for(const button of [$('#find-previous'),$('#find-next')]){
  button.addEventListener('pointerdown',event=>{if(document.activeElement===input||document.activeElement===editor)event.preventDefault();});
 }
 $('#find-previous').onclick=()=>step(-1);
 $('#find-next').onclick=()=>step(1);
 $('#find-done').onclick=close;
 $('#find-command').onclick=()=>open(true);
 editor.addEventListener('input',()=>{if(isOpen())contentChanged();});
 editor.addEventListener('scroll',()=>{overlay.scrollLeft=editor.scrollLeft;});
 for(const type of ['select','selectionchange','keyup','pointerup','focus','blur']){
  editor.addEventListener(type,()=>{
   if(!isOpen()||!matches.length)return;
   const index=selectedIndex();
   if(index!==current){current=index;updateStatus();schedule();}
  });
 }
 new ResizeObserver(schedule).observe(editor);
 new MutationObserver(schedule).observe(editor,{attributes:true,attributeFilter:['wrap']});
 new MutationObserver(schedule).observe(root,{attributes:true,attributeFilter:['style','data-rail']});
 document.addEventListener('keydown',event=>{
  if(event.defaultPrevented||event.isComposing||editor.disabled)return;
  if(document.querySelector('dialog:modal')||$('#start-overlay').open)return;
  const key=event.key.toLowerCase(),command=(event.metaKey||event.ctrlKey)&&!event.altKey;
  if(command&&!event.shiftKey&&key==='f'){event.preventDefault();open(true);}
  else if(command&&key==='g'){event.preventDefault();step(event.shiftKey?-1:1);}
  else if(event.metaKey&&!event.ctrlKey&&!event.altKey&&!event.shiftKey&&key==='e'){event.preventDefault();useSelection();}
  else if(event.key==='Escape'&&isOpen()){event.preventDefault();close();}
 });
 return {open,close,isOpen,contentChanged};
})();
function targetName(target){return state.targets.find(t=>t.id===target)?.name || (target==='host'?'Host':'Unavailable container');}
async function api(operation, values={}, context=state){
 const body=EnvironmentBinary.encode(operation,{target:context.target,...values});
 activeRequests++;
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),10000);
 try{
  let response,buffer;
  try{response=await fetch('/api/environments',{method:'POST',headers:{'Content-Type':'application/octet-stream','X-Environment-Request':'1'},body,signal:controller.signal});buffer=await response.arrayBuffer();}
  catch(cause){const error=Error('Waiting for connection.');error.network=true;throw error;}
  if(!response.ok){const error=Error(new TextDecoder().decode(buffer));error.network=response.status>=500;throw error;}
  return EnvironmentBinary.decode(buffer,operation);
 }finally{activeRequests--;clearTimeout(timeout);}
}
async function discover(){
 try{const result=await api('targets');state.targets=result.targets;const select=$('#environment');select.replaceChildren(...result.targets.map(t=>{const option=new Option(t.id==='host'?`Host — ${t.name}`:t.name+(t.state==='running'?'':` · ${t.state}`),t.id);option.disabled=t.state!=='running';return option}));if(!state.targets.some(t=>t.id===state.target))select.add(new Option('Unavailable container',state.target));select.value=state.target;$('#environment-errors').textContent=result.errors.map(e=>`${e.runtime}: ${e.error}`).join(' · ');if(state.active)showPath(state.active);else $('#targetLabel').textContent=targetName(state.target);renderDocument();if(!state.active)void renderRecentFiles()}catch(e){$('#environment-errors').textContent=e.message}
}
function renderDocument(){
 $('#start-screen').hidden=!$('#start-overlay')?.open;
 for(const id of ['start-new','start-open','start-recent'])$('#'+id).disabled=state.replacing;
 for(const button of document.querySelectorAll('.recent-file,.recent-remove'))button.disabled=state.replacing;
 const doc=state.active,dirty=!!(doc?.dirty||doc?.pendingSave),missing=!!doc?.missing;
 const onHost=(doc?.target||state.target)==='host';
 $('#location-target').hidden=onHost;$('.location-separator').hidden=onHost;
 $('.document-toolbar').toggleAttribute('data-preparing-document',state.replacing&&!doc);
 if(!doc){$('#pathLabel').textContent='Untitled';$('#path').title='Save…';}
 const saving=!!doc?.pendingSave&&doc.pendingSave.version===doc.version&&!doc.localError&&!doc.networkError&&!doc.conflict;
 $('#dirty').textContent=missing?'Not on disk':dirty?'Edited':'';
 $('#save').hidden=!dirty&&!missing;
 $('#save').textContent=saving?'Saving…':'Save';
 $('#save').setAttribute('aria-label',saving?'Saving…':'Save');$('#save').title=saving?'Saving…':'Save';
 $('#info-name').textContent=doc?.path.split('/').pop()||'Untitled';
 $('#info-target').textContent=targetName(doc?.target||state.target);
 $('#info-path').textContent=doc?.path||'Not saved to a file';
 for(const field of ['name','target','path'])$('#overflow-info-'+field).textContent=$('#info-'+field).textContent;
 $('#document-menu summary').setAttribute('aria-label',dirty?'Document actions, edited':'Document actions');
 document.documentElement.toggleAttribute('data-edited',dirty);
 $('#review').hidden=!state.active?.conflict;
 $('#editor').disabled=!state.active||state.replacing;
 $('#save').disabled=!doc||state.replacing||saving||(!dirty&&!missing&&!!doc.path);$('#move').disabled=!state.active?.path||state.replacing;
 for(const id of ['home','overflow-home','mobile-location','path','location-target'])$('#'+id).disabled=state.replacing;
 $('#download').disabled=!state.active;
 $('#find-command').disabled=!state.active||state.replacing;
 document.title=(dirty?'• ':'')+(state.active?(state.active.path.split('/').pop()||'Untitled'):'Plaintext');
}
let recentFilesTask=Promise.resolve();
function updateRecentFiles(operation='recents',record={target:'host',path:''}){
 const task=recentFilesTask.then(async()=>{
  const response=await api(operation,{path:record.path},{target:record.target});
  const records=JSON.parse(response.contents);
  if(!Array.isArray(records)||records.some(r=>!r||typeof r.path!=='string'||typeof r.target!=='string'))throw Error('Invalid recent files response');
  return records;
 });
 recentFilesTask=task.catch(()=>{});
 return task;
}
function rememberFile(doc){
 if(!doc.path)return;
 const key=JSON.stringify([doc.target,doc.path]);
 if(doc.recentFileKey===key)return;
 doc.recentFileKey=key;
 void updateRecentFiles('rememberRecent',doc).catch(error=>{delete doc.recentFileKey;status('Could not update recent files: '+error.message);});
}
async function removeRecentFile(record){
 try{await updateRecentFiles('removeRecent',record);await renderRecentFiles();}
 catch(error){status('Could not remove recent file: '+error.message);}
}
async function renderRecentFiles(){
 let records;
 try{records=await updateRecentFiles();}
 catch(error){status('Could not load recent files: '+error.message);return;}
 if(state.active&&!$('#start-overlay').open)return;
 $('#recent-files').replaceChildren(...records.slice(0,30).map(record=>{
  const row=document.createElement('div'),button=document.createElement('button'),name=document.createElement('strong'),detail=document.createElement('span'),remove=document.createElement('button');
  row.className='recent-row';
  button.className='recent-file';button.disabled=state.replacing;
  name.textContent=record.path.split('/').pop();detail.textContent=targetName(record.target)+' · '+record.path;
  button.title=detail.textContent;button.append(name,detail);
  button.onclick=()=>load(record.path,{target:record.target});
  remove.className='recent-remove';remove.textContent='×';remove.title='Remove from recents';remove.setAttribute('aria-label','Remove '+name.textContent+' from recents');remove.disabled=state.replacing;
  remove.onclick=()=>removeRecentFile(record);row.append(button,remove);return row;
 }));
 $('#recent-empty').hidden=records.length>0;
}
function documentURL(doc){return '?'+new URLSearchParams({file:doc.path,target:doc.target,draft:doc.id}).toString().replace(/%2F/gi,'/');}
function showPath(doc){rememberFile(doc);$('#targetLabel').textContent=targetName(doc.target);const label=$('#pathLabel');label.replaceChildren();const parts=doc.path.split('/').filter(Boolean);const filename=document.createElement('strong');filename.textContent=parts.pop()||'Untitled';if(parts.length||doc.path.startsWith('/')){const parent=document.createElement('span');parent.className='parent-path';parent.textContent=(doc.path.startsWith('/')?'/':'')+(parts.length?parts.join('/')+'/':'');label.append(parent)}label.append(filename);$('#path').title='Move, rename, or duplicate… — '+(doc.path||'Untitled');if(new URLSearchParams(location.search).get('draft')===doc.id)history.replaceState(null,'',documentURL(doc));}
let fileNotifications=null;
function updateFileNotifications(restart=false){
 const doc=state.active;
 const key=doc?.path&&doc.watching&&!doc.stopped&&!document.hidden?JSON.stringify([doc.id,doc.target,doc.user,doc.path]):null;
 if(!restart&&fileNotifications?.key===key)return;
 fileNotifications?.stream.stop();fileNotifications=null;
 if(!key)return;
 const body=EnvironmentBinary.encode('disk',{target:doc.target,path:doc.path});
 const stream=new PlaintextDrafts.Notifications({
  open:signal=>fetch('/api/watch',{method:'POST',headers:{'Content-Type':'application/octet-stream','X-Environment-Request':'1'},body,signal}),
  changed:()=>{void doc.refresh();}
 });
 fileNotifications={key,stream};void stream.connect();
}
function documentChanged(doc){
 if(state.active!==doc)return;
 const editor=$('#editor');
 if(editor.value!==doc.contents){
  const {selectionStart,selectionEnd,selectionDirection,scrollLeft}=editor;
  const x=window.scrollX,y=window.scrollY;
  editor.value=doc.contents;
  editor.setSelectionRange(Math.min(selectionStart,doc.contents.length),Math.min(selectionEnd,doc.contents.length),selectionDirection);
  editor.scrollLeft=scrollLeft;window.scrollTo(x,y);
  find.contentChanged();
 }
 const locationKey=JSON.stringify([doc.id,doc.path,doc.target,targetName(doc.target)]);
 if(state.locationKey!==locationKey){state.locationKey=locationKey;showPath(doc);}
 updateFileNotifications();
 renderDocument();status([doc.message,recoveryWarning].filter(Boolean).join(' · '));
}
async function createDocument(record, forkIfLocked=true){
 if(documents.has(record.id))return documents.get(record.id);
 let release=null;
 record={...record,id:record.id||crypto.randomUUID()};
 if(navigator.locks){
  const claim=()=>new Promise(resolve=>{
   navigator.locks.request('plaintext-draft-'+record.id,{ifAvailable:true},lock=>{
    if(!lock){resolve(false);return;}
    return new Promise(done=>{release=done;resolve(true);});
   }).catch(()=>resolve(false));
  });
  if(!(await claim())){if(!forkIfLocked)return null;record={...record,id:crypto.randomUUID()};await claim();}
 }else{if(!forkIfLocked)return null;record={...record,id:crypto.randomUUID()};}
 const doc=new PlaintextDrafts.Document(record,{store:drafts,api,changed:documentChanged});
 doc.release=release;documents.set(doc.id,doc);
 await doc.persist();
 return doc;
}
const documentViewsKey='plaintext.document-views';
function documentViewKey(doc){return JSON.stringify(doc.path?[storageUser,doc.target,doc.path]:[storageUser,'draft',doc.id]);}
function readDocumentViews(){try{const views=JSON.parse(localStorage.getItem(documentViewsKey)||'[]');return Array.isArray(views)?views:[];}catch{return [];}}
function rememberDocumentView(doc=state.active){
 if(!doc||state.active!==doc||updateFrozen)return;
 const editor=$('#editor'),key=documentViewKey(doc);
 const view={key,start:editor.selectionStart,end:editor.selectionEnd,direction:editor.selectionDirection,x:window.scrollX,y:window.scrollY,left:editor.scrollLeft};
 try{localStorage.setItem(documentViewsKey,JSON.stringify([view,...readDocumentViews().filter(v=>v?.key!==key)].slice(0,200)));}catch{}
}
function restoreDocumentView(doc){
 const editor=$('#editor'),view=readDocumentViews().find(v=>v?.key===documentViewKey(doc));
 if(!view){editor.setSelectionRange(0,0);window.scrollTo(0,0);return;}
 const length=editor.value.length;
 editor.setSelectionRange(Math.min(view.start,length),Math.min(view.end,length),view.direction);
 editor.scrollLeft=view.left;window.scrollTo(view.x,view.y);
}
function activate(doc){delete doc.recentFileKey;state.active?.setWatching(false);state.active=doc;doc.setWatching(!document.hidden);state.target=doc.target;find.close();$('#editor').value=doc.contents;restoreDocumentView(doc);documentChanged(doc);doc.resume();}
let navigationVersion=0,navigationTask=Promise.resolve();
function currentRoute(){
 const parameters=new URLSearchParams(location.search);
 return parameters.has('file')||parameters.has('draft')?{path:parameters.get('file')||'',target:parameters.get('target')||'host',draftID:parameters.get('draft')}:null;
}
function navigateRoute(route,mode=state.active?'push':'replace'){
 if(updateFrozen)return Promise.resolve();
 const version=++navigationVersion;
 navigationTask=navigationTask.then(async()=>{
  if(version!==navigationVersion)return;
  state.replacing=true;renderDocument();
  try{
   rememberDocumentView();
   if(state.active&&!(await state.active.persist()))throw Error(state.active.message);
   if(route?.path||route?.draftID)status('Opening…');
   const doc=route?await resolveDocument(route):null;
   if(version!==navigationVersion)return;
   history[mode==='push'?'pushState':'replaceState'](null,'',doc?documentURL(doc):location.pathname);
   $('#document-menu').open=false;$('#document-info').open=false;
   if($('#start-overlay').open)$('#start-overlay').close();
   state.locationKey=null;
   if(doc){activate(doc);}
   else{
    state.active?.setWatching(false);state.active=null;find.close();
    $('#editor').blur();$('#editor').value='';
    updateFileNotifications();renderDocument();status('');window.scrollTo(0,0);
    showStartOverlay(true);
    await renderRecentFiles();
   }
  }catch(error){
   if(version===navigationVersion){
    history.replaceState(null,'',state.active?documentURL(state.active):location.pathname);
    status(error.message);
   }
  }finally{state.replacing=false;renderDocument();}
 });
 return navigationTask;
}
function newDocument(){return navigateRoute({path:'',target:state.active?.target||state.target});}
function load(path, context={target:state.target}, draftID=null){
 if(state.active?.path===path&&state.active.target===context.target&&(!draftID||state.active.id===draftID)){if($('#start-overlay').open)$('#start-overlay').close();return;}
 return navigateRoute({path,target:context.target,draftID});
}
window.addEventListener('popstate',()=>{void navigateRoute(currentRoute(),'replace');});
async function localRecords(){
 try{return(await drafts.all()).filter(record=>record.user===storageUser).sort((a,b)=>b.updatedAt-a.updatedAt);}
 catch(e){recoveryWarning='Local recovery unavailable: '+e.message;return [];}
}
async function resolveDocument({path,target,draftID}){
 const existing=draftID&&documents.get(draftID);
 if(existing&&existing.target===target)return existing;
 const records=await localRecords();
 const local=draftID?records.find(d=>d.id===draftID&&d.target===target):path?records.find(d=>d.path===path&&d.target===target):null;
 if(local)return createDocument(local);
 if(!path)return createDocument({target,user:storageUser});
 const result=await api('state',{path},{target});
 return createDocument({target,user:storageUser,path:result.path,contents:result.contents,revision:result.revision,dirty:result.dirty,conflict:result.draftConflict,draftRevision:result.draftRevision,remoteVersion:0});
}
async function save(doc=state.active){
 if(!doc)return false;
 if(doc.conflict){await reviewChanges();return false;}
 let path=doc.path;
 if(!path){showSavePicker(doc);return false;}
 return doc.requestSave(path);
}
function downloadDocument(){
 const doc=state.active;if(!doc)return;
 const url=URL.createObjectURL(new Blob([doc.contents],{type:'text/plain;charset=utf-8'}));
 const link=document.createElement('a');link.href=url;link.download=doc.path.split('/').pop()||'Untitled.txt';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
async function recoverDraft(){
 const records=await localRecords();
 const dialog=document.createElement('dialog');dialog.className='recovery-dialog';
 const heading=document.createElement('h3');heading.textContent='Drafts saved on this device';dialog.append(heading);
 const list=document.createElement('div');list.className='recovery-list';
 for(const record of records){
  const button=document.createElement('button');button.textContent=(record.path||'Untitled')+' — '+targetName(record.target)+' · '+new Date(record.updatedAt).toLocaleString()+(record.pendingSave?' · Save queued':record.dirty?' · Edited':'');
  button.onclick=()=>{dialog.close();void load(record.path,{target:record.target},record.id);};list.append(button);
 }
 if(!records.length)list.textContent=recoveryWarning||'No drafts saved on this device yet.';
 const close=document.createElement('button');close.textContent='Close';close.onclick=()=>dialog.close();
 dialog.append(list,close);dialog.onclose=()=>dialog.remove();document.body.append(dialog);dialog.showModal();
}
async function reviewChanges(){
 const doc=state.active;if(!doc?.path)return;
 try{
  const shared=await api('state',{path:doc.path},doc);
  const disk=shared.dirty?await api('disk',{path:doc.path},doc):shared;
  const dialog=document.createElement('dialog');dialog.className='conflict-dialog';
  const heading=document.createElement('h3');heading.textContent='Changes were made on another device';
  const comparison=document.createElement('div');comparison.className='comparison';
  for(const [label,text] of [['Your draft',doc.contents],...(shared.dirty?[['Shared draft',shared.contents]]:[]),['Saved file',disk.contents]]){
   const panel=document.createElement('label');panel.textContent=label;const area=document.createElement('textarea');area.readOnly=true;area.value=text;panel.append(area);comparison.append(panel);
  }
  const explanation=document.createElement('p');explanation.textContent=shared.dirty?'You can keep your draft, save a copy, or discard your draft and the shared draft to use the saved file. Discarding does not change the saved file.':'You can keep your draft, save a copy, or discard your draft to use the saved file. Discarding does not change the saved file.';
  const actions=document.createElement('div');actions.className='conflict-actions';
  for(const [title,action] of [['Keep my draft',()=>{}],[shared.dirty?'Discard drafts and use saved file':'Discard my draft and use saved file',()=>doc.discardConflict(disk.revision,shared.draftRevision)],['Save a copy…',()=>showSavePicker(doc,true)],['Replace server file with my draft',()=>doc.resolveConflict(disk.revision,shared.draftRevision)]]){
   const button=document.createElement('button');button.textContent=title;button.onclick=async()=>{
    const buttons=[...actions.querySelectorAll('button')];buttons.forEach(item=>item.disabled=true);
    try{await action();dialog.close();}catch(error){explanation.textContent=error.message;buttons.forEach(item=>item.disabled=false);}
   };actions.append(button);
  }
  dialog.append(heading,explanation,comparison,actions);dialog.onclose=()=>dialog.remove();document.body.append(dialog);dialog.showModal();
 }catch(e){status('Your draft is kept on this device. Cannot compare the server file: '+e.message);}
}
$('#editor').addEventListener('compositionstart',()=>{if(state.active)state.active.composing=true;});
$('#editor').addEventListener('compositionend',()=>{if(state.active){state.active.composing=false;if(state.active.refreshNeeded)void state.active.refresh();}});
$('#editor').addEventListener('input',()=>{if(state.active&&!state.replacing)state.active.edit($('#editor').value);});
$('#editor').addEventListener('keydown',e=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='s'){e.preventDefault();void save();}else if(e.key==='Tab'){e.preventDefault();const t=e.currentTarget;t.setRangeText('\t',t.selectionStart,t.selectionEnd,'end');t.dispatchEvent(new Event('input'));}});
$('#save').onclick=()=>save();
function positionStartOverlay(){
 const panel=$('#start-overlay');if(!panel.open)return;
 const home=movingDocument?$('#path'):$('#home'),anchor=home.getBoundingClientRect().width?home:$(movingDocument?'#document-info>summary':'#document-menu>summary');
 const rect=anchor.getBoundingClientRect(),viewport=window.visualViewport;
 const left=viewport?.offsetLeft||0,top=viewport?.offsetTop||0;
 const right=left+(viewport?.width||innerWidth),bottom=top+(viewport?.height||innerHeight);
 const side=document.documentElement.dataset.rail;
 const width=Math.min(560,right-left-16-(side?rect.width+12:0));
 let x=side==='left'?rect.right+12:side==='right'?rect.left-width-12:rect.left;
 x=Math.max(left+8,Math.min(x,right-width-8));
 const y=Math.max(top+8,side?rect.top:rect.bottom+12);
 const bottomGap=Math.max(20,(parseFloat(getComputedStyle(panel).getPropertyValue('--popover-safe-bottom'))||0)+12);
 const availableHeight=Math.max(44,bottom-y-bottomGap);
 panel.style.width=width+'px';panel.style.left=x+'px';panel.style.top=y+'px';
 panel.style.maxHeight=availableHeight+'px';
 panel.style.setProperty('--available-height',Math.max(42,availableHeight-2)+'px');
 panel.dataset.pointer=side||'top';
 const pointer=side?rect.top+rect.height/2-y:rect.left+rect.width/2-x;
 panel.style.setProperty('--pointer-offset',Math.max(18,Math.min(pointer,(side?availableHeight:width)-18))+'px');
 panel.style.transformOrigin=side==='right'?'right top':'left top';
}
let startPositionScheduled=false;
function scheduleStartPosition(){
 if(startPositionScheduled)return;
 startPositionScheduled=true;requestAnimationFrame(()=>{startPositionScheduled=false;positionStartOverlay();});
}
for(const event of ['resize','orientationchange'])window.addEventListener(event,scheduleStartPosition);
window.visualViewport?.addEventListener('resize',scheduleStartPosition);
window.visualViewport?.addEventListener('scroll',scheduleStartPosition);
new ResizeObserver(scheduleStartPosition).observe($('.document-toolbar'));
function showStartOverlay(duringNavigation=false){
 const overlay=$('#start-overlay');
 if(overlay.open||(!duringNavigation&&state.replacing))return;
 movingDocument=null;overlay.dataset.mode='open';overlay.setAttribute('aria-label','Open files');$('#move-fields').hidden=$('#name-row').hidden=$('#duplicate').hidden=true;$('#choose').textContent='Open file';$('#picker').setAttribute('aria-labelledby','start-open');
 $('#document-menu').open=false;$('#document-info').open=false;
 selectStartTab('recent');$('#start-overlay-status').textContent='';$('#start-overlay-content').insertBefore($('#start-screen'),$('#start-overlay-status'));$('#start-screen').hidden=false;
 overlay.show();$('#home').setAttribute('aria-expanded','true');positionStartOverlay();void renderRecentFiles();
}
$('#home').onclick=()=>{$('#start-overlay').open?$('#start-overlay').close():showStartOverlay();};$('#overflow-home').onclick=()=>showStartOverlay();
document.addEventListener('keydown',event=>{
 if(event.key==='Escape'&&$('#start-overlay').open&&!document.querySelector('dialog:modal')){
  event.preventDefault();$('#start-overlay').close();(movingDocument?$('#path'):$('#home')).focus({preventScroll:true});
 }
});
$('#start-overlay').addEventListener('close',()=>{
 if($('#start-overlay').open)return;
 $('#home').setAttribute('aria-expanded','false');$('#path').setAttribute('aria-expanded','false');movingDocument=null;
 state.pickerVersion++;state.target=state.active?.target||state.target;
 document.querySelector('main').prepend($('#start-screen'));renderDocument();
 if(!state.active&&!state.replacing)void newDocument();
});
$('#recover').onclick=recoverDraft;$('#download').onclick=downloadDocument;$('#review').onclick=reviewChanges;
async function moveDocument(){
 const doc=state.active;if(!doc)return;
 if($('#start-overlay').open&&movingDocument){$('#start-overlay').close();return;}
 if(!doc.path){await save(doc);return;}
 if(doc.dirty||doc.pendingSave){status('Save this file and wait for confirmation before moving it.');return;}
 showStartOverlay();movingDocument=doc;$('#move-heading').textContent='Move or duplicate';$('#start-overlay').dataset.mode='move';$('#start-overlay').setAttribute('aria-label','Move or duplicate file');
 $('#home').setAttribute('aria-expanded','false');$('#path').setAttribute('aria-expanded','true');
 $('#move-fields').hidden=$('#name-row').hidden=$('#duplicate').hidden=false;$('#move-name').value=doc.path.split('/').pop();$('#choose').textContent='Move';
 $('#picker').setAttribute('aria-labelledby','move-heading');selectStartTab('open');
 state.target=doc.target;positionStartOverlay();
 void pickerLoad(doc.path.slice(0,doc.path.lastIndexOf('/'))||'/');
}
function showSavePicker(doc=state.active,copy=false){
 if(!doc)return;
 showStartOverlay();movingDocument=doc;
 const overlay=$('#start-overlay');overlay.dataset.mode=copy?'copy':'save';overlay.setAttribute('aria-label',copy?'Save a copy':'Save text file');
 $('#move-heading').textContent=copy?'Save a copy':'Save text file';$('#move-fields').hidden=$('#name-row').hidden=false;$('#duplicate').hidden=true;
 $('#move-name').value=copy?(doc.path.split('/').pop()||'Untitled.txt')+'.copy':doc.path.split('/').pop()||'Untitled.txt';
 $('#choose').textContent='Save';$('#picker').setAttribute('aria-labelledby','move-heading');
 $('#home').setAttribute('aria-expanded','false');$('#path').setAttribute('aria-expanded','true');
 state.target=doc.target;$('#environment').value=state.target;selectStartTab('open');positionStartOverlay();
 void pickerLoad(doc.path?doc.path.slice(0,doc.path.lastIndexOf('/'))||'/':'~');
}
function updatePickerAction(){
 if(!movingDocument){$('#choose').disabled=!state.pickerSelected||state.pickerSelected.directory;return;}
 const name=$('#move-name').value;
 $('#choose').disabled=$('#duplicate').disabled=state.replacing||!state.pickerReady||!name.trim()||name==='.'||name==='..'||name.includes('/')||name.includes('\0');
}
async function confirmMove(){
 const doc=movingDocument;if(!doc||$('#choose').disabled)return;
 const mode=$('#start-overlay').dataset.mode;
 if(mode==='save'||mode==='copy'){
  if(doc!==state.active)return;
  const destination=state.pickerPath.replace(/\/$/,'')+'/'+$('#move-name').value,target=state.target;
  state.replacing=true;updatePickerAction();
  try{if(await doc.saveTo(destination,target,mode==='copy'))$('#start-overlay').close();else $('#start-overlay-status').textContent=doc.localError||'Could not save this draft.';}
  catch(e){$('#start-overlay-status').textContent=e.message;}
  finally{state.replacing=false;renderDocument();updatePickerAction();}
  return;
 }
 if(doc!==state.active||doc.dirty||doc.pendingSave){$('#start-overlay-status').textContent='Save this file before moving it.';return;}
 const destination=state.pickerPath.replace(/\/$/,'')+'/'+$('#move-name').value;
 if(destination===doc.path){$('#start-overlay').close();return;}
 state.replacing=true;renderDocument();updatePickerAction();$('#move-name').disabled=true;
 try{
  const result=await api('move',{path:doc.path,destination,revision:doc.revision},doc);
  doc.path=result.path;doc.recentFileKey=JSON.stringify([doc.target,doc.path]);doc.draftRevision='missing';await doc.persist();documentChanged(doc);$('#start-overlay').close();
 }catch(e){$('#start-overlay-status').textContent=e.message;}
 finally{state.replacing=false;$('#move-name').disabled=false;renderDocument();updatePickerAction();}
}
function duplicateName(name,taken){
 const dot=name.lastIndexOf('.'),base=dot>0?name.slice(0,dot):name,extension=dot>0?name.slice(dot):'';
 for(let index=1;;index++){const candidate=base+(index===1?' copy':' copy '+index)+extension;if(!taken.has(candidate))return candidate;}
}
async function duplicateDocument(){
 const doc=movingDocument;if(!doc||$('#duplicate').disabled)return;
 if(doc!==state.active||doc.dirty||doc.pendingSave){$('#start-overlay-status').textContent='Save this file before duplicating it.';return;}
 const folder=state.pickerPath.replace(/\/$/,''),target=state.target;
 state.replacing=true;renderDocument();updatePickerAction();$('#move-name').disabled=true;
 try{
  const listing=await api('list',{path:state.pickerPath},doc);
  const taken=new Set(listing.entries.map(entry=>entry.name));
  let name=$('#move-name').value;
  if(folder+'/'+name===doc.path)name=duplicateName(name,taken);
  else if(taken.has(name))throw Error('“'+name+'” already exists in this folder.');
  if(!await doc.saveTo(folder+'/'+name,target,true))throw Error(doc.localError||'Could not duplicate this file.');
  $('#start-overlay').close();
 }catch(e){$('#start-overlay-status').textContent=e.message;}
 finally{state.replacing=false;$('#move-name').disabled=false;renderDocument();updatePickerAction();}
}
$('#duplicate').onclick=e=>{e.preventDefault();void duplicateDocument();};
$('#move-name').addEventListener('input',updatePickerAction);
$('#move-name').addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();void confirmMove();}});
$('#move').onclick=()=>{$('#document-info').open=false;void moveDocument();};$('#path').onclick=moveDocument;
const pickerSelection={entries:[],selected:null,typeaheadPrefix:'',typeaheadLastUpdated:0,parent:null};
function pickerSelectedIndex(){return pickerSelection.selected?pickerSelection.entries.findIndex(entry=>entry.path===pickerSelection.selected.path):-1;}
function selectPickerIndex(index){
 if(!pickerSelection.entries.length)return;
 index=Math.max(0,Math.min(index,pickerSelection.entries.length-1));
 const list=$('#pickerRows'),entry=pickerSelection.entries[index];
 for(const [i,row] of [...list.children].entries()){row.classList.toggle('selected',i===index);row.setAttribute('aria-selected',String(i===index));}
 const row=list.children[index];list.setAttribute('aria-activedescendant',row.id);
 state.pickerSelected=entry;pickerSelection.selected=entry;updatePickerAction();
 list.focus({preventScroll:true});row.scrollIntoView({block:'nearest'});
}
function resetTypeahead(){pickerSelection.typeaheadPrefix='';pickerSelection.typeaheadLastUpdated=0}
function selectEntryMatchingPrefix(prefix,startingAfterSelection){if(!prefix)return false;const selected=pickerSelectedIndex(),start=startingAfterSelection?(selected<0?0:selected+1):0;for(let offset=0;offset<pickerSelection.entries.length;offset++){const index=(start+offset)%pickerSelection.entries.length;if(pickerSelection.entries[index].name.toLocaleLowerCase().startsWith(prefix)){selectPickerIndex(index);return true}}return false}
function handleTypeahead(text){if(!pickerSelection.entries.length)return;const now=Date.now();if(pickerSelection.typeaheadLastUpdated&&now-pickerSelection.typeaheadLastUpdated>1000)pickerSelection.typeaheadPrefix='';pickerSelection.typeaheadLastUpdated=now;pickerSelection.typeaheadPrefix+=text.toLocaleLowerCase();if(selectEntryMatchingPrefix(pickerSelection.typeaheadPrefix,false))return;pickerSelection.typeaheadPrefix=text.toLocaleLowerCase();selectEntryMatchingPrefix(pickerSelection.typeaheadPrefix,true)}
function typeaheadText(key){return key&&![...key].some(character=>/[\u0000-\u001f\u007f-\u009f\r\n]/u.test(character))&&[...key].length===1?key:null}
document.addEventListener('keydown',event=>{
 if(!$('#start-overlay').open||$('#picker').hidden||state.replacing||event.defaultPrevented||event.isComposing||event.metaKey||event.ctrlKey||event.altKey||event.target.closest('input,textarea,select,[contenteditable="true"]'))return;
 if(event.target.closest('#pickerPath')&&[' ','Enter'].includes(event.key))return;
 const index=pickerSelectedIndex(),inList=event.target===$('#pickerRows');
 if(event.key==='ArrowUp'||event.key==='ArrowDown'){
  event.preventDefault();resetTypeahead();selectPickerIndex(index<0?(event.key==='ArrowUp'?pickerSelection.entries.length-1:0):index+(event.key==='ArrowUp'?-1:1));
 }else if(event.key==='Enter'&&inList&&index>=0){
  event.preventDefault();const entry=pickerSelection.entries[index];entry.directory?pickerLoad(entry.path):choose(entry.path);
 }else if(event.key==='Backspace'&&inList&&pickerSelection.parent){event.preventDefault();pickerLoad(pickerSelection.parent);}
 else{const text=typeaheadText(event.key);if(text){event.preventDefault();handleTypeahead(text);}}
});
function pickerBreadcrumbs(path){
 const drive=/^[A-Za-z]:\//.exec(path);
 if(!path.startsWith('/')&&!drive)return [{name:path,path}];
 const share=/^\/\/[^/]+\/[^/]+\/?/.exec(path);
 const root=drive?drive[0]:share?share[0]:'/';const segments=[{name:root,path:root}];let parent=root.replace(/\/$/,'');
 for(const name of path.slice(root.length).split('/').filter(Boolean)){parent+='/'+name;segments.push({name,path:parent});}
 return segments;
}
function renderPickerBreadcrumbs(path,restoreFocus){
 const nav=$('#pickerPath'),segments=pickerBreadcrumbs(path);
 nav.replaceChildren(...segments.flatMap((segment,index)=>{
  const button=document.createElement('button');button.type='button';button.textContent=segment.name;button.title=segment.path;
  button.setAttribute('aria-label',segment.path==='/'?'Root folder':segment.path);
  if(index===segments.length-1)button.setAttribute('aria-current','location');
  button.onclick=()=>{if(index!==segments.length-1)void pickerLoad(segment.path);};
  if(!index)return [button];
  const separator=document.createElement('span');separator.className='breadcrumb-separator';separator.textContent='›';separator.setAttribute('aria-hidden','true');
  return [separator,button];
 }));
 requestAnimationFrame(()=>{
  if(nav.lastElementChild?.getAttribute('aria-label')!==(path==='/'?'Root folder':path))return;
  nav.scrollLeft=nav.scrollWidth;
  if(restoreFocus&&$('#start-overlay').open&&document.activeElement===document.body)nav.lastElementChild?.focus({preventScroll:true});
 });
}
$('#pickerPath').addEventListener('keydown',event=>{
 if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
 const buttons=[...$('#pickerPath').querySelectorAll('button')],index=buttons.indexOf(event.target);if(index<0)return;
 event.preventDefault();event.stopPropagation();
 const next=event.key==='Home'?0:event.key==='End'?buttons.length-1:Math.max(0,Math.min(buttons.length-1,index+(event.key==='ArrowRight'?1:-1)));
 buttons[next].focus({preventScroll:true});buttons[next].scrollIntoView({block:'nearest',inline:'nearest'});
});
async function pickerLoad(path){
 const restoreBreadcrumbFocus=$('#pickerPath').contains(document.activeElement);

 resetTypeahead();pickerSelection.entries=[];pickerSelection.selected=null;pickerSelection.parent=null;
 const version=++state.pickerVersion;state.pickerReady=false;state.pickerSelected=null;$('#choose').disabled=true;$('#pickerRows').replaceChildren();$('#pickerRows').removeAttribute('aria-activedescendant');$('#pickerRows').scrollTop=0;$('#pickerPath').textContent='Loading…';
 try{const value=await api('list',{path});if(version!==state.pickerVersion)return;state.pickerPath=value.path;renderPickerBreadcrumbs(value.path,restoreBreadcrumbFocus);
 pickerSelection.parent=value.parent;
 const entries=[...(value.parent?[{name:'..',path:value.parent,directory:true}]:[]),...value.entries.filter(entry=>!movingDocument||entry.directory)];pickerSelection.entries=entries;
 $('#pickerRows').replaceChildren(...entries.map((entry,index)=>{
  const row=document.createElement('div');row.className='picker-row';row.id='picker-row-'+index;row.setAttribute('role','option');row.setAttribute('aria-selected','false');
  const icon=document.createElement('span');icon.textContent=entry.directory?'📁':'📄';icon.setAttribute('aria-hidden','true');
  const text=document.createElement('span');text.textContent=entry.name;row.append(icon,text);
  row.onclick=()=>{resetTypeahead();if(entry.directory){$('#pickerRows').focus({preventScroll:true});pickerLoad(entry.path);}else selectPickerIndex(index);};
  row.ondblclick=()=>{if(!entry.directory)choose(entry.path);};return row;
 }));
 state.pickerReady=true;updatePickerAction();
 }catch(e){if(version===state.pickerVersion){$('#pickerRows').replaceChildren();$('#pickerPath').textContent=e.message;}}
}
function selectStartTab(tab){
 resetTypeahead();
 for(const name of ['recent','open']){
  const selected=name===tab,button=$('#start-'+name);
  button.setAttribute('aria-selected',String(selected));button.tabIndex=selected?0:-1;
 }
 $('#recent-panel').hidden=tab!=='recent';$('#picker').hidden=tab!=='open';
 $('#start-overlay').dataset.tab=tab;
 scheduleStartPosition();
}
function openPicker(){
 showStartOverlay();selectStartTab('open');
 state.target=state.active?.target||state.target;$('#environment').value=state.target;
 const path=state.active?.path;pickerLoad(path&&path.includes('/')?path.slice(0,path.lastIndexOf('/'))||'/':'~');
}
function choose(path){load(path,{target:state.target});}
$('#start-recent').onclick=()=>{state.pickerVersion++;selectStartTab('recent');};
$('.start-tabs').addEventListener('keydown',event=>{
 if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
 event.preventDefault();
 const tab=event.key==='Home'?'recent':event.key==='End'?'open':$('#start-recent').getAttribute('aria-selected')==='true'?'open':'recent';
 $('#start-'+tab).click();$('#start-'+tab).focus();
});
$('#choose').onclick=e=>{e.preventDefault();if(movingDocument){void confirmMove();return;}if(state.pickerSelected&&!state.pickerSelected.directory)choose(state.pickerSelected.path);};
$('#mobile-location').onclick=()=>state.active&&!state.active.path?showSavePicker():openPicker();
$('#start-open').onclick=openPicker;$('#start-new').onclick=newDocument;
$('#location-target').onclick=()=>state.active&&!state.active.path?showSavePicker():openPicker();
$('#environment').onchange=()=>{state.target=$('#environment').value;pickerLoad('~');};
$('#environment-refresh').onclick=discover;
$('#document-menu').addEventListener('click',e=>{if(e.target.closest('button')&&!e.target.closest('.text-size-controls'))$('#document-menu').open=false;});
for(const id of ['document-menu','document-info']){
 const panel=$('#'+id);
 panel.addEventListener('toggle',()=>{if(panel.open)$('#'+(id==='document-menu'?'document-info':'document-menu')).open=false;});
}
window.addEventListener('beforeunload',e=>{if([...documents.values()].some(doc=>doc.localError||doc.localVersion<doc.version)){e.preventDefault();e.returnValue='';}});
window.addEventListener('focus',()=>{if($('#start-overlay').open)void renderRecentFiles();});
window.addEventListener('online',()=>{if(updateFrozen)return;updateFileNotifications(true);for(const doc of documents.values())doc.resume();void discover();});
document.addEventListener('visibilitychange',()=>{if(updateFrozen)return;if(document.hidden)rememberDocumentView();for(const doc of documents.values()){doc.setWatching(doc===state.active&&!document.hidden);void doc.persist();if(!document.hidden)doc.resume();}updateFileNotifications();});
window.addEventListener('focus',()=>{if(!updateFrozen&&!document.hidden){updateFileNotifications(true);state.active?.resume();}});
window.addEventListener('pagehide',()=>{rememberDocumentView();fileNotifications?.stream.stop();fileNotifications=null;for(const doc of documents.values()){void doc.persist();doc.stop();}});
window.addEventListener('pageshow',event=>{if(event.persisted){state.replacing=false;renderDocument();updateFileNotifications(true);for(const doc of documents.values())doc.resume();if(!state.active)void renderRecentFiles();}});
let shellUpdates=null,updateFrozen=false,updateEpoch=0,bootFinished=false,lastInteraction=0,activeRequests=0;
let updateView=null;
const updateViewKey='plaintext.update-view';
for(const type of ['keydown','pointerdown','beforeinput','compositionstart','compositionend','input']){
 document.addEventListener(type,event=>{
  if(updateFrozen){event.preventDefault();event.stopImmediatePropagation();return;}
  lastInteraction=Date.now();
 },true);
}
async function checkpointForUpdate(){
 if(!bootFinished||state.replacing||activeRequests||Date.now()-lastInteraction<1500||
    document.querySelector('dialog[open]:not(#start-overlay), #start-overlay:modal')||[...documents.values()].some(doc=>doc.composing))return false;
 if(!updateFrozen){
  const editor=$('#editor');
  updateView={url:location.href,id:state.active?.id,openPanel:$('#start-overlay').open,start:editor.selectionStart,end:editor.selectionEnd,
   direction:editor.selectionDirection,x:window.scrollX,y:window.scrollY,left:editor.scrollLeft,focused:document.activeElement===editor};
  updateFrozen=true;document.body.inert=true;
  fileNotifications?.stream.stop();fileNotifications=null;
  for(const doc of documents.values())doc.stop();
 }
 const epoch=updateEpoch;
 const saved=await Promise.all([...documents.values()].map(doc=>doc.persist()));
 if(epoch!==updateEpoch||!updateFrozen)return false;
 if(saved.some(value=>!value)){releaseUpdate();return false;}
 try{sessionStorage.setItem(updateViewKey,JSON.stringify(updateView));}
 catch(error){releaseUpdate();status('Could not preserve the editor for an update: '+error.message);return false;}
 return true;
}
function releaseUpdate(){
 updateEpoch++;
 if(!updateFrozen)return;
 updateFrozen=false;document.body.inert=false;
 if(updateView?.focused)$('#editor').focus({preventScroll:true});
 for(const doc of documents.values())doc.resume();
 updateFileNotifications();
}
function restoreUpdateView(){
 try{
  const value=JSON.parse(sessionStorage.getItem(updateViewKey)||'null');
  sessionStorage.removeItem(updateViewKey);
  if(!value||value.url!==location.href||value.id!==state.active?.id)return;
  const editor=$('#editor');
  editor.setSelectionRange(value.start,value.end,value.direction);
  if(value.focused)editor.focus({preventScroll:true});
  editor.scrollLeft=value.left;window.scrollTo(value.x,value.y);
  if(value.openPanel)showStartOverlay();
 }catch{}
}
async function prepareOfflineShell(){
 if(!('serviceWorker' in navigator))return;
 shellUpdates=new PlaintextDrafts.ShellUpdates({
  workers:navigator.serviceWorker,prepare:checkpointForUpdate,release:releaseUpdate,
  reload:()=>{history.replaceState(null,'',updateView.url);location.reload();},visible:()=>!document.hidden
 });
 await shellUpdates.start();
}
window.addEventListener('focus',()=>shellUpdates?.check());
window.addEventListener('online',()=>shellUpdates?.check());
window.addEventListener('pageshow',()=>shellUpdates?.check());
document.addEventListener('visibilitychange',()=>{if(!document.hidden)shellUpdates?.check();});
$('#editor').disabled=true;renderDocument();
if(!currentRoute())showStartOverlay(true);
void prepareOfflineShell();void discover();
async function boot(){
 await navigateRoute(currentRoute(),'replace');
 for(const record of await localRecords()){
  if(record.pendingSave&&!record.conflict&&!documents.has(record.id)){
   const doc=await createDocument(record,false);
   doc?.resume();
  }
 }
}
void boot().then(()=>{bootFinished=true;restoreUpdateView();shellUpdates?.check();});
})();
