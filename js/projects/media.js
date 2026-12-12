// Own the preview's DOM, slide clock and one embedded frame. The archive
// owns selection and calls update on the shared site clock.
function createProjectMedia({ ui, link, status, target, place, media, clock, mod, motion, invalidateLayout }) {
  let selected = null, geometry;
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
    const work=selected, info=work.credits;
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
    const work=selected, files=work.images;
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
    const files=selected.images;
    if (!(files?.length>1)) return;
    if (manual) paused=true;
    oldPoster=poster;
    slide=mod(slide+delta,files.length);
    slideChanged=clock();
    nextAt=slideChanged+3;
    updateSlide();
  }
  motion.addEventListener('change',()=>{
    if (motion.matches && selected) { paused=true; updateSlide(); }
  });

  function stopEmbed() {
    if (!player) return;
    player.remove();
    player=null;
    link.hidden=false;
    invalidateLayout();
  }
  function closeEmbed() {
    stopEmbed();
    link.focus({preventScroll:true});
  }
  function positionEmbed(g) {
    const {rx,ry,width,height,compact,by,em}=g;
    place(player,rx,ry+height/2,width,height);
    if (selected.website) {
      // Render the desktop layout at a stable virtual size, then fit the whole viewport.
      const frame=player.querySelector('iframe');
      frame.style.transform='scale('+(width/1440)+')';
    }
    const bar=player.firstElementChild;
    bar.style.bottom=(height+(compact ? ry-by : Math.max(17,em*1.25)))+'px';
    bar.style.fontSize=Math.max(11,Math.min(16,em*.82,width/26))+'px';
  }
  link.addEventListener('click',e=>{
    const work=selected;
    if (!selected || !(work.website || (canEmbed && work.videoId && !work.external)) || player ||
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
    invalidateLayout();
    if (!e.detail) close.focus({preventScroll:true});
  });
  window.addEventListener('pagehide',stopEmbed);
  function show(w, entering) {
    stopEmbed();
    selected = w;
    oldPoster=entering ? null : poster;
    slide=0; slideChanged=-1; paused=motion.matches; nextAt=clock()+3;
    const label=[w.title||w.name,w.tag].filter(Boolean).join(' · ');
    link.href=w.href || media+w.images[0];
    const action=w.videoId && canEmbed && !w.external ? 'Play '+label : w.website ? 'Preview '+label : 'Open '+label+' in a new tab';
    link.setAttribute('aria-label',action);
    updateSlide();
    status.textContent = [label,w.description].filter(Boolean).join(' · ');
  }
  function hide() {
    if (credits.open) credits.close();
    stopEmbed();
    selected = null;
  }
  function layout(g) {
    geometry = g;
    positionControls(g);
    if (player) positionEmbed(g);
  }
  function update(now) {
    if (selected?.images?.length > 1 && !paused && !credits.open && !document.hidden && now >= nextAt) {
      changeSlide(1);
    }
  }
  return {
    show, hide, layout, update, closeEmbed, canEmbed,
    get showingCredits() { return credits.open; },
    get playing() { return !!player; },
    get poster() { return poster; },
    get oldPoster() { return oldPoster; },
    get slideChanged() { return slideChanged; },
    finishTransition() { oldPoster = null; }
  };
}
