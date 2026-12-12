'use strict';
/*
  通用的復原／重做。它不知道場景裡有什麼，只處理「快照」：
    snap()   → { full, sig }：full 是要存的內容，sig 是用來判斷「有沒有改變」的指紋
    apply(s) → 把快照套回去
    busy()   → 正在拖曳、打字時回傳 true，這段期間的變化等結束才算一步
  呼叫 tick() 定期比對；有變化就把上一個狀態推進復原堆疊。
*/
(() => {
  WS.makeUndo = ({ snap, apply, busy = () => false, limit = 80 }) => {
    let undo = [], redo = [], base = null;
    function tick() {
      if (busy()) return;
      const cur = snap();
      if (!base || cur.sig === base.sig) { base = cur; return; }
      undo.push(base); if (undo.length > limit) undo.shift();
      redo = []; base = cur;
    }
    function step(back) {
      tick();
      const from = back ? undo : redo, to = back ? redo : undo;
      if (!from.length) return null;
      to.push(base); apply(from.pop()); base = snap();
      return { undo: undo.length, redo: redo.length };
    }
    return {
      tick,
      undo: () => step(true),
      redo: () => step(false),
      reset() { undo = []; redo = []; base = null; },
      get size() { return { undo: undo.length, redo: redo.length }; }
    };
  };
})();
