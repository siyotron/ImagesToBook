'use strict';
(()=>{
 const media=matchMedia('(max-width: 1024px)'),body=document.body,sidebar=document.querySelector('.sidebar'),inspector=document.querySelector('.inspector');
 const element=(tag,attrs={},text='')=>{const n=document.createElement(tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);n.textContent=text;return n;};
 const project=element('select',{class:'mobile-project','aria-label':'Project actions',title:'Project actions'});
 for(const [value,label] of [['','Project'],['openProject','Open project'],['saveProject','Save project'],['resetDefaults','Reset defaults']])project.append(element('option',{value},label));
 $('exportBtn').before(project);
 project.onchange=()=>{const action=project.value;project.value='';if(action)$(action).click();};
 const backdrop=element('div',{class:'mobile-backdrop','aria-hidden':'true'});body.append(backdrop);
 const pagesClose=element('button',{class:'mobile-drawer-close',type:'button','aria-label':'Close pages'},'×'),settingsClose=element('button',{class:'mobile-drawer-close',type:'button','aria-label':'Close settings'},'×');
 sidebar.querySelector('.sidehead > .row').append(pagesClose);inspector.querySelector('.inspector-head').append(settingsClose);
 const nav=element('nav',{class:'mobile-nav','aria-label':'Mobile editor tools'});
 const buttons={};
 for(const [key,label] of [['pages','Pages'],['book','Book'],['page','Page'],['quality','Export']]){
  const b=element('button',{type:'button','aria-expanded':'false'},label);buttons[key]=b;nav.append(b);
 }
 document.querySelector('.statusbar').before(nav);
 let drawer=null,selectedTab='book';
 const mobile=()=>media.matches;
 function refreshNav(){
  const tabKey=$('pageTab').classList.contains('active')?'page':$('qualityTab').classList.contains('active')?'quality':'book';
  selectedTab=tabKey;
  for(const key of Object.keys(buttons))buttons[key].setAttribute('aria-expanded',String(key==='pages'?drawer==='pages':drawer==='settings'&&key===tabKey));
  if(mobile()){$('togglePages').setAttribute('aria-pressed',String(drawer==='pages'));$('toggleSettings').setAttribute('aria-pressed',String(drawer==='settings'));}
 }
 function closeDrawer(){drawer=null;body.classList.remove('mobile-drawer-pages','mobile-drawer-settings');refreshNav();}
 function showDrawer(which){if(!mobile())return;drawer=which;body.classList.toggle('mobile-drawer-pages',which==='pages');body.classList.toggle('mobile-drawer-settings',which==='settings');refreshNav();}
 backdrop.onclick=pagesClose.onclick=settingsClose.onclick=closeDrawer;
 const desktopControls=updateCanvasControls;updateCanvasControls=function(){desktopControls();refreshNav();};
 const desktopToggle=toggleCanvasPanel;toggleCanvasPanel=function(which){if(!mobile())return desktopToggle(which);if(body.classList.contains('focus-mode'))setFocus(false);if(drawer===which)closeDrawer();else showDrawer(which);};
 const originalTab=tab;tab=function(name){originalTab(name);if(mobile()){if(body.classList.contains('focus-mode'))setFocus(false);showDrawer('settings');}refreshNav();};
 const originalFocus=setFocus;setFocus=function(on){if(mobile()&&on)closeDrawer();originalFocus(on);};
 const toolsMenu=$('compactLayout'),desktopTools=toolsMenu.onchange;
 toolsMenu.onchange=()=>{const v=toolsMenu.value;if(v==='mobile-in'||v==='mobile-out'||v==='mobile-focus'){toolsMenu.value='';$(v==='mobile-in'?'zoomIn':v==='mobile-out'?'zoomOut':'focusBtn').click();return;}desktopTools();};
 function updateTools(){for(const o of [...toolsMenu.options])if(o.value.startsWith('mobile-'))o.remove();toolsMenu.options[0].textContent=mobile()?'Tools':'Image Tools';for(const o of $('compactView').options){const names=mobile()?{single:'Page',small:'Grid · S',medium:'Grid · M',large:'Grid · L'}:{single:'Large page',small:'All pages · small',medium:'All pages · medium',large:'All pages · large'};o.textContent=names[o.value]||o.textContent;}if(mobile()){toolsMenu.append(element('option',{value:'mobile-in'},'Zoom in'),element('option',{value:'mobile-out'},'Zoom out'),element('option',{value:'mobile-focus'},'Toggle focus mode'));}}
 buttons.pages.onclick=()=>drawer==='pages'?closeDrawer():showDrawer('pages');
 for(const key of ['book','page','quality'])buttons[key].onclick=()=>{if(drawer==='settings'&&selectedTab===key)closeDrawer();else tab(key);};
 window.addEventListener('keydown',e=>{if(e.key==='Escape'&&mobile()&&drawer&&!document.querySelector('.modal:not(.hidden),dialog[open],#pageContextMenu:not(.hidden)')){e.preventDefault();e.stopPropagation();closeDrawer();}},true);
 function updateLayout(){body.classList.toggle('mobile-layout',mobile());updateTools();closeDrawer();desktopControls();refreshNav();schedulePreview();}
 media.addEventListener('change',updateLayout);updateLayout();
 // On narrow screens keep even a landscape image within the crop editor's visible area.
 const originalOpenCrop=openCrop;openCrop=async function(mode){await originalOpenCrop(mode);if(!mobile()||$('cropModal').classList.contains('hidden'))return;const cv=$('cropCanvas'),surface=$('cropSurface'),width=Math.max(80,Math.min(surface.clientWidth-36,(surface.clientHeight-36)*cv.width/cv.height));if(cv.offsetWidth>width){cropBaseWidth=width;cv.style.width=width+'px';cv.style.marginLeft='auto';surface.scrollLeft=0;showSelection();}};
})();
