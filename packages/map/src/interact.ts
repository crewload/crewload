// The behaviour of the map: what the page needs next to the markup and the CSS so that the picture answers the pointer, the keys and the touch.
// Two plain scripts, strings that go into the page as two script elements, in this order (the order of the mock's page): first the window of a
// branch, then the picture. Neither reads the address, the theme or the clock of the page; the theme and the width come from the caller.
// Each leaves its starter on `window.crewloadMap` (`window`, `picture`): a page that swaps a map calls both, in that order, with the element that
// holds the new map (E8); a second run of a script calls its starter too.
// Carried from the accepted mock by a script, line for line; the stamp below says which lines, which four lines were edited and what was left.
// Comments inside the strings are in English: the strings go into the HTML.

// Where the strings come from and what was done to them (the numbers are lines of lib.mjs of the mock).
export const INTERACT_STAMP = {
  source: 'RUNTIME_JS of the accepted mock (file lib.mjs) for the window, ART_JS of the same mock (file interact.mjs) for the picture',
  libSha256: '10fdcb7c5725b3b450d0d47b67ed1090c0d7dde4f9501e5036a71953db5398e8',
  interactSha256: 'bdad676ed26dd610c150dc9ee8a2f7f009efff6c3f17720f1bb5e9c807bdd09d',
  windowSha256: '0accf8ae16e296332b3d29694d19ab18785b08313da5358a520aa500362370f9',
  pictureMockSha256: '8144f2397fc96ca57bcac18e34ba8513a64f7d279a48f0dfb1e31a708a9f1857',
  pictureSha256: 'baaad5b857d6a8baaee7fa51bbdc0bed231095611ffe2b3db6ee38b02b2721f8',
  carried: 'window: 387 395-405 415 418 of lib.mjs as they are, inside the starter of E8; picture: the whole string ART_JS of interact.mjs, evaluated, byte for byte except the six edits named in edited (E4, E5, E6, E7, E8, E9)',
  edited: 'window: 388 (only the document is kept: the address, the theme and the root of the page are the page\'s); 414 (Escape closes the window and nothing else: no drawer and no quiet switch are drawn here); 416 (the window the markup drew open is the pinned one: the mock pins the one the address names); picture: the Escape key on the picture (E4: the press that closes the tip does not go on to the document, so it does not close the window as well; N4-01); the picture takes its svg out of the order of Tab (E5: an svg that listens to focusin is a stop of Tab, so the first stop was the picture, not the first branch; Q-3 of N4); on the zoomed compact picture the second Escape gives the focus to the node of the branch before it gives the whole map back, then drops the pending tip and hides the tip (E6: the focus on the node after the zoom-out made the picture zoom in again and show the tip of the branch; Q-4 of N4); the lit path follows data-up through every level below a small leaf; with no data-up it is the old rule (E7: a node below a small leaf names its parent in data-up, so the thread of every node on the way to the leaf lights; Q-6 of N4); both scripts: a second run, or a call of the starter each leaves on window.crewloadMap with the element that holds a swapped map, starts only the maps and windows not started yet (a property of the element marks them) and puts no second listener on the document or the window; the listeners of the picture on the document and the window are put once and serve the maps still in the document; the focus a swap took from a node of the picture comes back to the node with the same data-node-id in the picture of the same kind (wide or compact), unless the focus went elsewhere or the node is gone (E8: the page redraws the map when the data change; D9 of N3); the tip splits data-tip at `|` first, then decodes `%25` and `%7C` of each part once, so a part that holds `|` shows whole (E9: Q-5 of N3)',
  left: 'window: 389-394 the theme (reading, the links that keep it, the switch); 406-413 the drawer, the elements that open and close it, the switch, the copy button, the quiet switch; 417 the drawer the address names',
} as const;

// The window of a branch: the pointer and the focus on a branch show its window for a moment, Enter and the click pin it, a click elsewhere or
// the Escape key closes it. A window the markup drew open (`options.open`) is the pinned one from the start.
export const WINDOW_JS = `(function(){
var D=document;
var N=window.crewloadMap=window.crewloadMap||{};if(N.window){N.window(D);return;}
var pinned=null,tm=null;
function pops(){return D.querySelectorAll('.cl-pop');}
function show(id,pin){pops().forEach(function(p){if(p.getAttribute('data-pop')!==id&&p!==pinned)p.hidden=true;});var p=D.querySelector('.cl-pop[data-pop="'+id+'"]');if(!p)return;if(pin&&pinned&&pinned!==p)pinned.hidden=true;p.hidden=false;if(pin)pinned=p;}
function hide(force){pops().forEach(function(p){if(force||p!==pinned)p.hidden=true;});if(force)pinned=null;}
function start(root){var open=null;
root.querySelectorAll('[data-branch]').forEach(function(g){if(g._clWin)return;g._clWin=1;var id=g.getAttribute('data-branch');
 g.addEventListener('mouseenter',function(){clearTimeout(tm);show(id);});
 g.addEventListener('mouseleave',function(){tm=setTimeout(function(){hide();},400);});
 g.addEventListener('focus',function(){show(id);});
 g.addEventListener('click',function(e){e.stopPropagation();show(id,true);});
 g.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();show(id,true);}});});
root.querySelectorAll('.cl-pop').forEach(function(p){if(p._clWin)return;p._clWin=1;if(!open&&!p.hidden)open=p;p.addEventListener('mouseenter',function(){clearTimeout(tm);});p.addEventListener('mouseleave',function(){tm=setTimeout(function(){hide();},400);});p.addEventListener('click',function(e){e.stopPropagation();});});
if(open)pinned=open;}
D.addEventListener('keydown',function(e){if(e.key==='Escape'){hide(true);}});
D.addEventListener('click',function(){hide(true);});
N.window=start;start(D);
})();`;

// The picture: the tip of a leaf, the lit path, the roving focus between leaves and branches, the zoom on a narrow screen.
export const ART_JS = `(function(){
var D=document,W=window,RM=W.matchMedia?W.matchMedia('(prefers-reduced-motion: reduce)'):{matches:false};
function arr(l){return Array.prototype.slice.call(l);}
function cl(t,s){return t&&t.closest?t.closest(s):null;}
function ctmA(el){var m=el.getScreenCTM();return m?Math.abs(m.a):1;}
function nums(s){return (s||'').split(' ').map(Number);}
function tween(step,done){if(RM.matches){step(1);done&&done();return;}var t0=null;function f(t){if(t0===null)t0=t;var p=Math.min(1,(t-t0)/240),e=1-Math.pow(1-p,3);step(e);if(p<1)requestAnimationFrame(f);else done&&done();}requestAnimationFrame(f);}
var N=W.crewloadMap=W.crewloadMap||{},live=[],held=null;if(N.picture){N.picture(D);return;}
function start(root){arr(root.querySelectorAll('.cl-artmap')).forEach(function(map){if(map._clArt)return;map._clArt=1;
  if(!map.querySelector('[data-cl-branch]'))return;
  var stage=map.querySelector('.cl-stage'),svgs=arr(map.querySelectorAll('svg.cl-art'));
  /* one tip per map, outside the clipped stage; aria-hidden: the leaf's own label carries the same words */
  var tip=D.createElement('div');tip.className='cl-ltip';tip.setAttribute('aria-hidden','true');tip.hidden=true;
  var hd=D.createElement('div');hd.className='hd';var sw=D.createElement('span');var bt=D.createElement('b');hd.appendChild(sw);hd.appendChild(bt);
  var bd=D.createElement('div');tip.appendChild(hd);tip.appendChild(bd);map.appendChild(tip);
  var zb=D.createElement('button');zb.type='button';zb.className='wa-btn wa-btn--neutral-outline wa-btn--sm cl-zoomout';zb.innerHTML='<span class="wa-btn__content">Whole map</span>';zb.style.display='none';stage.appendChild(zb);
  var S={br:null,tipFor:null,hideT:0,brT:0,lfT:0,open:null,opening:false,pend:null,zoom:null,sup:false,xy:null,raised:null};
  function compact(svg){return svg.classList.contains('compact');}
  function svgOf(el){return el.ownerSVGElement||cl(el,'svg');}
  function fill(el){var t=(el.getAttribute('data-tip')||'').split('|').map(function(p){return p.replace(/%(25|7C)/g,function(m){return m==='%25'?'%':'|';});}),s=el.getAttribute('data-sw');sw.className='sw '+(s||'none');bt.textContent=t[0]||'';bd.textContent='';
    for(var i=1;i<t.length;i++){if(!t[i])continue;var sp=D.createElement('span');sp.className=i===1?'l2':'ln';sp.textContent=t[i];bd.appendChild(sp);}}
  function place(a){var m=map.getBoundingClientRect(),r=a.getBoundingClientRect();tip.style.left='0px';tip.style.top='0px';var w=tip.offsetWidth,h=tip.offsetHeight,x=r.right-m.left+10,y=r.top-m.top+r.height/2-h/2;
    if(x+w>m.width-4)x=r.left-m.left-10-w;
    if(x<4){x=Math.max(4,Math.min(m.width-w-4,r.left-m.left+r.width/2-w/2));y=r.bottom-m.top+8;if(y+h>m.height-4)y=r.top-m.top-h-8;}
    y=Math.max(4,Math.min(y,m.height-h-4));tip.style.left=Math.round(x)+'px';tip.style.top=Math.round(y)+'px';}
  function anchorOf(el){return el.querySelector('.lhit')||el.querySelector('.hhit')||el;}
  function showTip(el){clearTimeout(S.hideT);clearTimeout(S.lfT);if(S.opening){S.pend=el;return;}fill(el);tip.hidden=false;place(anchorOf(el));S.tipFor=el;}
  function hideTip(){tip.hidden=true;S.tipFor=null;}
  function clearLight(svg){svg.classList.remove('act-on');arr(svg.querySelectorAll('.act,.on,.hubon')).forEach(function(e){e.classList.remove('act');e.classList.remove('on');e.classList.remove('hubon');});}
  function light(br,lf){var svg=svgOf(br);clearLight(svg);svg.classList.add('act-on');br.classList.add('act');var id=br.getAttribute('data-cl-branch');
    arr(svg.querySelectorAll('[data-b="'+id+'"]')).forEach(function(e){e.classList.add('act');});
    if(!lf){br.classList.add('hubon');return;}
    lf.classList.add('on');var l=lf.getAttribute('data-lf'),p=lf.getAttribute('data-parent'),g=lf.getAttribute('data-g');
    for(var u=[],q=lf,x;q&&(x=q.getAttribute('data-up'));q=br.querySelector('.lf[data-lf="'+x+'"]'))u.push(x);arr(br.querySelectorAll('.twg')).forEach(function(t){var d=t.getAttribute('data-l');if(d===l||(p&&d===p)||u.indexOf(d)>=0)t.classList.add('on');});
    if(g){var f=br.querySelector('.ftw[data-g="'+g+'"]');if(f)f.classList.add('on');}}
  /* hit pads: 12.4 screen px around every leaf of the open cluster (24.8 px circle); the cluster opens far enough that pads never overlap */
  function sizeHits(br,on){var u=ctmA(br);arr(br.querySelectorAll('.lhit,.hhit')).forEach(function(c){if(c._r0==null)c._r0=+c.getAttribute('r');c.setAttribute('r',on?Math.max(c._r0*(c.classList.contains('hhit')?1:0),12.4/u).toFixed(2):c._r0);});}
  function bridge(br,dx,dy){var svg=svgOf(br),b=svg.querySelector('path.bridge');if(!b){b=D.createElementNS('http://www.w3.org/2000/svg','path');b.setAttribute('class','bridge');svg.querySelector('g[aria-hidden]').appendChild(b);}
    if(Math.abs(dx)+Math.abs(dy)<0.5){b.setAttribute('d','');return;}var te=nums(br.getAttribute('data-te'));b.setAttribute('d','M'+te[0]+' '+te[1]+'L'+(+br.getAttribute('data-hx')+dx).toFixed(1)+' '+(+br.getAttribute('data-hy')+dy).toFixed(1));}
  function setK(br,k,dx,dy){var hx=+br.getAttribute('data-hx'),hy=+br.getAttribute('data-hy');if(k===1&&!dx&&!dy){br.removeAttribute('transform');return;}
    br.setAttribute('transform','translate('+(hx*(1-k)+dx).toFixed(2)+' '+(hy*(1-k)+dy).toFixed(2)+') scale('+k.toFixed(4)+')');}
  function raise(br){var par=br.parentNode,after=[],n=br.nextElementSibling;while(n){after.push(n);n=n.nextElementSibling;}after.forEach(function(x){par.insertBefore(x,br);});S.raised={br:br,after:after};}
  function unraise(){if(!S.raised)return;var r=S.raised,par=r.br.parentNode;r.after.forEach(function(x){par.appendChild(x);});S.raised=null;}
  /* wide picture: the cluster opens around its node so neighbouring leaves are >= 24.8 px apart; kept inside the picture, a bridge keeps it on its thread */
  function openBr(br,byPointer){var svg=svgOf(br);if(compact(svg))return;var md=+br.getAttribute('data-md')||1e3,K=Math.max(1,Math.min(2.4,24.8/(md*ctmA(svg))));
    var bb=nums(br.getAttribute('data-bb')),hx=+br.getAttribute('data-hx'),hy=+br.getAttribute('data-hy'),vb=svg.viewBox.baseVal,m=6;
    var s=function(v,c){return c+K*(v-c);},x0=s(bb[0],hx),y0=s(bb[1],hy),x1=s(bb[2],hx),y1=s(bb[3],hy),dx=0,dy=0;
    if(x0<vb.x+m)dx=vb.x+m-x0;else if(x1>vb.x+vb.width-m)dx=vb.x+vb.width-m-x1;
    if(y0<vb.y+m)dy=vb.y+m-y0;else if(y1>vb.y+vb.height-m)dy=vb.y+vb.height-m-y1;
    if(byPointer)raise(br);S.open={br:br,K:K,dx:dx,dy:dy};if(K===1&&!dx&&!dy){sizeHits(br,true);return;}
    S.opening=true;tween(function(p){if(!S.open||S.open.br!==br)return;setK(br,1+(K-1)*p,dx*p,dy*p);bridge(br,dx*p,dy*p);},function(){if(!S.open||S.open.br!==br){S.opening=false;return;}sizeHits(br,true);S.opening=false;
      var el=S.pend;S.pend=null;if(!el&&S.xy){var h=D.elementFromPoint(S.xy[0],S.xy[1]),lf=cl(h,'.lf');if(lf&&br.contains(lf))el=lf;}
      if(el&&S.br===br){light(br,el.classList.contains('lf')?el:null);showTip(el);}});}
  function closeBr(){var o=S.open;S.open=null;S.opening=false;S.pend=null;unraise();if(!o)return;var br=o.br;sizeHits(br,false);
    tween(function(p){if(S.open&&S.open.br===br)return;var q=1-p;setK(br,1+(o.K-1)*q,o.dx*q,o.dy*q);bridge(br,o.dx*q,o.dy*q);},function(){if(!(S.open&&S.open.br===br)){setK(br,1,0,0);bridge(br,0,0);}});}
  /* compact picture: zoom the viewBox onto the cluster */
  function zoom(svg,br){var vb=svg.viewBox.baseVal;if(!svg._v0)svg._v0=[vb.x,vb.y,vb.width,vb.height];var v0=svg._v0,to=v0,a=v0[2]/v0[3];
    /* zoom to the scale where neighbouring leaves are >= 25.2 px apart (at least: the cluster fits); the height may grow (no sideways scroll) */
    if(br){var bc=nums(br.getAttribute('data-bc')),md=+br.getAttribute('data-md')||1e3,S0=svg.getBoundingClientRect().width||1,cx=(bc[0]+bc[2])/2,cy=(bc[1]+bc[3])/2;
      var fitW=Math.max(bc[2]-bc[0]+60,(bc[3]-bc[1]+60)*a,v0[2]/5),ppu=Math.max(25.2/md,S0/fitW),mg=16/ppu,w=S0/ppu,wC=bc[2]-bc[0]+2*mg;
      if(wC>w)w=wC;var h=Math.max(bc[3]-bc[1]+2*mg,w/a);to=[cx-w/2,cy-h/2,w,h];}
    var fr=[vb.x,vb.y,vb.width,vb.height];if(S.zoom&&S.zoom!==br)sizeHits(S.zoom,false);S.zoom=br;svg.classList.toggle('zoomed',!!br);zb.style.display=br?'':'none';
    S.opening=true;tween(function(p){svg.setAttribute('viewBox',fr.map(function(n,i){return (n+(to[i]-n)*p).toFixed(1);}).join(' '));},function(){S.opening=false;if(br){sizeHits(br,true);var el=S.pend;S.pend=null;if(el)showTip(el);}});}
  function closeAll(){clearTimeout(S.brT);clearTimeout(S.lfT);hideTip();if(S.br){clearLight(svgOf(S.br));closeBr();S.br=null;}}
  function sched(){clearTimeout(S.hideT);S.hideT=setTimeout(closeAll,260);}
  function enter(br,byPointer){if(S.br===br)return;var svg=svgOf(br);clearTimeout(S.hideT);if(S.br)clearLight(svgOf(S.br));closeBr();hideTip();S.br=br;light(br,null);if(!compact(svg))openBr(br,byPointer);}
  function items(br){return [br.querySelector('.hubb')].concat(arr(br.querySelectorAll('.lf')));}
  function rove(br,cur){items(br).forEach(function(e){e.setAttribute('tabindex',e===cur?'0':'-1');});}
  function activate(br,lf){if(lf&&lf.hasAttribute('data-parent')){var c=br.querySelector('.lf[data-card="'+lf.getAttribute('data-parent')+'"]');if(c)c.dispatchEvent(new MouseEvent('click',{bubbles:true}));return;}
    var px=map.querySelector('.cl-proxy[data-branch="'+br.getAttribute('data-cl-branch')+'"]');if(px){hideTip();px.click();}}
  tip.addEventListener('pointerenter',function(){clearTimeout(S.hideT);clearTimeout(S.lfT);});
  tip.addEventListener('pointerleave',function(e){if(e.pointerType!=='touch')sched();});
  zb.addEventListener('click',function(e){e.stopPropagation();var svg=map.querySelector('svg.cl-art.compact');closeAll();zoom(svg,null);});
  svgs.forEach(function(svg){svg.setAttribute('tabindex','-1');
    svg.addEventListener('pointermove',function(e){S.xy=[e.clientX,e.clientY];});
    svg.addEventListener('pointerover',function(e){if(e.pointerType==='touch')return;var br=cl(e.target,'[data-cl-branch]');if(!br){sched();return;}
      clearTimeout(S.hideT);enter(br,true);var lf=cl(e.target,'.lf');
      if(lf){clearTimeout(S.brT);clearTimeout(S.lfT);if(!S.opening){light(br,lf);showTip(lf);}}
      else{if(S.tipFor&&S.tipFor.classList.contains('lf')){S.lfT=setTimeout(function(){if(S.tipFor&&S.tipFor.classList.contains('lf')){hideTip();light(br,null);}},180);}
        clearTimeout(S.brT);S.brT=setTimeout(function(){if(S.br===br&&!(S.tipFor&&S.tipFor.classList.contains('lf')))showTip(br);},420);}});
    svg.addEventListener('pointerout',function(e){if(e.pointerType==='touch')return;var to=e.relatedTarget;if(to&&((svg.contains(to)&&cl(to,'[data-cl-branch]'))||tip.contains(to)))return;sched();});
    svg.addEventListener('focusin',function(e){var t=e.target,br=cl(t,'[data-cl-branch]');if(!br)return;clearTimeout(S.hideT);var lf=cl(t,'.lf');
      if(compact(svg)&&S.zoom!==br){S.br=br;light(br,lf);S.pend=lf||br;zoom(svg,br);rove(br,lf||br.querySelector('.hubb'));return;}
      enter(br,false);rove(br,lf||br.querySelector('.hubb'));light(br,lf);showTip(lf||br);});
    svg.addEventListener('focusout',function(e){var to=e.relatedTarget;if(to&&svg.contains(to)&&cl(to,'[data-cl-branch]'))return;if(to&&tip.contains(to))return;closeAll();if(compact(svg)&&S.zoom&&!(to&&map.contains(to)))zoom(svg,null);});
    svg.addEventListener('keydown',function(e){var t=e.target,br=cl(t,'[data-cl-branch]');if(!br)return;var k=e.key;
      if(k==='ArrowRight'||k==='ArrowDown'||k==='ArrowLeft'||k==='ArrowUp'||k==='Home'||k==='End'){var it=items(br),i=it.indexOf(cl(t,'.lf')||cl(t,'.hubb'));
        var n=k==='Home'?0:k==='End'?it.length-1:(k==='ArrowRight'||k==='ArrowDown')?Math.min(it.length-1,i+1):Math.max(0,i-1);e.preventDefault();rove(br,it[n]);it[n].focus();return;}
      if(k==='Enter'||k===' '){var lf=cl(t,'.lf');if(lf&&lf.hasAttribute('data-card'))return;e.preventDefault();activate(br,lf);return;}
      if(k==='Escape'){if(!tip.hidden){e.stopPropagation();hideTip();return;}if(compact(svg)&&S.zoom){var h=br.querySelector('.hubb');rove(br,h);h.focus();zoom(svg,null);S.pend=null;hideTip();}}});
    /* touch and pen: first tap shows the tip (and opens the cluster), a second tap on the same leaf or node activates it */
    svg.addEventListener('pointerdown',function(e){S.sup=false;if(e.pointerType==='mouse')return;var br=cl(e.target,'[data-cl-branch]');if(!br)return;
      if(compact(svg)&&S.zoom!==br)return;var lf=cl(e.target,'.lf'),el=lf||br;if(S.tipFor===el)return;
      S.sup=true;if(S.br!==br)enter(br,true);light(br,lf);showTip(el);},true);
    svg.addEventListener('click',function(e){if(S.sup){S.sup=false;e.stopPropagation();e.preventDefault();}},true);
    svg.addEventListener('click',function(e){var br=cl(e.target,'[data-cl-branch]');
      if(compact(svg)){if(!br){if(S.zoom){closeAll();zoom(svg,null);}return;}if(S.zoom!==br){e.stopPropagation();closeAll();S.br=br;light(br,null);S.pend=br;zoom(svg,br);return;}}
      if(!br)return;var lf=cl(e.target,'.lf');if(lf&&lf.hasAttribute('data-card'))return;e.stopPropagation();activate(br,lf);});
  });
  /* the listeners of the document and the window are put once, below; each map hands them what it does on the press, the key and the resize */
  live.push({map:map,down:function(e){if(!map.contains(e.target)){closeAll();var c=map.querySelector('svg.cl-art.compact');if(S.zoom&&c)zoom(c,null);}},
    key:function(e){if(e.key==='Escape'&&!tip.hidden&&!map.contains(D.activeElement))hideTip();},
    size:function(){closeAll();var c=map.querySelector('svg.cl-art.compact');if(S.zoom&&c){S.zoom=null;c.classList.remove('zoomed');zb.style.display='none';if(c._v0)c.setAttribute('viewBox',c._v0.join(' '));}}});
});
  /* the focus a swap of the map took from a node comes back to the node of the same id in the picture of the same kind; the focus or a press that
     leaves the maps forgets the node (the listeners of focusin and pointerdown below) */
  var h=held;if(!h||h.el.isConnected)return;held=null;
  arr(D.querySelectorAll('svg.cl-art')).some(function(svg){if(svg.classList.contains('compact')!==h.c)return false;
    var n=arr(svg.querySelectorAll('[data-node-id]')).filter(function(e){return e.getAttribute('data-node-id')===h.id;})[0],f=n&&(n.classList.contains('lf')?n:n.querySelector('.hubb'));
    if(f)f.focus();return !!f;});}
function each(k,e){live=live.filter(function(r){return r.map.isConnected;});live.forEach(function(r){r[k](e);});}
D.addEventListener('pointerdown',function(e){if(!cl(e.target,'.cl-artmap'))held=null;each('down',e);},true);
D.addEventListener('keydown',function(e){each('key',e);});
D.addEventListener('focusin',function(e){var t=e.target,n=cl(t,'.cl-artmap [data-node-id]');held=n?{el:t,id:n.getAttribute('data-node-id'),c:!!cl(t,'svg.compact')}:null;});
W.addEventListener('resize',function(){each('size');});
N.picture=start;start(D);
})();`;
