'use strict';
(()=>{
  const el=(tag,attrs={},text='')=>{const n=document.createElement(tag);for(const [k,v] of Object.entries(attrs))k==='class'?n.className=v:n.setAttribute(k,v);if(text)n.textContent=text;return n};
  function dropdown(id,label,options){const s=el('select',{id,'aria-label':label,title:label,class:'compact-select'});for(const [value,name] of options)s.append(el('option',{value},name));return s;}
  function hide(n){if(n){n.classList.add('relocated-control');n.setAttribute('aria-hidden','true');n.tabIndex=-1;}return n;}
  // One toolbar: keep original handlers, replacing buttons with concise view/zoom menus.
  const toolbar=document.querySelector('.toolbar'),originalControls=['togglePages','undoBtn','redoBtn','zoomOut','zoomIn','toggleSettings','focusBtn','autoFitBtn','quickEditBtn','zoomFit','zoomWidth','zoomLabel'].map($);
  const documentBar=toolbar.querySelector('.documentbar');
  const view=dropdown('compactView','View layout',[['single','Large page'],['small','All pages · small'],['medium','All pages · medium'],['large','All pages · large']]);
  const layoutMenu=dropdown('compactLayout','Layout actions',[['','Layout…'],['auto','Auto-fit book'],['edit','Edit current page']]);
  const zoomMenu=dropdown('compactZoom','Zoom level',[['page','Fit page'],['width','Fit width'],['50','50%'],['75','75%'],['100','100%'],['125','125%'],['150','150%'],['200','200%'],['custom','Custom zoom']]);
  const group=(...nodes)=>{const g=el('div',{class:'compact-group'});g.append(...nodes);return g;};
  toolbar.replaceChildren(group($('togglePages'),$('undoBtn'),$('redoBtn')),group(view,layoutMenu),el('div',{class:'toolbar-space'}),group($('zoomOut'),zoomMenu,$('zoomIn')),group($('toggleSettings'),$('focusBtn')));
  for(const id of ['autoFitBtn','quickEditBtn','zoomFit','zoomWidth','zoomLabel']){const node=originalControls.find(n=>n.id===id);toolbar.append(hide(node));}
  if(documentBar)toolbar.append(hide(documentBar));
  toolbar.classList.add('canvas-toolbar');
  view.onchange=()=>{const v=view.value;if(v==='single')$('largePageView').click();else{$('thumbSize').value=v;$('thumbSize').dispatchEvent(new Event('change'));$('allPagesView').click();}syncCompactView();};
  function syncCompactView(){const large=$('largePageView').getAttribute('aria-pressed')==='true';view.value=large?'single':$('thumbSize').value;zoomMenu.disabled=!large;$('zoomIn').disabled=!large;$('zoomOut').disabled=!large;}
  new MutationObserver(syncCompactView).observe($('largePageView'),{attributes:true,attributeFilter:['aria-pressed']});
  $('thumbSize').addEventListener('change',syncCompactView);
  layoutMenu.onchange=()=>{const v=layoutMenu.value;layoutMenu.value='';if(v==='auto')$('autoFitBtn').click();else if(v==='edit')$('quickEditBtn').click();};
  zoomMenu.onchange=()=>{const val=zoomMenu.value;if(val==='page')$('zoomFit').click();else if(val==='width')$('zoomWidth').click();else if(val!=='custom'&&current()){zoom=72*Number(val)/100;renderPreview();}syncCompactZoom();};
  function syncCompactZoom(){let val=!zoom?(previewFit==='width'?'width':'page'):String(Math.round(zoom/72*100));if([...zoomMenu.options].some(o=>o.value===val)){zoomMenu.value=val;}else{zoomMenu.querySelector('[value=custom]').textContent=val+'%';zoomMenu.value='custom';}}
  new MutationObserver(syncCompactZoom).observe($('zoomLabel'),{subtree:true,childList:true,characterData:true});
  hide(document.querySelector('.preview-views'));
  // Sidebar: a single Select menu, plus a contextual Actions button.
  const oldSelection=document.querySelector('.explorer-bar'),sidehead=document.querySelector('.sidehead');
  const selectionMenu=dropdown('compactSelection','Page selection',[['','Select…'],['toggle','Toggle selection checkboxes'],['all','Select all pages'],['blank','Select blank pages'],['low','Select below 300 DPI'],['duplicate','Select exact duplicates'],['none','Deselect all']]);
  const selectRow=el('div',{class:'sidebar-selection'});const actions=$('bulkActions');
  selectRow.append(selectionMenu,actions);sidehead.append(selectRow);
  selectionMenu.onchange=()=>{const v=selectionMenu.value;selectionMenu.value='';if(v==='toggle')$('selectModeBtn').click();else if(v==='all')$('selectAllBtn').click();else if(v==='none')$('clearSelection').click();else if(v){$('smartSelect').value=v;$('smartSelect').dispatchEvent(new Event('change'));}};
  const selectedCount=oldSelection.querySelector('.selection-count'),statusbar=document.querySelector('.statusbar');
  const total=document.querySelector('.preview-views .grid-count'),statusDetails=el('div',{class:'status-details'});statusDetails.append(total,selectedCount);statusbar.insertBefore(statusDetails,$('saveStatus'));hide(oldSelection);
  function syncSelection(){const n=parseInt(selectedCount.textContent)||0;const on=$('selectModeBtn').getAttribute('aria-pressed')==='true';const label=n?'Select · '+n:on?'Select · on':'Select…';selectionMenu.options[0].textContent=label;selectionMenu.classList.toggle('has-selection',n>0||on);selectionMenu.disabled=$('selectAllBtn').disabled;}
  new MutationObserver(syncSelection).observe(selectedCount,{subtree:true,characterData:true,childList:true});
  new MutationObserver(syncSelection).observe($('selectModeBtn'),{attributes:true,attributeFilter:['aria-pressed','disabled']});
  // Compact footer with Sort, + Page, and overflow. Existing actions remain intact.
  const footer=document.querySelector('.sidefoot .row'),sort=$('sortOrder'),blank=$('blankBtn'),range=$('blankRangeBtn'),clear=$('clearBtn');
  sort.options[0].textContent='Sort';sort.title='Sort pages (blank backs stay with artwork)';
  const add=dropdown('compactAddPage','Add or insert pages',[['','+ Page'],['images','Add images / PDF'],['blank','Add one blank page'],['range','Insert blank page range']]);
  const more=dropdown('compactMore','More page actions',[['','⋮'],['clear','Clear book'],['deselect','Deselect all'],['open','Open project'],['save','Save project']]);
  footer.replaceChildren(sort,add,more,hide(blank),hide(range),hide(clear));footer.classList.add('compact-footer');
  add.onchange=()=>{const v=add.value;add.value='';if(v==='images')$('addBtn').click();else if(v==='blank')blank.click();else if(v==='range')range.click();};
  more.onchange=()=>{const v=more.value;more.value='';if(v==='clear')clear.click();else if(v==='deselect')$('clearSelection').click();else if(v==='open')$('openProject').click();else if(v==='save')$('saveProject').click();};

  // Smart Fit trims an editable copy of the image crop, not the source image.
  const bookFit=$('pageFit'),pageFit=$('pageFitOverride');
  bookFit.options[0].textContent='Fit · show complete image';bookFit.options[1].textContent='Fill · cover artwork area (crop)';
  bookFit.append(el('option',{value:'smart'},'Smart Fit · trim white space'));
  pageFit.append(el('option',{value:'smart'},'Smart Fit · trim white space'));
  const fitNote=el('p',{class:'fit-note'},'Book fitting applies to all pages. Individual page fitting can be changed afterwards.');
  bookFit.after(fitNote);
  const fitStatus=el('p',{class:'fit-note',id:'effectiveFit'});pageFit.after(fitStatus);
  bookFit.title='In eBook mode, Fit shows the whole original image, including any previously trimmed edges. In paperback mode, Fit uses the edited crop. Fill covers the selected artwork area. Smart Fit trims surrounding white space, then fits the artwork.';
  // Preserve older project backups and accept the additional fitting enum.
  const validateProject=checkProject;
  checkProject=function(p){if(!p?.settings||!Array.isArray(p.pages))return validateProject(p);const q={...p,settings:{...p.settings,pageFit:p.settings.pageFit==='smart'?'fit':p.settings.pageFit},pages:p.pages.map(x=>x?.edit?.fit==='smart'?{...x,edit:{...x.edit,fit:'fit'}}:x)};return validateProject(q);};
  function artworkBounds(pixels,width,height){
    const columns=new Uint32Array(width),rows=new Uint32Array(height);
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const i=(y*width+x)*4;
      const darkest=Math.min(pixels[i],pixels[i+1],pixels[i+2]);
      const lightest=Math.max(pixels[i],pixels[i+1],pixels[i+2]);
      // Ignore near-white paper and faint JPEG noise, while retaining pale saturated artwork.
      if(darkest<226||(darkest<245&&lightest-darkest>=14)){
        columns[x]++;
        rows[y]++;
      }
    }
    // A single speck should not anchor the crop to a page edge.
    const left=columns.findIndex(count=>count>=2);
    const right=columns.findLastIndex(count=>count>=2);
    const top=rows.findIndex(count=>count>=2);
    const bottom=rows.findLastIndex(count=>count>=2);
    return left<0||top<0||right-left<2||bottom-top<2 ? null : {left,right,top,bottom};
  }
  async function artworkCrop(p){
    const before=clone(p.edit.crop),im=await loadImg(p.blob);
    const sx=Math.round(before.l*p.w),sy=Math.round(before.t*p.h);
    const sw=Math.max(1,Math.round((1-before.l-before.r)*p.w)),sh=Math.max(1,Math.round((1-before.t-before.b)*p.h));
    const ratio=Math.min(1,1400/Math.max(sw,sh));
    const cv=canvas(sw*ratio,sh*ratio),g=cv.getContext('2d',{willReadFrequently:true});
    const width=cv.width,height=cv.height;
    g.fillStyle='white';
    g.fillRect(0,0,width,height);
    g.drawImage(im,sx,sy,sw,sh,0,0,width,height);
    const bounds=artworkBounds(g.getImageData(0,0,width,height).data,width,height);
    cv.width=cv.height=1;
    if(!bounds)return before;
    const padding=1;
    const xFrac=1-before.l-before.r,yFrac=1-before.t-before.b;
    return {
      l:Math.min(.45,before.l+xFrac*Math.max(0,bounds.left-padding)/width),
      r:Math.min(.45,before.r+xFrac*Math.max(0,width-1-bounds.right-padding)/width),
      t:Math.min(.45,before.t+yFrac*Math.max(0,bounds.top-padding)/height),
      b:Math.min(.45,before.b+yFrac*Math.max(0,height-1-bounds.bottom-padding)/height),
    };
  }
  async function smartFitPages(list,opts={}){
    if(job)return;const pages=list.filter(p=>!p.blank),changes=[];
    if(!pages.length){if(opts.whole)mutate(()=>{book.settings.pageFit='smart';book.pages.forEach(p=>p.edit.fit='inherit')});else sync();return;}
    busy('Smart Fit · finding artwork…');
    try{
      for(let i=0;i<pages.length;i++){if(cancelled)break;busyProgress('Analyzing page '+(i+1)+' of '+pages.length,i/pages.length);changes.push({p:pages[i],crop:await artworkCrop(pages[i])});await pause();}
      if(cancelled){toast('Smart Fit cancelled. No changes applied.');return;}
      if(opts.history!==false)pushHistory();
      if(opts.whole){book.settings.pageFit='smart';for(const p of book.pages)p.edit.fit='inherit';}
      for(const {p,crop} of changes){p.edit.crop=crop;p.edit.fit=opts.whole||opts.inherit?'inherit':'smart';p.edit.scale=100;p.edit.ax=p.edit.ay=.5;}
      changed();toast('Smart Fit applied to '+changes.length+' artwork page(s). Review crop edges; Undo is available.');
    }catch(err){toast('Smart Fit failed: '+err.message);}finally{endBusy();}
  }
  window.smartFitPages=smartFitPages;
  bookFit.onchange=()=>{const mode=bookFit.value;if(mode==='smart'){smartFitPages(book.pages.slice(),{whole:true});return;}if(mode==='fit'||mode==='fill'){mutate(()=>{book.settings.pageFit=mode;for(const p of book.pages){p.edit.fit='inherit';p.edit.scale=100;}});toast((mode==='fill'?'Fill':'Fit')+' applied to all pages. Individual overrides cleared.');}};
  pageFit.onchange=()=>{const mode=pageFit.value,p=current();if(!p)return;if(mode==='smart'||mode==='inherit'&&book.settings.pageFit==='smart'){smartFitPages([p],{inherit:mode==='inherit'});return;}editCurrent(ed=>{ed.fit=mode;ed.scale=100;});};
  // Existing import and replace pathways support book-wide Smart Fit automatically.
  const importOriginal=importFiles;importFiles=async function(files,mode='append'){const oldIds=new Set(book.pages.map(p=>p.id));await importOriginal(files,mode);if(book.settings.pageFit==='smart'){const list=book.pages.filter(p=>!oldIds.has(p.id));if(list.length)await smartFitPages(list,{inherit:true,history:false});}};
  const replaceOriginal=replaceFile;replaceFile=async function(file){const before=current()?.id;await replaceOriginal(file);if(current()&&current().id!==before&&book.settings.pageFit==='smart')await smartFitPages([current()],{inherit:true,history:false});};
  // Observable effective mode makes overrides explicit rather than misleading.
  const originalSync=sync;sync=function(){originalSync();const p=current();fitStatus.textContent=p?'Effective mode: '+({fit:'Fit',fill:'Fill · crop',smart:'Smart Fit'}[fitMode(p)]||'Fit')+(p.edit.fit==='inherit'?' · book default':' · individual override')+(fitMode(p)==='smart'?' · editable crop':''):'';syncCompactView();syncCompactZoom();syncSelection();};
  sync();
})();
