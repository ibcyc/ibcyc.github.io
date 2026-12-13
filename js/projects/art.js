// Original 16:9 illustrations. Only the sampled character cells reach the page.
// Draw at a common resolution so the silhouettes stay the same on small screens.
function projectArt(key, columns, rows, tones, hash) {
  const sheet = document.createElement('canvas');
  sheet.width = 1024;
  sheet.height = 576;
  const p = sheet.getContext('2d');
  p.scale(2, 2);
  p.lineCap = p.lineJoin = 'round';
  const dark = '#000', ink = '#292929', mid = '#777', pale = '#bcbcbc', white = '#fff';
  const gold = '#ffb500', amber = '#995a00', leaf = '#59ff46', pine = '#257723';
  p.fillStyle = dark;
  p.fillRect(0, 0, 512, 288);
  function shape(path, fill, edge, width = 4.8) {
    if (fill) { p.fillStyle = fill; p.fill(path); }
    if (edge) { p.strokeStyle = edge; p.lineWidth = width; p.stroke(path); }
  }
  const draw = (d, ...args) => shape(new Path2D(d), ...args);
  const line = (d, color = white, w) => draw(d, null, color, w);
  function oval(x, y, rx, ry, ...args) {
    const d = new Path2D();
    d.ellipse(x, y, rx, ry, 0, 0, 2 * Math.PI);
    shape(d, ...args);
  }
  function box(x, y, w, h, r, ...args) {
    const d = new Path2D();
    d.roundRect(x, y, w, h, r);
    shape(d, ...args);
  }
  function star(x, y, r, c = gold) {
    p.save(); p.translate(x, y); p.scale(r, r);
    draw('M0 -1 Q.08 -.09 .85 0 Q.08 .09 0 1 Q-.08 .09 -.85 0 Q-.08 -.09 0 -1', c);
    p.restore();
  }
  function plant(x, y, s) {
    p.save(); p.translate(x, y); p.scale(s, s);
    draw('M-19 -27 H19 L14 0 H-14Z', mid, white);
    line('M-22 -27H22', white, 6);
    line('M-5 -20L-3 -7', pale, 4);
    draw('M0 -29 Q-38 -36 -31 -63 Q-3 -59 0 -29 M2 -30 Q-7 -67 22 -75 Q38 -51 2 -30', leaf);
    draw('M0 -29 Q26 -62 39 -43 Q27 -25 0 -29 M-2 -28 Q-20 -83 -5 -88 Q14 -60 -2 -28', pine);
    p.restore();
  }
  function mountains(y) {
    p.save(); p.translate(0, y);
    draw('M0 52L88 -19L123 5L185 -78L256 -1L310 -39L346 -8L393 -64L512 32V110H0Z', ink, mid);
    draw('M88 -19L57 28L86 5L109 10Z M185 -78L125 25L162 -6L167 4L179 -22L189 -14L196 -39L225 -31Z M393 -64L325 46L376 -4L387 7L394 -27L428 -20Z', pale);
    draw('M0 19L82 62L199 6L285 48L429 -8L512 30V120H0Z', dark, mid);
    for (let i = 0; i < 6; i++) {
      const a = 36 + 8 * i;
      line('M' + (82 + 17 * i) + ' ' + a + 'h' + (215 - 26 * i) + 'm30 0h80', i % 2 ? mid : amber, 3);
    }
    p.restore();
  }

  const scenes = {
    voltline() {
      // Task batteries riding a belt: one rusting, one charging, one full under the dock,
      // and the pulse cube a full one turns into.
      line('M28 214H458 M28 238H458', pale, 5);
      for (let x = 44; x < 458; x += 32) oval(x, 226, 8, 8, ink, mid, 3);
      line('M60 256H210 M236 256H398', mid, 3.8);
      function battery(x, bars, c, edge = white) {
        box(x, 158, 86, 50, 7, ink, edge, 5);
        box(x + 86, 172, 9, 22, 2, edge);
        for (let i = 0; i < bars; i++) box(x + 9 + i * 12.5, 167, 8, 32, 1, c);
      }
      battery(38, 2, amber, mid);
      draw('M54 160l12 -9l10 9 M96 208l9 8l11 -6', null, amber, 4);
      battery(156, 4, gold);
      line('M172 146q8 -12 0 -24 M200 146q8 -12 0 -24', pale, 3);
      // the dock: a frame over the belt, its bolt and the rings a full battery sends out
      line('M262 208V86H392V208', white, 5);
      line('M262 108H392', mid, 3);
      draw('M333 26L301 76H325L315 112L356 58H332L343 26Z', gold, white, 3);
      battery(276, 6, leaf);
      oval(323, 183, 92, 52, null, pine, 3);
      p.save(); p.translate(431, 208); p.scale(.42, .42);
      draw('M0 0L-47 -20V-73L0 -93L47 -73V-20Z', ink, leaf, 6);
      draw('M0 0V-53L47 -73V-20Z', pine, leaf, 5);
      draw('M0 -53L-47 -73L0 -93L47 -73Z', leaf);
      p.restore();
      line('M431 150V132 M409 160L397 148 M453 160L465 148', leaf, 3);
      star(104, 66, 20); star(212, 40, 12, white); star(452, 62, 18, white); star(462, 112, 9);
    },
    tabby() {
      // A browser window: a bookmark lifted out of its bar by the pointer, and a new tab
      // with a search bar over a sea at sunset.
      box(56, 30, 400, 226, 12, dark, white, 5);
      draw('M78 62V48Q78 40 86 40H168Q176 40 176 48V62', ink, pale, 4);
      line('M57 62H455', mid);
      line('M96 51H150', mid, 3);
      for (const x of [72, 124, 236, 288, 340]) box(x, 70, 44, 15, 7, ink, pale, 3);
      line('M57 92H455', mid, 3);
      p.save();
      p.beginPath(); p.roundRect(59, 94, 394, 159, [0, 0, 10, 10]); p.clip();
      oval(372, 196, 34, 34, gold);
      draw('M57 200H455V256H57Z', dark);
      for (let j = 0; j < 4; j++) {
        let d = 'M' + (40 - j * 13) + ' ' + (205 + j * 15);
        for (let k = 0; k < 11; k++) d += ' q20 -11 40 0';
        line(d, j ? mid : pale, j ? 3 : 4);
      }
      p.restore();
      box(166, 134, 180, 26, 13, ink, white, 4);
      oval(186, 146, 6, 6, null, pale, 3);
      line('M191 151L197 157', pale, 3);
      line('M206 147H296', mid, 3);
      // the bookmark being dragged, and the gap the others opened for it
      line('M180 78H226', mid, 2);
      box(186, 90, 48, 17, 8, gold, white, 3);
      draw('M222 98L252 119L237 120L245 137L236 141L228 124L217 133Z', white, dark, 4);
      star(36, 70, 18); star(478, 118, 16, white); star(470, 236, 10); star(30, 214, 11, white);
    },
    cat() {
      // A desktop window, a tabby leaning over the sill, and the arrow it is watching.
      box(79, 45, 334, 193, 11, ink, mid);
      box(67, 34, 334, 193, 11, dark, white, 5);
      line('M68 63H400', mid);
      for (let j = 0; j < 3; j++) oval(85 + 16*j, 49, 5, 5, [gold, mid, mid][j]);
      line('M352 50H365 M377 45L386 54 M386 45L377 54', pale, 3);
      // Curl of the tail.
      line('M304 220 C373 211 386 178 361 152 C334 126 355 91 392 106 Q422 120 409 142', white, 29);
      line('M304 220 C373 211 386 178 361 152 C334 126 355 91 392 106 Q422 120 409 142', mid, 20);
      line('M351 189L377 199 M352 169L377 159 M341 137L366 130 M369 95L372 115', ink, 9);
      draw('M144 224Q153 188 190 175H297Q328 186 344 224Z', mid, white);
      draw('M190 224Q206 182 241 187Q275 185 293 224', pale);
      // Ears and cheeks
      draw('M133 152L144 127Q137 71 148 51Q157 45 209 87Q241 80 272 87Q318 46 331 50Q342 62 336 128L349 153L336 151L346 168L330 167Q314 197 242 199Q164 199 148 168L130 169L141 151Z', pale, white, 6);
      draw('M156 111L155 67L192 94Z M288 94L324 66L323 113Z', amber, gold);
      draw('M212 88L224 113L229 85 M234 84L243 119L253 84 M260 85L263 113L275 89 M141 136L174 143L143 148 M342 134L312 143L344 149', ink);
      draw('M173 178Q203 164 212 145Q231 106 242 106Q251 106 268 146Q292 174 307 178Q282 200 241 198Q191 198 173 178', white);
      for (const x of [198, 283]) {
        oval(x, 137, 19, 21, dark);
        oval(x+5, 144, 6.5, 7, gold);
        oval(x-5, 129, 4.8, 5, white);
      }
      draw('M230 151H252Q242 171 230 151', dark);
      line('M241 159Q235 181 220 167 M241 159Q249 181 263 167', dark, 7);
      line('M165 161L102 151 M166 170L113 183 M312 160L368 150 M312 170L366 182', white, 3.3);
      line('M42 227H452 M80 249H374 M387 249H437', mid, 3.8);
      for (const x of [179, 300]) {
        oval(x, 220, 26, 19, white, dark, 5);
        line('M'+(x-7)+' 235v-11m14 11v-11', mid, 3);
      }
      plant(93, 224, .8);
      draw('M361 179L418 219L394 221L408 249L390 257L377 230L362 247Z', gold, dark, 6);
      star(437, 68, 25); star(39, 102, 17, white); star(116, 92, 13); star(466, 139, 10, pale);
    },
    room() {
      // Two walls meeting at the ridge of an isometric room.
      draw('M86 177L255 106L426 177V195L253 270L86 195Z', mid, white);
      draw('M86 177V82L255 17L426 82V177L254 251Z', ink, white, 5);
      draw('M255 17L426 82V177L255 108Z', '#494949', pale);
      draw('M86 177L255 108L426 177L254 251Z', mid, white);
      for (let i=1; i<8; i++) line('M'+(86+i*21)+' '+(177-i*8.6)+'l168 72', ink, 2.6);
      draw('M122 91L212 56V115L122 149Z', gold, white, 5);
      line('M166 76V133 M123 120L211 87', dark, 5);
      draw('M111 91L139 78L130 117L142 145L112 157Z M200 56L221 48V114L198 122L208 88Z', pine, leaf);
      draw('M271 98L391 145V174L319 205L201 158V125Z', pale, white);
      draw('M201 125L319 171V205L201 158Z', ink, white);
      draw('M319 171L391 145V174L319 205Z', mid, pale);
      draw('M217 123L269 104L292 113L244 135Z', white);
      draw('M271 151L342 126L390 145L319 173V199L271 179Z', pine, leaf);
      line('M303 162L367 137 M318 171V197', leaf);
      line('M297 80L395 118 M354 56V84', pale, 5);
      draw('M336 88L348 72H361L374 101Z', gold, white);
      plant(311,83,.49); plant(155,191,1.05); plant(370,228,.7);
      oval(242,200,42,17, amber, gold);
      star(74, 53, 20); star(449, 125, 18, white); star(111, 218, 12);
    },
    chamber() {
      for(let i=0; i<=6; i++) {
        const d = i*26, h = i*11;
        line('M'+(100+d)+' '+(184-h)+'l156 66 M'+(412-d)+' '+(184-h)+'l-156 66', mid, 2.8);
      }
      line('M100 184V80L256 15L412 80V184L256 250Z M256 15V118 M100 184L256 118L412 184', pale, 4);
      function cube(x,y,s,c,l) {
        p.save(); p.translate(x,y); p.scale(s,s);
        draw('M0 0L-47 -20V-73L0 -93L47 -73V-20Z', ink, c, 4);
        draw('M0 0V-53L47 -73V-20Z', l, c, 3);
        draw('M0 -53L-47 -73L0 -93L47 -73Z', c);
        p.restore();
      }
      cube(183,174,1,white,mid); cube(304,163,.83,gold,amber);
      cube(247,215,.61,leaf,pine);
      line('M129 67L244 116 M273 119L385 71 M256 227V154', mid, 2);
      star(80,133,20); star(434,91,15,white);
    },
    island() {
      box(30,49,452,190,95, dark, pale, 5);
      p.save();
      p.beginPath(); p.roundRect(37,56,438,176,88); p.clip();
      oval(287,123,55,55,gold);
      mountains(168);
      p.restore();
      star(120,109,20,white); star(335,88,11); star(450,40,21);
      line('M192 259H320', mid,5);
    },
    timer() {
      oval(256,162,105,97,ink,white,6);
      oval(256,162,86,79,dark,pale,3);
      for(let i=0; i<60; i++){
        p.save(); p.translate(256,162); p.rotate(i*Math.PI/30);
        line(i%5 ? 'M0 -75V-70':'M0 -75V-62',i%5 ? mid : white,4);
        p.restore();
      }
      line('M222 132L256 162L306 136',gold,8);
      oval(256,162,9,9,gold);
      draw('M251 75Q216 69 201 35Q245 33 253 57Q265 18 305 23Q298 56 267 67L292 76L255 79L220 78Z',pine,leaf,5);
      star(124,77,20); star(384,186,25,white); star(356,62,13);
      line('M104 258H408 M183 269H334',mid,3);
    },
    atlas() {
      oval(256,144,116,116,ink,pale,4);
      for(const w of [45,85]) oval(256,144,w,116,null,mid,3);
      for(const h of [42,84]) oval(256,144,116,h,null,mid,3);
      line('M140 144H372 M256 28V260',pale);
      p.save(); p.translate(256,144); p.rotate(-.36);
      oval(0,0,190,45,null,gold,4); oval(-156,26,10,10,white);
      p.restore();
      star(388,42,22); star(109,127,21,white); star(320,150,18);
    },
    research() {
      // Research journal with a sample droplet.
      box(137,47,224,211,12,ink,mid);
      box(124,33,224,211,12,dark,white);
      box(190,22,92,27,9,ink,pale);
      line('M154 89H224 M189 72V106',leaf,10);
      line('M244 83H316 M244 101H288 M155 137H269 M155 164H245 M155 191H207',pale,6);
      draw('M345 71C332 123 276 155 276 194A69 66 0 0 0 414 194C414 152 360 113 345 71Z',dark,dark,18);
      draw('M345 71C332 123 276 155 276 194A69 66 0 0 0 414 194C414 152 360 113 345 71Z',amber,gold,6);
      line('M301 188Q302 169 325 149 M302 210Q309 227 321 230',white,7);
      star(85,143,23); star(413,85,22,white); star(442,126,11);
    },
    graph() {
      // Graph paper, a parabola and a pencil.
      box(86,36,329,217,12,ink,pale);
      for(let i=0;i<10;i++) line('M'+(114+i*30)+' 42v206','#444',2);
      for(let i=0;i<7;i++) line('M91 '+(54+i*30)+'H409','#444',2);
      line('M110 172H391L378 161M391 172L378 182 M239 233V50L227 66 M239 50L251 66',pale,4);
      line('M127 64Q237 376 351 64',leaf,8);
      for(const [x,y] of [[176,172],[239,220],[301,172]]) oval(x,y,10,10,gold,white,3);
      draw('M334 220L412 93L445 114L363 240L326 260Z',gold,dark,8);
      draw('M334 220L363 240L326 260Z',white);
      line('M397 117L425 135',ink,7);
      star(55,100,20); star(461,58,15,white);
    },
    light() {
      // A warm luminaire with a woodgrain base.
      draw('M202 194C202 155 162 157 162 107A94 85 0 0 1 350 107C350 157 310 155 310 194Z',ink,gold,7);
      line('M231 195L208 107Q222 90 238 111Q254 88 270 111Q285 90 302 107L278 195',gold,6);
      line('M188 104Q194 64 235 51',white,8);
      box(203,193,106,51,10,mid,white);
      line('M206 213L305 203 M206 231L305 221',ink,7);
      draw('M224 248H288L274 265H238Z',pale);
      for(const side of [-1,1]){
        p.save();p.translate(256,0);p.scale(side,1);
        line('M128 61L161 40 M134 109H182 M127 155L160 173',gold,6);
        p.restore();
      }
      star(108,216,21,white); star(388,206,12);
    },
    draft() {
      box(95,43,322,202,11,dark,mid);
      line('M96 77H415',pale);
      for(let j=0;j<3;j++) oval(115+j*17,60,5,5,[gold,pale,mid][j]);
      line('M129 109H211 M129 132H235 M129 155H206 M129 198H170',mid,5);
      box(273,108,111,102,2,ink,pale);
      line('M274 207L383 109 M274 109L383 207',pale);
      line('M240 142V164',gold,5);
      star(66,148,18); star(450,93,21,white);
    },
    havenWindow() {
      // The same lit window appears in both Project Haven illustrations.
      box(88,28,334,174,3,ink,white,5);
      box(100,40,310,149,0,dark,mid,3);
      oval(295,92,38,38,gold); oval(310,80,34,34,dark);
      for (let j=0;j<11;j++) {
        const x=103+j*28, y=114+Math.floor(hash(j*7+3)*42);
        box(x,y,26,188-y,0,ink,mid,2);
        for(let k=y+9;k<180;k+=17) box(x+7,k,10,8,0,hash(k*j)>.56?gold:mid);
      }
      star(219,72,13,white); star(353,65,10); star(252,112,8);
      line('M186 34V193 M373 34V193 M96 187H417',pale,6);
      draw('M74 25H185L148 127L174 196H71Z M377 25H439V196H383L411 116Z',pine,leaf,4);
      line('M111 46L103 103 M141 59L127 104 M82 123H143 M410 58L422 98',leaf,4);
      line('M36 252H476 M70 263H332',mid);
      box(59,201,396,16,2,mid,white);
      line('M83 219V249 M431 219V249',pale,8);
      plant(135,199,.96);
      box(322,174,49,24,3,white);
      line('M369 177Q393 174 377 192H369',white,5);
      line('M335 164Q323 151 337 139 M354 164Q340 151 354 136',pale,3);
      box(201,174,97,42,8,ink,pale,5);
      line('M208 216V258 M291 216V258 M216 190H285',mid,6);
      star(461,92,19);star(46,149,14,white);
    },
    havenBuild() {
      // An exploded isometric view of the build, with blocks still in the air.
      function block(x,y,w,h,face,side,roof) {
        p.save(); p.translate(x,y); p.scale(w/50,w/50);
        const base=h*50/w;
        draw('M-50 0L0 22v'+base+'l-50 -22Z',face,dark,3);
        draw('M50 0L0 22v'+base+'l50 -22Z',side,dark,3);
        draw('M-50 0L0 -22L50 0L0 22Z',roof,dark,3);
        p.restore();
      }
      block(255,174,176,18,mid,ink,pale);
      block(250,137,123,54,mid,ink,white);
      block(250,115,123,20,ink,mid,pale);
      draw('M144 153L186 171V203L144 185Z M199 177L235 192V223L199 208Z',gold,amber,3);
      line('M166 162V193 M145 168L185 186 M217 186V216',ink,4);
      draw('M272 205V181L348 149V173Z',gold,amber,3);
      line('M294 173V198 M323 161V184',ink,5);
      block(245,88,66,26,mid,ink,pale);
      block(183,60,33,27,pine,ink,leaf);
      block(284,33,31,25,amber,ink,gold);
      block(371,69,32,26,pale,mid,white);
      line('M183 107V112 M284 83V90 M371 114V123',gold,3);
      plant(111,192,.92);plant(397,186,.64);
      star(431,97,17,white);star(119,65,18);star(224,22,10,white);
    },
    bridge() {
      oval(256,136,78,78,amber,gold);
      draw('M42 155H470V222H415Q395 131 350 222H308Q256 122 204 222H162Q117 131 97 222H42Z',ink,pale);
      line('M42 136H470 M42 155H470',white);
      for(let x=46;x<470;x+=23)line('M'+x+' 136v19',pale);
      for(const x of [84,428]) {
        line('M'+x+' 136V80',mid,6);
        box(x-11,70,22,33,4,gold,white);
      }
      line('M69 238H191M219 238H392M147 254H303M334 254H414',mid,4);
      star(167,65,22); star(354,89,13,white);
    },
    night() {
      oval(314,98,67,67,white); oval(344,73,62,62,dark);
      for(let j=0;j<12;j++){
        const h=44+Math.floor(hash(j*15)*88),x=52+j*34;
        box(x,243-h,33,h,1,ink,mid,3);
        for(let y=254-h;y<231;y+=19) box(x+10,y,11,9,1,hash(x+y)>.5?gold:mid);
      }
      line('M36 243H474 M73 257H288 M311 257H416',mid);
      star(108,56,19);star(202,96,14,white);star(390,63,20);
    }
  };
  scenes[key]();

  // Average each cell's full footprint. Browser downscaling can miss fine lines.
  const pixels = p.getImageData(0, 0, sheet.width, sheet.height).data;
  const dx = sheet.width/columns, dy = sheet.height/rows;
  const ramp = ['.', ':', '+-', '=*', 'xo', '8&', '%#', '@#'];
  const cells = [];
  for (let i=0; i<columns*rows; i++) {
    const x = i%columns, y = Math.floor(i/columns);
    let r=0, v=0, b=0, n=0;
    for (let j=Math.round(y*dy); j<Math.round((y+1)*dy); j++) {
      for (let k=Math.round(x*dx); k<Math.round((x+1)*dx); k++) {
        const idx = (j*sheet.width+k)*4;
        r+=pixels[idx]; v+=pixels[idx+1]; b+=pixels[idx+2]; n++;
      }
    }
    r/=n; v/=n; b/=n;
    const light = Math.max(r,v,b)/255;
    if (light < .055) continue;
    const tone = v > r + 12 ? tones.green : r > b + 12 ? tones.gold : 2;
    const set = ramp[Math.min(7, Math.floor(light*8))];
    const ch = set[Math.floor(hash(i*19+Math.floor(i/columns)*23)*set.length)];
    cells.push({ i, ch, tone, a: .31 + .69*light });
  }
  return cells;
}
