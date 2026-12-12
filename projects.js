// Projects shares the site's clock, canvas, palette and scrambled glyphs.
// A normal script (no imports or fetch) so opening index.html locally also works.
function createProjects({ cv, ctx, MONO, NAV_SCALE, T_GOLD, T_GREEN, col, glyph, garbChar,
                          hash01, clamp, ease, art }) {
  const repo = 'https://github.com/ibcyc/';
  const two = n => String(n).padStart(2,'0');
  const media = 'assets/projects/';
  const youtube = (videoId,cover,name,title,tag,description,art='night') => ({
    group:'Arts', videoId, name, title, tag, description, art,
    href:'https://www.youtube.com/watch?v='+videoId, images:['arts/'+cover+'.jpg']
  });
  const poolCredits = {
    tutorial:['游泳池場景製作全流程','https://b23.tv/8vfem1Z'],
    license:['Creative Commons Attribution 4.0','https://creativecommons.org/licenses/by/4.0/'],
    models:[
      ['Cyan Axolotl Minecraft','PaulaHumanesDonoso','https://skfb.ly/ootHG'],
      ['Crocodile - minecraft','!RadHer','https://skfb.ly/6YDvy'],
      ['Minecraft fox lamp','ellatamminen','https://skfb.ly/oT7xS'],
      ['Minecraft Redstone Lamp','Mareon','https://skfb.ly/6n7Bo']
    ]
  };
  // Image names are relative to assets/projects/. The first image is the cover.
  const works = [
    { name:'CharacterDesktop', group:'Builds', art:'cat', href:repo+'CharacterDesktop',
      description:'Turn any picture into a desktop pet you can drag around and poke.' },
    { name:'Dynamic Island Peek', group:'Builds', art:'island', href:repo+'dynamic-island-peek',
      description:'Keep a favorite photo in the Dynamic Island with an iOS Live Activity.' },
    { name:'Chamber', group:'Builds', art:'chamber', href:repo+'chamber',
      description:'A Unity sandbox where moving the furniture changes how a character behaves.' },

    { name:'Bloom Room', title:'Bloom Home', group:'Events', art:'room',
      href:'https://devpost.com/software/roombloom-45ioes', tag:'StormHacks 2026',
      images:[9,10,11,3,4,5,6,7,8,12,13,1,2].map(i=>'events/bloom-home/'+two(i)+'.jpg'),
      description:'Roommates earn furniture for a shared 3D home by finishing chores.' },
    { name:'PancreAI', group:'Events', art:'research',
      href:'https://devpost.com/software/pancreai', tag:'Fall Hacks 2026',
      images:['events/pancreai/01.jpg','events/pancreai/02.jpg'],
      description:'A prototype for patients and clinicians to follow pancreatic cancer research.' },
    { name:'Oh My Graph', group:'Events', art:'graph',
      href:'https://ibcyc.itch.io/oh-my-graph', tag:'SFU Summer Summit 2026',
      images:[1,4,5,2,3].map(i=>'events/oh-my-graph/'+two(i)+'.png'),
      description:'Plot points and dodge obstacles to pass a math test in this Unity game.' },

    youtube('88EY1HeXJFA','project-haven/short-film','Haven · Short Film','Project Haven – The Night Routine',
      'Minecraft Short Film','An evening in Greenfield, told through a nightly routine.','havenWindow'),
    youtube('9HJLW9TElLM','project-haven/timelapse','Haven · Timelapse','Project Haven – The Night Routine',
      'Minecraft Cinematic Timelapse','The build behind the short film, block by block.','havenBuild'),
    youtube('Put7lOcQJlM','ikinuki/part-1','Ikinuki · Part 1','Ikinuki – Part 1',
      'Minecraft Building Timelapse','A small inn, a gentle corner of the world.'),
    youtube('FK41nUk7NS0','ikinuki/part-2','Ikinuki · Part 2','Ikinuki – Part 2',
      'Minecraft Building Timelapse','The little details make the place.'),
    // YouTube plays this film on the deployed site but rejects loopback previews.
    { ...youtube('5_BCfAecitM','snowridge-mansion/cover','Snowridge Mansion','Snowridge Mansion',
      'Minecraft Showcase','A nighttime tour of the mansion and its furnished rooms.'),
      external:['localhost','127.0.0.1','[::1]'].includes(location.hostname) },
    youtube('qqtqjeRUORM','mentanico/cover','Mentanico','Mentanico',
      'Minecraft Showcase','A closer look at the waterside buildings of Mentanico.'),
    youtube('C2_VapZrCgc','fido-ads/cover','Fido Ads','Fido Ads',
      'Stop Motion','A handmade phone comes to life, inspired by Fido commercials.'),
    youtube('dxG5JwGIcPU','the-last-city/cover','The Last City','The Last City',
      'Miniature Showcase','A look inside the miniature world of the ROKR Parallel World MR01S.'),
    { name:'Pool', group:'Arts', art:'bridge', tag:'Blender · 3D Render',
      images:['arts/pool/close.png','arts/pool/far.png'], credits:poolCredits,
      description:'Two views of a tiled indoor pool shared by a few blocky visitors.' },

    { name:'wbg1.com', title:'W&B Group', group:'Web', art:'light', website:true,
      href:'https://wbg1.com/', images:['web/wbg-group/home.png'] }
  ];

  // Each category has its own wheel, counter and set of accessible buttons.
  const filters = ['Builds','Events','Arts','Web'].filter(name=>works.some(w=>w.group===name));
  const groups = filters.map(name=>works.filter(w=>w.group===name));
  let items = groups[0];
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const clock = () => performance.now()/1000;
  const mod = (a,b) => ((a%b)+b)%b;
  const wrap = (n,len) => mod(n+len/2,len)-len/2;
  let group = 0, index = 0, offset = 0;
  let categoryTransition = true;
  let exitAt = -1, active = false, started = 0, changed = 0, last = 0;
  let slideFrom = 0, slideAt = -1, slideDuration = .18;
  // Time-stamped cells along the trailing edge, in tab coordinates.
  const trailDensity = 12, trailLife = .24;
  const trail = new Float64Array(filters.length*trailDensity).fill(-1);
  let lastSlide = 0, lastSample = 0;
  let geometry, stamp = '', hovered = null, focused = null;
  let scroll = 0, wheelTime = 0, stepTime = 0, finger = null, swiped = false;
  let current = [], previous = [], still = null;
  const cache = new Map();
  const ui = document.createElement('div');
  ui.setAttribute('role','region');
  ui.setAttribute('aria-label','Projects');
  ui.style.cssText = 'position:absolute;inset:0;pointer-events:none;touch-action:pinch-zoom';
  ui.hidden = true;
  cv.after(ui);

  // Transparent semantic targets keep native link actions (including open in new tab)
  // while the original canvas draws all lettering and hover effects.
  function target(tag, label, action) {
    const el = document.createElement(tag);
    el.setAttribute('aria-label',label);
    el.style.cssText = 'position:absolute;background:none;border:0;padding:0;pointer-events:auto;cursor:pointer;outline:none;touch-action:pinch-zoom';
    if (action) el.addEventListener('click', action);
    el.addEventListener('pointerenter', e => {
      if (e.pointerType === 'touch') return;
      hovered = el;
      const box = el.getBoundingClientRect();
      el.origin = (e.clientX-box.left)/box.width;
    });
    el.addEventListener('pointerleave', () => { if (hovered === el) hovered = null; });
    el.addEventListener('focus', () => { if (el.matches(':focus-visible')) focused = el; });
    el.addEventListener('blur', () => { if (focused === el) focused = null; });
    ui.appendChild(el);
    return el;
  }
  const tabs = filters.map((name,i) => target('button',name,()=>filter(i)));
  const rowSets = groups.map((list,k)=>list.map((work,i)=>{
    const el=target('button',work.name,()=>{
      if (k===group) select(wrap(i-index,list.length));
    });
    el.hidden=true;
    return el;
  }));
  let rows=rowSets[0];
  const up = target('button','Previous project',()=>select(-1));
  const down = target('button','Next project',()=>select(1));
  const link = target('a','Open project');
  link.rel = 'noopener noreferrer';
  link.target = '_blank';
  const status = document.createElement('span');
  status.className = 'sr';
  status.setAttribute('aria-live','polite');
  ui.appendChild(status);

  // YouTube needs an HTTP referrer. Keep a native link for local files and modified clicks.
  const canEmbed = ['https:','http:'].includes(location.protocol);
  const posters = new Map();
  let poster = null, oldPoster = null, player = null;
  let slide=0, paused=false, nextAt=0, slideChanged=-1;
  function posterFor(file) {
    if (!file) return null;
    if (!posters.has(file)) {
      const image = new Image();
      image.src = media+file;
      posters.set(file,image);
    }
    return posters.get(file);
  }

  // Only Pool has credits today. Keep the dialog separate from the canvas
  // so long credits can scroll and each source is a native, focusable link.
  const credits=document.createElement('dialog');
  credits.setAttribute('aria-labelledby','project-credits-title');
  credits.style.cssText='box-sizing:border-box;width:min(92vw,540px);max-height:84dvh;overscroll-behavior:contain;background:#191919;color:#ddd;border:1px solid #555;padding:clamp(16px,4vw,32px);font:15px/1.6 var(--mono)';
  document.body.appendChild(credits);
  const style=document.createElement('style');
  style.textContent=`
    dialog[aria-labelledby="project-credits-title"]::backdrop{background:rgba(0,0,0,.76)}
    .project-control{font-family:var(--mono);color:#ccc;white-space:nowrap}
    .project-control:not([hidden]){display:grid;place-items:center;line-height:1}
    .project-control svg{width:1em;height:1em;display:block;pointer-events:none}
    .project-control:hover,.project-control:focus-visible{color:#f0be54}
    .project-control:focus-visible{outline:1px solid #f0be54!important}
  `;
  ui.appendChild(style);
  function openCredits() {
    const work=items[index], info=work.credits;
    if (!info) return;
    const add=(tag,text,parent=credits)=>{
      const el=document.createElement(tag);
      el.textContent=text;
      parent.appendChild(el);
      return el;
    };
    const source=([label,url],parent)=>{
      const a=add('a',label,parent);
      a.href=url; a.target='_blank'; a.rel='noopener noreferrer';
      a.style.cssText='color:#eee;text-underline-offset:4px;text-decoration-color:#98783c';
    };
    credits.replaceChildren();
    const close=add('button','[ × ]');
    close.setAttribute('aria-label','Close credits');
    close.style.cssText='float:right;background:none;border:0;color:#f0be54;font:inherit;cursor:pointer;padding:4px';
    close.onclick=()=>credits.close();
    const title=add('h2',work.name+' · Credits');
    title.id='project-credits-title';
    title.style.cssText='font-size:1.2em;margin:0';
    add('div','Tutorial · 教程').style.cssText='margin:20px 0 6px;color:#f0be54';
    source(info.tutorial);
    add('div','Models · 其他模型素材').style.cssText='margin:20px 0 6px;color:#f0be54';
    for (const [name,author,url] of info.models) {
      const line=add('p','');
      line.style.margin='10px 0';
      source([name,url],line);
      add('span',' by '+author,line).style.color='#bbb';
    }
    const license=add('p','All four models are licensed under ');
    source(info.license,license);
    credits.showModal();
  }
  credits.addEventListener('click',e=>{
    const r=credits.getBoundingClientRect();
    if(e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom) credits.close();
  });
  credits.addEventListener('close',()=>{ nextAt=clock()+3; });

  function control(label,text,action) {
    const button=target('button',label,action);
    button.className='project-control';
    button.textContent=text;
    button.hidden=true;
    return button;
  }
  const creditButton=control('Show credits','Credits',openCredits);
  // Give transport icons a common optical center independent of font baselines.
  function iconControl(label,action,path) {
    const button=control(label,'',action);
    button.innerHTML='<svg aria-hidden="true" viewBox="0 0 16 16" fill="currentColor"><path/></svg>';
    button.querySelector('path').setAttribute('d',path);
    return button;
  }
  const back=iconControl('Previous image',()=>changeSlide(-1,true),'M9.5 2 11 3.5 6.5 8 11 12.5 9.5 14 3.5 8Z');
  const forward=iconControl('Next image',()=>changeSlide(1,true),'M6.5 2 5 3.5 9.5 8 5 12.5 6.5 14 12.5 8Z');
  const pausePath='M3.5 2.5h3v11h-3Z M9.5 2.5h3v11h-3Z';
  const playPath='M4 2 14 8 4 14Z';
  const pause=iconControl('Pause slideshow',()=>{
    paused=!paused; nextAt=clock()+3; updateSlide();
  },pausePath);
  const count=document.createElement('span');
  count.style.cssText='position:absolute;color:#bbb;font-family:var(--mono);text-align:center;white-space:nowrap';
  count.hidden=true;
  ui.appendChild(count);
  function positionControls(g) {
    const {width,rx,ry,em,compact,by}=g;
    const left=rx-width/2, right=rx+width/2;
    const size=Math.max(10,Math.min(16,em*.8,width/27));
    const y=compact ? by : ry-Math.max(17,em*1.25);
    const unit=compact ? Math.max(14,Math.min((width/2-em*4.8-2)/4,em*1.75)) : size*2.15;
    const h=Math.min(2*(ry-y)-2,Math.max(30,size*2.3));
    for (const el of [creditButton,back,forward,pause,count]) {
      el.style.fontSize=(el===count || el===creditButton ? size : Math.max(13,size*1.1))+'px';
    }
    place(pause,compact ? left+unit*.5 : right-unit*4.8,y,unit,h);
    place(creditButton,left+(compact ? unit*2.28 : size*2.5),y,compact ? unit*2.55 : size*5,h);
    place(back,right-unit*3.5,y,unit,h);
    place(forward,right-unit*.5,y,unit,h);
    place(count,right-unit*2,y,unit*2,h);
    count.style.lineHeight=h+'px';
  }
  function updateSlide() {
    const work=items[index], files=work.images;
    const gallery=files?.length>1;
    creditButton.hidden=!work.credits;
    back.hidden=forward.hidden=count.hidden=pause.hidden=!gallery;
    poster=posterFor(files?.[slide]);
    if (!gallery) return;
    count.textContent=(slide+1)+'/'+files.length;
    pause.querySelector('path').setAttribute('d',paused ? playPath : pausePath);
    pause.setAttribute('aria-label',paused ? 'Resume slideshow' : 'Pause slideshow');
    if (!work.href) {
      link.href=media+files[slide];
      link.setAttribute('aria-label','Open '+work.name+' image '+(slide+1)+' in a new tab');
    }
    posterFor(files[(slide+1)%files.length]);
  }
  function changeSlide(delta,manual=false) {
    const files=items[index].images;
    if (!(files?.length>1)) return;
    if (manual) paused=true;
    oldPoster=poster;
    slide=mod(slide+delta,files.length);
    slideChanged=clock();
    nextAt=slideChanged+3;
    updateSlide();
  }
  motion.addEventListener('change',()=>{
    if (motion.matches && active) { paused=true; updateSlide(); }
  });


  function stopEmbed() {
    if (!player) return;
    player.remove();
    player=null;
    link.hidden=false;
    stamp='';
  }
  function closeEmbed() {
    stopEmbed();
    link.focus({preventScroll:true});
  }
  function positionEmbed(g) {
    const {rx,ry,width,height,compact,by,em}=g;
    place(player,rx,ry+height/2,width,height);
    if (items[index].website) {
      // Render the desktop layout at a stable virtual size, then fit the whole viewport.
      const frame=player.querySelector('iframe');
      frame.style.transform='scale('+(width/1440)+')';
    }
    const bar=player.firstElementChild;
    bar.style.bottom=(height+(compact ? ry-by : Math.max(17,em*1.25)))+'px';
    bar.style.fontSize=Math.max(11,Math.min(16,em*.82,width/26))+'px';
  }
  link.addEventListener('click',e=>{
    const work=items[index];
    if (!active || !(work.website || (canEmbed && work.videoId && !work.external)) || player ||
        e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button>0) return;
    e.preventDefault();
    player=document.createElement('div');
    player.style.cssText='position:absolute;pointer-events:auto;background:#000';
    const bar=document.createElement('div');
    bar.style.cssText='position:absolute;left:0;right:0;transform:translateY(50%);display:flex;justify-content:space-between;align-items:center;font-family:var(--mono);pointer-events:none';
    const external=document.createElement('a');
    external.href=work.href;
    external.target='_blank';
    external.rel='noopener noreferrer';
    external.textContent=work.website ? work.name+' ↗' : 'YouTube ↗';
    external.style.cssText='pointer-events:auto;color:#ddd;text-decoration:none;padding:8px 0';
    const close=document.createElement('button');
    close.type='button';
    close.textContent='[ × ]';
    close.setAttribute('aria-label',work.website ? 'Close website' : 'Close video');
    close.style.cssText='pointer-events:auto;font:inherit;color:#f0be54;background:none;border:0;padding:8px 0 8px 8px;cursor:pointer';
    close.addEventListener('click',closeEmbed);
    bar.append(external,close);
    const frame=document.createElement('iframe');
    frame.title=[work.title||work.name,work.tag].filter(Boolean).join(' · ');
    frame.style.cssText='width:100%;height:100%;display:block;border:0';
    frame.referrerPolicy='strict-origin-when-cross-origin';
    player.appendChild(bar);
    if (work.website) {
      const viewport=document.createElement('div');
      viewport.style.cssText='position:absolute;inset:0;overflow:hidden';
      frame.style.cssText+=';width:1440px;height:810px;transform-origin:top left';
      frame.sandbox='allow-scripts allow-same-origin';
      frame.src=work.href;
      viewport.appendChild(frame);
      player.appendChild(viewport);
    } else {
      frame.allow='autoplay; encrypted-media; picture-in-picture; fullscreen; web-share';
      frame.allowFullscreen=true;
      frame.src='https://www.youtube-nocookie.com/embed/'+work.videoId+'?autoplay=1&playsinline=1&rel=0';
      player.appendChild(frame);
    }
    link.hidden=true;
    positionEmbed(geometry);
    ui.appendChild(player);
    stamp='';
    if (!e.detail) close.focus({preventScroll:true});
  });
  window.addEventListener('pagehide',stopEmbed);
  function updateLink() {
    stopEmbed();
    const w = items[index];
    oldPoster=poster;
    slide=0; slideChanged=-1; paused=motion.matches; nextAt=clock()+3;
    const label=[w.title||w.name,w.tag].filter(Boolean).join(' · ');
    link.href=w.href || media+w.images[0];
    const action=w.videoId && canEmbed && !w.external ? 'Play '+label : w.website ? 'Preview '+label : 'Open '+label+' in a new tab';
    link.setAttribute('aria-label',action);
    updateSlide();
    status.textContent = [label,w.description].filter(Boolean).join(' · ');
    tabs.forEach((tab,i)=>tab.setAttribute('aria-pressed',String(i===group)));
    rows.forEach((row,i)=>row.setAttribute('aria-pressed',String(i===index)));
    up.hidden = down.hidden = items.length===1;
  }
  // The slider position is measured in tabs, even during a resize or a rapid reversal.
  function slidePosition(now) {
    const t=motion.matches ? 1 : ease(clamp((now-slideAt)/slideDuration,0,1));
    return slideFrom+(group-slideFrom)*t;
  }
  function refresh(now, categoryChanged=false) {
    categoryTransition=categoryChanged;
    // A wheel step must not start (or replay) the preview hover burst.
    if (!categoryChanged) {
      cornerAt=-10;
      cornerHot=lit(link);
    }
    changed=now;
    previous=current;
    current=[];
    updateLink();
  }
  function select(delta) {
    if (!delta || items.length<2) return;
    const before=index;
    index=mod(index+delta,items.length);
    if (items.length===2) delta=index-before;
    offset=motion.matches ? 0 : clamp(offset+delta,-3,3);
    refresh(clock());
  }
  // Deposit every crossed cell, including those skipped by a slow frame.
  function traceSlide(at,now) {
    if (motion.matches) trail.fill(-1);
    else if (lastSlide!==at) {
      const edge=at>lastSlide ? 0 : 1;
      const start=lastSlide+edge, end=at+edge;
      const until=Math.min(now,slideAt+slideDuration);
      for (let k=0;k<trail.length;k++) {
        const part=((k+.5)/trailDensity-start)/(end-start);
        if (part>0 && part<=1) trail[k]=lastSample+(until-lastSample)*part;
      }
    }
    lastSlide=at;
    lastSample=now;
  }
  function filter(to) {
    scroll=0;
    if (to===group) return;
    const now=clock();
    slideFrom=slidePosition(now);
    traceSlide(slideFrom,now);
    slideAt=now;
    slideDuration=.145+.033*Math.abs(to-slideFrom);
    rows.forEach(row=>{ row.hidden=true; sweeps.delete(row); });
    group=to;
    items=groups[group];
    rows=rowSets[group];
    index=offset=0;
    refresh(now,true);
  }
  window.addEventListener('wheel',e=>{
    if (!active || credits.open || e.ctrlKey || e.metaKey || Math.abs(e.deltaX)>Math.abs(e.deltaY)) return;
    e.preventDefault();
    const now = clock();
    const dy = e.deltaY * (e.deltaMode===1 ? 18 : e.deltaMode===2 ? 400 : 1);
    if (now-wheelTime>.15 || dy*scroll<0) scroll=0;
    wheelTime=now;
    scroll+=dy;
    if (Math.abs(scroll)>=38 && now-stepTime>.115) {
      select(Math.sign(scroll)); stepTime=now; scroll=0;
    }
  },{passive:false});
  function focusSelection() {
    link.focus({preventScroll:true});
  }
  window.addEventListener('keydown',e=>{
    if (!active || credits.open || e.ctrlKey || e.altKey || e.metaKey) return;
    const key=e.key;
    if (key==='Escape' && player) closeEmbed();
    else if (key==='ArrowDown' || key==='ArrowUp') {
      select(key==='ArrowDown' ? 1 : -1);
      if (ui.contains(document.activeElement)) focusSelection();
    }
    else if (key==='ArrowLeft' || key==='ArrowRight') {
      filter(mod(group+(key==='ArrowLeft'?-1:1),filters.length));
      if (ui.contains(document.activeElement)) focusSelection();
    } else if (key==='Enter' && !player && !ui.contains(document.activeElement)) link.click();
    else return;
    e.preventDefault();
  });
  // A gesture through any part of the archive rolls the list. A tap stays a click.
  window.addEventListener('pointerdown',e=>{
    swiped=false;
    if (!active || credits.open || !geometry || !e.isPrimary || e.pointerType!=='touch') return;
    const y=e.clientY-cv.getBoundingClientRect().top;
    if (y>geometry.top && y<geometry.bottom) finger={id:e.pointerId, y};
  },true);
  window.addEventListener('pointermove',e=>{
    if (!active || credits.open || !finger || finger.id!==e.pointerId) return;
    const y=e.clientY-cv.getBoundingClientRect().top;
    const d=finger.y-y;
    if (Math.abs(d)>Math.max(30,geometry.step*.86)) {
      select(Math.sign(d)); finger.y=y; swiped=true;
    }
  },true);
  for (const name of ['pointerup','pointercancel']) window.addEventListener(name,()=>{finger=null;},true);
  window.addEventListener('click',e=>{
    if (active && swiped && e.detail) {
      e.preventDefault(); e.stopImmediatePropagation(); swiped=false;
    }
  },true);

  function place(el,x,y,w,h) {
    const area=[x-w/2,y-h/2,w,h].map(v=>Math.round(v*10)/10);
    if (el.dataset.area===area.join()) return;
    el.dataset.area=area.join();
    const [left,top,width,height]=area;
    Object.assign(el.style,{left:left+'px',top:top+'px',width:width+'px',height:height+'px'});
  }
  function layout(W,H,fs,top,bottom) {
    const compact = H>W*1.12 || (W<550 && H>W*.98);
    const span=bottom-top, middle=(top+bottom)/2;
    const em=Math.min(Math.max(fs*NAV_SCALE,compact?15:13),W/(compact?22:42),span/(compact?31:14));
    const spread=Math.min(W*.88,em*61);
    const wide=Math.min(spread*.541,span*1.15);
    const width=Math.max(player && !items[index].website ? 200 : 0,compact ? Math.min(W*.89,span*.68,em*33) : wide);
    const height=Math.max(player && !items[index].website ? 200 : 0,width*9/16);
    const lx=compact ? W/2 : (W-spread)/2+spread*.195;
    const rx=compact ? W/2 : (W+spread)/2-width/2;
    const step=compact ? Math.min(em*2.38,(span-height-em*9.1)/6.34) : Math.min(em*2.52,span/10.8);
    const block=compact ? height+step*6.34+em*8.85 : 0;
    const ty=compact ? middle-block/2+em : middle-step*4.26;
    const cy=compact ? ty+step*3.3 : middle;
    const by=compact ? cy+step*3.04 : middle+step*4.26;
    const ry=compact ? by+em*1.85 : middle-height/2-em*2.43;
    const titleY=ry+height+em*1.77;
    const columns=width<400 ? 84 : 118, count=columns===84?27:38;
    place(link,rx,ry+height/2,width,height);
    const controlHeight=Math.min(step,2.1*em);
    place(up,lx-em*3.6,by,2.4*em,controlHeight);
    place(down,lx+em*3.6,by,2.4*em,controlHeight);
    const barWidth=Math.min(em*20.2,compact ? W*.89 : spread*.39);
    const tabStep=barWidth/filters.length, barLeft=lx-barWidth/2;
    const centers=filters.map((_,i)=>{
      const x=barLeft+(i+.5)*tabStep;
      place(tabs[i],x,ty,tabStep,2.15*em);
      return x;
    });
    return {compact,top,bottom,em,lx,rx,step,ty,cy,by,ry,titleY,width,height,columns,count,centers,barLeft,barWidth,tabStep,
            listWidth:compact ? W*.94 : spread*.405};
  }

  function label(value,x,y,size,tone,alpha,start=-10,origin=0) {
    const age=motion.matches ? 10 : active ? time-start : time-exitAt;
    ctx.font=size+'px '+MONO;
    ctx.fillStyle=col(tone,alpha);
    if ((active && !categoryTransition) || age>.58) { glyph(value,x,y); return; }
    const dx=ctx.measureText('0').width;
    const cells=Array.from(value);
    let at=x-ctx.measureText(value).width/2;
    for(let j=0;j<cells.length;j++) {
      const t=age-Math.abs(j/cells.length-origin)*.27;
      const loose=t>=0 && (t<.12+hash01(j*31)*.1 || !active);
      ctx.fillStyle=loose ? col(j%7?1:T_GREEN,.82) : col(tone,alpha);
      const advance=cells[j].charCodeAt(0)<128 ? dx : ctx.measureText(cells[j]).width;
      glyph(loose ? garbChar(j*17+871+Math.round(y),time) : cells[j],at+advance/2,y);
      at+=advance;
    }
  }
  const lit = el => hovered===el || focused===el;
  let time=0;
  // A typographic sweep only. Keep the original letters and their advances fixed.
  // A short tail lets the last letters stay bold when the pointer moves on.
  const sweeps=new WeakMap();
  function rowLabel(el,name,x,y,size,alpha,selected) {
    let sweep=sweeps.get(el);
    const over=lit(el);
    if (over && (!sweep || sweep.end!==Infinity)) {
      sweep={start:time,end:Infinity};
      sweeps.set(el,sweep);
    } else if (!over && sweep && sweep.end===Infinity) {
      sweep.end=time;
    }
    if (sweep && (motion.matches ? !over : time-sweep.end>.32)) {
      sweeps.delete(el); sweep=null;
    }
    if (selected && categoryTransition && time-changed<.58 && !motion.matches) {
      label(name,x,y,size,2,alpha,changed);
      return;
    }
    const normal=size+'px '+MONO;
    ctx.font=normal;
    ctx.fillStyle=col(2,alpha);
    if (!sweep) { glyph(name,x,y); return; }
    const chars=Array.from(name);
    let at=x-ctx.measureText(name).width/2;
    const age=Math.min(time,sweep.end)-sweep.start;
    // A softer weight sweep with a quiet interval before it repeats.
    const duration=Math.min(.40,.016*chars.length+.16);
    const phase=age%(duration+.57);
    const tail=1-ease(clamp((time-sweep.end-.065)/.145,0,1));
    for (let k=0;k<chars.length;k++) {
      const ch=chars[k], u=k/Math.max(1,chars.length-1);
      const advance=ctx.measureText(ch).width;
      const t=phase-duration*u;
      const weight=motion.matches ? 1 : ease(clamp(t/.065,0,1)) *
        (1-ease(clamp((t-.17)/.155,0,1)))*tail;
      ctx.fillStyle=col(2,alpha+(1-alpha)*(.18*tail+.52*weight));
      ctx.font=(weight>.45 ? '700 ' : '')+normal;
      glyph(ch,at+advance/2,y);
      ctx.font=normal;
      at+=advance;
    }
  }
  let cornerHot=false, cornerAt=-10;
  function categoryBar(g) {
    const {em,ty,barLeft,barWidth,tabStep,centers}=g;
    const at=slidePosition(time);
    traceSlide(at,time);
    const pos=barLeft+tabStep*at, right=pos+tabStep;
    const h=Math.round(1.78*em), top=Math.round(ty-h/2);
    const dpr=ctx.getTransform().a, hair=Math.max(1,Math.round(dpr))/dpr;
    const size=Math.min(em,tabStep/4.3);
    const moving=!motion.matches && time-slideAt<slideDuration;
    const entering=!motion.matches && time-started<.48;
    ctx.save();
    ctx.font=size+'px '+MONO;
    ctx.fillStyle=col(1,.65);
    ctx.fillRect(barLeft,top,barWidth,hair);
    ctx.fillRect(barLeft,top+h-hair,barWidth,hair);
    ctx.fillStyle=col(T_GOLD,.96);
    ctx.fillRect(pos,top,tabStep,h);
    // Use the same glyphs on both sides of each moving edge. Clipping keeps
    // each letter readable even when the slider covers only half of it.
    const runs=filters.map((name,i)=>{
      const step=ctx.measureText('0').width;
      return Array.from(name,(ch,j)=>{
        const x=centers[i]+(j-(name.length-1)/2)*step;
        const edge=Math.min(Math.abs(x-pos),Math.abs(x-right));
        const sweep=moving && (edge<step*1.24 ||
          (i===group && time-slideAt<slideDuration-.012 && Math.abs(x-pos-tabStep/2)<tabStep*.46));
        const intro=entering && time-started<.13+.24*hash01(i*11+j);
        const slot=Math.floor((x-barLeft)/tabStep*trailDensity);
        const age=time-trail[slot];
        const echo=age>=0 && age<.095 && (x<pos || x>right);
        return {x,ch:sweep||intro||echo ? garbChar(5100+i*29+j,time) : ch,echo};
      });
    });
    const drawNames=inverse=>{
      runs.forEach((run,i)=>{
        const base=inverse ? col(2,0) : col(2,lit(tabs[i]) ? 1 : .72);
        for (const cell of run) {
          ctx.fillStyle=!inverse && cell.echo ? col(T_GOLD,.92) : base;
          ctx.fillText(cell.ch,cell.x,ty);
        }
      });
    };
    ctx.save();
    ctx.beginPath();
    ctx.rect(barLeft,top,barWidth,h);
    ctx.rect(pos,top,tabStep,h);
    ctx.clip('evenodd');
    drawNames(false);
    // Two sparse streams between the rules and the letters. They stay behind
    // the moving block and fade in place, including during a quick reversal.
    ctx.font=Math.max(7,size*.47)+'px '+MONO;
    for (let k=0;k<trail.length;k++) {
      const age=time-trail[k];
      if (age<0 || age>=trailLife) continue;
      const f=age/trailLife, x=barLeft+tabStep*(k+.5)/trailDensity;
      for (const side of [-1,1]) {
        const seed=8713+31*k+side*17;
        if (hash01(seed)<.26+.42*f) continue;
        ctx.fillStyle=col(T_GOLD,(1-f)**1.5*.98);
        ctx.fillText(garbChar(seed,time),x,ty+side*h*.347);
      }
    }
    ctx.restore();
    ctx.beginPath(); ctx.rect(pos,top,tabStep,h); ctx.clip();
    drawNames(true);
    ctx.restore();
  }
  function wheel(g) {
    const {em,lx,cy,by,step,compact,listWidth}=g;
    categoryBar(g);
    const n=items.length, radius=compact?2.75:3.8;
    for(let j=0;j<n;j++) {
      const work=items[j],el=rows[j];
      let d=wrap(j-index+offset,n);
      if(n===2) d=j-index+offset;
      const a=Math.abs(d), near=Math.max(0,1-a);
      const y=cy+d*step;
      const show=a<radius;
      if (el.hidden === show) el.hidden = !show;
      if (!show) continue;
      place(el,lx,y,listWidth,step*.97);
      const selected=j===index;
      const strength=clamp(1-a/radius,0,1);
      const alpha=(.19+.81*strength**1.65)*Math.min(1,(radius-a)*1.7);
      const size=Math.min(em*(.98+near*.34),listWidth/(.61*(work.name.length+4)));
      rowLabel(el,work.name,lx,y,size,alpha,selected);
      if (selected) {
        const extent=size*(work.name.length*.294+.9);
        const expand=motion.matches ? 1 : ease(clamp((time-changed)/.23,0,1));
        for (const sign of [-1,1]) {
          label(sign<0?'[':']',lx+sign*extent*(.85+.15*expand),y,size,T_GOLD,.97,changed);
        }
      }
    }
    if (n>1) {
      label(two(index+1)+' / '+two(n),lx,by,.83*em,1,.78,changed);
      label('↑',lx-em*3.6,by,em,lit(up)?T_GOLD:2,lit(up)?1:.63);
      label('↓',lx+em*3.6,by,em,lit(down)?T_GOLD:2,lit(down)?1:.63);
    }
  }

  function drawAscii(g,work,hot,progress,blend,pulse) {
    const {rx,ry,width,height,em,columns,count}=g;
    const left=rx-width/2, dx=width/columns, dy=height/count;
    if (!current.length) {
      if (!cache.has(work.art)) {
        const grid=Array(columns*count).fill(null);
        for (const cell of art(work.art,columns,count,{gold:T_GOLD,green:T_GREEN},hash01)) {
          grid[cell.i]=cell;
        }
        cache.set(work.art,grid);
      }
      current=cache.get(work.art);
    }
    // Keep the settled art transparent so the original rain still moves through it.
    const steady=active && progress===1 && pulse>=.72;
    const scale=ctx.getTransform().a;
    const x0=Math.round(left*scale)/scale, y0=Math.round(ry*scale)/scale;
    const paint=()=>ctx.drawImage(still.image,x0,y0,still.image.width/scale,still.image.height/scale);
    if (steady && still && still.cells===current && still.hot===hot && still.scale===scale) {
      paint();
    } else {
      let pen=ctx;
      if (steady) {
        const image=document.createElement('canvas');
        image.width=Math.ceil(width*scale);
        image.height=Math.ceil(height*scale);
        pen=image.getContext('2d');
        pen.scale(scale,scale);
        pen.translate(-left,-ry);
        pen.textAlign='center'; pen.textBaseline='middle';
        still={cells:current,hot,scale,image};
      }
      pen.font=(dx*1.76)+'px '+MONO;
      for(let i=0;i<current.length;i++) {
        const cell=current[i], old=previous[i];
        if (!cell && !old) continue;
        const u=(i%columns+.5)/columns, v=(Math.floor(i/columns)+.5)/count;
        if (!categoryTransition && progress<1 && active) {
          // Only real glyphs participate in the short crossfade between works.
          const x=left+width*u, y=ry+height*v;
          const opacity=pen.globalAlpha;
          if (old) {
            pen.globalAlpha=opacity*(1-blend);
            pen.fillStyle=col(old.tone,old.a*(hot?1.14:1));
            pen.fillText(old.ch,x,y);
          }
          if (cell) {
            pen.globalAlpha=opacity*blend;
            pen.fillStyle=col(cell.tone,cell.a*(hot?1.14:1));
            pen.fillText(cell.ch,x,y);
          }
          pen.globalAlpha=opacity;
          continue;
        }
        const phase=progress-.47*u-.15*v-.13*hash01(i*13);
        const live=phase<0 ? old : cell;
        const shine=pulse<.72 && Math.abs(pulse*1.6-Math.abs(u-(link.origin??.5))-.18*v)<.07;
        const decay=!active && (time-exitAt)*4>1-u;
        const garble=(phase>=0 && phase<.22) || shine || decay;
        if (!live && !garble) continue;
        const tone=garble ? (i%8===0?T_GREEN:shine?T_GOLD:1) : live.tone;
        const a=garble ? .63 : live.a;
        pen.fillStyle=col(tone,a*(hot?1.14:1));
        pen.fillText(garble ? garbChar(i+560,time) : live.ch,left+width*u,ry+height*v);
      }
      if (steady) paint();
    }
  }

  function drawPreviewImage(image,g) {
    const scale=Math.min(g.width/image.naturalWidth,g.height/image.naturalHeight);
    const w=image.naturalWidth*scale,h=image.naturalHeight*scale;
    ctx.fillStyle='#101010';
    ctx.fillRect(g.rx-g.width/2,g.ry,g.width,g.height);
    ctx.drawImage(image,g.rx-w/2,g.ry+(g.height-h)/2,w,h);
  }
  function artwork(g,work) {
    const {rx,ry,width,height,em}=g;
    const hot=lit(link);
    if (hot!==cornerHot) { cornerAt=time; cornerHot=hot; }
    const swapping=slideChanged>=0;
    const duration=swapping ? .28 : categoryTransition ? .58 : .16;
    const progress=motion.matches ? 1 : clamp((time-(swapping ? slideChanged : changed))/duration,0,1);
    const blend=ease(progress);
    const pulse=hot && !motion.matches ? time-cornerAt : 10;
    const ready=poster?.complete && poster.naturalWidth>0;
    const fading=oldPoster?.complete && oldPoster.naturalWidth>0 && progress<1;
    // Preserve the category scramble and use a plain crossfade within Arts.
    const scramble=categoryTransition && !swapping && progress<1;
    if (!ready || scramble || (progress<1 && !fading)) drawAscii(g,work,hot,progress,blend,pulse);
    if (ready || fading) {
      ctx.save();
      const opacity=ctx.globalAlpha;
      const reveal=categoryTransition && !swapping ? ease(clamp((progress-.28)/.72,0,1)) : blend;
      if (fading) {
        const fadeOut=scramble ? ease(clamp(progress/.53,0,1)) : blend;
        ctx.globalAlpha=opacity*(ready && !scramble ? 1 : 1-fadeOut);
        drawPreviewImage(oldPoster,g);
      }
      if (ready) {
        ctx.globalAlpha=opacity*reveal;
        drawPreviewImage(poster,g);
      }
      ctx.globalAlpha=opacity*(ready ? reveal : 0);
      const size=Math.max(16,em*1.1);
      ctx.font='bold '+size+'px '+MONO;
      ctx.shadowColor='#000';
      ctx.shadowBlur=5;
      ctx.fillStyle=col(hot?T_GOLD:2,1);
      if (work.videoId) {
        const outside=work.external || !canEmbed;
        ctx.fillText(outside ? 'YouTube ↗' : '[ ▶ ]',rx+width/2-size*(outside ? 3.5 : 2.35),ry+size*1.3);
      }
      if (work.website) ctx.fillText('[ Live ]',rx+width/2-size*3.25,ry+height-size*1.3);
      ctx.restore();
    }
    if (progress===1 && (previous.length || oldPoster)) { previous=[]; oldPoster=null; }
    // Each L breaks briefly into cells, then locks into its new position.
    const swing=motion.matches ? 1 : ease(clamp((time-cornerAt)/.24,0,1));
    const t=hot ? swing : 1-swing;
    ctx.font=Math.max(10,em*.63)+'px '+MONO;
    ctx.lineWidth=Math.max(1,em*.071);
    for(const i of [-1,1]) for(const j of [-1,1]) {
      const x=rx+i*(width/2-t*em*.2), y=ry+height*(1+j)/2-j*t*em*.2;
      const arm=em*(.67+.42*t);
      const k=(i+1)+(j+1)/2;
      const age=motion.matches ? 1 : time-cornerAt-k*.024;
      const burst=age>=0 && age<.28;
      const reach=burst ? arm*(.15+.85*ease(clamp((age-.09)/.19,0,1))) : arm;
      ctx.strokeStyle=col(hot?T_GOLD:1,hot ? .94 : .55);
      ctx.beginPath(); ctx.moveTo(x-i*reach,y); ctx.lineTo(x,y); ctx.lineTo(x,y-j*reach); ctx.stroke();
      if (burst) {
        ctx.fillStyle=col(T_GOLD,(hot ? 1 : .65)*clamp((.28-age)/.09,0,1));
        const step=em*(.5+.57*age/.28);
        ctx.fillText(garbChar(655+k*3,time),x-i*step,y);
        ctx.fillText(garbChar(656+k*3,time),x,y-j*step);
        if (age<.14) ctx.fillText(garbChar(657+k*3,time),x,y);
      }
    }
  }
  // Use the fewest lines that fit, then balance their measured widths.
  // Cache the result so canvas animation never repeats the layout work.
  let captionCache;
  function wrapCaption(text,size,width) {
    const font=size+'px '+MONO;
    if (captionCache?.text===text && captionCache.font===font && captionCache.width===width) {
      return captionCache.lines;
    }
    ctx.font=font;
    // Keep common name pairs together when balancing short English captions.
    const words=text.match(/[\u3000-\u9fff]|[^\s\u3000-\u9fff]+\s*/gu)||[];
    const best=[{lines:[],cost:0}];
    for (let end=1;end<=words.length;end++) {
      let line='';
      for (let start=end-1;start>=0;start--) {
        line=words[start]+line;
        const value=line.trim(), length=ctx.measureText(value).width;
        if (length>width && start<end-1) break;
        const prev=best[start], current=best[end];
        const dangling=end<words.length && /\b(a|an|the|of|with|and|to|in|by|for)$/i.test(value);
        const splitName=end<words.length && /[A-Z][a-z]+$/.test(value) && /^[A-Z][a-z]/.test(words[end]);
        const cost=prev.cost+((width-length)/size)**2+(dangling || splitName ? 22 : 0);
        if (!current || prev.lines.length+1<current.lines.length ||
            (prev.lines.length+1===current.lines.length && cost<current.cost)) {
          best[end]={lines:[...prev.lines,value],cost};
        }
      }
    }
    const lines=best.at(-1).lines;
    captionCache={text,font,width,lines};
    return lines;
  }
  function caption(g,w) {
    const {em,rx,titleY,width}=g;
    const title=w.title||w.name;
    label(title,rx,titleY,Math.min(1.19*em,width/(title.length*.62)),2,1,changed);
    const size=Math.min(em*.91,width/23);
    // Film format, event name or medium sits between title and description.
    let lineOffset=0;
    if (w.tag) {
      label(w.tag,rx,titleY+em*1.64,Math.min(size,width/(w.tag.length*.62)),T_GOLD,.87,changed+.04);
      lineOffset=1;
    }
    if (!w.description) return;
    const lines=wrapCaption(w.description,size,width);
    lines.forEach((s,i)=>label(s,rx,titleY+em*1.74+(i+lineOffset)*size*1.42,size,1,.82,changed+.04));
  }

  return function drawProjects(now,visible,W,H,fs,top,bottom) {
    time=now;
    if (!visible) {
      if (active) {
        if (credits.open) credits.close();
        stopEmbed();
        active=false; exitAt=now; ui.hidden=true; cv.style.touchAction='';
        cornerHot=false; cornerAt=-10;
        hovered=focused=finger=null; offset=0; scroll=0; swiped=false;
      }
      if (motion.matches || exitAt<0 || now-exitAt>.27) return;
    } else if (!active) {
      active=true; ui.hidden=false; cv.style.touchAction='pinch-zoom';
      slideFrom=lastSlide=group; slideAt=-1; lastSample=now; trail.fill(-1);
      categoryTransition=true;
      started=changed=last=now; previous=[]; updateLink(); oldPoster=null;
    }
    const id=W+'/'+H+'/'+fs+'/'+top+'/'+bottom;
    if (stamp!==id) {
      stamp=id; geometry=layout(W,H,fs,top,bottom);
      positionControls(geometry);
      if (player) positionEmbed(geometry);
      current=previous=[]; still=null; cache.clear();
    }
    if (active && !paused && !credits.open && !document.hidden && now>=nextAt && items[index].images?.length>1) {
      changeSlide(1);
    }
    const dt=Math.max(0,now-last); last=now;
    offset*=Math.exp(-dt*15);
    if (Math.abs(offset)<.002) offset=0;
    ctx.save();
    ctx.textAlign='center'; ctx.textBaseline='middle';
    ctx.globalAlpha=motion.matches ? 1 : ease(clamp(active ? (now-started)/.29 : 1-(now-exitAt)/.27,0,1));
    wheel(geometry);
    ctx.save();
    if (!player) artwork(geometry,items[index]);
    ctx.restore();
    caption(geometry,items[index]);
    ctx.restore();
  };
}
