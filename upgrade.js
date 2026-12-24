'use strict';
// ImagesToBook enhancements layered on the original Print Prep Studio engine.
(()=>{
 const create=(tag,attrs={},text='')=>{const e=document.createElement(tag);for(const [k,v] of Object.entries(attrs)){if(k==='class')e.className=v;else e.setAttribute(k,v)}if(text)e.textContent=text;return e};
 // Add commonly used paperback dimensions without changing custom-size validation.
 const trim=$('trim'),customTrim=[...trim.options].find(o=>o.value==='custom');
 for(const [w,h] of [[5,8],[5.06,7.81],[5.25,8],[5.5,8.5],[6.14,9.21],[6.69,9.61],[7,10],[7.44,9.69],[7.5,9.25],[8.25,6],[8.25,8.25],[8.25,11],[8.27,11.69]]){
   const v=w+','+h;if(![...trim.options].some(o=>o.value===v))trim.insertBefore(create('option',{value:v},w+' × '+h+' in'),customTrim);
 }
 const rangeBtn=create('button',{id:'blankRangeBtn',type:'button',class:'primary'},'Blank page range');
 document.querySelector('.sidefoot .row').append(rangeBtn);
 const bar=create('div',{class:'preview-views'});
 const single=create('button',{type:'button',id:'largePageView','aria-pressed':'true'},'Large page');
 const multi=create('button',{type:'button',id:'allPagesView','aria-pressed':'false'},'All pages');
 const sizeLabel=create('label',{class:'thumbnail-size hidden'},'Thumbnail size');
 const size=create('select',{id:'thumbSize','aria-label':'Thumbnail size'});
 ['Small','Medium','Large'].forEach((v,i)=>{let o=create('option',{value:v.toLowerCase()},v);if(i===1)o.selected=true;size.append(o)});sizeLabel.append(size);
 const stat=create('span',{class:'grid-count','aria-live':'polite'});bar.append(single,multi,sizeLabel,stat);
 $('stage').before(bar);
 const grid=create('div',{id:'pageGrid',class:'page-grid hidden','data-size':'medium','aria-label':'All PDF pages'});$('stage').append(grid);
 let mode='single',observer=null,gridVersion=0;
 const originalRender=renderPreview;
 const originalList=renderList;
 renderList=function(){originalList();const nodes=$('pageList').querySelectorAll('.thumb');for(const node of nodes){const pageNum=Number(node.querySelector('.num')?.textContent?.replace('Page ',''));const p=book.pages[pageNum-1];if(p?.blank){node.classList.add('blank-list-item');}else if(p&&book.pages[pageNum]?.blank){const tag=create('span',{class:'follows-blank'},'Blank follows');node.querySelector('.thumbmeta')?.append(tag);}}};
 function selectView(next){mode=next;single.setAttribute('aria-pressed',String(next==='single'));multi.setAttribute('aria-pressed',String(next==='grid'));sizeLabel.classList.toggle('hidden',next!=='grid');renderPreview();}
 single.onclick=()=>selectView('single');multi.onclick=()=>selectView('grid');size.onchange=()=>{grid.dataset.size=size.value};
 async function drawTile(cv,i,version){
  const p=book.pages[i],s=sheetSize();
  if(version!==gridVersion)return;
  const rate=Math.min(300/s.w,360/s.h),x=cv.getContext('2d');
  cv.width=Math.max(1,Math.round(s.w*rate));cv.height=Math.max(1,Math.round(s.h*rate));
  x.fillStyle='white';x.fillRect(0,0,cv.width,cv.height);
  if(!p)return;
  try{
   await drawBackground(x,p,cv.width,cv.height);
   if(version!==gridVersion)return;
   if(p.blank){if($('guides').checked)drawPageGuides(x,i,rate);return;}
   const im=await pageImage(p,i,Math.ceil(Math.max(s.w,s.h)*rate));
   if(version!==gridVersion){im.width=im.height=1;return}
   const l=layout(p,i);x.imageSmoothingQuality='high';x.drawImage(im,l.x*rate,l.y*rate,l.iw*rate,l.ih*rate);im.width=im.height=1;
   const n=numberFor(p,i);if(n){const nc=numberCanvas(n);x.drawImage(nc,n.x*rate,n.y*rate,n.w*rate,n.h*rate);nc.width=nc.height=1}
   if($('guides').checked)drawPageGuides(x,i,rate);
  }catch(err){if(version===gridVersion){x.fillStyle='#a04836';x.font='12px system-ui';x.fillText('Preview unavailable',8,18)}}
 }
 function drawGrid(){
  const ver=++gridVersion,scroll=$('stage').scrollTop;
  observer?.disconnect();grid.replaceChildren();const count=countOut();
  const obs=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{for(const entry of entries){if(entry.isIntersecting){obs.unobserve(entry.target);drawTile(entry.target,Number(entry.target.dataset.index),ver);}}},{root:$('stage'),rootMargin:'200px'}):null;
  observer=obs;
  const frag=document.createDocumentFragment();
  for(let i=0;i<count;i++){
    let p=book.pages[i],isBlank=!p||p.blank;
    const tile=create('button',{type:'button',class:'preview-tile'+(i===active?' selected':'')+(isBlank?' is-blank':''),'aria-label':'Page '+(i+1)+(isBlank?' blank':': '+p.name),'aria-pressed':String(i===active)});
    const paper=create('div',{class:'thumbnail-paper'});paper.style.aspectRatio=sheetSize().w+'/'+sheetSize().h;
    const cv=create('canvas',{'data-index':String(i),'aria-hidden':'true'});paper.append(cv);if(isBlank)paper.append(create('span',{class:'blank-label'},p?'BLANK':'AUTO BLANK'));
    tile.append(paper,create('strong',{},'Page '+(i+1)),create('span',{class:'tile-caption'},isBlank?(p?'Inserted blank':'Final padding page'):p.name));
    if(p){tile.onclick=()=>{active=i;sync()};tile.ondblclick=()=>{active=i;selectView('single');sync()};}else{tile.onclick=()=>toast('The blank final page will be added automatically on export.');}
    frag.append(tile);if(obs)obs.observe(cv);else drawTile(cv,i,ver);
  }
  grid.append(frag);$('stage').scrollTop=scroll;
 }
 renderPreview=function(){
   const count=countOut();stat.textContent=count?count+' PDF pages · '+(book.pages.filter(p=>p.blank).length+count-book.pages.length)+' blank':'No pages yet';
   const showGrid=mode==='grid'&&count>0;
   $('stage').classList.toggle('grid-stage',showGrid);
   if(showGrid){++renderId;$('empty').classList.add('hidden');$('paper').classList.add('hidden');grid.classList.remove('hidden');drawGrid();return;}
   observer?.disconnect();++gridVersion;grid.replaceChildren();grid.classList.add('hidden');return originalRender();
 };
 const dialog=create('dialog',{id:'rangeDialog','aria-labelledby':'rangeTitle',class:'range-dialog'});
 dialog.innerHTML='<h2 id="rangeTitle">Insert blank pages</h2><p>Choose a range of current book pages. Insert a blank after each selected non-blank page, skipping pages that already have a blank after them.</p><div class="range-fields"><label>From page<input id="rangeStart" type="number" min="1" value="1"></label><label>To page<input id="rangeEnd" type="number" min="1" value="1"></label></div><p id="rangeNote" role="status"></p><div class="range-actions"><button id="wholeRange">Select all pages</button><button id="cancelRange">Cancel</button><button id="applyRange" class="primary">Insert blanks</button></div>';
 document.body.append(dialog);
 rangeBtn.onclick=()=>{if(job)return;if(!book.pages.length){toast('Add pages first.');return;}$('rangeStart').max=$('rangeEnd').max=book.pages.length;$('rangeStart').value=active+1;$('rangeEnd').value=book.pages.length;$('rangeNote').textContent='';dialog.showModal()};
 $('wholeRange').onclick=()=>{$('rangeStart').value=1;$('rangeEnd').value=book.pages.length};
 $('cancelRange').onclick=()=>dialog.close();
 $('applyRange').onclick=async()=>{
   if(job)return;
   const a=Number($('rangeStart').value),b=Number($('rangeEnd').value),pages=book.pages.slice();
   if(!Number.isInteger(a)||!Number.isInteger(b)||a<1||b<a||b>pages.length){$('rangeNote').textContent='Enter a valid range from 1 to '+pages.length+'.';return;}
   const eligible=[];for(let n=a-1;n<b;n++)if(!pages[n].blank&&!pages[n+1]?.blank)eligible.push(n);
   if(!eligible.length){$('rangeNote').textContent='No new blanks needed in this range.';return;}
   if(pages.length+eligible.length>1500){$('rangeNote').textContent='The project limit is 1,500 pages.';return;}
   $('applyRange').disabled=true;
   try{
     const c=canvas(850,1100),x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);
     const template=await makePage(await fileBlob(c),'Blank page');template.blank=true;
     if(book.pages.some((p,i)=>p.id!==pages[i]?.id)||book.pages.length!==pages.length){$('rangeNote').textContent='The book changed. Please reopen this dialog.';return;}
     let first;
     mutate(()=>{for(const n of eligible.slice().reverse()){let p={...template,id:crypto.randomUUID?crypto.randomUUID():Date.now()+'-'+Math.random(),edit:clone(template.edit)};book.pages.splice(n+1,0,p);first=p;}active=book.pages.findIndex(p=>p.id===first.id)});
     dialog.close();selectView('grid');toast(eligible.length+' blank pages inserted. The complete PDF order is shown.');
   }catch(e){$('rangeNote').textContent='Could not insert pages: '+e.message}
   finally{$('applyRange').disabled=false}
 };
 const demo=create('button',{id:'sampleBook',type:'button',class:'sample-book'},'Try sample pages');
 $('emptyAdd').after(demo);
 demo.onclick=async()=>{if(job)return;demo.disabled=true;try{let files=[];for(let i=0;i<3;i++){let c=canvas(2550,3300),x=c.getContext('2d');x.fillStyle='white';x.fillRect(0,0,c.width,c.height);x.translate(1275,1650);x.lineWidth=12;x.strokeStyle='#182024';for(let k=0;k<10+i*2;k++){x.save();x.rotate(k*2*Math.PI/(10+i*2));x.beginPath();x.ellipse(0,-640,230,530,0,0,2*Math.PI);x.stroke();x.restore();}x.beginPath();x.arc(0,0,180,0,Math.PI*2);x.stroke();files.push(new File([await fileBlob(c,'image/png')],'Sample '+(i+1)+'.png',{type:'image/png'}));c.width=c.height=1;}await importFiles(files)}finally{demo.disabled=false}};
 // Keep original project metadata identifiers compatible with older saved projects.
 sync();
})();
