const nameLettering = (() => {
  // ── pixel lettering: one glyph pixel per character cell ──
  // 7 rows above the baseline, 2 below for descenders. Vertical strokes are two cells wide
  // because cells are about twice as tall as they are wide.
  const GLYPHS = {
    'Y': ['###    ###',
          ' ##    ## ',
          '  ##  ##  ',
          '   ####   ',
          '    ##    ',
          '    ##    ',
          '  ######  '],
    'u': ['', '',
          '###   ### ',
          ' ##    ## ',
          ' ##    ## ',
          ' ##   ### ',
          '  #### ###'],
    '-': ['', '', '', '',
          '######'],
    'C': ['  ##### ',
          ' ##   ##',
          '##      ',
          '##      ',
          '##      ',
          ' ##   ##',
          '  ##### '],
    'h': ['###      ',
          ' ##      ',
          ' ## ###  ',
          ' ###  ## ',
          ' ##   ## ',
          ' ##   ## ',
          '###   ###'],
    'i': [' ## ',
          '    ',
          '### ',
          ' ## ',
          ' ## ',
          ' ## ',
          '####'],
    'a': ['', '',
          ' #####  ',
          '     ## ',
          ' ###### ',
          '##   ## ',
          ' ### ###'],
    'n': ['', '',
          '### ###  ',
          ' ###  ## ',
          ' ##   ## ',
          ' ##   ## ',
          '###   ###'],
    'g': ['', '',
          ' ### ###',
          '##   ## ',
          '##   ## ',
          '##   ## ',
          ' ###### ',
          '     ## ',
          ' #####  '],
  };
  const GLYPH_ROWS = 9, LINE_PITCH = 10, SPACE = 3, KERN = 1;

  function bitmap(text) {
    const out = Array.from({ length: GLYPH_ROWS }, () => []);
    let x = 0;
    [...text].forEach((chr, k) => {
      if (k) x += KERN;
      if (chr === ' ') { x += SPACE; return; }
      const g = GLYPHS[chr];
      const w = Math.max(...g.map(r => r.length));
      for (let r = 0; r < g.length; r++)
        for (let c = 0; c < g[r].length; c++) if (g[r][c] === '#') out[r][x + c] = true;
      x += w;
    });
    let width = 0;
    out.forEach(row => row.forEach((v, c) => { if (v) width = Math.max(width, c + 1); }));
    return { rows: out, width };
  }

  const ONE_LINE = [bitmap('Yu-Chia Chang')];
  const TWO_LINES = [bitmap('Yu-Chia'), bitmap('Chang')];

  return { ONE_LINE, TWO_LINES, GLYPH_ROWS, LINE_PITCH };
})();
