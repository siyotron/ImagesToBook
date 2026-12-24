'use strict';
(()=>{
  const el=(tag,attrs={},content='')=>{const n=document.createElement(tag);for(const [k,v] of Object.entries(attrs)) k==='class'?n.className=v:n.setAttribute(k,v);if(content)n.textContent=content;return n;};
  const uid=()=>crypto.randomUUID?crypto.randomUUID():Date.now()+'-'+Math.random();
  const collator=new Intl.Collator(undefined,{numeric:true,sensitivity:'base'});
  let selected=new Set(),anchor=null,selectMode=false,copied=null,ordinal=0,lastBook=book,menuTarget=null,dragSelected=null,hold=null,lastTouch=0,lastClick=null;
  function ensureOrdinals(){for(const p of book.pages)if(Number.isSafeInteger(p.importOrdinal))ordinal=Math.max(ordinal,p.importOrdinal);for(const p of book.pages)if(!Number.isSafeInteger(p.importOrdinal))p.importOrdinal=++ordinal;}
  function chosen(){return book.pages.filter(p=>selected.has(p.id));}
  function targets(){const list=chosen();return list.length?list:current()?[current()]:[];}
  function byId(id){return book.pages.findIndex(p=>p.id===id);}
  function clear(){selected.clear();anchor=null;selectMode=false;paint();}
  function safe(){return !job&&!document.querySelector('.modal:not(.hidden), dialog[open]');}
  function selectAt(i,ev={}){
    const p=book.pages[i];if(!p)return;
    if(ev.shiftKey&&anchor&&byId(anchor)>=0){if(!ev.ctrlKey&&!ev.metaKey)selected.clear();const a=byId(anchor);for(let k=Math.min(a,i);k<=Math.max(a,i);k++)selected.add(book.pages[k].id);}
    else if(ev.ctrlKey||ev.metaKey||selectMode){if(selected.has(p.id))selected.delete(p.id);else selected.add(p.id);anchor=p.id;}
    else{selected=new Set([p.id]);anchor=p.id;}
    active=i;sync();
  }
  // A group is an artwork followed by its blank backs; leading blanks remain at the front.
  function groups(){const prefix=[],g=[];for(const p of book.pages){if(p.blank){if(g.length)g[g.length-1].push(p);else prefix.push(p);}else g.push([p]);}return{prefix,g};}
  const sort=el('select',{id:'sortOrder','aria-label':'Sort pages by'});for(const [v,t] of [['','Sort by…'],['original','Original import order'],['asc','Name (A–Z)'],['desc','Name (Z–A)'],['reverse','Reverse current order']])sort.append(el('option',{value:v},t));
  $('sortBtn').replaceWith(sort);
  sort.onchange=()=>{const v=sort.value;sort.value='';if(!v||job||!book.pages.length)return;ensureOrdinals();const old=current()?.id,{prefix,g}=groups();if(v==='reverse')g.reverse();else g.sort((a,b)=>v==='original'?a[0].importOrdinal-b[0].importOrdinal:(v==='asc'?1:-1)*collator.compare(a[0].name,b[0].name));mutate(()=>{book.pages=[...prefix,...g.flat()];active=Math.max(0,byId(old))});toast('Pages sorted. Blank backs stayed with their artwork. Undo is available.');};
  // Contextual controls stay inside the existing preview toolbar.
  const bar=el('div',{class:'explorer-bar'});
  const modeBtn=el('button',{type:'button','aria-pressed':'false',id:'selectModeBtn',title:'Ctrl+click to toggle, Shift+click for a range, Ctrl+A for all, Esc to clear'},'Select pages');
  const allBtn=el('button',{type:'button',id:'selectAllBtn'},'Select all');
  const smart=el('select',{id:'smartSelect','aria-label':'Smart selection'});
  [['','Smart select…'],['blank','Blank pages'],['low','Below 300 DPI'],['duplicate','Duplicate artwork (exact)']].forEach(([v,t])=>smart.append(el('option',{value:v},t)));
  const count=el('strong',{class:'selection-count','aria-live':'polite'},'0 selected');
  const bulk=el('button',{id:'bulkActions',type:'button',class:'primary hidden'},'Actions');
  const clearBtn=el('button',{id:'clearSelection',type:'button',class:'hidden'},'Deselect');
  bar.append(modeBtn,allBtn,smart,count,bulk,clearBtn);document.querySelector('.preview-views').after(bar);
  modeBtn.onclick=()=>{selectMode=!selectMode;if(selectMode&&current()&&!selected.size){selected.add(current().id);anchor=current().id;}paint();};
  allBtn.onclick=()=>{selected=new Set(book.pages.map(p=>p.id));selectMode=true;anchor=current()?.id||null;paint();};
  clearBtn.onclick=clear;
  const ctxMenu=el('div',{id:'pageContextMenu',class:'page-context hidden',role:'menu','aria-label':'Page actions'});document.body.append(ctxMenu);
  function closeMenu(){ctxMenu.classList.add('hidden');ctxMenu.replaceChildren();menuTarget=null;}
  function menuItem(label,fn,disabled=false,danger=false){const b=el('button',{type:'button',role:'menuitem',class:danger?'danger':''},label);b.disabled=disabled;b.onclick=()=>{closeMenu();fn();};ctxMenu.append(b);}
  function separator(label){ctxMenu.append(el('div',{class:'menu-section'},label));}
  function revealMenu(x,y,p=null){
    if(!safe())return;closeMenu();menuTarget=p?.id||null;const list=targets(),n=list.length,one=n===1&&!!p;
    separator(n?(n===1?'Page '+(byId(list[0].id)+1):n+' pages selected'):'Page actions');
    if(one){
      menuItem('Edit page',()=>{tab('page');$('largePageView').click();});menuItem('Crop image',()=>openCrop('crop'),p.blank);
      menuItem('Erase area',()=>openCrop('erase'),p.blank);menuItem('Replace image',()=>$('replaceInput').click());menuItem('Insert image before',()=>chooseInsert(p.id,true));menuItem('Insert image after',()=>chooseInsert(p.id,false));
      separator('Arrange');
    }
    menuItem('Duplicate '+(one?'page':'selected pages'),duplicate,!n);
    menuItem('Rotate left (90°)',()=>rotate(-90),!list.some(p=>!p.blank));
    menuItem('Rotate right (90°)',()=>rotate(90),!list.some(p=>!p.blank));
    menuItem('Auto-fit '+(one?'page':'selected pages'),autoFit,!n);
    menuItem('Smart Fit · trim whitespace',()=>window.smartFitPages?.(targets()),!list.some(p=>!p.blank)||!window.smartFitPages);
    menuItem('Insert blank before',()=>insertBlanks(true),!n);menuItem('Insert blank after',()=>insertBlanks(false),!n);
    menuItem('Move to beginning',()=>moveTo(1),!n);
    menuItem('Move to end',()=>moveTo(book.pages.length-n+1),!n);
    menuItem('Move to page number…',()=>askMove(),!n);
    separator('Settings');
    menuItem('Image appearance…',()=>window.openColorBulk?.(targets()),!list.some(p=>!p.blank)||!window.openColorBulk);
    menuItem('Copy page settings',copySettings,!one||p.blank);
    menuItem('Paste settings to '+(one?'page':'selected pages'),()=>pasteSettings(false),!copied||!n);
    menuItem('Apply current crop to selected',()=>applyCrop(),!n||!current());
    menuItem('Trim white borders',()=>trimSelected(),!list.some(p=>!p.blank));
    separator('Export');
    if(one)menuItem('Download page as PNG',()=>exportPNG(false),!n);
    menuItem('Export selected PDF',exportPDFSubset,!n);menuItem('Download selected PNGs as ZIP',()=>exportPNG(true),!n);
    separator('Manage');menuItem('Delete '+(one?'page':n+' selected pages'),removeSelected,!n,true);
    ctxMenu.classList.remove('hidden');ctxMenu.style.left='0px';ctxMenu.style.top='0px';const rect=ctxMenu.getBoundingClientRect();
    ctxMenu.style.left=Math.max(8,Math.min(x,innerWidth-rect.width-8))+'px';ctxMenu.style.top=Math.max(8,Math.min(y,innerHeight-rect.height-8))+'px';
    ctxMenu.querySelector('button:not(:disabled)')?.focus({preventScroll:true});
  }
  bulk.onclick=()=>{const r=bulk.getBoundingClientRect(),list=targets();if(list.length===1){active=byId(list[0].id);sync();}revealMenu(r.left,r.bottom+5,list.length===1?list[0]:null)};
  document.addEventListener('pointerdown',e=>{if(!ctxMenu.classList.contains('hidden')&&!ctxMenu.contains(e.target)&&!e.target.closest('#bulkActions,.page-more'))closeMenu();},true);
  window.addEventListener('resize',closeMenu);
  function action(fn,success){if(!safe())return;const list=targets();if(!list.length)return;const old=current()?.id;mutate(()=>{fn(list);active=Math.max(0,Math.min(book.pages.length-1,byId(old)>=0?byId(old):active));});if(success)toast(success);}
  function duplicate(){if(book.pages.length+targets().length>1500){toast('The project limit is 1,500 pages.');return;}action(list=>{let at=byId(list[list.length-1].id)+1;while(at<book.pages.length&&book.pages[at].blank)at++;const fresh=list.map(p=>({...p,id:uid(),edit:clone(p.edit),importOrdinal:++ordinal}));book.pages.splice(at,0,...fresh);selected=new Set(fresh.map(p=>p.id));anchor=fresh[0].id;},'Selected pages duplicated together. Undo is available.');}
  function rotate(delta){action(list=>list.forEach(p=>{if(!p.blank)p.edit.rotation=(p.edit.rotation+delta+360)%360;}),'Selected artwork rotated.');}
  function autoFit(){action(list=>list.forEach(p=>Object.assign(p.edit,{fit:'fit',scale:100,ax:.5,ay:.5})),'Selected pages fitted; other pages unchanged.');}
  function removeSelected(){if(!safe())return;const list=targets();if(!list.length||!confirm('Delete '+list.length+' selected page(s)? You can undo.'))return;action(pages=>{const ids=new Set(pages.map(p=>p.id));book.pages=book.pages.filter(p=>!ids.has(p.id));selected.clear();anchor=null;},'Selected pages deleted. Undo is available.');}
  function moveTo(position){const list=targets();if(!list.length)return;const max=book.pages.length-list.length+1;if(!Number.isInteger(position)||position<1||position>max){toast('Choose a position from 1 to '+max+'.');return;}action(pages=>{const ids=new Set(pages.map(p=>p.id));const rest=book.pages.filter(p=>!ids.has(p.id));rest.splice(position-1,0,...pages);book.pages=rest;},'Selected pages moved together.');}
  function askMove(){const n=targets().length;if(!n)return;const v=prompt('Move selection to final page position (1–'+(book.pages.length-n+1)+'):',String(active+1));if(v!==null&&v.trim())moveTo(Number(v));}
  async function insertBlanks(before){if(!safe())return;const list=targets();if(!list.length)return;if(book.pages.length+list.length>1500){toast('The project limit is 1,500 pages.');return;}const ids=new Set(list.map(p=>p.id));try{const cv=canvas(850,1100),g=cv.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,cv.width,cv.height);const sample=await makePage(await fileBlob(cv),'Blank page');sample.blank=true;if(!safe())return;action(()=>{book.pages=book.pages.flatMap(p=>{if(!ids.has(p.id))return[p];const blank={...sample,id:uid(),edit:clone(sample.edit),importOrdinal:++ordinal};return before?[blank,p]:[p,blank];});},'Blank pages inserted.');}catch(e){toast(e.message);}}
  function copySettings(){if(!current())return;copied=clone(current().edit);toast('Page settings copied. Select target pages and paste.');paint();}
  function pasteSettings(all=false){if(!copied){toast('Copy page settings first.');return;}const list=all?book.pages:targets();if(!list.length||!safe())return;mutate(()=>{for(const p of list)if(!p.blank)p.edit=clone(copied)});toast('Settings pasted to '+list.filter(p=>!p.blank).length+' artwork page(s).');}
  function applyCrop(){if(!current())return;const crop=clone(current().edit.crop);action(list=>list.forEach(p=>{if(!p.blank)p.edit.crop=clone(crop)}),'Crop applied to selected pages only.');}
  const pageCopy=el('div',{class:'page-copy-controls'});
  const copyBtn=el('button',{type:'button'},'Copy page settings'),pasteBtn=el('button',{type:'button'},'Paste to selected'),pasteAllBtn=el('button',{type:'button'},'Paste to all');
  pageCopy.append(copyBtn,pasteBtn,pasteAllBtn);$('pagePanel').prepend(pageCopy);
  copyBtn.onclick=copySettings;pasteBtn.onclick=()=>pasteSettings(false);pasteAllBtn.onclick=()=>pasteSettings(true);
  const cropSelectedBtn=el('button',{type:'button',class:'btnfull'},'Apply crop to selected');
  $('applyCropAll').after(cropSelectedBtn);cropSelectedBtn.onclick=applyCrop;
  const layoutSelectedBtn=el('button',{type:'button',class:'btnfull'},'Apply placement to selected');
  $('layoutAll').after(layoutSelectedBtn);layoutSelectedBtn.onclick=()=>{if(!current())return;const {scale,ax,ay,fit,bleedPlacement='inherit'}=current().edit;action(list=>list.forEach(p=>Object.assign(p.edit,{scale,ax,ay,fit,bleedPlacement})),'Placement applied to selected pages.');};
  const insertInput=el('input',{type:'file',multiple:'',accept:'image/png,image/jpeg,image/webp,application/pdf',hidden:''});document.body.append(insertInput);let insertRequest=null;
  function chooseInsert(id,before){insertRequest={id,before};insertInput.click();}
  insertInput.onchange=async()=>{const req=insertRequest,files=Array.from(insertInput.files);insertInput.value='';insertRequest=null;if(!req||!files.length||job)return;const k=byId(req.id);if(k<0)return;active=k;await importFiles(files,req.before?'insertBefore':'insert');};
  async function trimSelected(){const list=targets().filter(p=>!p.blank);if(!list.length||!safe())return;busy('Trimming selected white edges…');try{let changes=[];for(let i=0;i<list.length;i++){if(cancelled)break;const p=list[i];busyProgress('Page '+(i+1)+' of '+list.length,i/list.length);const crop=await analyzeBorder(p,true);if(crop)changes.push([p,crop]);await pause();}if(!cancelled&&changes.length){pushHistory();for(const [p,crop] of changes)p.edit.crop=crop;changed();toast(changes.length+' selected pages cleaned. Undo is available.');}else if(!cancelled)toast('No confident white borders found.');}catch(e){toast(e.message)}finally{endBusy();}}
  smart.onchange=async()=>{const v=smart.value;smart.value='';if(!v||!safe())return;let found=[];
    if(v==='blank')found=book.pages.filter(p=>p.blank);
    else if(v==='low')found=book.pages.filter((p,i)=>!p.blank&&layout(p,i).dpi<300);
    else{busy('Checking exact duplicate images…');try{const seen=new Set();for(let i=0;i<book.pages.length;i++){if(cancelled)break;const p=book.pages[i];if(p.blank)continue;busyProgress('Checking '+(i+1)+' of '+book.pages.length,i/book.pages.length);const hash=await crypto.subtle.digest('SHA-256',await p.blob.arrayBuffer());const key=Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('');if(seen.has(key))found.push(p);else seen.add(key);}if(cancelled){endBusy();return;}}catch(e){toast('Duplicate check requires a secure browser.');endBusy();return;}endBusy();}
    selected=new Set(found.map(p=>p.id));selectMode=found.length>0;anchor=found[0]?.id||null;if(found.length)active=byId(found[0].id);sync();toast(found.length+' matching page(s) selected. Nothing deleted.');
  };
  function paint(){const valid=new Set(book.pages.map(p=>p.id));for(const id of selected)if(!valid.has(id))selected.delete(id);if(anchor&&!valid.has(anchor))anchor=null;for(const wrap of document.querySelectorAll('[data-explorer-page]')){const marked=selected.has(wrap.dataset.explorerPage);wrap.classList.toggle('is-selected',marked);const check=wrap.querySelector('.page-checkbox');if(check)check.checked=marked;}document.body.classList.toggle('multi-select-mode',selectMode||selected.size>1);modeBtn.setAttribute('aria-pressed',String(selectMode));count.textContent=selected.size+' selected';bulk.classList.toggle('hidden',!selected.size);clearBtn.classList.toggle('hidden',!selected.size&&!selectMode);allBtn.disabled=!book.pages.length;modeBtn.disabled=!book.pages.length;smart.disabled=!book.pages.length;copyBtn.disabled=!current()||current().blank;pasteBtn.disabled=!copied||!targets().length;pasteAllBtn.disabled=!copied||!book.pages.length;cropSelectedBtn.disabled=!current()||!targets().length;layoutSelectedBtn.disabled=!current()||!targets().length;refreshBackgroundControls();}
  function decorate(container,selector){
    if(!container)return;
    for(const node of container.querySelectorAll(selector)){
      if(node.closest('[data-explorer-page]'))continue;
      const label=node.getAttribute('aria-label')||'',m=label.match(/page (\d+)/i),p=m&&book.pages[Number(m[1])-1];if(!p)continue;
      const w=el('div',{class:selector==='.thumb'?'explorer-list-wrap':'explorer-tile-wrap','data-explorer-page':p.id});
      node.before(w);w.append(node);
      const check=el('input',{type:'checkbox',class:'page-checkbox','aria-label':'Select page '+m[1]});w.append(check);
      const more=el('button',{type:'button',class:'page-more','aria-label':'Actions for page '+m[1],title:'Page actions'},'⋮');w.append(more);
      node.draggable=true;
    }
    paint();
  }
  const backgroundControls=el('div',{class:'background-controls'});
  const backgroundTitle=el('h3',{},'Page background');
  const backgroundScope=el('select',{'aria-label':'Background applies to'});
  backgroundScope.append(el('option',{value:'selected'},'Selected pages'),el('option',{value:'all'},'All pages'));
  const backgroundPick=el('button',{type:'button'},'Choose image');
  const backgroundRemove=el('button',{type:'button'},'Remove background');
  const backgroundFile=el('input',{type:'file',accept:'image/png,image/jpeg,image/webp',hidden:''});
  const backgroundStatus=el('p',{class:'fit-note','aria-live':'polite'});
  const backgroundDrop=el('div',{class:'background-drop'});
  const backgroundThumb=el('canvas',{width:'48',height:'60',role:'img','aria-label':'Background preview',hidden:''});
  const backgroundHint=el('span',{},'Drop an image here');
  const backgroundActions=el('div',{class:'background-drop-actions'});
  backgroundActions.append(backgroundPick,backgroundHint);
  backgroundDrop.append(backgroundThumb,backgroundActions);
  const scaleControls=el('div',{class:'background-scale',hidden:''});
  const scaleLabel=el('label',{for:'backgroundScale'},'Scale');
  const scaleValue=el('output',{for:'backgroundScale'});
  const scaleInput=el('input',{id:'backgroundScale',type:'range',min:'50',max:'200',value:'100'});
  const resetScale=el('button',{type:'button'},'Reset to auto-fit');
  scaleControls.append(scaleLabel,scaleValue,scaleInput,resetScale);
  backgroundControls.append(backgroundTitle,backgroundScope,backgroundDrop,backgroundStatus,scaleControls,backgroundRemove,backgroundFile);
  $('outputModeInfo').after(backgroundControls);
  const backgroundTargets=()=>backgroundScope.value==='all'?book.pages:targets();
  let thumbnailVersion=0;
  async function refreshThumbnail(page,scale){
    const version=++thumbnailVersion;
    if(!page)return;
    const sheet=sheetSize();
    const ratio=60/Math.max(sheet.w,sheet.h);
    const thumb=canvas(sheet.w*ratio,sheet.h*ratio);
    const context=thumb.getContext('2d');
    context.fillStyle='#fff';
    context.fillRect(0,0,thumb.width,thumb.height);
    try{
      await drawBackground(context,{...page,backgroundScale:scale},thumb.width,thumb.height);
      if(version!==thumbnailVersion)return;
      backgroundThumb.width=thumb.width;
      backgroundThumb.height=thumb.height;
      backgroundThumb.getContext('2d').drawImage(thumb,0,0);
    }catch(error){
      if(version===thumbnailVersion)backgroundThumb.hidden=true;
    }
  }
  let previewBackgroundPage=null;
  function refreshBackgroundControls(){
    const pages=backgroundTargets(),withBackground=pages.filter(p=>p.background);
    previewBackgroundPage=withBackground.includes(current())?current():withBackground[0];
    backgroundPick.disabled=!pages.length||job;
    backgroundRemove.disabled=!withBackground.length||job;
    backgroundThumb.hidden=scaleControls.hidden=!previewBackgroundPage;
    scaleInput.disabled=resetScale.disabled=job;
    const scale=backgroundScale(previewBackgroundPage);
    scaleInput.value=scale;
    scaleValue.textContent=scale+'%';
    refreshThumbnail(previewBackgroundPage,scale);
    backgroundStatus.textContent=pages.length
      ? (withBackground.length===pages.length&&pages.every(p=>p.background===pages[0].background)
        ? pages[0].background.name : withBackground.length+' of '+pages.length+' pages have a background')
      : 'Add a page first.';
  }
  function setBackgroundScale(scale){
    if(!safe())return;
    const pages=backgroundTargets().filter(p=>p.background&&backgroundScale(p)!==scale);
    if(pages.length)mutate(()=>pages.forEach(p=>{p.backgroundScale=scale;}));
  }
  scaleInput.oninput=()=>{
    scaleValue.textContent=scaleInput.value+'%';
    refreshThumbnail(previewBackgroundPage,Number(scaleInput.value));
  };
  scaleInput.onchange=()=>setBackgroundScale(Number(scaleInput.value));
  resetScale.onclick=()=>setBackgroundScale(100);
  let backgroundRequest=null;
  const captureBackgroundTargets=()=>({book,ids:new Set(backgroundTargets().map(p=>p.id))});
  backgroundScope.onchange=refreshBackgroundControls;
  backgroundPick.onclick=()=>{
    if(!safe())return;
    backgroundRequest=captureBackgroundTargets();
    backgroundFile.click();
  };
  async function applyBackground(file,request){
    if(!file||!request)return;
    if(!['image/png','image/jpeg','image/webp'].includes(file.type)){toast('Choose a JPG, PNG, or WebP image.');return;}
    const background={id:uid(),name:file.name,blob:file};
    try{
      await loadBackground(background);
      if(job||book!==request.book)return;
      const pages=book.pages.filter(p=>request.ids.has(p.id));
      if(!pages.length)return;
      mutate(()=>pages.forEach(p=>{p.background=background;delete p.backgroundScale;}));
      toast('Background applied to '+pages.length+' page(s).');
    }catch(error){toast('Could not open that background image.');}
  }
  backgroundFile.onchange=()=>{
    const file=backgroundFile.files[0],request=backgroundRequest;
    backgroundFile.value='';
    backgroundRequest=null;
    return applyBackground(file,request);
  };
  for(const type of ['dragenter','dragover','dragleave','drop']){
    backgroundDrop.addEventListener(type,event=>{
      if(!event.dataTransfer.types.includes('Files'))return;
      event.preventDefault();
      event.stopPropagation();
      if(type==='drop'||(type==='dragleave'&&!backgroundDrop.contains(event.relatedTarget))){
        backgroundDrop.classList.remove('is-dragging');
      }
      if(!safe()||!backgroundTargets().length)return;
      if(type==='dragover')event.dataTransfer.dropEffect='copy';
      if(type==='dragenter')backgroundDrop.classList.add('is-dragging');
      if(type==='drop'){
        if(event.dataTransfer.files.length!==1){toast('Drop one background image at a time.');return;}
        applyBackground(event.dataTransfer.files[0],captureBackgroundTargets());
      }
    });
  }
  backgroundRemove.onclick=()=>{
    if(!safe())return;
    const pages=backgroundTargets().filter(p=>p.background);
    if(pages.length)mutate(()=>pages.forEach(p=>{delete p.background;delete p.backgroundScale;}));
  };
  const oldList=renderList;renderList=function(){oldList();decorate($('pageList'),'.thumb');};
  const oldRender=renderPreview;renderPreview=function(){const r=oldRender();decorate($('pageGrid'),'.preview-tile');return r;};
  const oldSync=sync;sync=function(){if(lastBook!==book){selected.clear();anchor=null;selectMode=false;lastBook=book;}ensureOrdinals();oldSync();paint();};
  // Preserve interaction context for ordinary clicks, modifiers and mobile checkboxes.
  document.addEventListener('click',e=>{
    const w=e.target.closest('[data-explorer-page]');if(!w||!safe())return;const i=byId(w.dataset.explorerPage);if(i<0)return;
    if(Date.now()-lastTouch<350&&!e.target.closest('.page-more,.page-checkbox')){e.preventDefault();e.stopImmediatePropagation();return;}
    if(e.target.closest('.page-more')){e.preventDefault();e.stopImmediatePropagation();const r=w.getBoundingClientRect();if(!selected.has(w.dataset.explorerPage)){selected=new Set([w.dataset.explorerPage]);anchor=w.dataset.explorerPage;}active=i;sync();revealMenu(r.right,r.top,book.pages[i]);return;}
    if(e.target.closest('.page-checkbox')){e.stopImmediatePropagation();selectMode=true;selectAt(i,{ctrlKey:true});return;}
    if(e.target.closest('.thumb,.preview-tile')){e.preventDefault();e.stopImmediatePropagation();const now=Date.now(),rapid=lastClick?.id===w.dataset.explorerPage&&now-lastClick.time<350&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!selectMode&&!!e.target.closest('.preview-tile');lastClick={id:w.dataset.explorerPage,time:now};selectAt(i,e);if(rapid){lastClick=null;$('largePageView').click();}}
  },true);
  document.addEventListener('contextmenu',e=>{const w=e.target.closest('[data-explorer-page]');if(!w||!safe())return;e.preventDefault();const i=byId(w.dataset.explorerPage);if(i<0)return;if(!selected.has(w.dataset.explorerPage)){selected=new Set([w.dataset.explorerPage]);anchor=w.dataset.explorerPage;}active=i;sync();revealMenu(e.clientX,e.clientY,book.pages[i]);},true);
  $('paper').addEventListener('contextmenu',e=>{if(!safe()||!current())return;e.preventDefault();const p=current();if(!selected.has(p.id)){selected=new Set([p.id]);anchor=p.id;paint();}revealMenu(e.clientX,e.clientY,p);});
  ctxMenu.addEventListener('keydown',e=>{if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;e.preventDefault();e.stopPropagation();const buttons=[...ctxMenu.querySelectorAll('button:not(:disabled)')],at=buttons.indexOf(document.activeElement),next=e.key==='Home'?0:e.key==='End'?buttons.length-1:(at+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length;buttons[next]?.focus();});
  document.addEventListener('pointerdown',e=>{const w=e.target.closest('[data-explorer-page]');if(e.pointerType!=='touch'||!w||e.target.closest('.page-more,.page-checkbox,.draghandle'))return;const i=byId(w.dataset.explorerPage);if(i<0)return;hold={x:e.clientX,y:e.clientY,t:setTimeout(()=>{lastTouch=Date.now();selectMode=true;selectAt(i,{ctrlKey:true});hold=null;},500)};},true);
  function cancelHold(){if(hold)clearTimeout(hold.t);hold=null;}
  document.addEventListener('pointermove',e=>{if(hold&&Math.hypot(e.clientX-hold.x,e.clientY-hold.y)>10)cancelHold();},true);
  document.addEventListener('pointerup',cancelHold,true);document.addEventListener('pointercancel',cancelHold,true);
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!ctxMenu.classList.contains('hidden')){closeMenu();e.stopImmediatePropagation();return;}if(!safe()||e.target.closest('input,select,textarea,[contenteditable=true]'))return;const w=e.target.closest('[data-explorer-page]');if(w&&e.target.closest('.thumb,.preview-tile')&&(e.key==='Enter'||e.key===' ')){e.preventDefault();e.stopImmediatePropagation();selectAt(byId(w.dataset.explorerPage),e);return;}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='a'){e.preventDefault();e.stopImmediatePropagation();allBtn.click();}
    else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y'){e.preventDefault();e.stopImmediatePropagation();historyMove(redo,undo);}
    else if(e.key==='Delete'&&selected.size){e.preventDefault();e.stopImmediatePropagation();removeSelected();}
    else if(e.key==='Escape'&&selected.size){e.preventDefault();e.stopImmediatePropagation();clear();}
  },true);
  document.addEventListener('dragstart',e=>{const w=e.target.closest('[data-explorer-page]');if(!w||!safe())return;const id=w.dataset.explorerPage;if(!selected.has(id)){selected=new Set([id]);anchor=id;paint();}dragSelected=book.pages.filter(p=>selected.has(p.id)).map(p=>p.id);e.dataTransfer.setData('text/plain',id);e.dataTransfer.effectAllowed='move';},true);
  document.addEventListener('dragover',e=>{if(dragSelected&&e.target.closest('[data-explorer-page]'))e.preventDefault();},true);
  document.addEventListener('drop',e=>{const w=e.target.closest('[data-explorer-page]');if(!w||!dragSelected||job)return;const target=w.dataset.explorerPage,ids=new Set(dragSelected);dragSelected=null;e.preventDefault();e.stopImmediatePropagation();if(ids.has(target))return;const r=w.getBoundingClientRect(),after=e.clientY>r.top+r.height/2;mutate(()=>{const moved=book.pages.filter(p=>ids.has(p.id)),rest=book.pages.filter(p=>!ids.has(p.id));const dest=rest.findIndex(p=>p.id===target)+(after?1:0);rest.splice(dest,0,...moved);book.pages=rest;active=byId(moved[0].id);});},true);
  document.addEventListener('dragend',()=>{dragSelected=null;},true);
  // The sidebar grip supports pointer-based reordering on touch screens.
  let touchDrag=null;
  const touchList=$('pageList');
  function dropMark(){touchList.querySelectorAll('.mobile-reorder-target-before,.mobile-reorder-target-after').forEach(n=>n.classList.remove('mobile-reorder-target-before','mobile-reorder-target-after'));}
  function touchTarget(x,y){dropMark();const w=document.elementFromPoint(x,y)?.closest('.explorer-list-wrap');if(!w||!touchList.contains(w)||touchDrag.ids.includes(w.dataset.explorerPage)){touchDrag.target=null;return;}const r=w.getBoundingClientRect();touchDrag.target=w.dataset.explorerPage;touchDrag.after=y>r.top+r.height/2;w.classList.add(touchDrag.after?'mobile-reorder-target-after':'mobile-reorder-target-before');}
  touchList.addEventListener('pointerdown',e=>{const grip=e.target.closest('.draghandle'),w=grip?.closest('.explorer-list-wrap');if(!document.body.classList.contains('mobile-layout')||!w||!safe()||e.pointerType==='mouse')return;e.preventDefault();const id=w.dataset.explorerPage;touchDrag={pointer:e.pointerId,ids:selected.has(id)?book.pages.filter(p=>selected.has(p.id)).map(p=>p.id):[id],x:e.clientX,y:e.clientY,moved:false,target:null};grip.setPointerCapture(e.pointerId);},true);
  touchList.addEventListener('pointermove',e=>{if(!touchDrag||touchDrag.pointer!==e.pointerId)return;e.preventDefault();if(Math.hypot(e.clientX-touchDrag.x,e.clientY-touchDrag.y)>8)touchDrag.moved=true;if(!touchDrag.moved)return;const r=touchList.getBoundingClientRect();if(e.clientY<r.top+35)touchList.scrollTop-=14;else if(e.clientY>r.bottom-35)touchList.scrollTop+=14;touchTarget(e.clientX,e.clientY);},true);
  function finishTouch(e,cancelled=false){if(!touchDrag||touchDrag.pointer!==e.pointerId)return;const d=touchDrag;touchDrag=null;dropMark();if(!d.moved)return;lastTouch=Date.now();if(cancelled||!d.target)return;const ids=new Set(d.ids);mutate(()=>{const moved=book.pages.filter(p=>ids.has(p.id)),rest=book.pages.filter(p=>!ids.has(p.id)),dest=rest.findIndex(p=>p.id===d.target);if(dest<0)return;rest.splice(dest+(d.after?1:0),0,...moved);book.pages=rest;active=byId(moved[0].id);});toast('Pages moved. Undo is available.');}
  touchList.addEventListener('pointerup',e=>finishTouch(e),true);touchList.addEventListener('pointercancel',e=>finishTouch(e,true),true);
  // Export only chosen pages, preserving the exact original layout and numbering.
  async function exportPDFSubset(){
    if(!safe()||!settingsValid())return;const list=targets().map(p=>({p,i:byId(p.id)}));if(!list.length)return;
    busy('Exporting selected PDF pages…');try{const s=sheetSize(),pdf=new PDFWriter(),kids=[],backgroundAssets=new Map(),N=list.length;let remaining=list.filter(({p})=>!p.blank).length;pdf.extra=4+N*4;pdf.obj(1,'<< /Type /Catalog /Pages 2 0 R >>');pdf.obj(3,'null');
    for(let j=0;j<N;j++){if(cancelled)return;const {p,i}=list[j],pageId=4+j*4,imId=pageId+1,contentId=pageId+2,numId=pageId+3;let {ops,resources}=await pdfBackground(pdf,p,s,backgroundAssets);kids.push(pageId+' 0 R');
      if(!p.blank){const geometryIndex=isBleed()?j:i,l=layout(p,geometryIndex);resources+=' /Im'+i+' '+imId+' 0 R';
        if(s.outputMode==='ebook'){const budget=s.ebookPreset==='target'?Math.max(0,Math.floor((s.ebookTarget*1000000-pdf.offset-N*2500-20000)/Math.max(1,remaining))):Infinity,result=await ebookJPEG(p,i,budget);remaining--;pdf.stream(imId,'/Type /XObject /Subtype /Image /Width '+result.w+' /Height '+result.h+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Interpolate true /Filter /DCTDecode',new Uint8Array(await result.blob.arrayBuffer()));ops+='q '+fmt(l.iw*72)+' 0 0 '+fmt(l.ih*72)+' '+fmt(l.x*72)+' '+fmt((s.h-l.y-l.ih)*72)+' cm /Im'+i+' Do Q\n';}
        else if((s.dpi===0||s.dpi===301&&l.dpi>=300)&&s.quality===0&&!p.edit.erases.length&&await directPNG(pdf,imId,p)){ops+=originalImageOps(p,l,i,s.h);}
        else{let c=s.dpi===301?await minimum300Image(p,geometryIndex,l):await pageImage(p,geometryIndex,s.dpi===0?Infinity:Math.min(10000,Math.max(l.iw,l.ih)*s.dpi));await pdfImage(pdf,imId,c,s.quality);c.width=c.height=1;ops+='q '+fmt(l.iw*72)+' 0 0 '+fmt(l.ih*72)+' '+fmt(l.x*72)+' '+fmt((s.h-l.y-l.ih)*72)+' cm /Im'+i+' Do Q\n';}
      }else pdf.obj(imId,'null');
      const num=numberFor(p,i,isBleed()?j:i);if(num){const c=numberCanvas(num);await pdfImage(pdf,numId,c);c.width=c.height=1;resources+=' /Num'+i+' '+numId+' 0 R';ops+='q '+fmt(num.w*72)+' 0 0 '+fmt(num.h*72)+' '+fmt(num.x*72)+' '+fmt((s.h-num.y-num.h)*72)+' cm /Num'+i+' Do Q\n';}else pdf.obj(numId,'null');
      pdf.stream(contentId,'',new TextEncoder().encode(ops));pdf.obj(pageId,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+fmt(s.w*72)+' '+fmt(s.h*72)+'] /Resources << /XObject << '+resources+' >> >> /Contents '+contentId+' 0 R >>');busyProgress('Page '+(j+1)+' of '+N,(j+1)/N);await pause();
    }pdf.obj(2,'<< /Type /Pages /Count '+N+' /Kids ['+kids.join(' ')+'] >>');download(pdf.finish(pdf.extra-1),'ImagesToBook-selected-'+N+'-pages.pdf');toast(N+' selected pages exported.');}catch(e){toast('Export failed: '+e.message);}finally{endBusy();}
  }
  async function pagePNG(p,i){const s=sheetSize(),rate=300,c=canvas(s.w*rate,s.h*rate),g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);await drawBackground(g,p,c.width,c.height);if(!p.blank){const l=layout(p,i),im=await pageImage(p,i,Math.max(s.w,s.h)*rate);g.drawImage(im,l.x*rate,l.y*rate,l.iw*rate,l.ih*rate);im.width=im.height=1;const n=numberFor(p,i);if(n){const nc=numberCanvas(n);g.drawImage(nc,n.x*rate,n.y*rate,n.w*rate,n.h*rate);nc.width=nc.height=1;}}const b=await fileBlob(c,'image/png');c.width=c.height=1;return b;}
  // Standard uncompressed ZIP: each PNG is already compressed. No external dependency.
  const crcTable=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0});
  function crc32(a){let c=0xffffffff;for(const b of a)c=crcTable[(c^b)&255]^(c>>>8);return(c^0xffffffff)>>>0;}
  function header(size){const bytes=new Uint8Array(size),v=new DataView(bytes.buffer);return{bytes,u16:(p,n)=>v.setUint16(p,n,true),u32:(p,n)=>v.setUint32(p,n,true)};}
  async function exportPNG(zip){if(!safe())return;const list=targets().map(p=>({p,i:byId(p.id)}));if(!list.length)return;if(!zip&&list.length!==1)return;busy(zip?'Creating selected images ZIP…':'Rendering selected page…');
    try{const chunks=[],central=[];let offset=0,centralSize=0;const enc=new TextEncoder();
      for(let j=0;j<list.length;j++){if(cancelled)return;const {p,i}=list[j],name='Page-'+String(i+1).padStart(4,'0')+'.png',blob=await pagePNG(p,i);if(!zip){download(blob,name);toast('Page exported as PNG.');return;}const data=new Uint8Array(await blob.arrayBuffer()),nm=enc.encode(name),crc=crc32(data);if(offset+data.length>=0xffffffff)throw Error('ZIP exceeds 4 GB. Export smaller batches.');
      let l=header(30);l.u32(0,0x04034b50);l.u16(4,20);l.u32(14,crc);l.u32(18,data.length);l.u32(22,data.length);l.u16(26,nm.length);chunks.push(l.bytes,nm,data);
      let c=header(46);c.u32(0,0x02014b50);c.u16(4,20);c.u16(6,20);c.u32(16,crc);c.u32(20,data.length);c.u32(24,data.length);c.u16(28,nm.length);c.u32(42,offset);central.push(c.bytes,nm);centralSize+=46+nm.length;offset+=30+nm.length+data.length;busyProgress('Page '+(j+1)+' of '+list.length,(j+1)/list.length);await pause();}
      let end=header(22);end.u32(0,0x06054b50);end.u16(8,list.length);end.u16(10,list.length);end.u32(12,centralSize);end.u32(16,offset);download(new Blob([...chunks,...central,end.bytes],{type:'application/zip'}),'ImagesToBook-selected-'+list.length+'-pages.zip');toast(list.length+' printable PNG pages exported.');
    }catch(e){toast('Export failed: '+e.message);}finally{endBusy();}
  }
  // Explicit export buttons in the existing Export inspector; no change to full book export.
  const subset=el('div',{class:'section subset-export'});subset.append(el('h3',{},'Selected pages'));
  const pdfBtn=el('button',{class:'btnfull',type:'button'},'Export selected PDF'),zipBtn=el('button',{class:'btnfull',type:'button'},'Export selected PNGs (ZIP)');subset.append(pdfBtn,zipBtn);$('checksBtn').closest('.section').after(subset);
  pdfBtn.onclick=()=>{if(!selected.size){toast('Select pages first.');return;}exportPDFSubset()};zipBtn.onclick=()=>{if(!selected.size){toast('Select pages first.');return;}exportPNG(true)};
  ensureOrdinals();sync();
})();
