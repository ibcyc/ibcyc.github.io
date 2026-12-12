// Projects shares the site's clock, canvas, palette and scrambled glyphs.
// A normal script (no imports or fetch) so opening index.html locally also works.
function createProjects({ cv, ctx, MONO, NAV_SCALE, T_GOLD, T_GREEN, col, glyph, garbChar,
                          hash01, clamp, ease, art }) {
  const two = n => String(n).padStart(2,'0');
  const { filters, works, media } = projectCatalog();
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

  const preview = createProjectMedia({
    ui, link, status, target, place, media, clock, mod, motion,
    invalidateLayout() { stamp=''; }
  });
  function updateLink(entering=false) {
    preview.show(items[index], entering);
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
    if (!active || preview.showingCredits || e.ctrlKey || e.metaKey || Math.abs(e.deltaX)>Math.abs(e.deltaY)) return;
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
    if (!active || preview.showingCredits || e.ctrlKey || e.altKey || e.metaKey) return;
    const key=e.key;
    if (key==='Escape' && preview.playing) preview.closeEmbed();
    else if (key==='ArrowDown' || key==='ArrowUp') {
      select(key==='ArrowDown' ? 1 : -1);
      if (ui.contains(document.activeElement)) focusSelection();
    }
    else if (key==='ArrowLeft' || key==='ArrowRight') {
      filter(mod(group+(key==='ArrowLeft'?-1:1),filters.length));
      if (ui.contains(document.activeElement)) focusSelection();
    } else if (key==='Enter' && !preview.playing && !ui.contains(document.activeElement)) link.click();
    else return;
    e.preventDefault();
  });
  // A gesture through any part of the archive rolls the list. A tap stays a click.
  window.addEventListener('pointerdown',e=>{
    swiped=false;
    if (!active || preview.showingCredits || !geometry || !e.isPrimary || e.pointerType!=='touch') return;
    const y=e.clientY-cv.getBoundingClientRect().top;
    if (y>geometry.top && y<geometry.bottom) finger={id:e.pointerId, y};
  },true);
  window.addEventListener('pointermove',e=>{
    if (!active || preview.showingCredits || !finger || finger.id!==e.pointerId) return;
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

  // Do not write DOM geometry for every frame of a stationary wheel.
  const boxes = new WeakMap();
  function place(el,x,y,w,h) {
    const left=Math.round((x-w/2)*10)/10, top=Math.round((y-h/2)*10)/10;
    const width=Math.round(w*10)/10, height=Math.round(h*10)/10;
    const box=boxes.get(el);
    if (box && box.left===left && box.top===top && box.width===width && box.height===height) return;
    boxes.set(el,{left,top,width,height});
    Object.assign(el.style,{left:left+'px',top:top+'px',width:width+'px',height:height+'px'});
  }
  function layout(W,H,fs,top,bottom) {
    const compact = H>W*1.12 || (W<550 && H>W*.98);
    const span=bottom-top, middle=(top+bottom)/2;
    const em=Math.min(Math.max(fs*NAV_SCALE,compact?15:13),W/(compact?22:42),span/(compact?31:14));
    const spread=Math.min(W*.88,em*61);
    const wide=Math.min(spread*.541,span*1.15);
    const width=Math.max(preview.playing && !items[index].website ? 200 : 0,compact ? Math.min(W*.89,span*.68,em*33) : wide);
    const height=Math.max(preview.playing && !items[index].website ? 200 : 0,width*9/16);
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
    const { poster, oldPoster, slideChanged, canEmbed } = preview;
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
    if (progress===1 && (previous.length || oldPoster)) { previous=[]; preview.finishTransition(); }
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
        preview.hide();
        active=false; exitAt=now; ui.hidden=true; cv.style.touchAction='';
        cornerHot=false; cornerAt=-10;
        hovered=focused=finger=null; offset=0; scroll=0; swiped=false;
      }
      if (motion.matches || exitAt<0 || now-exitAt>.27) return;
    } else if (!active) {
      active=true; ui.hidden=false; cv.style.touchAction='pinch-zoom';
      slideFrom=lastSlide=group; slideAt=-1; lastSample=now; trail.fill(-1);
      categoryTransition=true;
      started=changed=last=now; previous=[]; updateLink(true);
    }
    const id=W+'/'+H+'/'+fs+'/'+top+'/'+bottom;
    if (stamp!==id) {
      stamp=id; geometry=layout(W,H,fs,top,bottom);
      preview.layout(geometry);
      current=previous=[]; still=null; cache.clear();
    }
    if (active) preview.update(now);
    const dt=Math.max(0,now-last); last=now;
    offset*=Math.exp(-dt*15);
    if (Math.abs(offset)<.002) offset=0;
    ctx.save();
    ctx.textAlign='center'; ctx.textBaseline='middle';
    ctx.globalAlpha=motion.matches ? 1 : ease(clamp(active ? (now-started)/.29 : 1-(now-exitAt)/.27,0,1));
    wheel(geometry);
    ctx.save();
    if (!preview.playing) artwork(geometry,items[index]);
    ctx.restore();
    caption(geometry,items[index]);
    ctx.restore();
  };
}
