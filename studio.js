
'use strict';
const $=id=>document.getElementById(id),clone=x=>structuredClone(x),pause=()=>new Promise(r=>setTimeout(r,0));
const defaults={title:'My Book Interior',outputMode:'print',pageFit:'fit',w:8.5,h:11,trim:'8.5,11',inside:.5,outside:.3,top:.3,bottom:.3,mirrorMargins:true,dpi:301,quality:0,importDpi:300,ebookPreset:'balanced',ebookTarget:20,ebookSharp:true,numbers:false,numberMode:'overlay',numberPos:'bottom',numberMirror:true,numberAlign:'center',numberFrom:1,numberStart:1,numberSize:10,numberEdge:.35};
let book={settings:clone(defaults),pages:[]},active=0,undo=[],redo=[],zoom=0,dirty=false,job=false,cancelled=false,saveTimer,toastTimer,renderId=0,db=null,restorable=null,dragId=null,editMode='crop',selection=null,dragStart=null,editSource=null;
const pageDefaults=()=>({fit:'inherit',crop:{l:0,t:0,r:0,b:0},erases:[],rotation:0,scale:100,ax:0.5,ay:0.5,hideNumber:false});
const current=()=>book.pages[active];
function toast(msg){$('toast').textContent=msg;$('toast').classList.remove('hidden');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.add('hidden'),4500)}
function pushHistory(){undo.push({settings:clone(book.settings),pages:book.pages.map(p=>({...p,edit:clone(p.edit)})),active});if(undo.length>25)undo.shift();redo=[]}
function snap(){return {settings:clone(book.settings),pages:book.pages.map(p=>({...p,edit:clone(p.edit)})),active}}
function restore(s){book={settings:s.settings,pages:s.pages};active=Math.min(s.active,Math.max(0,book.pages.length-1));sync();changed()}
function historyMove(from,to){if(job||!from.length)return;to.push(snap());restore(from.pop())}
function mutate(fn){if(job)return;pushHistory();fn();changed();sync()}
function changed(){dirty=true;clearTimeout(saveTimer);saveTimer=setTimeout(saveDevice,900)}
function countOut(){return book.pages.length}
function requiredGutter(n=countOut()){return n<=150?.375:n<=300?.5:n<=500?.625:n<=700?.75:.875}
function isBleed(s=book.settings){return s.outputMode==='bleed'}
function sheetSize(s=book.settings){return {...s,w:s.w+(isBleed(s)?.125:0),h:s.h+(isBleed(s)?.25:0)}}
function trimOffset(i,s=book.settings){return {x:isBleed(s)&&i%2===1?.125:0,y:isBleed(s)?.125:0}}
// Backups saved before the trim placement was removed use safe auto-fit.
function supportedPlacement(value) { return value === 'trim' ? 'autofit' : value; }
function artworkPlacement(p) {
  const override = p?.edit?.bleedPlacement;
  return supportedPlacement(override && override !== 'inherit' ? override : (book.settings.bleedPlacement || 'full'));
}
function fullBleed(p) { return isBleed() && !p?.blank && artworkPlacement(p) === 'full'; }
function safeAutoFit(p) { return isBleed() && !p?.blank && artworkPlacement(p) === 'autofit'; }
function setOutputMode(mode){if(mode==='bleed'&&!isBleed()){book.settings.bleedPlacement='full';for(const p of book.pages)delete p.edit.bleedPlacement;}book.settings.outputMode=mode;zoom=0;}
function baseDims(index){let s=book.settings;if(s.outputMode==='ebook'){let ct=0,cb=0;if(s.numbers&&s.numberMode==='reserve'){let band=Math.max(.25,s.numberEdge)+s.numberSize/72*1.35+.19;if(s.numberPos==='top')ct=band;else cb=band}return{left:0,right:0,top:0,bottom:0,ct,cb,w:s.w,h:s.h-ct-cb}}let g=Math.max(s.inside,requiredGutter()),out=Math.max(.25,s.outside),top=Math.max(.25,s.top),bottom=Math.max(.25,s.bottom),left,right;if(s.mirrorMargins){left=index%2===0?g:out;right=index%2===0?out:g}else left=right=Math.max(g,out);let edge=Math.max(.25,s.numberEdge),nh=s.numberSize/72*1.35+.05,ct=top,cb=bottom;if(s.numbers&&s.numberMode==='reserve'){if(s.numberPos==='top')ct=Math.max(top,edge)+.04+nh+.10;else cb=Math.max(bottom,edge)+.04+nh+.10}return{left,right,top,bottom,ct,cb,w:s.w-left-right,h:s.h-ct-cb}}
function dims(index){const d=baseDims(index);if(!isBleed())return d;const t=trimOffset(index);return {...d,left:d.left+t.x,right:d.right+.125-t.x,top:d.top+.125,bottom:d.bottom+.125,ct:d.ct+.125,cb:d.cb+.125};}
function placementDims(p,i) {
  if(fullBleed(p)){
    const s=sheetSize();
    return {left:0,right:0,top:0,bottom:0,ct:0,cb:0,w:s.w,h:s.h};
  }
  return dims(i);
}
function fitMode(p){if(safeAutoFit(p))return 'fit';if(fullBleed(p))return 'fill';return p.edit.fit&&p.edit.fit!=='inherit'?p.edit.fit:(book.settings.pageFit||'fit')}
function artworkFrame(p){
  if(book.settings.outputMode==='ebook'&&fitMode(p)==='fit'){
    return {l:0,t:0,r:0,b:0};
  }
  return p.edit.crop;
}
function layout(p,i){let d=placementDims(p,i),c=artworkFrame(p),sw=p.w*(1-c.l-c.r),sh=p.h*(1-c.t-c.b);if(p.edit.rotation%180)[sw,sh]=[sh,sw];let fill=fitMode(p)==='fill',k=(fill?Math.max(d.w/sw,d.h/sh):Math.min(d.w/sw,d.h/sh))*(fill||safeAutoFit(p)?1:p.edit.scale/100);let iw=sw*k,ih=sh*k;if(fill){let fw=Math.min(1,d.w/iw),fh=Math.min(1,d.h/ih);return{...d,iw:d.w,ih:d.h,x:d.left,y:d.ct,dpi:1/k,sw,sh,view:{x:(1-fw)*p.edit.ax,y:(1-fh)*p.edit.ay,w:fw,h:fh}}}return{...d,iw,ih,x:d.left+(d.w-iw)*p.edit.ax,y:d.ct+(d.h-ih)*p.edit.ay,dpi:1/k,sw,sh,view:null}}
async function pageImage(p,i,maxDim=1800){let l=layout(p,i),v=l.view;const crop=artworkFrame(p);const source=crop===p.edit.crop?p:{...p,edit:{...p.edit,crop}};let im=await processed(source,maxDim===Infinity?Infinity:Math.min(10000,maxDim/(v?Math.min(v.w,v.h):1)));if(!v)return im;if(maxDim===Infinity){let x=Math.round(im.width*v.x),y=Math.round(im.height*v.y),w=Math.max(1,Math.round(im.width*(v.x+v.w))-x),h=Math.max(1,Math.round(im.height*(v.y+v.h))-y);let out=canvas(w,h);out.getContext('2d').drawImage(im,x,y,w,h,0,0,w,h);im.width=im.height=1;return out;}let out=canvas(im.width*v.w,im.height*v.h);out.getContext('2d').drawImage(im,im.width*v.x,im.height*v.y,im.width*v.w,im.height*v.h,0,0,out.width,out.height);im.width=im.height=1;return out}
function numberFor(p,i,geometryIndex=i){let s=sheetSize();if(!s.numbers||p.edit.hideNumber||i+1<s.numberFrom||p.blank)return null;let text=String(s.numberStart+i+1-s.numberFrom),d=dims(geometryIndex),align=s.numberMirror?(geometryIndex%2===0?'right':'left'):s.numberAlign;let measure=canvas(8,8).getContext('2d');measure.font='100px Arial';let w=measure.measureText(text).width/100*s.numberSize/72+.05,h=s.numberSize/72*1.35+.05,pad=.04;let x=align==='left'?d.left+pad:align==='right'?s.w-d.right-pad-w:(s.w-w)/2+(isBleed()?trimOffset(geometryIndex).x-.0625:0);x=Math.max(d.left+pad,Math.min(s.w-d.right-pad-w,x));let edge=Math.max(.25,s.numberEdge),y=s.numberPos==='top'?Math.max(d.top+pad,edge):s.h-Math.max(d.bottom+pad,edge)-h;y=Math.max(d.top+pad,Math.min(s.h-d.bottom-pad-h,y));return{text,x,y,w,h,align,size:s.numberSize}}
function numberCanvas(n){let ppi=600,c=canvas(n.w*ppi,n.h*ppi),x=c.getContext('2d');x.fillStyle='white';x.fillRect(0,0,c.width,c.height);x.fillStyle='#172e32';x.font=`${n.size*ppi/72}px Arial`;x.textAlign='center';x.textBaseline='middle';x.fillText(n.text,c.width/2,c.height/2);return c}
function settingsValid(){let d=dims(0);return d.w>.5&&d.h>.5&&book.settings.w>=4&&book.settings.w<=8.5&&book.settings.h>=6&&book.settings.h<=11.69}
function sync(){let s=book.settings;let map={bookTitle:s.title,outputMode:s.outputMode||'print',pageFit:s.pageFit||'fit',trim:s.trim,customW:s.w,customH:s.h,inside:s.inside,outside:s.outside,top:s.top,bottom:s.bottom,numberMode:s.numberMode,numberPos:s.numberPos,numberAlign:s.numberAlign,numberFrom:s.numberFrom,numberStart:s.numberStart,numberSize:s.numberSize,numberEdge:s.numberEdge,dpi:s.dpi,quality:s.quality,importDpi:s.importDpi,ebookPreset:s.ebookPreset||'balanced',ebookTarget:s.ebookTarget||20};Object.entries(map).forEach(([k,v])=>$(k).value=v);syncEbookQuality();syncStudioChrome();[['mirrorMargins','mirrorMargins'],['numberEnabled','numbers'],['numberMirror','numberMirror']].forEach(([k,v])=>$(k).checked=s[v]);$('customSize').classList.toggle('hidden',s.trim!=='custom');$('numberAlign').disabled=s.numberMirror;$('numberModeInfo').textContent=s.numberMode==='reserve'?'Separate space: reserves a number band and may reduce the image size.':'Overlay: image size stays unchanged. Numbers appear on top with a small white backing; choose a clear area.';$('gutterInfo').textContent=s.outputMode==='ebook'?'Ebook: no binding gutter. Image fitting uses the full page.':`${countOut()} export pages · minimum gutter ${requiredGutter()} in. Effective gutter ${Math.max(s.inside,requiredGutter())} in.`;for(let id of ['inside','outside','top','bottom','mirrorMargins'])$(id).disabled=s.outputMode==='ebook';$('outputModeInfo').textContent=s.outputMode==='ebook'?'Ebook layout: full-page canvas, no print gutter. PDF is a layout source for conversion, not a finished ebook package.':isBleed(s)?'Paperback with bleed: 0.125 inch on top, bottom and outer edge. Margins are measured from the trim line. Choose Bleed in your publishing settings.':'Paperback layout: safe margins and automatic binding gutter. In your publisher choose the same trim size and No Bleed.';$('count').textContent=book.pages.length;$('total').textContent='/ '+book.pages.length;$('jumpPage').value=book.pages.length?active+1:0;$('jumpPage').max=book.pages.length;$('sideLabel').textContent=active%2===0?'Right-hand page · odd':'Left-hand page · even';$('exportBtn').disabled=!book.pages.length||job;$('undoBtn').disabled=!undo.length;$('redoBtn').disabled=!redo.length;renderList();syncPage();renderPreview();$('status').textContent=book.pages.length?`${book.pages.length} pages · ${s.w} × ${s.h} in · ${s.outputMode==='ebook'?'ebook full-page layout':isBleed(s)?'paperback with bleed':'paperback no bleed'} · ${s.numbers?'numbering on':'numbering off'}`:'Ready. Add images or a PDF to begin.';}
let lastListActive=null;
function renderList(){let frag=document.createDocumentFragment(),list=$('pageList'),scroll=list.scrollTop,filter=$('pageSearch').value.trim().toLowerCase(),visible=0;for(let i=0;i<book.pages.length;i++){let p=book.pages[i];if(filter&&!('page '+(i+1)+' '+p.name).toLowerCase().includes(filter))continue;visible++;let el=document.createElement('div');el.className='thumb'+(i===active?' active':'');el.draggable=true;el.tabIndex=0;el.setAttribute('role','button');el.setAttribute('aria-label',`Select page ${i+1}: ${p.name}`);let handle=document.createElement('span');handle.className='draghandle';handle.textContent='⠿';let img=document.createElement('img');img.src=p.thumb||'';img.alt='';img.loading='lazy';let t=document.createElement('div'),n=document.createElement('div'),name=document.createElement('div');n.className='num';n.textContent='Page '+(i+1);name.className='name';name.textContent=p.name;name.title=p.name;let meta=document.createElement('div');meta.className='thumbmeta';meta.textContent=p.blank?'Blank page':p.w+' × '+p.h+' px';t.append(n,name,meta);el.append(handle,img,t);el.onclick=()=>{active=i;sync()};el.onkeydown=e=>{if(e.key==='Enter'){active=i;sync()}};el.ondragstart=e=>{dragId=p.id;el.classList.add('dragging');e.dataTransfer.setData('text/plain',p.id)};el.ondragover=e=>{e.preventDefault();e.stopPropagation()};el.ondrop=e=>{e.preventDefault();e.stopPropagation();let from=book.pages.findIndex(x=>x.id===dragId);if(from<0||from===i)return;mutate(()=>{let [m]=book.pages.splice(from,1);book.pages.splice(i,0,m);active=i});dragId=null};el.ondragend=()=>{dragId=null;el.classList.remove('dragging')};frag.append(el)}if(!visible){let e=document.createElement('div');e.className='page-empty';e.textContent=filter?'No matching pages':'No pages added yet';frag.append(e);}list.replaceChildren(frag);list.scrollTop=scroll;let selected=current()?.id||null;if(selected!==lastListActive&&!filter){let el=list.querySelector('.thumb.active');if(el){let a=el.getBoundingClientRect(),b=list.getBoundingClientRect();if(a.top<b.top)list.scrollTop+=a.top-b.top;else if(a.bottom>b.bottom)list.scrollTop+=a.bottom-b.bottom;}}lastListActive=selected;}
function syncStudioChrome(){let s=book.settings,p=current(),mode=s.outputMode==='ebook'?'Ebook':isBleed(s)?'Paperback · Bleed':'Paperback',label=mode+' · '+s.w+' × '+s.h+' in';$('headerMode').textContent=label;$('documentMode').textContent=label;$('documentName').textContent=p?'Page '+(active+1)+' / '+book.pages.length+'  —  '+p.name:'Book preview';$('documentName').title=p?p.name:'';$('quickEditBtn').disabled=!p||job;$('numberBadge').textContent=s.numbers?'ON':'OFF';$('marginCard').classList.toggle('hidden',s.outputMode==='ebook');}
function syncPage(){let p=current();$('pagePanel').querySelectorAll('button,input,select').forEach(e=>e.disabled=!p);if(!p)return;$('pageEyebrow').textContent=`02 / Editing page ${active+1}`;$('activeName').textContent=p.name;['Top','Bottom','Left','Right'].forEach((k,i)=>$('crop'+k).value=(p.edit.crop[['t','b','l','r'][i]]*100).toFixed(1));$('pageFitOverride').value=p.edit.fit||'inherit';$('pageScale').disabled=fitMode(p)==='fill';$('fitWarning').classList.toggle('hidden',fitMode(p)!=='fill');$('pageScale').value=p.edit.scale;$('scaleLabel').textContent=p.edit.scale+'%';$('hideNumber').checked=p.edit.hideNumber;let l=layout(p,active);$('pageDpi').textContent=p.blank?'Blank page':`Source: ${p.w} × ${p.h} px · ${Math.round(l.dpi)} effective DPI at this placement${book.settings.outputMode!=='ebook'&&book.settings.dpi===301&&l.dpi<300?' · will upscale to 300 DPI':l.dpi<280?' · below print target':''}`;$('pageDpi').classList.toggle('warn',!p.blank&&l.dpi<280);$('aligns').querySelectorAll('button').forEach(b=>b.classList.toggle('active',+b.dataset.x===p.edit.ax&&+b.dataset.y===p.edit.ay))}
function canvas(w,h){let c=document.createElement('canvas');c.width=Math.max(1,Math.round(w));c.height=Math.max(1,Math.round(h));return c}
function loadImg(blob){return new Promise((resolve,reject)=>{let u=URL.createObjectURL(blob),im=new Image();im.onload=()=>{URL.revokeObjectURL(u);resolve(im)};im.onerror=()=>{URL.revokeObjectURL(u);reject(new Error('Unable to decode this image.'))};im.src=u})}
async function processed(p,maxDim=1800){let im=await loadImg(p.blob),c=p.edit.crop,sx=Math.round(c.l*p.w),sy=Math.round(c.t*p.h),sw=Math.max(1,Math.round((1-c.l-c.r)*p.w)),sh=Math.max(1,Math.round((1-c.t-c.b)*p.h)),k=Math.min(1,maxDim/Math.max(sw,sh)),r=p.edit.rotation%180,out=canvas((r?sh:sw)*k,(r?sw:sh)*k),ctx=out.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,out.width,out.height);ctx.save();ctx.translate(out.width/2,out.height/2);ctx.rotate(p.edit.rotation*Math.PI/180);ctx.drawImage(im,sx,sy,sw,sh,-sw*k/2,-sh*k/2,sw*k,sh*k);ctx.fillStyle='white';for(let z of p.edit.erases)ctx.fillRect((z.x*p.w-sx-sw/2)*k,(z.y*p.h-sy-sh/2)*k,z.w*p.w*k,z.h*p.h*k);ctx.restore();return out}
let previewFit='page',previewFrame=0;
function previewMetrics(){const stage=$('stage'),s=sheetSize(),style=getComputedStyle(stage),w=Math.max(120,stage.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight)-2),h=Math.max(120,stage.clientHeight-parseFloat(style.paddingTop)-parseFloat(style.paddingBottom)-2);return{w,h,page:Math.min(w/s.w,h/s.h),width:w/s.w};}
function drawPageGuides(ctx,index,rate,scale=1,labels=false) {
  const d=dims(index), trim=trimOffset(index);
  ctx.save();
  if (isBleed() && $('trimGuide').checked) {
    const rect=[trim.x*rate,trim.y*rate,book.settings.w*rate,book.settings.h*rate];
    ctx.setLineDash([5*scale,4*scale]);
    // Invert the underlying artwork pixels using a single dashed stroke.
    ctx.globalCompositeOperation='difference';
    ctx.lineWidth=Math.max(1,1.5*scale);
    ctx.strokeStyle='#fff';
    ctx.strokeRect(...rect);
    ctx.globalCompositeOperation='source-over';
  }
  if ($('safeAreaGuide').checked) {
    ctx.strokeStyle='#119888';
    ctx.lineWidth=Math.max(1,scale);
    ctx.setLineDash([4*scale,4*scale]);
    ctx.strokeRect(d.left*rate,d.ct*rate,d.w*rate,d.h*rate);
    if (labels) {
      ctx.fillStyle='#087a76';
      ctx.font=(9*scale)+'px Arial';
      ctx.textAlign='left';
      ctx.fillText(book.settings.outputMode==='ebook'?'PAGE FRAME':'SAFE IMAGE AREA',d.left*rate+4*scale,d.ct*rate+11*scale);
    }
  }
  ctx.restore();
}
const backgroundImages=new WeakMap();
function loadBackground(background) {
  if (!backgroundImages.has(background.blob)) {
    const image=loadImg(background.blob).catch(error=>{
      backgroundImages.delete(background.blob);
      throw error;
    });
    backgroundImages.set(background.blob,image);
  }
  return backgroundImages.get(background.blob);
}
function backgroundScale(page) {
  const scale=page?.backgroundScale;
  return Number.isFinite(scale)?Math.max(50,Math.min(200,scale)):100;
}
async function drawBackground(ctx,page,width,height) {
  if (!page?.background) return;
  const image=await loadBackground(page.background);
  const scale=Math.max(width/image.width,height/image.height)*backgroundScale(page)/100;
  const w=image.width*scale,h=image.height*scale;
  ctx.drawImage(image,(width-w)/2,(height-h)/2,w,h);
}
function projectBackgrounds(pages) {
  return new Map(pages.filter(p=>p.background).map(p=>[p.background.id,p.background]));
}
async function pdfBackground(pdf,page,sheet,assets) {
  if (!page?.background) return {ops:'',resources:''};
  const background=page.background;
  const assetKey=background.id+":"+backgroundScale(page);
  if (!assets.has(assetKey)) {
    const image=await loadBackground(background);
    const target=sheet.dpi===0 ? Infinity : (sheet.dpi===301?300:sheet.dpi);
    const fit=Math.min(image.width/sheet.w,image.height/sheet.h,target,4096/Math.max(sheet.w,sheet.h));
    const raster=canvas(sheet.w*fit,sheet.h*fit), ctx=raster.getContext('2d');
    ctx.fillStyle='#fff';
    ctx.fillRect(0,0,raster.width,raster.height);
    await drawBackground(ctx,page,raster.width,raster.height);
    const id=pdf.extra++;
    try { await pdfImage(pdf,id,raster,sheet.quality); }
    finally { raster.width=raster.height=1; }
    assets.set(assetKey,id);
  }
  const id=assets.get(assetKey);
  return {
    ops:`q ${fmt(sheet.w*72)} 0 0 ${fmt(sheet.h*72)} 0 0 cm /BG Do Q\n`,
    resources:` /BG ${id} 0 R`,
  };
}
function schedulePreview(){cancelAnimationFrame(previewFrame);previewFrame=requestAnimationFrame(()=>renderPreview());}
async function renderPreview(){
  let token=++renderId,p=current();$('empty').classList.toggle('hidden',!!p);$('paper').classList.toggle('hidden',!p);if(!p)return;
  $('paper').classList.toggle('swipe-pages', !zoom && previewFit === 'page');
  let s=sheetSize(),metrics=previewMetrics(),ppi=zoom||(previewFit==='width'?metrics.width:metrics.page),cssW=s.w*ppi,cssH=s.h*ppi;
  $('paper').style.width=cssW+'px';$('paper').style.height=cssH+'px';$('zoomLabel').textContent=zoom?Math.round(ppi/72*100)+'%':previewFit==='width'?'Width':'Fit';
  $('zoomFit').classList.toggle('view-toggle',true);$('zoomFit').setAttribute('aria-pressed',String(!zoom&&previewFit==='page'));$('zoomWidth').classList.toggle('view-toggle',true);$('zoomWidth').setAttribute('aria-pressed',String(!zoom&&previewFit==='width'));
  let rate=Math.min(300,Math.max(110,Math.ceil(ppi*(window.devicePixelRatio||1)))),c=$('previewCanvas'),out=canvas(s.w*rate,s.h*rate),x=out.getContext('2d');x.fillStyle='white';x.fillRect(0,0,out.width,out.height);
  try{await drawBackground(x,p,out.width,out.height);if(token!==renderId)return;if(!p.blank){let im=await pageImage(p,active,Math.min(3500,Math.max(s.w,s.h)*rate));if(token!==renderId){im.width=im.height=1;return;}let l=layout(p,active);if(l.w<=0||l.h<=0){im.width=im.height=1;return;}x.imageSmoothingEnabled=true;x.imageSmoothingQuality='high';x.drawImage(im,l.x*rate,l.y*rate,l.iw*rate,l.ih*rate);im.width=im.height=1;}
    let n=numberFor(p,active);if(n){let nc=numberCanvas(n);x.drawImage(nc,n.x*rate,n.y*rate,n.w*rate,n.h*rate);nc.width=nc.height=1;}
    if($('guides').checked)drawPageGuides(x,active,rate,rate/ppi,true);
    c.width=out.width;c.height=out.height;c.getContext('2d').drawImage(out,0,0);out.width=out.height=1;
  }catch(e){toast(e.message);}
}
function updateCanvasControls(){let f=document.body.classList.contains('focus-mode');$('focusBtn').textContent=f?'Exit focus':'Focus';$('focusBtn').setAttribute('aria-pressed',String(f));$('togglePages').setAttribute('aria-pressed',String(!f&&!document.body.classList.contains('hide-pages')));$('toggleSettings').setAttribute('aria-pressed',String(!f&&!document.body.classList.contains('hide-settings')));}
function setFocus(on){document.body.classList.toggle('focus-mode',on);updateCanvasControls();schedulePreview();}
function toggleCanvasPanel(which){if(document.body.classList.contains('focus-mode')){setFocus(false);document.body.classList.remove('hide-'+which);}else document.body.classList.toggle('hide-'+which);updateCanvasControls();schedulePreview();}

function fileBlob(c,type='image/jpeg',quality=.95){return new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(new Error('Image conversion failed.')),type,quality))}
async function makePage(blob,name){let im=await loadImg(blob),t=canvas(100,135),x=t.getContext('2d'),k=Math.min(t.width/im.width,t.height/im.height);x.fillStyle='white';x.fillRect(0,0,100,135);x.drawImage(im,(100-im.width*k)/2,(135-im.height*k)/2,im.width*k,im.height*k);return{id:crypto.randomUUID?crypto.randomUUID():Date.now()+'-'+Math.random(),name,blob,w:im.naturalWidth,h:im.naturalHeight,thumb:t.toDataURL('image/jpeg',.6),edit:pageDefaults(),blank:false}}
function busy(title){job=true;cancelled=false;document.body.classList.add('busy');$('busyTitle').textContent=title;$('busyModal').classList.remove('hidden');$('busyFill').style.width='0%';$('busyText').textContent='';}
function busyProgress(text,f){$('busyText').textContent=text;$('busyFill').style.width=Math.round(f*100)+'%'}
function endBusy(){job=false;document.body.classList.remove('busy');$('busyModal').classList.add('hidden');sync()}
async function importFiles(files,mode='append'){if(job)return;let fs=Array.from(files).filter(f=>/image\/(png|jpeg|webp)/.test(f.type)||f.type==='application/pdf'||/\.pdf$/i.test(f.name));if(!fs.length){toast('Choose PNG, JPG, WebP, or PDF files.');return}busy('Adding your pages…');let added=[];try{for(let f of fs){if(cancelled)break;if(/\.pdf$/i.test(f.name)||f.type==='application/pdf'){if(!window.pdfjsLib)throw new Error('PDF reader is not ready. Reopen this HTML in a current Chrome or Edge browser.');let pdf=await pdfjsLib.getDocument({data:new Uint8Array(await f.arrayBuffer()),useSystemFonts:true,isEvalSupported:false}).promise;try{for(let n=1;n<=pdf.numPages;n++){if(cancelled)break;busyProgress(`${f.name} · page ${n} of ${pdf.numPages}`,n/pdf.numPages);await pause();let page=await pdf.getPage(n),vp=page.getViewport({scale:book.settings.importDpi/72}),cv=canvas(vp.width,vp.height);if(cv.width*cv.height>24000000)throw new Error('This PDF page is too large. Lower PDF import resolution.');await page.render({canvasContext:cv.getContext('2d'),viewport:vp,background:'rgb(255,255,255)'}).promise;added.push(await makePage(await fileBlob(cv,'image/png'),`${f.name.replace(/\.pdf$/i,'')} · ${String(n).padStart(3,'0')}`));page.cleanup();cv.width=cv.height=1}}finally{await pdf.destroy()}}else{busyProgress(`Loading ${f.name}`,added.length/fs.length);added.push(await makePage(f,f.name))}}if(cancelled){toast('Import cancelled. Existing pages were kept.');return}if(added.length){pushHistory();let at=mode==='insertBefore'?active:mode==='insert'?active+1:book.pages.length;book.pages.splice(at,0,...added);active=at;changed();$('recovery').classList.add('hidden');toast(`${added.length} pages added. Safe Fit is applied automatically.`)}}catch(e){console.error(e);toast('Import stopped: '+e.message)}finally{endBusy()}}
async function replaceFile(file){if(!current()||!file||job)return;try{let old=current(),p=await makePage(file,file.name);p.importOrdinal=old.importOrdinal;mutate(()=>book.pages[active]=p);toast('Page replaced. Book order and page count are unchanged.')}catch(e){toast(e.message)}}
function editCurrent(fn){if(current())mutate(()=>fn(current().edit))}
function tab(name){for(let key of ['book','page','quality']){$(key+'Panel').classList.toggle('hidden',name!==key);$(key+'Tab').classList.toggle('active',name===key);$(key+'Tab').setAttribute('aria-selected',String(name===key));}$('inspectorTitle').textContent={book:'Book settings',page:'Page editor',quality:'Export settings'}[name];document.querySelector('.inspector').scrollTop=0;}
function validateCrop(c){c.l=Math.max(0,Math.min(.45,c.l));c.r=Math.max(0,Math.min(.45,c.r));c.t=Math.max(0,Math.min(.45,c.t));c.b=Math.max(0,Math.min(.45,c.b));return c}
let cropBaseWidth=600,cropSourceSize={w:1,h:1},cropDrag=null;
async function openCrop(mode){let p=current();if(!p)return;editMode=mode;selection=null;cropDrag=null;$('commitCrop').disabled=true;$('selection').classList.add('hidden');$('cropHeading').textContent=mode==='crop'?'Crop page':'Erase an area';$('cropHelp').textContent='Drag to select, drag the center to move, and use the eight handles to resize. Original image stays unchanged.';$('commitCrop').textContent=mode==='crop'?'Apply crop':'Erase selection';$('selectionInfo').textContent='No selection yet.';editSource=await processed(p,2000);let cr=p.edit.crop;cropSourceSize={w:p.w*(1-cr.l-cr.r),h:p.h*(1-cr.t-cr.b)};if(p.edit.rotation%180)[cropSourceSize.w,cropSourceSize.h]=[cropSourceSize.h,cropSourceSize.w];let c=$('cropCanvas'),maxW=730,maxH=Math.max(200,innerHeight*.40),k=Math.min(maxW/editSource.width,maxH/editSource.height);c.width=Math.round(editSource.width*k);c.height=Math.round(editSource.height*k);cropBaseWidth=c.width;c.style.width=c.width+'px';c.style.maxWidth='none';c.style.margin='auto';c.getContext('2d').drawImage(editSource,0,0,c.width,c.height);$('cropZoom').value=100;$('cropRatio').value='original';$('cropLock').checked=mode==='crop';$('cropUnits').value='percent';$('cropModal').classList.remove('hidden');$('cropSurface').scrollLeft=$('cropSurface').scrollTop=0;if(mode==='crop'){selection={x:0,y:0,w:1,h:1};showSelection()}}
function point(e){let r=$('cropCanvas').getBoundingClientRect();return{x:Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),y:Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))}}
function normRatio(){let v=$('cropRatio').value,ratio=v==='original'?cropSourceSize.w/cropSourceSize.h:v==='page'?book.settings.w/book.settings.h:+v;return ratio/(cropSourceSize.w/cropSourceSize.h)}
function clampSelection(r){r.w=Math.max(.005,Math.min(1,r.w));r.h=Math.max(.005,Math.min(1,r.h));r.x=Math.max(0,Math.min(1-r.w,r.x));r.y=Math.max(0,Math.min(1-r.h,r.y));return r}
function lockSelection(r,axis='w'){let ratio=normRatio();if(axis==='h')r.w=r.h*ratio;else r.h=r.w/ratio;let k=Math.min(1,1/r.w,1/r.h);r.w*=k;r.h*=k;return clampSelection(r)}
function resizeFromHandle(start,handle,p,lock){let l=start.x,t=start.y,r=l+start.w,b=t+start.h;if(handle.includes('w'))l=Math.min(r-.005,p.x);if(handle.includes('e'))r=Math.max(l+.005,p.x);if(handle.includes('n'))t=Math.min(b-.005,p.y);if(handle.includes('s'))b=Math.max(t+.005,p.y);let w=r-l,h=b-t;if(lock){let ratio=normRatio(),horizontal=handle==='e'||handle==='w',vertical=handle==='n'||handle==='s';if(vertical)w=h*ratio;else if(horizontal)h=w/ratio;else{if(w/h>ratio)h=w/ratio;else w=h*ratio}let anchorX=handle.includes('w')?start.x+start.w:handle.includes('e')?start.x:start.x+start.w/2,anchorY=handle.includes('n')?start.y+start.h:handle.includes('s')?start.y:start.y+start.h/2;let limW=handle.includes('w')?anchorX:handle.includes('e')?1-anchorX:2*Math.min(anchorX,1-anchorX),limH=handle.includes('n')?anchorY:handle.includes('s')?1-anchorY:2*Math.min(anchorY,1-anchorY);let k=Math.min(1,limW/w,limH/h);w*=k;h*=k;l=handle.includes('w')?anchorX-w:handle.includes('e')?anchorX:anchorX-w/2;t=handle.includes('n')?anchorY-h:handle.includes('s')?anchorY:anchorY-h/2}return clampSelection({x:l,y:t,w,h})}
function originalPoint(x,y,edit){let u,v;switch(edit.rotation){case 90:u=y;v=1-x;break;case 180:u=1-x;v=1-y;break;case 270:u=1-y;v=x;break;default:u=x;v=y}let c=edit.crop;return{x:c.l+u*(1-c.l-c.r),y:c.t+v*(1-c.t-c.b)}}
function selectionOriginal(sel,edit){let pts=[[sel.x,sel.y],[sel.x+sel.w,sel.y],[sel.x,sel.y+sel.h],[sel.x+sel.w,sel.y+sel.h]].map(([x,y])=>originalPoint(x,y,edit)),xs=pts.map(p=>p.x),ys=pts.map(p=>p.y);return{x:Math.min(...xs),y:Math.min(...ys),w:Math.max(...xs)-Math.min(...xs),h:Math.max(...ys)-Math.min(...ys)}}
function syncSelectionInputs(){if(!selection)return;let pixel=$('cropUnits').value==='pixels',u=pixel?cropSourceSize.w:100,v=pixel?cropSourceSize.h:100;for(let [id,value] of [['selX',selection.x*u],['selY',selection.y*v],['selW',selection.w*u],['selH',selection.h*v]])$(id).value=value.toFixed(pixel?0:2);let percent=Math.round(Math.max(selection.w,selection.h)*100);$('selectionScale').value=percent;$('selectionScaleLabel').textContent=percent+'%'}
function showSelection(){if(!selection)return;let r=$('cropCanvas').getBoundingClientRect(),surface=$('cropSurface'),w=surface.getBoundingClientRect(),sel=$('selection');sel.classList.remove('hidden');sel.style.left=r.left-w.left+surface.scrollLeft+selection.x*r.width+'px';sel.style.top=r.top-w.top+surface.scrollTop+selection.y*r.height+'px';sel.style.width=selection.w*r.width+'px';sel.style.height=selection.h*r.height+'px';$('selectionInfo').textContent=`Selection: ${Math.round(selection.w*cropSourceSize.w)} × ${Math.round(selection.h*cropSourceSize.h)} source pixels · ${(selection.w*100).toFixed(1)}% × ${(selection.h*100).toFixed(1)}%`;$('commitCrop').disabled=selection.w<.005||selection.h<.005;syncSelectionInputs()}
$('cropSurface').onpointerdown=e=>{if(e.target!==$('cropCanvas')&&!e.target.closest('#selection'))return;e.preventDefault();let p=point(e),handle=e.target.dataset.handle;if(e.target.closest('#selection')&&selection)cropDrag={type:handle?'resize':'move',handle,start:clone(selection),point:p};else cropDrag={type:'draw',point:p};$('cropSurface').setPointerCapture(e.pointerId)};
$('cropSurface').onpointermove=e=>{if(!cropDrag)return;let p=point(e),d=cropDrag,lock=$('cropLock').checked||e.shiftKey;if(d.type==='move'){selection=clampSelection({...d.start,x:d.start.x+p.x-d.point.x,y:d.start.y+p.y-d.point.y})}else if(d.type==='resize')selection=resizeFromHandle(d.start,d.handle,p,lock);else{let x=Math.min(d.point.x,p.x),y=Math.min(d.point.y,p.y),w=Math.abs(p.x-d.point.x),h=Math.abs(p.y-d.point.y);if(lock){let ratio=normRatio();if(w/h>ratio)h=w/ratio;else w=h*ratio;let ax=d.point.x,ay=d.point.y,limW=p.x<ax?ax:1-ax,limH=p.y<ay?ay:1-ay,k=Math.min(1,limW/w||1,limH/h||1);w*=k;h*=k;x=p.x<ax?ax-w:ax;y=p.y<ay?ay-h:ay}selection=clampSelection({x,y,w,h})}showSelection()};
$('cropSurface').onpointerup=$('cropSurface').onpointercancel=()=>cropDrag=null;
$('selectAllCrop').onclick=()=>{selection={x:0,y:0,w:1,h:1};$('cropRatio').value='original';showSelection()};$('cropUnits').onchange=syncSelectionInputs;$('cropRatio').onchange=()=>{if(!selection)return;$('cropLock').checked=true;let cx=selection.x+selection.w/2,cy=selection.y+selection.h/2;selection=lockSelection({...selection});selection=clampSelection({...selection,x:cx-selection.w/2,y:cy-selection.h/2});showSelection()};$('cropLock').onchange=()=>{if($('cropLock').checked&&selection){selection=lockSelection({...selection});showSelection()}};
for(let [id,key]of [['selX','x'],['selY','y'],['selW','w'],['selH','h']])$(id).onchange=e=>{if(!selection)return;let pixel=$('cropUnits').value==='pixels',u=pixel?((key==='x'||key==='w')?cropSourceSize.w:cropSourceSize.h):100,value=+e.target.value;if(!Number.isFinite(value))return;let r={...selection,[key]:value/u};if($('cropLock').checked&&(key==='w'||key==='h'))r=lockSelection(r,key);selection=clampSelection(r);showSelection()};
$('selectionScale').oninput=e=>{if(!selection)return;let k=+e.target.value/100/Math.max(selection.w,selection.h),cx=selection.x+selection.w/2,cy=selection.y+selection.h/2,w=selection.w*k,h=selection.h*k;selection=clampSelection({x:cx-w/2,y:cy-h/2,w,h});showSelection()};$('cropZoom').oninput=e=>{$('cropCanvas').style.width=cropBaseWidth*e.target.value/100+'px';showSelection()};
function commitCrop(){if(!selection||!current())return;let r=selectionOriginal(selection,current().edit);editCurrent(ed=>{if(editMode==='crop'){ed.crop={l:r.x,t:r.y,r:Math.max(0,1-r.x-r.w),b:Math.max(0,1-r.y-r.h)}}else ed.erases.push(r)});$('cropModal').classList.add('hidden');toast(editMode==='crop'?'Crop applied. Undo or Restore original to reverse.':'Area erased. The original file is unchanged.')}
async function analyzeBorder(p,whiteOnly=false){let im=await loadImg(p.blob),k=Math.min(1,1100/Math.max(p.w,p.h)),c=canvas(p.w*k,p.h*k),x=c.getContext('2d');x.fillStyle='white';x.fillRect(0,0,c.width,c.height);x.drawImage(im,0,0,c.width,c.height);let W=c.width,H=c.height,data=x.getImageData(0,0,W,H).data,ed=p.edit.crop,x0=Math.round(ed.l*W),x1=Math.round((1-ed.r)*W),y0=Math.round(ed.t*H),y1=Math.round((1-ed.b)*H),depth=+$('borderDepth').value;const dark=(x,y)=>{let i=(y*W+x)*4;return Math.min(data[i],data[i+1],data[i+2])<215};let result={...ed},detected=0;
function scan(side){let horizontal=side==='t'||side==='b',span=horizontal?x1-x0:y1-y0,lo=horizontal?y0:x0,hi=horizontal?y1:x1,len=hi-lo,steps=Math.floor(len*(whiteOnly?.20:depth)),reverse=side==='b'||side==='r',hits=[],gap=0;for(let d=0;d<steps;d++){let pos=reverse?hi-1-d:lo+d,count=0,longest=0,run=0;for(let a=horizontal?x0:y0;a<(horizontal?x1:y1);a++){let yes=horizontal?dark(a,pos):dark(pos,a);if(yes){count++;run++;longest=Math.max(run,longest)}else run=0}if(whiteOnly){if(count>Math.max(1,span*.002)){if(d>2){let pos2=reverse?pos+3:pos-2;result[side]=reverse?(horizontal?H-pos2:W-pos2)/(horizontal?H:W):pos2/(horizontal?H:W);detected++}break}}else if(count/span>.68&&longest/span>.55){hits.push(d);gap=0}else if(hits.length&&++gap>4)break}
if(!whiteOnly&&hits.length){let a=hits[0],b=hits[hits.length-1];if(b-a>len*.025)return;let cut=reverse?hi-1-b-3:lo+b+4;result[side]=reverse?(horizontal?H-cut:W-cut)/(horizontal?H:W):cut/(horizontal?H:W);detected++}}
for(let s of ['t','b','l','r'])scan(s);if(result.l+result.r>.8||result.t+result.b>.8)return null;return detected?result:null}
async function cleanupAll(all,white=false){if(job||!current())return;let ids=all?book.pages.map(p=>p.id):[current().id];busy(white?'Trimming white edges…':'Finding outer border lines…');let changes=[];try{for(let i=0;i<ids.length;i++){if(cancelled)break;let p=book.pages.find(p=>p.id===ids[i]);busyProgress(`Page ${i+1} of ${ids.length}`,i/ids.length);if(!p.blank){let crop=await analyzeBorder(p,white);if(crop)changes.push({id:p.id,crop})}await pause()}if(cancelled){toast('Cleanup cancelled. No changes applied.');return}if(changes.length){pushHistory();for(let c of changes)book.pages.find(p=>p.id===c.id).edit.crop=c.crop;changed();toast(`${changes.length} page${changes.length===1?'':'s'} cleaned. Review the preview; Undo is available.`)}else toast('No confident outer border detected. Use manual crop or erase if needed.')}catch(e){toast('Cleanup stopped: '+e.message)}finally{endBusy()}}
function preflight(){let warnings=[],lows=[];if(!settingsValid())warnings.push('Margins leave too little room. Reduce them or choose a larger trim size.');if(book.settings.outputMode!=='ebook'&&countOut()<24)warnings.push('This book has fewer than 24 pages. your publisher paperback minimum page count depends on the ink and format.');if(book.settings.outputMode!=='ebook'&&countOut()>828)warnings.push('Page count may exceed your publisher limits. Check the selected ink and trim size.');book.pages.forEach((p,i)=>{if(!p.blank&&layout(p,i).dpi<300)lows.push(i+1)});let crops=book.pages.map((p,i)=>fitMode(p)==='fill'&&!p.blank?i+1:null).filter(Boolean);if(crops.length)warnings.push(`Fill mode crops edges on ${crops.length} pages. Review headings, labels, and existing page numbers before exporting.`);if(book.settings.outputMode==='ebook')warnings.push('This is a full-page PDF layout source. Convert and validate it in your ebook ebook workflow; it is not an EPUB or KPF.');if(lows.length&&book.settings.outputMode!=='ebook')warnings.push(`${lows.length} pages have source resolution below 300 effective DPI. ${book.settings.dpi===301?'Auto mode will upscale these pages, but cannot recover missing detail.':'Export cannot recover missing detail.'} Pages: ${lows.slice(0,22).join(', ')}${lows.length>22?'…':''}`);if(isBleed()){const n=book.pages.filter(fullBleed).length;if(n)warnings.push(n+' full-bleed artwork page(s): review crop, trim and safe guides. Keep important text inside the safe area.');if(n&&book.settings.numbers&&book.settings.numberMode==='reserve')warnings.push('Full-bleed artwork covers the entire sheet; page numbers overlay the image inside the safe area.');}return{warnings,lows}}
function openExport(){if(!book.pages.length){toast('Add pages first.');return}let pf=preflight(),s=sheetSize();$('exportSummary').replaceChildren();let a=document.createElement('p');a.innerHTML=`<span class="bigstat">${countOut()}</span> pages <span class="subtle">/ ${s.w} × ${s.h} inches / ${s.outputMode==='ebook'?'ebook layout source':isBleed(s)?'with bleed':'no bleed'}</span>`;$('exportSummary').append(a);$('checksList').replaceChildren();for(let text of [`Safe image placement: ${settingsValid()?'ready':'needs adjustment'}`,s.outputMode==='ebook'?'Ebook canvas: no binding gutter':`Binding gutter: ${Math.max(s.inside,requiredGutter())} in${s.mirrorMargins?' · mirrored':' · both sides'}`,`Page numbers: ${s.numbers?(s.numberMirror?'mirrored, inside safe margins':s.numberAlign+' inside safe margins'):'off'}`,`Number layout: ${s.numberMode==='reserve'?'separate space (image may resize)':'overlay (image size unchanged)'}`,`PDF fonts: none added (numbers are 600 DPI image objects)`,...pf.warnings]){let d=document.createElement('div');d.className='checkrow '+(pf.warnings.includes(text)?'amber':'good');d.textContent=(pf.warnings.includes(text)?'!  ':'✓  ')+text;$('checksList').append(d)}$('downloadPdf').disabled=!settingsValid();$('ebookEstimateBox').classList.toggle('hidden',s.outputMode!=='ebook');if(s.outputMode==='ebook'){$('ebookEstimateText').textContent=ebookEstimateIntro();}$('exportProgress').classList.add('hidden');$('downloadPdf').textContent='Download PDF';$('exportModal').classList.remove('hidden')}
// Compact PDF 1.4 writer: image XObjects are placed INSIDE the safe box, never full-page.
// No external libraries or network requests are used for PDF export.
class PDFWriter{constructor(){this.parts=[];this.offset=0;this.offsets=[0];this.id=0;this.enc=new TextEncoder();this.raw('%PDF-1.5\n%\xE2\xE3\xCF\xD3\n')}raw(s){let a=typeof s==='string'?this.enc.encode(s):s;this.parts.push(a);this.offset+=a.length}obj(id,s){this.offsets[id]=this.offset;this.raw(`${id} 0 obj\n`);this.raw(s);this.raw('\nendobj\n')}stream(id,dict,data){this.offsets[id]=this.offset;this.raw(`${id} 0 obj\n<< ${dict} /Length ${data.length} >>\nstream\n`);this.raw(data);this.raw('\nendstream\nendobj\n')}finish(max){let start=this.offset;this.raw(`xref\n0 ${max+1}\n0000000000 65535 f \n`);for(let i=1;i<=max;i++)this.raw(String(this.offsets[i]).padStart(10,'0')+' 00000 n \n');this.raw(`trailer\n<< /Size ${max+1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF`);return new Blob(this.parts,{type:'application/pdf'})}}

// Embed original PNG samples, with no browser canvas or image resampling.
// PDF uses the PNG's zlib IDAT stream and PNG prediction directly where possible.
async function zlibBytes(bytes,decompress=false){
  const transform=decompress?new DecompressionStream('deflate'):new CompressionStream('deflate');
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(transform)).arrayBuffer());
}
function pngRows(data,width,height,bits,channels){
  const stride=Math.ceil(width*bits*channels/8),bpp=Math.max(1,Math.ceil(bits*channels/8));
  if(data.length!==(stride+1)*height)throw Error('Unexpected PNG scanline length');
  const raw=new Uint8Array(stride*height);
  for(let y=0;y<height;y++){
    const f=data[y*(stride+1)];if(f>4)throw Error('Invalid PNG filter');
    for(let x=0;x<stride;x++){
      const i=y*stride+x,a=x>=bpp?raw[i-bpp]:0,b=y?raw[i-stride]:0,c=y&&x>=bpp?raw[i-stride-bpp]:0;
      let v=0;if(f===1)v=a;else if(f===2)v=b;else if(f===3)v=(a+b)>>1;else if(f===4){let p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);v=pa<=pb&&pa<=pc?a:pb<=pc?b:c;}
      raw[i]=data[y*(stride+1)+1+x]+v;
    }
  }
  return {raw,stride};
}
async function directPNG(pdf,id,p){
  if(p.blob.type!=='image/png')return false;
  const bytes=new Uint8Array(await p.blob.arrayBuffer()),dv=new DataView(bytes.buffer);
  if(bytes.length<33||dv.getUint32(0)!==0x89504e47||dv.getUint32(4)!==0x0d0a1a0a)return false;
  let width,height,bits,type,interlace,palette,trans,icc,parts=[],total=0;
  for(let at=8;at+12<=bytes.length;){
    const n=dv.getUint32(at),end=at+12+n;if(end>bytes.length)throw Error('Invalid PNG chunk');
    const name=String.fromCharCode(...bytes.subarray(at+4,at+8)),d=bytes.subarray(at+8,at+8+n);
    if(name==='IHDR'){width=dv.getUint32(at+8);height=dv.getUint32(at+12);bits=d[8];type=d[9];interlace=d[12];}
    else if(name==='IDAT'){parts.push(d);total+=d.length;}
    else if(name==='PLTE')palette=d;
    else if(name==='tRNS')trans=d;
    else if(name==='iCCP'){const sep=d.indexOf(0);if(sep>=0&&d[sep+1]===0)icc=d.subarray(sep+2);}
    at=end;if(name==='IEND')break;
  }
  if(!total||width!==p.w||height!==p.h||interlace!==0||![0,2,3,4,6].includes(type)||![1,2,4,8,16].includes(bits))return false;
  if(type===3&&(!palette||bits>8))return false;
  if([2,4,6].includes(type)&&bits<8)return false;
  const idat=new Uint8Array(total);let at=0;for(const part of parts){idat.set(part,at);at+=part.length;}
  const channels=type===0||type===3?1:type===2?3:type===4?2:4,colors=type===0||type===4?1:3;
  let base=colors===1?'/DeviceGray':'/DeviceRGB',space=base,mask='',data=idat,predict=channels,filter=' /Filter /FlateDecode',alpha=null,alphaBits=bits;
  // For alpha-bearing PNGs, split the original samples into color and PDF soft-mask planes.
  if(type===4||type===6){
    if(typeof DecompressionStream!=='function'||typeof CompressionStream!=='function')return false;
    const {raw}=pngRows(await zlibBytes(idat,true),width,height,bits,channels);
    const unit=bits/8,colorStride=(channels-1)*unit,all=new Uint8Array(width*height*colorStride);
    alpha=new Uint8Array(width*height*unit);let transparent=false;
    for(let i=0;i<width*height;i++){let pos=i*channels*unit;all.set(raw.subarray(pos,pos+colorStride),i*colorStride);for(let j=0;j<unit;j++){let a=raw[pos+colorStride+j];alpha[i*unit+j]=a;if(a!==255)transparent=true;}}
    if(!transparent)alpha=null;
    data=await zlibBytes(all);predict=0;
  }else if(type===3&&trans&&trans.some(v=>v!==255)){
    if(typeof DecompressionStream!=='function'||typeof CompressionStream!=='function')return false;
    const {raw,stride}=pngRows(await zlibBytes(idat,true),width,height,bits,1);
    alphaBits=8;alpha=new Uint8Array(width*height);
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){const bit=x*bits,index=(raw[y*stride+(bit>>3)]>>(8-bits-(bit&7)))&((1<<bits)-1);alpha[y*width+x]=trans[index]??255;}
  }else if(trans&&(type===0||type===2)){
    const vals=[];for(let i=0;i+1<trans.length;i+=2){const v=trans[i]*256+trans[i+1];vals.push(v,v);}if(vals.length===colors*2)mask=' /Mask ['+vals.join(' ')+']';
  }
  // Preserve embedded ICC color profile when present.
  if(icc&&icc.length&&typeof DecompressionStream==='function'){
    try{const profile=await zlibBytes(icc,true),tag=String.fromCharCode(...profile.subarray(16,20));if(profile.length>=128&&((colors===1&&tag==='GRAY')||(colors===3&&tag==='RGB '))){
      const profileId=pdf.extra++;pdf.stream(profileId,'/N '+colors+' /Alternate '+base+' /Filter /FlateDecode',icc);base='[/ICCBased '+profileId+' 0 R]';
    }}catch(e){/* A bad optional profile must not block original pixel embedding. */}
  }
  space=type===3?'[/Indexed '+base+' '+(palette.length/3-1)+' <'+Array.from(palette,b=>b.toString(16).padStart(2,'0')).join('')+'>]':base;
  if(alpha){const alphaId=pdf.extra++;pdf.stream(alphaId,'/Type /XObject /Subtype /Image /Width '+width+' /Height '+height+' /ColorSpace /DeviceGray /BitsPerComponent '+alphaBits+' /Interpolate true /Filter /FlateDecode',await zlibBytes(alpha));mask=' /SMask '+alphaId+' 0 R';}
  if(predict)filter+=' /DecodeParms << /Predictor 15 /Colors '+predict+' /BitsPerComponent '+bits+' /Columns '+width+' >>';
  pdf.stream(id,'/Type /XObject /Subtype /Image /Width '+width+' /Height '+height+' /ColorSpace '+space+' /BitsPerComponent '+bits+' /Interpolate true'+filter+mask,data);
  return true;
}
// Apply crop, rotation and fill as PDF geometry, leaving the source pixels intact.
function originalImageOps(p,l,i,pageH){
  const c=p.edit.crop,sw=1-c.l-c.r,sh=1-c.t-c.b,view=l.view||{x:0,y:0,w:1,h:1};
  function map(x,y){
    let u=(x-c.l)/sw,v=(y-c.t)/sh;
    switch(p.edit.rotation){case 90:[u,v]=[1-v,u];break;case 180:[u,v]=[1-u,1-v];break;case 270:[u,v]=[v,1-u];break;}
    return [(l.x+(u-view.x)*l.iw/view.w)*72,(pageH-l.y-(v-view.y)*l.ih/view.h)*72];
  }
  const o=map(0,1),x=map(1,1),y=map(0,0),matrix=[x[0]-o[0],x[1]-o[1],y[0]-o[0],y[1]-o[1],o[0],o[1]];
  const box=[l.x*72,(pageH-l.y-l.ih)*72,l.iw*72,l.ih*72].map(fmt).join(' ');
  return 'q '+box+' re W n '+matrix.map(fmt).join(' ')+' cm /Im'+i+' Do Q\n';
}

// RGB samples are embedded unchanged, optionally compressed with lossless DEFLATE.
async function pdfImage(pdf,id,c,quality=0){
  let data,filter='';
  if(quality>0){data=new Uint8Array(await(await fileBlob(c,'image/jpeg',quality)).arrayBuffer());filter=' /Filter /DCTDecode';}
  else{
    const rgba=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
    const rgb=new Uint8Array(c.width*c.height*3);
    for(let a=0,b=0;a<rgba.length;a+=4){rgb[b++]=rgba[a];rgb[b++]=rgba[a+1];rgb[b++]=rgba[a+2];}
    if(typeof CompressionStream==='function'){
      data=new Uint8Array(await new Response(new Blob([rgb]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());filter=' /Filter /FlateDecode';
    }else data=rgb;
  }
  pdf.stream(id,`/Type /XObject /Subtype /Image /Width ${c.width} /Height ${c.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Interpolate true${filter}`,data);
}
// Auto mode: render crops and rotations at native resolution first, then upscale only if needed.

// Independent ebook-layout PDF compression; print export is unchanged.
const ebookProfiles={
  ultra:{long:2600,q:.90,desc:'Up to 2600 px long edge · high-quality JPEG'},
  hd:{long:2070,q:.82,desc:'Up to 2070 px long edge · detailed reading'},
  balanced:{long:1550,q:.78,desc:'Up to 1550 px long edge · good file size / readability balance'},
  compact:{long:1290,q:.70,desc:'Up to 1290 px long edge · smaller delivery file'},
  target:{long:2600,q:.92,desc:'Adaptive resolution and JPEG quality per page. Target is best effort, not a hard guarantee.'}
};
function syncEbookQuality(){
  const s=book.settings,ebook=s.outputMode==='ebook',profile=ebookProfiles[s.ebookPreset]||ebookProfiles.balanced;
  $('paperbackQuality').classList.toggle('hidden',ebook);$('printQualityNote').classList.toggle('hidden',ebook);
  $('ebookQuality').classList.toggle('hidden',!ebook);$('ebookTargetWrap').classList.toggle('hidden',s.ebookPreset!=='target');
  $('ebookSharp').checked=s.ebookSharp!==false;$('ebookQualityInfo').textContent=profile.desc;
}
function ebookCostText(mb,label='Estimated PDF size'){
  return label+': '+mb.toFixed(2)+' MB · illustrative 70% royalty delivery charge if converted ebook file has same size: US $'+(mb*.15).toFixed(2)+' / India ₹'+(mb*7).toFixed(2)+'. 35% option: no delivery charge. Actual converted size and marketplace eligibility may differ.';
}
function ebookEstimateIntro(){
  let s=book.settings,n=book.pages.filter(p=>!p.blank).length;
  return (s.ebookPreset==='target'?ebookCostText(s.ebookTarget,'Target PDF size'):'Sample '+Math.min(3,n)+' representative pages for an estimated PDF size and delivery charges.')+' Final ebook file size is determined by your publisher after conversion.';
}
function ebookSharpenCanvas(c){
  if(c.width<3||c.height<3)return;
  const ctx=c.getContext('2d'),pixels=ctx.getImageData(0,0,c.width,c.height),d=pixels.data,old=new Uint8ClampedArray(d),stride=c.width*4;
  for(let y=1;y<c.height-1;y++)for(let x=1;x<c.width-1;x++){
    const at=y*stride+x*4;
    for(let k=0;k<3;k++){const i=at+k,v=old[i],edge=v-(old[i-4]+old[i+4]+old[i-stride]+old[i+stride])*.25;if(Math.abs(edge)>3)d[i]=v+Math.max(-12,Math.min(12,.18*edge));}
  }
  ctx.putImageData(pixels,0,0);
}
function ebookResize(source,long,sharp){
  const scale=Math.min(1,long/Math.max(source.width,source.height));
  if(scale===1)return source;
  const c=canvas(source.width*scale,source.height*scale),ctx=c.getContext('2d');ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.drawImage(source,0,0,c.width,c.height);
  if(sharp)ebookSharpenCanvas(c);return c;
}
async function ebookJPEG(p,i,budget=Infinity){
  const s=book.settings,profile=ebookProfiles[s.ebookPreset]||ebookProfiles.balanced,adaptive=s.ebookPreset==='target'&&Number.isFinite(budget);
  const source=await pageImage(p,i,Infinity);let long=Math.min(profile.long,Math.max(source.width,source.height)),best=null;
  try{
    // Estimate starting dimensions from the available per-page bytes; never upscale.
    if(adaptive)long=Math.min(long,Math.max(800,Math.round(Math.sqrt(Math.max(1,budget)/.13))));
    for(let pass=0;pass<6;pass++){
      const c=ebookResize(source,long,s.ebookSharp!==false);
      try{
        const encode=async q=>({blob:await fileBlob(c,'image/jpeg',q),w:c.width,h:c.height,q});
        let candidate=await encode(profile.q);best=candidate;
        if(!adaptive||candidate.blob.size<=budget)return candidate;
        let low=await encode(.62);best=low;
        if(low.blob.size<=budget){
          let a=.62,b=profile.q;
          for(let k=0;k<4;k++){let mid=(a+b)/2,r=await encode(mid);if(r.blob.size<=budget){best=r;a=mid;}else b=mid;}
          return best;
        }
        // Preserve a minimum long edge instead of silently reducing a page to illegibility.
        if(long<=800||Math.max(source.width,source.height)<=800||pass===5)return best;
        long=Math.max(800,Math.floor(long*Math.min(.87,Math.sqrt(Math.max(1,budget)/low.blob.size)*.96)));
      }finally{if(c!==source)c.width=c.height=1;}
    }
    return best;
  }finally{source.width=source.height=1;}
}
async function estimateEbookSize(){
  if(job||book.settings.outputMode!=='ebook')return;
  const s=book.settings,indices=book.pages.map((p,i)=>p.blank?-1:i).filter(i=>i>=0),n=indices.length;
  if(!n){$('ebookEstimateText').textContent='No image pages to estimate.';return;}
  const sample=[...new Set([indices[0],indices[Math.floor(n/2)],indices[n-1]])],budget=s.ebookPreset==='target'?Math.max(0,(s.ebookTarget*1000000-2500*countOut()-20000)/n):Infinity;
  job=true;for(let id of ['estimateEbookSize','downloadPdf','cancelExport','closeExport'])$(id).disabled=true;
  try{
    let bytes=0;
    for(let idx of sample){$('ebookEstimateText').textContent='Compressing sample page '+(idx+1)+'…';const r=await ebookJPEG(book.pages[idx],idx,budget);bytes+=r.blob.size;await pause();}
    const mb=(bytes/sample.length*n+2500*countOut()+20000)/1000000;$('ebookEstimateText').textContent=ebookCostText(mb)+' · Based on '+sample.length+' sample page(s); actual PDF size varies.';
  }catch(e){$('ebookEstimateText').textContent='Estimate failed: '+e.message;}finally{job=false;for(let id of ['estimateEbookSize','downloadPdf','cancelExport','closeExport'])$(id).disabled=false;$('downloadPdf').disabled=!settingsValid();}
}

async function minimum300Image(p,i,l){
  let source=await pageImage(p,i,Infinity);
  const w=Math.max(source.width,Math.ceil(l.iw*300-1e-8)),h=Math.max(source.height,Math.ceil(l.ih*300-1e-8));
  if(w===source.width&&h===source.height)return source;
  const out=canvas(w,h),ctx=out.getContext('2d');
  ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
  ctx.drawImage(source,0,0,w,h);source.width=source.height=1;
  return out;
}
async function exportPDF(){if(job||!settingsValid())return;job=true;let s=sheetSize(),pdf=new PDFWriter(),kids=[],backgroundAssets=new Map(),N=countOut(),success=false,remaining=book.pages.filter(p=>!p.blank).length,ebook=s.outputMode==='ebook',auto=ebook&&s.ebookPreset==='target';$('exportProgress').classList.remove('hidden');$('downloadPdf').disabled=true;$('cancelExport').disabled=true;$('closeExport').disabled=true;try{pdf.extra=4+N*4;pdf.obj(1,'<< /Type /Catalog /Pages 2 0 R >>');pdf.obj(3,'null');for(let i=0;i<N;i++){let pageId=4+i*4,imId=pageId+1,contentId=pageId+2,numId=pageId+3;kids.push(`${pageId} 0 R`);let p=book.pages[i],{ops,resources}=await pdfBackground(pdf,p,s,backgroundAssets);if(p&&!p.blank){let l=layout(p,i);resources+=` /Im${i} ${imId} 0 R`;if(ebook){let budget=auto?Math.max(0,Math.floor((s.ebookTarget*1000000-pdf.offset-N*2500-20000)/Math.max(1,remaining))):Infinity;let result=await ebookJPEG(p,i,budget);remaining--;pdf.stream(imId,`/Type /XObject /Subtype /Image /Width ${result.w} /Height ${result.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Interpolate true /Filter /DCTDecode`,new Uint8Array(await result.blob.arrayBuffer()));ops+=`q ${fmt(l.iw*72)} 0 0 ${fmt(l.ih*72)} ${fmt(l.x*72)} ${fmt((s.h-l.y-l.ih)*72)} cm /Im${i} Do Q\n`;}else if((s.dpi===0||(s.dpi===301&&l.dpi>=300))&&s.quality===0&&!p.edit.erases.length&&await directPNG(pdf,imId,p)){ops+=originalImageOps(p,l,i,s.h);}else{let c=s.dpi===301?await minimum300Image(p,i,l):await pageImage(p,i,s.dpi===0?Infinity:Math.min(10000,Math.max(l.iw,l.ih)*s.dpi));await pdfImage(pdf,imId,c,s.quality);ops+=`q ${fmt(l.iw*72)} 0 0 ${fmt(l.ih*72)} ${fmt(l.x*72)} ${fmt((s.h-l.y-l.ih)*72)} cm /Im${i} Do Q\n`;c.width=c.height=1}}else pdf.obj(imId,'null');let num=p?numberFor(p,i):null;if(num){let nc=numberCanvas(num);await pdfImage(pdf,numId,nc);nc.width=nc.height=1;resources+=` /Num${i} ${numId} 0 R`;ops+=`q ${fmt(num.w*72)} 0 0 ${fmt(num.h*72)} ${fmt(num.x*72)} ${fmt((s.h-num.y-num.h)*72)} cm /Num${i} Do Q\n`}else pdf.obj(numId,'null');pdf.stream(contentId,'',new TextEncoder().encode(ops));pdf.obj(pageId,`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${fmt(s.w*72)} ${fmt(s.h*72)}] /Resources << /XObject << ${resources} >> >> /Contents ${contentId} 0 R >>`);$('progressFill').style.width=((i+1)/N*100)+'%';$('progressText').textContent=`Rendering page ${i+1} of ${N}…`;await pause()}pdf.obj(2,`<< /Type /Pages /Count ${N} /Kids [${kids.join(' ')}] >>`);let blob=pdf.finish(pdf.extra-1);download(blob,s.title.replace(/[^a-zA-Z0-9_-]/g,'_')+`_${s.w}x${s.h}_${N}pages${ebook?'_ebook':isBleed(s)?'_bleed':''}.pdf`);$('progressText').textContent=`PDF ready · ${(blob.size/1048576).toFixed(1)} MB. Open the download and inspect text size and cropping.`;if(ebook){$('ebookEstimateText').textContent=ebookCostText(blob.size/1000000,'Actual PDF size')+(auto&&blob.size>s.ebookTarget*1000000?' · Target exceeded to protect minimum readable resolution.':'');}success=true;toast(s.outputMode==='ebook'?'Ebook layout PDF exported. Convert and check the final ebook file before publishing.':'PDF exported. In your publisher, use the matching trim size and '+(isBleed(s)?'Bleed.':'No Bleed.'))}catch(e){console.error(e);toast('Export failed: '+e.message);$('progressText').textContent='Export stopped. Try fewer pages or lower output sampling for a very large book.'}finally{job=false;$('downloadPdf').disabled=false;$('downloadPdf').textContent=success?'Download again':'Retry export';$('cancelExport').disabled=false;$('closeExport').disabled=false}}
function fmt(n){return n.toFixed(3)}
function download(blob,name){let u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),60000)}
// Device autosave stores original blobs once, editing metadata separately.
function openDB(){return new Promise((resolve,reject)=>{if(!window.indexedDB)return reject(new Error('Storage unavailable'));let req=indexedDB.open('print-prep-studio-v1',1);req.onupgradeneeded=()=>req.result.createObjectStore('files');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})}
function dbget(key){return new Promise((resolve,reject)=>{let r=db.transaction('files').objectStore('files').get(key);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
function dbputMany(items){return new Promise((resolve,reject)=>{let tx=db.transaction('files','readwrite'),st=tx.objectStore('files');for(let [k,v]of items)st.put(v,k);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||new Error('Save aborted'))})}
let savedIds=new Set(),saveRunning=false,saveAgain=false;
async function saveDevice(){if(!db||saveRunning){if(saveRunning)saveAgain=true;return}saveRunning=true;$('saveStatus').textContent='Saving on this device…';try{let meta={version:1,settings:clone(book.settings),active,pages:book.pages.map(({blob,background,...p})=>({...clone(p),backgroundId:background?.id}))},newFiles=book.pages.filter(p=>!savedIds.has(p.id)).map(p=>[p.id,p.blob]);const newBackgrounds=[...projectBackgrounds(book.pages)].filter(([id])=>!savedIds.has('background:'+id)).map(([id,background])=>['background:'+id,background]);await dbputMany([...newFiles,...newBackgrounds,['project',meta]]);newBackgrounds.forEach(([id])=>savedIds.add(id));newFiles.forEach(([id])=>savedIds.add(id));$('saveStatus').textContent='Saved on this device · '+new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});dirty=false}catch(e){$('saveStatus').textContent='Device autosave unavailable · use Save project'}finally{saveRunning=false;if(saveAgain){saveAgain=false;saveDevice()}}}
async function restoreDevice(){if(!restorable||job)return;busy('Restoring your book…');try{let pages=[],backgrounds=new Map();for(let p of restorable.pages){let blob=await dbget(p.id);if(!blob)throw new Error('A saved image is missing. Open your project backup.');const {backgroundId,...page}=p;
if(backgroundId&&!backgrounds.has(backgroundId)){
  const key='background:'+backgroundId,background=await dbget(key);
  if(!background?.blob)throw new Error('A saved background image is missing. Open your project backup.');
  backgrounds.set(backgroundId,background);
  savedIds.add(key);
}
pages.push({...page,blob,background:backgrounds.get(backgroundId)});savedIds.add(p.id)}book={settings:{...defaults,...restorable.settings,numberMode:restorable.settings.numberMode||'reserve'},pages};active=Math.min(restorable.active||0,pages.length-1);undo=[];redo=[];$('recovery').classList.add('hidden');toast('Book restored.')}catch(e){toast(e.message)}finally{endBusy()}}
function base64Blob(blob){return new Promise((resolve,reject)=>{let r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(new Error('Cannot read page for backup'));r.readAsDataURL(blob)})}
async function saveProject(){if(job)return;busy('Saving editable project…');try{let pages=[];for(let i=0;i<book.pages.length;i++){if(cancelled)return;let p=book.pages[i];busyProgress(`Packing page ${i+1} of ${book.pages.length}`,i/book.pages.length);const {blob,background,...page}=p;pages.push({...page,backgroundId:background?.id,data:await base64Blob(blob)});await pause()}const backgrounds=[];for(const [id,background] of projectBackgrounds(book.pages)){if(cancelled)return;backgrounds.push({id,name:background.name,data:await base64Blob(background.blob)});}download(new Blob([JSON.stringify({app:'PrintPrepStudio',version:1,settings:book.settings,pages,active,backgrounds})],{type:'application/json'}),'Print_Prep_Project.printprep');toast('Project backup downloaded. It includes original pages and editable changes.')}catch(e){toast('Backup failed: '+e.message)}finally{endBusy()}}
function checkProject(p){if(!p||p.app!=='PrintPrepStudio'||p.version!==1||!Array.isArray(p.pages)||p.pages.length>1500)throw new Error('Not a supported ImagesToBook project.');let s=p.settings;if(!s||!Number.isFinite(s.w)||!Number.isFinite(s.h)||s.w<4||s.w>8.5||s.h<6||s.h>11.69)throw new Error('Invalid project page size.');for(let [k,range] of Object.entries({inside:[0,2],outside:[.25,2],top:[.25,2],bottom:[.25,2],numberFrom:[1,9999],numberStart:[1,99999],numberSize:[8,18],numberEdge:[.25,1.5],dpi:[0,301],quality:[0,1],importDpi:[100,300]})){if(s[k]!==undefined&&(!Number.isFinite(s[k])||s[k]<range[0]||s[k]>range[1]))throw new Error('Invalid project settings.');}if(s.ebookPreset!==undefined&&!['ultra','hd','balanced','compact','target'].includes(s.ebookPreset))throw new Error('Invalid ebook preset.');if(s.ebookTarget!==undefined&&![10,15,20,25].includes(s.ebookTarget))throw new Error('Invalid ebook target.');if(s.ebookSharp!==undefined&&typeof s.ebookSharp!=='boolean')throw new Error('Invalid ebook sharpening setting.');if(s.outputMode!==undefined&&!['print','bleed','ebook'].includes(s.outputMode))throw new Error('Invalid output mode.');if(s.bleedPlacement!==undefined&&!['safe','full','autofit','trim'].includes(s.bleedPlacement))throw Error('Invalid bleed placement.');for(let z of p.pages)if(z.edit?.bleedPlacement!==undefined&&!['inherit','safe','full','autofit','trim'].includes(z.edit.bleedPlacement))throw Error('Invalid page bleed placement.');if(s.pageFit!==undefined&&!['fit','fill'].includes(s.pageFit))throw new Error('Invalid page fitting.');for(let z of p.pages)if(z.edit?.fit!==undefined&&!['inherit','fit','fill'].includes(z.edit.fit))throw new Error('Invalid page fit override.');if(s.numberMode!==undefined&&!['overlay','reserve'].includes(s.numberMode))throw new Error('Invalid numbering layout.');if(typeof s.title!=='string')throw new Error('Invalid project title.');if(!['top','bottom'].includes(s.numberPos)||!['left','center','right'].includes(s.numberAlign))throw new Error('Invalid numbering settings.');for(let x of p.pages){if(!Array.isArray(x.edit?.erases)||x.edit.erases.some(r=>!['x','y','w','h'].every(k=>Number.isFinite(r[k])&&r[k]>=0&&r[k]<=1)))throw new Error('Invalid erase areas.');if(typeof x.data!=='string'||!/^data:image\/(png|jpeg|webp);base64,/.test(x.data))throw new Error('Project contains an invalid image.');if(!x.edit||!x.edit.crop||!['l','r','t','b'].every(k=>Number.isFinite(x.edit.crop[k])&&x.edit.crop[k]>=0&&x.edit.crop[k]<1)||x.edit.crop.l+x.edit.crop.r>=.99||x.edit.crop.t+x.edit.crop.b>=.99)throw new Error('Project contains invalid crop settings.');if(![0,90,180,270].includes(x.edit.rotation)||!Number.isFinite(x.edit.scale)||x.edit.scale<1||x.edit.scale>100||!Number.isFinite(x.edit.ax)||x.edit.ax<0||x.edit.ax>1||!Number.isFinite(x.edit.ay)||x.edit.ay<0||x.edit.ay>1)throw new Error('Invalid placement in project.');}}
function dataToBlob(data){let [head,body]=data.split(','),bin=atob(body),arr=Uint8Array.from(bin,c=>c.charCodeAt(0));return new Blob([arr],{type:head.match(/data:([^;]+)/)[1]})}
async function openProject(file){if(!file||job)return;busy('Opening editable project…');try{let p=JSON.parse(await file.text());checkProject(p);
const backgrounds=new Map();
if(p.backgrounds!==undefined&&(!Array.isArray(p.backgrounds)||p.backgrounds.length>p.pages.length))throw new Error('Invalid project backgrounds.');
for(const item of p.backgrounds||[]){
  if(!item||typeof item.name!=='string'||typeof item.id!=='string'||backgrounds.has(item.id)||
     typeof item.data!=='string'||!/^data:image\/(png|jpeg|webp);base64,/.test(item.data))throw new Error('Invalid project background.');
  const background={id:crypto.randomUUID(),name:item.name,blob:dataToBlob(item.data)};
  await loadBackground(background);
  backgrounds.set(item.id,background);
}
let pages=[];for(let i=0;i<p.pages.length;i++){if(cancelled)return;let old=p.pages[i],fresh=await makePage(dataToBlob(old.data),old.name);fresh.edit={...pageDefaults(),...clone(old.edit)};fresh.blank=!!old.blank;if(old.backgroundId!==undefined){if(!backgrounds.has(old.backgroundId))throw new Error('A project background image is missing.');fresh.background=backgrounds.get(old.backgroundId);fresh.backgroundScale=backgroundScale(old);}if(Number.isSafeInteger(old.importOrdinal))fresh.importOrdinal=old.importOrdinal;pages.push(fresh);busyProgress(`Restoring page ${i+1}`,i/p.pages.length)}pushHistory();book={settings:{...defaults,...p.settings,numberMode:p.settings.numberMode||'reserve'},pages};active=Math.max(0,Math.min(p.active||0,pages.length-1));changed();$('recovery').classList.add('hidden');toast('Editable project opened.')}catch(e){toast('Cannot open project: '+e.message)}finally{endBusy()}}
// Bind compact, familiar controls.
$('bookTab').onclick=()=>tab('book');$('pageTab').onclick=()=>tab('page');$('qualityTab').onclick=()=>tab('quality');$('quickEditBtn').onclick=()=>{setFocus(false);document.body.classList.remove('hide-settings');updateCanvasControls();tab('page');schedulePreview();};$('pageSearch').oninput=()=>renderList();$('addBtn').onclick=$('emptyAdd').onclick=()=>$('addInput').click();$('addInput').onchange=e=>{importFiles(e.target.files);e.target.value=''};$('insertBtn').onclick=()=>$('insertInput').click();$('insertInput').onchange=e=>{importFiles(e.target.files,'insert');e.target.value=''};$('replaceBtn').onclick=()=>$('replaceInput').click();$('replaceInput').onchange=e=>{replaceFile(e.target.files[0]);e.target.value=''};$('saveProject').onclick=saveProject;$('openProject').onclick=()=>{if(book.pages.length&&!confirm('Open a project in place of this book? Save a backup first if needed.'))return;$('projectInput').click()};$('projectInput').onchange=e=>{openProject(e.target.files[0]);e.target.value=''};$('restoreBtn').onclick=restoreDevice;$('dismissRestore').onclick=()=>{$('recovery').classList.add('hidden');restorable=null};$('undoBtn').onclick=()=>historyMove(undo,redo);$('redoBtn').onclick=()=>historyMove(redo,undo);$('cancelJob').onclick=()=>{cancelled=true;$('busyText').textContent='Cancelling after the current page…'};
$('prevBtn').onclick=()=>{active=Math.max(0,active-1);sync()};$('nextBtn').onclick=()=>{active=Math.min(book.pages.length-1,active+1);sync()};$('jumpPage').onchange=e=>{active=Math.max(0,Math.min(book.pages.length-1,(+e.target.value||1)-1));sync()};for(const id of ['guides','trimGuide','safeAreaGuide'])$(id).onchange=()=>renderPreview();window.addEventListener('resize',schedulePreview);$('zoomIn').onclick=()=>{if(!current())return;zoom=Math.min(400,(zoom||$('paper').clientWidth/book.settings.w)*1.2);renderPreview()};$('zoomOut').onclick=()=>{if(!current())return;zoom=Math.max(16,(zoom||$('paper').clientWidth/book.settings.w)/1.2);renderPreview()};$('zoomFit').onclick=()=>{zoom=0;previewFit='page';$('stage').scrollTop=0;$('stage').scrollLeft=0;renderPreview()};$('zoomWidth').onclick=()=>{zoom=0;previewFit='width';$('stage').scrollTop=0;$('stage').scrollLeft=0;renderPreview()};$('togglePages').onclick=()=>toggleCanvasPanel('pages');$('toggleSettings').onclick=()=>toggleCanvasPanel('settings');$('focusBtn').onclick=()=>setFocus(!document.body.classList.contains('focus-mode'));if(typeof ResizeObserver==='function'){new ResizeObserver(schedulePreview).observe($('stage'));}
// Scroll over the fitted page to navigate, leaving zoomed previews available for panning.
let lastWheelPageTurn = -Infinity;
$('stage').addEventListener('wheel', event => {
  if (event.defaultPrevented || !event.cancelable || job || book.pages.length < 2 ||
      $('paper').classList.contains('hidden') || event.ctrlKey || event.metaKey || event.shiftKey ||
      Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;

  const stage = event.currentTarget;
  if ((zoom || previewFit === 'width') && stage.scrollHeight > stage.clientHeight + 1) return;

  const direction = Math.sign(event.deltaY);
  const target = active + direction;
  if (target < 0 || target >= book.pages.length) return;

  event.preventDefault();
  const now = performance.now();
  if (now - lastWheelPageTurn < 160) return;
  lastWheelPageTurn = now;
  $(direction < 0 ? 'prevBtn' : 'nextBtn').click();
}, { passive: false });

// Only a horizontal swipe on the fitted mobile preview turns a page.
const previewPaper = $('paper');
let pageSwipe = null;
previewPaper.addEventListener('pointerdown', event => {
  if (event.pointerType !== 'touch') return;
  pageSwipe = null;
  if (!event.isPrimary || !document.body.classList.contains('mobile-layout') ||
      zoom || previewFit !== 'page' || job || book.pages.length < 2) return;
  pageSwipe = { id: event.pointerId, x: event.clientX, y: event.clientY, page: current() };
});
previewPaper.addEventListener('pointercancel', () => { pageSwipe = null; });
previewPaper.addEventListener('pointerup', event => {
  if (event.pointerId !== pageSwipe?.id) return;
  const start = pageSwipe;
  pageSwipe = null;
  if (job || zoom || previewFit !== 'page' || current() !== start.page) return;
  const dx = event.clientX - start.x;
  const dy = event.clientY - start.y;
  if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
  const target = active + (dx < 0 ? 1 : -1);
  if (target >= 0 && target < book.pages.length) $(dx < 0 ? 'nextBtn' : 'prevBtn').click();
});

$('autoFitBtn').onclick=()=>{if(!book.pages.length)return;mutate(()=>{book.settings.inside=Math.max(book.settings.inside,requiredGutter());book.settings.top=Math.max(.3,book.settings.top);book.settings.bottom=Math.max(.3,book.settings.bottom);book.settings.outside=Math.max(.3,book.settings.outside);book.settings.pageFit='fit';if(isBleed())book.settings.bleedPlacement='safe';for(let p of book.pages){if(isBleed())delete p.edit.bleedPlacement;p.edit.fit='inherit';p.edit.scale=100;p.edit.ax=p.edit.ay=.5}});toast(book.settings.outputMode==='ebook'?'All images fitted to the full ebook page without cropping.':'Every page fitted inside safe margins. Existing crops and cleanup were preserved.')};$('sortBtn').onclick=()=>{let id=current()?.id;mutate(()=>{book.pages.sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true,sensitivity:'base'}));active=Math.max(0,book.pages.findIndex(p=>p.id===id))})};$('blankBtn').onclick=async()=>{if(job)return;let c=canvas(850,1100),x=c.getContext('2d');x.fillStyle='white';x.fillRect(0,0,c.width,c.height);let p=await makePage(await fileBlob(c),'Blank page');p.blank=true;mutate(()=>{let at=book.pages.length?active+1:0;book.pages.splice(at,0,p);active=at})};$('clearBtn').onclick=()=>{if(book.pages.length&&confirm('Remove all pages from this book? You can Undo this.'))mutate(()=>{book.pages=[];active=0})};$('deleteBtn').onclick=()=>{if(current()&&confirm(`Delete page ${active+1}? You can Undo this.`))mutate(()=>{book.pages.splice(active,1);active=Math.max(0,Math.min(active,book.pages.length-1))})};function movePage(delta){let to=active+delta;if(to<0||to>=book.pages.length)return;mutate(()=>{let [p]=book.pages.splice(active,1);book.pages.splice(to,0,p);active=to})}$('upBtn').onclick=()=>movePage(-1);$('downBtn').onclick=()=>movePage(1);
$('cropBtn').onclick=()=>openCrop('crop');$('eraseBtn').onclick=()=>openCrop('erase');$('commitCrop').onclick=commitCrop;$('closeCrop').onclick=$('cancelCrop').onclick=()=>$('cropModal').classList.add('hidden');$('borderBtn').onclick=()=>cleanupAll(false);$('borderAll').onclick=()=>{if(confirm('Detect and crop outer border lines on all pages? Changes are reversible.'))cleanupAll(true)};$('trimWhite').onclick=()=>cleanupAll(false,true);$('rotateBtn').onclick=()=>editCurrent(e=>e.rotation=(e.rotation+90)%360);$('resetPage').onclick=()=>{if(current()&&confirm('Restore the original image and remove all crop/erase changes for this page?'))editCurrent(e=>Object.assign(e,pageDefaults()))};$('fitPage').onclick=()=>editCurrent(e=>{e.fit='fit';if(isBleed())e.bleedPlacement='safe';e.scale=100;e.ax=e.ay=.5});$('hideNumber').onchange=e=>editCurrent(ed=>ed.hideNumber=e.target.checked);$('pageScale').oninput=e=>{if(!current())return;$('scaleLabel').textContent=e.target.value+'%'};$('pageScale').onchange=e=>editCurrent(ed=>ed.scale=+e.target.value);
['Top','Bottom','Left','Right'].forEach((k,i)=>$('crop'+k).onchange=e=>editCurrent(ed=>{let c={...ed.crop};c[['t','b','l','r'][i]]=Math.max(0,Math.min(45,+e.target.value||0))/100;ed.crop=validateCrop(c)}));$('applyCropAll').onclick=()=>{if(!current())return;if(!confirm('Apply the current crop percentages to every page? This replaces existing crops, but can be undone.'))return;let crop=clone(current().edit.crop);mutate(()=>book.pages.forEach(p=>p.edit.crop=clone(crop)))};$('layoutAll').onclick=()=>{if(!current())return;let {scale,ax,ay,fit,bleedPlacement}=current().edit;mutate(()=>book.pages.forEach(p=>Object.assign(p.edit,{scale,ax,ay,fit})));toast('Placement applied to all pages. Individual crops preserved.')};for(let y of [0,.5,1])for(let x of [0,.5,1]){let b=document.createElement('button');b.dataset.x=x;b.dataset.y=y;b.textContent=({0:'↑',.5:'•',1:'↓'})[y]+({0:' left',.5:' center',1:' right'})[x];b.title=['Top','Middle','Bottom'][y*2]+' '+['left','center','right'][x*2];b.onclick=()=>editCurrent(e=>{e.ax=x;e.ay=y});$('aligns').append(b)}
const numSettings={inside:[0,2],outside:[.25,2],top:[.25,2],bottom:[.25,2],numberFrom:[1,9999],numberStart:[1,99999],numberSize:[8,18],numberEdge:[.25,1.5],dpi:[0,301],quality:[0,1],importDpi:[100,300]};for(let [id,[lo,hi]]of Object.entries(numSettings))$(id).onchange=e=>{let val=Number(e.target.value);if(!Number.isFinite(val)){sync();return}mutate(()=>book.settings[id]=Math.max(lo,Math.min(hi,val)))};[['mirrorMargins','mirrorMargins'],['numberEnabled','numbers'],['numberMirror','numberMirror']].forEach(([id,key])=>$(id).onchange=e=>mutate(()=>book.settings[key]=e.target.checked));for(let key of ['numberMode','numberPos','numberAlign','pageFit'])$(key).onchange=e=>mutate(()=>book.settings[key]=e.target.value);$('bookTitle').onchange=e=>mutate(()=>book.settings.title=e.target.value.trim()||'My Book Interior');$('trim').onchange=e=>mutate(()=>{book.settings.trim=e.target.value;if(e.target.value!=='custom')[book.settings.w,book.settings.h]=e.target.value.split(',').map(Number);zoom=0});for(let [id,key,max]of [['customW','w',8.5],['customH','h',11.69]])$(id).onchange=e=>mutate(()=>{book.settings[key]=Math.max(key==='w'?4:6,Math.min(max,+e.target.value||8.5));zoom=0});$('exportBtn').onclick=$('checksBtn').onclick=openExport;$('closeExport').onclick=$('cancelExport').onclick=()=>{if(!job)$('exportModal').classList.add('hidden')};$('downloadPdf').onclick=exportPDF;$('ebookPreset').onchange=e=>mutate(()=>book.settings.ebookPreset=e.target.value);$('ebookTarget').onchange=e=>mutate(()=>book.settings.ebookTarget=Number(e.target.value));$('ebookSharp').onchange=e=>mutate(()=>book.settings.ebookSharp=e.target.checked);$('estimateEbookSize').onclick=estimateEbookSize;
$('licenseBtn').onclick=()=>{let text='PDF.js\nCopyright Mozilla Foundation and contributors\nLicensed under the Apache License, Version 2.0.\n\n'+(window.PDFJS_LICENSE||'');download(new Blob([text],{type:'text/plain'}),'PDFjs_Apache_License.txt')};
window.addEventListener('keydown',e=>{if(e.key==='Escape'&&document.body.classList.contains('focus-mode')&&$('cropModal').classList.contains('hidden')&&$('exportModal').classList.contains('hidden')&&!job){setFocus(false);return;}if(job||['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName))return;if(!$('cropModal').classList.contains('hidden')){if(e.key==='Escape')$('cropModal').classList.add('hidden');return}if(e.ctrlKey||e.metaKey){if(e.key.toLowerCase()==='z'){e.preventDefault();historyMove(e.shiftKey?redo:undo,e.shiftKey?undo:redo)}}else if(e.key==='ArrowLeft')$('prevBtn').click();else if(e.key==='ArrowRight')$('nextBtn').click()});
let fileDrag=0;document.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault()});document.addEventListener('dragenter',e=>{if(e.dataTransfer.types.includes('Files')){fileDrag++;$('workspace').classList.add('dragover')}});document.addEventListener('dragleave',()=>{if(--fileDrag<=0){fileDrag=0;$('workspace').classList.remove('dragover')}});document.addEventListener('drop',e=>{if(e.dataTransfer.files.length){e.preventDefault();fileDrag=0;$('workspace').classList.remove('dragover');if(!$('cropModal').classList.contains('hidden')||!$('exportModal').classList.contains('hidden'))return;importFiles(e.dataTransfer.files)}});window.addEventListener('beforeunload',e=>{if(job||dirty){e.preventDefault();e.returnValue='Save your project before leaving.'}});

$('outputMode').onchange=e=>mutate(()=>setOutputMode(e.target.value));
$('pageFitOverride').onchange=e=>editCurrent(ed=>ed.fit=e.target.value);
$('cropToPage').onclick=async()=>{if(!current())return;await openCrop('crop');$('cropRatio').value='page';$('cropRatio').onchange();};
(async()=>{try{db=await openDB();restorable=await dbget('project');if(restorable?.pages?.length)$('recovery').classList.remove('hidden')}catch(e){$('saveStatus').textContent='Use Save project for a backup'}sync()})();
