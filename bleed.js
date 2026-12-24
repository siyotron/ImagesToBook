'use strict';
(()=>{
 const make=(tag,attrs={},text='')=>{const e=document.createElement(tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);e.textContent=text;return e};
 defaults.bleedPlacement='full';
 const output=$('outputMode');output.querySelector('[value=print]').textContent='Paperback — No Bleed';output.querySelector('[value=ebook]').textContent='Ebook — Full Page';output.insertBefore(make('option',{value:'bleed'},'Paperback — With Bleed'),output.querySelector('[value=ebook]'));
 const box=make('div',{id:'bleedBookControls',class:'hidden'}),size=make('p',{id:'bleedSize',class:'fit-note'}),label=make('label',{for:'bleedPlacement'},'Default artwork placement'),placement=make('select',{id:'bleedPlacement'});
 placement.append(make('option',{value:'full'},'Full bleed · edge to edge'),make('option',{value:'safe'},'Safe margins · manual fit'),make('option',{value:'autofit'},'Auto-fit to safe area'));
 const note=make('span',{class:'help-icon',tabindex:'0',title:'Safe auto-fit keeps artwork inside the safe area. A page background can extend beyond the trim line to the bleed edge.'},'i');label.append(note);
 box.append(size,label,placement);$('outputModeInfo').after(box);
 placement.onchange=()=>mutate(()=>{book.settings.bleedPlacement=placement.value;for(const p of book.pages)delete p.edit.bleedPlacement;});
 const pageBox=make('div',{id:'bleedPageControls',class:'hidden'}),pageLabel=make('label',{for:'pageBleedPlacement'},'Bleed artwork placement'),pagePlacement=make('select',{id:'pageBleedPlacement'});
 pagePlacement.append(make('option',{value:'inherit'},'Use book default'),make('option',{value:'safe'},'Safe margins · manual fit'),make('option',{value:'full'},'Full bleed · edge to edge'),make('option',{value:'autofit'},'Auto-fit to safe area'));pageBox.append(pageLabel,pagePlacement);$('pageFitOverride').previousElementSibling.before(pageBox);
 pagePlacement.onchange=()=>editCurrent(e=>e.bleedPlacement=pagePlacement.value);
 const oldSync=sync;sync=function(){oldSync();const bleed=isBleed(),s=book.settings,p=current();box.classList.toggle('hidden',!bleed);pageBox.classList.toggle('hidden',!bleed||!p||p.blank);const sheet=sheetSize();size.textContent='PDF page: '+sheet.w+' × '+sheet.h+' in · trim '+s.w+' × '+s.h+' in';placement.value=supportedPlacement(s.bleedPlacement)||'full';pagePlacement.value=supportedPlacement(p?.edit?.bleedPlacement)||'inherit';pagePlacement.disabled=!p||p.blank;
 if(p&&fullBleed(p)){$('pageFitOverride').disabled=true;$('pageScale').disabled=true;$('effectiveFit').textContent='Full bleed · auto-fill to PDF edges';}
 if(p&&safeAutoFit(p)){$('pageFitOverride').disabled=true;$('pageScale').disabled=true;$('effectiveFit').textContent='Auto-fit · artwork inside the safe area';}
 $('trimGuide').disabled=!bleed;
 if(bleed){$('gutterInfo').textContent+=' Margins are measured from the final trim; the outer, top and bottom bleed adds 0.125 in to the PDF edge.';}
 };
 const previousReset=$('resetPage').onclick;$('resetPage').onclick=()=>{if(current()&&confirm('Restore the original image and remove all individual page adjustments?'))editCurrent(e=>{Object.assign(e,pageDefaults());delete e.colorMode;delete e.colorThreshold;delete e.bleedPlacement;});};
 // Show physical dimensions separately; selected trim sizes remain unchanged.
 const previousExport=openExport;openExport=function(){previousExport();if(isBleed()&&book.pages.length){const s=book.settings,check=make('div',{class:'checkrow good'},'✓ Trim '+s.w+' × '+s.h+' in · outer bleed mirrored by page parity. Select Bleed at upload.');$('checksList').prepend(check);}};
 $('exportBtn').onclick=$('checksBtn').onclick=openExport;
 sync();
})();
