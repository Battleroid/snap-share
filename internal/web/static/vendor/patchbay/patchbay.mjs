/* Patchbay behaviors. ES module: import pbInit (default export) and call it after the markup loads (or pbInit(el) for markup added later; it binds each element once),
   pbInit(root, {only, skip}) limits it by hook name (pbInit.hooks).
   Also exports pbConfirm(), pbToast(), pbInbox(), pbCalendar(), pbClock(), pbTheme(), pbQRSvg(), pbQRCode(), pbPlace(), pbVirtual(), pbAnsi(),
   pbCronParse(), pbSection(), pbHook(), pbEsc() and pbStyled() for app code. Needs no inline script or style: CSP script-src 'self'; style-src 'self'. */
/* Patchbay core: escaping, CSP-safe styling, delegated document listeners, placement, and the pbInit() hook registry. */
function pbEsc(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');}
/* Words the kit writes itself. Apps replace any of them: Object.assign(pbStrings, {dismiss: 'Schließen'}). Components add their own keys. */
var pbStrings={dismiss:'Dismiss',close:'Close',cancel:'Cancel',confirm:'Confirm',copied:'Copied',copy:'Copy',unsaved:'Unsaved changes',saving:'Saving…',saved:'Saved',retry:'Retry',remove:'Remove',prevPage:'Previous page',nextPage:'Next page',loading:'Loading…',
  notifications:'Notifications',copyFallback:'Press {key}',noChanges:'No changes',savedNow:'Saved just now',saveFailed:'Could not save',strength:['','weak','fair','good','strong'],
  page:'Page {n}',justNow:'just now',showMore:'Show more',showLess:'Show less',areYouSure:'Are you sure?',typeToConfirm:'Type {text} to confirm',unread:'{n} unread',
  rangeOf:'{from}–{to} of {total}',openMenu:'Open menu',closeMenu:'Close menu',user:'user',removeItem:'Remove {item}',removeRow:'Remove row',chooseColor:'Choose a color',customColor:'Custom color',kitColors:'kit colors',custom:'custom',
  imageViewer:'Image viewer',zoom:'Zoom',download:'Download',previous:'Previous',next:'Next',imageN:'Image {n}',itemN:'Item {n}',
  play:'Play',pause:'Pause',back10:'Back 10 seconds',fwd10:'Forward 10 seconds',seek:'Seek',mute:'Mute',unmute:'Unmute',volume:'Volume',speed:'Playback speed',speedNormal:'Normal',
  captions:'Captions',pip:'Picture in picture',fullscreen:'Fullscreen',exitFullscreen:'Exit fullscreen',audioPlayer:'Audio player',videoPlayer:'Video player',timeOf:'{a} of {b}',
  chooseDate:'Choose a date',chooseDates:'Choose dates',chooseTime:'Choose a time',prevMonth:'Previous month',nextMonth:'Next month',prevYear:'Previous year',nextYear:'Next year',
  chooseMonth:'Choose month',backToDays:'Back to days',clear:'Clear',today:'Today',now:'Now',hour:'hour',min:'min',nDays:{one:'{n} day',other:'{n} days'},pickStart:'pick a start date',pickEnd:'pick an end date',
  scrollable:'Scrollable content',codeBlock:'Code',invalid:'invalid',tagInvalid:'Remove or fix the marked tags.',dateInvalid:'Enter a date as yyyy-mm-dd.',timeInvalid:'Enter a time as hh:mm.',hourName:'Hour',minuteName:'Minute',ampm:'AM or PM',noMatch:'Nothing matches “{q}”.',valueOf:'{v} of {max}',linkTo:'{a} to {b}',diagram:'Diagram',diff:'Diff',paneN:'Pane {n}',status:{ok:'ok',warn:'warning',down:'down',info:'info',paused:'paused',unknown:'unknown',maint:'maintenance'},presetToday:'today',presetMonth:'month',qr:'QR code',qrFor:'QR code for {text}',qrTooLong:'Too long for a QR code',
  noLines:'No lines match.',nNew:'{n} new',resume:'Resume',live:'live',paused:'paused',nLines:{one:'{n} line',other:'{n} lines'},nOfLines:'{n} of {total} lines',terminalOutput:'Terminal output',copyLine:'Copy line',copyLogQL:'Copy LogQL',
  nSelected:'{n} of {total} selected',nItems:{one:'{n} item',other:'{n} items'},sortBy:'{label}, sort',sortedBy:'{label}, sorted {dir}',unchangedLines:{one:'{n} unchanged line',other:'{n} unchanged lines'},
  cronFields:'Use five fields: minute hour day month weekday.',cronBadField:'The {field} field “{value}” is not valid.',cronInvalid:'Not a valid schedule.',
  sharingOff:'Sharing is off',inviteHint:'Enter a username or an email address.',hasAccess:'{who} already has access.',accessFor:'Access for {who}',canView:'can view',canEdit:'can edit',
  stopSharingQ:'Stop sharing?',stopSharing:'Stop sharing',stopSharingBody:'The link stops working and everyone below loses access. The files stay.',
  fileDetails:'File details',nothingSelected:'Nothing selected',selectToPreview:'Select a file to preview it.',noPreview:'No preview for this type. Download it to open.',
  details:'Details',detailsFor:'Details for {name}',editCell:'Edit {label}',resizeColumn:'Resize {label} column',editHint:'Double-click or Enter to edit',nRows:{one:'{n} row',other:'{n} rows'},nOfRows:'{n} of {total} rows',noRowsMatch:'No rows match “{q}”.',
  timeRange:'Time range: {label}',autoRefresh:'Auto-refresh: {state}',everyN:'every {n}',off:'Off',trHint:'Use now-6h, now, or 2026-11-22 03:00.',trUnreadable:'Couldn’t read {field}. Try now-6h or 2026-11-22 03:00.',trOrder:'From must be before To.',from:'From',to:'To',
  total:'total',less:'less',more:'more',ok:'ok',warning:'warning',failed:'failed',noData:'no data',activity:'Activity',heatHelp:'Use arrow keys to read days.',heatSumStatus:'{down} failed, {warn} warnings in {n} days',heatSum:'{total} {unit} in {n} days',
  gaugeDown:'critical · above {v}',gaugeWarn:'high · above {v}',requests:'requests',nKeys:{one:'{n} key',other:'{n} keys'}};
/* pbT('key', {n: 3}) fills a pbStrings template; an unknown key comes back as is. pbLocale() is pbStrings.locale, else <html lang>, for Intl. */
/* A pbStrings value may be plural forms, {one:'{n} line', other:'{n} lines'}: pbT picks one with Intl.PluralRules for count (default v.n as a number). */
function pbT(k,v,count){var s=pbStrings[k];if(s==null)return k;if(typeof s==='object'){var c=count!=null?count:v&&+String(v.n).replace(/[^\d.-]/g,''),f='other';
    try{f=new Intl.PluralRules(pbLocale()).select(+c);}catch(e){}s=s[f]!=null?s[f]:s.other;}
  return String(s).replace(/\{(\w+)\}/g,function(m,n){return v&&v[n]!=null?v[n]:m;});}
function pbLocale(){return pbStrings.locale||document.documentElement.lang||undefined;}
function pbNum(n,o){try{return new Intl.NumberFormat(pbLocale(),o).format(n);}catch(e){return String(n);}}
/* A page-unique id with a readable prefix (replaces Math.random ids, so ids are stable within a page load). */
var pbIdN=0;
function pbId(p){var id;do{id=(p||'pb')+'-'+(++pbIdN).toString(36);}while(document.getElementById(id));return id;}
/* Markup built as a string carries styles in data-style; pbStyled moves them into the CSSOM, which a strict style-src allows. */
function pbStyled(c){if(!c||!c.querySelectorAll)return c;var l=[].slice.call(c.querySelectorAll('[data-style]'));if(c.hasAttribute&&c.hasAttribute('data-style'))l.unshift(c);
  l.forEach(function(n){n.style.cssText=n.getAttribute('data-style');n.removeAttribute('data-style');});return c;}
/* data-vars="--w:42%;--c:var(--chart-2)" sets custom properties without a style attribute. */
function pbVars(el){(el.getAttribute('data-vars')||'').split(';').forEach(function(d){var i=d.indexOf(':');if(i<0)return;var k=d.slice(0,i).trim(),v=d.slice(i+1).trim();
  if(!/^--[a-z0-9-]+$/.test(k)||!v||/url\(|expression|[;{}<>]/i.test(v))return;el.style.setProperty(k,v);});}
/* One capturing listener per event type on document (window for resize); entries drop out once their element leaves the page. */
var pbDocL={};
function pbOnDoc(type,el,fn){var L=pbDocL[type];
  if(!L){L=pbDocL[type]=new Set();(type==='resize'?window:document).addEventListener(type,function(e){L.forEach(function(x){
    if(!x.el.isConnected){if(x.seen)L.delete(x);return;}x.seen=true;try{x.fn(e);}catch(err){console.error('[patchbay] '+type,err);}});},true);}
  var x={el:el,fn:fn,seen:el.isConnected};L.add(x);return function(){L.delete(x);};}
/* A scrolling box must be reachable by keyboard: focusable, a region, and named. */
function pbScrollRegion(el,name){if(!el)return;if(!el.hasAttribute('tabindex'))el.tabIndex=0;if(!el.hasAttribute('role'))el.setAttribute('role','region');if(!el.hasAttribute('aria-label')&&!el.hasAttribute('aria-labelledby'))el.setAttribute('aria-label',name);}
/* pbPlace(trigger, panel, {align:'start'|'center'|'end', side:'bottom'|'top', gap, rect}) positions a fixed panel next to its trigger, on the preferred side when it fits, flipping otherwise, clamped to the viewport. */
function pbPlace(trigger,panel,o){o=o||{};var r=o.rect||trigger.getBoundingClientRect(),w=panel.offsetWidth,h=panel.offsetHeight,g=o.gap==null?8:o.gap;
  var fitB=r.bottom+g+h<=innerHeight,fitT=r.top-g-h>=0,below=o.side==='top'?!fitT&&fitB:fitB||!fitT,y=below?r.bottom+g:r.top-g-h,x=o.align==='end'?r.right-w:(o.align==='center'?r.left+r.width/2-w/2:r.left);
  x=Math.max(8,Math.min(x,innerWidth-w-8));panel.style.left=x+'px';panel.style.top=Math.max(8,y)+'px';panel.dataset.side=below?'bottom':'top';
  panel.style.setProperty('--ax',Math.max(10,Math.min(w-20,r.left+r.width/2-x-5))+'px');}
/* pbEmit(el, 'pb:name', detail, cancelable) fires a bubbling CustomEvent; it returns false when a listener called preventDefault(). */
function pbEmit(el,n,d,c){return el.dispatchEvent(new CustomEvent(n,{bubbles:true,cancelable:!!c,detail:d}));}
/* pbMark(text, query): the escaped text with the first case-insensitive match of query wrapped in <mark>. */
function pbMark(s,q){s=String(s==null?'':s);q=q==null?'':String(q);var i=q?s.toLowerCase().indexOf(q.toLowerCase()):-1;return i<0?pbEsc(s):pbEsc(s.slice(0,i))+'<mark>'+pbEsc(s.slice(i,i+q.length))+'</mark>'+pbEsc(s.slice(i+q.length));}
/* Key hints for the platform: pbKey('mod+K') is ⌘K on Apple devices and Ctrl+K elsewhere. Named keys: mod, ctrl, alt, shift, enter, esc, tab, space, the arrows, backspace, delete. */
var pbApple=/Mac|iPhone|iPad|iPod/i.test((navigator.userAgentData&&navigator.userAgentData.platform)||navigator.platform||navigator.userAgent||'');
function pbKey(c){var A=pbApple,M={mod:A?'⌘':'Ctrl',cmd:'⌘',meta:A?'⌘':'Meta',ctrl:A?'⌃':'Ctrl',alt:A?'⌥':'Alt',option:'⌥',shift:A?'⇧':'Shift',enter:A?'↵':'Enter',return:A?'↵':'Enter',esc:'Esc',escape:'Esc',tab:'Tab',space:'Space',
  up:'↑',down:'↓',left:'←',right:'→',backspace:A?'⌫':'Backspace',delete:A?'⌦':'Delete'};
  return String(c).split('+').map(function(k){var l=k.trim().toLowerCase();return M[l]||(l.length===1?l.toUpperCase():k.trim());}).join(A?'':'+');}
/* <span class="pb-kbd" data-kbd="mod+K"> shows the hint for the platform. */
function pbKbd(el){el.textContent=pbKey(el.getAttribute('data-kbd'));}
/* pbParts(el): the element's text with its child parts joined by ", " ("CPU, pve-01 · 32 threads", not "CPUpve-01 · 32 threads"). */
function pbParts(el){if(!el)return '';var a=[];el.childNodes.forEach(function(n){if(n.nodeType===1&&(n.getAttribute('aria-hidden')==='true'||n.classList.contains('pb-icon')))return;var t=(n.textContent||'').trim();if(t)a.push(t);});return a.join(', ');}
/* pbEmpty(box, query, show): a status line after box that says nothing matches the query (for filters that hide every row). */
function pbEmpty(box,q,show){var e=box.__pbEmpty;if(!e){e=box.__pbEmpty=document.createElement('p');e.className='pb-note pb-nomatch';e.setAttribute('role','status');box.after(e);}e.hidden=!show;e.textContent=show?pbT('noMatch',{q:q}):'';}
/* pbAnnounce(text, {assertive}) speaks a short message through a shared live region (polite, or assertive for errors). pbInit creates both regions;
   a region attached less than 150 ms ago (created late, or moved into an open modal dialog, since the page behind a modal is inert) waits out the rest before the text lands. */
var pbLive={};
function pbLiveRegion(k,host){host=host||document.body;var r=pbLive[k],fresh=false;if(!r){r=pbLive[k]=document.createElement('div');r.className='pb-sr';r.setAttribute('aria-live',k);r.setAttribute('aria-atomic','true');r.setAttribute('data-pb-live',k);}
  if(r.parentNode!==host){host.appendChild(r);r.__at=Date.now();fresh=true;}return fresh;}
function pbAnnounce(msg,o){o=o||{};var k=o.assertive?'assertive':'polite',m=null;try{m=[].slice.call(document.querySelectorAll('dialog:modal')).pop()||null;}catch(e){}
  pbLiveRegion(k,m);var r=pbLive[k],wait=Math.max(40,150-(Date.now()-(r.__at||0)));clearTimeout(r.__t);r.textContent='';r.__t=setTimeout(function(){r.textContent=String(msg==null?'':msg);},wait);}
/* pbFocusNear(el): call it before el leaves the page. If focus is inside el, it moves to the next focusable thing after el, else the one before, else el's container. */
var PB_FOCUSABLE='a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex]:not([tabindex="-1"])';
function pbFocusNear(el){var a=document.activeElement;if(!el||!a||!el.contains(a))return null;
  function first(n,back){var l=(n.matches(PB_FOCUSABLE)?[n]:[]).concat([].slice.call(n.querySelectorAll(PB_FOCUSABLE)));if(back)l.reverse();
    for(var i=0;i<l.length;i++)if(l[i].getClientRects().length&&!l[i].closest('[inert]'))return l[i];return null;}
  var f=null,s=el.nextElementSibling;while(s&&!f){f=first(s);s=s.nextElementSibling;}s=el.previousElementSibling;while(s&&!f){f=first(s,true);s=s.previousElementSibling;}
  if(!f){f=el.parentElement;if(!f)return null;if(!f.matches(PB_FOCUSABLE)&&!f.hasAttribute('tabindex'))f.tabIndex=-1;}f.focus();return f;}
/* pbListKeys(box, opts): list keyboard, the ARIA APG way: ↑/↓ (←/→ with orientation:'horizontal'), Home/End, typeahead.
   mode 'focus' (default) moves DOM focus to the item (roving:true keeps tabindex 0 on it); mode 'active' keeps focus on opts.input and marks
   the item with data-active and aria-activedescendant (combobox, palette). opts: items() or selector, input, wrap (default true), typeahead,
   homeEnd (true, false, or a function(event) saying when Home/End belong to the list), label(item), onMove(item, list),
   orientation 'vertical' (default), 'horizontal' or 'both'. With roving, call .sync() after re-rendering the items to restore the one tab stop.
   Binding a box twice returns the first binding, so a second pbInit never doubles the keys. Returns {move(i), items(), index(), clear(), sync(item)}. */
function pbListKeys(box,o){if(box.__pbKeys)return box.__pbKeys;o=o||{};var key=o.input||box,act=o.mode==='active',buf='',bt=0;
  function usable(i){return !i.hidden&&!i.disabled&&i.getAttribute('aria-disabled')!=='true'&&i.getClientRects().length>0;}
  function items(){return (o.items?o.items():[].slice.call(box.querySelectorAll(o.selector||'[role^=menuitem]'))).filter(usable);}
  function index(l){if(act){for(var i=0;i<l.length;i++)if(l[i].hasAttribute('data-active'))return i;return -1;}return l.indexOf(document.activeElement);}
  function label(it){return (o.label?o.label(it):it.textContent).trim().toLowerCase();}
  function all(){return o.items?o.items():[].slice.call(box.querySelectorAll(o.selector||'[role^=menuitem]'));}
  /* Roving: exactly one item is in the tab order (the last one used, else the first). */
  function rove(it){var l=all();if(!it||l.indexOf(it)<0)it=l.filter(function(x){return x.tabIndex===0&&x.hasAttribute('tabindex');})[0]||l.filter(usable)[0]||l[0];l.forEach(function(x){x.tabIndex=x===it?0:-1;});}
  function move(it,l){if(act){[].forEach.call(box.querySelectorAll('[data-active]'),function(x){if(x!==it)x.removeAttribute('data-active');});
      if(it){it.setAttribute('data-active','');if(!it.id)it.id=pbId(o.idPrefix||'pb-opt');key.setAttribute('aria-activedescendant',it.id);it.scrollIntoView({block:'nearest'});}else key.removeAttribute('aria-activedescendant');}
    else if(it){if(o.roving)rove(it);it.focus();}
    if(o.onMove)o.onMove(it,l);}
  key.addEventListener('keydown',function(e){if(e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey)return;var l=items(),n=l.length;if(!n)return;
    var i=index(l),k=e.key,hz=o.orientation==='horizontal',both=o.orientation==='both',j=null,wrap=o.wrap!==false;
    if(k===(hz?'ArrowRight':'ArrowDown')||both&&k==='ArrowRight')j=i<0?0:wrap?(i+1)%n:Math.min(n-1,i+1);
    else if(k===(hz?'ArrowLeft':'ArrowUp')||both&&k==='ArrowLeft')j=i<0?n-1:wrap?(i-1+n)%n:Math.max(0,i-1);
    else if((k==='Home'||k==='End')&&o.homeEnd!==false&&(typeof o.homeEnd!=='function'||o.homeEnd(e)))j=k==='Home'?0:n-1;
    else if(o.typeahead&&k.length===1&&/\S/.test(k)){clearTimeout(bt);buf+=k.toLowerCase();bt=setTimeout(function(){buf='';},600);
      /* "aaa" cycles through items starting with a; "ab" finds the first item starting with ab, the current one included. */
      var same=buf.split('').every(function(c){return c===buf[0];}),q=same?buf[0]:buf,from=same||i<0?1:0,base=i<0?-1:i;
      for(var x=from;x<n+from;x++){var c=l[((base+x)%n+n)%n];if(label(c).indexOf(q)===0){j=l.indexOf(c);break;}}if(j==null)return;}
    else return;e.preventDefault();move(l[j],l);});
  if(o.roving)rove();
  return box.__pbKeys={move:function(i){var l=items();move(i==null?null:l[i<0?l.length+i:i]||null,l);},items:items,index:function(){return index(items());},clear:function(){move(null,items());},sync:function(it){if(o.roving)rove(it);}};}
/* pbHook(name, selector, fn) registers a behavior; pbInit(root, {only, skip}) binds every registered hook under root once per element. */
var pbHooks=[],pbBound=new WeakMap();
function pbHook(name,sel,fn){for(var i=0;i<pbHooks.length;i++)if(pbHooks[i].name===name)return;pbHooks.push({name:name,sel:sel,fn:fn});pbInit.hooks.push(name);}
function pbInit(root,opts){root=root||document;opts=opts||{};
  var list=function(v){return v==null?null:(typeof v==='string'?v.split(/[\s,]+/).filter(Boolean):[].slice.call(v));},only=list(opts.only),skip=list(opts.skip)||[];
  pbHooks.forEach(function(h){if(only&&only.indexOf(h.name)<0||skip.indexOf(h.name)>=0)return;
    var els=[].slice.call(root.querySelectorAll(h.sel));if(root.matches&&root.matches(h.sel))els.unshift(root);
    els.forEach(function(el){if(el.closest('[data-pb-skip~="'+h.name+'"]'))return;var s=pbBound.get(el);if(!s){s=new Set();pbBound.set(el,s);}if(s.has(h.name))return;s.add(h.name);
      try{h.fn(el);}catch(err){console.error('[patchbay] '+h.name,err);}});});
  return root;}
pbInit.hooks=[];
/* One opener for every dialog-backed part (dialog, sheet, shortcut sheet, palette): <button data-pb-open="#id">.
   Opens the <dialog> modally, then fires a non-bubbling pb:show on it (detail.opener) for parts that set up on open. */
function pbOpener(b){var sel=b.getAttribute('data-pb-open')||'';if(sel&&sel.charAt(0)!=='#'&&sel.charAt(0)!=='.'&&sel.charAt(0)!=='[')sel='#'+sel;
  var t=sel&&document.querySelector(sel);if(t&&t.id)b.setAttribute('aria-controls',t.id);if(t&&t.tagName==='DIALOG')b.setAttribute('aria-haspopup','dialog');
  b.addEventListener('click',function(e){var d=sel&&document.querySelector(sel);if(!d)return;e.preventDefault();
    if(d.tagName==='DIALOG'){if(!d.open)d.showModal();}else if(d.showPopover&&d.hasAttribute('popover')){d.showPopover();}
    d.dispatchEvent(new CustomEvent('pb:show',{detail:{opener:b}}));});}
/* Tooltip: .pb-tip[data-tip="text"]. The CSS ::after is the no-script look; once bound, a role=tooltip popover (top layer, so overflow and
   contain:paint never clip it) shows on hover and keyboard focus after a short delay, sits above the trigger and flips below at the edge,
   stays while the pointer moves onto it, and Esc dismisses it (WCAG 1.4.13). The trigger gets aria-describedby unless the tip only repeats
   its aria-label. data-tip-open (set by the copy buttons for "Copied") keeps the CSS tip showing instead. */
function pbTip(t){var tip=document.createElement('span'),tm=0,gone=false;tip.className='pb-tooltip';tip.id=pbId('pb-tip');tip.setAttribute('role','tooltip');tip.setAttribute('popover','manual');
  var scope=t.closest('dialog')||t.closest('[data-theme],[data-edge]');(scope&&scope!==document.documentElement?scope:document.body).appendChild(tip);t.setAttribute('data-tip-js','');
  function text(){return t.getAttribute('data-tip')||'';}
  function open(){return tip.matches(':popover-open');}
  function sync(){var x=text();tip.textContent=x;var d=(t.getAttribute('aria-describedby')||'').split(/\s+/).filter(function(i){return i&&i!==tip.id;});
    if(x&&x!==(t.getAttribute('aria-label')||'').trim())d.push(tip.id);d.length?t.setAttribute('aria-describedby',d.join(' ')):t.removeAttribute('aria-describedby');}
  function place(){pbPlace(t,tip,{side:'top',align:'center',gap:8});}
  function hide(){clearTimeout(tm);if(open())tip.hidePopover();}
  function show(){clearTimeout(tm);if(gone||!text()||t.hasAttribute('data-tip-open'))return;tm=setTimeout(function(){if(!t.isConnected)return;sync();if(!open())try{tip.showPopover();}catch(e){return;}place();},pbTip.delay!=null?pbTip.delay:300);}
  function keep(){return t.matches(':hover')||tip.matches(':hover')||t.matches(':focus-visible');}
  function later(){clearTimeout(tm);tm=setTimeout(function(){if(!keep())hide();},120);}
  t.addEventListener('pointerenter',function(e){if(e.pointerType!=='touch')show();});t.addEventListener('pointerleave',later);
  t.addEventListener('focus',function(){if(t.matches(':focus-visible'))show();});t.addEventListener('blur',function(){gone=false;later();});
  tip.addEventListener('pointerenter',function(){clearTimeout(tm);});tip.addEventListener('pointerleave',later);
  t.addEventListener('pointerdown',hide);
  pbOnDoc('pointermove',t,function(){if(gone&&!keep())gone=false;});
  pbOnDoc('keydown',t,function(e){if(e.key==='Escape'&&open()){hide();gone=true;e.preventDefault();e.stopPropagation();}});
  pbOnDoc('scroll',t,function(){if(open())place();});pbOnDoc('resize',t,function(){if(open())place();});
  new MutationObserver(function(){sync();if(t.hasAttribute('data-tip-open'))hide();}).observe(t,{attributes:true,attributeFilter:['data-tip','data-tip-open','aria-label']});
  sync();}
/* Toasts and announcements need their live regions in the page before the first message: pbInit puts them there. */
function pbToastRegion(c){c=c||document.body;pbLiveRegion('polite');pbLiveRegion('assertive');var box=c.querySelector(':scope > .pb-toasts:not(.pb-toasts--inline)');
  if(!box){box=document.createElement('div');box.className='pb-toasts';box.setAttribute('role','region');box.setAttribute('aria-label',pbStrings.notifications);c.appendChild(box);}
  function hk(){return (typeof pbToast==='function'&&pbToast.hotkey)||'F8';}
  if(!box.__pbWired){box.__pbWired=true;box.setAttribute('aria-keyshortcuts',hk());
    /* Timers pause while focus is anywhere in the stack, not only on one toast. */
    function hold(on){box.toggleAttribute('data-focus',on);box.querySelectorAll('.pb-toast__timer').forEach(function(t){t.style.animationPlayState=on?'paused':'';});}
    box.addEventListener('focusin',function(){hold(true);});box.addEventListener('focusout',function(e){if(!box.contains(e.relatedTarget))hold(false);});
    /* F8 (pbToast.hotkey) jumps to the newest toast and, pressed again, back to where you were. */
    document.addEventListener('keydown',function(e){if(e.key!==hk()||e.defaultPrevented||!box.isConnected)return;
      if(box.contains(document.activeElement)){e.preventDefault();var b=box.__pbBack;box.__pbBack=null;if(b&&b.isConnected)b.focus();return;}
      var l=[].slice.call(box.querySelectorAll(':scope > .pb-toast:not([hidden]):not([data-leaving])')),t=l[l.length-1];if(!t)return;var f=t.querySelector('button');if(!f)return;
      e.preventDefault();box.__pbBack=document.activeElement;f.focus();});}
  return box;}
/* pbGridKeys(box, {rows(), targets(row), key(target)}): one tab stop for a grid (a table, a calendar). ←/→ move through a row's targets
   (cells, or the widgets in them), ↑/↓ to the same column in the next row, Home/End to the row's ends, Ctrl+Home/End to the grid's,
   PageUp/PageDown by ten rows. A target may keep the arrows for itself with data-keys="arrows" (a resize handle): there Shift+←/→ moves on.
   Call .sync() after re-rendering; key(target) names a target so the tab stop survives a redraw. */
function pbGridKeys(box,o){if(box.__pbGrid)return box.__pbGrid;var cur=null;
  function rows(){return o.rows().filter(function(r){return r.getClientRects().length;});}
  function tg(r){return o.targets(r).filter(function(t){return t.getClientRects().length&&!t.disabled;});}
  function all(){var a=[];rows().forEach(function(r){a=a.concat(tg(r));});return a;}
  function col(t){var c=t.closest('td,th');return c?c.cellIndex:0;}
  function set(t,focus){all().forEach(function(x){x.tabIndex=x===t?0:-1;});cur=o.key?o.key(t):null;if(focus)t.focus();}
  function sync(){var a=all();if(!a.length)return;var t=null;if(cur!=null&&o.key)t=a.filter(function(x){return o.key(x)===cur;})[0];set(t||a[0],false);}
  box.addEventListener('keydown',function(e){if(e.defaultPrevented||e.altKey||e.metaKey)return;var t=e.target,R=rows(),ri=-1,row=null;
    for(var i=0;i<R.length;i++)if(tg(R[i]).indexOf(t)>=0){ri=i;row=R[i];break;}if(ri<0)return;
    var T=tg(row),ti=T.indexOf(t),k=e.key,n=null,own=t.getAttribute('data-keys')==='arrows';
    if((k==='ArrowRight'||k==='ArrowLeft')&&own&&!e.shiftKey)return;
    function at(r,c){var L=tg(r),best=L[0];L.forEach(function(x){if(Math.abs(col(x)-c)<Math.abs(col(best)-c))best=x;});return best;}
    if(k==='ArrowRight')n=T[Math.min(T.length-1,ti+1)];else if(k==='ArrowLeft')n=T[Math.max(0,ti-1)];
    else if(k==='ArrowDown'&&R[ri+1])n=at(R[ri+1],col(t));else if(k==='ArrowUp'&&R[ri-1])n=at(R[ri-1],col(t));
    else if(k==='PageDown')n=at(R[Math.min(R.length-1,ri+10)],col(t));else if(k==='PageUp')n=at(R[Math.max(0,ri-10)],col(t));
    else if(k==='Home')n=e.ctrlKey?tg(R[0])[0]:T[0];else if(k==='End'){var L=e.ctrlKey?tg(R[R.length-1]):T;n=L[L.length-1];}
    else return;e.preventDefault();if(n&&n!==t)set(n,true);});
  box.addEventListener('focusin',function(e){if(all().indexOf(e.target)>=0)set(e.target,false);});
  sync();return box.__pbGrid={sync:sync,targets:all};}
/* pbScroller(el, name): a box that may scroll. While its content overflows and it holds nothing focusable, it becomes a focusable, named region
   (keyboard users can scroll it); data-more-start / data-more-end mark hidden content on either side for the .pb-scrollfade edge fade. */
function pbScroller(el,name){if(!el||el.__pbScroll)return;el.__pbScroll=true;el.classList.add('pb-scrollfade');var mine=false;
  function nm(){var t=el.querySelector('table[aria-label]');return el.getAttribute('data-scroll-label')||name||(t&&t.getAttribute('aria-label'))||(function(){var h=el.querySelector('caption,h2,h3,figcaption');return h&&h.textContent.trim();})()||pbStrings.scrollable;}
  function up(){var x=el.scrollWidth-el.clientWidth>1,y=el.scrollHeight-el.clientHeight>1,over=x||y,rtl=getComputedStyle(el).direction==='rtl',sl=Math.abs(el.scrollLeft);
    el.toggleAttribute('data-more-start',x&&sl>1);el.toggleAttribute('data-more-end',x&&sl<el.scrollWidth-el.clientWidth-1);
    var foc=!!el.querySelector(PB_FOCUSABLE);
    if(over&&!foc&&!el.hasAttribute('tabindex')){pbScrollRegion(el,nm());mine=true;}
    else if(mine&&(!over||foc)){el.removeAttribute('tabindex');if(el.getAttribute('role')==='region')el.removeAttribute('role');mine=false;}}
  el.addEventListener('scroll',up,{passive:true});if(window.ResizeObserver)new ResizeObserver(up).observe(el);
  if(window.MutationObserver)new MutationObserver(function(){requestAnimationFrame(up);}).observe(el,{childList:true,subtree:true});up();}
/* pbFieldError(control, message): show (or, with no message, clear) the error line of the control's .pb-field: aria-invalid, data-invalid,
   a .pb-field__error joined to aria-describedby. */
function pbFieldError(c,msg){var f=c.closest('.pb-field'),id=(c.id||(c.id=pbId('pb-field')))+'-error',e=document.getElementById(id),d=(c.getAttribute('aria-describedby')||'').split(/\s+/).filter(function(x){return x&&x!==id;});
  if(msg){c.setAttribute('aria-invalid','true');if(f)f.setAttribute('data-invalid','');if(!e){e=document.createElement('span');e.className='pb-field__error';e.id=id;(f||c.parentNode).appendChild(e);}
    e.innerHTML='<span class="pb-icon pb-icon--status-down pb-icon--16" aria-hidden="true"></span>'+pbEsc(msg);d.push(id);}
  else{c.removeAttribute('aria-invalid');if(e)e.remove();if(f&&!f.querySelector('[aria-invalid="true"]'))f.removeAttribute('data-invalid');}
  d.length?c.setAttribute('aria-describedby',d.join(' ')):c.removeAttribute('aria-describedby');}
/* The scroll hook: .pb-tablescroll, prose code and tables, the sub-nav and settings nav rows, and [data-scroll] become pbScroller boxes.
   A .pb-tablescroll[data-stack] also labels its cells (data-label from the column header), for the stacked card layout in a narrow container. */
function pbScrollBox(el){pbScroller(el,el.tagName==='PRE'?pbStrings.codeBlock:null);if(el.hasAttribute('data-stack'))pbStackLabels(el);}
function pbStackLabels(box){var t=box.querySelector('table');if(!t)return;
  function lab(){var H=[].map.call(t.querySelectorAll('thead th'),function(th){return th.textContent.trim();});
    [].forEach.call(t.tBodies,function(b){[].forEach.call(b.rows,function(r){[].forEach.call(r.cells,function(c,i){if(!c.hasAttribute('data-label')&&H[i]&&c.colSpan===1)c.setAttribute('data-label',H[i]);});});});}
  lab();if(window.MutationObserver)new MutationObserver(lab).observe(t,{childList:true,subtree:true});}
/* .pb-dot[data-status] says its state in words unless it has its own name or is hidden. */
function pbDot(d){if(d.hasAttribute('aria-label')||d.getAttribute('aria-hidden')==='true'||d.textContent.trim())return;var w=pbStrings.status[d.dataset.status];if(!w)return;d.setAttribute('role','img');d.setAttribute('aria-label',w);}
/* pbDiagramText(diagram, links, state): for a .pb-diagram whose links are drawn in an SVG ([from, to, class, label] each). The drawn links are pictures only: the SVG is hidden from assistive tech and a visually hidden list says each link and its state. */
function pbDiagramText(d,E,state){if(d.__pbText)return;d.__pbText=1;var s=d.querySelector('svg');s.setAttribute('aria-hidden','true');function nm(id){var n=d.querySelector('[data-id="'+id+'"] .pb-node__name');return n?n.textContent.trim():id;}
 var ul=document.createElement('ul');ul.className='pb-sr';ul.innerHTML=E.map(function(e){var st=state(e);return '<li>'+pbEsc(pbT('linkTo',{a:nm(e[0]),b:nm(e[1])}))+', '+pbEsc(e[3])+(st?', '+pbEsc(st):'')+'</li>';}).join('');d.appendChild(ul);
 if(typeof pbScroller==='function'&&d.parentElement&&getComputedStyle(d.parentElement).overflowX==='auto')pbScroller(d.parentElement,d.getAttribute('aria-label')||pbStrings.diagram);}
/* Patchbay pickers.
   pbCalendar(opts) / pbDateField(el): calendar for .pb-datefield and .pb-daterange.
   pbClock(opts) / pbTimeField(el): hours and minutes for .pb-timefield. */
function pbISO(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
function pbParse(s){var m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(s||'');if(!m)return null;var d=new Date(+m[1],m[2]-1,+m[3]);return d.getMonth()===m[2]-1?d:null;}
function pbCalendar(o){
  o=o||{};var range=!!o.range,ws=o.weekStart||0,min=pbParse(o.min),max=pbParse(o.max),today=o.today?pbParse(o.today):new Date();today.setHours(0,0,0,0);
  var from=pbParse(o.from||o.value),to=pbParse(o.to),hover=null,mode='days',focus=from||today,view=new Date(focus.getFullYear(),focus.getMonth(),1);
  var el=document.createElement('div');el.className='pb-cal';el.setAttribute('role','dialog');el.setAttribute('aria-label',range?pbStrings.chooseDates:pbStrings.chooseDate);
  var L=pbLocale(),en=!L||/^en\b/i.test(L),MON=[],MSH=[],DOW=[];for(var mi=0;mi<12;mi++){var md=new Date(2026,mi,1);MON.push(md.toLocaleDateString(L,{month:'long'}));MSH.push(md.toLocaleDateString(L,{month:'short'}));}
  for(var di=0;di<7;di++){var dw=new Date(2026,1,1+di).toLocaleDateString(L,{weekday:'short'});DOW.push(en?dw.slice(0,2):dw);}
  function same(a,b){return !!(a&&b&&a.getTime()===b.getTime());}
  function off(d){return (min&&d<min)||(max&&d>max);}
  function emit(){if(o.onChange)o.onChange(range?{from:from&&pbISO(from),to:to&&pbISO(to)}:(from&&pbISO(from)));}
  function pick(d){if(!range){from=d;emit();render();if(o.onDone)o.onDone();return;}
    if(!from||to){from=d;to=null;}else if(d<from){to=from;from=d;}else{to=d;}
    focus=d;emit();render();if(from&&to&&o.onDone)o.onDone();}
  function preset(days,month){var t=new Date(today);if(month){from=new Date(t.getFullYear(),t.getMonth(),1);to=new Date(t);}else{to=new Date(t);from=new Date(t);from.setDate(from.getDate()-days+1);}
    view=new Date(from.getFullYear(),from.getMonth(),1);focus=to;emit();render();if(o.onDone)o.onDone();}
  function render(){
    var h='<div class="pb-cal__head"><button type="button" class="pb-cal__nav" data-nav="-1" aria-label="'+pbEsc(mode==='days'?pbStrings.prevMonth:pbStrings.prevYear)+'"><span class="pb-icon pb-icon--chevron-right pb-icon--flip"></span></button>'+
      '<button type="button" class="pb-cal__title" data-mode aria-label="'+pbEsc(mode==='days'?pbStrings.chooseMonth:pbStrings.backToDays)+'">'+(mode==='days'?MON[view.getMonth()]+' '+view.getFullYear():view.getFullYear())+'<span class="pb-icon pb-icon--chevron-down"></span></button>'+
      '<button type="button" class="pb-cal__nav" data-nav="1" aria-label="'+pbEsc(mode==='days'?pbStrings.nextMonth:pbStrings.nextYear)+'"><span class="pb-icon pb-icon--chevron-right"></span></button></div>';
    if(range&&o.presets!==false)h='<div class="pb-cal__presets"><button type="button" class="pb-pill" data-p="1">'+pbEsc(pbStrings.presetToday)+'</button><button type="button" class="pb-pill" data-p="7">7d</button><button type="button" class="pb-pill" data-p="30">30d</button><button type="button" class="pb-pill" data-p="m">'+pbEsc(pbStrings.presetMonth)+'</button></div>'+h;
    if(mode==='days'){h+='<div class="pb-cal__grid">';for(var i=0;i<7;i++)h+='<span class="pb-cal__dow" aria-hidden="true">'+DOW[(i+ws)%7]+'</span>';
      var start=new Date(view);start.setDate(1-((view.getDay()-ws+7)%7));var end=to||(range&&from&&hover&&hover>from?hover:null);
      for(var k=0;k<42;k++){var d=new Date(start);d.setDate(start.getDate()+k);var a=' data-d="'+pbISO(d)+'" tabindex="'+(same(d,focus)?0:-1)+'"';
        if(d.getMonth()!==view.getMonth())a+=' data-outside';if(same(d,today))a+=' aria-current="date"';
        var sel=same(d,from)||same(d,to);a+=' aria-pressed="'+sel+'"';if(range&&from&&end){if(d>from&&d<end)a+=' data-in-range';if(same(d,from))a+=' data-start';if(same(d,end))a+=' data-end';}else if(sel)a+=' data-start data-end';
        if(off(d))a+=' disabled';a+=' aria-label="'+pbEsc(d.toLocaleDateString(L,{weekday:'long',year:'numeric',month:'long',day:'numeric'}))+'"';
        h+='<button type="button" class="pb-cal__day"'+a+'>'+d.getDate()+'</button>';}
      h+='</div>';}
    else{h+='<div class="pb-cal__months">';MON.forEach(function(m,i){var cur=today.getFullYear()===view.getFullYear()&&today.getMonth()===i,s=from&&from.getFullYear()===view.getFullYear()&&from.getMonth()===i;
      h+='<button type="button" class="pb-cal__month" data-m="'+i+'"'+(cur?' aria-current="true"':'')+' aria-pressed="'+!!s+'">'+pbEsc(MSH[i])+'</button>';});h+='</div>';}
    var sum=range?(from&&to?pbT('nDays',{n:pbNum(Math.round((to-from)/864e5)+1)}):from?pbStrings.pickEnd:pbStrings.pickStart):'';
    h+='<div class="pb-cal__foot"><button type="button" class="pb-btn pb-btn--ghost pb-btn--sm" data-clear>'+pbEsc(pbStrings.clear)+'</button><span class="pb-cal__summary">'+pbEsc(sum)+'</span><button type="button" class="pb-btn pb-btn--ghost pb-btn--sm" data-today>'+pbEsc(pbStrings.today)+'</button></div>';
    el.innerHTML=h;}
  el.addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;
    if(b.dataset.d){pick(pbParse(b.dataset.d));el.querySelector('[data-d="'+b.dataset.d+'"]')?.focus();}
    else if(b.dataset.nav){var n=+b.dataset.nav;view=mode==='days'?new Date(view.getFullYear(),view.getMonth()+n,1):new Date(view.getFullYear()+n,view.getMonth(),1);focus=new Date(view);render();}
    else if(b.hasAttribute('data-mode')){mode=mode==='days'?'months':'days';render();el.querySelector(mode==='days'?'.pb-cal__day[tabindex="0"]':'.pb-cal__month')?.focus();}
    else if(b.dataset.m){view=new Date(view.getFullYear(),+b.dataset.m,1);focus=new Date(view);mode='days';render();el.querySelector('.pb-cal__day[tabindex="0"]')?.focus();}
    else if(b.dataset.p){b.dataset.p==='m'?preset(0,true):preset(+b.dataset.p);}
    else if(b.hasAttribute('data-clear')){from=to=null;emit();render();}
    else if(b.hasAttribute('data-today')){view=new Date(today.getFullYear(),today.getMonth(),1);focus=new Date(today);if(!range)pick(new Date(today));else render();}});
  el.addEventListener('mouseover',function(e){var b=e.target.closest('[data-d]');if(range&&from&&!to&&b){var d=pbParse(b.dataset.d);if(!same(d,hover)){hover=d;render();el.querySelector('[data-d="'+b.dataset.d+'"]')?.focus({preventScroll:true});}}});
  el.addEventListener('keydown',function(e){var b=e.target.closest('[data-d]');if(!b)return;var d=pbParse(b.dataset.d),k=e.key,s={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}[k];
    if(s)d.setDate(d.getDate()+s);else if(k==='Home')d.setDate(d.getDate()-((d.getDay()-ws+7)%7));else if(k==='End')d.setDate(d.getDate()+6-((d.getDay()-ws+7)%7));
    else if(k==='PageUp'||k==='PageDown')d.setMonth(d.getMonth()+(k==='PageUp'?-1:1)*(e.shiftKey?12:1));else return;
    e.preventDefault();focus=d;view=new Date(d.getFullYear(),d.getMonth(),1);if(range&&from&&!to)hover=d;render();el.querySelector('[data-d="'+pbISO(d)+'"]').focus();});
  el.pbSet=function(f,t){from=pbParse(f);to=pbParse(t);if(from){focus=from;view=new Date(from.getFullYear(),from.getMonth(),1);}render();};
  el.pbFocus=function(){var x=el.querySelector('.pb-cal__day[tabindex="0"]');if(x)x.focus();};
  render();return el;}
function pbDateField(field){
  var range=field.classList.contains('pb-daterange'),ins=field.querySelectorAll('input'),btns=field.querySelectorAll('[data-cal]'),anchor=null;
  var cal=pbCalendar({range:range,from:ins[0].value,to:range?ins[1].value:null,min:field.dataset.min,max:field.dataset.max,today:field.dataset.today,weekStart:+(field.dataset.weekStart||0),
    onChange:function(v){if(range){ins[0].value=v.from||'';ins[1].value=v.to||'';}else ins[0].value=v||'';ins.forEach(function(i){i.dispatchEvent(new Event('change',{bubbles:true}))});},
    onDone:function(){cal.hidePopover();if(anchor)anchor.focus();}});
  cal.setAttribute('popover','');cal.addEventListener('toggle',function(e){if(e.newState==='closed'&&anchor&&(document.activeElement===document.body||cal.contains(document.activeElement)))anchor.focus();});(field.closest('label,.pb-field')||field).after(cal);
  function place(){pbPlace(field,cal,{gap:6});}
  function track(){if(cal.matches(':popover-open'))place();}
  pbOnDoc('scroll',field,track);pbOnDoc('resize',field,track);
  function open(b){anchor=b;cal.pbSet(ins[0].value,range?ins[1].value:null);cal.showPopover();place();cal.pbFocus();}
  btns.forEach(function(b){b.setAttribute('aria-haspopup','dialog');b.addEventListener('click',function(){cal.matches(':popover-open')?cal.hidePopover():open(b);});});
  ins.forEach(function(i){i.addEventListener('keydown',function(e){if(e.altKey&&e.key==='ArrowDown'){e.preventDefault();open(btns[0]);}});
    i.addEventListener('change',function(){var bad=!pbParse(i.value)&&i.value,f=i.closest('.pb-field,.pb-daterange');pbFieldError(i,bad?pbStrings.dateInvalid:null);if(!bad&&f)f.removeAttribute('data-invalid');});});
  return cal;}
function pbTParse(s){var m=/^\s*(\d{1,2}):(\d{2})\s*([ap]\.?m\.?)?\s*$/i.exec(s||'');if(!m)return null;var h=+m[1],mi=+m[2];
  if(m[3]){if(h<1||h>12)return null;h=h%12+(/^p/i.test(m[3])?12:0);}if(h>23||mi>59)return null;return h*60+mi;}
function pbTFmt(t,h12){var h=Math.floor(t/60),m=String(t%60).padStart(2,'0');return h12?((h%12)||12)+':'+m+' '+(h<12?'AM':'PM'):String(h).padStart(2,'0')+':'+m;}
function pbClock(o){
  o=o||{};var h12=!!o.hour12,step=o.step||5,min=pbTParse(o.min),max=pbTParse(o.max),val=pbTParse(o.value),now=function(){var d=new Date();return d.getHours()*60+d.getMinutes();};
  var el=document.createElement('div');el.className='pb-time';el.setAttribute('role','dialog');el.setAttribute('aria-label',pbStrings.chooseTime);
  function ok(t){return (min==null||t>=min)&&(max==null||t<=max);}
  function emit(){if(o.onChange)o.onChange(val==null?'':pbTFmt(val,h12));}
  function render(){var cur=now(),H=val==null?null:Math.floor(val/60),M=val==null?null:val%60,hs=[],ms=[],h='<div class="pb-time__cols">';
    if(h12){for(var i=1;i<=12;i++)hs.push(i);}else{for(var j=0;j<24;j++)hs.push(j);}
    for(var k=0;k<60;k+=step)ms.push(k);
    var ap=H==null?(Math.floor(cur/60)<12?0:12):(H<12?0:12);
    h+='<div class="pb-time__colwrap"><span class="pb-time__label">'+pbEsc(pbStrings.hour)+'</span><div class="pb-time__col" data-col="h" role="listbox" aria-label="'+pbEsc(pbStrings.hourName)+'">';
    hs.forEach(function(x){var hh=h12?(x%12)+ap:x,can=false;for(var q=0;q<60;q+=step)if(ok(hh*60+q))can=true;
      h+='<button type="button" class="pb-time__opt" data-h="'+hh+'" role="option" aria-selected="'+(H===hh)+'"'+(Math.floor(cur/60)===hh?' aria-current="true"':'')+(can?'':' disabled')+' tabindex="-1">'+(h12?x:String(x).padStart(2,'0'))+'</button>';});
    h+='</div></div><div class="pb-time__colwrap"><span class="pb-time__label">'+pbEsc(pbStrings.min)+'</span><div class="pb-time__col" data-col="m" role="listbox" aria-label="'+pbEsc(pbStrings.minuteName)+'">';
    ms.forEach(function(x){var base=H==null?Math.floor(cur/60):H;h+='<button type="button" class="pb-time__opt" data-m="'+x+'" role="option" aria-selected="'+(M===x)+'"'+(ok(base*60+x)?'':' disabled')+' tabindex="-1">'+String(x).padStart(2,'0')+'</button>';});
    h+='</div></div>';
    if(h12){h+='<div class="pb-time__colwrap"><span class="pb-time__label">&nbsp;</span><div class="pb-time__col pb-time__col--short" data-col="p" role="listbox" aria-label="'+pbEsc(pbStrings.ampm)+'">';
      ['AM','PM'].forEach(function(x,i){var can=false;for(var q=i*720;q<i*720+720;q+=step)if(ok(q))can=true;h+='<button type="button" class="pb-time__opt" data-p="'+(i*12)+'" role="option" aria-selected="'+(H!=null&&ap===i*12)+'"'+(can?'':' disabled')+' tabindex="-1">'+x+'</button>';});h+='</div></div>';}
    h+='</div><div class="pb-cal__foot"><button type="button" class="pb-btn pb-btn--ghost pb-btn--sm" data-clear>'+pbEsc(pbStrings.clear)+'</button><span class="pb-cal__summary">'+(val==null?'':pbTFmt(val,h12))+'</span><button type="button" class="pb-btn pb-btn--ghost pb-btn--sm" data-now>'+pbEsc(pbStrings.now)+'</button></div>';
    el.innerHTML=h;
    function center(){el.querySelectorAll('.pb-time__col').forEach(function(c){var t=c.querySelector('[aria-selected="true"]')||c.querySelector('[aria-current="true"]')||c.querySelector('.pb-time__opt:not(:disabled)');if(t){t.tabIndex=0;c.scrollTop=t.offsetTop-c.clientHeight/2+t.offsetHeight/2;}});}
    center();requestAnimationFrame(center);}
  function set(H,M){var t=H*60+M;if(!ok(t)){var best=null;for(var q=0;q<60;q+=step)if(ok(H*60+q)){best=H*60+q;break;}if(best==null)return;t=best;}val=t;emit();render();}
  el.addEventListener('click',function(e){var b=e.target.closest('button');if(!b||b.disabled)return;var H=val==null?Math.floor(now()/60):Math.floor(val/60),M=val==null?0:val%60;
    if(b.dataset.h!=null){set(+b.dataset.h,M);el.querySelector('[data-col="m"] [tabindex="0"]')?.focus();}
    else if(b.dataset.m!=null){set(H,+b.dataset.m);if(o.onDone)o.onDone();}
    else if(b.dataset.p!=null){set(H%12+(+b.dataset.p),M);el.querySelector('[data-col="p"] [tabindex="0"]')?.focus();}
    else if(b.hasAttribute('data-clear')){val=null;emit();render();}
    else if(b.hasAttribute('data-now')){var n=now();n=Math.round(n/step)*step%1440;set(Math.floor(n/60),n%60);if(o.onDone)o.onDone();}});
  el.addEventListener('keydown',function(e){var b=e.target.closest('.pb-time__opt');if(!b)return;var col=b.parentNode,opts=[].slice.call(col.querySelectorAll('.pb-time__opt:not(:disabled)')),i=opts.indexOf(b),k=e.key;
    if(k==='ArrowDown'||k==='ArrowUp'){e.preventDefault();var n=opts[Math.max(0,Math.min(opts.length-1,i+(k==='ArrowDown'?1:-1)))];b.tabIndex=-1;n.tabIndex=0;n.focus();n.scrollIntoView({block:'nearest'});}
    else if(k==='ArrowRight'||k==='ArrowLeft'){e.preventDefault();var cols=[].slice.call(el.querySelectorAll('.pb-time__col')),c=cols[cols.indexOf(col)+(k==='ArrowRight'?1:-1)];if(c)(c.querySelector('[tabindex="0"]')||c.querySelector('.pb-time__opt:not(:disabled)')).focus();}
    else if(k==='Home'||k==='End'){e.preventDefault();(k==='Home'?opts[0]:opts[opts.length-1]).focus();}});
  el.pbSet=function(v){val=pbTParse(v);render();};
  el.pbFocus=function(){var x=el.querySelector('[data-col="h"] [tabindex="0"]');if(x)x.focus();};
  render();return el;}
function pbTimeField(field){
  var inp=field.querySelector('input'),btn=field.querySelector('[data-clock]'),h12=field.dataset.hour12!=null;
  var clk=pbClock({value:inp.value,hour12:h12,step:+(field.dataset.step||5),min:field.dataset.min,max:field.dataset.max,
    onChange:function(v){inp.value=v;inp.dispatchEvent(new Event('change',{bubbles:true}));},onDone:function(){clk.hidePopover();btn.focus();}});
  clk.setAttribute('popover','');clk.addEventListener('toggle',function(e){if(e.newState==='closed'&&(document.activeElement===document.body||clk.contains(document.activeElement)))btn.focus();});
  (field.closest('label,.pb-field')||field).after(clk);
  function place(){pbPlace(field,clk,{gap:6});}
  function track(){if(clk.matches(':popover-open'))place();}pbOnDoc('scroll',field,track);pbOnDoc('resize',field,track);
  function open(){clk.pbSet(inp.value);clk.showPopover();place();clk.pbSet(inp.value);clk.pbFocus();}
  btn.setAttribute('aria-haspopup','dialog');btn.addEventListener('click',function(){clk.matches(':popover-open')?clk.hidePopover():open();});
  inp.addEventListener('keydown',function(e){if(e.altKey&&e.key==='ArrowDown'){e.preventDefault();open();}});
  inp.addEventListener('change',function(){var t=pbTParse(inp.value),f=inp.closest('.pb-field');if(inp.value&&t==null)pbFieldError(inp,pbStrings.timeInvalid);else{pbFieldError(inp,null);if(t!=null)inp.value=pbTFmt(t,h12);}});
  return clk;}
/* pbConfirm(opts) → Promise<boolean>. pbToast(opts) → toast element with .update(opts) and .close(). pbInbox(el, opts) wires a bell + inbox.
   body is text (escaped); bodyHTML is raw markup you trust; a Node passed as body is appended as is. */
function pbBody(o,tag,cls){var id=pbId('pb-body');if(o.body!=null&&typeof o.body==='object'&&o.body.nodeType)return {id:id,html:'<div class="'+cls+'" id="'+id+'"></div>',node:o.body};
  if(o.bodyHTML!=null)return {id:id,html:'<'+tag+' class="'+cls+'" id="'+id+'">'+o.bodyHTML+'</'+tag+'>'};
  if(o.body!=null&&o.body!=='')return {id:id,html:'<'+tag+' class="'+cls+'" id="'+id+'">'+pbEsc(o.body)+'</'+tag+'>'};return null;}
function pbConfirm(o){o=o||{};return new Promise(function(res){var d=document.createElement('dialog');d.className='pb-dialog pb-dialog--sm';var st=o.danger?'down':(o.status||''),tid=pbId('pb-confirm'),iid=tid+'-input',b=pbBody(o,'p','pb-dialog__text');
  var tt=String(pbStrings.typeToConfirm).split('{text}'),code='<span class="pb-code-inline pb-code-inline--plain">'+pbEsc(o.typeToConfirm)+'</span>';
  d.innerHTML='<form method="dialog"><div class="pb-dialog__head">'+(st?'<span class="pb-dialog__icon" data-status="'+st+'"><span class="pb-icon pb-icon--status-'+(st==='info'?'info':st)+'"></span></span>':'')+'<div><h3 class="pb-dialog__title" id="'+tid+'">'+pbEsc(o.title||pbStrings.areYouSure)+'</h3></div></div>'+
   '<div class="pb-dialog__body">'+(b?b.html:'')+(o.typeToConfirm?'<div class="pb-field"><label class="pb-field__label" for="'+iid+'">'+pbEsc(tt[0])+code+pbEsc(tt.slice(1).join(''))+'</label><span class="pb-input"><input id="'+iid+'" autocomplete="off" spellcheck="false"></span></div>':'')+'</div>'+
   '<div class="pb-dialog__foot"><button class="pb-btn pb-btn--ghost" value="cancel">'+pbEsc(o.cancel||pbStrings.cancel)+'</button><button class="pb-btn '+(o.danger?'pb-btn--danger':'pb-btn--primary')+'" value="ok"'+(o.typeToConfirm?' disabled':'')+'>'+pbEsc(o.confirm||pbStrings.confirm)+'</button></div></form>',pbStyled(d);
  d.setAttribute('aria-labelledby',tid);if(b){d.setAttribute('aria-describedby',b.id);if(b.node)d.querySelector('#'+b.id).appendChild(b.node);}
  (o.container||document.body).appendChild(d);var ok=d.querySelector('[value=ok]'),inp=d.querySelector('input');
  if(inp)inp.addEventListener('input',function(){ok.disabled=inp.value!==o.typeToConfirm;});
  pbScrollLock();d.addEventListener('close',function(){res(d.returnValue==='ok');d.remove();});d.showModal();(inp||d.querySelector('[value=cancel]')).focus();});}
/* pbToast(opts) → the toast element, with .update(opts) and .close(). opts: title; body (text) | bodyHTML (trusted markup) | a Node; status ok|warn|down|info|busy
   or variant success|warning|error|info; action {label, onClick(toast), close} and/or actions [...]; timeout in ms (0 keeps it); ink; container; max.
   At most max (default 3) show at once; later ones wait, hidden, in order, and show as others close. Errors (status down, variant error) and busy toasts
   stay until dismissed or updated; others leave after 5 s, paused while hovered or focused. Each toast, and each status change, is announced through
   pbAnnounce (errors assertively): the toast stack is a labelled region, not a live region, so nothing is read twice or lost on the first toast. */
var PB_VARIANT={error:'down',danger:'down',success:'ok',warning:'warn',info:'info'};
function pbToastNext(box){var max=box.__pbMax||3,vis=box.querySelectorAll(':scope > .pb-toast:not([hidden]):not([data-leaving])').length;
  [].slice.call(box.querySelectorAll(':scope > .pb-toast[data-queued]')).forEach(function(t){if(vis<max){vis++;t.__pbShow();}});}
function pbToast(o){o=o||{};var box=pbToastRegion(o.container||document.body),t=document.createElement('div'),spoken=null;t.className='pb-toast';if(o.max)box.__pbMax=o.max;
  function norm(p){if(p.variant&&!p.status)p.status=PB_VARIANT[p.variant]||p.variant;if(p.action&&!p.actions)p.actions=[p.action];return p;}
  function close(){if(!t.isConnected||t.hasAttribute('data-leaving'))return;if(t.hasAttribute('data-queued')){t.remove();return;}pbFocusNear(t);t.setAttribute('data-leaving','');
    setTimeout(function(){t.remove();pbToastNext(box);},matchMedia('(prefers-reduced-motion: reduce)').matches?0:140);}
  function say(){if(t.hidden)return;var st=o.status||'info';if(spoken===st)return;spoken=st;var bd=t.querySelector('.pb-toast__body');
    pbAnnounce([o.title,bd&&bd.textContent].filter(function(x){return x&&String(x).trim();}).join('. '),{assertive:st==='down'});}
  function draw(p){p=norm(p||{});if('body' in p&&!('bodyHTML' in p))delete o.bodyHTML;if('bodyHTML' in p&&!('body' in p))delete o.body;if('status' in p)delete o.variant;Object.assign(o,p);
    var st=o.status||'info',ic={ok:'status-ok',warn:'status-warn',down:'status-down',info:'status-info',busy:'refresh'}[st]||'status-info',b=pbBody(o,'p','pb-toast__body'),
      act=o.actions&&o.actions.length,ms=st==='busy'?0:o.timeout!=null?(act&&o.timeout?Math.max(o.timeout,10000):o.timeout):st==='down'?0:act?10000:5000;
    t.dataset.status=st;t.className='pb-toast'+(o.ink?' pb-toast--ink':'');
    t.innerHTML='<span class="pb-icon pb-icon--'+ic+(st==='busy'?' pb-icon--spin':'')+'" aria-hidden="true"></span><p class="pb-toast__title">'+pbEsc(o.title)+'</p>'+(b?b.html:'')+
      (o.actions&&o.actions.length?'<div class="pb-toast__actions">'+o.actions.map(function(a,i){return '<button type="button" class="pb-btn pb-btn--sm '+(i?'pb-btn--ghost':'')+'" data-i="'+i+'">'+pbEsc(a.label)+'</button>'}).join('')+'</div>':'')+
      '<button type="button" class="pb-btn pb-btn--ghost pb-btn--icon pb-btn--sm" data-x aria-label="'+pbEsc(pbStrings.dismiss)+'"><span class="pb-icon pb-icon--close"></span></button>'+
      (ms?'<span class="pb-toast__timer" data-style="--t:'+ms+'ms"></span>':''),pbStyled(t);
    if(b&&b.node)t.querySelector('#'+b.id).appendChild(b.node);
    var tm=t.querySelector('.pb-toast__timer');if(tm){tm.addEventListener('animationend',close);if(box.hasAttribute('data-focus'))tm.style.animationPlayState='paused';}say();}
  t.addEventListener('click',function(e){var b=e.target.closest('button');if(!b||!t.contains(b)||b.closest('.pb-toast')!==t)return;if(b.hasAttribute('data-x'))return close();if(b.dataset.i==null)return;var a=o.actions[+b.dataset.i];if(a&&a.onClick)a.onClick(t);if(!a||a.close!==false)close();});
  t.addEventListener('keydown',function(e){if(e.key==='Escape')close();});
  t.__pbShow=function(){t.hidden=false;t.removeAttribute('data-queued');say();};
  var max=box.__pbMax||3;if(box.querySelectorAll(':scope > .pb-toast:not([hidden]):not([data-leaving])').length>=max){t.hidden=true;t.setAttribute('data-queued','');}
  box.appendChild(t);draw(o);t.update=draw;t.close=close;return t;}
/* pbInbox(el, {unread, lazy, onOpen, onRead, onReadAll}): unread is a server count shown until items say otherwise; lazy is a function(panel) that fills the panel on first open
   (may return a Promise), or true to fetch the HTML at data-inbox-src into .pb-inbox__list. onRead(item, wasUnread) and the pb:read event fire for every item opened;
   read-all fires a cancelable pb:readall ({items}); cancel it, or pass onReadAll(items), and the button's default action (a form POST) is prevented. Calling it again on a bound inbox only updates the options. */
function pbInbox(w,opts){if(w.__pbInbox){Object.assign(w.__pbInbox,opts||{});w.pbSync();return w;}var O=w.__pbInbox=Object.assign({},opts||{}),loaded=false;
  var bell=w.querySelector('.pb-bell'),panel=w.querySelector('.pb-inbox'),count=bell.querySelector('.pb-bell__count');
  function sync(){var n=O.unread!=null?Math.max(0,+O.unread):panel.querySelectorAll('.pb-notif[data-unread]').length;if(count){count.textContent=n||'';n?count.removeAttribute('data-zero'):count.setAttribute('data-zero','');}bell.setAttribute('aria-label',pbStrings.notifications+(n?', '+pbStrings.unread.replace('{n}',n):''));
    var e=panel.querySelector('.pb-inbox__empty');if(e)e.hidden=!!panel.querySelector('.pb-notif');}
  function place(){pbPlace(bell,panel,{align:'end'});}
  function load(){var src=w.getAttribute('data-inbox-src')||panel.getAttribute('data-inbox-src');if(typeof O.lazy==='function')return O.lazy(panel);if(!src)return;
    return fetch(src,{credentials:'same-origin',headers:{'Accept':'text/html'}}).then(function(r){if(!r.ok)throw new Error('inbox '+r.status);return r.text();}).then(function(h){var l=panel.querySelector('.pb-inbox__list')||panel;l.innerHTML=h;pbStyled(l);});}
  function opened(){if(O.onOpen)O.onOpen(panel);if(O.lazy&&!loaded){loaded=true;panel.setAttribute('aria-busy','true');Promise.resolve(load()).then(function(){panel.removeAttribute('aria-busy');pbInit(panel);sync();if(panel.matches(':popover-open'))place();},function(){panel.removeAttribute('aria-busy');loaded=false;});}}
  /* The bell toggles the panel. With popovertarget the browser does it and we only follow the toggle; without it, a pointerdown that light-dismissed the panel must not reopen it on click. */
  if(panel.hasAttribute('popover')){var native=!!panel.id&&bell.getAttribute('popovertarget')===panel.id,was=false;
    panel.addEventListener('toggle',function(e){if(e.newState==='open'){place();(panel.querySelector('.pb-notif')||panel).focus();opened();}});
    if(!native){bell.addEventListener('pointerdown',function(){was=panel.matches(':popover-open');});
      bell.addEventListener('click',function(){var open=panel.matches(':popover-open'),skip=was;was=false;if(open)panel.hidePopover();else if(!skip)panel.showPopover();});}
    pbOnDoc('scroll',w,function(){if(panel.matches(':popover-open'))place();});}
  panel.addEventListener('click',function(e){var ra=e.target.closest('[data-readall]');
    if(ra){var items=[].slice.call(panel.querySelectorAll('.pb-notif[data-unread]')),ev=new CustomEvent('pb:readall',{bubbles:true,cancelable:true,detail:{items:items}});
      if(!w.dispatchEvent(ev)||O.onReadAll)e.preventDefault();items.forEach(function(x){x.removeAttribute('data-unread')});if(O.unread!=null)O.unread=0;if(O.onReadAll)O.onReadAll(items);sync();return;}
    var n=e.target.closest('.pb-notif');if(!n)return;var was=n.hasAttribute('data-unread');n.removeAttribute('data-unread');if(was&&O.unread!=null)O.unread=Math.max(0,O.unread-1);
    w.dispatchEvent(new CustomEvent('pb:read',{bubbles:true,detail:{item:n,wasUnread:was}}));if(O.onRead)O.onRead(n,was);sync();});
  panel.addEventListener('keydown',function(e){var n=e.target.closest('.pb-notif');if(!n)return;if(e.key==='Enter'){n.click();}else if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();var s=e.key==='ArrowDown'?n.nextElementSibling:n.previousElementSibling;if(s)s.focus();}});
  w.pbSync=sync;w.pbUnread=function(n){O.unread=n;sync();};if(!panel.hasAttribute('popover'))opened();
  sync();return w;}
/* Every <dialog>: named by its .pb-dialog__title (aria-labelledby) and described by its .pb-dialog__sub, or by the body's first paragraph when
   the body holds no form controls, unless it already has a name or description. While any modal dialog is open the page behind does not
   scroll (the scroll bar's width is kept as padding, so nothing shifts). */
function pbDialog(d){var t=d.querySelector('.pb-dialog__title');if(t&&!d.hasAttribute('aria-labelledby')&&!d.hasAttribute('aria-label')){if(!t.id)t.id=pbId('pb-dlg-title');d.setAttribute('aria-labelledby',t.id);}
  if(!d.hasAttribute('aria-describedby')){var sub=d.querySelector('.pb-dialog__sub'),body=d.querySelector('.pb-dialog__body'),p=body&&body.firstElementChild;
    var x=sub||(p&&p.tagName==='P'&&!body.querySelector('input,select,textarea')?p:null);if(x){if(!x.id)x.id=pbId('pb-dlg-desc');d.setAttribute('aria-describedby',x.id);}}
  pbScrollLock();}
var pbLockOn=false;
function pbScrollLock(){if(pbLockOn)return;pbLockOn=true;var h=document.documentElement,locked=false,pr='';
  function up(){var m=false;try{m=!!document.querySelector('dialog:modal');}catch(e){}if(m===locked)return;locked=m;
    if(m){pr=h.style.paddingRight;var w=innerWidth-h.clientWidth;h.style.overflow='hidden';if(w>0)h.style.paddingRight=w+'px';h.setAttribute('data-pb-modal','');}
    else{h.style.overflow='';h.style.paddingRight=pr;h.removeAttribute('data-pb-modal');}}
  new MutationObserver(up).observe(document.body,{attributes:true,attributeFilter:['open'],subtree:true});document.addEventListener('close',up,true);up();}
/* pbPlayer(figure): builds controls for the <video> or <audio> inside a figure.pb-player. */
function pbTime(s){if(!isFinite(s))s=0;s=Math.floor(s);var h=Math.floor(s/3600),m=Math.floor(s%3600/60),x=String(s%60).padStart(2,'0');return h?h+':'+String(m).padStart(2,'0')+':'+x:m+':'+x;}
function pbPlayer(fig){
  if(fig.__pbPlayer)return fig;fig.__pbPlayer=true;
  var v=fig.querySelector('video,audio'),isA=v.tagName==='AUDIO',dd=fig.dataset.duration?(/:/.test(fig.dataset.duration)?fig.dataset.duration:pbTime(+fig.dataset.duration)):'--:--',I=function(n){return '<span class="pb-icon pb-icon--'+n+'"></span>'};v.controls=false;v.removeAttribute('controls');
  if(!isA){var st=document.createElement('div');st.className='pb-player__stage';v.before(st);st.appendChild(v);st.insertAdjacentHTML('beforeend','<button type="button" class="pb-player__big" aria-label="'+pbEsc(pbStrings.play)+'">'+I('play')+'</button><span class="pb-player__spinner" aria-hidden="true"></span>');}
  var bar=document.createElement('div');bar.className='pb-player__bar';
  bar.innerHTML='<div class="pb-player__seek"><input type="range" class="pb-player__range" min="0" max="1000" step="1" value="0" aria-label="'+pbEsc(pbStrings.seek)+'"><span class="pb-player__tip" hidden></span></div>'+
   '<div class="pb-player__row"><button type="button" class="pb-player__btn" data-play aria-label="'+pbEsc(pbStrings.play)+'">'+I('play')+'</button>'+
   '<button type="button" class="pb-player__btn" data-back aria-label="'+pbEsc(pbStrings.back10)+'" title="'+pbEsc(pbStrings.back10)+' (J)">'+I('skip-back')+'</button><button type="button" class="pb-player__btn" data-fwd aria-label="'+pbEsc(pbStrings.fwd10)+'" title="'+pbEsc(pbStrings.fwd10)+' (L)">'+I('skip-forward')+'</button>'+
   '<span class="pb-player__time" aria-live="off"><b data-cur>0:00</b> / <span data-dur>'+pbEsc(dd)+'</span></span><span class="pb-player__spacer"></span>'+
   '<span class="pb-player__vol"><button type="button" class="pb-player__btn" data-mute aria-label="'+pbEsc(pbStrings.mute)+'" title="'+pbEsc(pbStrings.mute)+' (M)">'+I('volume')+'</button><input type="range" class="pb-player__range pb-player__volrange" min="0" max="100" value="100" aria-label="'+pbEsc(pbStrings.volume)+'"></span>'+
   '<button type="button" class="pb-player__btn pb-player__speed" data-speed aria-haspopup="menu" aria-label="'+pbEsc(pbStrings.speed)+'">1×</button>'+
   (isA?'':'<button type="button" class="pb-player__btn" data-cc aria-label="'+pbEsc(pbStrings.captions)+'" aria-pressed="false" title="'+pbEsc(pbStrings.captions)+' (C)" hidden>'+I('captions')+'</button><button type="button" class="pb-player__btn" data-pip aria-label="'+pbEsc(pbStrings.pip)+'" hidden>'+I('pip')+'</button><button type="button" class="pb-player__btn" data-fs aria-label="'+pbEsc(pbStrings.fullscreen)+'" title="'+pbEsc(pbStrings.fullscreen)+' (F)" hidden>'+I('fullscreen')+'</button>')+'</div>';
  fig.appendChild(bar);if(!fig.hasAttribute('tabindex'))fig.tabIndex=0;fig.setAttribute('role','region');if(!fig.getAttribute('aria-label'))fig.setAttribute('aria-label',isA?pbStrings.audioPlayer:pbStrings.videoPlayer);
  var q=function(s){return fig.querySelector(s)},seek=q('.pb-player__seek input'),tip=q('.pb-player__tip'),vol=q('.pb-player__volrange'),bPlay=q('[data-play]'),bMute=q('[data-mute]'),bSpeed=q('[data-speed]'),bCC=q('[data-cc]'),bPip=q('[data-pip]'),bFs=q('[data-fs]'),drag=false,idle;
  var RATES=[0.5,0.75,1,1.25,1.5,2],menu=document.createElement('div');menu.className='pb-menu';menu.setAttribute('popover','');menu.setAttribute('role','menu');menu.setAttribute('aria-label',pbStrings.speed);
  menu.innerHTML=RATES.map(function(r){return '<button type="button" class="pb-menu__item" role="menuitemradio" data-rate="'+r+'" aria-checked="'+(r===1)+'">'+(r===1?pbEsc(pbStrings.speedNormal):r+'×')+'</button>'}).join('');fig.appendChild(menu);
  function toggle(){if(v.paused||v.ended){var p=v.play();if(p&&p.catch)p.catch(function(){});}else v.pause();}
  function jump(d){v.currentTime=Math.max(0,Math.min((v.duration||0),v.currentTime+d));}
  function setVol(x){v.volume=Math.max(0,Math.min(1,x));v.muted=v.volume===0;}
  function sync(){var d=v.duration||0,c=v.currentTime||0,pct=d?c/d*100:0;q('[data-cur]').textContent=pbTime(c);q('[data-dur]').textContent=d&&isFinite(d)?pbTime(d):dd;
    if(!drag)seek.value=d?Math.round(c/d*1000):0;seek.style.setProperty('--played',(drag?seek.value/10:pct)+'%');seek.setAttribute('aria-valuetext',pbT('timeOf',{a:pbTime(c),b:pbTime(d)}));
    var b=0;for(var i=0;i<v.buffered.length;i++)if(v.buffered.start(i)<=c+0.5)b=Math.max(b,v.buffered.end(i));seek.style.setProperty('--buffered',(d?b/d*100:0)+'%');}
  function state(){var p=!v.paused&&!v.ended;p?fig.setAttribute('data-playing',''):fig.removeAttribute('data-playing');bPlay.innerHTML=I(p?'pause':'play');bPlay.setAttribute('aria-label',p?pbStrings.pause:pbStrings.play);bPlay.title=(p?pbStrings.pause:pbStrings.play)+' (K)';poke();}
  function vstate(){var m=v.muted||v.volume===0;bMute.innerHTML=I(m?'volume-off':'volume');bMute.setAttribute('aria-label',m?pbStrings.unmute:pbStrings.mute);vol.value=m?0:Math.round(v.volume*100);vol.style.setProperty('--played',vol.value+'%');}
  function rstate(){bSpeed.textContent=(v.playbackRate===1?'1':v.playbackRate)+'×';menu.querySelectorAll('[data-rate]').forEach(function(b){b.setAttribute('aria-checked',+b.dataset.rate===v.playbackRate)});}
  function poke(){fig.removeAttribute('data-idle');clearTimeout(idle);idle=setTimeout(function(){if(!fig.contains(document.activeElement)||document.activeElement===fig)fig.setAttribute('data-idle','');},2500);}
  ['timeupdate','durationchange','progress','loadedmetadata','seeked'].forEach(function(e){v.addEventListener(e,sync)});
  ['play','pause','ended'].forEach(function(e){v.addEventListener(e,state)});
  v.addEventListener('play',function(){fig.setAttribute('data-started','')});
  v.addEventListener('waiting',function(){fig.setAttribute('data-waiting','')});['playing','canplay','pause'].forEach(function(e){v.addEventListener(e,function(){fig.removeAttribute('data-waiting')})});
  v.addEventListener('volumechange',vstate);v.addEventListener('ratechange',rstate);
  if(!isA){v.addEventListener('click',toggle);v.addEventListener('dblclick',function(){bFs.hidden||bFs.click();});q('.pb-player__big').addEventListener('click',toggle);}
  bPlay.addEventListener('click',toggle);q('[data-back]').addEventListener('click',function(){jump(-10)});q('[data-fwd]').addEventListener('click',function(){jump(10)});
  seek.addEventListener('input',function(){drag=true;var d=v.duration||0;v.currentTime=seek.value/1000*d;seek.style.setProperty('--played',seek.value/10+'%');q('[data-cur]').textContent=pbTime(v.currentTime);});
  seek.addEventListener('change',function(){drag=false;});
  seek.parentNode.addEventListener('pointermove',function(e){var r=seek.getBoundingClientRect(),x=Math.max(0,Math.min(1,(e.clientX-r.left)/r.width));tip.hidden=!v.duration;tip.textContent=pbTime(x*(v.duration||0));tip.style.left=(e.clientX-seek.parentNode.getBoundingClientRect().left)+'px';});
  seek.parentNode.addEventListener('pointerleave',function(){tip.hidden=true;});
  bMute.addEventListener('click',function(){if(v.muted||v.volume===0){v.muted=false;if(v.volume===0)v.volume=0.6;}else v.muted=true;});
  vol.addEventListener('input',function(){setVol(vol.value/100);});
  bSpeed.addEventListener('click',function(){if(menu.matches(':popover-open'))return menu.hidePopover();menu.showPopover();var r=bSpeed.getBoundingClientRect();menu.style.left=Math.max(8,Math.min(r.right-menu.offsetWidth,innerWidth-menu.offsetWidth-8))+'px';menu.style.top=Math.max(8,r.top-menu.offsetHeight-6)+'px';(menu.querySelector('[aria-checked="true"]')||menu.firstChild).focus();});
  menu.addEventListener('click',function(e){var b=e.target.closest('[data-rate]');if(b){v.playbackRate=+b.dataset.rate;menu.hidePopover();bSpeed.focus();}});
  pbListKeys(menu,{selector:'[data-rate]'});
  if(bCC){var tracks=function(){return [].filter.call(v.textTracks,function(t){return t.kind==='captions'||t.kind==='subtitles'})};
    function ccSync(){var t=tracks();bCC.hidden=!t.length;bCC.setAttribute('aria-pressed',t.some(function(x){return x.mode==='showing'}));}
    v.textTracks.addEventListener('addtrack',ccSync);v.textTracks.addEventListener('change',ccSync);ccSync();
    bCC.addEventListener('click',function(){var on=bCC.getAttribute('aria-pressed')!=='true';tracks().forEach(function(t,i){t.mode=on&&i===0?'showing':'hidden'});ccSync();});
    if(document.pictureInPictureEnabled&&!v.disablePictureInPicture){bPip.hidden=false;bPip.addEventListener('click',function(){(document.pictureInPictureElement?document.exitPictureInPicture():v.requestPictureInPicture()).catch(function(){});});}
    if(fig.requestFullscreen&&document.fullscreenEnabled!==false){bFs.hidden=false;bFs.addEventListener('click',function(){(document.fullscreenElement?document.exitFullscreen():fig.requestFullscreen()).catch(function(){bFs.hidden=true;});});
      pbOnDoc('fullscreenchange',fig,function(){var f=document.fullscreenElement===fig;bFs.innerHTML=I(f?'fullscreen-exit':'fullscreen');bFs.setAttribute('aria-label',f?pbStrings.exitFullscreen:pbStrings.fullscreen);});}}
  fig.addEventListener('pointermove',poke);fig.addEventListener('focusin',poke);
  fig.addEventListener('keydown',function(e){var t=e.target,inRange=t.type==='range',onBtn=t.tagName==='BUTTON',k=e.key;if(e.ctrlKey||e.metaKey||e.altKey||menu.contains(t))return;
    var done=true;
    if((k===' '&&!onBtn&&!inRange)||k==='k'||k==='K')toggle();else if(k==='j'||k==='J')jump(-10);else if(k==='l'||k==='L')jump(10);
    else if((k==='ArrowLeft'||k==='ArrowRight')&&!inRange)jump(k==='ArrowLeft'?-5:5);else if((k==='ArrowUp'||k==='ArrowDown')&&!inRange)setVol(v.volume+(k==='ArrowUp'?0.1:-0.1));
    else if(k==='m'||k==='M')bMute.click();else if((k==='f'||k==='F')&&bFs&&!bFs.hidden)bFs.click();else if((k==='c'||k==='C')&&bCC&&!bCC.hidden)bCC.click();
    else if(/^[0-9]$/.test(k)&&!inRange)v.currentTime=(v.duration||0)*(+k)/10;
    else if(k==='>'||k==='<'){var i=RATES.indexOf(v.playbackRate);v.playbackRate=RATES[Math.max(0,Math.min(RATES.length-1,(i<0?2:i)+(k==='>'?1:-1)))];}
    else done=false;if(done){e.preventDefault();poke();}});
  sync();state();vstate();rstate();return fig;}
/* pbQR(text) → {size, dark(r,c)}: QR Code, byte mode, error correction M, versions 1–10 (up to 213 bytes). pbQRSvg(text) → SVG markup. */
function pbQR(text){
  var data=[].slice.call(new TextEncoder().encode(text));
  var T=[null,[10,1,16,0,0],[16,1,28,0,0],[26,1,44,0,0],[18,2,32,0,0],[24,2,43,0,0],[16,4,27,0,0],[18,4,31,0,0],[22,2,38,2,39],[22,3,36,2,37],[26,4,43,1,44]];
  var AL=[null,[],[6,18],[6,22],[6,26],[6,30],[6,34],[6,22,38],[6,24,42],[6,26,46],[6,28,50]];
  var v=1,cap;for(;v<=10;v++){var t=T[v];cap=t[1]*t[2]+t[3]*t[4];if(4+(v<10?8:16)+data.length*8<=cap*8)break;}
  if(v>10)throw new Error('pbQR: text too long');
  var t=T[v],bits=[];function put(x,n){for(var i=n-1;i>=0;i--)bits.push((x>>>i)&1);}
  put(4,4);put(data.length,v<10?8:16);data.forEach(function(b){put(b,8)});
  for(var i=0;i<4&&bits.length<cap*8;i++)bits.push(0);while(bits.length%8)bits.push(0);
  var cw=[];for(i=0;i<bits.length;i+=8){var b=0;for(var j=0;j<8;j++)b=b<<1|bits[i+j];cw.push(b);}
  for(var p=0;cw.length<cap;p++)cw.push(p%2?0x11:0xEC);
  var EXP=[],LOG=[],x=1;for(i=0;i<255;i++){EXP[i]=x;LOG[x]=i;x<<=1;if(x&256)x^=0x11d;}for(i=255;i<512;i++)EXP[i]=EXP[i-255];
  function mul(a,b){return a&&b?EXP[LOG[a]+LOG[b]]:0;}
  var ecn=t[0],gen=[1];for(i=0;i<ecn;i++){var ng=new Array(gen.length+1).fill(0);for(j=0;j<gen.length;j++){ng[j]^=gen[j];ng[j+1]^=mul(gen[j],EXP[i]);}gen=ng;}
  function rs(d){var r=d.concat(new Array(ecn).fill(0));for(var i=0;i<d.length;i++){var c=r[i];if(c)for(var j=0;j<gen.length;j++)r[i+j]^=mul(gen[j],c);}return r.slice(d.length);}
  var blocks=[],ecs=[],k=0;for(i=0;i<t[1]+t[3];i++){var n=i<t[1]?t[2]:t[4];var d=cw.slice(k,k+n);k+=n;blocks.push(d);ecs.push(rs(d));}
  var seq=[],mx=Math.max(t[2],t[4]);for(i=0;i<mx;i++)blocks.forEach(function(b){if(i<b.length)seq.push(b[i])});for(i=0;i<ecn;i++)ecs.forEach(function(e){seq.push(e[i])});
  var N=17+4*v,M=[],F=[];for(i=0;i<N;i++){M.push(new Array(N).fill(0));F.push(new Array(N).fill(false));}
  function set(r,c,d){M[r][c]=d?1:0;F[r][c]=true;}
  function finder(r,c){for(var y=-1;y<=7;y++)for(var x=-1;x<=7;x++){var rr=r+y,cc=c+x;if(rr<0||cc<0||rr>=N||cc>=N)continue;var d=(y>=0&&y<=6&&(x===0||x===6))||(x>=0&&x<=6&&(y===0||y===6))||(y>=2&&y<=4&&x>=2&&x<=4);set(rr,cc,d);}}
  finder(0,0);finder(0,N-7);finder(N-7,0);
  for(i=8;i<N-8;i++){if(!F[6][i])set(6,i,i%2===0);if(!F[i][6])set(i,6,i%2===0);}
  var al=AL[v];var L=al[al.length-1];al.forEach(function(r){al.forEach(function(c){if((r===6&&c===6)||(r===6&&c===L)||(r===L&&c===6))return;for(var y=-2;y<=2;y++)for(var x=-2;x<=2;x++)set(r+y,c+x,Math.max(Math.abs(x),Math.abs(y))!==1);});});
  set(N-8,8,1);
  for(i=0;i<9;i++){if(!F[8][i])F[8][i]=true;if(!F[i][8])F[i][8]=true;}for(i=0;i<8;i++){F[8][N-1-i]=true;F[N-1-i][8]=true;}
  if(v>=7)for(i=0;i<6;i++)for(j=0;j<3;j++){F[i][N-11+j]=true;F[N-11+j][i]=true;}
  var bitsOut=[];seq.forEach(function(b){for(var i=7;i>=0;i--)bitsOut.push((b>>i)&1);});
  var bi=0,up=true;for(var c=N-1;c>0;c-=2){if(c===6)c--;for(var s=0;s<N;s++){var r=up?N-1-s:s;for(var dc=0;dc<2;dc++){var cc=c-dc;if(F[r][cc])continue;M[r][cc]=bi<bitsOut.length?bitsOut[bi]:0;bi++;}}up=!up;}
  var MASK=[function(r,c){return (r+c)%2===0},function(r){return r%2===0},function(r,c){return c%3===0},function(r,c){return (r+c)%3===0},function(r,c){return (Math.floor(r/2)+Math.floor(c/3))%2===0},function(r,c){return r*c%2+r*c%3===0},function(r,c){return (r*c%2+r*c%3)%2===0},function(r,c){return ((r+c)%2+r*c%3)%2===0}];
  function bch(val,poly,bitsLen){var d=val<<(bitsLen);var pl=poly.toString(2).length;while(d.toString(2).length>=pl)d^=poly<<(d.toString(2).length-pl);return (val<<bitsLen)|d;}
  function build(m){var G=M.map(function(row){return row.slice()});
    for(var r=0;r<N;r++)for(var c=0;c<N;c++)if(!F[r][c]&&MASK[m](r,c))G[r][c]^=1;
    var f=bch((0<<3)|m,0x537,10)^0x5412;
    for(var i=0;i<15;i++){var bit=(f>>i)&1;
      if(i<6)G[i][8]=bit;else if(i===6)G[7][8]=bit;else if(i===7)G[8][8]=bit;else if(i===8)G[8][7]=bit;else G[8][14-i]=bit;
      if(i<8)G[8][N-1-i]=bit;else G[N-15+i][8]=bit;}
    G[N-8][8]=1;
    if(v>=7){var vi=bch(v,0x1f25,12);for(var i2=0;i2<18;i2++){var b=(vi>>i2)&1,a=Math.floor(i2/3),q=i2%3+N-11;G[a][q]=b;G[q][a]=b;}}
    return G;}
  function penalty(G){var p=0,r,c,i;
    for(r=0;r<N;r++){for(var dir=0;dir<2;dir++){var run=1;for(c=1;c<N;c++){var a=dir?G[c][r]:G[r][c],b=dir?G[c-1][r]:G[r][c-1];if(a===b){run++;if(run===5)p+=3;else if(run>5)p++;}else run=1;}}}
    for(r=0;r<N-1;r++)for(c=0;c<N-1;c++){var s=G[r][c]+G[r+1][c]+G[r][c+1]+G[r+1][c+1];if(s===0||s===4)p+=3;}
    var pat1=[1,0,1,1,1,0,1,0,0,0,0],pat2=[0,0,0,0,1,0,1,1,1,0,1];
    for(r=0;r<N;r++)for(c=0;c<=N-11;c++){var m1=true,m2=true,m3=true,m4=true;for(i=0;i<11;i++){if(G[r][c+i]!==pat1[i])m1=false;if(G[r][c+i]!==pat2[i])m2=false;if(G[c+i][r]!==pat1[i])m3=false;if(G[c+i][r]!==pat2[i])m4=false;}p+=40*(m1+m2+m3+m4);}
    var dark=0;for(r=0;r<N;r++)for(c=0;c<N;c++)dark+=G[r][c];p+=Math.floor(Math.abs(dark*100/(N*N)-50)/5)*10;return p;}
  var best=null,bp=1e9;for(var m=0;m<8;m++){var G=build(m),pp=penalty(G);if(pp<bp){bp=pp;best=G;}}
  return {size:N,version:v,dark:function(r,c){return !!best[r][c];}};}
function pbQRSvg(text,quiet){var q=pbQR(text),z=quiet==null?0:quiet,n=q.size+2*z,d='';
  for(var r=0;r<q.size;r++)for(var c=0;c<q.size;c++)if(q.dark(r,c))d+='M'+(c+z)+' '+(r+z)+'h1v1h-1z';
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+n+' '+n+'" shape-rendering="crispEdges" role="img" aria-label="'+pbEsc(pbStrings.qr)+'"><path fill="#17150f" d="'+d+'"/></svg>';}
function pbQRCode(el){var t=el.dataset.qr,box=el.querySelector('.pb-qr__code');try{box.innerHTML=pbQRSvg(t);box.firstChild.setAttribute('aria-label',pbT('qrFor',{text:t}));}catch(e){box.textContent=pbStrings.qrTooLong;}}
/* Patchbay app-level behaviors: theme, shell, popover placement, tree, command palette, context menu, lightbox, avatars, pager, validation, relative time, truncation, QR, splitter. */
function pbTheme(v,target){target=target||document.documentElement;var dark=v==='dark'||(v==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);target.dataset.theme=dark?'dark':'light';target.dataset.themeChoice=v;
  if(target===document.documentElement)try{localStorage.setItem('pb-theme',v)}catch(e){}}
function pbThemeSwitch(sw){var scope=sw.closest('[data-theme-scope]')||document.documentElement,saved=null;
  if(scope===document.documentElement)try{saved=localStorage.getItem('pb-theme')}catch(e){}
  var inh=scope!==document.documentElement&&scope.parentElement?(scope.parentElement.closest('[data-theme]')||{dataset:{}}).dataset.theme:null,cur=saved||scope.dataset.themeChoice||inh||'system';sw.querySelectorAll('input').forEach(function(i){i.checked=i.value===cur;i.addEventListener('change',function(){if(i.checked)pbTheme(i.value,scope);});});
  pbTheme(cur,scope);matchMedia('(prefers-color-scheme: dark)').addEventListener('change',function(){if(scope.dataset.themeChoice==='system')pbTheme('system',scope);});}
/* App shell. At phone width the nav is a modal drawer: opening it moves focus to the first nav item, makes the rest of the shell inert (the Menu
   button stays live so it can close it), and shows a scrim; Esc, the scrim, an outside click or Menu close it and focus returns to Menu.
   Widening the window past the phone layout closes it, so nothing stays inert. */
function pbShell(sh){var b=sh.querySelector('[data-nav-toggle]'),nav=sh.querySelector('.pb-shell__nav'),scrim=null,fenced=[];
  function modal(){return !!(b&&nav&&b.getClientRects().length);}
  function fence(on){fenced.forEach(function(x){x.inert=false;});fenced=[];if(!on)return;var keep=[nav,scrim,b];
    (function walk(p){[].forEach.call(p.children,function(c){if(keep.indexOf(c)>=0)return;if(keep.some(function(k){return k&&c.contains(k);})){walk(c);return;}
      if(c.inert||c.matches('script,style,template,[aria-live],[data-pb-live],.pb-toasts'))return;c.inert=true;fenced.push(c);});})(sh);}
  function set(o,back){o=!!o;var was=sh.hasAttribute('data-nav-open'),m=o&&modal();sh.toggleAttribute('data-nav-open',o);if(b)b.setAttribute('aria-expanded',o);fence(m);
    if(m&&!was){var f=nav.querySelector('.pb-nav__item,a[href],button:not([disabled])');if(f)f.focus();}
    if(!o&&was&&back&&b&&modal())b.focus();}
  if(nav){scrim=document.createElement('div');scrim.className='pb-shell__scrim';scrim.setAttribute('aria-hidden','true');nav.after(scrim);scrim.addEventListener('click',function(){set(false,true);});}
  if(b)b.addEventListener('click',function(){set(!sh.hasAttribute('data-nav-open'),true);});
  sh.addEventListener('keydown',function(e){if(e.key==='Escape'&&sh.hasAttribute('data-nav-open')){e.preventDefault();set(false,true);}});
  pbOnDoc('click',sh,function(e){if(sh.hasAttribute('data-nav-open')&&nav&&!nav.contains(e.target)&&!(b&&b.contains(e.target))&&e.target!==scrim)set(false);});
  pbOnDoc('resize',sh,function(){if(sh.hasAttribute('data-nav-open')&&!modal())set(false);});
  sh.querySelectorAll('.pb-nav__item[aria-expanded]').forEach(function(t){var sub=t.nextElementSibling;t.addEventListener('click',function(){var o=t.getAttribute('aria-expanded')!=='true';t.setAttribute('aria-expanded',o);if(sub)sub.hidden=!o;});});}
function pbPopover(t){var p=document.getElementById(t.getAttribute('popovertarget'));if(!p||p.__pbPlaced)return;p.__pbPlaced=true;
  p.addEventListener('toggle',function(e){if(e.newState==='open'){pbPlace(t,p,{align:p.dataset.align||t.dataset.align});var f=p.querySelector('[autofocus],.pb-menu__item');if(f&&p.classList.contains('pb-menu'))f.focus();}});}
/* Keyboard for [popover][role=menu]: first item focused on open, ↑/↓ cycle, Home/End, type a letter to jump (pbListKeys). */
function pbMenuKeys(m){if(m.__pbKeys)return;pbListKeys(m,{selector:'[role^=menuitem],.pb-menu__item',typeahead:true});
  m.addEventListener('toggle',function(e){if(e.newState==='open'){var l=m.__pbKeys.items(),f=m.querySelector('[autofocus]')||l[0];if(f)setTimeout(function(){f.focus();});}});}
function pbHovercard(t){var p=document.getElementById(t.dataset.hovercard),tm;if(!p)return;p.setAttribute('popover','manual');
    function open(){clearTimeout(tm);tm=setTimeout(function(){if(!p.matches(':popover-open')){p.showPopover();pbPlace(t,p);}},300);}
    function close(){clearTimeout(tm);tm=setTimeout(function(){if(p.matches(':popover-open'))p.hidePopover();},200);}
    t.addEventListener('mouseenter',open);t.addEventListener('mouseleave',close);t.addEventListener('focus',open);t.addEventListener('blur',close);
    p.addEventListener('mouseenter',function(){clearTimeout(tm)});p.addEventListener('mouseleave',close);t.addEventListener('keydown',function(e){if(e.key==='Escape')p.hidePopover();});}
function pbPopovers(root){pbInit(root||document,{only:['popover','hovercard']});}
function pbTree(tree){var items=function(){return [].filter.call(tree.querySelectorAll('[role=treeitem]'),function(i){var p=i.parentElement.closest('[role=treeitem]');while(p){if(p.getAttribute('aria-expanded')==='false')return false;p=p.parentElement.closest('[role=treeitem]');}return true;});};
  var all=tree.querySelectorAll('[role=treeitem]');all.forEach(function(i){i.tabIndex=-1;});var first=tree.querySelector('[role=treeitem][aria-selected=true]')||all[0];if(first)first.tabIndex=0;
  function focus(i){all.forEach(function(x){x.tabIndex=-1});i.tabIndex=0;i.focus();}
  function toggle(i,o){if(!i.hasAttribute('aria-expanded'))return;o=o==null?i.getAttribute('aria-expanded')!=='true':o;i.setAttribute('aria-expanded',o);if(o)pbEmit(tree,'pb:expand',i);}
  function select(i){tree.querySelectorAll('[aria-selected=true]').forEach(function(x){x.setAttribute('aria-selected','false')});i.setAttribute('aria-selected','true');pbEmit(tree,'pb:select',i);}
  tree.addEventListener('click',function(e){var row=e.target.closest('.pb-tree__row');if(!row)return;var i=row.parentElement;if(e.target.closest('.pb-tree__caret'))toggle(i);else{select(i);if(i.hasAttribute('aria-expanded')&&e.detail===2)toggle(i);}focus(i);});
  tree.addEventListener('keydown',function(e){var i=e.target.closest('[role=treeitem]');if(!i)return;var v=items(),k=v.indexOf(i),key=e.key,ex=i.getAttribute('aria-expanded');
    if(key==='ArrowDown'&&v[k+1])focus(v[k+1]);else if(key==='ArrowUp'&&v[k-1])focus(v[k-1]);else if(key==='Home')focus(v[0]);else if(key==='End')focus(v[v.length-1]);
    else if(key==='ArrowRight'){if(ex==='false')toggle(i,true);else if(ex==='true'){var c=i.querySelector('[role=treeitem]');if(c)focus(c);}}
    else if(key==='ArrowLeft'){if(ex==='true')toggle(i,false);else{var p=i.parentElement.closest('[role=treeitem]');if(p)focus(p);}}
    else if(key==='Enter'||key===' ')select(i);else if(key==='*'){[].forEach.call(i.parentElement.children,function(s){toggle(s,true)});}else return;e.preventDefault();});}
/* Command palette: dialog.pb-cmd. Opens on ⌘K / Ctrl+K and from any data-pb-open="#id" button (it resets on pb:show). Items are li.pb-cmd__item in
   the markup, plus sections from a <script type="application/json"> inside the dialog or from data-cmd-src (a URL returning the same JSON,
   fetched on first open): [{label, items:[{label, href | action, keywords, hint, icon}]}] or {sections:[…]}. Running an item closes the
   palette and fires a cancelable pb:command {command, label, href, item}; an item with href is followed unless a listener cancels it. */
function pbCommand(dlg){var inp=dlg.querySelector('input'),list=dlg.querySelector('.pb-cmd__list'),empty=dlg.querySelector('.pb-cmd__empty'),loaded=false,nav=false;
  if(!list.id)list.id=pbId('pb-cmd-list');inp.setAttribute('aria-controls',list.id);if(!inp.getAttribute('role'))inp.setAttribute('role','combobox');inp.setAttribute('aria-autocomplete','list');
  function all(){return [].slice.call(list.querySelectorAll('.pb-cmd__item'));}
  function vis(){return all().filter(function(i){return !i.hidden;});}
  function prep(it){if(it.__pbCmd)return;it.__pbCmd=1;it.dataset.label=it.dataset.label||(it.querySelector('.pb-cmd__label')||it).textContent.trim();it.setAttribute('role','option');it.setAttribute('aria-selected','false');if(!it.id)it.id=pbId('pb-cmd');}
  function safe(h){return !/^\s*[a-z][a-z0-9+.-]*:/i.test(h)||/^\s*https?:/i.test(h);}
  function add(data){var secs=Array.isArray(data)?data:(data&&data.sections)||[],h='';
    secs.forEach(function(s){if(s.label)h+='<li class="pb-cmd__group" role="presentation">'+pbEsc(s.label)+'</li>';
      (s.items||[]).forEach(function(x){if(!x||x.label==null)return;var href=x.href&&safe(x.href)?x.href:'';
        h+='<li class="pb-cmd__item"'+(x.action!=null?' data-cmd="'+pbEsc(x.action)+'"':'')+(href?' data-href="'+pbEsc(href)+'"':'')+(x.keywords?' data-keywords="'+pbEsc([].concat(x.keywords).join(' '))+'"':'')+'>'+
          (x.icon?'<span class="pb-icon pb-icon--'+pbEsc(String(x.icon).replace(/[^\w-]/g,''))+'"></span>':'')+'<span class="pb-cmd__label">'+pbEsc(x.label)+'</span>'+(x.hint?'<span class="pb-cmd__hint">'+pbEsc(x.hint)+'</span>':'')+'</li>';});});
    if(h){list.insertAdjacentHTML('beforeend',h);pbStyled(list);}all().forEach(prep);render();}
  function score(l,q){l=l.toLowerCase();var i=l.indexOf(q);if(i>=0)return 100-i;var j=0;for(var c=0;c<l.length&&j<q.length;c++)if(l[c]===q[j])j++;return j===q.length?10:-1;}
  var keys=pbListKeys(list,{mode:'active',input:inp,items:vis,homeEnd:function(){return nav;},idPrefix:'pb-cmd',onMove:function(it){all().forEach(function(x){x.setAttribute('aria-selected',x===it?'true':'false');});}});
  function render(){var q=inp.value.trim().toLowerCase();all().forEach(function(it){var kw=(it.dataset.keywords||'').toLowerCase(),s=q?score(it.dataset.label,q)+(kw.indexOf(q)>=0?5:0):1;if(q&&s<5&&kw.indexOf(q)>=0)s=5;it.hidden=s<0;
      var lab=it.querySelector('.pb-cmd__label');if(lab)lab.innerHTML=pbMark(it.dataset.label,q&&it.dataset.label.toLowerCase().indexOf(q)>=0?q:'');});
    list.querySelectorAll('.pb-cmd__group').forEach(function(g){var n=g.nextElementSibling,any=false;while(n&&!n.classList.contains('pb-cmd__group')){if(!n.hidden)any=true;n=n.nextElementSibling;}g.hidden=!any;});
    var v=vis();if(empty)empty.hidden=v.length>0;inp.setAttribute('aria-expanded',v.length>0);if(v.length)keys.move(0);else keys.clear();}
  function run(it){var d={command:it.dataset.cmd||it.dataset.label,label:it.dataset.label,href:it.dataset.href||null,item:it};dlg.close();if(pbEmit(dlg,'pb:command',d,true)&&d.href)location.assign(d.href);}
  function load(){var src=dlg.getAttribute('data-cmd-src');if(loaded||!src)return;loaded=true;list.setAttribute('aria-busy','true');
    fetch(src,{credentials:'same-origin',headers:{Accept:'application/json'}}).then(function(r){if(!r.ok)throw new Error('palette '+r.status);return r.json();}).then(add,function(){loaded=false;}).then(function(){list.removeAttribute('aria-busy');});}
  function reset(){inp.value='';nav=false;render();inp.focus();load();}
  inp.addEventListener('input',function(){nav=false;render();});
  inp.addEventListener('keydown',function(e){if(e.key==='ArrowDown'||e.key==='ArrowUp')nav=true;else if(e.key==='Enter'){var v=vis(),i=keys.index();if(v[i]){e.preventDefault();run(v[i]);}}},true);
  list.addEventListener('mousemove',function(e){var it=e.target.closest('.pb-cmd__item');if(!it||it.hasAttribute('data-active'))return;keys.move(vis().indexOf(it));});
  list.addEventListener('click',function(e){var it=e.target.closest('.pb-cmd__item');if(it)run(it);});
  dlg.addEventListener('click',function(e){if(e.target===dlg)dlg.close();});
  dlg.addEventListener('pb:show',reset);
  dlg.pbOpen=function(){if(!dlg.open)dlg.showModal();dlg.dispatchEvent(new CustomEvent('pb:show',{detail:{opener:null}}));};
  dlg.pbAdd=add;
  if(!window.__pbCmdK){window.__pbCmdK=dlg;document.addEventListener('keydown',function(e){var d=window.__pbCmdK;if(!e.defaultPrevented&&(e.metaKey||e.ctrlKey)&&(e.key==='k'||e.key==='K')&&d&&!d.open&&d.isConnected){e.preventDefault();d.pbOpen();}});}
  var js=dlg.querySelector('script[type="application/json"]');all().forEach(prep);if(js){try{add(JSON.parse(js.textContent));}catch(e){console.error('[patchbay] palette JSON',e);}}render();}
/* Context menu: [data-contextmenu=id] opens the menu at the pointer, or under the focused row with the Menu key or Shift+F10. The zone's rows
   (data-rows="selector", default its child li) are one tab stop with ↑/↓, Home/End; the row a menu opened for gets data-ctx-row, and choosing
   an item fires a bubbling pb:command {command, label, item, row} on the zone (command is the item's data-cmd, else its label). Escape, Tab or a choice closes it and focus goes back to that row. One menu can
   serve several zones. */
function pbContext(zone){var m=document.getElementById(zone.dataset.contextmenu);if(!m)return;
  function close(){if(m.matches(':popover-open'))m.hidePopover();}
  function back(){var r=m.__pbRow;(r&&r.isConnected&&r.tabIndex>=-1&&r!==m.__pbZone?r:m.__pbZone).focus();}
  if(!m.__pbCtx){m.__pbCtx=true;m.setAttribute('popover','manual');pbListKeys(m,{selector:'[role^=menuitem],.pb-menu__item',typeahead:true});
    m.addEventListener('toggle',function(e){if(e.newState==='closed'&&m.__pbZone){m.__pbZone.removeAttribute('data-ctx-open');if(m.__pbRow)m.__pbRow.removeAttribute('data-ctx-row');}});
    m.addEventListener('click',function(e){var it=e.target.closest('.pb-menu__item');if(!it)return;var z=m.__pbZone,r=m.__pbRow,lb=it.textContent.trim();m.hidePopover();back();if(z)pbEmit(z,'pb:command',{command:it.dataset.cmd||lb,label:lb,item:it,row:r||null});});
    m.addEventListener('keydown',function(e){if(e.key==='Tab'){e.preventDefault();close();back();}});}
  var sel=zone.dataset.rows||':scope > li',rows=function(){return [].slice.call(zone.querySelectorAll(sel));},keys=null;
  if(rows().length){if(zone.getAttribute('tabindex')==='0')zone.removeAttribute('tabindex');keys=pbListKeys(zone,{items:rows,roving:true,wrap:false});}
  function mine(){return m.__pbZone===zone&&m.matches(':popover-open');}
  pbOnDoc('pointerdown',zone,function(e){if(mine()&&!m.contains(e.target))close();});
  pbOnDoc('keydown',zone,function(e){if(e.key==='Escape'&&mine()){close();back();}});
  pbOnDoc('scroll',zone,function(e){if(mine()&&!(e.target.nodeType===1&&m.contains(e.target)))close();});pbOnDoc('resize',zone,function(){if(mine())close();});
  function open(x,y,row){close();m.__pbZone=zone;m.__pbRow=row||null;zone.setAttribute('data-ctx-open','');if(row){row.setAttribute('data-ctx-row','');if(keys)keys.sync(row);}
    m.showPopover();pbPlace(zone,m,{rect:{left:x,right:x,top:y,bottom:y,width:0,height:0},gap:2});var f=m.__pbKeys.items()[0];if(f)f.focus();}
  function rowOf(n){var l=rows();for(;n&&n!==zone;n=n.parentElement)if(l.indexOf(n)>=0)return n;return null;}
  zone.addEventListener('contextmenu',function(e){e.preventDefault();open(e.clientX,e.clientY,rowOf(e.target));});
  zone.addEventListener('keydown',function(e){if(e.key==='ContextMenu'||(e.shiftKey&&e.key==='F10')){e.preventDefault();var row=rowOf(document.activeElement),r=(row||document.activeElement||zone).getBoundingClientRect();open(r.left+12,r.bottom,row);}});}
function pbLbKind(a){var k=a.dataset.kind,h=a.getAttribute('href')||'';return k||(/\.(mp4|webm|mov|m4v|ogv)([?#]|$)/i.test(h)?'video':/\.(mp3|m4a|aac|ogg|oga|opus|wav|flac)([?#]|$)/i.test(h)?'audio':'image');}
function pbLightbox(gal){var I=function(n){return '<span class="pb-icon pb-icon--'+n+'"></span>'},d=document.createElement('dialog'),idx=0,sx=null,links=[],opener=null;
  /* Members are read when the viewer opens, so tiles can be added, removed or reordered without binding again. */
  function members(){var sel=gal.dataset.imageviewer||(gal.querySelector('a[data-imageviewer-item]')?'a[data-imageviewer-item]':'a[href]');return [].slice.call(gal.querySelectorAll(sel));}
  d.className='pb-lightbox';d.setAttribute('aria-label',pbStrings.imageViewer);
  d.innerHTML='<div class="pb-lightbox__bar"><span class="pb-lightbox__count"></span><span class="pb-lightbox__name"></span><button type="button" class="pb-player__btn" data-zoom aria-label="'+pbEsc(pbStrings.zoom)+'" aria-pressed="false" title="'+pbEsc(pbStrings.zoom)+' (Z)">'+I('zoom-in')+'</button><a class="pb-player__btn" data-dl aria-label="'+pbEsc(pbStrings.download)+'" download>'+I('download')+'</a><button type="button" class="pb-player__btn" data-close aria-label="'+pbEsc(pbStrings.close)+'" title="'+pbEsc(pbStrings.close)+' (Esc)">'+I('close')+'</button></div>'+
    '<div class="pb-lightbox__stage"><button type="button" class="pb-lightbox__nav pb-lightbox__nav--prev" aria-label="'+pbEsc(pbStrings.previous)+'">'+I('chevron-right pb-icon--flip')+'</button><img alt=""><button type="button" class="pb-lightbox__nav pb-lightbox__nav--next" aria-label="'+pbEsc(pbStrings.next)+'">'+I('chevron-right')+'</button></div>'+
    '<p class="pb-lightbox__caption"></p><div class="pb-lightbox__thumbs"></div>';
  gal.after(d);var img=d.querySelector('.pb-lightbox__stage img'),q=function(s){return d.querySelector(s)},thumbs=q('.pb-lightbox__thumbs');
  function drawThumbs(){thumbs.innerHTML=links.map(function(a,i){var t=a.querySelector('img'),k=pbLbKind(a);return '<button type="button" data-k="'+i+'" aria-label="'+pbEsc(pbT(k==='image'?'imageN':'itemN',{n:i+1}))+'">'+(t||k==='image'?'<img src="'+pbEsc(t?t.src:a.href)+'" alt="">':I(k==='audio'?'volume':'play'))+'</button>'}).join('');}
  var media=null;function unmedia(){if(media){var m=media.querySelector('video,audio');if(m)m.pause();media.remove();media=null;}}
  function show(i){if(!links.length)return;idx=(i+links.length)%links.length;var a=links[idx],t=a.querySelector('img'),k=pbLbKind(a);unmedia();img.hidden=k!=='image';q('[data-zoom]').disabled=k!=='image';
    if(k==='image'){img.src=a.href;img.alt=(t&&t.alt)||'';}else{img.removeAttribute('src');media=document.createElement('figure');media.className='pb-player'+(k==='audio'?' pb-player--audio':'');media.setAttribute('data-player','');media.setAttribute('aria-label',a.dataset.name||a.href.split('/').pop());
      var m=document.createElement(k);m.src=a.href;m.preload='metadata';if(k==='video'){m.playsInline=true;if(a.dataset.poster)m.poster=a.dataset.poster;}media.appendChild(m);img.after(media);pbInit(media);}
    q('.pb-lightbox__count').textContent=(idx+1)+' / '+links.length;q('.pb-lightbox__name').textContent=a.dataset.name||a.href.split('/').pop();
    q('.pb-lightbox__caption').textContent=a.dataset.caption||'';q('.pb-lightbox__caption').hidden=!a.dataset.caption;q('[data-dl]').href=a.href;zoom(false);
    thumbs.querySelectorAll('button').forEach(function(b,k){b.setAttribute('aria-current',k===idx);if(k===idx)b.scrollIntoView({block:'nearest',inline:'center'});});
    q('.pb-lightbox__nav--prev').disabled=links.length<2;q('.pb-lightbox__nav--next').disabled=links.length<2;}
  function zoom(z){if(img.hidden)z=false;z=z==null?!d.hasAttribute('data-zoom'):z;z?d.setAttribute('data-zoom',''):d.removeAttribute('data-zoom');q('[data-zoom]').setAttribute('aria-pressed',z);q('[data-zoom]').innerHTML=I(z?'zoom-out':'zoom-in');}
  function open(a){links=members();var i=links.indexOf(a);if(i<0)return;opener=a;drawThumbs();show(i);if(!d.open)d.showModal();q('[data-close]').focus();}
  gal.addEventListener('click',function(e){var a=e.target.closest('a[href]');if(!a||!gal.contains(a)||e.defaultPrevented)return;if(members().indexOf(a)<0)return;if(e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
    e.preventDefault();open(a);});
  gal.pbOpen=function(i){var l=members();if(l[i||0])open(l[i||0]);};
  q('.pb-lightbox__nav--prev').addEventListener('click',function(){show(idx-1)});q('.pb-lightbox__nav--next').addEventListener('click',function(){show(idx+1)});
  q('[data-close]').addEventListener('click',function(){d.close()});q('[data-zoom]').addEventListener('click',function(){zoom()});img.addEventListener('click',function(){zoom()});
  thumbs.addEventListener('click',function(e){var b=e.target.closest('[data-k]');if(b)show(+b.dataset.k);});
  d.addEventListener('keydown',function(e){if(e.target.closest('.pb-player'))return;if(e.key==='ArrowRight')show(idx+1);else if(e.key==='ArrowLeft')show(idx-1);else if(e.key==='Home')show(0);else if(e.key==='End')show(links.length-1);else if(e.key==='z'||e.key==='Z')zoom();else return;e.preventDefault();});
  /* Give focus back to the opener only if nothing else took it after the dialog closed. */
  d.addEventListener('close',function(){unmedia();var f=document.activeElement;if(opener&&opener.isConnected&&(!f||f===document.body||f===d||d.contains(f)))opener.focus();});
  var st=q('.pb-lightbox__stage');st.addEventListener('pointerdown',function(e){sx=e.clientX});st.addEventListener('pointerup',function(e){if(sx!=null&&!d.hasAttribute('data-zoom')&&Math.abs(e.clientX-sx)>50)show(idx+(e.clientX<sx?1:-1));sx=null;});}
function pbAvatar(el){var n=el.dataset.name||'',p=n.trim().split(/[\s._@-]+/).filter(Boolean),ini=p.length>1?p[0][0]+p[1][0]:(p[0]||'?').slice(0,2),h=0;for(var i=0;i<n.length;i++)h=(h*31+n.charCodeAt(i))>>>0;
  /* A status dot inside the avatar stays (it used to be wiped with the initials) and its state joins the avatar's name. */
  var dot=el.querySelector(':scope > .pb-dot[data-status]');if(!el.querySelector('img')){el.textContent=ini.toLowerCase();if(dot)el.appendChild(dot);}if(!el.hasAttribute('data-c'))el.dataset.c=h%4;el.setAttribute('role','img');
  el.setAttribute('aria-label',(n||pbStrings.user)+(dot&&pbStrings.status[dot.dataset.status]?', '+pbStrings.status[dot.dataset.status]:''));if(!el.title)el.title=n;}
function pbPages(cur,total){var s=new Set([1,total,cur,cur-1,cur+1]);if(cur<=3){s.add(2);s.add(3);s.add(4);}if(cur>=total-2){s.add(total-1);s.add(total-2);s.add(total-3);}var a=Array.from(s).filter(function(x){return x>=1&&x<=total}).sort(function(x,y){return x-y}),o=[];a.forEach(function(x,i){if(i&&x-a[i-1]>1)o.push(0);o.push(x)});return o;}
function pbPager(nav){var total=+nav.dataset.total,size=+(nav.dataset.size||20),count=+(nav.dataset.items||0),ul=nav.querySelector('.pb-pager__pages'),info=nav.querySelector('.pb-pager__info'),I=function(n){return '<span class="pb-icon pb-icon--'+n+'"></span>'};
  function go(p){p=Math.max(1,Math.min(total,p));nav.dataset.page=p;var h='<li><button type="button" class="pb-pager__page" data-p="'+(p-1)+'" aria-label="'+pbEsc(pbStrings.prevPage)+'"'+(p===1?' disabled':'')+'>'+I('chevron-right pb-icon--flip')+'</button></li>';
    pbPages(p,total).forEach(function(x){h+=x?'<li><button type="button" class="pb-pager__page" data-p="'+x+'"'+(x===p?' aria-current="page"':'')+' aria-label="'+pbEsc(pbT('page',{n:x}))+'">'+pbNum(x)+'</button></li>':'<li class="pb-pager__gap" aria-hidden="true">…</li>';});
    h+='<li><button type="button" class="pb-pager__page" data-p="'+(p+1)+'" aria-label="'+pbEsc(pbStrings.nextPage)+'"'+(p===total?' disabled':'')+'>'+I('chevron-right')+'</button></li>';ul.innerHTML=h;
    if(info&&count)info.textContent=pbT('rangeOf',{from:pbNum((p-1)*size+1),to:pbNum(Math.min(count,p*size)),total:pbNum(count)});pbEmit(nav,'pb:page',p);}
  ul.addEventListener('click',function(e){var b=e.target.closest('[data-p]');if(b&&!b.disabled){go(+b.dataset.p);var c=ul.querySelector('[aria-current]');if(c)c.focus();}});go(+(nav.dataset.page||1));}
/* form[data-validate]: on submit, each invalid control gets aria-invalid, its .pb-field data-invalid, and a .pb-field__error (data-error or the browser's
   message, escaped) joined to its aria-describedby; an optional .pb-errsum lists them as links; focus moves to the first invalid field
   (data-validate="summary" focuses the summary instead). The submit is prevented and a cancelable pb:invalid {fields, submitter} fires first:
   cancel it to show errors your own way. Other submit listeners still run; the event carries e.pbInvalid (the invalid controls, [] when valid). */
function pbValidate(form){var sum=form.querySelector('.pb-errsum');form.setAttribute('novalidate','');
  function ctrls(){return [].filter.call(form.elements,function(c){return c.willValidate&&/^(INPUT|SELECT|TEXTAREA)$/.test(c.tagName);});}
  function msg(c){return c.dataset.error||c.validationMessage;}
  function desc(c,add,rm){var d=(c.getAttribute('aria-describedby')||'').split(/\s+/).filter(function(x){return x&&x!==rm&&x!==add;});if(add)d.push(add);d.length?c.setAttribute('aria-describedby',d.join(' ')):c.removeAttribute('aria-describedby');}
  function clear(c){var f=c.closest('.pb-field');c.removeAttribute('aria-invalid');if(!f)return;var e=f.querySelector('.pb-field__error');if(e)desc(c,null,e.id);
    if(!f.querySelector('[aria-invalid="true"]')){if(e)e.remove();f.removeAttribute('data-invalid');}}
  function mark(c){var f=c.closest('.pb-field');c.setAttribute('aria-invalid','true');if(!f)return;f.setAttribute('data-invalid','');var e=f.querySelector('.pb-field__error');
    if(!e){e=document.createElement('span');e.className='pb-field__error';e.id=c.id+'-error';f.appendChild(e);}
    e.innerHTML='<span class="pb-icon pb-icon--status-down pb-icon--16" aria-hidden="true"></span>'+pbEsc(msg(c));desc(c,e.id);}
  form.addEventListener('submit',function(e){var bad=[],radios={};
    ctrls().forEach(function(c){if(c.checkValidity()){clear(c);return;}if(c.type==='radio'){if(radios[c.name])return;radios[c.name]=1;}if(!c.id)c.id=pbId('pb-field');bad.push(c);});
    e.pbInvalid=bad;if(!bad.length){if(sum)sum.hidden=true;return;}
    e.preventDefault();if(!pbEmit(form,'pb:invalid',{fields:bad,submitter:e.submitter||null},true))return;
    bad.forEach(mark);
    if(sum){var ul=sum.querySelector('ul');if(ul)ul.innerHTML=bad.map(function(c){return '<li><a href="#'+pbEsc(c.id)+'">'+pbEsc(msg(c))+'</a></li>';}).join('');sum.hidden=false;}
    (form.getAttribute('data-validate')==='summary'&&sum?sum:bad[0]).focus();},true);
  function recheck(e){var c=e.target;if(c&&c.getAttribute&&c.getAttribute('aria-invalid')==='true'&&c.checkValidity())clear(c);}
  form.addEventListener('input',recheck);form.addEventListener('change',recheck);
  if(sum)sum.addEventListener('click',function(e){var a=e.target.closest('a[href^="#"]');if(!a)return;var f=document.getElementById(a.getAttribute('href').slice(1));if(f){e.preventDefault();f.focus();f.scrollIntoView({block:'center'});}});}
var pbRelSet=new Set(),pbRelTimer=0;
function pbRelUp(t){var rtf=pbRelUp.f||(pbRelUp.f=new Intl.RelativeTimeFormat(pbLocale(),{numeric:'auto'})),U=[['year',31536e6],['month',2592e6],['week',6048e5],['day',864e5],['hour',36e5],['minute',6e4],['second',1e3]];
  var d=new Date(t.getAttribute('datetime')),diff=d-Date.now(),a=Math.abs(diff);
  for(var i=0;i<U.length;i++){if(a>=U[i][1]||U[i][0]==='second'){t.textContent=a<45e3?pbStrings.justNow:rtf.format(Math.round(diff/U[i][1]),U[i][0]);break;}}
  /* The exact time is a tooltip (pbTip) on a focusable time, not a title only mice can reach. */
  if(!t.hasAttribute('data-tip')){t.setAttribute('data-tip',t.title||d.toLocaleString(pbLocale(),{dateStyle:'medium',timeStyle:'short'}));t.removeAttribute('title');t.classList.add('pb-tip');if(!t.hasAttribute('tabindex')&&!t.closest('a,button,label,summary,[role=option],[role^=menuitem],[role=tab]'))t.tabIndex=0;pbInit(t,{only:'tip'});}}
function pbRelTimeEl(t){pbRelUp(t);pbRelSet.add(t);if(!pbRelTimer)pbRelTimer=setInterval(function(){pbRelSet.forEach(function(x){if(!x.isConnected)pbRelSet.delete(x);else pbRelUp(x);});},30000);}
function pbRelTime(root){pbInit(root||document,{only:['reltime']});}
/* Middle truncation: two spans show "start…end"; copying any part of it copies the whole value. */
function pbMidTrunc(el){var t=el.dataset.text||el.textContent,k=+(el.dataset.keep||8);el.title=t;el.innerHTML='';var a=document.createElement('span'),b=document.createElement('span');a.textContent=t.slice(0,-k);b.textContent=t.slice(-k);el.append(a,b);
  el.addEventListener('copy',function(e){var s=getSelection();if(!s||s.isCollapsed||!e.clipboardData||!el.contains(s.anchorNode)||!el.contains(s.focusNode))return;e.clipboardData.setData('text/plain',el.dataset.text||t);e.preventDefault();});}
function pbClampToggle(b){var el=document.getElementById(b.getAttribute('aria-controls')),cls=[].filter.call(el.classList,function(c){return /^pb-clamp-/.test(c)})[0];if(!cls)return;
  function fits(){return el.scrollHeight<=el.clientHeight+1;}if(fits()){b.hidden=true;return;}
  b.addEventListener('click',function(){var o=el.classList.toggle(cls);b.textContent=o?pbStrings.showMore:pbStrings.showLess;b.setAttribute('aria-expanded',!o);});}
function pbSplit(sp){var h=sp.querySelector('.pb-split__handle'),vert=sp.classList.contains('pb-split--vertical'),min=+(sp.dataset.min||15),max=+(sp.dataset.max||85),key=sp.dataset.key,v=parseFloat(sp.style.getPropertyValue('--pb-split'))||+(sp.dataset.start||40);
  try{if(key&&localStorage.getItem('pb-split-'+key))v=+localStorage.getItem('pb-split-'+key)}catch(e){}
  sp.querySelectorAll(':scope > .pb-split__pane').forEach(function(p,i){pbScroller(p,p.getAttribute('aria-label')||pbT('paneN',{n:i+1}));});h.setAttribute('role','separator');h.setAttribute('aria-orientation',vert?'horizontal':'vertical');h.setAttribute('aria-valuemin',min);h.setAttribute('aria-valuemax',max);h.tabIndex=0;
  function set(x){v=Math.round(Math.max(min,Math.min(max,x))*10)/10;sp.style.setProperty('--pb-split',v+'%');h.setAttribute('aria-valuenow',Math.round(v));try{if(key)localStorage.setItem('pb-split-'+key,v)}catch(e){}}
  h.addEventListener('pointerdown',function(e){e.preventDefault();h.setPointerCapture(e.pointerId);sp.setAttribute('data-dragging','');var r=sp.getBoundingClientRect();
    function mv(ev){set(vert?(ev.clientY-r.top)/r.height*100:(ev.clientX-r.left)/r.width*100);}
    function up(){sp.removeAttribute('data-dragging');h.removeEventListener('pointermove',mv);h.removeEventListener('pointerup',up);}
    h.addEventListener('pointermove',mv);h.addEventListener('pointerup',up);});
  h.addEventListener('keydown',function(e){var s=e.shiftKey?10:2,k=e.key;if(k===(vert?'ArrowUp':'ArrowLeft'))set(v-s);else if(k===(vert?'ArrowDown':'ArrowRight'))set(v+s);else if(k==='Home')set(min);else if(k==='End')set(max);else if(k==='Enter')set(+(sp.dataset.start||40));else return;e.preventDefault();});
  h.addEventListener('dblclick',function(){set(+(sp.dataset.start||40))});set(v);}
/* Site header: dropdowns ([aria-controls] on .pb-sitenav__link), phone menu ([data-site-menu]), scrolled state for .pb-sitehead--sticky. */
function pbSiteHead(h){var drops=Array.from(h.querySelectorAll('.pb-sitenav__link[aria-controls]')),tog=h.querySelector('[data-site-menu]');
  /* Phones fold the bar into the menu; give the menu its own copy of the theme switch so it stays reachable. */
  var ts=h.querySelector('.pb-sitehead__actions > [data-theme-switch]'),mob=h.querySelector('.pb-sitehead__mobile');if(ts&&mob&&!mob.querySelector('[data-theme-switch]')){var c=ts.cloneNode(true);c.querySelectorAll('input[name]').forEach(function(i){i.name+='-menu';});mob.appendChild(c);}
  function close(except){drops.forEach(function(b){if(b===except)return;b.setAttribute('aria-expanded','false');var p=document.getElementById(b.getAttribute('aria-controls'));if(p)p.hidden=true;});}
  drops.forEach(function(b){var p=document.getElementById(b.getAttribute('aria-controls'));if(!p)return;b.setAttribute('aria-expanded','false');p.hidden=true;
    b.addEventListener('click',function(){var o=b.getAttribute('aria-expanded')!=='true';close(b);b.setAttribute('aria-expanded',o);p.hidden=!o;if(o){var f=p.querySelector('a,button');if(f&&b.dataset.focus!=='no')setTimeout(function(){f.focus()},0);}});
    b.addEventListener('keydown',function(e){if(e.key==='ArrowDown'){e.preventDefault();if(b.getAttribute('aria-expanded')!=='true')b.click();else{var f=p.querySelector('a,button');if(f)f.focus();}}});
    pbListKeys(p,{items:function(){return Array.from(p.querySelectorAll('a,button'));},typeahead:true});
    p.addEventListener('keydown',function(e){if(e.key==='Escape'){close();b.focus();}});
    p.addEventListener('focusout',function(e){if(!p.contains(e.relatedTarget)&&e.relatedTarget!==b)close();});});
  pbOnDoc('click',h,function(e){if(!h.contains(e.target))close();});
  pbOnDoc('keydown',h,function(e){if(e.key==='Escape'&&!e.defaultPrevented){var o=drops.filter(function(b){return b.getAttribute('aria-expanded')==='true'})[0];
    /* Only an open dropdown or menu, or focus inside the header, makes Escape the header's. */
    if(!o&&!h.hasAttribute('data-menu-open')&&!h.contains(document.activeElement))return;close();if(o)o.focus();if(h.hasAttribute('data-menu-open')){h.removeAttribute('data-menu-open');if(tog){tog.setAttribute('aria-expanded','false');tog.focus();}}}});
  if(tog)tog.addEventListener('click',function(){var o=!h.hasAttribute('data-menu-open');h.toggleAttribute('data-menu-open',o);tog.setAttribute('aria-expanded',o);tog.setAttribute('aria-label',o?pbStrings.closeMenu:pbStrings.openMenu);tog.querySelector('.pb-icon').className='pb-icon pb-icon--'+(o?'close':'menu');});
  if(h.classList.contains('pb-sitehead--sticky')){var sc=h.parentElement;while(sc&&sc!==document.body){var ov=getComputedStyle(sc).overflowY;if(ov==='auto'||ov==='scroll')break;sc=sc.parentElement;}var tgt=sc&&sc!==document.body?sc:window;
    function up(){h.toggleAttribute('data-scrolled',(tgt===window?scrollY:tgt.scrollTop)>4);}if(tgt===window)pbOnDoc('scroll',h,up);else tgt.addEventListener('scroll',up,{passive:true});up();}}
/* Log viewer: filter by text and level, follow tail, wrap, pause. el.pbAppend({time,level,src,msg}) adds lines. */
function pbLog(el){var body=el.querySelector('.pb-log__body'),q=el.querySelector('[data-log-search]'),lv=el.querySelectorAll('[data-log-level] input'),fol=el.querySelector('[data-log-follow]'),wrap=el.querySelector('[data-log-wrap]'),pause=el.querySelector('[data-log-pause]'),cnt=el.querySelector('[data-log-count]'),max=+(el.dataset.max||2000),newN=0,jump;
  jump=document.createElement('button');jump.type='button';jump.className='pb-btn pb-btn--sm pb-btn--primary pb-log__jump';jump.hidden=true;jump.innerHTML='<span class="pb-icon pb-icon--arrow-down"></span><span></span>',pbStyled(jump);body.after(jump);
  var empty=document.createElement('div');empty.className='pb-log__empty';empty.textContent=pbStrings.noLines;empty.hidden=true;body.appendChild(empty);
  function levels(){var a=[];lv.forEach(function(i){if(i.checked)a.push(i.value)});return a;}
  function test(line){var L=levels(),t=(q&&q.value||'').trim().toLowerCase();if(L.length&&L.indexOf('all')<0&&L.indexOf(line.dataset.level)<0)return false;return !t||line.dataset.raw.toLowerCase().indexOf(t)>=0;}
  function paint(line){var t=(q&&q.value||'').trim(),m=line.querySelector('.pb-log__msg'),raw=m.dataset.raw;if(!t){m.innerHTML=pbEsc(raw),pbStyled(m);return;}var i=raw.toLowerCase().indexOf(t.toLowerCase());m.innerHTML=i<0?pbEsc(raw):pbEsc(raw.slice(0,i))+'<mark>'+pbEsc(raw.slice(i,i+t.length))+'</mark>'+pbEsc(raw.slice(i+t.length)),pbStyled(m);}
  function prep(line){if(line.dataset.raw!=null)return;var m=line.querySelector('.pb-log__msg');m.dataset.raw=m.textContent;line.dataset.raw=line.textContent;}
  function apply(){var n=0,s=0;body.querySelectorAll('.pb-log__line').forEach(function(l){prep(l);var ok=test(l);l.hidden=!ok;if(ok){n++;paint(l);}s++;});empty.hidden=n>0;if(cnt)cnt.textContent=n===s?pbT('nLines',{n:pbNum(s)}):pbT('nOfLines',{n:pbNum(n),total:pbNum(s)});}
  function atBottom(){return body.scrollHeight-body.scrollTop-body.clientHeight<24;}
  function follow(){return !fol||fol.checked;}
  function toBottom(){body.scrollTop=body.scrollHeight;newN=0;jump.hidden=true;}
  el.pbAppend=function(o){if(el.hasAttribute('data-paused'))return;var stick=follow()&&atBottom(),d=document.createElement('div');d.className='pb-log__line';d.dataset.level=o.level||'info';
    d.innerHTML='<span class="pb-log__time">'+pbEsc(o.time||new Date().toTimeString().slice(0,8))+'</span><span class="pb-log__lvl">'+pbEsc((o.level||'info').slice(0,5))+'</span><span class="pb-log__msg">'+(o.src?'':'')+pbEsc((o.src?o.src+' ':'')+o.msg)+'</span>',pbStyled(d);
    body.insertBefore(d,empty);prep(d);var ok=test(d);d.hidden=!ok;if(ok)paint(d);
    var all=body.querySelectorAll('.pb-log__line');if(all.length>max)all[0].remove();
    if(ok){if(stick)toBottom();else if(follow()){newN++;jump.hidden=false;jump.lastChild.textContent=pbT('nNew',{n:pbNum(newN)});}}
    apply();};
  body.addEventListener('scroll',function(){if(atBottom()){newN=0;jump.hidden=true;}});
  jump.addEventListener('click',toBottom);
  if(q)q.addEventListener('input',apply);lv.forEach(function(i){i.addEventListener('change',apply)});
  if(wrap){var sw=function(){el.classList.toggle('pb-log--wrap',wrap.getAttribute('aria-pressed')==='true')};wrap.addEventListener('click',function(){wrap.setAttribute('aria-pressed',wrap.getAttribute('aria-pressed')!=='true');sw();});sw();}
  if(fol)fol.addEventListener('change',function(){if(fol.checked)toBottom();});
  if(pause)pause.addEventListener('click',function(){var p=!el.hasAttribute('data-paused');p?el.setAttribute('data-paused',''):el.removeAttribute('data-paused');pause.setAttribute('aria-pressed',p);pause.querySelector('.pb-icon').className='pb-icon pb-icon--'+(p?'play':'pause');pause.lastChild.textContent=p?pbStrings.resume:pbStrings.pause;var live=el.querySelector('.pb-log__live');if(live)live.lastChild.textContent=p?pbStrings.paused:pbStrings.live;});
  apply();toBottom();}

/* Diff viewer: line diff (LCS) of two texts, unified or split, context folding, word highlight. */
function pbDiffLines(a,b){var n=a.length,m=b.length,i,j,L=[];for(i=0;i<=n;i++){L.push(new Uint16Array(m+1));}
  for(i=n-1;i>=0;i--)for(j=m-1;j>=0;j--)L[i][j]=a[i]===b[j]?L[i+1][j+1]+1:Math.max(L[i+1][j],L[i][j+1]);
  var out=[];i=0;j=0;while(i<n||j<m){if(i<n&&j<m&&a[i]===b[j]){out.push({t:'ctx',a:i,b:j,s:a[i]});i++;j++;}else if(i<n&&(j>=m||L[i+1][j]>=L[i][j+1])){out.push({t:'del',a:i,s:a[i]});i++;}else{out.push({t:'add',b:j,s:b[j]});j++;}}return out;}
function pbWordMark(x,y){var p=0;while(p<x.length&&p<y.length&&x[p]===y[p])p++;var s=0;while(s<x.length-p&&s<y.length-p&&x[x.length-1-s]===y[y.length-1-s])s++;
  function w(t){var mid=t.slice(p,t.length-s);return pbEsc(t.slice(0,p))+(mid?'<mark class="pb-diff__w">'+pbEsc(mid)+'</mark>':'')+pbEsc(t.slice(t.length-s));}return [w(x),w(y)];}
function pbDiff(el){var A=(el.querySelector('[data-diff-old]')||{}).textContent||'',B=(el.querySelector('[data-diff-new]')||{}).textContent||'',a=A.replace(/^\n/,'').replace(/\s+$/,'').split('\n'),b=B.replace(/^\n/,'').replace(/\s+$/,'').split('\n'),ctx=+(el.dataset.context||3),ops=pbDiffLines(a,b),mode=el.dataset.mode||'unified',open={};
  var add=ops.filter(function(o){return o.t==='add'}).length,del=ops.filter(function(o){return o.t==='del'}).length,st=el.querySelector('.pb-diff__stat');if(st)st.innerHTML='<ins>+'+add+'</ins><del>−'+del+'</del>',pbStyled(st);
  // pair dels/adds for word marks
  for(var k=0;k<ops.length;k++){if(ops[k].t==='del'){var d=[],e=k;while(e<ops.length&&ops[e].t==='del')d.push(ops[e++]);var ad=[];while(e<ops.length&&ops[e].t==='add')ad.push(ops[e++]);for(var z=0;z<Math.min(d.length,ad.length);z++){var w=pbWordMark(d[z].s,ad[z].s);d[z].h=w[0];ad[z].h=w[1];d[z].pair=ad[z];ad[z].pair=d[z];}k=e-1;}}
  var keep=ops.map(function(o,i){if(o.t!=='ctx')return true;for(var x=Math.max(0,i-ctx);x<=Math.min(ops.length-1,i+ctx);x++)if(ops[x].t!=='ctx')return true;return false;});
  var scroll=el.querySelector('.pb-diff__scroll');pbScroller(scroll,el.getAttribute('aria-label')||(el.querySelector('.pb-diff__name,.pb-diff__file')||{}).textContent||pbStrings.diff);
  function code(o){return o.h!=null?o.h:pbEsc(o.s);}
  function render(){var h='<table class="pb-diff__table"><tbody>',i=0;mode=el.dataset.mode||'unified';
    while(i<ops.length){if(!keep[i]&&!open[i]){var s=i;while(i<ops.length&&!keep[i]&&!open[s])i++;h+='<tr data-t="hunk"><td colspan="'+(mode==='split'?6:4)+'"><button type="button" class="pb-diff__more" data-open="'+s+'-'+i+'"><span class="pb-icon pb-icon--more"></span>'+pbEsc(pbT('unchangedLines',{n:pbNum(i-s)},i-s))+'</button></td></tr>';continue;}
      var o=ops[i];
      if(mode==='split'){if(o.t==='ctx'){h+='<tr data-o="'+i+'"><td class="pb-diff__no">'+(o.a+1)+'</td><td class="pb-diff__sign"> </td><td class="pb-diff__code">'+code(o)+'</td><td class="pb-diff__no">'+(o.b+1)+'</td><td class="pb-diff__sign"> </td><td class="pb-diff__code">'+code(o)+'</td></tr>';i++;continue;}
        var D=[],Ad=[];while(i<ops.length&&ops[i].t==='del')D.push(ops[i++]);while(i<ops.length&&ops[i].t==='add')Ad.push(ops[i++]);
        for(var r=0;r<Math.max(D.length,Ad.length);r++){var x=D[r],y=Ad[r];h+='<tr>'+(x?'<td class="pb-diff__no" data-t="del">'+(x.a+1)+'</td><td class="pb-diff__sign" data-t="del">−</td><td class="pb-diff__code" data-t="del">'+code(x)+'</td>':'<td class="pb-diff__no" data-t="empty"></td><td class="pb-diff__sign" data-t="empty"></td><td data-t="empty"></td>')+(y?'<td class="pb-diff__no" data-t="add">'+(y.b+1)+'</td><td class="pb-diff__sign" data-t="add">+</td><td class="pb-diff__code" data-t="add">'+code(y)+'</td>':'<td class="pb-diff__no" data-t="empty"></td><td class="pb-diff__sign" data-t="empty"></td><td data-t="empty"></td>')+'</tr>';}
      }else{h+='<tr data-o="'+i+'" data-t="'+o.t+'"><td class="pb-diff__no">'+(o.a!=null?o.a+1:'')+'</td><td class="pb-diff__no">'+(o.b!=null?o.b+1:'')+'</td><td class="pb-diff__sign">'+(o.t==='add'?'+':o.t==='del'?'−':' ')+'</td><td class="pb-diff__code">'+code(o)+'</td></tr>';i++;}}
    scroll.innerHTML=h+'</tbody></table>',pbStyled(scroll);}
  /* Revealing unchanged lines moves focus to the first of them, not to the page. */
  scroll.addEventListener('click',function(e){var b=e.target.closest('[data-open]');if(!b)return;var r=b.dataset.open.split('-');for(var x=+r[0];x<+r[1];x++){keep[x]=true;}render();
    var f=scroll.querySelector('tr[data-o="'+r[0]+'"]');if(f){f.tabIndex=-1;f.focus();}});
  el.querySelectorAll('[data-diff-mode] input').forEach(function(i){i.checked=i.value===mode;i.addEventListener('change',function(){if(i.checked){el.dataset.mode=i.value;render();}});});
  var wr=el.querySelector('[data-diff-wrap]');if(wr)wr.addEventListener('click',function(){var p=wr.getAttribute('aria-pressed')!=='true';wr.setAttribute('aria-pressed',p);el.classList.toggle('pb-diff--wrap',p);});
  render();}

/* File browser: selection (click, Shift, Ctrl/⌘, arrows, Space, ⌘A), list/grid view, sort, drag-over. Fires select / open / drop events. */
function pbFiles(el){var list=el.querySelector('.pb-files__list'),foot=el.querySelector('[data-files-count]'),anchor=null,sortKey='name',dir=1;
  function rows(){return Array.from(list.querySelectorAll('.pb-files__row')).filter(function(r){return !r.hidden});}
  function sel(){return rows().filter(function(r){return r.getAttribute('aria-selected')==='true'});}
  function emit(){var s=sel();if(foot)foot.textContent=s.length?pbT('nSelected',{n:pbNum(s.length),total:pbNum(rows().length)}):pbT('nItems',{n:pbNum(rows().length)});pbEmit(el,'pb:select',s);}
  function set(r,on){r.setAttribute('aria-selected',on?'true':'false');}
  /* Sort state: data-sort-dir for the arrow, and the button's name says it (aria-sort belongs to table column headers). */
  function hdr(){el.querySelectorAll('.pb-files__head [data-sort]').forEach(function(x){var t=x.dataset.label||(x.dataset.label=x.textContent.trim());if(x.dataset.sort===sortKey){x.dataset.sortDir=dir>0?'ascending':'descending';x.setAttribute('aria-label',pbT('sortedBy',{label:t,dir:x.dataset.sortDir}));}else{delete x.dataset.sortDir;x.setAttribute('aria-label',pbT('sortBy',{label:t}));}});}
  function focus(r,quiet){rows().forEach(function(x){x.tabIndex=-1});r.tabIndex=0;if(!quiet)r.focus();}
  function pick(r,e){var R=rows();if(e&&e.shiftKey&&anchor){var a=R.indexOf(anchor),b=R.indexOf(r);if(!(e.metaKey||e.ctrlKey))R.forEach(function(x){set(x,false)});for(var i=Math.min(a,b);i<=Math.max(a,b);i++)set(R[i],true);}else if(e&&(e.metaKey||e.ctrlKey)){set(r,r.getAttribute('aria-selected')!=='true');anchor=r;}else{R.forEach(function(x){set(x,x===r)});anchor=r;}
    /* A scripted click (a preview picking its first file) selects without pulling focus or scrolling the page. */
    focus(r,e&&e.isTrusted===false);emit();}
  list.setAttribute('role','listbox');list.setAttribute('aria-multiselectable','true');
  hdr();rows().forEach(function(r,i){r.setAttribute('role','option');r.tabIndex=i?-1:0;if(!r.hasAttribute('aria-selected'))set(r,false);});
  list.addEventListener('click',function(e){var r=e.target.closest('.pb-files__row');if(r)pick(r,e);});
  list.addEventListener('dblclick',function(e){var r=e.target.closest('.pb-files__row');if(r)pbEmit(el,'pb:open',r);});
  list.addEventListener('keydown',function(e){var R=rows(),r=e.target.closest('.pb-files__row');if(!r)return;var i=R.indexOf(r),grid=el.classList.contains('pb-files--grid'),cols=grid?Math.max(1,Math.round(list.clientWidth/R[0].offsetWidth)):1,n=null;
    if(e.key==='ArrowDown')n=i+cols;else if(e.key==='ArrowUp')n=i-cols;else if(grid&&e.key==='ArrowRight')n=i+1;else if(grid&&e.key==='ArrowLeft')n=i-1;else if(e.key==='Home')n=0;else if(e.key==='End')n=R.length-1;
    else if(e.key===' '){e.preventDefault();pick(r,{ctrlKey:true});return;}else if(e.key==='Enter'){pbEmit(el,'pb:open',r);return;}
    else if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='a'){e.preventDefault();R.forEach(function(x){set(x,true)});emit();return;}
    else if(e.key==='Escape'){R.forEach(function(x){set(x,false)});emit();return;}
    if(n==null)return;e.preventDefault();n=Math.max(0,Math.min(R.length-1,n));if(e.shiftKey)pick(R[n],{shiftKey:true});else focus(R[n]);});
  el.querySelectorAll('[data-files-view] input').forEach(function(i){i.addEventListener('change',function(){if(i.checked)el.classList.toggle('pb-files--grid',i.value==='grid');});});
  el.querySelectorAll('.pb-files__head [data-sort]').forEach(function(b){b.addEventListener('click',function(){var k=b.dataset.sort;dir=k===sortKey?-dir:1;sortKey=k;hdr();
    var R=Array.from(list.querySelectorAll('.pb-files__row'));R.sort(function(x,y){var f=(x.dataset.kind==='folder')-(y.dataset.kind==='folder');if(f)return -f;var a=x.dataset[k]||x.querySelector('.pb-files__name').textContent,c=y.dataset[k]||y.querySelector('.pb-files__name').textContent;return (isNaN(a)||isNaN(c)?String(a).localeCompare(c):a-c)*dir;});R.forEach(function(r){list.appendChild(r)});});});
  var q=el.querySelector('[data-files-filter]');if(q)q.addEventListener('input',function(){var t=q.value.toLowerCase();list.querySelectorAll('.pb-files__row').forEach(function(r){r.hidden=t&&r.querySelector('.pb-files__name').textContent.toLowerCase().indexOf(t)<0;});pbEmpty(list,q.value.trim(),!!t&&!rows().length);emit();});
  var dc=0;el.addEventListener('dragenter',function(e){if(e.dataTransfer&&Array.from(e.dataTransfer.types).indexOf('Files')>=0){dc++;el.setAttribute('data-dragover','');}});
  el.addEventListener('dragover',function(e){if(el.hasAttribute('data-dragover'))e.preventDefault();});
  el.addEventListener('dragleave',function(){if(--dc<=0){dc=0;el.removeAttribute('data-dragover');}});
  el.addEventListener('drop',function(e){e.preventDefault();dc=0;el.removeAttribute('data-dragover');pbEmit(el,'pb:drop-files',e.dataTransfer.files);});
  el.pbSelected=sel;emit();}

/* Terminal: ANSI SGR (\e[…m, or the escape character) to spans. */
function pbAnsi(t){t=t.replace(/\\e\[/g,'\x1b[');var out='',st=[],open=0,re=/\x1b\[([\d;]*)m/g,last=0,m;
  function cls(){return st.length?'<span class="'+st.join(' ')+'">':'';}
  function flush(s){if(!s)return;out+=cls()+pbEsc(s)+(st.length?'</span>':'');}
  while((m=re.exec(t))){flush(t.slice(last,m.index));last=re.lastIndex;(m[1]||'0').split(';').forEach(function(c){c=+c;if(c===0)st=[];else if(c===1)st.push('ansi-b');else if(c===2)st.push('ansi-dim');else if(c===3)st.push('ansi-i');else if(c===4)st.push('ansi-u');else if(c===22)st=st.filter(function(x){return x!=='ansi-b'&&x!=='ansi-dim'});else if(c===39)st=st.filter(function(x){return !/^ansi-[39]\d$/.test(x)});else if((c>=30&&c<=37)||(c>=90&&c<=97)){st=st.filter(function(x){return !/^ansi-[39]\d$/.test(x)});st.push('ansi-'+(c>=90?c-60:c));}else if(c>=41&&c<=44)st.push('ansi-'+c);});}
  flush(t.slice(last));return out;}
function pbTerm(el){var b=el.querySelector('.pb-term__body');pbScrollRegion(b,pbStrings.terminalOutput);if(b&&!b.dataset.done){b.innerHTML=pbAnsi(b.textContent.replace(/^\n/,'')),pbStyled(b);b.dataset.done='1';}
  var c=el.querySelector('[data-term-copy]');if(c)c.addEventListener('click',function(){var txt=b.textContent;(navigator.clipboard?navigator.clipboard.writeText(txt):Promise.reject()).then(function(){c.lastChild.textContent=pbStrings.copied;pbAnnounce(pbStrings.copied);setTimeout(function(){c.lastChild.textContent=pbStrings.copy},1500)},function(){});});
  var w=el.querySelector('[data-term-wrap]');if(w)w.addEventListener('click',function(){var p=w.getAttribute('aria-pressed')!=='true';w.setAttribute('aria-pressed',p);el.classList.toggle('pb-term--wrap',p);});
  el.pbWrite=function(s){var stick=b.scrollHeight-b.scrollTop-b.clientHeight<24;var cur=b.querySelector('.pb-term__cursor');var span=document.createElement('span');span.innerHTML=pbAnsi(s),pbStyled(span);cur?b.insertBefore(span,cur):b.appendChild(span);if(stick)b.scrollTop=b.scrollHeight;};}

/* Cron: parse five fields, describe in words, list next runs. */
var PB_MON=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'],PB_DOW=['sun','mon','tue','wed','thu','fri','sat'];
function pbCronField(s,lo,hi,names){s=s.toLowerCase();var set={},any=s==='*'||s==='?';s.split(',').forEach(function(part){var m=part.match(/^(\*|[a-z0-9]+)(?:-([a-z0-9]+))?(?:\/(\d+))?$/);if(!m)throw 'bad';
  function v(x){if(names){var k=names.indexOf(x);if(k>=0)return k+(lo===1?1:0);}if(!/^\d+$/.test(x))throw 'bad';return +x;}
  var a=m[1]==='*'?lo:v(m[1]),b=m[2]?v(m[2]):(m[1]==='*'||m[3]?hi:a),st=m[3]?+m[3]:1;if(names===PB_DOW&&b===7)b=6;if(a<lo||b>hi+(names===PB_DOW?1:0)||a>b||!st)throw 'bad';for(var i=a;i<=b;i+=st)set[names===PB_DOW&&i===7?0:i]=1;});return {any:any,has:function(x){return !!set[x]},list:Object.keys(set).map(Number).sort(function(x,y){return x-y})};}
function pbCronParse(expr){var p=expr.trim().split(/\s+/);var macros={'@hourly':'0 * * * *','@daily':'0 0 * * *','@midnight':'0 0 * * *','@weekly':'0 0 * * 0','@monthly':'0 0 1 * *','@yearly':'0 0 1 1 *','@annually':'0 0 1 1 *'};if(p.length===1&&macros[p[0]])p=macros[p[0]].split(' ');if(p.length!==5)throw pbStrings.cronFields;
  var n=['minute','hour','day of month','month','weekday'],r=[];[[0,59],[0,23],[1,31],[1,12,PB_MON],[0,6,PB_DOW]].forEach(function(d,i){try{r.push(pbCronField(p[i],d[0],d[1],d[2]));}catch(e){throw pbT('cronBadField',{field:n[i],value:p[i]});}});return {m:r[0],h:r[1],dom:r[2],mon:r[3],dow:r[4],src:p};}
function pbCronNext(c,from,count){var out=[],d=new Date(from.getTime());d.setSeconds(0,0);d.setMinutes(d.getMinutes()+1);var guard=0;
  while(out.length<count&&guard++<200000){if(!c.mon.has(d.getMonth()+1)){d.setMonth(d.getMonth()+1,1);d.setHours(0,0,0,0);continue;}
    var domOk=c.dom.has(d.getDate()),dowOk=c.dow.has(d.getDay()),dayOk=c.dom.any&&c.dow.any?true:c.dom.any?dowOk:c.dow.any?domOk:(domOk||dowOk);
    if(!dayOk){d.setDate(d.getDate()+1);d.setHours(0,0,0,0);continue;}if(!c.h.has(d.getHours())){d.setHours(d.getHours()+1,0,0,0);continue;}if(!c.m.has(d.getMinutes())){d.setMinutes(d.getMinutes()+1);continue;}out.push(new Date(d.getTime()));d.setMinutes(d.getMinutes()+1);}return out;}
function pbCronHuman(c){function two(n){return (n<10?'0':'')+n;}function join(a){return a.length<3?a.join(' and '):a.slice(0,-1).join(', ')+' and '+a[a.length-1];}
  var s=c.src,t;var LC=pbLocale(),DN=[],MN=[];for(var k=0;k<7;k++)DN.push(new Date(2026,1,1+k).toLocaleDateString(LC,{weekday:'long'}));for(k=0;k<12;k++)MN.push(new Date(2026,k,1).toLocaleDateString(LC,{month:'long'}));
  if(c.m.any&&c.h.any)t='every minute';else if(/^\*\/\d+$/.test(s[0])&&c.h.any)t='every <b>'+s[0].slice(2)+' minutes</b>';else if(c.h.any&&c.m.list.length===1)t=c.m.list[0]?'at <b>'+c.m.list[0]+' minutes past</b> every hour':'at the start of <b>every hour</b>';
  else if(/^\*\/\d+$/.test(s[1])&&c.m.list.length===1)t='every <b>'+s[1].slice(2)+' hours</b> at minute '+c.m.list[0];
  else if(c.m.list.length*c.h.list.length<=6)t='at <b>'+join(c.h.list.map(function(h){return c.m.list.map(function(m){return two(h)+':'+two(m)}).join(', ')}))+'</b>';else t='at minutes '+join(c.m.list)+' of hours '+join(c.h.list);
  var day='';if(!c.dow.any&&c.dom.any){var dl=c.dow.list;day=dl.join()==='1,2,3,4,5'?' on <b>weekdays</b>':dl.join()==='0,6'?' on <b>weekends</b>':' on <b>'+join(dl.map(function(x){return DN[x]}))+'</b>';}
  else if(!c.dom.any){day=' on day <b>'+join(c.dom.list)+'</b> of the month';if(!c.dow.any)day+=' and on '+join(c.dow.list.map(function(x){return DN[x]}));}else if(!(c.m.any&&c.h.any)&&!/^\*\//.test(s[0])&&!/^\*\//.test(s[1])&&!(c.h.any))day=' <b>every day</b>';
  var mon=c.mon.any?'':' in <b>'+join(c.mon.list.map(function(x){return MN[x-1]}))+'</b>';return t.charAt(0).toUpperCase()+t.slice(1)+day+mon+'.';}
function pbCron(el){var f=el.querySelectorAll('.pb-cron__fields input'),ex=el.querySelector('[data-cron-expr]'),hu=el.querySelector('.pb-cron__human'),nx=el.querySelector('.pb-cron__next'),pre=el.querySelectorAll('[data-cron-preset] input'),n=+(el.dataset.next||5);
  var P={hourly:'0 * * * *',daily:'0 3 * * *',weekly:'0 3 * * 0',monthly:'0 3 1 * *'};
  function fmt(d){return d.toLocaleDateString(pbLocale(),{weekday:'short',year:'numeric',month:'2-digit',day:'2-digit'})+' '+d.toTimeString().slice(0,5);}
  function rel(d){var m=Math.round((d-Date.now())/6e4);return m<60?'in '+m+' min':m<1440?'in '+Math.round(m/60)+' h':'in '+Math.round(m/1440)+' d';}
  function run(expr,from){try{var c=pbCronParse(expr);el.removeAttribute('data-invalid');hu.innerHTML=pbCronHuman(c),pbStyled(hu);nx.innerHTML=pbCronNext(c,new Date(),n).map(function(d){return '<li><span>'+fmt(d)+'</span><span>'+rel(d)+'</span></li>'}).join(''),pbStyled(nx);
      if(from!=='fields'){var p=c.src;f.forEach(function(i,k){i.value=p[k];i.removeAttribute('aria-invalid')});}if(from!=='expr'&&ex)ex.value=c.src.join(' ');
      var hit=null;for(var k in P)if(P[k]===c.src.join(' '))hit=k;pre.forEach(function(i){i.checked=i.value===(hit||'custom')});pbEmit(el,'pb:change',c.src.join(' '));}
    catch(e){el.setAttribute('data-invalid','');hu.textContent=typeof e==='string'?e:pbStrings.cronInvalid;nx.innerHTML='',pbStyled(nx);}}
  f.forEach(function(i){i.addEventListener('input',function(){run(Array.from(f).map(function(x){return x.value.trim()||'*'}).join(' '),'fields');});});
  if(ex)ex.addEventListener('input',function(){run(ex.value,'expr');});
  pre.forEach(function(i){i.addEventListener('change',function(){if(i.checked&&P[i.value])run(P[i.value]);});});
  run((ex&&ex.value)||el.dataset.cron||'0 3 * * *');}

/* Storage bar: hovering a segment or legend row highlights the pair. */
function pbStorage(el){var bar=el.querySelector('.pb-storage__bar'),segs=bar.querySelectorAll('span[data-key]'),rows=el.querySelectorAll('.pb-storage__legend li[data-key]');
  function hl(k){bar.toggleAttribute('data-hover',!!k);segs.forEach(function(s){s.toggleAttribute('data-hover',s.dataset.key===k)});rows.forEach(function(r){r.toggleAttribute('data-hover',r.dataset.key===k)});}
  [].concat(Array.from(segs),Array.from(rows)).forEach(function(x){x.addEventListener('mouseenter',function(){hl(x.dataset.key)});x.addEventListener('mouseleave',function(){hl(null)});});}

/* Rack: devices are toggle buttons; selecting one fires select with the device. */
function pbRack(el){el.querySelectorAll('.pb-rack__dev').forEach(function(d){var sp=+(d.dataset.span||1);d.style.setProperty('--span',sp);d.style.setProperty('--at',(+el.dataset.units||12)-(+d.dataset.u)-sp+2);});var devs=el.querySelectorAll('.pb-rack__dev:not([data-kind="blank"])'),rail=el.querySelectorAll('.pb-rack__rail'),u=+el.dataset.units||12;
  el.querySelector('.pb-rack__slots').style.setProperty('--units',u);el.style.setProperty('--units',u);
  rail.forEach(function(r){var h='';for(var i=u;i>=1;i--)h+='<span>'+i+'</span>';r.innerHTML=h,pbStyled(r);r.setAttribute('aria-hidden','true');});
  devs.forEach(function(d){if(!d.hasAttribute('aria-label'))d.setAttribute('aria-label',pbParts(d)+(d.dataset.status&&pbStrings.status[d.dataset.status]?', '+pbStrings.status[d.dataset.status]:''));d.setAttribute('aria-pressed','false');d.addEventListener('click',function(){var on=d.getAttribute('aria-pressed')!=='true';devs.forEach(function(x){x.setAttribute('aria-pressed','false')});d.setAttribute('aria-pressed',on);pbEmit(el,'pb:select',on?d:null);});});}
/* Log explorer: Loki-style stream labels. JSON {lines:[{t, labels:{...}, line}], matchers:[{k,op,v}]}. el.pbAppend(line) streams more. */
function pbLogX(el){var D=JSON.parse((el.querySelector('script[type="application/json"]')||{}).textContent||'{}'),lines=(D.lines||[]).slice(),M=(D.matchers||[]).slice(),uid=0,open={},lvOn={debug:true,info:true,warn:true,error:true},max=+(el.dataset.max||2000);
  lines.forEach(function(l){l.id=uid++;});
  var body=el.querySelector('.pb-log__body'),box=el.querySelector('.pb-logx__matchers'),add=el.querySelector('.pb-logx__add'),br=el.querySelector('.pb-logx__browser'),brBtn=el.querySelector('[data-logx-labels]'),lf=el.querySelector('[data-logx-line]'),ops=el.querySelectorAll('[data-logx-op] input'),bars=el.querySelector('.pb-logx__bars'),vfoot=el.querySelector('.pb-logx__volfoot'),common=el.querySelector('.pb-logx__common'),code=el.querySelector('.pb-logx__logql code'),cnt=el.querySelector('[data-log-count]'),cp=el.querySelector('[data-logx-copy]');
  var LV=['error','warn','info','debug'],LC={error:'var(--down)',warn:'var(--warn)',info:'var(--info)',debug:'var(--line-strong)'};
  function lvl(l){var v=(l.labels.level||l.labels.detected_level||'info').toLowerCase();return v==='warning'?'warn':v==='err'?'error':LV.indexOf(v)<0?'info':v;}
  function mOk(l,m){var v=l.labels[m.k];if(m.op==='='||m.op==='!='){var r=(v==null?'':v)===m.v;return m.op==='='?r:!r;}var re;try{re=new RegExp('^(?:'+m.v+')$');}catch(e){return true;}var r2=re.test(v==null?'':v);return m.op==='=~'?r2:!r2;}
  function op(){var o='|=';ops.forEach(function(i){if(i.checked)o=i.value});return o;}
  function lineOk(l){var q=lf?lf.value:'';if(!q)return true;var o=op();if(o==='|=')return l.line.indexOf(q)>=0;if(o==='!=')return l.line.indexOf(q)<0;try{var r=new RegExp(q);return o==='|~'?r.test(l.line):!r.test(l.line);}catch(e){return true;}}
  function stream(l){return M.every(function(m){return mOk(l,m)});}
  function hue(k){var h=0;for(var i=0;i<k.length;i++)h=(h*31+k.charCodeAt(i))>>>0;return h%4+1;}
  function q(s){return '"'+String(s).replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"';}
  function tm(t){var d=new Date(t);return d.toTimeString().slice(0,8)+'.'+String(d.getMilliseconds()).padStart(3,'0');}
  function logql(){var s='{'+M.map(function(m){return m.k+m.op+q(m.v)}).join(', ')+'}';if(lf&&lf.value)s+=' '+op()+' '+q(lf.value);var off=LV.filter(function(v){return !lvOn[v]});if(off.length)s+=' | level=~'+q(LV.filter(function(v){return lvOn[v]}).join('|'));return s;}
  function vals(k){var m=M.filter(function(x){return x.k===k&&(x.op==='='||x.op==='=~')})[0];return m?(m.op==='='?[m.v]:m.v.split('|')):[];}
  function negs(k){return M.filter(function(x){return x.k===k&&x.op==='!='}).map(function(x){return x.v});}
  function toggle(k,v,neg){if(neg){var i=-1;M.forEach(function(x,j){if(x.k===k&&x.op==='!='&&x.v===v)i=j});if(i>=0)M.splice(i,1);else{M=M.filter(function(x){return !(x.k===k&&x.op==='='&&x.v===v)});M.push({k:k,op:'!=',v:v});}}
    else{var vs=vals(k),at=vs.indexOf(v);if(at>=0)vs.splice(at,1);else vs.push(v);var pos=-1;M.forEach(function(x,j){if(x.k===k&&(x.op==='='||x.op==='=~'))pos=j});var nm=vs.length===1?{k:k,op:'=',v:vs[0]}:vs.length?{k:k,op:'=~',v:vs.join('|')}:null;if(pos>=0){if(nm)M[pos]=nm;else M.splice(pos,1);}else if(nm)M.push(nm);M=M.filter(function(x){return !(x.k===k&&x.op==='!='&&x.v===v)});}
    render();}
  function chips(){box.querySelectorAll('.pb-logx__m').forEach(function(c){c.remove()});M.forEach(function(m,i){var c=document.createElement('span');c.className='pb-logx__m';if(m.op[0]==='!')c.setAttribute('data-neg','');
    c.innerHTML='<span class="pb-logx__k">'+pbEsc(m.k)+'</span><button type="button" class="pb-logx__op" title="Change operator (= != =~ !~)" aria-label="Operator '+m.op+', change">'+m.op+'</button><span class="pb-logx__v">'+pbEsc(q(m.v))+'</span><button type="button" class="pb-qf__x" aria-label="Remove '+pbEsc(m.k+m.op+m.v)+'"><span class="pb-icon pb-icon--close"></span></button>',pbStyled(c);
    c.querySelector('.pb-logx__op').addEventListener('click',function(){var O=['=','!=','=~','!~'];m.op=O[(O.indexOf(m.op)+1)%4];render();});
    c.querySelector('.pb-qf__x').addEventListener('click',function(){M.splice(i,1);render();add.focus();});box.insertBefore(c,add);});}
  function browser(){if(!br||br.hidden)return;var K={};lines.forEach(function(l){for(var k in l.labels){(K[k]=K[k]||{})[l.labels[k]]=(K[k][l.labels[k]]||0)+1;}});
    br.innerHTML=Object.keys(K).sort().map(function(k){var vs=vals(k),ng=negs(k);return '<div class="pb-logx__bk"><span title="'+pbEsc(k)+'">'+pbEsc(k)+'</span><div class="pb-logx__vals">'+Object.keys(K[k]).sort(function(a,b){return K[k][b]-K[k][a]}).slice(0,24).map(function(v){return '<button type="button" class="pb-logx__val" data-k="'+pbEsc(k)+'" data-v="'+pbEsc(v)+'" aria-pressed="'+(vs.indexOf(v)>=0)+'"'+(ng.indexOf(v)>=0?' data-neg':'')+' title="Alt-click to exclude">'+pbEsc(v)+'<small>'+K[k][v]+'</small></button>'}).join('')+'</div></div>'}).join(''),pbStyled(br);}
  function render(){var ae=document.activeElement,fl=body.contains(ae)?ae.closest('.pb-log__line'):null,fid=fl?fl.dataset.id:null,fb=fl&&ae!==fl?[].indexOf.call(fl.querySelectorAll('button'),ae):-1,
      stick=body.scrollHeight-body.scrollTop-body.clientHeight<24,S=lines.filter(function(l){return stream(l)&&lineOk(l)}),V=S.filter(function(l){return lvOn[lvl(l)]});
    chips();browser();if(code)code.textContent=logql();
    // common labels
    var keys={};V.forEach(function(l){for(var k in l.labels)keys[k]=1;});var com={};Object.keys(keys).forEach(function(k){if(k==='level')return;var v0=V[0]&&V[0].labels[k];if(V.length>1&&V.every(function(l){return l.labels[k]===v0}))com[k]=v0;});
    if(common){var ck=Object.keys(com);common.hidden=!ck.length;common.innerHTML='<span>common labels</span>'+ck.map(function(k){return '<button type="button" class="pb-log__tag" data-c="'+hue(k)+'" data-k="'+pbEsc(k)+'" data-v="'+pbEsc(com[k])+'">'+pbEsc(k)+'=<b>'+pbEsc(com[k])+'</b></button>'}).join(''),pbStyled(common);}
    var show=el.dataset.tags?el.dataset.tags.split(','):null;if(!show){var dv={};V.forEach(function(l){for(var k in l.labels)if(k!=='level'&&!(k in com))(dv[k]=dv[k]||{})[l.labels[k]]=1;});show=Object.keys(dv).sort(function(a,b){return Object.keys(dv[b]).length-Object.keys(dv[a]).length}).slice(0,+(el.dataset.tagCount||2));}
    var h='';V.slice(-1000).forEach(function(l){var L=lvl(l),tags=show.filter(function(k){return k in l.labels&&!(k in com)}).map(function(k){return '<button type="button" tabindex="-1" class="pb-log__tag" data-c="'+hue(k)+'" data-k="'+pbEsc(k)+'" data-v="'+pbEsc(l.labels[k])+'" title="Filter '+pbEsc(k)+'='+pbEsc(l.labels[k])+' (Alt to exclude)">'+pbEsc(k)+'=<b>'+pbEsc(l.labels[k])+'</b></button>'}).join('');
      var qv=lf&&lf.value&&op()==='|='?lf.value:'',msg=pbEsc(l.line);if(qv){var i=l.line.indexOf(qv);if(i>=0)msg=pbEsc(l.line.slice(0,i))+'<mark>'+pbEsc(qv)+'</mark>'+pbEsc(l.line.slice(i+qv.length));}
      h+='<div class="pb-log__line" tabindex="-1" data-level="'+L+'" data-id="'+l.id+'" data-open="'+!!open[l.id]+'"><button type="button" tabindex="-1" class="pb-log__time pb-logx__toggle" aria-expanded="'+!!open[l.id]+'" title="Show labels">'+tm(l.t)+'</button><span class="pb-log__lvl">'+L+'</span><span class="pb-log__msg">'+(tags?'<span class="pb-log__tags">'+tags+'</span>':'')+msg+'</span></div>';
      if(open[l.id])h+='<div class="pb-log__detail"><table>'+Object.keys(l.labels).sort().map(function(k){return '<tr><td>'+pbEsc(k)+'</td><td>'+pbEsc(l.labels[k])+'</td><td><button type="button" class="pb-btn pb-btn--ghost pb-btn--sm" data-k="'+pbEsc(k)+'" data-v="'+pbEsc(l.labels[k])+'" title="Filter for value" aria-label="Filter for '+pbEsc(k)+'='+pbEsc(l.labels[k])+'">+</button><button type="button" class="pb-btn pb-btn--ghost pb-btn--sm" data-k="'+pbEsc(k)+'" data-v="'+pbEsc(l.labels[k])+'" data-neg title="Filter out value" aria-label="Filter out '+pbEsc(k)+'='+pbEsc(l.labels[k])+'">−</button></td></tr>'}).join('')+'</table><div class="pb-toolbar pb-logx__acts"><button type="button" class="pb-btn pb-btn--sm" data-copyline="'+l.id+'"><span class="pb-icon pb-icon--copy"></span><span>'+pbEsc(pbStrings.copyLine)+'</span></button><span class="pb-log__time">'+new Date(l.t).toISOString()+'</span></div></div>';});
    body.innerHTML=h||'<div class="pb-log__empty">No lines match '+pbEsc(logql())+'</div>',pbStyled(body);if(cnt)cnt.textContent=pbT('nOfLines',{n:pbNum(V.length),total:pbNum(lines.length)});
    // volume
    if(bars){var n=+(el.dataset.buckets||48),t0=Infinity,t1=-Infinity;lines.forEach(function(l){if(l.t<t0)t0=l.t;if(l.t>t1)t1=l.t;});var span=Math.max(1,t1-t0),B=[];for(var i=0;i<n;i++)B.push({error:0,warn:0,info:0,debug:0});
      S.forEach(function(l){var b=Math.min(n-1,Math.floor((l.t-t0)/span*n));B[b][lvl(l)]++;});var mx=Math.max.apply(null,B.map(function(b){return LV.reduce(function(a,v){return a+(lvOn[v]?b[v]:0)},0)}).concat([1]));
      bars.innerHTML=B.map(function(b,i){var tot=LV.reduce(function(a,v){return a+(lvOn[v]?b[v]:0)},0);return '<span title="'+tm(t0+span*i/n).slice(0,8)+' · '+tot+' lines">'+['debug','info','warn','error'].map(function(v){return lvOn[v]&&b[v]?'<i data-style="--v:'+(b[v]/mx*100).toFixed(1)+'%;--c:'+LC[v]+'"></i>':''}).join('')+'</span>'}).join(''),pbStyled(bars);
      var C={};LV.forEach(function(v){C[v]=S.filter(function(l){return lvl(l)===v}).length});
      vfoot.innerHTML='<span>'+tm(t0).slice(0,5)+'–'+tm(t1).slice(0,5)+'</span>'+LV.map(function(v){return '<button type="button" class="pb-logx__lv" data-lv="'+v+'" aria-pressed="'+lvOn[v]+'"><i data-style="--c:'+LC[v]+'"></i>'+v+' '+C[v]+'</button>'}).join(''),pbStyled(vfoot);}
    var keep=body.querySelector('.pb-log__line[data-id="'+(fid!=null?fid:cur)+'"]');lineKeys.sync(keep);
    if(fid!=null&&keep){var fb2=fb>=0?keep.querySelectorAll('button')[fb]:null;(fb2||keep).focus({preventScroll:true});}
    if(stick)body.scrollTop=body.scrollHeight;}
  el.addEventListener('click',function(e){var t=e.target.closest('[data-k][data-v]');if(t){e.stopPropagation();toggle(t.dataset.k,t.dataset.v,e.altKey||t.hasAttribute('data-neg'));return;}
    var lvb=e.target.closest('[data-lv]');if(lvb){lvOn[lvb.dataset.lv]=!lvOn[lvb.dataset.lv];if(!LV.some(function(v){return lvOn[v]}))lvOn[lvb.dataset.lv]=true;render();return;}
    var cl=e.target.closest('[data-copyline]');if(cl){var L=lines.filter(function(x){return x.id==cl.dataset.copyline})[0];if(L&&navigator.clipboard)navigator.clipboard.writeText(L.line).then(function(){cl.lastChild.textContent=pbStrings.copied;pbAnnounce(pbStrings.copied);},function(){});return;}
    var ln=e.target.closest('.pb-log__line');if(ln&&!getSelection().toString()){var id=+ln.dataset.id,tg=e.target.closest('.pb-logx__toggle');open[id]=!open[id];var keep=body.scrollTop;render();body.scrollTop=keep;if(tg){var n=body.querySelector('[data-id="'+id+'"] .pb-logx__toggle');if(n)n.focus();}}});
  body.addEventListene
  if(add)add.addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();var m=add.value.trim().match(/^([A-Za-z_][\w]*)\s*(=~|!~|!=|=)\s*"?(.*?)"?$/);if(!m){add.setAttribute('aria-invalid','true');return;}add.removeAttribute('aria-invalid');M.push({k:m[1],op:m[2],v:m[3]});add.value='';render();}
    else if(e.key==='Backspace'&&!add.value&&M.length){var x=M.pop();add.value=x.k+x.op+q(x.v);e.preventDefault();render();}else add.removeAttribute('aria-invalid');});
  if(brBtn)brBtn.addEventListener('click',function(){br.hidden=!br.hidden;brBtn.setAttribute('aria-expanded',!br.hidden);browser();});
  if(lf){var tmr;lf.addEventListener('input',function(){clearTimeout(tmr);tmr=setTimeout(render,120);});}ops.forEach(function(i){i.addEventListener('change',render)});
  if(cp)cp.addEventListener('click',function(){if(navigator.clipboard)navigator.clipboard.writeText(logql()).then(function(){var s=cp.querySelector('span:not(.pb-icon)');if(s){s.textContent=pbStrings.copied;pbAnnounce(pbStrings.copied);setTimeout(function(){s.textContent=pbStrings.copyLogQL},1400);}},function(){});});
  /* Keyboard: the lines are one tab stop (↑/↓, Home/End move between lines). Enter on a line moves into its time toggle and tags (←/→ between
     them, Esc back to the line); Space toggles the line's labels. */
  var cur=null,lineKeys;body.removeAttribute('tabindex');
  body.addEventListener('focusin',function(e){var ln=e.target.closest&&e.target.closest('.pb-log__line');if(ln)cur=ln.dataset.id;});
  body.addEventListener('keydown',function(e){var t=e.target,ln=t.closest&&t.closest('.pb-log__line');if(!ln||e.altKey||e.ctrlKey||e.metaKey)return;var B=[].slice.call(ln.querySelectorAll('button'));
    if(t===ln){if(e.key==='Enter'&&B[0]){e.preventDefault();B[0].focus();}else if(e.key===' '){e.preventDefault();var tg=ln.querySelector('.pb-logx__toggle');if(tg)tg.click();}return;}
    var i=B.indexOf(t);if(i<0)return;
    if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();var n=B[Math.max(0,Math.min(B.length-1,i+(e.key==='ArrowRight'?1:-1)))];n.focus();}
    else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();ln.focus();}
    else if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();ln.focus();}},true);
  lineKeys=pbListKeys(body,{selector:'.pb-log__line',roving:true,wrap:false});
  /* Pause (WCAG 2.2.2): new lines wait while paused and arrive on Resume. */
  var pz=el.querySelector('[data-logx-pause]'),held=[];
  if(pz)pz.addEventListener('click',function(){var p=!el.hasAttribute('data-paused');el.toggleAttribute('data-paused',p);pz.setAttribute('aria-pressed',p);
    var ic=pz.querySelector('.pb-icon');if(ic)ic.className='pb-icon pb-icon--'+(p?'play':'pause');var lb=pz.querySelector('span:not(.pb-icon)');if(lb)lb.textContent=p?pbStrings.resume:pbStrings.pause;
    var lv=el.querySelector('.pb-log__live');if(lv)lv.lastChild.textContent=p?pbStrings.paused:pbStrings.live;
    if(!p&&held.length){held.forEach(function(l){lines.push(l);});held=[];while(lines.length>max)lines.shift();render();}});
  el.pbAppend=function(l){l.id=uid++;if(el.hasAttribute('data-paused')){held.push(l);if(pz){var lb=pz.querySelector('span:not(.pb-icon)');if(lb)lb.textContent=pbStrings.resume+' · '+pbT('nNew',{n:pbNum(held.length)});}return;}lines.push(l);if(lines.length>max)lines.shift();render();};
  el.pbQuery=logql;render();body.scrollTop=body.scrollHeight;}
function pbJSONData(el){var s=el.querySelector('script[type="application/json"]');return s?JSON.parse(s.textContent):{};}
function pbNice(max,n){n=n||4;if(!(max>0))return {max:1,step:1/n};var raw=max/n,p=Math.pow(10,Math.floor(Math.log10(raw))),f=raw/p,st=(f<=1?1:f<=2?2:f<=2.5?2.5:f<=5?5:10)*p;return {max:st*Math.ceil(max/st),step:st};}
function pbFmtN(v){return Math.abs(v)>=1000?(v/1000).toFixed(v%1000?1:0)+'k':String(Math.round(v*100)/100);}

/* Calendar heatmap: JSON {end, values (oldest first; numbers or "ok"|"warn"|"down"|null), unit} */
function pbHeat(el){var D=pbJSONData(el),vals=D.values||[],end=D.end?new Date(D.end+'T12:00:00'):new Date(),unit=D.unit||'',n=vals.length,start=new Date(end);start.setDate(start.getDate()-n+1);
  var lead=start.getDay(),nums=vals.filter(function(v){return typeof v==='number'&&v>0}).sort(function(a,b){return a-b}),q=[.25,.5,.75].map(function(p){return nums[Math.floor(p*(nums.length-1))]||0});
  function lvl(v){if(!(v>0))return 0;return v<=q[0]?1:v<=q[1]?2:v<=q[2]?3:4;}
  var cells=[],months='',lastM=-1,DN=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'],W={ok:pbStrings.ok,warn:pbStrings.warning,down:pbStrings.failed};
  for(var i=0;i<lead;i++)cells.push('<span class="pb-heat__cell" data-future></span>');
  for(i=0;i<n;i++){var d=new Date(start);d.setDate(start.getDate()+i);var v=vals[i],col=Math.floor((i+lead)/7),lab=d.toLocaleDateString(pbLocale(),{weekday:'short',month:'short',day:'numeric'})+' · '+(typeof v==='number'?pbNum(v)+' '+unit:v?(W[v]||v):pbStrings.noData);
    if(d.getMonth()!==lastM&&d.getDate()<=7){months+='<span data-style="--w:'+col+'">'+d.toLocaleDateString(pbLocale(),{month:'short'})+'</span>';lastM=d.getMonth();}
    cells.push('<span class="pb-heat__cell" '+(typeof v==='number'?'data-l="'+lvl(v)+'"':v?'data-status="'+v+'"':'')+' data-i="'+i+'" data-label="'+pbEsc(lab)+'"></span>');}
  var status=vals.some(function(v){return typeof v==='string'}),legend=status?'<span class="pb-heat__legend"><span class="pb-heat__cell" data-status="ok"></span>'+pbEsc(pbStrings.ok)+' <span class="pb-heat__cell pb-heat__cell--gap" data-status="warn"></span>'+pbEsc(pbStrings.warning)+' <span class="pb-heat__cell pb-heat__cell--gap" data-status="down"></span>'+pbEsc(pbStrings.failed)+'</span>':'<span class="pb-heat__legend">'+pbEsc(pbStrings.less)+' <span class="pb-heat__cell"></span><span class="pb-heat__cell" data-l="1"></span><span class="pb-heat__cell" data-l="2"></span><span class="pb-heat__cell" data-l="3"></span><span class="pb-heat__cell" data-l="4"></span> '+pbEsc(pbStrings.more)+'</span>';
  var tot=nums.reduce(function(a,b){return a+b},0),sum=status?pbT('heatSumStatus',{down:vals.filter(function(v){return v==='down'}).length,warn:vals.filter(function(v){return v==='warn'}).length,n:n}):pbT('heatSum',{total:pbFmtN(tot),unit:unit,n:n});
  el.innerHTML='<div class="pb-heat__scroll"><div class="pb-heat__wrap"><span></span><div class="pb-heat__months">'+months+'</div><div class="pb-heat__days"><span></span><span>Mon</span><span></span><span>Wed</span><span></span><span>Fri</span><span></span></div><div class="pb-heat__grid" tabindex="0" role="img" aria-label="'+pbEsc((D.label||pbStrings.activity)+': '+sum+'. '+pbStrings.heatHelp)+'">'+cells.join('')+'</div></div></div><div class="pb-heat__foot"><span class="pb-heat__readout" aria-live="polite">'+pbEsc(sum)+'</span>'+legend+'</div>',pbStyled(el);
  var g=el.querySelector('.pb-heat__grid'),ro=el.querySelector('.pb-heat__readout'),act=n-1,all=g.querySelectorAll('[data-i]');
  function show(i){all.forEach(function(c){c.removeAttribute('data-active')});var c=all[i];if(!c)return;c.setAttribute('data-active','');ro.textContent=c.dataset.label;act=i;}
  g.addEventListener('mouseover',function(e){var c=e.target.closest('[data-i]');if(c)show(+c.dataset.i);});
  g.addEventListener('mouseleave',function(){all.forEach(function(c){c.removeAttribute('data-active')});ro.textContent=sum;});
  g.addEventListener('keydown',function(e){var k={ArrowLeft:-7,ArrowRight:7,ArrowUp:-1,ArrowDown:1}[e.key];if(k==null)return;e.preventDefault();show(Math.max(0,Math.min(n-1,act+k)));});
  g.addEventListener('focus',function(){show(act);});g.addEventListener('blur',function(){all.forEach(function(c){c.removeAttribute('data-active')});ro.textContent=sum;});
  var sc=el.querySelector('.pb-heat__scroll');sc.scrollLeft=sc.scrollWidth;pbScroller(sc,D.label||pbStrings.activity);}

/* Dial: data-value, data-min, data-max, data-warn, data-down, data-unit */
function pbDial(el){var v=+el.dataset.value,mn=+(el.dataset.min||0),mx=+(el.dataset.max||100),w=el.dataset.warn,dn=el.dataset.down,u=el.dataset.unit||'',L=Math.PI*80,f=Math.max(0,Math.min(1,(v-mn)/(mx-mn)));
  var st=dn!=null&&v>=+dn?'down':w!=null&&v>=+w?'warn':'';st?el.setAttribute('data-status',st):el.removeAttribute('data-status');
  function pt(x,r){var a=Math.PI*(1-(x-mn)/(mx-mn));return [100+r*Math.cos(a),100-r*Math.sin(a)];}
  var ticks=[w,dn].filter(function(t){return t!=null}).map(function(t){var a=pt(+t,70),b=pt(+t,90);return '<line class="pb-dial__tick" x1="'+a[0].toFixed(1)+'" y1="'+a[1].toFixed(1)+'" x2="'+b[0].toFixed(1)+'" y2="'+b[1].toFixed(1)+'"/>'}).join('');
  var svg='<svg viewBox="0 0 200 118" role="img" aria-label="'+pbEsc(pbParts(el.querySelector('figcaption'))+', '+pbT('valueOf',{v:pbNum(v)+u,max:pbNum(mx)+u}))+'"><path class="pb-dial__track" d="M20 100 A80 80 0 0 1 180 100"/><path class="pb-dial__fill" d="M20 100 A80 80 0 0 1 180 100" stroke-dasharray="'+L.toFixed(1)+'" stroke-dashoffset="'+(L*(1-f)).toFixed(1)+'"/>'+ticks+'<text class="pb-dial__value" x="100" y="92">'+pbFmtN(v)+'<tspan class="pb-dial__unit" dx="2">'+pbEsc(u)+'</tspan></text><text class="pb-dial__range" x="20" y="116" text-anchor="middle">'+mn+'</text><text class="pb-dial__range" x="180" y="116" text-anchor="middle">'+mx+'</text></svg>';
  var old=el.querySelector('svg');if(old)old.remove();el.insertAdjacentHTML('afterbegin',svg),pbStyled(el);
  var cap=el.querySelector('figcaption'),s=cap&&cap.querySelector('.pb-status');if(s)s.remove();
  if(cap&&st){cap.insertAdjacentHTML('beforeend','<small class="pb-status" data-status="'+st+'"><span class="pb-icon"></span>'+pbEsc(pbT(st==='down'?'gaugeDown':'gaugeWarn',{v:(st==='down'?dn:w)+u}))+'</small>'),pbStyled(cap);}
  el.pbSet=function(x){el.dataset.value=x;pbDial(el);};}

/* Donut: legend li[data-value] with --c; data-total-label */
function pbDonut(el){var lis=Array.from(el.querySelectorAll('.pb-donut__legend li')),vals=lis.map(function(l){return +l.dataset.value}),tot=vals.reduce(function(a,b){return a+b},0),C=2*Math.PI*60,off=0,gap=lis.length>1?2:0,h='';
  lis.forEach(function(l,i){var len=tot?vals[i]/tot*C:0;h+='<circle class="pb-donut__seg" data-i="'+i+'" cx="74" cy="74" r="60" data-style="stroke:'+l.style.getPropertyValue('--c')+'" stroke-dasharray="'+Math.max(0,len-gap).toFixed(2)+' '+(C-Math.max(0,len-gap)).toFixed(2)+'" stroke-dashoffset="'+(-off).toFixed(2)+'"/>';off+=len;
    var p=l.querySelector('[data-pct]');if(p)p.textContent=(tot?Math.round(vals[i]/tot*100):0)+'%';l.dataset.i=i;});
  var hole=el.querySelector('.pb-donut__hole');hole.innerHTML='<svg viewBox="0 0 148 148" aria-hidden="true"><circle cx="74" cy="74" r="60" fill="none" stroke="var(--surface-sunk)" stroke-width="18"/>'+h+'</svg><div class="pb-donut__center"><b>'+pbEsc(el.dataset.total||pbFmtN(tot))+'</b><span>'+pbEsc(el.dataset.totalLabel||pbStrings.total)+'</span></div>',pbStyled(hole);
  function hl(i){el.toggleAttribute('data-hover',i!=null);el.querySelectorAll('[data-i]').forEach(function(x){x.toggleAttribute('data-hover',i!=null&&x.dataset.i==i)});}
  el.querySelectorAll('[data-i]').forEach(function(x){x.addEventListener('mouseenter',function(){hl(x.dataset.i)});x.addEventListener('mouseleave',function(){hl(null)});});}

/* Bars: JSON {series:[{name,c}], cats:[], values:[[per cat] per series], unit, h} ; .pb-bars--h for horizontal */
function pbBars(el){var D=pbJSONData(el),S=D.series||[],cats=D.cats||[],V=D.values||[],u=D.unit?' '+D.unit:'',tot=cats.map(function(_,j){return S.reduce(function(a,_,i){return a+(+V[i][j]||0)},0)}),nice=pbNice(Math.max.apply(null,tot.concat([0])),D.ticks||4),old=el.querySelector('.pb-bars__plot,.pb-bars__rows');if(old)old.remove();
  var leg=S.length>1?'<div class="pb-legend pb-legend--box">'+S.map(function(s){return '<span><i data-style="--c:'+s.c+'"></i>'+pbEsc(s.name)+'</span>'}).join('')+'</div>':'';
  if(el.classList.contains('pb-bars--h')){var M=D.max||Math.max.apply(null,tot);var r='<div class="pb-bars__rows">'+cats.map(function(c,j){return '<div class="pb-bars__row" title="'+pbEsc(c)+': '+S.map(function(s,i){return s.name+' '+V[i][j]+u}).join(', ')+'"><span>'+pbEsc(c)+'</span><span class="pb-bars__track">'+S.map(function(s,i){return '<span class="pb-bars__seg" data-style="--v:'+(V[i][j]/M*100).toFixed(2)+'%;--c:'+s.c+'"></span>'}).join('')+'</span><span class="pb-bars__val">'+pbFmtN(tot[j])+u+'</span></div>'}).join('')+'</div>';
    el.insertAdjacentHTML('beforeend',r+(leg&&!el.querySelector('.pb-legend')?leg:'')),pbStyled(el);return;}
  var y='',grid='';for(var t=0;t<=nice.max+1e-9;t+=nice.step){var at=(t/nice.max*100).toFixed(2)+'%';y+='<span data-style="--at:'+at+'">'+pbFmtN(t)+'</span>';if(t>0)grid+='<i class="pb-bars__grid" data-style="--at:'+at+'"></i>';}
  var cols=cats.map(function(c,j){var tip='<span class="pb-bars__tip"><b>'+pbEsc(c)+'</b>'+S.map(function(s,i){return '<span class="pb-bars__tr"><i data-style="--c:'+s.c+'"></i>'+pbEsc(s.name)+'<span>'+pbFmtN(V[i][j])+u+'</span></span>'}).join('')+(S.length>1?'<span class="pb-bars__tr pb-bars__tr--total">'+pbEsc(pbStrings.total)+'<span>'+pbFmtN(tot[j])+u+'</span></span>':'')+'</span>';
    var tp=tot[j]/nice.max*100;return '<button type="button" class="pb-bars__col" data-style="--top:'+tp.toFixed(1)+'%"'+(tp>50?' data-tall'+(j>=cats.length/2?' data-flip':''):'')+(j<2?' data-edge-l':j>cats.length-3?' data-edge-r':'')+' aria-label="'+pbEsc(c+': '+S.map(function(s,i){return s.name+' '+V[i][j]+u}).join(', '))+'">'+S.map(function(s,i){return '<span class="pb-bars__seg" data-style="--v:'+(V[i][j]/nice.max*100).toFixed(2)+'%;--c:'+s.c+'"></span>'}).join('')+tip+'</button>';}).join('');
  var step=Math.ceil(cats.length/(D.labels||12));
  el.insertAdjacentHTML('beforeend','<div class="pb-bars__plot" data-style="--h:'+(D.h||180)+'px"><div class="pb-bars__y" aria-hidden="true">'+y+'</div><div class="pb-bars__area">'+grid+'<div class="pb-bars__cols">'+cols+'</div></div><div class="pb-bars__x" aria-hidden="true">'+cats.map(function(c,j){return '<span>'+(j%step?'':pbEsc(c))+'</span>'}).join('')+'</div></div>'+(leg&&!el.querySelector('.pb-legend')?leg:'')),pbStyled(el);pbBarKeys(el);}

/* Bars and histogram columns are one tab stop: ←/→ (↑/↓ too), Home/End move between them, like the heatmap's days. */
function pbBarKeys(el){/* The y labels are positioned absolutely, so the axis column is widened to its longest label ("1.5k" was clipped). */
  var y=el.querySelector('.pb-bars__y');if(y){var w=0;[].forEach.call(y.children,function(s){w=Math.max(w,s.getBoundingClientRect().width);});if(w)y.style.minWidth=Math.ceil(w)+'px';}
  var c=el.querySelector('.pb-bars__cols');if(c)pbListKeys(c,{selector:'.pb-bars__col',orientation:'both',roving:true,wrap:false});}

/* Histogram: JSON {bins:[[lo,hi,count]], unit, marks:[{at,label,status}], h, c} */
function pbHist(el){var D=pbJSONData(el),B=D.bins||[],u=D.unit||'',lo=B.length?B[0][0]:0,hi=B.length?B[B.length-1][1]:1,nice=pbNice(Math.max.apply(null,B.map(function(b){return b[2]}).concat([0]))),old=el.querySelector('.pb-bars__plot');if(old)old.remove();
  var y='',grid='';for(var t=0;t<=nice.max+1e-9;t+=nice.step){var at=(t/nice.max*100).toFixed(2)+'%';y+='<span data-style="--at:'+at+'">'+pbFmtN(t)+'</span>';if(t>0)grid+='<i class="pb-bars__grid" data-style="--at:'+at+'"></i>';}
  function pos(x){for(var k=0;k<B.length;k++){if(x<=B[k][1])return (k+Math.max(0,(x-B[k][0])/(B[k][1]-B[k][0])))/B.length*100;}return 100;}
  var marks=(D.marks||[]).map(function(m){return '<i class="pb-bars__mark"'+(m.status?' data-status="'+m.status+'"':'')+' data-style="--at:'+pos(m.at).toFixed(2)+'%"><span>'+pbEsc(m.label)+' '+pbFmtN(m.at)+u+'</span></i>'}).join('');
  var cols=B.map(function(b,j){return '<button type="button" class="pb-bars__col"'+(j<2?' data-edge-l':j>B.length-3?' data-edge-r':'')+' aria-label="'+b[0]+'–'+b[1]+u+': '+b[2]+'"><span class="pb-bars__seg" data-style="--v:'+(b[2]/nice.max*100).toFixed(2)+'%;--c:'+(D.c||'var(--chart-1)')+'"></span><span class="pb-bars__tip"><b>'+pbFmtN(b[0])+'–'+pbFmtN(b[1])+u+'</b><span class="pb-bars__tr">'+pbFmtN(b[2])+' '+pbEsc(D.countLabel||pbStrings.requests)+'</span></span></button>'}).join('');
  var step=Math.ceil(B.length/(D.labels||8));
  el.insertAdjacentHTML('beforeend','<div class="pb-bars__plot" data-style="--h:'+(D.h||160)+'px;margin-top:'+((D.marks||[]).length?18:0)+'px"><div class="pb-bars__y" aria-hidden="true">'+y+'</div><div class="pb-bars__area">'+grid+'<div class="pb-bars__cols">'+cols+'</div>'+marks+'</div><div class="pb-bars__x" aria-hidden="true">'+B.map(function(b,j){return '<span>'+(j%step?'':pbFmtN(b[0]))+'</span>'}).join('')+'</div></div>'),pbStyled(el);pbBarKeys(el);}

/* JSON / YAML viewer: script[type=application/json] holds the data. */
function pbJSON(el){var data=pbJSONData(el),body=el.querySelector('.pb-json__body'),pathEl=el.querySelector('.pb-json__path code'),depth=+(el.dataset.depth||2),mode=el.dataset.format||'json',cur='';
  function pth(p,k,arr){return arr?p+'['+k+']':(p?p+'.':'')+(/^[A-Za-z_$][\w$-]*$/.test(k)?k:'["'+k+'"]');}
  function yv(v){if(typeof v==='string')return /^[\w./:@-][\w ./:@-]*$/.test(v)&&!/^(true|false|null|yes|no|on|off|~|-?\d[\d.e+-]*)$/i.test(v)&&!/:\s|\s$/.test(v)&&!/^[\d:._-]+$/.test(v)?v:JSON.stringify(v);return String(v);}
  function leafV(v){var t=v===null?'z':typeof v==='string'?'s':typeof v==='number'?'n':'b',txt=mode==='yaml'?yv(v):JSON.stringify(v);return '<span class="pb-json__'+t+'" data-v>'+pbEsc(txt)+'</span>';}
  function key(k,arr){if(arr)return mode==='yaml'?'<span class="pb-json__p">- </span>':'';return '<span class="pb-json__k" data-k>'+pbEsc(mode==='yaml'?k:JSON.stringify(k))+'</span><span class="pb-json__p">: </span>';}
  function node(k,v,p,d,arr,last){var comma=mode==='json'&&!last?'<span class="pb-json__p">,</span>':'';
    if(v&&typeof v==='object'){var isA=Array.isArray(v),ks=Object.keys(v),o=isA?'[':'{',c=isA?']':'}',n=ks.length;
      if(!n)return '<div class="pb-json__leaf" data-path="'+pbEsc(p)+'">'+(k!=null?key(k,arr):'')+'<span class="pb-json__p">'+(mode==='yaml'?(isA?'[]':'{}'):o+c)+'</span>'+comma+'</div>';
      var kids=ks.map(function(kk,i){return node(kk,v[kk],p===''&&k==null?pth('',kk,isA):pth(p,kk,isA),d+1,isA,i===n-1)}).join('');
      return '<details'+(d<depth?' open':'')+' data-path="'+pbEsc(p)+'"><summary>'+(k!=null?key(k,arr):'')+(mode==='json'?'<span class="pb-json__p">'+o+'</span>':'')+'<span class="pb-json__count">'+pbEsc(pbT(isA?'nItems':'nKeys',{n:pbNum(n)},n))+(mode==='json'?' '+c:'')+'</span>'+(mode==='json'?'<span class="pb-json__close">'+comma+'</span>':'')+'</summary><div class="pb-json__kids">'+kids+'</div>'+(mode==='json'?'<div class="pb-json__end pb-json__end--kids"><span class="pb-json__p">'+c+'</span>'+comma+'</div>':'')+'</details>';}
    return '<div class="pb-json__leaf" data-path="'+pbEsc(p)+'">'+(k!=null?key(k,arr):'')+leafV(v)+comma+'</div>';}
  function render(){if(mode==='yaml'&&data&&typeof data==='object'&&Object.keys(data).length){var isA=Array.isArray(data),ks=Object.keys(data);body.innerHTML=ks.map(function(k,i){return node(k,data[k],pth('',k,isA),1,isA,i===ks.length-1)}).join(''),pbStyled(body);}else body.innerHTML=node(null,data,'',0,false,true),pbStyled(body);filter();}
  function filter(){var q=(el.querySelector('[data-json-search]')||{}).value;q=(q||'').trim().toLowerCase();body.querySelectorAll('mark').forEach(function(m){m.replaceWith(m.textContent)});body.querySelectorAll('[data-dim]').forEach(function(x){x.removeAttribute('data-dim')});if(!q){pbEmpty(body,'',false);return;}
    body.querySelectorAll('.pb-json__leaf').forEach(function(l){var hit=false;l.querySelectorAll('[data-k],[data-v]').forEach(function(s){var t=s.textContent,i=t.toLowerCase().indexOf(q);if(i>=0){hit=true;s.innerHTML=pbEsc(t.slice(0,i))+'<mark>'+pbEsc(t.slice(i,i+q.length))+'</mark>'+pbEsc(t.slice(i+q.length)),pbStyled(s);}});
      if(!hit)l.setAttribute('data-dim','');else{var p=l.parentElement;while(p&&p!==body){if(p.tagName==='DETAILS')p.open=true;p=p.parentElement;}}});
    pbEmpty(body,q,!body.querySelector('.pb-json__leaf:not([data-dim])'));}
  body.addEventListener('mouseover',function(e){var n=e.target.closest('[data-path]');if(n&&pathEl){cur=n.dataset.path;pathEl.textContent=cur||'(root)';}});
  body.addEventListener('focusin',function(e){var n=e.target.closest('[data-path]');if(n&&pathEl){cur=n.dataset.path;pathEl.textContent=cur||'(root)';}});
  el.querySelectorAll('[data-json-format] input').forEach(function(i){i.checked=i.value===mode;i.addEventListener('change',function(){if(i.checked){mode=i.value;render();}});});
  var ex=el.querySelector('[data-json-expand]'),co=el.querySelector('[data-json-collapse]'),cp=el.querySelector('[data-json-copy]'),cpp=el.querySelector('[data-json-copypath]'),sr=el.querySelector('[data-json-search]');
  if(ex)ex.addEventListener('click',function(){body.querySelectorAll('details').forEach(function(d){d.open=true})});
  if(co)co.addEventListener('click',function(){body.querySelectorAll('details').forEach(function(d,i){d.open=i===0})});
  function toYaml(v,ind){ind=ind||'';if(v&&typeof v==='object'){var isA=Array.isArray(v),ks=Object.keys(v);if(!ks.length)return isA?' []':' {}';return ks.map(function(k){var x=v[k],pre=isA?ind+'- ':ind+k+':';return x&&typeof x==='object'&&Object.keys(x).length?(isA?ind+'-\n'+toYaml(x,ind+'  ').replace(/^\n/,''):pre+'\n'+toYaml(x,ind+'  ')):pre+(isA?'':' ')+(x&&typeof x==='object'?toYaml(x).trim():yv(x));}).join('\n');}return yv(v);}
  function copy(t,b){(navigator.clipboard?navigator.clipboard.writeText(t):Promise.reject()).then(function(){var l=b.querySelector('span:not(.pb-icon)');pbAnnounce(pbStrings.copied);if(l){var o=l.textContent;l.textContent=pbStrings.copied;setTimeout(function(){l.textContent=o},1400);}},function(){});}
  if(cp)cp.addEventListener('click',function(){copy(mode==='yaml'?toYaml(data):JSON.stringify(data,null,2),cp);});
  if(cpp)cpp.addEventListener('click',function(){copy(cur,cpp);});
  if(sr)sr.addEventListener('input',filter);
  el.pbYaml=function(){return toYaml(data);};render();}

/* pbChartHover(svg, spec) adds a crosshair, dots and a tooltip to a hand-drawn SVG chart.
   spec: {axis:'x'|'y', pos:[coord per point], labels:[title per point], unit:'',
          series:[{name, c:'css color' or one per point, v:[values], at:[[x,y] per point], unit}], band: width of the hover column (optional)}
   Coordinates are in the SVG's viewBox units. Arrow keys move between points when the chart has focus. */
function pbChartHover(svg,S){function col(s,i){return Array.isArray(s.c)?s.c[i]:s.c;}var box=svg.parentNode,NS='http://www.w3.org/2000/svg',tip=box.querySelector(':scope > .pb-ts__tip'),u=S.unit||'',cur=-1,g;
  if(!tip){tip=document.createElement('div');tip.className='pb-ts__tip';box.appendChild(tip);}
  if(getComputedStyle(box).position==='static')box.style.position='relative';
  svg.setAttribute('tabindex','0');svg.setAttribute('role','img');svg.classList.add('pb-hoverable');
  function fmt(v){return typeof v==='number'?(Math.abs(v)>=100?Math.round(v):Math.round(v*10)/10).toLocaleString():v;}
  function show(i,say){if(i<0||i>=S.pos.length)return;cur=i;g=svg.querySelector('.pb-ts__hover');if(!g){g=document.createElementNS(NS,'g');g.setAttribute('class','pb-ts__hover');}svg.appendChild(g);
    var vb=svg.viewBox.baseVal,p=S.pos[i],h='';
    if(S.band)h+=S.axis==='y'?'<rect class="pb-hover-band" x="'+vb.x+'" y="'+(p-S.band/2)+'" width="'+vb.width+'" height="'+S.band+'"/>':'<rect class="pb-hover-band" x="'+(p-S.band/2)+'" y="'+vb.y+'" width="'+S.band+'" height="'+vb.height+'"/>';
    else h+='<line class="pb-ts__cross" x1="'+p+'" x2="'+p+'" y1="'+(S.top||vb.y)+'" y2="'+(S.bottom||vb.y+vb.height)+'"/>';
    S.series.forEach(function(s){if(s.at&&s.at[i]&&!S.band)h+='<circle class="pb-ts__dot" cx="'+s.at[i][0]+'" cy="'+s.at[i][1]+'" r="4" data-style="fill:'+col(s,i)+'"/>';});
    g.innerHTML=h;pbStyled(g);
    tip.innerHTML='<b>'+pbEsc(S.labels[i])+'</b>'+S.series.map(function(s){return '<span class="pb-bars__tr"><i data-style="--c:'+col(s,i)+'"></i>'+pbEsc(s.name)+'<span>'+fmt(s.v[i])+(s.unit!=null?s.unit:u)+'</span></span>'}).join('');
    pbStyled(tip);tip.setAttribute('data-show','');
    var r=svg.getBoundingClientRect(),br=box.getBoundingClientRect(),sx=r.width/vb.width,sy=r.height/vb.height,tw=tip.offsetWidth,th=tip.offsetHeight,
      a=S.series[0].at&&S.series[0].at[i]||[p,p],px=(S.axis==='y'?a[0]:p)*sx+r.left-br.left,py=(S.axis==='y'?p:Math.min.apply(0,S.series.map(function(s){return s.at&&s.at[i]?s.at[i][1]:vb.height/2})))*sy+r.top-br.top;
    var left=px+14+tw>br.width?px-14-tw:px+14,top=Math.max(0,Math.min(py-th/2,br.height-th));
    tip.style.left=left+'px';tip.style.top=top+'px';
    /* Arrow keys also speak the point, like the heatmap's read-out (the tooltip alone is silent). */
    if(say)pbAnnounce(S.labels[i]+': '+S.series.map(function(s){return s.name+' '+fmt(s.v[i])+(s.unit!=null?s.unit:u);}).join(', '));}
  function hide(){cur=-1;tip.removeAttribute('data-show');var e=svg.querySelector('.pb-ts__hover');if(e)e.remove();}
  function near(e){var m=svg.getScreenCTM();if(!m)return -1;var pt=svg.createSVGPoint();pt.x=e.clientX;pt.y=e.clientY;pt=pt.matrixTransform(m.inverse());var v=S.axis==='y'?pt.y:pt.x,b=-1,d=1e9;
    S.pos.forEach(function(p,i){var dd=Math.abs(p-v);if(dd<d){d=dd;b=i;}});return S.band&&d>S.band/2+4?-1:b;}
  svg.onpointermove=function(e){var i=near(e);if(i<0)hide();else if(i!==cur)show(i);};
  svg.onpointerleave=hide;svg.onblur=hide;
  svg.onkeydown=function(e){var n=S.pos.length;if(e.key==='ArrowRight'||e.key==='ArrowDown'){e.preventDefault();show(cur<0?0:Math.min(n-1,cur+1),true);}else if(e.key==='ArrowLeft'||e.key==='ArrowUp'){e.preventDefault();show(cur<0?n-1:Math.max(0,cur-1),true);}else if(e.key==='Escape')hide();};}
/* Interaction libs: shared helpers (strings, pbFmt, pbGuardUnload, key labels), bulk selection, query filter, sortable, shortcut sheet, upload queue, virtual list, section nav. */
Object.assign(pbStrings,Object.assign({bulkSelected:'{n} selected',bulkAllMatching:'All {n} matching selected',bulkSelectMatching:'Select all {n} matching',bulkOnlyPage:'Only this page',
  upqUploading:'Uploading {i} of {n}',upqProcessingN:'Processing {p}',upqAndDone:' · {d} done',upqPaused:'Paused · {i} of {n}',upqFailedDone:'{f} failed, {d} uploaded',upqDone:'{d} uploaded',upqNone:'No uploads',upqAlsoFailed:' · {f} failed',upqOf:'{a} of {b}',
  upqRetry:'Retry {name}',upqCancel:'Cancel {name}',upqRemove:'Remove {name}',upqWaiting:'waiting',upqUploaded:'uploaded',upqProcessing:'processing…',upqPausedWord:'paused',upqCanceledWord:'canceled',upqFailedWord:'Failed',upqLeft:'{t} left',upqSec:'{n} s',upqMin:'{n} min',
  pauseAll:'Pause all',resumeAll:'Resume all',keysTitle:'Keyboard shortcuts',keysFind:'Find a shortcut',keysNone:'No shortcut matches.',keysGeneral:'shortcuts',keysThen:'then',sortReorder:'Reorder {name}',sortGrabbed:'{name} grabbed. Position {i} of {n}. Use arrow keys to move, Space to drop, Escape to cancel.',sortDropped:'{name} dropped at position {i} of {n}.',sortCanceled:'Reorder canceled.',sortMoved:'{name}, position {i} of {n}.'},pbStrings));
/* Fills {name} placeholders in a pbStrings entry: pbFmt(pbStrings.bulkSelected, {n: 3}). */
function pbFmt(s,o){return String(s).replace(/\{(\w+)\}/g,function(_,k){return o&&o[k]!=null?o[k]:'';});}
/* One beforeunload listener for every guard. pbGuardUnload(owner, test): test() returns true while leaving would lose work. An entry drops out
   once owner has left the DOM; the call returns a function that removes it sooner. */
var pbGuards=[],pbGuardOn=false;
function pbGuardUnload(owner,test){var g={owner:owner,test:test,seen:!owner||owner.isConnected};pbGuards.push(g);
  if(!pbGuardOn){pbGuardOn=true;window.addEventListener('beforeunload',function(e){var hit=false;
    pbGuards=pbGuards.filter(function(x){if(!x.owner)return true;if(x.owner.isConnected){x.seen=true;return true;}return !x.seen;});
    pbGuards.forEach(function(x){try{if(x.test())hit=true;}catch(err){console.error('[patchbay] guard',err);}});
    if(hit){e.preventDefault();e.returnValue='';}});}
  return function(){var i=pbGuards.indexOf(g);if(i>=0)pbGuards.splice(i,1);};}

/* Bulk bar: scope [data-bulk] holds row checkboxes (.pb-check[data-row]) in a table, list or grid, an optional [data-all] and the .pb-bulkbar.
   A row is the closest [data-bulk-item], tr, .pb-item or li. Shift+click (or Shift+Space) on a box selects the range from the last one clicked; Space on a focused
   [data-bulk-item] toggles it. data-bulk-total="248" on the scope offers "Select all 248 matching" once every box on the page is checked:
   a [data-bulk-matching-field] hidden input (disabled until then) tells the server "all matching", [data-bulk-matching] / [data-bulk-matching-off] switch it.
   Fires pb:bulk {action, items, all, count, total} on a bar button, and pb:select {items, all, count} whenever the selection changes. */
function pbBulk(scope){var bar=scope.querySelector('.pb-bulkbar');if(!bar)return;var cnt=bar.querySelector('[data-bulk-count]'),all=scope.querySelector('[data-all]'),field=scope.querySelector('[data-bulk-matching-field]'),
  on=scope.querySelector('[data-bulk-matching]'),off=scope.querySelector('[data-bulk-matching-off]'),matching=false,anchor=null,ITEM='[data-bulk-item],tr,.pb-item,li';
  function boxes(){return Array.from(scope.querySelectorAll('.pb-check[data-row]')).filter(function(b){return !b.closest('[hidden]')});}
  function total(){return +scope.dataset.bulkTotal||0;}
  function picked(){return boxes().filter(function(b){return b.checked});}
  function rowOf(b){return b.closest(ITEM);}
  function sync(){var B=boxes(),n=B.filter(function(b){return b.checked}).length,full=n>0&&n===B.length,T=total();if(!full)matching=false;
    B.forEach(function(b){var r=rowOf(b);if(!r)return;r.toggleAttribute('data-selected',b.checked);if(r.matches('tr,[role=row],[role=option],[role=gridcell],[role=treeitem]'))r.setAttribute('aria-selected',b.checked);else r.removeAttribute('aria-selected');});
    if(all){all.checked=full;all.indeterminate=n>0&&!full;}
    bar.hidden=!n;scope.toggleAttribute('data-bulk-all',matching);
    if(cnt)cnt.textContent=matching?pbFmt(pbStrings.bulkAllMatching,{n:T}):pbFmt(pbStrings.bulkSelected,{n:n});
    if(on){on.hidden=!(full&&T>B.length&&!matching);on.textContent=pbFmt(pbStrings.bulkSelectMatching,{n:T});}
    if(off){off.hidden=!matching;off.textContent=pbStrings.bulkOnlyPage;}
    if(field)field.disabled=!matching;}
  function emit(){var P=picked();scope.dispatchEvent(new CustomEvent('pb:select',{bubbles:true,detail:{items:P.map(rowOf),all:matching,count:matching?total():P.length}}));}
  function clear(){boxes().forEach(function(x){x.checked=false});anchor=null;sync();emit();}
  scope.addEventListener('click',function(e){var b=e.target.closest&&e.target.closest('.pb-check[data-row]');if(!b||!scope.contains(b))return;var last=anchor;anchor=b;
    if(e.shiftKey&&last&&last!==b){var L=boxes(),i=L.indexOf(last),j=L.indexOf(b);if(i>=0&&j>=0){L.slice(Math.min(i,j),Math.max(i,j)+1).forEach(function(x){if(!x.disabled)x.checked=b.checked;});
      var s=window.getSelection&&getSelection();if(s)s.removeAllRanges();sync();}}});
  scope.addEventListener('change',function(e){if(e.target===all){boxes().forEach(function(b){b.checked=all.checked});anchor=null;}else if(!e.target.matches('.pb-check[data-row]'))return;sync();emit();});
  scope.addEventListener('keydown',function(e){var it=e.target.closest&&e.target.closest('[data-bulk-item]');if(e.key===' '&&it&&e.target===it){var b=it.querySelector('.pb-check[data-row]');if(b){e.preventDefault();b.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,shiftKey:e.shiftKey}));}}
    else if(e.key==='Escape'&&!bar.hidden)clear();});
  if(on)on.addEventListener('click',function(){matching=true;sync();emit();});
  if(off)off.addEventListener('click',function(){matching=false;sync();emit();});
  bar.addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;if(b.hasAttribute('data-bulk-clear')){clear();var f=boxes()[0];if(f)f.focus();return;}
    if(b.dataset.bulkAction){var P=picked();scope.dispatchEvent(new CustomEvent('pb:bulk',{bubbles:true,detail:{action:b.dataset.bulkAction,items:P.map(rowOf),all:matching,count:matching?total():P.length,total:total()}}));}});
  scope.pbBulkSync=sync;sync();}

/* Query filter: schema {keys:[{key,desc,type:'enum'|'number'|'text',values:[]}]}. Tokens key:value, -key:value, key>n, key<n, free text. Fires pb:change with tokens. */
function pbQuery(el){var S=JSON.parse((el.querySelector('script[type="application/json"]')||{}).textContent||'{"keys":[]}'),box=el.querySelector('.pb-qf__box'),inp=box.querySelector('input'),menu=el.querySelector('.pb-qf__menu'),toks=[],opts=[],act=0,K={};S.keys.forEach(function(k){K[k.key]=k;});
  menu.id=menu.id||pbId('qf');inp.setAttribute('role','combobox');inp.setAttribute('aria-controls',menu.id);inp.setAttribute('aria-expanded','false');inp.setAttribute('autocomplete','off');menu.setAttribute('role','listbox');
  function parse(t){t=t.trim();if(!t)return null;var m=t.match(/^(-?)([a-z][\w.-]*)(:|>=|<=|>|<)(.+)$/i);if(m&&K[m[2].toLowerCase()]){var k=K[m[2].toLowerCase()],v=m[4].replace(/^"|"$/g,''),bad=(k.type==='number'&&isNaN(parseFloat(v)))||(k.type==='enum'&&k.values&&!k.values.some(function(x){return x.toLowerCase()===v.toLowerCase()||(v.indexOf('*')>=0&&new RegExp('^'+v.replace(/[.+?^${}()|[\]\\]/g,'\\$&').replace(/\*/g,'.*')+'$','i').test(x))}));return {key:k.key,op:m[3],value:v,not:!!m[1],invalid:bad};}return {text:t.replace(/^"|"$/g,'')};}
  function str(t){return t.text!=null?t.text:(t.not?'-':'')+t.key+t.op+t.value;}
  function chips(){box.querySelectorAll('.pb-qf__chip').forEach(function(c){c.remove()});toks.forEach(function(t,i){var c=document.createElement('span');c.className='pb-qf__chip';if(t.not)c.setAttribute('data-not','');if(t.text!=null)c.setAttribute('data-text','');if(t.invalid){c.setAttribute('data-invalid','');c.title='No '+t.key+' called “'+t.value+'”';}
    c.innerHTML='<button type="button" aria-label="Edit '+pbEsc(str(t))+'">'+(t.text!=null?'<span class="pb-qf__val">“'+pbEsc(t.text)+'”</span>':'<span class="pb-qf__key">'+pbEsc(t.key)+'</span>'+(t.op!==':'?'<span class="pb-qf__op">'+pbEsc(t.op)+'</span>':'')+'<span class="pb-qf__val">'+pbEsc(t.value)+'</span>')+'</button><button type="button" class="pb-qf__x" aria-label="Remove '+pbEsc(str(t))+'"><span class="pb-icon pb-icon--close"></span></button>',pbStyled(c);
    c.querySelector('.pb-qf__x').addEventListener('click',function(e){e.stopPropagation();toks.splice(i,1);chips();emit();inp.focus();});
    c.firstChild.addEventListener('click',function(e){e.stopPropagation();toks.splice(i,1);chips();inp.value=str(t);inp.focus();suggest();emit();});
    box.insertBefore(c,inp);});}
  function emit(){el.dispatchEvent(new CustomEvent('pb:change',{bubbles:true,detail:toks.slice()}));}
  function commit(t){var p=parse(t);if(p){toks.push(p);chips();emit();}inp.value='';suggest();}
  function hlm(s,q){var i=s.toLowerCase().indexOf(q.toLowerCase());return i<0||!q?pbEsc(s):pbEsc(s.slice(0,i))+'<mark>'+pbEsc(s.slice(i,i+q.length))+'</mark>'+pbEsc(s.slice(i+q.length));}
  function suggest(){var v=inp.value,m=v.match(/^(-?)([a-z][\w.-]*)(:|>=|<=|>|<)(.*)$/i),h='';opts=[];act=-1;
    if(m&&K[m[2].toLowerCase()]){var k=K[m[2].toLowerCase()];if(k.values){var vs=k.values.filter(function(x){return x.toLowerCase().indexOf(m[4].toLowerCase())>=0});if(vs.length){h+='<li class="pb-qf__head" role="presentation">'+pbEsc(k.key)+'</li>';vs.slice(0,12).forEach(function(x){opts.push({fill:m[1]+k.key+m[3]+x,commit:true});h+='<li class="pb-qf__opt" role="option"><span>'+hlm(x,m[4])+'</span></li>';});}}
      else if(k.type==='number'){h+='<li class="pb-qf__head" role="presentation">'+pbEsc(k.key+' '+(k.desc||''))+'</li>';if(m[4]){opts.push({fill:v,commit:true});h+='<li class="pb-qf__opt" role="option"><span>'+pbEsc(v)+'</span><small>press Enter</small></li>';}}}
    else{var q=v.replace(/^-/,'');var ks=S.keys.filter(function(k){return !q||k.key.indexOf(q.toLowerCase())===0||(k.desc||'').toLowerCase().indexOf(q.toLowerCase())>=0});
      if(ks.length){h+='<li class="pb-qf__head" role="presentation">filter by</li>';ks.forEach(function(k){var op=k.type==='number'?'>':':';opts.push({fill:(v[0]==='-'?'-':'')+k.key+op,commit:false});h+='<li class="pb-qf__opt" role="option"><span>'+hlm(k.key,q)+'<span class="pb-muted">'+op+'</span></span><small>'+pbEsc(k.desc||'')+'</small></li>';});}
      if(q){opts.push({fill:v,commit:true});h+='<li class="pb-qf__head" role="presentation">text</li><li class="pb-qf__opt" role="option"><span>“'+pbEsc(v)+'”</span><small>search anywhere</small></li>';}}
    menu.innerHTML=h,pbStyled(menu);var show=document.activeElement===inp&&opts.length>0;menu.hidden=!show;inp.setAttribute('aria-expanded',show);mark();}
  function mark(){var L=menu.querySelectorAll('.pb-qf__opt');L.forEach(function(o,i){o.id=menu.id+'-'+i;o.setAttribute('aria-selected',i===act);});if(L[act]){inp.setAttribute('aria-activedescendant',L[act].id);L[act].scrollIntoView({block:'nearest'});}else inp.removeAttribute('aria-activedescendant');}
  function pick(i){var o=opts[i];if(!o)return;if(o.commit)commit(o.fill);else{inp.value=o.fill;suggest();}inp.focus();}
  inp.addEventListener('input',suggest);inp.addEventListener('focus',suggest);
  inp.addEventListener('blur',function(){setTimeout(function(){if(document.activeElement!==inp){menu.hidden=true;inp.setAttribute('aria-expanded','false');}},120);});
  function close(){menu.hidden=true;act=-1;inp.setAttribute('aria-expanded','false');inp.removeAttribute('aria-activedescendant');}
  inp.addEventListener('keydown',function(e){var L=opts.length;if(e.key==='ArrowDown'||e.key==='ArrowUp'){if(!L)return;e.preventDefault();if(menu.hidden){suggest();return;}act=e.key==='ArrowDown'?(act+1)%L:(act<0?L-1:(act-1+L)%L);mark();}
    else if(e.key==='Enter'){if(!menu.hidden&&act>=0){e.preventDefault();pick(act);}else if(inp.value.trim()){e.preventDefault();commit(inp.value);}}
    else if(e.key==='Tab'){if(inp.value.trim()&&!/(:|>=|<=|>|<)$/.test(inp.value.trim())&&!e.shiftKey)commit(inp.value);close();}
    else if(e.key==='Backspace'&&!inp.value&&toks.length){var t=toks.pop();chips();inp.value=str(t);e.preventDefault();suggest();emit();}
    else if(e.key==='Escape'&&!menu.hidden){e.preventDefault();e.stopPropagation();close();}});
  menu.addEventListener('mousedown',function(e){e.preventDefault();});
  menu.addEventListener('click',function(e){var o=e.target.closest('.pb-qf__opt');if(o)pick(Array.from(menu.querySelectorAll('.pb-qf__opt')).indexOf(o));});
  box.addEventListener('click',function(e){if(e.target===box)inp.focus();});
  var c=el.querySelector('[data-qf-clear]');if(c)c.addEventListener('click',function(){toks=[];chips();emit();inp.focus();});
  el.pbSet=function(s){toks=[];(s.match(/-?[a-z][\w.-]*(?::|>=|<=|>|<)(?:"[^"]*"|\S+)|"[^"]*"|\S+/gi)||[]).forEach(function(t){var p=parse(t);if(p)toks.push(p)});chips();emit();};
  el.pbTokens=function(){return toks.slice();};
  el.pbMatch=function(get){return function(row){return toks.every(function(t){if(t.invalid)return true;var r;if(t.text!=null){r=get(row,null).toLowerCase().indexOf(t.text.toLowerCase())>=0;return r;}var v=get(row,t.key);
      if(t.op===':'){var re=new RegExp('^'+t.value.replace(/[.+?^${}()|[\]\\]/g,'\\$&').replace(/\*/g,'.*')+'$','i');r=v!=null&&re.test(String(v));}else{var a=parseFloat(v),b=parseFloat(t.value);r=t.op==='>'?a>b:t.op==='<'?a<b:t.op==='>='?a>=b:a<=b;}return t.not?!r:r;});};};
  if(el.dataset.value)el.pbSet(el.dataset.value);}

/* Sortable: drag .pb-sort__handle, or focus it and press Space, arrows, Space (Esc cancels). Fires pb:reorder with the ids. */
function pbSortable(list){var live=document.createElement('div');live.className='pb-sr';live.setAttribute('aria-live','assertive');list.after(live);var grid=list.classList.contains('pb-sortable--grid')||list.classList.contains('pb-sortable--tiles');
  function items(){return Array.from(list.querySelectorAll(':scope > .pb-sort__item'));}
  function label(it){return (it.querySelector('[data-sort-label]')||it).textContent.trim();}
  function num(){items().forEach(function(it,i){var n=it.querySelector('.pb-sort__num');if(n)n.textContent=i+1;});}
  function emit(){num();list.dispatchEvent(new CustomEvent('pb:reorder',{bubbles:true,detail:items().map(function(i){return i.dataset.id})}));}
  items().forEach(function(it){var h=it.querySelector('.pb-sort__handle');if(h){h.setAttribute('aria-label',pbFmt(pbStrings.sortReorder,{name:label(it)}));h.setAttribute('aria-describedby','');}});
  // keyboard
  var grabbed=null,orig=0;
  list.addEventListener('keydown',function(e){var h=e.target.closest('.pb-sort__handle');if(!h)return;var it=h.closest('.pb-sort__item'),I=items(),i=I.indexOf(it);
    if(e.key===' '||e.key==='Enter'){e.preventDefault();if(grabbed){grabbed.removeAttribute('data-grabbed');live.textContent=pbFmt(pbStrings.sortDropped,{name:label(grabbed),i:items().indexOf(grabbed)+1,n:I.length});grabbed=null;emit();}else{grabbed=it;orig=i;it.setAttribute('data-grabbed','');live.textContent=pbFmt(pbStrings.sortGrabbed,{name:label(it),i:i+1,n:I.length});}return;}
    if(!grabbed)return;var d={ArrowUp:-1,ArrowDown:1,ArrowLeft:grid?-1:0,ArrowRight:grid?1:0}[e.key];
    if(e.key==='Escape'){e.preventDefault();var ref=items().filter(function(x){return x!==grabbed})[orig];ref?list.insertBefore(grabbed,ref):list.appendChild(grabbed);grabbed.removeAttribute('data-grabbed');h.focus();live.textContent=pbStrings.sortCanceled;grabbed=null;num();return;}
    if(!d)return;e.preventDefault();if(grid&&(e.key==='ArrowUp'||e.key==='ArrowDown')){var cols=Math.max(1,Math.round(list.clientWidth/it.offsetWidth));d*=cols;}var j=Math.max(0,Math.min(I.length-1,i+d));if(j===i)return;
    if(j>i)I[j].after(it);else list.insertBefore(it,I[j]);h.focus();num();live.textContent=pbFmt(pbStrings.sortMoved,{name:label(it),i:j+1,n:I.length});});
  // pointer
  list.addEventListener('pointerdown',function(e){var h=e.target.closest('.pb-sort__handle');if(!h||e.button!==0)return;e.preventDefault();var it=h.closest('.pb-sort__item'),r=it.getBoundingClientRect(),lr=list.getBoundingClientRect(),ox=e.clientX-r.left,oy=e.clientY-r.top,ph=document.createElement('li');
    ph.className='pb-sort__ph';ph.style.height=r.height+'px';if(grid)ph.style.minHeight=r.height+'px';it.after(ph);
    it.setAttribute('data-dragging','');Object.assign(it.style,{position:'fixed',left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px',margin:0});h.setPointerCapture(e.pointerId);
    function move(ev){it.style.left=(ev.clientX-ox)+'px';it.style.top=(ev.clientY-oy)+'px';var cx=ev.clientX,cy=ev.clientY,best=null,bd=1e9;
      items().forEach(function(o){if(o===it)return;var b=o.getBoundingClientRect(),dx=cx-(b.left+b.width/2),dy=cy-(b.top+b.height/2),dist=grid?dx*dx+dy*dy:Math.abs(dy);if(dist<bd){bd=dist;best=o;}});
      if(best){var b=best.getBoundingClientRect(),after=grid?(cy>b.bottom||(cy>b.top&&cx>b.left+b.width/2)):cy>b.top+b.height/2;if(after){if(best.nextElementSibling!==ph)best.after(ph);}else if(best.previousElementSibling!==ph)list.insertBefore(ph,best);}}
    function up(){h.removeEventListener('pointermove',move);h.removeEventListener('pointerup',up);h.removeEventListener('pointercancel',up);list.insertBefore(it,ph);ph.remove();it.removeAttribute('data-dragging');['position','left','top','width','height','margin'].forEach(function(p){it.style[p]=''});h.focus();emit();}
    h.addEventListener('pointermove',move);h.addEventListener('pointerup',up);h.addEventListener('pointercancel',up);});
  num();}

/* Shortcut sheet: dialog.pb-keys. Opens from any [data-pb-open="#id"] button and on ? (through pbShortcuts, which also lists the keys an app registers);
   the search box filters its rows and pb:show clears it. Its hand-written groups stay; registered shortcuts are added after them. */
function pbKeysSheet(dlg){var q=dlg.querySelector('input[type="search"]'),empty=dlg.querySelector('.pb-keys__empty');
  function filter(){var t=(q&&q.value||'').trim().toLowerCase(),any=false;dlg.querySelectorAll('.pb-keys__group').forEach(function(g){var n=0;g.querySelectorAll('dl > div').forEach(function(r){var ok=!t||r.textContent.toLowerCase().indexOf(t)>=0||(r.dataset.keywords||'').indexOf(t)>=0;r.hidden=!ok;if(ok)n++;});g.hidden=!n;if(n)any=true;});if(empty)empty.hidden=any;}
  if(q)q.addEventListener('input',filter);
  dlg.addEventListener('pb:show',function(){pbKeysRender(dlg);if(q)q.value='';filter();if(q)q.focus();});
  dlg.addEventListener('click',function(e){if(e.target===dlg||e.target.closest('[data-close]'))dlg.close();});
  dlg.pbFilter=filter;dlg.pbOpen=function(){if(dlg.open)return;dlg.showModal();dlg.dispatchEvent(new CustomEvent('pb:show',{detail:{opener:null}}));};
  pbShortcuts({},{sheet:dlg});}

/* Upload queue: el.pbAdd({name,size}) returns an item {state, start(), progress(bytes, rate), process(), done(), fail(reason), remove()}; the app does the transfer.
   States: queued, uploading (with %), processing (the server is working on it), done, failed (with the reason), paused, canceled.
   Rows offer Cancel (until finished), Retry (failed or canceled) and Remove (finished); [data-upq-cancel-all] cancels everything still running.
   Fires pb:cancel, pb:retry, pb:remove (detail: the item), pb:pause and pb:resume; the app aborts, restarts or forgets the transfer. While anything is queued,
   uploading or processing, leaving the page asks first (pbGuardUnload). */
function pbFmtBytes(b){if(b<1024)return b+' B';var u=['KB','MB','GB','TB'],i=-1;do{b/=1024;i++;}while(b>=1024&&i<3);return (b<10?b.toFixed(1):Math.round(b))+' '+u[i];}
function pbUploadQueue(el){var C=(el.dataset.upqControls||'cancel pause').split(/[\s,]+/),can=C.indexOf('cancel')>=0,pau=C.indexOf('pause')>=0,list=el.querySelector('.pb-upq__list'),title=el.querySelector('.pb-upq__title'),tot=el.querySelector('.pb-upq__total span'),items=[],paused=false;
  var IC={uploading:'upload',queued:'clock',processing:'cpu',done:'status-ok',failed:'status-down',paused:'status-paused',canceled:'close'};
  function S(k,o){return pbFmt(pbStrings[k],o);}
  function btn(a,ic,l){return '<button type="button" class="pb-btn pb-btn--ghost pb-btn--icon pb-btn--sm" data-a="'+a+'" aria-label="'+pbEsc(l)+'"><span class="pb-icon pb-icon--'+ic+'"></span></button>';}
  function pending(i){return i.state==='queued'||i.state==='uploading'||i.state==='processing'||i.state==='paused';}
  function draw(it){var s=it.state,p=it.size?Math.min(100,it.loaded/it.size*100):0,pc=Math.round(p),meta,bar=it.li.querySelector('.pb-upq__bar');
    if(s==='uploading'){var eta=it.rate?Math.max(0,(it.size-it.loaded)/it.rate):0;meta=pc+'% · '+pbFmtBytes(it.loaded)+' / '+pbFmtBytes(it.size)+(it.rate?' · '+pbFmtBytes(it.rate)+'/s · '+S('upqLeft',{t:eta<60?S('upqSec',{n:Math.ceil(eta)}):S('upqMin',{n:Math.ceil(eta/60)})}):'');}
    else if(s==='processing')meta=S('upqProcessing');else if(s==='done')meta=pbFmtBytes(it.size)+' · '+S('upqUploaded');else if(s==='failed')meta=it.msg||S('upqFailedWord');else if(s==='queued')meta=pbFmtBytes(it.size)+' · '+S('upqWaiting');
    else if(s==='paused')meta=pc+'% · '+pbFmtBytes(it.loaded)+' / '+pbFmtBytes(it.size)+' · '+S('upqPausedWord');else meta=S('upqCanceledWord');
    it.li.dataset.state=s;it.li.querySelector('.pb-icon').className='pb-icon pb-icon--'+IC[s]+'';it.li.querySelector('.pb-upq__txt').textContent=meta;bar.querySelector('span').style.setProperty('--p',(s==='processing'||s==='done'?100:p)+'%');
    if(s==='processing')bar.removeAttribute('aria-valuenow');else bar.setAttribute('aria-valuenow',s==='done'?100:pc);
    it.li.querySelector('.pb-upq__acts').innerHTML=s==='failed'||s==='canceled'?btn('retry','refresh',S('upqRetry',{name:it.name}))+btn('remove','close',S('upqRemove',{name:it.name})):s==='done'?btn('remove','close',S('upqRemove',{name:it.name})):can?btn('cancel','close',S('upqCancel',{name:it.name})):'';summary();}
  function summary(){var act=items.filter(function(i){return i.state!=='canceled'}),done=act.filter(function(i){return i.state==='done'}).length,fail=act.filter(function(i){return i.state==='failed'}).length,run=act.length-done-fail,size=act.reduce(function(a,i){return a+i.size},0),ld=act.reduce(function(a,i){return a+(i.state==='done'||i.state==='processing'?i.size:i.loaded)},0),pc=size?Math.round(ld/size*100):0;
    var proc=act.filter(function(i){return i.state==='processing'}).length,xfer=run-proc,
      main=xfer?S(paused?'upqPaused':'upqUploading',{i:Math.min(act.length,done+fail+proc+1),n:act.length}):proc?S('upqProcessingN',{p:proc})+(done?S('upqAndDone',{d:done}):''):fail?S('upqFailedDone',{f:fail,d:done}):done?S('upqDone',{d:done}):S('upqNone');
    title.textContent=main+(xfer&&size?' · '+pc+'%':'');var sm=document.createElement('small');sm.textContent=S('upqOf',{a:pbFmtBytes(ld),b:pbFmtBytes(size)})+(fail&&run?S('upqAlsoFailed',{f:fail}):'');title.appendChild(sm);
    if(tot){tot.style.setProperty('--p',pc+'%');var tb=tot.parentElement;tb.setAttribute('role','progressbar');tb.setAttribute('aria-label',title.firstChild.textContent);tb.setAttribute('aria-valuemin','0');tb.setAttribute('aria-valuemax','100');tb.setAttribute('aria-valuenow',pc);}
    el.hidden=!items.length;var pa=el.querySelector('[data-upq-pause]');if(pa){pa.hidden=!run||!pau;pa.textContent=paused?pbStrings.resumeAll:pbStrings.pauseAll;}var ca=el.querySelector('[data-upq-cancel-all]');if(ca)ca.hidden=!items.some(pending);}
  function fire(n,it){el.dispatchEvent(new CustomEvent('pb:'+n,{bubbles:true,detail:it}));}
  function cancel(it){if(!pending(it))return;it.state='canceled';draw(it);fire('cancel',it);}
  el.pbAdd=function(f){var it={id:f.id,name:f.name,size:f.size||0,loaded:0,rate:0,state:'queued',file:f.file},li=document.createElement('li');li.className='pb-upq__item';
    li.innerHTML='<span class="pb-icon"></span><span class="pb-upq__name" title="'+pbEsc(f.name)+'">'+pbEsc(f.name)+'</span><span class="pb-upq__acts"></span><span class="pb-upq__meta"><span class="pb-upq__bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-label="'+pbEsc(f.name)+'"><span></span></span><span class="pb-upq__txt"></span></span>';it.li=li;list.appendChild(li);items.push(it);
    it.start=function(){it.state=paused?'paused':'uploading';draw(it);};it.progress=function(b,rate){if(it.state==='canceled'||it.state==='processing'||it.state==='done')return;it.loaded=b;it.rate=rate||it.rate;if(it.state!=='paused')it.state='uploading';draw(it);};
    it.process=function(){if(it.state==='canceled')return;it.loaded=it.size;it.state='processing';draw(it);};it.done=function(){if(it.state==='canceled')return;it.loaded=it.size;it.state='done';draw(it);};it.fail=function(m){if(it.state==='canceled')return;it.state='failed';it.msg=m;draw(it);};
    it.remove=function(){var n=li.nextElementSibling||li.previousElementSibling,had=li.contains(document.activeElement);li.remove();items.splice(items.indexOf(it),1);summary();if(had){var t=n&&n.querySelector('[data-a]');if(t)t.focus();else{el.tabIndex=-1;el.focus();}}};
    li.addEventListener('click',function(e){var b=e.target.closest('[data-a]');if(!b)return;var a=b.dataset.a;if(a==='cancel')cancel(it);else if(a==='retry'){it.loaded=0;it.rate=0;it.msg='';it.state='queued';draw(it);fire('retry',it);}else if(a==='remove'){fire('remove',it);it.remove();}});
    draw(it);return it;};
  var tg=el.querySelector('[data-upq-toggle]');if(tg)tg.addEventListener('click',function(){var c=!el.hasAttribute('data-collapsed');el.toggleAttribute('data-collapsed',c);tg.setAttribute('aria-expanded',!c);});
  var cl=el.querySelector('[data-upq-clear]');if(cl)cl.addEventListener('click',function(){items.slice().forEach(function(i){if(i.state==='done'||i.state==='canceled'){fire('remove',i);i.li.remove();items.splice(items.indexOf(i),1);}});summary();});
  var ca=el.querySelector('[data-upq-cancel-all]');if(ca)ca.addEventListener('click',function(){items.filter(pending).forEach(cancel);});
  var pa=el.querySelector('[data-upq-pause]');if(pa)pa.addEventListener('click',function(){paused=!paused;items.forEach(function(i){if(i.state==='uploading'&&paused)i.state='paused';else if(i.state==='paused'&&!paused)i.state='uploading';draw(i);});fire(paused?'pause':'resume',null);});
  pbGuardUnload(el,function(){return items.some(function(i){return i.state==='queued'||i.state==='uploading'||i.state==='processing';});});
  el.pbPaused=function(){return paused;};el.pbItems=function(){return items;};el.pbActive=function(){return items.filter(pending).length;};summary();}

/* Virtual list: renders only visible rows. pbVirtual(el, {count, render(i) -> html}); row height from --rh (default 32). */
function pbVirtual(el,o){var rh=parseFloat(getComputedStyle(el).getPropertyValue('--rh'))||32,sp=document.createElement('div'),act=-1,raf=0,over=8;sp.className='pb-vlist__spacer';el.innerHTML='',pbStyled(el);el.appendChild(sp);el.tabIndex=0;el.setAttribute('role','listbox');var vid=el.id||(el.id=pbId('vl'));
  function draw(){raf=0;var n=o.count,top=el.scrollTop,h=el.clientHeight,a=Math.max(0,Math.floor(top/rh)-over),b=Math.min(n,Math.ceil((top+h)/rh)+over),html='';sp.style.height=n*rh+'px';
    for(var i=a;i<b;i++)html+='<div class="pb-vlist__row" role="option" id="'+vid+'-r'+i+'" aria-selected="'+(i===act)+'" aria-setsize="'+n+'" aria-posinset="'+(i+1)+'" data-style="top:'+i*rh+'px"'+(i===act?' data-active':'')+'>'+o.render(i)+'</div>';sp.innerHTML=html,pbStyled(sp);if(act>=a&&act<b)el.setAttribute('aria-activedescendant',vid+'-r'+act);else el.removeAttribute('aria-activedescendant');if(o.onRange)o.onRange(a,b);}
  function sched(){if(!raf)raf=requestAnimationFrame(draw);}
  el.addEventListener('scroll',sched);pbOnDoc('resize',el,sched);
  el.pbScrollTo=function(i,center){i=Math.max(0,Math.min(o.count-1,i));act=i;var y=i*rh;if(center)el.scrollTop=y-el.clientHeight/2+rh/2;else if(y<el.scrollTop)el.scrollTop=y;else if(y+rh>el.scrollTop+el.clientHeight)el.scrollTop=y+rh-el.clientHeight;draw();};
  el.addEventListener('keydown',function(e){var pg=Math.floor(el.clientHeight/rh),d={ArrowDown:1,ArrowUp:-1,PageDown:pg,PageUp:-pg}[e.key];if(e.key==='Home'){e.preventDefault();el.pbScrollTo(0);}else if(e.key==='End'){e.preventDefault();el.pbScrollTo(o.count-1);}else if(d){e.preventDefault();el.pbScrollTo((act<0?Math.floor(el.scrollTop/rh):act)+d);}else if(e.key==='Enter'&&act>=0){e.preventDefault();pick();}});
  function pick(){el.dispatchEvent(new CustomEvent('pb:select',{bubbles:true,detail:{index:act}}));}
  el.addEventListener('click',function(e){var r=e.target.closest('.pb-vlist__row');if(r){act=+r.getAttribute('aria-posinset')-1;draw();pick();}});
  el.pbSetCount=function(n){o.count=n;draw();};draw();}
/* Section nav: links to #ids mark the section in view with aria-current. Works inside a scrolling container. */
function pbSectionNav(nav){var links=Array.from(nav.querySelectorAll('a[href^="#"]')),secs=links.map(function(a){return document.getElementById(a.getAttribute('href').slice(1))}).filter(Boolean);if(!secs.length)return;
  var sc=secs[0].parentElement;while(sc&&sc!==document.body){var o=getComputedStyle(sc).overflowY;if(o==='auto'||o==='scroll')break;sc=sc.parentElement;}if(sc===document.body)sc=null;
  function set(id){links.forEach(function(a){a.setAttribute('aria-current',a.getAttribute('href')==='#'+id?'true':'false')});}
  var lock=0;function pick(){if(Date.now()<lock)return;var hh=sc?0:parseFloat(getComputedStyle(nav).getPropertyValue('--pb-head-h'))||0,top=(sc?sc.getBoundingClientRect().top:hh)+40,cur=secs[0];secs.forEach(function(s){if(s.getBoundingClientRect().top<=top)cur=s;});var end=sc?sc.scrollTop+sc.clientHeight>=sc.scrollHeight-4:innerHeight+scrollY>=document.documentElement.scrollHeight-4;if(end)cur=secs[secs.length-1];set(cur.id);}
  (sc||window).addEventListener('scroll',function(){requestAnimationFrame(pick)},{passive:true});
  links.forEach(function(a){a.addEventListener('click',function(e){var t=document.getElementById(a.getAttribute('href').slice(1));if(!t)return;e.preventDefault();lock=Date.now()+1000;t.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});set(t.id);var f=t.querySelector('h2');if(f){f.tabIndex=-1;f.focus({preventScroll:true});}});});pick();}
/* Time expressions: "now", "now-15m", "now-6h", "now-7d", "now-2w", or a date/time like "2026-11-22 03:00". */
function pbTParseExpr(s,now){s=String(s).trim();now=now||Date.now();if(s==='now')return now;var m=s.match(/^now\s*-\s*(\d+)\s*([smhdw])$/);if(m)return now-(+m[1])*{s:1e3,m:6e4,h:36e5,d:864e5,w:6048e5}[m[2]];var t=Date.parse(s.replace(' ','T'));return isNaN(t)?null:t;}
function pbTFmtAbs(t){var d=new Date(t);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')+' '+String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');}
var PB_QUICK=[['now-5m','Last 5 minutes'],['now-15m','Last 15 minutes'],['now-30m','Last 30 minutes'],['now-1h','Last 1 hour'],['now-3h','Last 3 hours'],['now-6h','Last 6 hours'],['now-12h','Last 12 hours'],['now-24h','Last 24 hours'],['now-2d','Last 2 days'],['now-7d','Last 7 days'],['now-30d','Last 30 days']];
/* Time range picker: .pb-trange[data-trange] with data-from/data-to. Fires change {from,to,fromMs,toMs,label}. */
function pbTimeRange(el){var from=el.dataset.from||'now-6h',to=el.dataset.to||'now',recent=[],lbl=el.querySelector('.pb-trange__label'),btn=el.querySelector('[data-trange-open]'),pop=el.querySelector('.pb-trange__pop');
  pop.id=pop.id||pbId('pb-trange');pop.setAttribute('popover','');btn.setAttribute('popovertarget',pop.id);btn.setAttribute('aria-haspopup','dialog');
  var fi=pop.querySelector('[data-tr-from]'),ti=pop.querySelector('[data-tr-to]'),err=pop.querySelector('[data-tr-err]'),ql=pop.querySelector('.pb-trange__quick ul'),qs=pop.querySelector('.pb-trange__quick input'),rc=pop.querySelector('.pb-trange__recent');
  function label(){if(to==='now'){var q=PB_QUICK.filter(function(x){return x[0]===from})[0];if(q)return q[1];}var a=pbTParseExpr(from),b=pbTParseExpr(to);return (/^now/.test(from)?from:pbTFmtAbs(a))+' to '+(/^now/.test(to)?to:pbTFmtAbs(b));}
  function quick(){var q=(qs&&qs.value||'').toLowerCase();ql.innerHTML=PB_QUICK.filter(function(x){return !q||x[1].toLowerCase().indexOf(q)>=0||x[0].indexOf(q)>=0}).map(function(x){return '<li><button type="button" data-q="'+x[0]+'" aria-current="'+(x[0]===from&&to==='now')+'">'+x[1]+'</button></li>'}).join(''),pbStyled(ql);}
  function recents(){if(!rc)return;rc.parentElement.hidden=!recent.length;rc.innerHTML=recent.map(function(r,i){return '<button type="button" data-r="'+i+'">'+pbEsc(r.label)+'</button>'}).join(''),pbStyled(rc);}
  function set(f,t,quiet){var a=pbTParseExpr(f),b=pbTParseExpr(t);if(a==null||b==null||a>=b)return false;from=f;to=t;el.dataset.from=f;el.dataset.to=t;var L=label();lbl.textContent=L;btn.setAttribute('aria-label',pbT('timeRange',{label:L}));
    if(!quiet){recent=[{from:f,to:t,label:L}].concat(recent.filter(function(r){return r.from!==f||r.to!==t})).slice(0,4);pbEmit(el,'pb:change',{from:f,to:t,fromMs:a,toMs:b,label:L});}return true;}
  pop.addEventListener('toggle',function(e){if(e.newState==='open'){fi.value=/^now/.test(from)?from:pbTFmtAbs(pbTParseExpr(from));ti.value=/^now/.test(to)?to:pbTFmtAbs(pbTParseExpr(to));err.textContent=pbStrings.trHint;err.removeAttribute('data-invalid');if(qs)qs.value='';quick();recents();if(typeof pbPlace==='function')pbPlace(btn,pop,{align:'end'});}});
  pop.querySelector('[data-tr-apply]').addEventListener('click',function(){var a=pbTParseExpr(fi.value),b=pbTParseExpr(ti.value);if(a==null||b==null){err.textContent=pbT('trUnreadable',{field:a==null?pbStrings.from:pbStrings.to});err.setAttribute('data-invalid','');return;}if(a>=b){err.textContent=pbStrings.trOrder;err.setAttribute('data-invalid','');return;}set(fi.value.trim(),ti.value.trim());pop.hidePopover();btn.focus();});
  [fi,ti].forEach(function(i){i.addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();pop.querySelector('[data-tr-apply]').click();}});});
  pop.addEventListener('click',function(e){var q=e.target.closest('[data-q]');if(q){set(q.dataset.q,'now');pop.hidePopover();btn.focus();return;}var r=e.target.closest('[data-r]');if(r){var x=recent[+r.dataset.r];set(x.from,x.to);pop.hidePopover();btn.focus();}});
  if(qs)qs.addEventListener('input',quick);
  function shift(dir){var a=pbTParseExpr(from),b=pbTParseExpr(to),w=b-a,na=a+dir*w/2,nb=b+dir*w/2,now=Date.now();if(nb>now){nb=now;na=now-w;}set(pbTFmtAbs(na),nb===now?'now':pbTFmtAbs(nb));}
  var bk=el.querySelector('[data-trange-back]'),fw=el.querySelector('[data-trange-fwd]'),zo=el.querySelector('[data-trange-zoom]');
  if(bk)bk.addEventListener('click',function(){shift(-1)});if(fw)fw.addEventListener('click',function(){shift(1)});
  if(zo)zo.addEventListener('click',function(){var a=pbTParseExpr(from),b=pbTParseExpr(to),c=(a+b)/2,w=(b-a)*2,now=Date.now(),nb=Math.min(now,c+w/2);set(pbTFmtAbs(nb-w),nb===now?'now':pbTFmtAbs(nb));});
  el.pbSet=function(f,t){return set(f,t);};el.pbRange=function(){return {from:from,to:to,fromMs:pbTParseExpr(from),toMs:pbTParseExpr(to)};};set(from,to,true);}
/* Refresh picker: .pb-refresh[data-refresh]; menu items data-interval (seconds, 0 = off). Fires refresh on click and on each tick. */
function pbRefresh(el){var go=el.querySelector('[data-refresh-now]'),menu=el.querySelector('.pb-menu'),trig=el.querySelector('[data-refresh-menu]'),lab=el.querySelector('[data-refresh-label]'),bar=document.createElement('span'),sec=+(el.dataset.interval||0),t0=0,raf=0,tm=0;
  bar.className='pb-refresh__bar';go.appendChild(bar);menu.id=menu.id||pbId('pb-refresh');menu.setAttribute('popover','');trig.setAttribute('popovertarget',menu.id);
  function fire(){pbEmit(el,'pb:refresh',{interval:sec});t0=Date.now();}
  function tick(){if(!sec){bar.style.setProperty('--p','0%');return;}var p=Math.min(1,(Date.now()-t0)/(sec*1000));bar.style.setProperty('--p',(p*100)+'%');if(p>=1)fire();raf=requestAnimationFrame(tick);}
  function set(s){sec=s;el.dataset.interval=s;el.toggleAttribute('data-on',!!s);lab.textContent=s?(s<60?s+'s':s/60+'m'):pbStrings.off;trig.setAttribute('aria-label',pbT('autoRefresh',{state:s?pbT('everyN',{n:lab.textContent}):pbStrings.off.toLowerCase()}));menu.querySelectorAll('[data-interval]').forEach(function(i){i.setAttribute('aria-checked',+i.dataset.interval===s)});cancelAnimationFrame(raf);t0=Date.now();if(s)tick();else bar.style.setProperty('--p','0%');}
  go.addEventListener('click',function(){fire();go.classList.add('pb-spin-once');setTimeout(function(){go.classList.remove('pb-spin-once')},600);});
  menu.addEventListener('click',function(e){var i=e.target.closest('[data-interval]');if(i){set(+i.dataset.interval);menu.hidePopover();trig.focus();}});
  menu.addEventListener('toggle',function(e){if(e.newState==='open'&&typeof pbPlace==='function')pbPlace(trig,menu,{align:'end'});});
  pbOnDoc('visibilitychange',el,function(){if(document.hidden)cancelAnimationFrame(raf);else if(sec){tick();}});
  el.pbSet=set;set(sec);}
/* Time-series chart: figure.pb-ts[data-ts] with JSON {series:[{name,c,data:[[t,v]]}], unit, h, xFormat:"date", threshold:{v,label}}. Crosshair, legend toggles, drag to zoom. Fires zoom {fromMs,toMs}. */
function pbTimeSeries(el){var D=JSON.parse((el.querySelector('script[type="application/json"]')||{}).textContent||'{}'),plot=el.querySelector('.pb-ts__plot'),leg=el.querySelector('.pb-ts__legend'),rst=el.querySelector('.pb-ts__reset'),tip=document.createElement('div'),NS='http://www.w3.org/2000/svg',dom=null,off={},W=0,H=0,P={l:40,r:8,t:10,b:22},u=D.unit||'',sel=null,hx=null,cid=pbId('pb-ts-clip');
  tip.className='pb-ts__tip';plot.appendChild(tip);plot.tabIndex=0;plot.setAttribute('role','img');
  function S(){return D.series||[];}
  function full(){var a=Infinity,b=-Infinity;S().forEach(function(s){s.data.forEach(function(p){if(p[0]<a)a=p[0];if(p[0]>b)b=p[0];})});return [a,b];}
  function nice(max){var n=4,raw=max/n,p=Math.pow(10,Math.floor(Math.log10(raw||1))),f=raw/p,st=(f<=1?1:f<=2?2:f<=2.5?2.5:f<=3?3:f<=5?5:10)*p;return {max:st*Math.ceil(max/st)||1,step:st||1};}
  function fmtV(v){return Math.abs(v)>=1000?(v/1000).toFixed(1)+'k':String(Math.round(v*10)/10);}
  function fmtT(t,span){var d=new Date(t);if(D.xFormat==='date')return (d.getUTCMonth()+1)+'/'+d.getUTCDate();if(span>2*864e5)return (d.getMonth()+1)+'/'+d.getDate()+(span<10*864e5?' '+String(d.getHours()).padStart(2,'0')+'h':'');return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');}
  function draw(){W=plot.clientWidth;H=plot.clientHeight;if(!W||!S().some(function(x){return x.data&&x.data.length}))return;var d=dom||full(),span=d[1]-d[0]||1,vis=S().filter(function(s){return !off[s.name]}),mx=0;
    vis.forEach(function(s){s.data.forEach(function(p){if(p[0]>=d[0]&&p[0]<=d[1]&&p[1]>mx)mx=p[1];})});if(D.threshold&&D.threshold.v>mx)mx=D.threshold.v;var nv=D.max?{max:D.max,step:D.max/(D.ticks||4)}:nice(mx*1.05);
    function X(t){return P.l+(t-d[0])/span*(W-P.l-P.r);}function Y(v){return P.t+(1-v/nv.max)*(H-P.t-P.b);}el._X=X;el._Y=Y;el._d=d;
    var h='';for(var v=0;v<=nv.max+1e-9;v+=nv.step){h+='<line class="pb-grid" x1="'+P.l+'" x2="'+(W-P.r)+'" y1="'+Y(v)+'" y2="'+Y(v)+'"/><text class="pb-axis" x="'+(P.l-6)+'" y="'+(Y(v)+4)+'" text-anchor="end">'+fmtV(v)+'</text>';}
    var nt=Math.max(2,Math.floor((W-P.l)/90)),tk=[],i;
    if(D.xFormat==='date'){var dd=864e5,st=Math.max(1,Math.ceil(span/dd/nt)),t0=Math.ceil((d[0]-432e5)/dd)*dd+432e5;for(var t=t0;t<=d[1]+1;t+=st*dd)tk.push(t);}
    else for(i=0;i<=nt;i++)tk.push(d[0]+span*i/nt);
    tk.forEach(function(t,k){var x=X(t),a=D.xFormat==='date'?(x<P.l+24?'start':x>W-P.r-24?'end':'middle'):(k===0?'start':k===nt?'end':'middle');h+='<text class="pb-axis" x="'+x+'" y="'+(H-6)+'" text-anchor="'+a+'">'+fmtT(t,span)+'</text>';});
    /* A zoomed line runs on to the next point outside the range, so lines and areas are clipped to the plot. */
    h+='<clipPath id="'+cid+'"><rect x="'+(P.l-1)+'" y="0" width="'+Math.max(0,W-P.l-P.r+2)+'" height="'+(H-P.b+2)+'"/></clipPath><g class="pb-ts__data" clip-path="url(#'+cid+')">';
    S().forEach(function(s,si){if(off[s.name])return;var pts=s.data.filter(function(p,k,a){return (p[0]>=d[0]&&p[0]<=d[1])||(a[k+1]&&a[k+1][0]>=d[0]&&p[0]<d[0])||(a[k-1]&&a[k-1][0]<=d[1]&&p[0]>d[1])});if(!pts.length)return;
      var line=pts.map(function(p,k){return (k?'L':'M')+X(p[0]).toFixed(1)+' '+Y(p[1]).toFixed(1)}).join(' ');
      if(si===0&&D.area!==false)h+='<path class="pb-ts__area" data-s="'+si+'" d="'+line+' L'+X(pts[pts.length-1][0]).toFixed(1)+' '+Y(0)+' L'+X(pts[0][0]).toFixed(1)+' '+Y(0)+'Z" data-style="fill:'+s.c+'"/>';
      h+='<path class="pb-ts__line" data-s="'+si+'" d="'+line+'" data-style="stroke:'+s.c+'"'+(s.dash?' stroke-dasharray="5 4"':'')+'/>';});h+='</g>';
    if(D.threshold){h+='<line class="pb-ts__threshold" x1="'+P.l+'" x2="'+(W-P.r)+'" y1="'+Y(D.threshold.v)+'" y2="'+Y(D.threshold.v)+'"/><text class="pb-ts__thlabel" x="'+(W-P.r)+'" y="'+(Y(D.threshold.v)-6)+'" text-anchor="end">'+pbEsc(D.threshold.label||'')+'</text>';}
    h+='<g class="pb-ts__hover"></g><rect class="pb-ts__sel" x="0" y="'+P.t+'" width="0" height="'+(H-P.t-P.b)+'" data-style="display:none"/>';
    var svg=plot.querySelector('svg');if(!svg){svg=document.createElementNS(NS,'svg');plot.insertBefore(svg,tip);}svg.setAttribute('viewBox','0 0 '+W+' '+H);svg.innerHTML=h,pbStyled(svg);
    plot.setAttribute('aria-label',(el.querySelector('.pb-eyebrow')||{}).textContent+': '+vis.map(function(s){var l=s.data[s.data.length-1];return s.name+' '+fmtV(l[1])+u}).join(', ')+'. Arrow keys read values.');
    if(rst)rst.hidden=!dom;legend();if(hx!=null)hover(hx);}
  function legend(){if(!leg)return;leg.innerHTML=S().map(function(s){var l=s.data[s.data.length-1];return '<li><button type="button" data-n="'+pbEsc(s.name)+'" aria-pressed="'+!off[s.name]+'" title="Click to hide, Alt-click to show only this"><i data-style="--c:'+s.c+'"></i>'+pbEsc(s.name)+' <span>'+fmtV(l[1])+u+'</span></button></li>'}).join(''),pbStyled(leg);}
  function inDom(s){var d=el._d;return s.data.filter(function(p){return p[0]>=d[0]&&p[0]<=d[1]});}
  function near(s,t){var a=inDom(s);if(!a.length)return null;var lo=0,hi=a.length-1;while(hi-lo>1){var m=(lo+hi)>>1;if(a[m][0]<t)lo=m;else hi=m;}return Math.abs(a[lo][0]-t)<Math.abs(a[hi][0]-t)?a[lo]:a[hi];}
  function hover(x){hx=x;var d=el._d,X=el._X,Y=el._Y;if(!d)return;var t=d[0]+(x-P.l)/(W-P.l-P.r)*(d[1]-d[0]);if(x<P.l||x>W-P.r){out();return;}var g=plot.querySelector('.pb-ts__hover'),vis=S().filter(function(s){return !off[s.name]});var p0=null;vis.forEach(function(s){p0=p0||near(s,t);});if(!p0){out();return;}var cx=X(p0[0]);
    var h='<line class="pb-ts__cross" x1="'+cx+'" x2="'+cx+'" y1="'+P.t+'" y2="'+(H-P.b)+'"/>';vis.forEach(function(s){var p=near(s,t);if(p)h+='<circle class="pb-ts__dot" cx="'+X(p[0])+'" cy="'+Y(p[1])+'" r="4" data-style="fill:'+s.c+'"/>';});g.innerHTML=h,pbStyled(g);
    tip.innerHTML='<b>'+(D.xFormat==='date'?new Date(p0[0]).toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric',timeZone:'UTC'}):new Date(p0[0]).toLocaleString(undefined,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}))+'</b>'+S().map(function(s){var p=near(s,t);if(!p)return '';return '<span class="pb-bars__tr"'+(off[s.name]?' data-off':'')+'><i data-style="--c:'+s.c+'"></i>'+pbEsc(s.name)+'<span>'+fmtV(p[1])+u+'</span></span>'}).join(''),pbStyled(tip);
    tip.setAttribute('data-show','');var tw=tip.offsetWidth;tip.style.left=(cx+14+tw>W?cx-14-tw:cx+14)+'px';}
  function out(){hx=null;tip.removeAttribute('data-show');var g=plot.querySelector('.pb-ts__hover');if(g)g.innerHTML='',pbStyled(g);}
  plot.addEventListener('pointermove',function(e){var r=plot.getBoundingClientRect(),x=e.clientX-r.left;if(sel){var a=Math.max(P.l,Math.min(sel,x)),b=Math.min(W-P.r,Math.max(sel,x)),R=plot.querySelector('.pb-ts__sel');R.style.display='';R.setAttribute('x',a);R.setAttribute('width',b-a);}hover(x);});
  plot.addEventListener('pointerleave',function(){if(!sel)out();});
  plot.addEventListener('pointerdown',function(e){if(e.button!==0)return;var r=plot.getBoundingClientRect();sel=e.clientX-r.left;plot.setPointerCapture(e.pointerId);});
  plot.addEventListener('pointerup',function(e){if(sel==null)return;var r=plot.getBoundingClientRect(),x=e.clientX-r.left,a=Math.min(sel,x),b=Math.max(sel,x);sel=null;var R=plot.querySelector('.pb-ts__sel');if(R)R.style.display='none';
    if(b-a>8){var d=el._d,span=d[1]-d[0],ta=d[0]+(Math.max(P.l,a)-P.l)/(W-P.l-P.r)*span,tb=d[0]+(Math.min(W-P.r,b)-P.l)/(W-P.l-P.r)*span;
      /* Fewer than two points draw no line: leave the range as it was. */
      if(!S().some(function(s){return !off[s.name]&&s.data.filter(function(p){return p[0]>=ta&&p[0]<=tb}).length>1}))return;
      dom=[ta,tb];draw();pbEmit(el,'pb:zoom',{fromMs:ta,toMs:tb});}});
  plot.addEventListener('keydown',function(e){var d=el._d;if(!d)return;var step=(W-P.l-P.r)/40;if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();hover(Math.max(P.l,Math.min(W-P.r,(hx==null?W-P.r:hx)+(e.key==='ArrowRight'?step:-step))));}else if(e.key==='Escape'){out();if(dom){dom=null;draw();pbEmit(el,'pb:zoom',null);}}});
  plot.addEventListener('blur',out);
  if(leg)leg.addEventListener('click',function(e){var b=e.target.closest('[data-n]');if(!b)return;var n=b.dataset.n;if(e.altKey){var solo=S().every(function(s){return s.name===n||off[s.name]});S().forEach(function(s){off[s.name]=solo?false:s.name!==n});}else{off[n]=!off[n];if(S().every(function(s){return off[s.name]}))off[n]=false;}draw();});
  if(leg)leg.addEventListener('mouseover',function(e){var b=e.target.closest('[data-n]');el.toggleAttribute('data-focus',!!b);plot.querySelectorAll('.pb-ts__line,.pb-ts__area').forEach(function(p){var s=S()[+p.dataset.s];p.toggleAttribute('data-focus',!!b&&s&&s.name===b.dataset.n);});});
  if(leg)leg.addEventListener('mouseleave',function(){el.removeAttribute('data-focus');});
  if(rst)rst.addEventListener('click',function(){dom=null;draw();pbEmit(el,'pb:zoom',null);});
  if(window.ResizeObserver)new ResizeObserver(function(){draw()}).observe(plot);
  el.pbSetData=function(d){D=d;dom=null;draw();};el.pbZoom=function(a,b){dom=a==null?null:[a,b];draw();};draw();}
/* Share dialog: dialog.pb-share[data-share]. Fires change with the settings, invite / remove / stop with details. */
function pbShare(dlg){var acc=dlg.querySelector('[data-share-access]'),link=dlg.querySelector('[data-share-link]'),pw=dlg.querySelector('[data-share-pw]'),lim=dlg.querySelector('[data-share-limit]'),ppl=dlg.querySelector('.pb-share__people'),inv=dlg.querySelector('[data-share-invite]'),role=dlg.querySelector('[data-share-role]'),ib=dlg.querySelector('[data-share-add]'),err=dlg.querySelector('[data-share-err]'),url=link?link.value:'';
  function state(){var o={access:acc.value,expires:(dlg.querySelector('[data-share-exp] input:checked')||{}).value,password:pw&&pw.checked,limit:lim&&lim.checked?+(dlg.querySelector('[data-share-limitn]')||{}).value:null,downloads:(dlg.querySelector('[data-share-dl]')||{}).checked,people:Array.from(ppl.querySelectorAll('li')).map(function(l){return {who:l.dataset.who,role:(l.querySelector('select')||{}).value||'owner'}})};pbEmit(dlg,'pb:change',o);return o;}
  function sync(){var off=acc.value==='off';dlg.toggleAttribute('data-off',off);if(link){link.value=off?pbStrings.sharingOff:acc.value==='people'?url+'  (people below only)':url;}
    dlg.querySelectorAll('[data-share-sub]').forEach(function(s){var c=dlg.querySelector('[data-share-'+s.dataset.shareSub+']');s.hidden=!(c&&c.checked);});}
  dlg.addEventListener('change',function(e){if(e.target.closest&&e.target.closest('.pb-share')&&e.isTrusted){sync();state();}});
  function add(who,r){var li=document.createElement('li');li.dataset.who=who;li.innerHTML='<div class="pb-person"><span class="pb-avatar pb-avatar--sm" data-avatar data-name="'+pbEsc(who)+'"></span><span><span class="pb-person__name">'+pbEsc(who)+'</span></span></div><span class="pb-select pb-select--sm"><select aria-label="'+pbEsc(pbT('accessFor',{who:who}))+'"><option value="view"'+(r==='view'?' selected':'')+'>'+pbEsc(pbStrings.canView)+'</option><option value="edit"'+(r==='edit'?' selected':'')+'>'+pbEsc(pbStrings.canEdit)+'</option></select></span><button type="button" class="pb-btn pb-btn--ghost pb-btn--icon pb-btn--sm" data-share-remove aria-label="'+pbEsc(pbT('removeItem',{item:who}))+'"><span class="pb-icon pb-icon--close"></span></button>',pbStyled(li);ppl.appendChild(li);if(typeof pbAvatar==='function')pbAvatar(li.querySelector('[data-avatar]'));}
  if(ib)ib.addEventListener('click',function(){var v=inv.value.trim();if(!v||!/^[\w.+-]+(@[\w-]+\.[\w.-]+)?$/.test(v)){err.textContent=pbStrings.inviteHint;err.hidden=false;inv.focus();return;}
    if(Array.from(ppl.querySelectorAll('li')).some(function(l){return l.dataset.who===v})){err.textContent=pbT('hasAccess',{who:v});err.hidden=false;return;}err.hidden=true;add(v,role.value);inv.value='';inv.focus();pbEmit(dlg,'pb:invite',{who:v,role:role.value});state();});
  if(inv)inv.addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();ib.click();}});
  ppl.addEventListener('click',function(e){var b=e.target.closest('[data-share-remove]');if(!b)return;var li=b.closest('li');pbEmit(dlg,'pb:remove',{who:li.dataset.who});li.remove();state();});
  var cp=dlg.querySelector('[data-share-copy]');if(cp)cp.addEventListener('click',function(){if(acc.value==='off')return;var l=cp.querySelector('span:not(.pb-icon)');(navigator.clipboard?navigator.clipboard.writeText(url):Promise.reject()).then(function(){l.textContent=pbStrings.copied;pbAnnounce(pbStrings.copied);setTimeout(function(){l.textContent=pbStrings.copy},1500)},function(){link.select();l.textContent=pbStrings.copyFallback.replace('{key}',pbKey('mod+C'));});});
  var qb=dlg.querySelector('[data-share-qr]'),qp=dlg.querySelector('.pb-share__qr');if(qb&&qp){qb.addEventListener('click',function(){var o=qp.hidden;qp.hidden=!o;qb.setAttribute('aria-expanded',o);if(o&&typeof pbQRCode==='function'){qp.querySelector('[data-qr]').dataset.qr=url;var c=qp.querySelector('.pb-qr__code');c.innerHTML='',pbStyled(c);pbQRCode(qp.querySelector('[data-qr]'));}});}
  var stop=dlg.querySelector('[data-share-stop]');if(stop)stop.addEventListener('click',function(){var go=function(ok){if(!ok)return;acc.value='off';sync();state();pbEmit(dlg,'pb:stop',null);};if(typeof pbConfirm==='function')pbConfirm({title:pbStrings.stopSharingQ,body:pbStrings.stopSharingBody,danger:true,confirm:pbStrings.stopSharing,container:dlg.closest('section')||document.body}).then(go);else go(confirm(pbStrings.stopSharingQ));});
  dlg.pbState=state;sync();}

/* File preview pane: pane.pbShow({name, kind: image|video|text|pdf|folder|file, size, date, src, text, lang, pages, owner, path, sha}) */
function pbFilePreview(pane){var head=pane.querySelector('.pb-fpreview__name'),body=pane.querySelector('.pb-fpreview__body'),meta=pane.querySelector('.pb-fpreview__meta'),acts=pane.querySelector('.pb-fpreview__acts');pbScrollRegion(meta,pbStrings.fileDetails);
  function hlLine(l,lang){var e=pbEsc(l);if(lang==='yaml'){var c=e.indexOf('#');var cm='';if(c>=0&&!/["']/.test(e.slice(0,c))){cm='<span class="tok-c">'+e.slice(c)+'</span>';e=e.slice(0,c);}e=e.replace(/^(\s*-?\s*)([\w.-]+)(:)/,'$1<span class="tok-k">$2</span><span class="tok-p">$3</span>').replace(/(&quot;[^&]*&quot;)/g,'<span class="tok-s">$1</span>').replace(/(:\s+)(\d[\w:.]*)$/,'$1<span class="tok-n">$2</span>');return e+cm;}return e;}
  pane.pbShow=function(f){if(!f){head.textContent=pbStrings.nothingSelected;body.className='pb-fpreview__body';body.innerHTML='<p class="pb-fpreview__empty">'+pbEsc(pbStrings.selectToPreview)+'</p>';meta.hidden=true;if(acts)acts.hidden=true;return;}
    head.innerHTML=pbEsc(f.name)+'<small>'+pbEsc([f.kind,f.size].filter(Boolean).join(' · '))+'</small>',pbStyled(head);if(acts)acts.hidden=f.kind==='folder';meta.hidden=false;
    var k=f.kind,h='';body.className='pb-fpreview__body pb-fpreview__body--'+k;
    if(k==='image')h='<img src="'+pbEsc(f.src)+'" alt="'+pbEsc(f.alt||f.name)+'">';
    else if(k==='video')h='<figure class="pb-player" data-player aria-label="'+pbEsc(f.name)+'"><video src="'+pbEsc(f.src)+'"'+(f.poster?' poster="'+pbEsc(f.poster)+'"':'')+' preload="metadata" playsinline></video></figure>';
    else if(k==='text')h='<pre tabindex="0" aria-label="'+pbEsc(f.name)+' contents">'+(f.text||'').replace(/\n$/,'').split('\n').map(function(l){return '<span class="ln">'+hlLine(l,f.lang)+'</span>'}).join('')+'</pre>';
    else if(k==='pdf')h='<div class="pb-fpreview__pdf"><div class="pb-fpreview__page" aria-hidden="true"><i></i>'+'<i></i>'.repeat(12)+'</div><span class="pb-note">Page 1 of '+(f.pages||1)+'</span><a class="pb-btn pb-btn--sm" href="'+pbEsc(f.src||'#')+'" target="_blank" rel="noopener"><span class="pb-icon pb-icon--link-external"></span>Open PDF</a></div>';
    else if(k==='folder')h='<p class="pb-fpreview__empty">'+pbEsc(f.name)+' holds '+pbEsc(f.count||'no')+' items. Open it to browse.</p>';
    else h='<p class="pb-fpreview__empty">'+pbEsc(pbStrings.noPreview)+'</p>';
    body.innerHTML=h,pbStyled(body);var pl=body.querySelector('[data-player]');if(pl&&typeof pbPlayer==='function')pbPlayer(pl);
    var rows=[['type',f.type||f.kind],['size',f.size],['modified',f.date],['owner',f.owner],['path',f.path],['sha256',f.sha]].filter(function(r){return r[1]});
    meta.innerHTML='<dl class="pb-dl pb-dl--grid">'+rows.map(function(r){return '<div><dt>'+r[0]+'</dt><dd class="pb-mono"'+(r[0]==='sha256'||r[0]==='path'?' data-wrap':'')+'>'+pbEsc(r[1])+'</dd></div>'}).join('')+'</dl>',pbStyled(meta);};
  var x=pane.querySelector('[data-fpreview-close]');if(x)x.addEventListener('click',function(){pane.pbShow(null);pbEmit(pane,'pb:close',null);});
  pane.pbShow(null);}

/* Data table tools: .pb-dt[data-dt] with JSON {columns:[{key,label,type,num,editable,sticky,width,hidden,wrap}], rows:[{..., detail:{}}]}. Fires edit {row, key, value, old}. */
function pbDataTable(el){var D=JSON.parse((el.querySelector('script[type="application/json"]')||{}).textContent||'{}'),C=D.columns||[],R=(D.rows||[]).map(function(r,i){r.__i=i;return r;}),open={},sortK=null,dir=1,q='';
  var scroll=el.querySelector('.pb-tablescroll'),srch=el.querySelector('[data-dt-search]'),cnt=el.querySelector('[data-dt-count]'),colsBtn=el.querySelector('[data-dt-cols]'),colsMenu=el.querySelector('.pb-dt__cols'),exp=el.querySelector('[data-dt-export]'),hasDetail=R.some(function(r){return r.detail});if(hasDetail)el.classList.add('pb-dt--detail');
  var ST={up:'ok',running:'ok',healthy:'ok',ok:'ok',slow:'warn',degraded:'warn',restarting:'warn',warn:'warn',down:'down',failed:'down',stopped:'paused',paused:'paused'};
  function cell(c,r){var v=r[c.key];if(c.type==='status')return '<span class="pb-badge" data-status="'+(ST[v]||'unknown')+'"><span class="pb-icon"></span>'+pbEsc(v)+'</span>';if(c.type==='tags')return (v||[]).map(function(t){return '<span class="pb-pill pb-pill--xs">'+pbEsc(t)+'</span>'}).join(' ');return pbEsc(v)+(c.unit&&v!==''&&v!=null?(c.unit==='%'?'':' ')+c.unit:'');}
  function vis(){return C.filter(function(c){return !c.hidden});}
  function rows(){var L=R.filter(function(r){return !q||C.some(function(c){return String(r[c.key]==null?'':r[c.key]).toLowerCase().indexOf(q)>=0})});if(sortK){var c=C.filter(function(x){return x.key===sortK})[0];L.sort(function(a,b){var x=a[sortK],y=b[sortK];return (c.num?(+x||0)-(+y||0):String(x).localeCompare(String(y)))*dir;});}return L;}
  function render(){var V=vis(),L=rows(),h='<table class="pb-table" role="grid"><thead><tr>'+(hasDetail?'<th class="pb-dt__detailcol"><span class="pb-sr">'+pbEsc(pbStrings.details)+'</span></th>':'');
    V.forEach(function(c){h+='<th class="pb-dt__th'+(c.num?' pb-num':'')+(c.sticky?' pb-dt__sticky':'')+'" data-k="'+c.key+'"'+(c.width?' data-style="width:'+c.width+'px;--w:'+c.width+'px"':'')+(c.sort===false?'':' aria-sort="'+(sortK===c.key?(dir>0?'ascending':'descending'):'none')+'"')+'>'+(c.sort===false?pbEsc(c.label):'<button type="button" class="pb-th-sort">'+pbEsc(c.label)+'</button>')+'<span class="pb-dt__resize" role="separator" aria-orientation="vertical" tabindex="-1" data-keys="arrows" aria-valuemin="60" aria-valuemax="800"'+(c.width?' aria-valuenow="'+c.width+'"':'')+' aria-label="'+pbEsc(pbT('resizeColumn',{label:c.label}))+'" data-k="'+c.key+'"></span></th>';});
    h+='</tr></thead><tbody>';
    L.forEach(function(r){h+='<tr data-i="'+r.__i+'">'+(hasDetail?'<td>'+(r.detail?'<button type="button" class="pb-dt__exp" aria-expanded="'+!!open[r.__i]+'" aria-label="'+pbEsc(pbT('detailsFor',{name:r[C[0].key]}))+'"><span class="pb-icon pb-icon--chevron-right"></span></button>':'')+'</td>':'');
      V.forEach(function(c){h+='<td class="pb-dt__cell'+(c.num?' pb-num':'')+(c.mono?' pb-mono':'')+(c.sticky?' pb-dt__sticky pb-table__name':'')+(c.wrap?' pb-dt__wrap':'')+(c.editable?' pb-dt__cell--edit':'')+'" data-k="'+c.key+'"'+(c.editable?' title="'+pbEsc(pbStrings.editHint)+'"':'')+(c.width?' data-style="--w:'+c.width+'px"':'')+' data-label="'+pbEsc(c.label)+'">'+cell(c,r)+'</td>';});
      h+='</tr>';if(r.detail&&open[r.__i])h+='<tr class="pb-dt__detail"><td colspan="'+(V.length+1)+'"><dl class="pb-dl pb-dl--grid">'+Object.keys(r.detail).map(function(k){return '<div><dt>'+pbEsc(k)+'</dt><dd class="pb-mono">'+pbEsc(r.detail[k])+'</dd></div>'}).join('')+'</dl></td></tr>';});
    if(!L.length)h+='<tr><td colspan="'+(V.length+1)+'" class="pb-table__empty">'+pbEsc(pbT('noRowsMatch',{q:q}))+'</td></tr>';
    scroll.innerHTML=h+'</tbody></table>',pbStyled(scroll);sizes();grid.sync();if(cnt)cnt.textContent=L.length===R.length?pbT('nRows',{n:pbNum(R.length)}):pbT('nOfRows',{n:pbNum(L.length),total:pbNum(R.length)});}
  /* One tab stop for the table (pbGridKeys): arrows move between cells, Enter or F2 edits, Enter on a header sorts; a resize handle keeps ←/→. */
  function tgt(tr){return [].map.call(tr.cells,function(c){var w=c.querySelectorAll('.pb-th-sort,.pb-dt__exp,.pb-dt__resize');return w.length?[].slice.call(w):[c];}).reduce(function(a,b){return a.concat(b);},[]);}
  var grid=pbGridKeys(scroll,{rows:function(){return [].slice.call(scroll.querySelectorAll('tr'));},targets:tgt,
    key:function(t){var c=t.closest('td,th'),tr=t.closest('tr');return (tr.dataset.i||(tr.parentNode.tagName==='THEAD'?'h':'x'))+':'+(c?c.cellIndex:0)+(t.classList.contains('pb-dt__resize')?'r':'');}});
  /* A set width is the column's width (not only a cap): th and td get width, min-width and max-width from --w. */
  function sizes(){scroll.querySelectorAll('.pb-dt__resize').forEach(function(h){var th=h.closest('th');h.setAttribute('aria-valuenow',Math.round(th.getBoundingClientRect().width));});}
  function menu(){if(!colsMenu)return;colsMenu.innerHTML=C.map(function(c,i){return '<label class="pb-choice"><input type="checkbox" class="pb-check" data-col="'+i+'"'+(c.hidden?'':' checked')+(c.sticky?' disabled':'')+'>'+pbEsc(c.label)+'</label>'}).join(''),pbStyled(colsMenu);}
  scroll.addEventListener('click',function(e){var s=e.target.closest('.pb-th-sort');if(s){var k=s.closest('th').dataset.k;dir=sortK===k?-dir:1;sortK=k;render();var nb=scroll.querySelector('th[data-k="'+k+'"] .pb-th-sort');if(nb)nb.focus();return;}
    var x=e.target.closest('.pb-dt__exp');if(x){var i=+x.closest('tr').dataset.i;open[i]=!open[i];render();var nx=scroll.querySelector('tr[data-i="'+i+'"] .pb-dt__exp');if(nx)nx.focus();}});
  function edit(td){if(td.querySelector('input'))return;var tr=td.closest('tr'),r=R[+tr.dataset.i],k=td.dataset.k,c=C.filter(function(x){return x.key===k})[0],old=r[k],inp=document.createElement('input');inp.className='pb-dt__editor';inp.value=old==null?'':old;if(c.num)inp.inputMode='decimal';inp.setAttribute('aria-label',pbT('editCell',{label:c.label}));td.innerHTML='',pbStyled(td);td.appendChild(inp);inp.focus();inp.select();var done=false;
    function fin(save){if(done)return;done=true;if(save){var v=c.num?parseFloat(inp.value):inp.value.trim();if(c.num&&isNaN(v))v=old;r[k]=v;}render();var nt=scroll.querySelector('tr[data-i="'+r.__i+'"] td[data-k="'+k+'"]');if(nt){nt.focus();if(save&&r[k]!==old){nt.setAttribute('data-saved','');pbEmit(el,'pb:edit',{row:r,key:k,value:r[k],old:old});}}}
    inp.addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();fin(true);}else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();fin(false);}});inp.addEventListener('blur',function(){fin(true);});}
  scroll.addEventListener('dblclick',function(e){var td=e.target.closest('.pb-dt__cell--edit');if(td)edit(td);});
  scroll.addEventListener('keydown',function(e){var td=e.target.closest&&e.target.closest('.pb-dt__cell--edit');if(td&&e.target===td&&(e.key==='Enter'||e.key==='F2')){e.preventDefault();edit(td);return;}
    var rz=e.target.closest&&e.target.closest('.pb-dt__resize');if(rz&&!e.shiftKey&&(e.key==='ArrowLeft'||e.key==='ArrowRight')){e.preventDefault();var c=C.filter(function(x){return x.key===rz.dataset.k})[0],th=rz.closest('th');c.width=Math.max(60,(c.width||th.offsetWidth)+(e.key==='ArrowRight'?16:-16));render();var n=scroll.querySelector('.pb-dt__resize[data-k="'+c.key+'"]');if(n)n.focus();}});
  scroll.addEventListener('pointerdown',function(e){var rz=e.target.closest('.pb-dt__resize');if(!rz)return;e.preventDefault();var th=rz.closest('th'),c=C.filter(function(x){return x.key===rz.dataset.k})[0],x0=e.clientX,w0=th.offsetWidth;rz.setAttribute('data-active','');el.setAttribute('data-resizing','');rz.setPointerCapture(e.pointerId);
    function mv(ev){c.width=Math.max(60,w0+ev.clientX-x0);th.style.width=c.width+'px';th.style.setProperty('--w',c.width+'px');scroll.querySelectorAll('td[data-k="'+c.key+'"]').forEach(function(td){td.style.setProperty('--w',c.width+'px')});}
    function up(){rz.removeEventListener('pointermove',mv);rz.removeEventListener('pointerup',up);rz.removeAttribute('data-active');el.removeAttribute('data-resizing');sizes();}rz.addEventListener('pointermove',mv);rz.addEventListener('pointerup',up);});
  if(srch)srch.addEventListener('input',function(){q=srch.value.trim().toLowerCase();render();});
  el.querySelectorAll('[data-dt-density] input').forEach(function(i){if(i.checked)el.dataset.density=i.value;i.addEventListener('change',function(){if(i.checked)el.dataset.density=i.value;});});
  if(colsBtn&&colsMenu){colsMenu.id=colsMenu.id||pbId('pb-dtcols');colsMenu.setAttribute('popover','');colsBtn.setAttribute('popovertarget',colsMenu.id);colsMenu.addEventListener('toggle',function(e){if(e.newState==='open'){menu();if(typeof pbPlace==='function')pbPlace(colsBtn,colsMenu,{align:'end'});}});
    colsMenu.addEventListener('change',function(e){var i=e.target.dataset.col;if(i==null)return;C[+i].hidden=!e.target.checked;if(!vis().length){C[+i].hidden=false;e.target.checked=true;}render();});}
  if(exp)exp.addEventListener('click',function(){var V=vis(),L=rows(),esc=function(v){v=Array.isArray(v)?v.join(' '):v==null?'':String(v);return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;},csv=[V.map(function(c){return esc(c.label)}).join(',')].concat(L.map(function(r){return V.map(function(c){return esc(r[c.key])}).join(',')})).join('\n');
    var a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download=(el.dataset.name||'table')+'.csv';document.body.appendChild(a);a.click();setTimeout(function(){URL.revokeObjectURL(a.href);a.remove();},500);pbEmit(el,'pb:export',csv);});
  pbScroller(scroll,el.getAttribute('aria-label')||el.dataset.name);
  el.pbRows=function(){return R;};render();}
Object.assign(pbStrings,Object.assign({threadHint:'{keys} to post',sending:'Sending…',notifyTestSent:'Test sent to {channel}',notifyTestFailed:'Could not send the test to {channel}',sessionLeft:'Signing out in {t}',saveFailed:'Could not save',evFailed:'failed',evFailedN:'{n} failed',evEventOne:'{n} event',evEventOther:'{n} events',evMore:'+{n} more',evToday:'today',evNone:'Nothing scheduled this month.',mdEmpty:'Nothing to preview.',mdCount:'{n} characters',mdBold:'bold',mdItalic:'italic',mdCode:'code',mdText:'text',threadNow:'just now',threadReply:'Reply',threadReplyTo:'Reply to {name}',threadResolve:'Resolve',threadReopen:'Reopen',threadResolved:'resolved',threadPost:'Post'},pbStrings));
/* Event calendar: .pb-evcal[data-evcal] with JSON {month:"YYYY-MM", today:"YYYY-MM-DD", kinds:{key:{label,c}}, events:[{date, time, title, kind, status, repeat:"daily"|"weekly:N"|"monthly:D"}]}.
   The month is an ARIA date grid with one tab stop: arrows move by day and week, Home and End to the week's ends, PageUp and PageDown by month (Shift: year). Enter or Space (or a click or tap) on a day with events
   opens the agenda at that day; under 620 px the day cells are the targets (44 px) and events show as marks. Fires pb:select with the event, and pb:day {date, events}. */
function pbEventCal(el){var D=JSON.parse((el.querySelector('script[type="application/json"]')||{}).textContent||'{}'),K=D.kinds||{},E=D.events||[],today=D.today?new Date(D.today+'T12:00:00'):new Date(),cur=D.month?new Date(D.month+'-01T12:00:00'):new Date(today.getFullYear(),today.getMonth(),1,12),view=el.dataset.view||'month',max=+(el.dataset.max||3),
  pr=new Intl.PluralRules(document.documentElement.lang||undefined),grid=el.querySelector('.pb-evcal__body'),title=el.querySelector('.pb-evcal__title'),fd=null,focusNext=false,agendaTo=null;
  function iso(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
  function at(s){return new Date(s+'T12:00:00');}
  function num(n,k){return pbFmt(pbStrings[k+(pr.select(n)==='one'?'One':'Other')],{n:n});}
  function on(d){var s=iso(d),dated=E.filter(function(e){return e.date===s&&!e.repeat});return E.filter(function(e){if(e.date===s&&!e.repeat)return true;if(e.repeat&&dated.some(function(x){return x.title===e.title&&x.time===e.time}))return false;if(e.date===s)return true;if(!e.repeat||s<e.date)return false;var r=e.repeat.split(':');if(r[0]==='daily')return true;if(r[0]==='weekly')return d.getDay()===+r[1];if(r[0]==='monthly')return d.getDate()===+r[1];return false;}).sort(function(a,b){return (a.time||'').localeCompare(b.time||'')});}
  function col(e){return e.status==='down'?'var(--down)':((K[e.kind]||{}).c||'var(--accent)');}
  function chip(e,d,tab){var k=K[e.kind]||{};return '<button type="button" class="pb-evcal__ev" data-style="--c:'+pbEsc(col(e))+'"'+(e.status?' data-status="'+pbEsc(e.status)+'"':'')+(tab?'':' tabindex="-1"')+' data-date="'+iso(d)+'" data-title="'+pbEsc(e.title)+'" title="'+pbEsc((e.time?e.time+' ':'')+e.title+(k.label?' · '+k.label:'')+(e.status==='down'?' · '+pbStrings.evFailed:''))+'">'+(e.time?'<b>'+pbEsc(e.time)+'</b>':'')+'<span>'+pbEsc(e.title)+'</span>'+(e.status==='down'?'<em class="pb-evcal__fail">'+pbEsc(pbStrings.evFailed)+'</em>':'')+'</button>';}
  function label(d,L){var f=L.filter(function(e){return e.status==='down'}).length;return d.toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric'})+(L.length?', '+num(L.length,'evEvent')+(f?', '+pbFmt(pbStrings.evFailedN,{n:f}):''):'');}
  function render(){var y=cur.getFullYear(),m=cur.getMonth();title.textContent=cur.toLocaleDateString(undefined,{month:'long',year:'numeric'});
    el.querySelectorAll('[data-evcal-view] input').forEach(function(i){i.checked=i.value===view});
    if(view==='agenda'){var h='<ol class="pb-evcal__agenda">',n=new Date(y,m+1,0).getDate(),any=false;for(var i=1;i<=n;i++){var d=new Date(y,m,i,12),L=on(d);if(!L.length)continue;any=true;
        h+='<li data-date="'+iso(d)+'"><h4 tabindex="-1">'+pbEsc(d.toLocaleDateString(undefined,{weekday:'short'}))+' '+i+'<small>'+(iso(d)===iso(today)?pbEsc(pbStrings.evToday):pbEsc(d.toLocaleDateString(undefined,{month:'short'})))+'</small></h4><ul>'+L.map(function(e){return '<li>'+chip(e,d,true)+'</li>'}).join('')+'</ul></li>';}
      grid.innerHTML=any?h+'</ol>':'<p class="pb-note">'+pbEsc(pbStrings.evNone)+'</p>',pbStyled(grid);
      if(agendaTo){var t=grid.querySelector('li[data-date="'+agendaTo+'"] h4');agendaTo=null;if(t)t.focus();}return;}
    if(!fd||fd.slice(0,7)!==iso(cur).slice(0,7))fd=(iso(today).slice(0,7)===iso(cur).slice(0,7))?iso(today):iso(cur);
    var first=new Date(y,m,1,12),start=new Date(first);start.setDate(1-first.getDay());
    var dows=[0,1,2,3,4,5,6].map(function(w){return '<div class="pb-evcal__dow" role="columnheader">'+pbEsc(new Date(2023,0,1+w,12).toLocaleDateString(undefined,{weekday:'short'}))+'</div>'}).join('');
    var h2='<div class="pb-evcal__grid" role="grid" aria-label="'+pbEsc(title.textContent)+'"><div class="pb-evcal__row" role="row">'+dows+'</div>';
    for(var c=0;c<42;c++){var d2=new Date(start);d2.setDate(start.getDate()+c);if(c>=35&&d2.getMonth()!==m)break;var L2=on(d2),out=d2.getMonth()!==m;
      if(c%7===0)h2+='<div class="pb-evcal__row" role="row">';
      h2+='<div class="pb-evcal__day" role="gridcell" tabindex="-1" data-date="'+iso(d2)+'"'+(out?' data-out':'')+(iso(d2)===iso(today)?' data-today aria-current="date"':'')+' aria-label="'+pbEsc(label(d2,L2))+'"><span class="pb-evcal__n">'+d2.getDate()+'</span>'+L2.slice(0,max).map(function(e){return chip(e,d2,false)}).join('')+(L2.length>max?'<button type="button" class="pb-evcal__more" tabindex="-1" data-more="'+iso(d2)+'">'+pbEsc(pbFmt(pbStrings.evMore,{n:L2.length-max}))+'</button>':'')+
        (L2.length?'<span class="pb-evcal__marks" aria-hidden="true">'+L2.slice(0,4).map(function(e){return '<i data-style="--c:'+pbEsc(col(e))+'"'+(e.status==='down'?' data-status="down"':'')+'></i>'}).join('')+'</span>':'')+'</div>'+(c%7===6?'</div>':'');}
    grid.innerHTML=h2+'</div>',pbStyled(grid);
    var cell=grid.querySelector('.pb-evcal__day[data-date="'+fd+'"]')||grid.querySelector('.pb-evcal__day:not([data-out])');cell.tabIndex=0;if(focusNext){focusNext=false;cell.focus();}}
  function go(d){fd=iso(d);if(fd.slice(0,7)!==iso(cur).slice(0,7))cur=new Date(d.getFullYear(),d.getMonth(),1,12);render();}
  function openDay(s){fd=s;var L=on(at(s));el.dispatchEvent(new CustomEvent('pb:day',{bubbles:true,detail:{date:s,events:L}}));if(L.length){view='agenda';agendaTo=s;render();}}
  function months(d,k){var t=new Date(d.getFullYear(),d.getMonth()+k,1,12);t.setDate(Math.min(d.getDate(),new Date(t.getFullYear(),t.getMonth()+1,0).getDate()));return t;}
  el.addEventListener('keydown',function(e){var c=e.target.closest&&e.target.closest('.pb-evcal__day');if(!c||e.target!==c)return;var d=at(c.dataset.date),n=null,k=e.key;
    if(k==='ArrowLeft'||k==='ArrowRight'||k==='ArrowUp'||k==='ArrowDown'){n=new Date(d);n.setDate(d.getDate()+({ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7})[k]);}
    else if(k==='Home'||k==='End'){n=new Date(d);n.setDate(d.getDate()+(k==='Home'?-d.getDay():6-d.getDay()));}
    else if(k==='PageUp'||k==='PageDown')n=months(d,(k==='PageUp'?-1:1)*(e.shiftKey?12:1));
    if(n){e.preventDefault();focusNext=true;go(n);}else if(k==='Enter'||k===' '){e.preventDefault();openDay(c.dataset.date);}});
  el.addEventListener('click',function(e){var b=e.target.closest('[data-evcal-nav]');if(b){var v=b.dataset.evcalNav;if(v==='today')cur=new Date(today.getFullYear(),today.getMonth(),1,12);else cur=new Date(cur.getFullYear(),cur.getMonth()+(v==='next'?1:-1),1,12);render();return;}
    var mo=e.target.closest('[data-more]');if(mo){openDay(mo.dataset.more);return;}
    var ev=e.target.closest('.pb-evcal__ev');if(ev){var d=at(ev.dataset.date),x=on(d).filter(function(z){return z.title===ev.dataset.title})[0];el.dispatchEvent(new CustomEvent('pb:select',{bubbles:true,detail:{date:ev.dataset.date,event:x}}));return;}
    var dc=e.target.closest('.pb-evcal__day');if(dc){fd=dc.dataset.date;openDay(dc.dataset.date);if(view==='month'){grid.querySelectorAll('.pb-evcal__day[tabindex="0"]').forEach(function(x){x.tabIndex=-1;});dc.tabIndex=0;}}});
  el.querySelectorAll('[data-evcal-view] input').forEach(function(i){i.addEventListener('change',function(){if(i.checked){view=i.value;render();}});});
  var lg=el.querySelector('.pb-evcal__legend');if(lg)lg.innerHTML=Object.keys(K).map(function(k){return '<span><i data-style="--c:'+pbEsc(K[k].c)+'"></i>'+pbEsc(K[k].label)+'</span>'}).join(''),pbStyled(lg);
  el.pbGo=function(ym){cur=new Date(ym+'-01T12:00:00');render();};render();}

/* Markdown: a small, safe renderer (escapes HTML first). */
function pbMarkdown(src){var out=[],lines=String(src).replace(/\r/g,'').split('\n'),i=0;
  function inl(s){s=pbEsc(s);var codes=[];s=s.replace(/`([^`]+)`/g,function(_,c){codes.push(c);return '\u0000'+(codes.length-1)+'\u0000';});
    s=s.replace(/\[([^\]]+)\]\(((?:https?:\/\/|\/|#)[^)\s]*)\)/g,'<a href="$2">$1</a>').replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>').replace(/(^|[^*])\*([^*]+)\*/g,'$1<em>$2</em>').replace(/~~([^~]+)~~/g,'<del>$1</del>');
    return s.replace(/\u0000(\d+)\u0000/g,function(_,n){return '<code>'+codes[+n]+'</code>';});}
  while(i<lines.length){var l=lines[i];
    if(/^```/.test(l)){var lang=l.slice(3).trim(),b=[];i++;while(i<lines.length&&!/^```/.test(lines[i]))b.push(lines[i++]);i++;out.push('<pre><code'+(lang?' data-lang="'+pbEsc(lang)+'"':'')+'>'+pbEsc(b.join('\n'))+'</code></pre>');continue;}
    var h=l.match(/^(#{1,4})\s+(.*)$/);if(h){out.push('<h'+(h[1].length+1)+'>'+inl(h[2])+'</h'+(h[1].length+1)+'>');i++;continue;}
    if(/^>\s?/.test(l)){var q=[];while(i<lines.length&&/^>\s?/.test(lines[i]))q.push(lines[i++].replace(/^>\s?/,''));out.push('<blockquote><p>'+inl(q.join(' '))+'</p></blockquote>');continue;}
    if(/^\s*[-*]\s+/.test(l)){var it=[];while(i<lines.length&&/^\s*[-*]\s+/.test(lines[i])){var t=lines[i++].replace(/^\s*[-*]\s+/,''),cb=t.match(/^\[( |x)\]\s+(.*)$/i);it.push(cb?'<li><label class="pb-md__task"><input type="checkbox" class="pb-check" disabled'+(cb[1].toLowerCase()==='x'?' checked':'')+'> '+inl(cb[2])+'</label></li>':'<li>'+inl(t)+'</li>');}out.push('<ul>'+it.join('')+'</ul>');continue;}
    if(/^\s*\d+[.)]\s+/.test(l)){var it2=[];while(i<lines.length&&/^\s*\d+[.)]\s+/.test(lines[i]))it2.push('<li>'+inl(lines[i++].replace(/^\s*\d+[.)]\s+/,''))+'</li>');out.push('<ol>'+it2.join('')+'</ol>');continue;}
    if(/^\s*(---|\*\*\*)\s*$/.test(l)){out.push('<hr>');i++;continue;}
    if(!l.trim()){i++;continue;}
    var p=[];while(i<lines.length&&lines[i].trim()&&!/^(#{1,4}\s|```|>|\s*[-*]\s+|\s*\d+[.)]\s+)/.test(lines[i]))p.push(lines[i++]);out.push('<p>'+inl(p.join(' '))+'</p>');}
  return out.join('\n');}
/* Markdown editor: .pb-md[data-md] with toolbar buttons data-md-cmd, view radios [data-md-view]. */
function pbMdEditor(el){var ta=el.querySelector('textarea'),pv=el.querySelector('.pb-md__preview'),cnt=el.querySelector('[data-md-count]'),tm=0;
  function up(){pv.innerHTML=pbMarkdown(ta.value)||'<p class="pb-note">'+pbEsc(pbStrings.mdEmpty)+'</p>',pbStyled(pv);if(cnt)cnt.textContent=pbFmt(pbStrings.mdCount,{n:ta.value.length});}
  function wrap(a,b,ph){var s=ta.selectionStart,e=ta.selectionEnd,v=ta.value,sel=v.slice(s,e)||ph;ta.setRangeText(a+sel+b,s,e,'select');if(!v.slice(s,e)){ta.setSelectionRange(s+a.length,s+a.length+sel.length);}ta.focus();up();}
  function line(pre){var s=ta.selectionStart,v=ta.value,ls=v.lastIndexOf('\n',s-1)+1;ta.setRangeText(pre,ls,ls,'end');ta.focus();up();}
  var C={bold:function(){wrap('**','**',pbStrings.mdBold)},italic:function(){wrap('*','*',pbStrings.mdItalic)},code:function(){wrap('`','`',pbStrings.mdCode)},link:function(){wrap('[','](https://)',pbStrings.mdText)},h:function(){line('## ')},ul:function(){line('- ')},ol:function(){line('1. ')},task:function(){line('- [ ] ')},quote:function(){line('> ')},block:function(){wrap('\n```\n','\n```\n',pbStrings.mdCode)}};
  var KEY={bold:'B',italic:'I',link:'K',code:'E'},btns=[].slice.call(el.querySelectorAll('[data-md-cmd]'));
  btns.forEach(function(b,i){b.tabIndex=i?-1:0;b.addEventListener('click',function(){C[b.dataset.mdCmd]();});var k=KEY[b.dataset.mdCmd];if(k)b.title=(b.getAttribute('aria-label')||'')+' ('+pbKey('mod+'+k)+')';});
  var bar=el.querySelector('.pb-md__bar');if(bar)bar.addEventListener('keydown',function(e){var i=btns.indexOf(document.activeElement);if(i<0)return;var n=e.key==='ArrowRight'?(i+1)%btns.length:e.key==='ArrowLeft'?(i-1+btns.length)%btns.length:e.key==='Home'?0:e.key==='End'?btns.length-1:-1;if(n<0)return;e.preventDefault();btns.forEach(function(b){b.tabIndex=-1;});btns[n].tabIndex=0;btns[n].focus();});
  btns.forEach(function(b){b.addEventListener('focus',function(){btns.forEach(function(x){x.tabIndex=x===b?0:-1;});});});
  ta.addEventListener('keydown',function(e){if(!(e.metaKey||e.ctrlKey)||e.altKey)return;var k=e.key.toLowerCase(),m={b:'bold',i:'italic',k:'link',e:'code'}[k];if(m){e.preventDefault();e.stopPropagation();C[m]();}});
  ta.addEventListener('input',function(){clearTimeout(tm);tm=setTimeout(up,120);});
  el.querySelectorAll('[data-md-view] input').forEach(function(i){if(i.checked)el.dataset.view=i.value;i.addEventListener('change',function(){if(i.checked){el.dataset.view=i.value;up();}});});
  el.pbValue=function(){return ta.value;};el.pbHtml=function(){return pbMarkdown(ta.value);};up();}

/* Comment thread: ol.pb-thread[data-thread] plus a .pb-composer[data-composer] after it. Fires pb:post {text, parent}. */
function pbThread(th){var comp=th.parentElement.querySelector('[data-composer]'),me=th.dataset.me||'you';
  function node(text,reply){var li=document.createElement('li');li.className='pb-comment';li.innerHTML='<span class="pb-avatar" data-avatar data-name="'+pbEsc(me)+'"></span><div class="pb-comment__head"><b>'+pbEsc(me)+'</b><time class="pb-reltime" datetime="'+new Date().toISOString()+'">'+pbEsc(pbStrings.threadNow)+'</time></div><div class="pb-comment__body">'+pbMarkdown(text)+'</div><div class="pb-comment__acts">'+(reply?'':'<button type="button" data-reply>'+pbEsc(pbStrings.threadReply)+'</button>')+'<button type="button" data-resolve>'+pbEsc(pbStrings.threadResolve)+'</button></div>',pbStyled(li);if(typeof pbAvatar==='function')pbAvatar(li.querySelector('[data-avatar]'));return li;}
  function composer(onPost,ph,cancel){var f=document.createElement('div');f.className='pb-composer';f.innerHTML='<span class="pb-avatar pb-avatar--sm" data-avatar data-name="'+pbEsc(me)+'"></span><div class="pb-composer__box"><textarea placeholder="'+pbEsc(ph||pbStrings.threadReply)+'" aria-label="'+pbEsc(ph||pbStrings.threadReply)+'"></textarea><div class="pb-composer__acts"><span class="pb-note">'+pbEsc(pbFmt(pbStrings.threadHint,{keys:pbKey('mod+enter')}))+'</span>'+(cancel?'<button type="button" class="pb-btn pb-btn--ghost pb-btn--sm" data-cancel>'+pbEsc(pbStrings.cancel)+'</button>':'')+'<button type="button" class="pb-btn pb-btn--primary pb-btn--sm" data-post disabled>'+pbEsc(pbStrings.threadPost)+'</button></div></div>',pbStyled(f);wire(f,onPost);if(typeof pbAvatar==='function')pbAvatar(f.querySelector('[data-avatar]'));return f;}
  function wire(f,onPost){var t=f.querySelector('textarea'),b=f.querySelector('[data-post]');t.addEventListener('input',function(){b.disabled=!t.value.trim();});
    function go(){var v=t.value.trim();if(!v)return;onPost(v);t.value='';b.disabled=true;}b.addEventListener('click',go);t.addEventListener('keydown',function(e){if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)){e.preventDefault();go();}if(e.key==='Escape'){var c=f.querySelector('[data-cancel]');if(c)c.click();}});var c=f.querySelector('[data-cancel]');if(c)c.addEventListener('click',function(){f.remove();});}
  if(comp)wire(comp,function(v){var n=node(v);th.appendChild(n);th.dispatchEvent(new CustomEvent('pb:post',{bubbles:true,detail:{text:v,parent:null}}));n.scrollIntoView({block:'nearest'});});
  th.addEventListener('click',function(e){var r=e.target.closest('[data-reply]');if(r){var c=r.closest('.pb-comment');var ex=c.querySelector(':scope > .pb-composer');if(ex){ex.querySelector('textarea').focus();return;}var ul=c.querySelector(':scope > .pb-comment__replies');
      var f=composer(function(v){if(!ul){ul=document.createElement('ol');ul.className='pb-comment__replies';c.insertBefore(ul,f);}ul.appendChild(node(v,true));f.remove();th.dispatchEvent(new CustomEvent('pb:post',{bubbles:true,detail:{text:v,parent:c}}));},pbFmt(pbStrings.threadReplyTo,{name:c.querySelector('.pb-comment__head b').textContent}),true);f.style.gridColumn='2';c.appendChild(f);f.querySelector('textarea').focus();return;}
    var s=e.target.closest('[data-resolve]');if(s){var cm=s.closest('.pb-comment'),res=!cm.hasAttribute('data-resolved');cm.toggleAttribute('data-resolved',res);s.textContent=res?pbStrings.threadReopen:pbStrings.threadResolve;var h=cm.querySelector('.pb-comment__head'),chip=h.querySelector('.pb-comment__chip');if(res&&!chip)h.insertAdjacentHTML('beforeend','<span class="pb-comment__chip">'+pbEsc(pbStrings.threadResolved)+'</span>'),pbStyled(h);else if(!res&&chip)chip.remove();}});}

/* Notification grid: table in .pb-notify[data-notify]; header checkboxes [data-col] toggle a channel; [data-test="channel"] buttons ask the app to send a test.
   Fires pb:change {name, checked} (or {column, checked}) and pb:test {channel}. The button waits ("Sending…") until the app settles it with pb:saved or
   pb:error ({message}) on the grid; the grid announces the result. Nothing is sent or faked here. */
function pbNotify(el){var t=el.querySelector('table'),live=el.querySelector('[data-notify-status]');
  if(!live){live=document.createElement('p');live.className='pb-sr';live.setAttribute('role','status');live.setAttribute('data-notify-status','');el.appendChild(live);}
  function col(i){return Array.from(t.querySelectorAll('tbody tr:not(.pb-notify__all)')).map(function(r){return r.cells[i].querySelector('input')}).filter(Boolean);}
  function sync(){t.querySelectorAll('[data-col]').forEach(function(h){var c=col(+h.dataset.col),n=c.filter(function(x){return x.checked}).length;h.checked=n===c.length;h.indeterminate=n>0&&n<c.length;});}
  t.addEventListener('change',function(e){var h=e.target.closest('[data-col]');if(h)col(+h.dataset.col).forEach(function(x){x.checked=h.checked});sync();
    el.dispatchEvent(new CustomEvent('pb:change',{bubbles:true,detail:h?{column:+h.dataset.col,checked:h.checked}:{name:e.target.name||e.target.getAttribute('aria-label'),checked:e.target.checked}}));});
  var waiting=null;
  function settle(ok,e){if(!waiting)return;var w=waiting;waiting=null;w.b.removeAttribute('aria-disabled');w.b.textContent=w.label;
    live.textContent=ok?pbFmt(pbStrings.notifyTestSent,{channel:w.channel}):((e.detail&&e.detail.message)||pbFmt(pbStrings.notifyTestFailed,{channel:w.channel}));}
  el.addEventListener('pb:saved',function(e){settle(true,e);});el.addEventListener('pb:error',function(e){settle(false,e);});
  el.querySelectorAll('[data-test]').forEach(function(b){b.addEventListener('click',function(){if(waiting)return;waiting={b:b,label:b.textContent,channel:b.dataset.test};b.setAttribute('aria-disabled','true');b.textContent=pbStrings.sending;live.textContent=pbStrings.sending;
    el.dispatchEvent(new CustomEvent('pb:test',{bubbles:true,detail:{channel:b.dataset.test,button:b}}));});});sync();}

/* Action sheet: dialog.pb-sheet; open it with a [data-pb-open="#id"] button or sheet.pbOpen(). The first item takes focus on pb:show; an item closes it and fires pb:choose with its data-value. */
function pbSheet(d){d.addEventListener('click',function(e){if(e.target===d){d.close('cancel');return;}var it=e.target.closest('.pb-sheet__item');if(it){d.close(it.dataset.value||'');d.dispatchEvent(new CustomEvent('pb:choose',{bubbles:true,detail:it.dataset.value||''}));}});
  d.addEventListener('pb:show',function(){var f=d.querySelector('.pb-sheet__item');if(f)f.focus();});
  d.pbOpen=function(){if(d.open)return;d.showModal();d.dispatchEvent(new CustomEvent('pb:show',{detail:{opener:null}}));};}

/* Session expiring: dialog.pb-session; dlg.pbStart(seconds). Fires pb:stay or pb:expire. */
function pbSession(dlg){var c=dlg.querySelector('.pb-session__count'),bar=dlg.querySelector('.pb-session__bar span'),live=dlg.querySelector('[data-session-live]'),iv=0,left=0,total=0;
  function fmt(s){return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');}
  function tick(){left--;c.textContent=fmt(Math.max(0,left));bar.style.setProperty('--p',(left/total*100)+'%');dlg.toggleAttribute('data-urgent',left<=30);if(live&&(left%30===0||left===10))live.textContent=pbFmt(pbStrings.sessionLeft,{t:fmt(left)});if(left<=0){clearInterval(iv);dlg.close('expire');dlg.dispatchEvent(new CustomEvent('pb:expire',{bubbles:true}));}}
  dlg.pbStart=function(s){total=left=s||120;c.textContent=fmt(left);bar.style.setProperty('--p','100%');dlg.removeAttribute('data-urgent');clearInterval(iv);iv=setInterval(tick,1000);if(!dlg.open)dlg.showModal();dlg.querySelector('[data-session-stay]').focus();};
  dlg.querySelector('[data-session-stay]').addEventListener('click',function(){clearInterval(iv);dlg.close('stay');dlg.dispatchEvent(new CustomEvent('pb:stay',{bubbles:true}));});
  var so=dlg.querySelector('[data-session-out]');if(so)so.addEventListener('click',function(){clearInterval(iv);dlg.close('out');dlg.dispatchEvent(new CustomEvent('pb:expire',{bubbles:true,detail:{manual:true}}));});
  dlg.addEventListener('cancel',function(e){e.preventDefault();});}
/* Drop zone settings: .pb-dropset[data-dropset]. The bar summarises every control with data-sum ("expires {v}") or data-sum-on / data-sum-off. Fires pb:change with the settings.
   "Save as default" fires pb:default {settings} and shows "Saving…" until the app settles it with pb:saved or pb:error ({message}) on the element; only a pb:saved
   makes the current settings the baseline that Reset returns to. */
function pbDropSet(el){var bar=el.querySelector('.pb-dropset__bar'),panel=el.querySelector('.pb-dropset__panel'),sum=el.querySelector('[data-dropset-summary]'),init=[];
  function ctl(){return Array.from(panel.querySelectorAll('input,select'));}
  function snap(){return ctl().map(function(c){return c.type==='checkbox'||c.type==='radio'?c.checked:c.value});}
  init=snap();
  function read(){var parts=[],o={};ctl().forEach(function(c){var k=c.name||c.getAttribute('aria-label');
      if(c.type==='radio'){if(c.checked){o[k]=c.value;parts.push(c.dataset.sum.replace('{v}',c.value));}}
      else if(c.type==='checkbox'){o[k]=c.checked;var t=c.checked?c.dataset.sumOn:c.dataset.sumOff;if(t)parts.push(t);var r=c.dataset.dropsetReveal&&el.querySelector('#'+c.dataset.dropsetReveal);if(r)r.hidden=!c.checked;var en=c.dataset.dropsetEnable&&el.querySelector('#'+c.dataset.dropsetEnable);if(en){en.toggleAttribute('data-off',!c.checked);en.querySelectorAll('input,select').forEach(function(i){i.disabled=!c.checked;});}}
      else if(c.dataset.sum){o[k]=c.value;parts.push(c.dataset.sum.replace('{v}',c.options?c.options[c.selectedIndex].text.split(' · ')[0]:c.value));}});
    sum.textContent=parts.filter(Boolean).join(' · ');return o;}
  bar.addEventListener('click',function(){var o=bar.getAttribute('aria-expanded')!=='true';bar.setAttribute('aria-expanded',o);panel.hidden=!o;if(o){var f=panel.querySelector('input:checked,input,select');if(f)f.focus();}});
  panel.addEventListener('change',function(){el.dispatchEvent(new CustomEvent('pb:change',{bubbles:true,detail:read()}));});
  panel.addEventListener('keydown',function(e){if(e.key==='Escape'){bar.setAttribute('aria-expanded','false');panel.hidden=true;bar.focus();}});
  var rs=el.querySelector('[data-dropset-reset]');if(rs)rs.addEventListener('click',function(){ctl().forEach(function(c,i){if(c.type==='checkbox'||c.type==='radio')c.checked=init[i];else c.value=init[i];});read();});
  var df=el.querySelector('[data-dropset-default]'),pend=null,tm=0;
  function settle(ok,e){if(!pend)return;var p=pend;pend=null;clearTimeout(tm);df.disabled=false;
    if(ok){init=p.snap;df.textContent=pbStrings.saved;tm=setTimeout(function(){df.textContent=p.label;},1400);}
    else{df.textContent=p.label;df.setAttribute('data-error','');df.title=(e.detail&&e.detail.message)||pbStrings.saveFailed;}}
  if(df){el.addEventListener('pb:saved',function(e){settle(true,e);});el.addEventListener('pb:error',function(e){settle(false,e);});
    df.addEventListener('click',function(){if(pend)return;clearTimeout(tm);df.removeAttribute('data-error');df.removeAttribute('title');pend={snap:snap(),label:df.dataset.label||(df.dataset.label=df.textContent)};df.textContent=pbStrings.saving;df.disabled=true;
      el.dispatchEvent(new CustomEvent('pb:default',{bubbles:true,detail:read()}));});}
  read();}
/* Patchbay form controls and small behaviors: combobox, tags, code input, colors, copy, reveal, key/value, ranges, counters, toggles, tabs, form sections, tables, code areas. */
function pbCombo(c){var inp=c.querySelector('input'),lb=c.querySelector('.pb-listbox'),opts=[].slice.call(lb.querySelectorAll('.pb-option:not(.pb-option--empty)')),empty=lb.querySelector('.pb-option--empty'),groups=[].slice.call(lb.querySelectorAll('.pb-listbox__group')),nav=false,keys;
 if(!lb.id)lb.id=pbId('pb-listbox');inp.setAttribute('aria-controls',lb.id);
 opts.forEach(function(o){if(!o.id)o.id=pbId('pb-opt');o.dataset.label=o.childNodes[1]?o.childNodes[1].textContent:o.textContent;});
 function vis(){return opts.filter(function(o){return !o.hidden});}
 function filter(q){q=q.toLowerCase();opts.forEach(function(o){var l=o.dataset.label,i=q?l.toLowerCase().indexOf(q):0;o.hidden=q&&i<0;var t=o.childNodes[1];if(t&&t.nodeType===3||o.querySelector('mark')){var span=o.querySelector('.pb-option__text');if(!span){span=document.createElement('span');span.className='pb-option__text';o.replaceChild(span,o.childNodes[1]);}span.innerHTML=pbMark(l,q&&i>=0?q:'');}});
  groups.forEach(function(g){var n=g.nextElementSibling,any=false;while(n&&!n.classList.contains('pb-listbox__group')){if(n.classList.contains('pb-option')&&!n.hidden&&n!==empty)any=true;n=n.nextElementSibling;}g.hidden=!any;});
  if(empty)empty.hidden=vis().length>0;if(vis().length)keys.move(0);else keys.clear();}
 function open(all){lb.hidden=false;inp.setAttribute('aria-expanded','true');filter(all?'':inp.value);}
 function close(){lb.hidden=true;inp.setAttribute('aria-expanded','false');nav=false;}
 function choose(o){opts.forEach(function(x){x.setAttribute('aria-selected',x===o)});inp.value=o.dataset.value;close();inp.dispatchEvent(new Event('change',{bubbles:true}));}
 opts.forEach(function(o){o.setAttribute('aria-selected',o.dataset.value===inp.value);o.addEventListener('mousedown',function(e){e.preventDefault();choose(o);});});
 inp.addEventListener('input',function(){nav=false;open(false);});inp.addEventListener('focus',function(){inp.select();});
 /* Registered before pbListKeys: ↑/↓ on a closed list open it; once the list is open they move the active option (pbListKeys), and Home/End
    join in after an arrow key moved into the list (before that they move the text caret). */
 inp.addEventListener('keydown',function(e){if(e.altKey&&e.key==='ArrowDown'){e.preventDefault();open(true);return;}
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){if(lb.hidden){e.preventDefault();open(true);}else nav=true;}
  else if(e.key==='Enter'&&!lb.hidden){var v=vis(),i=keys.index();if(v[i]){e.preventDefault();choose(v[i]);}}else if(e.key==='Escape'&&!lb.hidden){e.preventDefault();close();}});
 keys=pbListKeys(lb,{mode:'active',input:inp,items:vis,wrap:false,idPrefix:'pb-opt',homeEnd:function(){return !lb.hidden&&nav;}});
 inp.addEventListener('blur',close);c.querySelector('[data-combo-toggle]').addEventListener('mousedown',function(e){e.preventDefault();lb.hidden?(inp.focus(),open(true)):close();});}
function pbTags(box){var inp=box.querySelector('input:not([type=hidden])'),sep=box.dataset.sep||',',hid=box.querySelector('input[type=hidden],[data-tags-input]');
 if(!hid&&box.dataset.name){hid=document.createElement('input');hid.type='hidden';hid.name=box.dataset.name;box.appendChild(hid);}
 function vals(){return [].map.call(box.querySelectorAll('.pb-tag'),function(t){return t.firstChild.textContent;});}
 /* data-pattern (a regular expression each tag must match) marks a tag that fails it, and the field shows the error until it is removed. */
 var pat=box.dataset.pattern?new RegExp('^(?:'+box.dataset.pattern+')$'):null;
 function sync(fire){if(hid)hid.value=vals().join(sep);if(pat){var bad=box.querySelectorAll('.pb-tag[data-invalid]').length,msg=bad?box.dataset.patternError||pbStrings.tagInvalid:'';inp.setCustomValidity(msg);pbFieldError(inp,msg||null);}if(fire)box.dispatchEvent(new Event('change',{bubbles:true}));}
 function add(v,quiet){v=String(v).trim().replace(/,$/,'');if(!v)return;if(vals().indexOf(v)>=0)return;
  var t=document.createElement('span');t.className='pb-tag';t.textContent=v;var b=document.createElement('button');b.type='button';b.setAttribute('aria-label',pbT('removeItem',{item:v}));b.innerHTML='<span class="pb-icon pb-icon--close"></span>';t.appendChild(b);if(pat&&!pat.test(v)){t.setAttribute('data-invalid','');var sr=document.createElement('span');sr.className='pb-sr';sr.textContent=', '+pbStrings.invalid;t.insertBefore(sr,b);}box.insertBefore(t,inp);sync(!quiet);}
 box.addEventListener('click',function(e){var b=e.target.closest('.pb-tag button');if(b){b.parentNode.remove();sync(true);inp.focus();}else if(e.target===box)inp.focus();});
 inp.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===','||e.key==='Tab'&&inp.value){if(inp.value.trim()){e.preventDefault();add(inp.value);inp.value='';}}
  else if(e.key==='Backspace'&&!inp.value){var l=box.querySelectorAll('.pb-tag');if(l.length){l[l.length-1].remove();sync(true);}}});
 inp.addEventListener('paste',function(e){var t=(e.clipboardData||window.clipboardData).getData('text');if(/[,\n]/.test(t)){e.preventDefault();t.split(/[,\n]/).forEach(function(v){add(v);});}});
 /* el.pbSet(['a','b'] or 'a,b') replaces the tags; el.pbValues() reads them. */
 box.pbSet=function(v){if(typeof v==='string')v=v.split(sep);box.querySelectorAll('.pb-tag').forEach(function(t){t.remove();});(v||[]).forEach(function(x){add(x,true);});sync(true);};
 box.pbValues=vals;
 /* Text typed but not yet committed with Enter or a comma counts too: commit it on blur and before the form submits. */
 function flush(){if(inp.value.trim()){add(inp.value);inp.value='';}}
 inp.addEventListener('blur',flush);var fm=box.closest('form');if(fm)fm.addEventListener('submit',flush,true);
 if(hid&&hid.value&&!box.querySelector('.pb-tag'))hid.value.split(sep).forEach(function(x){add(x,true);});sync(false);}
/* Code input: one box per digit. data-name="code" adds a hidden input of that name holding the whole code, so a plain form submit sends it. */
function pbOtp(g){var ins=[].slice.call(g.querySelectorAll('input:not([type=hidden])')),hid=g.querySelector('input[type=hidden]');
 if(!hid&&g.dataset.name){hid=document.createElement('input');hid.type='hidden';hid.name=g.dataset.name;g.appendChild(hid);}
 function done(){var v=ins.map(function(i){return i.value}).join('');if(hid)hid.value=v;var f=g.closest('.pb-field');if(v.length===ins.length){f&&f.setAttribute('data-valid','');pbEmit(g,'pb:complete',v);}else f&&f.removeAttribute('data-valid');}
 ins.forEach(function(inp,i){inp.addEventListener('input',function(){inp.value=inp.value.replace(/\D/g,'').slice(-1);if(inp.value&&ins[i+1])ins[i+1].focus();done();});
  inp.addEventListener('keydown',function(e){if(e.key==='Backspace'&&!inp.value&&ins[i-1]){ins[i-1].value='';ins[i-1].focus();e.preventDefault();done();}
   else if(e.key==='ArrowLeft'&&ins[i-1])ins[i-1].focus();else if(e.key==='ArrowRight'&&ins[i+1])ins[i+1].focus();});
  inp.addEventListener('focus',function(){inp.select();});
  inp.addEventListener('paste',function(e){var t=(e.clipboardData||window.clipboardData).getData('text').replace(/\D/g,'');if(!t)return;e.preventDefault();for(var k=0;k<ins.length-i&&k<t.length;k++)ins[i+k].value=t[k];(ins[Math.min(ins.length-1,i+t.length)]).focus();done();});});}
var PB_SW=[['#1f3fd6','Blue'],['#ff5b35','Red'],['#ffd23f','Yellow'],['#45d6a5','Mint'],['#0b7a5c','Green'],['#8a5200','Ochre'],['#c42d16','Brick'],['#8a2f9e','Plum'],['#17150f','Ink'],['#5b564c','Grey'],['#dcd6ca','Sand'],['#ffffff','White']];
function pbSwatches(g){var s=[].slice.call(g.querySelectorAll('.pb-swatch'));
 function pick(b){s.forEach(function(x){x.setAttribute('aria-checked',x===b);x.tabIndex=x===b?0:-1;});b.focus();}
 s.forEach(function(b,i){b.tabIndex=b.getAttribute('aria-checked')==='true'?0:-1;b.addEventListener('click',function(){pick(b)});
  b.addEventListener('keydown',function(e){var d={ArrowRight:1,ArrowDown:1,ArrowLeft:-1,ArrowUp:-1}[e.key];if(d){e.preventDefault();pick(s[(i+d+s.length)%s.length]);}});});}
function pbColorField(f){var sw=f.querySelector('.pb-input__swatch'),inp=f.querySelector('input'),pop=document.createElement('div');pop.className='pb-colorpop';pop.setAttribute('popover','');pop.setAttribute('role','dialog');pop.setAttribute('aria-label',pbStrings.chooseColor);
 pop.innerHTML='<span class="pb-eyebrow">'+pbEsc(pbStrings.kitColors)+'</span><div class="pb-swatches">'+PB_SW.map(function(c){return '<button type="button" class="pb-swatch" data-style="--c:'+c[0]+'" data-hex="'+c[0]+'" aria-label="'+c[1]+'"></button>'}).join('')+'</div><span class="pb-eyebrow">'+pbEsc(pbStrings.custom)+'</span><div class="pb-swatches"><label class="pb-swatch pb-swatch--custom" aria-label="'+pbEsc(pbStrings.customColor)+'"><span class="pb-icon pb-icon--plus"></span><input type="color"></label></div>',pbStyled(pop);
 (f.closest('label,.pb-field')||f).after(pop);
 var fld=f.closest('.pb-field')||f;
 function set(h){if(!h&&!inp.required){fld.removeAttribute('data-invalid');sw.style.removeProperty('--c');pop.querySelectorAll('[data-hex]').forEach(function(b){b.setAttribute('aria-pressed','false')});return;}
  if(!/^#[0-9a-f]{6}$/i.test(h)){fld.setAttribute('data-invalid','');return;}fld.removeAttribute('data-invalid');h=h.toLowerCase();inp.value=h;sw.style.setProperty('--c',h);pop.querySelectorAll('[data-hex]').forEach(function(b){b.setAttribute('aria-pressed',b.dataset.hex===h)});}
 function place(){pbPlace(f,pop,{gap:6});}
 sw.addEventListener('click',function(){if(pop.matches(':popover-open'))return pop.hidePopover();set(inp.value);pop.showPopover();place();(pop.querySelector('[aria-pressed="true"]')||pop.querySelector('.pb-swatch')).focus();});
 pbOnDoc('scroll',f,function(){if(pop.matches(':popover-open'))place();});pbOnDoc('resize',f,function(){if(pop.matches(':popover-open'))place();});
 pop.addEventListener('click',function(e){var b=e.target.closest('[data-hex]');if(b){set(b.dataset.hex);pop.hidePopover();sw.focus();}});
 pop.querySelector('input[type=color]').addEventListener('input',function(e){set(e.target.value);});
 inp.addEventListener('change',function(){set(inp.value.trim().replace(/^([0-9a-f]{6})$/i,'#$1'));});set(inp.value);}
function pbCopied(b,ok){var lab=b.querySelector('span:not(.pb-icon)'),ic=b.querySelector('.pb-icon');var o1=lab&&lab.textContent,o2=ic&&ic.className,fb=pbStrings.copyFallback.replace('{key}',pbKey('mod+C'));
 if(lab)lab.textContent=ok?pbStrings.copied:fb;if(ic&&ok)ic.className='pb-icon pb-icon--check';if(ok)b.setAttribute('data-done','');if(b.dataset.tip!=null){var t0=b.dataset.tip;b.dataset.tip=ok?pbStrings.copied:fb;b.setAttribute('data-tip-open','');}
 pbAnnounce(ok?pbStrings.copied:fb);
 setTimeout(function(){if(lab)lab.textContent=o1;if(ic)ic.className=o2;b.removeAttribute('data-done');if(b.dataset.tip!=null){b.dataset.tip=t0;b.removeAttribute('data-tip-open');}},1600);}
function pbCopyField(b){b.addEventListener('click',function(){var d=b.dataset,tg=d.copyTarget?document.querySelector(d.copyTarget):null,inp=tg||b.parentNode.querySelector('input,textarea'),
  t=d.copyValue!=null?d.copyValue:d.copyText!=null?d.copyText:inp?(/^(INPUT|TEXTAREA|SELECT|OUTPUT)$/.test(inp.tagName)?inp.value:inp.textContent):'';
 var p=navigator.clipboard&&navigator.clipboard.writeText?navigator.clipboard.writeText(t):Promise.reject();
 p.then(function(){pbCopied(b,true)},function(){if(inp&&inp.select){inp.focus();inp.select();}pbCopied(b,false);});});}
function pbReveal(b){b.addEventListener('click',function(){var i=b.parentNode.querySelector('input');if(!i)return;var s=i.type==='password',ic=b.querySelector('.pb-icon'),l=b.getAttribute('aria-label')||'Show password';i.type=s?'text':'password';
  if(ic)ic.className='pb-icon pb-icon--'+(s?'eye-off':'eye');b.setAttribute('aria-label',s?l.replace(/^Show\b/,'Hide'):l.replace(/^Hide\b/,'Show'));});}
function pbKV(kv){var add=kv.querySelector('[data-add]');
 kv.addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;var row=b.closest('.pb-kv__row');
  if(b.hasAttribute('data-remove')){var n=row.nextElementSibling;row.remove();(n&&n.querySelector('input')||add).focus();}
  else if(b.hasAttribute('data-secret')){var on=b.getAttribute('aria-pressed')!=='true';b.setAttribute('aria-pressed',on);row.querySelectorAll('input')[1].type=on?'password':'text';}
  else if(b.hasAttribute('data-add')){var r=kv.querySelector('.pb-kv__row').cloneNode(true);r.querySelectorAll('input').forEach(function(i){i.value='';i.type='text'});r.querySelector('[data-secret]').setAttribute('aria-pressed','false');r.querySelector('[data-remove]').setAttribute('aria-label',pbStrings.removeRow);kv.insertBefore(r,add);r.querySelector('input').focus();}});
 kv.addEventListener('input',function(e){var i=e.target;if(i.closest('.pb-kv__row')&&i===i.closest('.pb-kv__row').querySelector('input')){i.value=i.value.toUpperCase().replace(/[^A-Z0-9_]/g,'_');var x=i.closest('.pb-kv__row').querySelector('[data-remove]');x.setAttribute('aria-label',i.value?pbT('removeItem',{item:i.value}):pbStrings.removeRow);}});}
function pbSize(p){var b=Math.pow(10,p/100*8);return b<1e3?Math.round(b)+' KB':b<1e6?Math.round(b/1e3)+' MB':(b<1e7?(b/1e6).toFixed(1).replace('.0',''):Math.round(b/1e6))+' GB';}
function pbDualRange(w){var r=w.querySelectorAll('input'),out=w.closest('.pb-field').querySelector('[data-out]'),u=w.dataset.unit;
 function fmt(v){return u==='hour'?String(v).padStart(2,'0')+':00':pbSize(+v);}
 function up(e){var a=+r[0].value,b=+r[1].value;if(a>b){if(e&&e.target===r[0])r[0].value=b;else r[1].value=a;}a=+r[0].value;b=+r[1].value;var mx=+r[0].max;
  w.style.setProperty('--lo',a/mx*100+'%');w.style.setProperty('--hi',b/mx*100+'%');r[0].style.zIndex=a>mx-2?2:1;out.textContent=fmt(a)+' – '+fmt(b);out.setAttribute('aria-hidden','true');r[0].setAttribute('aria-valuetext',fmt(a));r[1].setAttribute('aria-valuetext',fmt(b));}
 r.forEach(function(x){x.addEventListener('input',up)});up();}
function pbToggle(b){b.addEventListener('click',function(){b.setAttribute('aria-pressed',b.getAttribute('aria-pressed')!=='true')})}
function pbCounter(t){var c=t.closest('.pb-field').querySelector('.pb-field__count');if(!c)return;var max=+t.dataset.count;function up(){var n=t.value.length;c.textContent=n+' / '+max;n>max?c.setAttribute('data-over',''):c.removeAttribute('data-over');}t.addEventListener('input',up);up();}
/* Number stepper −/+ buttons: pointer only; the field stays one tab stop (↑/↓ already step it). */
function pbStepper(b){b.tabIndex=-1;b.addEventListener('click',function(){var i=b.parentNode.querySelector('input');if(!i)return;b.hasAttribute('data-inc')?i.stepUp():i.stepDown();
  i.dispatchEvent(new Event('input',{bubbles:true}));i.dispatchEvent(new Event('change',{bubbles:true}));});}
function pbColorText(c){c.addEventListener('input',function(){if(c.nextElementSibling)c.nextElementSibling.value=c.value;});}
/* Password strength: .pb-strength in the same .pb-field as the input. The built-in score counts length and mixed character kinds. Plug in your own:
   pbStrength.score = function(value, input){ return 0..4 or {level, label}; }, or listen for pb:strength on the meter (bubbles; detail
   {value, input, level, label}) and change detail.level or detail.label. Labels default to pbStrings.strength. */
function pbStrength(m){var f=m.closest('.pb-field'),i=f&&f.querySelector('input');if(!i)return;
 function up(){var v=i.value,r=(typeof pbStrength.score==='function'?pbStrength.score:pbStrengthScore)(v,i),lv=r&&typeof r==='object'?r.level:r,lab=r&&typeof r==='object'&&r.label!=null?r.label:null;
  lv=Math.max(0,Math.min(4,Math.round(+lv)||0));var d={value:v,input:i,level:lv,label:lab==null?pbStrings.strength[lv]:lab};pbEmit(m,'pb:strength',d);
  m.dataset.level=d.level;if(m.lastElementChild)m.lastElementChild.textContent=d.label;}
 i.addEventListener('input',up);m.pbUpdate=up;up();}
/* Range: the label names the slider; the <output> beside it is a visual echo (aria-hidden) and the slider says the same through aria-valuetext.
   .pb-range-ticks spans (their text, or data-v) sit at their value under the thumb, not spread evenly. */
function pbRange(r){var f=r.closest('.pb-field'),o=f&&f.querySelector('output'),pct=o&&o.textContent.indexOf('%')>-1,mn=+(r.min||0),mx=+(r.max||100),tk=f&&f.querySelector('.pb-range-ticks');if(o)o.setAttribute('aria-hidden','true');
 if(tk){tk.style.position='relative';tk.style.display='block';tk.style.height='14px';[].forEach.call(tk.children,function(t){var v=+(t.dataset.v||t.textContent);if(isNaN(v))return;var p=(v-mn)/((mx-mn)||1);t.style.position='absolute';t.style.top='0';t.style.left='calc(7px + (100% - 14px) * '+p+')';t.style.transform='translateX(-50%)';});}
 function up(){var p=(r.value-mn)/((mx-mn)||1)*100,txt=r.value+(pct?'%':'');r.style.setProperty('--pct',p+'%');if(o)o.textContent=txt;r.setAttribute('aria-valuetext',r.dataset.unit?txt+' '+r.dataset.unit:txt);}r.addEventListener('input',up);up();}
/* Tabs: .pb-tabs > .pb-tab[aria-controls] with roving tabindex, arrows, Home/End; fires pb:tabchange {tab, panel}.
   data-tab-hash (on .pb-tabs or on a tab) keeps the selected tab's panel id in the URL fragment and opens that tab on load and on hashchange.
   data-hides="<selector>" on a tab hides those elements while the tab is selected. */
function pbTabs(l){var tabs=[].slice.call(l.querySelectorAll('.pb-tab[aria-controls]')),panel=function(t){return document.getElementById(t.getAttribute('aria-controls'));};if(!tabs.length)return;
 var cur=tabs.filter(function(t){return t.getAttribute('aria-selected')==='true';})[0]||tabs[0];tabs.forEach(function(t){t.tabIndex=t===cur?0:-1;});
 function hashed(t){return l.hasAttribute('data-tab-hash')||t.hasAttribute('data-tab-hash');}
 function hides(t){var H=t.dataset.hides?[].slice.call(document.querySelectorAll(t.dataset.hides)):[];tabs.forEach(function(x){if(x.dataset.hides)document.querySelectorAll(x.dataset.hides).forEach(function(el){el.hidden=H.indexOf(el)>=0;});});}
 function pick(t,focus){if(focus)t.focus();if(t.getAttribute('aria-selected')==='true')return;tabs.forEach(function(x){x.setAttribute('aria-selected',x===t);x.tabIndex=x===t?0:-1;var p=panel(x);if(p)p.hidden=x!==t;});
  hides(t);if(hashed(t)){var h='#'+t.getAttribute('aria-controls');if(location.hash!==h)history.replaceState(history.state,'',h);}
  l.dispatchEvent(new CustomEvent('pb:tabchange',{bubbles:true,detail:{tab:t,panel:panel(t)}}));}
 function fromHash(){if(!l.isConnected||location.hash.length<2)return;var id=decodeURIComponent(location.hash.slice(1)),t=tabs.filter(function(x){return x.getAttribute('aria-controls')===id&&hashed(x);})[0];if(t)pick(t);}
 tabs.forEach(function(t,i){t.addEventListener('click',function(){pick(t);});
  t.addEventListener('keydown',function(e){var v=l.getAttribute('aria-orientation')==='vertical',n={ArrowRight:v?0:1,ArrowLeft:v?0:-1,ArrowDown:v?1:0,ArrowUp:v?-1:0}[e.key],j=null;
   if(n)j=(i+n+tabs.length)%tabs.length;else if(e.key==='Home')j=0;else if(e.key==='End')j=tabs.length-1;if(j==null)return;e.preventDefault();pick(tabs[j],true);});});
 pbScroller(l);hides(cur);if(tabs.some(hashed)){fromHash();window.addEventListener('hashchange',fromHash);}}
/* Form section save state. Snapshot on bind; input that differs → dirty (Discard and Save enabled), back to the snapshot or reset → clean; submit → busy.
   The host settles it: form.dispatchEvent(new CustomEvent('pb:saved')) or new CustomEvent('pb:error',{detail:{message}}). A server-rendered
   .pb-foot__status[data-state=saved|error] stays until the next input; a section holding [data-invalid] starts dirty. */
function pbSection(f){var form=f.elements?f:(f.querySelector('form')||f.closest('form'));if(!form)return;
 var st=f.querySelector('.pb-foot__status'),clean=st&&!st.dataset.state?st.textContent:pbStrings.noChanges,snap,busy=false;
 function ctrls(){return [].filter.call(form.elements,function(c){return !/^(BUTTON|FIELDSET|OUTPUT|OBJECT)$/.test(c.tagName)&&!/^(button|submit|reset|image)$/.test(c.type);});}
 function btns(){return [].filter.call(form.querySelectorAll('button,input[type=submit],input[type=reset]'),function(b){return !b.classList.contains('pb-btn--danger')&&(b.type==='submit'||b.type==='reset');});}
 function ser(){return JSON.stringify(ctrls().map(function(c){return c.type==='checkbox'||c.type==='radio'?c.checked:c.tagName==='SELECT'?[].map.call(c.options,function(o){return o.selected}):c.value;}));}
 function restore(){var v=JSON.parse(snap);ctrls().forEach(function(c,i){if(i>=v.length)return;if(c.type==='checkbox'||c.type==='radio')c.checked=v[i];else if(c.tagName==='SELECT')[].forEach.call(c.options,function(o,k){o.selected=!!v[i][k]});else if(c.type!=='file')c.value=v[i];});}
 function set(state,msg){var on=state==='dirty'||state==='error';btns().forEach(function(b){b.disabled=!on});if(!st)return;st.textContent=msg;
   if(state==='clean')st.removeAttribute('data-state');else st.dataset.state=state;
   var ic={saved:'status-ok',error:'status-down',busy:'refresh'}[state];if(ic){var i=document.createElement('span');i.className='pb-icon pb-icon--'+ic+(state==='busy'?' pb-icon--spin':'');st.prepend(i);}}
 function check(){if(ser()===snap)set('clean',clean);else set('dirty',pbStrings.unsaved);}
 snap=ser();if(form.querySelector('[data-invalid]'))set('dirty',pbStrings.unsaved);else{var s0=st&&st.dataset.state;btns().forEach(function(b){b.disabled=s0!=='error'&&s0!=='dirty';});}
 form.addEventListener('input',check);form.addEventListener('change',check);
 form.addEventListener('reset',function(){setTimeout(function(){restore();set('clean',clean);});});
 form.addEventListener('submit',function(e){if(e.pbInvalid&&e.pbInvalid.length)return;busy=true;set('busy',pbStrings.saving);});
 form.addEventListener('pb:saved',function(e){busy=false;snap=ser();set('saved',(e.detail&&e.detail.message)||pbStrings.savedNow);});
 form.addEventListener('pb:error',function(e){busy=false;set('error',(e.detail&&e.detail.message)||pbStrings.saveFailed);});
 /* Leaving with unsaved edits asks first (pbGuardUnload comes with the app patterns); a save in flight does not count. */
 var guard=typeof pbGuardUnload==='function'&&pbGuardUnload;if(guard)guard(form,function(){return !busy&&ser()!==snap;});
 f.pbSnapshot=function(){snap=ser();check();};}
function pbTableBasic(t){var body=t.tBodies[0];if(!body||t.closest('[data-dt],[data-bulk]:has(.pb-bulkbar)'))return;var wrap=t.closest('.pb-tablewrap'),all=t.querySelector('[data-all]'),rows=[].slice.call(body.rows),out=wrap&&wrap.querySelector('[data-selcount]');
 function chk(r){return r.querySelector('.pb-check');}
 function sync(){var n=0;rows.forEach(function(r){var c=chk(r);if(!c)return;r.setAttribute('aria-selected',c.checked);if(c.checked)n++;});all.checked=n===rows.length;all.indeterminate=n>0&&n<rows.length;out.textContent=n?n+' selected':'';}
 var sel=all&&out;if(sel){rows.forEach(function(r){var c=chk(r);if(c)c.addEventListener('change',sync);});all.addEventListener('change',function(){rows.forEach(function(r){var c=chk(r);if(c)c.checked=all.checked});sync();});}
 t.querySelectorAll('th[aria-sort] > button').forEach(function(btn){var th=btn.parentNode;btn.addEventListener('click',function(){var col=[].indexOf.call(th.parentNode.children,th);var dir=th.getAttribute('aria-sort')==='ascending'?'descending':'ascending';
  t.querySelectorAll('th[aria-sort]').forEach(function(x){x.setAttribute('aria-sort','none')});th.setAttribute('aria-sort',dir);
  rows.sort(function(a,b){var x=a.cells[col]?a.cells[col].textContent:'',y=b.cells[col]?b.cells[col].textContent:'',nx=parseFloat(x),ny=parseFloat(y);var c=isNaN(nx)||isNaN(ny)?x.localeCompare(y):nx-ny;return dir==='ascending'?c:-c;});
  rows.forEach(function(r){body.appendChild(r)});t.dispatchEvent(new CustomEvent('pb:sort',{bubbles:true,detail:{column:col,direction:dir}}));});});
 if(sel)sync();}
function pbIndeterminate(c){c.indeterminate=true}
/* Code area: YAML-ish highlighting under a transparent textarea, with a line gutter. */
function pbCodeHL(src){var esc=pbEsc;
return src.split('\n').map(function(l){var m;
 if(/^\s*#/.test(l))return '<span class="tok-c">'+esc(l)+'</span>';
 if(m=l.match(/^(\s*)(- )?([\w.-]+)(:)(\s.*|)$/)){return m[1]+(m[2]?'<span class="tok-p">- </span>':'')+'<span class="tok-k">'+esc(m[3])+'</span><span class="tok-p">:</span>'+val(m[5]);}
 if(m=l.match(/^(\s*)(- )(.*)$/))return m[1]+'<span class="tok-p">- </span>'+val(' '+m[3]).slice(1);
 return esc(l);
 function val(v){if(/^\s*$/.test(v))return esc(v);var s=v.match(/^(\s*)(.*)$/);var x=s[2];
  if(/^".*"$/.test(x))return s[1]+'<span class="tok-s">'+esc(x)+'</span>';
  if(/^(true|false|null|[\d.:]+)$/.test(x))return s[1]+'<span class="tok-n">'+esc(x)+'</span>';
  if(/^\//.test(x))return s[1]+'<span class="tok-s">'+esc(x)+'</span>';
  return s[1]+'<span class="tok-t">'+esc(x)+'</span>';}
}).join('\n')+'\n';}
/* Code area: a highlighted mirror (.pb-code__hl) under a transparent textarea, with a line gutter. The mirror follows typing, form reset and
   script writes to textarea.value, and el.pbSync() redraws it. Highlighting: pbCodeHL for data-lang="yaml" (or data-highlight), plain text
   otherwise; set pbCodeArea.highlight = function(text, lang, el){ return html or null } to plug in another highlighter (escape the text).
   A read-only block (no textarea) gets a Copy button unless it has data-nocopy or already holds a [data-copy] button. */
function pbCodeArea(c){var ta=c.querySelector('textarea'),h=c.querySelector('.pb-code__hl'),g=c.querySelector('.pb-code__gutter');if(!h)return;var lang=(c.dataset.lang||'').toLowerCase();
 function yaml(){return lang==='yaml'||c.hasAttribute('data-highlight');}
 function hl(t){var f=pbCodeArea.highlight;if(typeof f==='function'){var r=f(t,lang,c);if(r!=null)return r;}return yaml()?pbCodeHL(t):pbEsc(t)+'\n';}
 if(!ta){if(!h.children.length&&(yaml()||typeof pbCodeArea.highlight==='function')){h.innerHTML=hl(h.textContent);pbStyled(h);}
  if(!c.hasAttribute('data-nocopy')&&!c.querySelector('[data-copy],[data-copy-target],[data-copy-text]')){if(!h.id)h.id=pbId('pb-code');var b=document.createElement('button');b.type='button';b.className='pb-btn pb-btn--ghost pb-btn--sm pb-code__copy';
   b.setAttribute('data-copy-target','#'+h.id);b.innerHTML='<span class="pb-icon pb-icon--copy"></span><span>'+pbEsc(pbStrings.copy)+'</span>';var bar=c.querySelector('.pb-code__bar');if(bar)bar.appendChild(b);else{c.classList.add('pb-code--copy');c.prepend(b);}pbInit(b,{only:'copy'});}
  return;}
 function up(){var v=ta.value;h.innerHTML=hl(v);pbStyled(h);if(g)g.textContent=v.split('\n').map(function(_,i){return i+1}).join('\n');}
 var P=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value');
 try{Object.defineProperty(ta,'value',{configurable:true,get:function(){return P.get.call(ta);},set:function(v){P.set.call(ta,v);up();}});}catch(e){}
 ta.addEventListener('input',up);if(ta.form)ta.form.addEventListener('reset',function(){setTimeout(up);});c.pbSync=up;up();}
/* .pb-progress[data-value="0..100"] sets --value for the bar inside; el.pbSet(v) updates it. */
function pbProgress(p){function set(v){var n=parseFloat(v);if(isNaN(n))return;p.style.setProperty('--value',Math.max(0,Math.min(100,n))+'%');p.setAttribute('data-value',n);}p.pbSet=set;set(p.getAttribute('data-value'));}
/* [data-dismiss] removes its .pb-sitebar, .pb-notice or .pb-toast; focus moves to the next focusable thing (pbFocusNear) instead of being lost. */
function pbDismiss(b){b.addEventListener('click',function(){var s=b.closest('.pb-sitebar,.pb-notice,.pb-toast');if(!s)return;pbFocusNear(s);s.remove();});}

function pbStrengthScore(v){var s=0;if(!v)return 0;if(v.length>=8)s++;if(v.length>=12)s++;if(/[A-Z]/.test(v)&&/[a-z]/.test(v))s++;if(/[\d\W_]/.test(v))s++;return Math.max(1,s);}
/* App patterns: pieces apps kept rebuilding (notices, confirms, autosubmit, busy regions, share links, storage ring, media state and teasers,
   shortcut registry). Loaded last, after _forms.js. All CSS is in app.css. */
Object.assign(pbStrings,Object.assign({copyLink:'Copy link',open:'Open',qrCode:'QR code',ringLabel:'Storage {n}% used',busy:'Loading',processing:'processing',failed:'failed'},pbStrings));

/* ---------- Notice: pbNotice({variant, title, body | bodyHTML, actions, dismissible}) returns Notice markup.
   variant is info (default), ok, warn or down (down is announced as an alert); body is text (escaped), bodyHTML is markup you trust.
   actions: [{label, href?}] render as a button, or a link with href; wire a click handler with pbNoticeInto. ---------- */
function pbNotice(o){o=o||{};var v=o.variant||o.status||'info',b=o.bodyHTML!=null?o.bodyHTML:(o.body!=null&&o.body!==''?pbEsc(o.body&&o.body.nodeType?o.body.textContent:o.body):'');
  var acts=(o.actions||[]).map(function(a,i){return a.href!=null&&/^(https?:|mailto:|\/|#|\.\/|\.\.\/|\?)/i.test(a.href)?'<a class="pb-link" href="'+pbEsc(a.href)+'">'+pbEsc(a.label)+'</a>':'<button type="button" class="pb-btn pb-btn--sm'+(i?' pb-btn--ghost':'')+'" data-i="'+i+'">'+pbEsc(a.label)+'</button>';}).join('');
  return '<div class="pb-notice"'+(v!=='info'?' data-status="'+pbEsc(v)+'"':'')+' role="'+(v==='down'?'alert':'status')+'"><span class="pb-icon pb-icon--status-'+pbEsc(v)+'"></span>'+(o.title?'<p class="pb-notice__title">'+pbEsc(o.title)+'</p>':'')+
    (b?'<p class="pb-notice__body">'+b+'</p>':'')+(acts?'<div class="pb-notice__actions">'+acts+'</div>':'')+(o.dismissible?'<button type="button" class="pb-btn pb-btn--ghost pb-btn--icon pb-btn--sm" data-x aria-label="'+pbEsc(pbStrings.dismiss)+'"><span class="pb-icon pb-icon--close"></span></button>':'')+'</div>';}
/* pbNoticeInto(container, opts): replaces the container's content with the notice (opts.append: add it after what is there) and returns the .pb-notice element.
   Also takes a Node as body, and an action's onClick(event, notice); dismissing removes it and moves focus to the container.
   A container marked hidden (an empty slot in a pb-stack takes no space) is shown with the notice, and hidden again once it is empty and focus has left it. */
function pbNoticeInto(c,o){o=o||{};var t=document.createElement('template');t.innerHTML=pbNotice(Object.assign({},o,o.body&&o.body.nodeType?{body:''}:{})).trim();var n=t.content.firstElementChild;
  if(o.body&&o.body.nodeType){var p=document.createElement('p');p.className='pb-notice__body';p.appendChild(o.body);var at=n.querySelector('.pb-notice__actions,[data-x]');n.insertBefore(p,at);}
  if(!o.append)c.replaceChildren();c.appendChild(n);if(c.hidden){c.hidden=false;c.__pbSlot=true;}
  n.addEventListener('click',function(e){var b=e.target.closest('button');if(!b||!n.contains(b))return;if(b.hasAttribute('data-x')){n.remove();if(c.isConnected){if(c.tabIndex<0&&!c.hasAttribute('tabindex'))c.tabIndex=-1;c.focus();
      if(c.__pbSlot&&!c.children.length){if(document.activeElement!==c)c.hidden=true;else c.addEventListener('focusout',function h(){c.removeEventListener('focusout',h);if(!c.children.length)c.hidden=true;});}}return;}
    var a=b.dataset.i!=null&&(o.actions||[])[+b.dataset.i];if(a&&a.onClick)a.onClick(e,n);});
  return n;}

/* ---------- Confirm hook: [data-confirm="Title"] on a button, submit button or link (or a form) asks first with pbConfirm, then does the click or submit for real,
   so the button's name and value, formaction, htmx attributes and a link's href all apply. Optional: data-confirm-body, data-confirm-ok (the action's label),
   data-confirm-cancel, data-confirm-variant="danger" (also the default on .pb-btn--danger), data-confirm-type="word" (type it to enable the button).
   Without script the control simply does its action, so confirm destructive actions on the server too, or render the control disabled
   with data-confirm-enable: nothing is sent unconfirmed without script, and the hook enables it once it is bound. ---------- */
function pbConfirmHook(el){var open=false,go=false;
  (el.tagName==='FORM'?[].slice.call(el.querySelectorAll('[data-confirm-enable]')):el.hasAttribute('data-confirm-enable')?[el]:[]).forEach(function(c){c.disabled=false;c.removeAttribute('aria-disabled');});
  function ask(){var d=el.dataset;return pbConfirm({title:d.confirm,body:d.confirmBody,confirm:d.confirmOk,cancel:d.confirmCancel,typeToConfirm:d.confirmType,danger:d.confirmVariant==='danger'||(d.confirmVariant==null&&el.matches('.pb-btn--danger,.pb-menu__item--danger'))});}
  if(el.tagName==='FORM'){el.addEventListener('submit',function(e){if(go){go=false;return;}e.preventDefault();e.stopImmediatePropagation();if(open)return;open=true;var s=e.submitter;
      ask().then(function(ok){open=false;if(!ok)return;go=true;try{el.requestSubmit(s);}catch(err){el.requestSubmit();}go=false;});},true);return;}
  el.addEventListener('click',function(e){if(go)return;e.preventDefault();e.stopImmediatePropagation();if(open||el.disabled||el.getAttribute('aria-disabled')==='true')return;open=true;
    ask().then(function(ok){open=false;if(!ok){if(el.isConnected)el.focus();return;}go=true;el.click();go=false;});},true);}

/* ---------- Autosubmit: form[data-autosubmit] submits on change of its controls (debounced; data-autosubmit="400" sets the ms, default 250), through requestSubmit
   so validation, submit handlers and htmx still run. Mark the submit button [data-autosubmit-button]: it stays visible without script and is hidden here.
   Say in the form's label or help that it applies as you change it (WCAG 3.2.2). ---------- */
function pbAutoSubmit(form){var ms=+form.getAttribute('data-autosubmit')||250,tm=0;
  form.querySelectorAll('[data-autosubmit-button]').forEach(function(b){b.hidden=true;});
  form.addEventListener('change',function(e){var t=e.target;if(!t.form&&t.closest('form')!==form)return;if(t.type==='file'||t.hasAttribute('data-autosubmit-skip'))return;clearTimeout(tm);tm=setTimeout(function(){if(form.isConnected)form.requestSubmit();},ms);});
  form.addEventListener('submit',function(){clearTimeout(tm);});}

/* ---------- Busy regions: [aria-busy="true"] dims its content, blocks the pointer and shows a spinner after 300 ms (app.css), so quick swaps never flash.
   pbBusy(true, region) sets or clears aria-busy on a region (element or selector; a button also swaps to data-busy-label and ignores clicks while busy); pbBusy(true) with no region shows a top progress bar (counted: every on needs an off). ---------- */
var pbBusyN=0,pbBusyBar=null;
function pbBusy(on,target){if(typeof target==='string')target=document.querySelector(target);
  if(target){if(target.matches('button,[role=button]')){if(!target.__pbBusy){target.__pbBusy=true;target.addEventListener('click',function(e){if(target.getAttribute('aria-busy')==='true'){e.preventDefault();e.stopImmediatePropagation();}},true);}
      if(on&&target.getAttribute('aria-busy')!=='true'){target.__pbLabel=target.textContent;if(target.dataset.busyLabel){var l=[].filter.call(target.childNodes,function(n){return n.nodeType===3&&n.textContent.trim();}).pop();if(l){target.__pbText=l;target.__pbOld=l.textContent;l.textContent=target.dataset.busyLabel;}else target.textContent=target.dataset.busyLabel;}target.setAttribute('aria-disabled','true');}
      else if(!on&&target.getAttribute('aria-busy')==='true'){if(target.__pbText)target.__pbText.textContent=target.__pbOld;else if(target.dataset.busyLabel)target.textContent=target.__pbLabel;target.__pbText=null;target.removeAttribute('aria-disabled');}}
    if(on)target.setAttribute('aria-busy','true');else target.removeAttribute('aria-busy');return;}
  pbBusyN=Math.max(0,pbBusyN+(on?1:-1));
  if(!pbBusyBar){pbBusyBar=document.createElement('div');pbBusyBar.className='pb-busybar';pbBusyBar.hidden=true;pbBusyBar.setAttribute('role','progressbar');pbBusyBar.setAttribute('aria-label',pbStrings.busy);pbBusyBar.appendChild(document.createElement('span'));document.body.appendChild(pbBusyBar);}
  pbBusyBar.hidden=!pbBusyN;}

/* ---------- Media state: pbProcessing({variant:'lead'|'tile'|'note', state:'pending'|'failed', label, attrs}) returns the stand-in for a preview still being made
   (a skeleton and a word, announced politely); attrs adds attributes such as hx-get for polling. ---------- */
function pbProcessing(o){o=o||{};var v=o.variant||'lead',f=o.state==='failed',w=o.label||(f?pbStrings.failed:pbStrings.processing),tag=v==='note'?'p':'span',
  a=Object.keys(o.attrs||{}).map(function(k){return /^[a-z][\w:-]*$/i.test(k)?' '+k+'="'+pbEsc(o.attrs[k])+'"':'';}).join('');
  return '<'+tag+' class="pb-proc'+(v==='lead'?'':' pb-proc--'+pbEsc(v))+'"'+(f?' data-state="failed"':'')+' role="status"'+a+'>'+(f?'<span class="pb-icon pb-icon--status-down"></span>':'<span class="pb-skel '+(v==='tile'?'pb-proc__fill':'pb-proc__skel')+'" aria-hidden="true"></span>')+'<span class="pb-proc__word pb-mono">'+pbEsc(w)+'</span></'+tag+'>';}
/* Hover teaser: [data-teaser="/preview.mp4"] over an <img> poster. A mouse resting 250 ms, or keyboard focus (focus-visible) inside, plays a muted looping <video>
   over the poster with a thin progress line; leaving, blur, Esc or a hidden tab stops it and restores the poster. One plays at a time; touch and pen are ignored;
   Save-Data and a teaser that fails to load leave the poster alone. Under reduced motion it still plays, without the fade. */
var pbTeaserFailed={},pbTeaserCur=null,pbTeaserPend=null,pbTeaserDoc=false;
function pbTeaserStop(){if(pbTeaserPend){clearTimeout(pbTeaserPend.t);pbTeaserPend=null;}if(!pbTeaserCur)return;var a=pbTeaserCur;pbTeaserCur=null;cancelAnimationFrame(a.raf);a.v.pause();a.v.removeAttribute('src');a.v.load();a.v.remove();a.p.remove();a.fr.removeAttribute('data-teaser-frame');}
function pbTeaserStart(host){var url=host.getAttribute('data-teaser'),img=host.querySelector('img');if(!url||!img||pbTeaserFailed[url]||!host.isConnected||(navigator.connection&&navigator.connection.saveData))return;
  pbTeaserStop();var fr=img.parentElement,v=document.createElement('video'),p=document.createElement('div');v.className='pb-teaser__video';v.muted=true;v.loop=true;v.playsInline=true;v.preload='auto';v.setAttribute('aria-hidden','true');v.src=url;
  p.className='pb-progress pb-teaser__progress';p.appendChild(document.createElement('span'));fr.setAttribute('data-teaser-frame','');img.after(v);fr.appendChild(p);
  var a=pbTeaserCur={host:host,fr:fr,v:v,p:p,raf:0};
  function tick(){if(pbTeaserCur!==a)return;var d=v.duration;if(d>0&&isFinite(d))p.style.setProperty('--value',Math.min(100,v.currentTime/d*100).toFixed(2)+'%');a.raf=requestAnimationFrame(tick);}
  v.addEventListener('playing',function(){if(pbTeaserCur!==a)return;v.setAttribute('data-state','on');p.setAttribute('data-state','on');cancelAnimationFrame(a.raf);a.raf=requestAnimationFrame(tick);});
  v.addEventListener('error',function(){pbTeaserFailed[url]=true;if(pbTeaserCur===a)pbTeaserStop();});
  var pr=v.play();if(pr&&pr.catch)pr.catch(function(){if(pbTeaserCur===a)pbTeaserStop();});}
function pbTeaser(host){function arm(){if((pbTeaserPend&&pbTeaserPend.host===host)||(pbTeaserCur&&pbTeaserCur.host===host))return;pbTeaserStop();pbTeaserPend={host:host,t:setTimeout(function(){pbTeaserPend=null;pbTeaserStart(host);},250)};}
  function disarm(){if(pbTeaserPend&&pbTeaserPend.host===host||pbTeaserCur&&pbTeaserCur.host===host)pbTeaserStop();}
  host.addEventListener('pointerenter',function(e){if(e.pointerType==='mouse')arm();});host.addEventListener('pointerleave',function(e){if(e.pointerType==='mouse')disarm();});
  host.addEventListener('focusin',function(e){if(e.target.matches&&e.target.matches(':focus-visible'))arm();});host.addEventListener('focusout',function(e){if(!host.contains(e.relatedTarget))disarm();});
  host.addEventListener('keydown',function(e){if(e.key==='Escape')disarm();});
  if(!pbTeaserDoc){pbTeaserDoc=true;document.addEventListener('visibilitychange',function(){if(document.hidden)pbTeaserStop();});}}

/* ---------- ShareLink: pbShareLink({url, id, showLink}) returns a Copy link button and a QR popover as one group; showLink adds the link text and Open.
   An empty <span data-sharelink="https://…" [data-show-link]> fills itself the same way. The link must be http(s) or site-relative. ---------- */
function pbShareLink(o){var id=o.id||pbId('share'),ok=/^(https?:\/\/|\/(?!\/))/i.test(o.url||''),u=pbEsc(o.url),sl=o.showLink&&ok;
  return '<span class="pb-sharelink">'+(sl?'<a class="pb-link pb-link--quiet pb-mono pb-sharelink__url" href="'+u+'" title="'+u+'">'+u+'</a>':'')+'<span class="pb-btngroup"><button type="button" class="pb-btn pb-btn--sm" data-copy-value="'+u+'"><span class="pb-icon pb-icon--copy"></span><span>'+pbEsc(pbStrings.copyLink)+'</span></button>'+
    (sl?'<a class="pb-btn pb-btn--sm" href="'+u+'"><span class="pb-icon pb-icon--link-external"></span>'+pbEsc(pbStrings.open)+'</a>':'')+'<button type="button" class="pb-btn pb-btn--sm pb-btn--icon" popovertarget="'+id+'-qr" aria-label="'+pbEsc(pbStrings.qrCode)+'"><span class="pb-icon pb-icon--qr"></span></button></span></span>'+
    '<div class="pb-popover" id="'+id+'-qr" popover role="dialog" aria-label="'+pbEsc(pbStrings.qrCode)+'"><figure class="pb-qr pb-qr--bare" data-qr="'+u+'"><div class="pb-qr__code"></div><figcaption class="pb-qr__caption pb-mono">'+u+'</figcaption></figure></div>';}
function pbShareLinkEl(el){if(el.firstElementChild)return;el.innerHTML=pbShareLink({url:el.getAttribute('data-sharelink'),id:el.id||pbId('share'),showLink:el.hasAttribute('data-show-link')});pbInit(el);}

/* ---------- StorageRing: <button class="pb-ring" data-ring data-value="62" popovertarget="id"> draws a usage ring (data-value is a percent, or data-used and data-total; aria-label may hold {n} for the percent);
   data-warn (80) and data-down (95) set the level. The popover holds the breakdown (a Storage bar fits). el.pbSet(percent) redraws it. ---------- */
function pbRing(el){var R=10,tpl=el.getAttribute('aria-label')||pbStrings.ringLabel;
  function set(v){v=Math.max(0,Math.min(100,+v||0));el.dataset.level=v>=(+el.dataset.down||95)?'down':v>=(+el.dataset.warn||80)?'warn':'ok';
    var arc=el.querySelector('.pb-ring__arc');if(arc)arc.setAttribute('stroke-dasharray',v+' 100');el.setAttribute('aria-label',pbFmt(tpl,{n:Math.round(v)}));if(el.hasAttribute('data-show-value')){var pc=el.querySelector('.pb-ring__pct');if(!pc){pc=document.createElement('span');pc.className='pb-ring__pct';el.appendChild(pc);}pc.textContent=Math.round(v)+'%';}}
  if(!el.querySelector('svg')){el.insertAdjacentHTML('afterbegin','<svg class="pb-ring__svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle class="pb-ring__track" cx="12" cy="12" r="'+R+'" pathLength="100"/><circle class="pb-ring__arc" cx="12" cy="12" r="'+R+'" pathLength="100" stroke-dasharray="0 100"/></svg>');}
  el.pbSet=set;set(el.dataset.value!=null?el.dataset.value:(+el.dataset.total?(+el.dataset.used/+el.dataset.total*100):0));}

/* ---------- Shortcut registry: pbShortcuts({'/': '#search', 'n': '/new', 'g o': fn, 'mod+enter': {do: fn, desc: 'Save', allowInInput: true}}, {scope, sheet, group}).
   A value is a function, a selector (focuses an input, clicks anything else), a URL or path (starts with /, ./, ../, ? or http(s):) or {do, desc, group, allowInInput, hidden}.
   Keys: letters, symbols, enter, esc, space, up, down, left, right, tab and mod / ctrl / alt / shift / meta prefixes joined with +; "g o" is a sequence (1 s between keys).
   mod is ⌘ on Apple and Ctrl elsewhere. Keys are ignored while typing in a field, except mod+ combos, Esc and entries with allowInInput; while a modal dialog is open only
   those fire too. ? opens the shortcut sheet (dialog.pb-keys; one is made if the page has none), which lists every entry that has a description (or a target with a label).
   Selector targets get aria-keyshortcuts. Returns {add(map), refresh(), open(), destroy()}. ---------- */
var pbKeyRegs=[],pbKeyAlias={esc:'escape',space:' ',up:'arrowup',down:'arrowdown',left:'arrowleft',right:'arrowright','return':'enter',del:'delete',plus:'+'},pbKeyHref=/^(?:https?:|mailto:|\/|\.{1,2}\/|\?)/i;
function pbKeyParse(spec){return String(spec).trim().split(/\s+/).map(function(st){var p=st.split('+'),k=p.pop().toLowerCase(),c={mod:0,ctrl:0,alt:0,shift:0,meta:0,key:pbKeyAlias[k]||k};p.forEach(function(m){m=m.toLowerCase();if(m in c)c[m]=1;});return c;});}
function pbKeyMatch(c,e){var k=e.key.toLowerCase(),mac=pbApple;if(k!==c.key)return false;if(e.metaKey!==!!(c.meta||(c.mod&&mac))||e.ctrlKey!==!!(c.ctrl||(c.mod&&!mac))||e.altKey!==!!c.alt)return false;
  return /^[a-z0-9]$/.test(c.key)?e.shiftKey===!!c.shift:(!c.shift||e.shiftKey);}
function pbKeyLabel(c){var mac=pbApple,t=[];if(c.mod)t.push(mac?'⌘':'Ctrl');if(c.ctrl)t.push(mac?'⌃':'Ctrl');if(c.alt)t.push(mac?'⌥':'Alt');if(c.shift)t.push(mac?'⇧':'Shift');if(c.meta)t.push(mac?'⌘':'Win');
  t.push({escape:'Esc',' ':'Space',enter:'↵',arrowup:'↑',arrowdown:'↓',arrowleft:'←',arrowright:'→',backspace:'⌫',delete:'Del',tab:'Tab'}[c.key]||(c.key.length===1?c.key.toUpperCase():c.key));return t;}
function pbKeyAria(c){var mac=pbApple,t=[];if(c.mod)t.push(mac?'Meta':'Control');if(c.ctrl)t.push('Control');if(c.alt)t.push('Alt');if(c.shift)t.push('Shift');if(c.meta)t.push('Meta');
  t.push({escape:'Escape',' ':'Space',enter:'Enter',arrowup:'ArrowUp',arrowdown:'ArrowDown',arrowleft:'ArrowLeft',arrowright:'ArrowRight',backspace:'Backspace',delete:'Delete',tab:'Tab'}[c.key]||(c.key.length===1?c.key.toUpperCase():c.key));return t.join('+');}
function pbKeyTyping(t){return !!(t&&t.closest&&t.closest('textarea,select,[contenteditable]:not([contenteditable="false"]),[role=textbox],[role=searchbox],[role=combobox],input:not([type=checkbox],[type=radio],[type=button],[type=submit],[type=reset],[type=range],[type=file],[type=color])'));}
function pbKeyDesc(en){if(en.desc)return en.desc;if(typeof en.do==='string'&&!pbKeyHref.test(en.do)){var t=document.querySelector(en.do);if(t)return t.getAttribute('aria-label')||t.getAttribute('title')||(t.textContent||'').trim().slice(0,60)||t.getAttribute('placeholder')||'';}return '';}
function pbKeysSheetOf(r,make){var s=r.o.sheet;if(typeof s==='string')s=document.querySelector(s);if(s)return s;s=document.querySelector('dialog.pb-keys');if(s||!make)return s;
  var id=pbId('keys');document.body.insertAdjacentHTML('beforeend','<dialog class="pb-dialog pb-keys" id="'+id+'" aria-labelledby="'+id+'-t"><header class="pb-dialog__head"><h2 class="pb-dialog__title" id="'+id+'-t">'+pbEsc(pbStrings.keysTitle)+'</h2><button type="button" class="pb-btn pb-btn--ghost pb-btn--icon pb-btn--sm" data-close aria-label="'+pbEsc(pbStrings.close)+'"><span class="pb-icon pb-icon--close"></span></button></header><div class="pb-dialog__body"><span class="pb-input pb-keys__search"><span class="pb-icon pb-icon--search"></span><input type="search" placeholder="'+pbEsc(pbStrings.keysFind)+'" aria-label="'+pbEsc(pbStrings.keysFind)+'"></span><div class="pb-keys__groups"></div><p class="pb-keys__empty" hidden>'+pbEsc(pbStrings.keysNone)+'</p></div></dialog>');
  s=document.getElementById(id);pbInit(s,{only:['keys']});return s;}
/* Fills the sheet's generated groups from every registry (hand-written groups stay). */
function pbKeysRender(dlg){var G={},order=[],host=dlg.querySelector('.pb-keys__groups');if(!host)return;
  pbKeyRegs.forEach(function(r){var s=r.o.sheet&&(typeof r.o.sheet==='string'?document.querySelector(r.o.sheet):r.o.sheet);if(s&&s!==dlg)return;
    r.list.forEach(function(en){if(en.hidden)return;var d=pbKeyDesc(en);if(!d)return;var g=en.group||r.o.group||pbStrings.keysGeneral;if(!G[g]){G[g]=[];order.push(g);}G[g].push({d:d,en:en});});});
  host.querySelectorAll('[data-generated]').forEach(function(n){n.remove();});
  order.forEach(function(g){var h='<section class="pb-keys__group" data-generated><h3>'+pbEsc(g)+'</h3><dl>'+G[g].map(function(x){return '<div data-keywords="'+pbEsc(x.en.key.toLowerCase())+'"><dt>'+pbEsc(x.d)+'</dt><dd>'+x.en.steps.map(function(c){return pbKeyLabel(c).map(function(k){return '<span class="pb-kbd">'+pbEsc(k)+'</span>';}).join('');}).join(pbEsc(pbStrings.keysThen))+'</dd></div>';}).join('')+'</dl></section>';host.insertAdjacentHTML('beforeend',h);});
  if(dlg.pbFilter)dlg.pbFilter();}
function pbShortcuts(map,o){o=o||{};var reg={o:o,list:[],map:{}},sc=typeof o.scope==='string'?document.querySelector(o.scope):(o.scope||document);if(!sc)sc=document;
  function open(){var d=pbKeysSheetOf(reg,true);if(d&&d.pbOpen)d.pbOpen();}
  function entry(k,v){var e=(v&&typeof v==='object'&&!v.nodeType)?Object.assign({},v):{do:v};if(e.run&&!e.do)e.do=e.run;e.key=k;e.steps=pbKeyParse(k);e.i=0;e.t=0;return e;}
  function aria(){reg.list.forEach(function(en){if(en.steps.length!==1||typeof en.do!=='string'||pbKeyHref.test(en.do))return;var t=document.querySelector(en.do);if(!t)return;var a=pbKeyAria(en.steps[0]),cur=(t.getAttribute('aria-keyshortcuts')||'').split(/\s+/).filter(Boolean);if(cur.indexOf(a)<0)t.setAttribute('aria-keyshortcuts',cur.concat(a).join(' '));});}
  function add(m){Object.keys(m||{}).forEach(function(k){reg.map[k]=m[k];reg.list=reg.list.filter(function(x){return x.key!==k;});reg.list.push(entry(k,m[k]));});if(o.help!==false&&!reg.map['?']&&!reg.list.some(function(x){return x.key==='?';}))reg.list.push(entry('?',{do:open,hidden:true}));aria();}
  function run(en,e){var d=en.do;if(typeof d==='function'){d(e,en);return;}if(typeof d!=='string')return;if(pbKeyHref.test(d)){location.assign(d);return;}var t=document.querySelector(d);if(!t)return;
    if(t.matches('input,textarea,select,[contenteditable]')){t.focus();if(t.select&&t.matches('input,textarea'))t.select();}else t.click();}
  function onKey(e){if(e.defaultPrevented||e.isComposing||!e.key)return;var typing=pbKeyTyping(e.target),modal=document.querySelector('dialog:modal'),mine=sc!==document&&modal&&modal.contains(sc),done=false;
    reg.list.forEach(function(en){if(done)return;var c=en.steps[en.i];if(!pbKeyMatch(c,e)){if(!en.i)return;en.i=0;clearTimeout(en.t);c=en.steps[0];if(!pbKeyMatch(c,e))return;}
      var combo=c.mod||c.ctrl||c.meta,free=combo||c.key==='escape';if(!free&&((typing&&!en.allowInInput)||(modal&&!mine)||e.repeat)){en.i=0;return;}
      if(en.i<en.steps.length-1){en.i++;clearTimeout(en.t);en.t=setTimeout(function(){en.i=0;},1000);return;}
      en.i=0;clearTimeout(en.t);done=true;e.preventDefault();run(en,e);});}
  sc.addEventListener('keydown',onKey);
  reg.add=add;reg.open=open;reg.refresh=aria;reg.destroy=function(){sc.removeEventListener('keydown',onKey);var i=pbKeyRegs.indexOf(reg);if(i>=0)pbKeyRegs.splice(i,1);};
  pbKeyRegs.push(reg);add(map);return reg;}
/* Avatar editor: pick a photo (button, drop or paste), crop it square in a dialog (drag, wheel, pinch, slider or keys), save a re-encoded blob. The kit never uploads: pb:avatar carries the blob and the app settles it with pb:saved or pb:error. */
Object.assign(pbStrings,Object.assign({avUpload:'Upload photo',avChange:'Change photo',avRemove:'Remove',avEdit:'Edit photo',avEditSub:'Drag to move it. Scroll, pinch or use the slider to zoom.',avCrop:'Crop area',avKeys:'Arrow keys move · + and − zoom · R rotates · 0 resets',
  avZoom:'Zoom',avZoomIn:'Zoom in',avZoomOut:'Zoom out',avRotate:'Rotate',avReset:'Reset',avAnother:'Choose another',avSave:'Save photo',avPreview:'Preview',avOut:'{w} × {h} · from {sw} × {sh}',
  avType:'{name} isn’t a PNG, JPEG or WebP image.',avBig:'{name} is {size}. Use one up to {max}.',avSmall:'This image is {w} × {h}. Use one at least {min} × {min}.',avUnreadable:'Couldn’t read {name}. Try exporting it as PNG or JPEG.',
  avUpdated:'Photo updated',avRemoved:'Photo removed',avUndo:'Undo',avRestored:'Photo restored',avDrop:'Release to use this photo'},pbStrings));
function pbAvatarEdit(el){var av=el.querySelector('.pb-avatar'),pick=el.querySelector('[data-avatar-pick]'),rm=el.querySelector('[data-avatar-remove]'),hint=el.querySelector('.pb-avfield__hint'),
  N=+(el.dataset.size||512),MIN=+(el.dataset.min||128),MAXB=(+(el.dataset.maxMb||8))*1048576,TYPE=el.dataset.type||'image/webp',OK=/^image\/(png|jpeg|webp)$/,hint0=hint?hint.textContent:'',
  d,stage,img,zoom,stat,saveB,prevs=[],src=null,file=null,url='',st={x:0,y:0,z:1,r:0},zmax=4,pending=null,last='',back='',opener=null,ptrs=new Map(),pinch=null,raf=0;
  function T(k,v){return pbT(k,v);}
  function sync(){var s=el.dataset.avatarSync;return [av].concat(s?[].slice.call(document.querySelectorAll(s)):[]).filter(function(a,i,l){return a&&l.indexOf(a)===i;});}
  function photo(){var i=av&&av.querySelector(':scope > img');return i?i.getAttribute('src'):'';}
  /* Swap a photo in (or out, with no src) on every synced avatar, keeping its presence dot; pbAvatar rewrites initials and the label. */
  function apply(s){sync().forEach(function(a){var i=a.querySelector(':scope > img');if(s){if(!i){[].slice.call(a.childNodes).forEach(function(n){if(n.nodeType===3)n.remove();});i=document.createElement('img');i.alt='';a.prepend(i);}i.src=s;}else if(i)i.remove();pbAvatar(a);});
    var has=!!s;if(rm)rm.hidden=!has;var lb=pick&&pick.closest('label');if(lb){var t=lb.querySelector('[data-label]');if(t)t.textContent=T(has?'avChange':'avUpload');}}
  function say(msg){if(!hint)return;hint.textContent=msg||hint0;if(msg){hint.dataset.state='error';var i=document.createElement('span');i.className='pb-icon pb-icon--status-down';hint.prepend(i);}else hint.removeAttribute('data-state');}
  function size(b){return b>=1048576?pbNum(b/1048576,{maximumFractionDigits:1})+' MB':pbNum(Math.round(b/1024))+' KB';}
  /* Reject what the browser can't use before opening anything; the reason goes in the hint, under the button. */
  function take(f){if(!f)return;var nm=f.name||'image';if(!OK.test(f.type))return say(T('avType',{name:nm}));if(f.size>MAXB)return say(T('avBig',{name:nm,size:size(f.size),max:size(MAXB)}));
    var u=URL.createObjectURL(f),i=new Image();i.decoding='async';
    i.onload=function(){var w=i.naturalWidth,h=i.naturalHeight;if(Math.min(w,h)<MIN){URL.revokeObjectURL(u);return say(T('avSmall',{w:w,h:h,min:MIN}));}say('');open(i,u,f);};
    i.onerror=function(){URL.revokeObjectURL(u);say(T('avUnreadable',{name:nm}));};i.src=u;}
  function build(){d=document.createElement('dialog');d.className='pb-dialog pb-avedit';var id=pbId('pb-avedit'),I=function(n){return '<span class="pb-icon pb-icon--'+n+'"></span>';},pv='';
    [['xl',64],['lg',44],['',32],['sm',24]].forEach(function(p){pv+='<span class="pb-avatar'+(p[0]?' pb-avatar--'+p[0]:'')+'" aria-hidden="true"><canvas width="'+p[1]*2+'" height="'+p[1]*2+'"></canvas></span>';});
    d.innerHTML='<form method="dialog"><div class="pb-dialog__head"><div><h3 class="pb-dialog__title">'+pbEsc(T('avEdit'))+'</h3><p class="pb-dialog__sub" id="'+id+'-sub">'+pbEsc(T('avEditSub'))+'</p></div><button class="pb-btn pb-btn--ghost pb-btn--icon pb-btn--sm" value="cancel" aria-label="'+pbEsc(pbStrings.close)+'">'+I('close')+'</button></div>'+
      '<div class="pb-dialog__body pb-avedit__body"><div class="pb-avedit__stage" tabindex="0" role="group" aria-roledescription="'+pbEsc(T('avCrop'))+'" aria-label="'+pbEsc(T('avCrop'))+'" aria-describedby="'+id+'-keys"><img class="pb-avedit__img" alt="" draggable="false"><span class="pb-avedit__frame"></span></div>'+
      '<div class="pb-avedit__side"><div class="pb-avedit__previews" role="img" aria-label="'+pbEsc(T('avPreview'))+'">'+pv+'</div>'+
      '<div class="pb-field"><label class="pb-field__label" for="'+id+'-z">'+pbEsc(T('avZoom'))+'</label><div class="pb-avedit__zoom"><button type="button" class="pb-btn pb-btn--ghost pb-btn--icon pb-btn--sm" data-z="-1" aria-label="'+pbEsc(T('avZoomOut'))+'">'+I('zoom-out')+'</button><input type="range" class="pb-range" id="'+id+'-z" min="100" max="400" step="1" value="100" data-unit="%"><button type="button" class="pb-btn pb-btn--ghost pb-btn--icon pb-btn--sm" data-z="1" aria-label="'+pbEsc(T('avZoomIn'))+'">'+I('zoom-in')+'</button></div></div>'+
      '<div class="pb-avedit__tools"><button type="button" class="pb-btn pb-btn--sm" data-rotate>'+I('refresh')+pbEsc(T('avRotate'))+'</button><button type="button" class="pb-btn pb-btn--ghost pb-btn--sm" data-reset>'+pbEsc(T('avReset'))+'</button><label class="pb-btn pb-btn--ghost pb-btn--sm"><input type="file" class="pb-sr" accept="image/png,image/jpeg,image/webp">'+pbEsc(T('avAnother'))+'</label></div>'+
      '<p class="pb-avedit__keys" id="'+id+'-keys">'+pbEsc(T('avKeys'))+'</p></div></div>'+
      '<div class="pb-dialog__foot"><span class="pb-foot__status"></span><button class="pb-btn pb-btn--ghost" value="cancel">'+pbEsc(pbStrings.cancel)+'</button><button type="button" class="pb-btn pb-btn--primary" data-save data-busy-label="'+pbEsc(pbStrings.saving)+'">'+pbEsc(T('avSave'))+'</button></div></form>';
    el.appendChild(d);stage=d.querySelector('.pb-avedit__stage');img=d.querySelector('.pb-avedit__img');zoom=d.querySelector('input[type=range]');stat=d.querySelector('.pb-foot__status');saveB=d.querySelector('[data-save]');
    prevs=[].slice.call(d.querySelectorAll('.pb-avedit__previews canvas'));pbInit(d);
    zoom.addEventListener('input',function(){st.z=zoom.value/100;draw();});
    d.querySelectorAll('[data-z]').forEach(function(b){b.addEventListener('click',function(){by(+b.dataset.z*0.1);});});
    d.querySelector('[data-rotate]').addEventListener('click',rot);d.querySelector('[data-reset]').addEventListener('click',reset);
    d.querySelector('.pb-avedit__tools input[type=file]').addEventListener('change',function(e){var f=e.target.files[0];e.target.value='';if(f){d.close();take(f);}});
    saveB.addEventListener('click',save);d.addEventListener('close',function(){if(pending!=='save'){if(url)URL.revokeObjectURL(url);url='';}stat.removeAttribute('data-state');
      /* A drop or a paste opens the dialog with nothing focused to go back to: return to the opener, else the Upload button, unless something else took focus. */
      var a=document.activeElement,to=opener&&opener!==document.body&&opener.isConnected&&!d.contains(opener)?opener:pick;if(to&&(!a||a===document.body||a===d||d.contains(a)))to.focus();});
    d.addEventListener('paste',paste);
    stage.addEventListener('keydown',function(e){var k=e.key,m=e.shiftKey?0.1:0.02;if(k==='ArrowLeft')st.x-=m;else if(k==='ArrowRight')st.x+=m;else if(k==='ArrowUp')st.y-=m;else if(k==='ArrowDown')st.y+=m;
      else if(k==='+'||k==='=')return by(0.1),e.preventDefault();else if(k==='-'||k==='_')return by(-0.1),e.preventDefault();else if(k==='r'||k==='R')return rot(),e.preventDefault();else if(k==='0')return reset(),e.preventDefault();else return;e.preventDefault();draw();});
    stage.addEventListener('wheel',function(e){e.preventDefault();by(-e.deltaY/(e.deltaMode?3:300));},{passive:false});
    stage.addEventListener('pointerdown',function(e){stage.setPointerCapture(e.pointerId);ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});if(ptrs.size===2)pinch={d:dist(),z:st.z};stage.dataset.drag='';});
    stage.addEventListener('pointermove',function(e){var p=ptrs.get(e.pointerId);if(!p)return;var F=stage.querySelector('.pb-avedit__frame').offsetWidth||1;
      if(ptrs.size===1){st.x+=(e.clientX-p.x)/F;st.y+=(e.clientY-p.y)/F;}p.x=e.clientX;p.y=e.clientY;if(ptrs.size===2&&pinch){st.z=pinch.z*dist()/pinch.d;zoom.value=Math.round(st.z*100);}draw();});
    function up(e){ptrs.delete(e.pointerId);if(ptrs.size<2)pinch=null;if(!ptrs.size)stage.removeAttribute('data-drag');}
    stage.addEventListener('pointerup',up);stage.addEventListener('pointercancel',up);
    if(window.ResizeObserver)new ResizeObserver(function(){if(src)draw();}).observe(stage);}
  function dist(){var a=[].slice.call(ptrs.values());return Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y)||1;}
  function by(dz){st.z=st.z*(1+dz);draw();}
  function rot(){st.r=(st.r+90)%360;var t=st.x;st.x=-st.y;st.y=t;draw();}
  function reset(){st={x:0,y:0,z:1,r:0};draw();}
  /* The crop is kept in frame units (the frame is 1 wide), so it survives a resize; the image always covers the frame. */
  function geo(){var w=src.naturalWidth,h=src.naturalHeight,q=st.r%180,ew=q?h:w,eh=q?w:h;st.z=Math.max(1,Math.min(zmax,st.z));var s=st.z/Math.min(ew,eh),W=ew*s,H=eh*s;
    st.x=Math.max(-(W-1)/2,Math.min((W-1)/2,st.x));st.y=Math.max(-(H-1)/2,Math.min((H-1)/2,st.y));return {w:w,h:h,s:s,ew:ew,eh:eh};}
  function paint(cv,n,g){var c=cv.getContext('2d');c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,n,n);c.imageSmoothingQuality='high';c.translate(n/2+st.x*n,n/2+st.y*n);c.rotate(st.r*Math.PI/180);c.drawImage(src,-g.w*g.s*n/2,-g.h*g.s*n/2,g.w*g.s*n,g.h*g.s*n);}
  function draw(){if(!src)return;var g=geo(),F=stage.querySelector('.pb-avedit__frame').offsetWidth||1,S=stage.style;zoom.value=Math.round(st.z*100);
    S.setProperty('--x',st.x*F+'px');S.setProperty('--y',st.y*F+'px');S.setProperty('--w',g.w*g.s*F+'px');S.setProperty('--h',g.h*g.s*F+'px');S.setProperty('--r',st.r+'deg');
    zoom.style.setProperty('--pct',(zoom.value-zoom.min)/((zoom.max-zoom.min)||1)*100+'%');zoom.setAttribute('aria-valuetext',zoom.value+'%');
    if(!raf)raf=requestAnimationFrame(function(){raf=0;prevs.forEach(function(cv){paint(cv,cv.width,geo());});});}
  function open(i,u,f){if(!d)build();if(url&&url!==u)URL.revokeObjectURL(url);src=i;url=u;file=f;img.src=u;var short=Math.min(i.naturalWidth,i.naturalHeight);
    /* Zoom stops where the crop would hold fewer source pixels than the minimum. */
    zmax=Math.max(1,Math.min(4,short/MIN));zoom.max=Math.round(zmax*100);st={x:0,y:0,z:1,r:0};stat.textContent=T('avOut',{w:N,h:N,sw:i.naturalWidth,sh:i.naturalHeight});stat.removeAttribute('data-state');
    if(!d.open){opener=document.activeElement;d.showModal();}draw();stage.focus();}
  function paste(e){var it=[].slice.call((e.clipboardData&&e.clipboardData.files)||[]).filter(function(f){return /^image\//.test(f.type);})[0];if(it){e.preventDefault();if(d&&d.open)d.close();take(it);}}
  function busy(b,on){if(typeof pbBusy==='function')pbBusy(on,b);else b.disabled=on;}
  function save(){if(pending)return;var cv=document.createElement('canvas');cv.width=cv.height=N;paint(cv,N,geo());pending='save';busy(saveB,true);
    cv.toBlob(function(b){if(!b)return fail({detail:{message:pbStrings.saveFailed}});
      /* crop is the square that was kept, in pixels of the source turned by rotate, so a server can redo it from the original. */
      last=URL.createObjectURL(b);var g=geo(),side=1/g.s;pbEmit(el,'pb:avatar',{action:'save',blob:b,file:file,width:N,height:N,
        crop:{rotate:st.r,x:Math.round(g.ew/2-st.x/g.s-side/2),y:Math.round(g.eh/2-st.y/g.s-side/2),size:Math.round(side)}});},TYPE,0.9);}
  /* A failed save says why in the dialog footer, or in the hint if the dialog was closed while it saved; either way Save and Remove come back. */
  function fail(e){var m=(e.detail&&e.detail.message)||pbStrings.saveFailed,p=pending;if(!p)return;pending=null;
    if(p==='save'){busy(saveB,false);if(last){URL.revokeObjectURL(last);last='';}
      if(d.open){stat.textContent=m;stat.dataset.state='error';var i=document.createElement('span');i.className='pb-icon pb-icon--status-down';stat.prepend(i);return;}}
    else if(rm)busy(rm,false);say(m);}
  el.addEventListener('pb:error',fail);
  el.addEventListener('pb:saved',function(e){var p=pending,u=e.detail&&e.detail.url;pending=null;if(!p)return;
    if(p==='save'){apply(u||last);busy(saveB,false);if(d.open)d.close();if(url)URL.revokeObjectURL(url);url='';pbToast({status:'ok',title:T('avUpdated')});}
    else if(p==='remove'){var was=photo();apply('');if(rm)busy(rm,false);if(pick)pick.focus();
      pbToast({status:'ok',title:T('avRemoved'),actions:[{label:T('avUndo'),onClick:function(){if(pending)return;pending='restore';back=was;pbEmit(el,'pb:avatar',{action:'restore',url:was});}}]});}
    /* A bare pb:saved puts back the photo the Undo asked for. */
    else if(p==='restore'){apply(u||back);back='';pbToast({status:'ok',title:T('avRestored')});}});
  if(rm){rm.hidden=!photo();rm.addEventListener('click',function(){if(pending)return;pending='remove';busy(rm,true);say('');pbEmit(el,'pb:avatar',{action:'remove'});});}
  if(pick)pick.addEventListener('change',function(){var f=pick.files[0];pick.value='';take(f);});
  /* The whole field takes a dropped image; paste works while focus is inside it. */
  el.addEventListener('dragover',function(e){if(![].some.call(e.dataTransfer.types,function(t){return t==='Files';}))return;e.preventDefault();el.dataset.state='over';});
  el.addEventListener('dragleave',function(e){if(!el.contains(e.relatedTarget))el.removeAttribute('data-state');});
  el.addEventListener('drop',function(e){e.preventDefault();el.removeAttribute('data-state');take(e.dataTransfer.files[0]);});
  el.addEventListener('paste',function(e){if(!d||!d.contains(e.target))paste(e);});
  el.pbAvatarOpen=take;apply(photo());}
/* pbInit() hooks, bound in this order: pbHook(name, selector, behavior). Skip one with data-pb-skip="name" on an ancestor or pbInit(root, {skip:['name']}). */
pbHook('vars','[data-vars]',pbVars);
pbHook('toasts','body',pbToastRegion);
pbHook('kbd','[data-kbd]',pbKbd);
pbHook('tip','.pb-tip[data-tip]',pbTip);
pbHook('scroll','.pb-tablescroll,.pb-prose pre,.pb-prose table,pre.pb-code,.pb-subnav__in,.pb-settings__nav,[data-scroll]',pbScrollBox);
pbHook('dot','.pb-dot[data-status]',pbDot);
pbHook('progress','.pb-progress[data-value]',pbProgress);
pbHook('datefield','.pb-datefield,.pb-daterange',pbDateField);
pbHook('timefield','.pb-timefield',pbTimeField);
pbHook('combo','[data-combo]',pbCombo);
pbHook('tags','[data-tags]',pbTags);
pbHook('codeinput','[data-codeinput]',pbOtp);
pbHook('swatches','[data-swatch-group]',pbSwatches);
pbHook('colorfield','[data-colorfield]',pbColorField);
pbHook('copy','[data-copy],[data-copy-text],[data-copy-value],[data-copy-target]',pbCopyField);
pbHook('reveal','[data-reveal]',pbReveal);
pbHook('kv','[data-kv]',pbKV);
pbHook('range2','[data-range2]',pbDualRange);
pbHook('toggle','[data-toggle]',pbToggle);
pbHook('indeterminate','[data-indeterminate]',pbIndeterminate);
pbHook('count','.pb-field [data-count]',pbCounter);
pbHook('stepper','[data-inc],[data-dec]',pbStepper);
pbHook('colortext','[data-color]',pbColorText);
pbHook('strength','.pb-strength',pbStrength);
pbHook('range','.pb-range:not(.pb-range2 *)',pbRange);
pbHook('tabs','.pb-tabs',pbTabs);
pbHook('section','[data-section]',pbSection);
pbHook('open','[data-pb-open]',pbOpener);
pbHook('modal','dialog',pbDialog);
pbHook('inbox','[data-inbox]',pbInbox);
pbHook('table','.pb-table',pbTableBasic);
pbHook('player','[data-player]',pbPlayer);
pbHook('codearea','.pb-code',pbCodeArea);
pbHook('shell','[data-shell]',pbShell);
pbHook('sitehead','[data-sitehead]',pbSiteHead);
pbHook('trange','[data-trange]',pbTimeRange);
pbHook('refresh','[data-refresh]',pbRefresh);
pbHook('ts','[data-ts]',pbTimeSeries);
pbHook('share','[data-share]',pbShare);
pbHook('fpreview','[data-fpreview]',pbFilePreview);
pbHook('dt','[data-dt]',pbDataTable);
pbHook('evcal','[data-evcal]',pbEventCal);
pbHook('md','[data-md]',pbMdEditor);
pbHook('thread','[data-thread]',pbThread);
pbHook('notify','[data-notify]',pbNotify);
pbHook('dropset','[data-dropset]',pbDropSet);
pbHook('sheet','dialog.pb-sheet',pbSheet);
pbHook('session','dialog.pb-session:not([open])',pbSession);
pbHook('themeswitch','[data-theme-switch]',pbThemeSwitch);
pbHook('popover','[popovertarget]',pbPopover);
pbHook('hovercard','[data-hovercard]',pbHovercard);
pbHook('menu','[popover][role=menu]',pbMenuKeys);
pbHook('tree','[data-tree]',pbTree);
pbHook('cmd','dialog.pb-cmd',pbCommand);
pbHook('contextmenu','[data-contextmenu]',pbContext);
pbHook('imageviewer','[data-imageviewer]',pbLightbox);
pbHook('avatar','[data-avatar]',pbAvatar);
pbHook('avataredit','[data-avatar-edit]',pbAvatarEdit);
pbHook('pager','[data-pager]',pbPager);
pbHook('validate','form[data-validate]',pbValidate);
pbHook('reltime','time.pb-reltime[datetime]',pbRelTimeEl);
pbHook('midtrunc','[data-midtrunc]',pbMidTrunc);
pbHook('clamp','.pb-more[aria-controls]',pbClampToggle);
pbHook('qr','[data-qr]',pbQRCode);
pbHook('resizable','[data-resizable]',pbSplit);
pbHook('log','[data-log]',pbLog);
pbHook('logx','[data-logx]',pbLogX);
pbHook('diff','[data-diff]',pbDiff);
pbHook('files','[data-files]',pbFiles);
pbHook('term','[data-term]',pbTerm);
pbHook('cron','[data-cron-builder]',pbCron);
pbHook('storage','[data-storage]',pbStorage);
pbHook('rack','[data-rack]',pbRack);
pbHook('heat','[data-heat]',pbHeat);
pbHook('gauge','[data-gauge]',pbDial);
pbHook('gaugedonut','[data-gauge-donut]',pbDonut);
pbHook('bars','[data-bars]',pbBars);
pbHook('hist','[data-hist]',pbHist);
pbHook('json','[data-json]',pbJSON);
pbHook('bulk','[data-bulk]:has(.pb-bulkbar)',pbBulk);
pbHook('qf','[data-qf]',pbQuery);
pbHook('sortable','[data-sortable]',pbSortable);
pbHook('keys','dialog.pb-keys',pbKeysSheet);
pbHook('upq','[data-upq]',pbUploadQueue);
pbHook('sectionnav','[data-section-nav]',pbSectionNav);
pbHook('dismiss','[data-dismiss]',pbDismiss);
pbHook('confirm','[data-confirm]',pbConfirmHook);
pbHook('autosubmit','form[data-autosubmit]',pbAutoSubmit);
pbHook('teaser','[data-teaser]',pbTeaser);
pbHook('sharelink','[data-sharelink]',pbShareLinkEl);
pbHook('ring','[data-ring]',pbRing);
export { pbInit, pbConfirm, pbToast, pbInbox, pbTheme, pbPlace, pbCalendar, pbClock, pbQRSvg, pbQRCode, pbVirtual, pbAnsi, pbCronParse, pbSection, pbHook, pbEsc, pbStyled, pbStrings, pbId, pbChartHover, pbCronHuman, pbCronNext, pbMarkdown, pbScrollRegion, pbRelTime, pbPopovers, pbCodeHL, pbCodeArea, pbQR, pbPlayer, pbVars, pbListKeys, pbAnnounce, pbKey, pbMark, pbEmit, pbFocusNear, pbStrength, pbTip, pbGridKeys, pbScroller, pbFieldError, pbDiagramText, pbT, pbNum, pbLocale, pbParts, pbNotice, pbNoticeInto, pbBusy, pbShortcuts, pbGuardUnload, pbProcessing, pbShareLink, pbFmt };
export default pbInit;
