// ─── Constants ────────────────────────────────────────
const GOAL        = 20;
const TIMER_SECS  = 10;
const BOARD_SIZE  = 36;
const CX = 250, CY = 250, RING_R = 200, CELL_R = 16;

// ─── State ────────────────────────────────────────────
let G = {};

function initState() {
  G = {
    teams:      ['Team 1', 'Team 2'],
    scores:     [0, 0],
    board:      new Array(BOARD_SIZE).fill(null), // null | 0 | 1
    current:    0,      // current team index (0 or 1)
    dice:       [1, 1, 1],
    phase:      'roll', // 'roll' | 'formula' | 'muggins' | 'muggins-formula' | 'gameover'
    timerInt:   null,
    timerSec:   TIMER_SECS,
    mugginsUsed: false,
    tokens:     [],     // formula tokens
    diceUsed:   [false, false, false],
    formulaResult: null,
    lastPlaced: -1,     // cell index of last placed token (for highlight)
  };
}

// ─── Ring Board Rendering ─────────────────────────────
function renderBoard() {
  const svg = document.getElementById('ringBoard');
  svg.innerHTML = '';

  // Background ring line
  const ringLine = svgEl('circle');
  setAttrs(ringLine, { cx: CX, cy: CY, r: RING_R, fill: 'none', stroke: '#333355', 'stroke-width': 2 });
  svg.appendChild(ringLine);

  for (let i = 0; i < BOARD_SIZE; i++) {
    const angle = (-90 + i * 10) * Math.PI / 180;
    const x = CX + RING_R * Math.cos(angle);
    const y = CY + RING_R * Math.sin(angle);

    const g = svgEl('g');
    g.setAttribute('class', 'board-cell');
    g.setAttribute('data-cell', i);

    const circ = svgEl('circle');
    setAttrs(circ, { cx: x, cy: y, r: CELL_R });
    circ.setAttribute('class', cellClass(i));

    const txt = svgEl('text');
    setAttrs(txt, { x, y, 'text-anchor': 'middle', 'dominant-baseline': 'central', class: 'cell-text' });
    txt.textContent = i + 1;

    g.appendChild(circ);
    g.appendChild(txt);
    svg.appendChild(g);
  }
}

function cellClass(idx) {
  if (G.board[idx] === 0) return 'cell-team0';
  if (G.board[idx] === 1) return 'cell-team1';
  return 'cell-empty';
}

function updateCell(idx) {
  const cell = document.querySelector(`.board-cell[data-cell="${idx}"]`);
  if (!cell) return;
  const circ = cell.querySelector('circle');
  circ.setAttribute('class', cellClass(idx));
}

function highlightCell(idx) {
  const cell = document.querySelector(`.board-cell[data-cell="${idx}"]`);
  if (!cell) return;
  const circ = cell.querySelector('circle');
  circ.classList.add('cell-highlight');
  setTimeout(() => circ.classList.remove('cell-highlight'), 1200);
}

function svgEl(tag) {
  return document.createElementNS('http://www.w3.org/2000/svg', tag);
}

function setAttrs(el, attrs) {
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
}

// ─── Dice Rolling ─────────────────────────────────────
function rollDice() {
  if (G.phase !== 'roll') return;

  G.dice = Array.from({ length: 3 }, () => Math.ceil(Math.random() * 6));

  for (let i = 0; i < 3; i++) {
    const el = document.getElementById('die' + i);
    el.textContent = G.dice[i];
    el.classList.remove('rolling');
    void el.offsetWidth; // reflow to restart animation
    el.classList.add('rolling');
  }

  // Check if any valid moves exist
  const validCells = getValidCells(G.dice);
  if (validCells.size === 0) {
    showStatus('유효한 수식이 없습니다. 자동 턴 패스!');
    setTimeout(() => nextTurn(false), 2000);
    return;
  }

  G.phase = 'formula';
  G.tokens = [];
  G.diceUsed = [false, false, false];
  G.formulaResult = null;
  startTimer(TIMER_SECS, 'formula');
  updateUI();
}

// ─── Valid-Cell Enumeration ───────────────────────────
// Returns a Set of cell numbers (1-36) reachable from dice and unoccupied.
function getValidCells(dice) {
  const results = new Set();
  const idxPerms = permutations([0, 1, 2]);
  const ops = ['+', '-', '*', '/'];

  for (const perm of idxPerms) {
    const [a, b, c] = perm.map(i => dice[i]);
    for (const op1 of ops) {
      for (const op2 of ops) {
        // (a op1 b) op2 c
        const r1 = binOp(binOp(a, op1, b), op2, c);
        if (isValid(r1)) results.add(r1);
        // a op1 (b op2 c)
        const r2 = binOp(a, op1, binOp(b, op2, c));
        if (isValid(r2)) results.add(r2);
      }
    }
  }

  // Keep only unoccupied cells
  const free = new Set();
  for (const v of results) {
    if (G.board[v - 1] === null) free.add(v);
  }
  return free;
}

function binOp(a, op, b) {
  if (a === null || b === null) return null;
  switch (op) {
    case '+': return a + b;
    case '-': return a - b;
    case '*': return a * b;
    case '/': return (b !== 0 && a % b === 0) ? a / b : null;
  }
  return null;
}

function isValid(v) {
  return v !== null && Number.isInteger(v) && v >= 1 && v <= BOARD_SIZE;
}

// ─── Formula Builder ──────────────────────────────────
function addDie(dieIdx) {
  if (G.diceUsed[dieIdx]) return;
  G.tokens.push({ type: 'num', dieIdx, val: G.dice[dieIdx] });
  G.diceUsed[dieIdx] = true;
  refreshFormula();
}

function addOp(op) {
  G.tokens.push({ type: 'op', val: op });
  refreshFormula();
}

function addParen(p) {
  G.tokens.push({ type: 'paren', val: p });
  refreshFormula();
}

function backspace() {
  if (G.tokens.length === 0) return;
  const last = G.tokens.pop();
  if (last.type === 'num') G.diceUsed[last.dieIdx] = false;
  refreshFormula();
}

function refreshFormula() {
  const allUsed = G.diceUsed.every(Boolean);
  const displayStr = G.tokens.map(t => t.val).join(' ') || '수식을 입력하세요';
  document.getElementById('formulaText').textContent = displayStr;

  const resultEl = document.getElementById('formulaResult');
  const placeBtn = document.getElementById('placeBtn');

  if (!allUsed) {
    resultEl.textContent = '(주사위 3개를 모두 사용하세요)';
    resultEl.className = 'formula-result';
    placeBtn.disabled = true;
    G.formulaResult = null;
  } else {
    const val = evalTokens(G.tokens);
    G.formulaResult = val;

    if (val === null) {
      resultEl.textContent = '수식 오류 ❌';
      resultEl.className = 'formula-result invalid';
      placeBtn.disabled = true;
    } else if (!isValid(val)) {
      resultEl.textContent = `= ${val} ❌ (1~36 정수가 아님)`;
      resultEl.className = 'formula-result invalid';
      placeBtn.disabled = true;
    } else if (G.board[val - 1] !== null) {
      resultEl.textContent = `= ${val} ❌ (이미 점유됨)`;
      resultEl.className = 'formula-result invalid';
      placeBtn.disabled = true;
    } else {
      resultEl.textContent = `= ${val} ✅`;
      resultEl.className = 'formula-result valid';
      placeBtn.disabled = false;
    }
  }

  renderDiceTokenBtns();
}

function evalTokens(tokens) {
  const expr = tokens.map(t => {
    if (t.type === 'op') {
      if (t.val === '×') return '*';
      if (t.val === '÷') return '/';
      return t.val;
    }
    return String(t.val);
  }).join('');

  if (!expr) return null;
  // Safety: only allow digits, operators, parens, spaces
  if (!/^[\d\s+\-*/().]+$/.test(expr)) return null;

  try {
    // eslint-disable-next-line no-new-func
    const result = Function('"use strict"; return (' + expr + ')')();
    if (typeof result !== 'number' || !isFinite(result)) return null;
    if (!Number.isInteger(result)) return null;
    return result;
  } catch {
    return null;
  }
}

function renderDiceTokenBtns() {
  const container = document.getElementById('diceTokens');
  container.innerHTML = '';
  G.dice.forEach((val, i) => {
    const btn = document.createElement('button');
    btn.className = 'die-token-btn' + (G.diceUsed[i] ? ' used' : '');
    btn.textContent = val;
    btn.disabled = G.diceUsed[i];
    btn.onclick = () => addDie(i);
    container.appendChild(btn);
  });
}

// ─── Token Placement ──────────────────────────────────
function placeToken() {
  if (!G.formulaResult || !isValid(G.formulaResult)) return;
  const cellIdx = G.formulaResult - 1;
  if (G.board[cellIdx] !== null) return;

  const placer = (G.phase === 'muggins-formula') ? (1 - G.current) : G.current;

  stopTimer();
  G.board[cellIdx] = placer;
  updateCell(cellIdx);
  highlightCell(cellIdx);
  G.lastPlaced = cellIdx;

  const score = calcScore(cellIdx, placer);
  G.scores[placer] += score;
  updateScoreDisplay();

  const scoreMsg = score === 0 ? '0점 (연속 없음)' : `+${score}점!`;
  const isM = G.phase === 'muggins-formula';
  showStatus(`${G.teams[placer]}: ${isM ? '머긴스 성공! ' : ''}${scoreMsg}`);

  // Reset place button if it was changed for muggins
  const placeBtn = document.getElementById('placeBtn');
  placeBtn.textContent = '말 놓기';
  placeBtn.onclick = placeToken;

  // Check win
  if (G.scores[placer] >= GOAL) {
    setTimeout(() => endGame(placer, '20점 달성'), 1200);
    return;
  }

  // Check board full
  if (G.board.every(c => c !== null)) {
    setTimeout(() => endGame(-1, '보드 완성'), 1200);
    return;
  }

  // Start muggins phase (only after normal placement, not after muggins)
  if (isM) {
    setTimeout(() => nextTurn(false), 1500);
  } else {
    G.phase = 'muggins';
    G.mugginsUsed = false;
    updateUI();
    setTimeout(() => startTimer(TIMER_SECS, 'muggins'), 800);
  }
}

// ─── Score Calculation ────────────────────────────────
function calcScore(cellIdx, team) {
  let len = 1;
  let safety = 0;

  // Expand counter-clockwise
  let l = (cellIdx - 1 + BOARD_SIZE) % BOARD_SIZE;
  while (G.board[l] === team && safety < BOARD_SIZE) {
    len++;
    l = (l - 1 + BOARD_SIZE) % BOARD_SIZE;
    safety++;
  }

  // Expand clockwise
  let r = (cellIdx + 1) % BOARD_SIZE;
  safety = 0;
  while (G.board[r] === team && safety < BOARD_SIZE) {
    len++;
    r = (r + 1) % BOARD_SIZE;
    safety++;
  }

  len = Math.min(len, BOARD_SIZE);
  if (len <= 1) return 0;
  if (len === 2) return 3;
  if (len === 3) return 5;
  return 10;
}

// ─── Muggins ──────────────────────────────────────────
function declareMuggins() {
  if (G.mugginsUsed || G.phase !== 'muggins') return;
  G.mugginsUsed = true;

  // Stop muggins timer; opponent now builds a formula
  stopTimer();

  G.phase = 'muggins-formula';
  G.tokens = [];
  G.diceUsed = [false, false, false];
  G.formulaResult = null;

  const opponent = 1 - G.current;
  document.getElementById('turnInfo').textContent = `${G.teams[opponent]} — 머긴스 수식 입력!`;
  document.getElementById('mugginsArea').style.display = 'none';
  document.getElementById('formulaSection').style.display = 'block';

  const placeBtn = document.getElementById('placeBtn');
  placeBtn.textContent = '머긴스 확정!';
  placeBtn.onclick = confirmMuggins;

  document.getElementById('formulaHint').textContent =
    `${G.teams[opponent]}: 같은 주사위(${G.dice.join(', ')})로 빈 칸을 찾으세요`;

  refreshFormula();
}

function confirmMuggins() {
  if (!G.formulaResult || !isValid(G.formulaResult)) return;

  const cellIdx = G.formulaResult - 1;
  if (G.board[cellIdx] !== null) {
    // Invalid: cell already occupied
    showStatus('이미 점유된 칸입니다. 무효!');
    document.getElementById('placeBtn').textContent = '말 놓기';
    document.getElementById('placeBtn').onclick = placeToken;
    setTimeout(() => nextTurn(false), 1500);
    return;
  }

  // Valid muggins — placeToken handles the rest
  placeToken();
}

// ─── Timer ────────────────────────────────────────────
function startTimer(secs, forPhase) {
  stopTimer();
  G.timerSec = secs;
  renderTimer();

  G.timerInt = setInterval(() => {
    G.timerSec--;
    renderTimer();

    if (G.timerSec <= 0) {
      stopTimer();
      if (forPhase === 'formula') {
        showStatus('시간 초과! 자동 턴 패스.');
        setTimeout(() => nextTurn(false), 1200);
      } else if (forPhase === 'muggins') {
        nextTurn(false);
      }
    }
  }, 1000);
}

function stopTimer() {
  if (G.timerInt) { clearInterval(G.timerInt); G.timerInt = null; }
}

function renderTimer() {
  const valEl = document.getElementById('timerValue');
  const box   = document.getElementById('timerBox');
  valEl.textContent = G.timerSec;
  box.className = 'timer-box' +
    (G.timerSec <= 3 ? ' urgent' : G.timerSec <= 6 ? ' mid' : '');
}

// ─── Turn Management ──────────────────────────────────
function nextTurn(startMuggins = true) {
  stopTimer();
  G.current = 1 - G.current;
  G.phase = 'roll';
  G.tokens = [];
  G.diceUsed = [false, false, false];
  G.formulaResult = null;
  G.mugginsUsed = false;

  document.getElementById('timerValue').textContent = '--';
  document.getElementById('timerLabel').textContent = '대기';
  document.getElementById('timerBox').className = 'timer-box';

  // Reset place button in case muggins changed it
  const placeBtn = document.getElementById('placeBtn');
  placeBtn.textContent = '말 놓기';
  placeBtn.onclick = placeToken;

  updateUI();
}

// ─── Game End ─────────────────────────────────────────
function endGame(winner, reason) {
  G.phase = 'gameover';
  stopTimer();

  const modal = document.getElementById('gameOverModal');
  const emojiEl = document.getElementById('gameOverEmoji');
  const titleEl = document.getElementById('gameOverTitle');
  const scoresEl = document.getElementById('finalScores');

  if (winner >= 0) {
    emojiEl.textContent = '🏆';
    titleEl.textContent = `${G.teams[winner]} 승리!`;
  } else {
    // Board full — compare scores
    if (G.scores[0] === G.scores[1]) {
      const c0 = G.board.filter(c => c === 0).length;
      const c1 = G.board.filter(c => c === 1).length;
      if (c0 === c1) {
        emojiEl.textContent = '🤝';
        titleEl.textContent = '무승부!';
      } else {
        const cellWinner = c0 > c1 ? 0 : 1;
        emojiEl.textContent = '🏆';
        titleEl.textContent = `${G.teams[cellWinner]} 승리! (칸 수 우위)`;
      }
    } else {
      const scoreWinner = G.scores[0] > G.scores[1] ? 0 : 1;
      emojiEl.textContent = '🏆';
      titleEl.textContent = `${G.teams[scoreWinner]} 승리!`;
    }
  }

  scoresEl.innerHTML =
    `${G.teams[0]}: <strong>${G.scores[0]}점</strong>` +
    `&nbsp; | &nbsp;` +
    `${G.teams[1]}: <strong>${G.scores[1]}점</strong>`;

  if (reason) showStatus(reason);
  modal.classList.remove('hidden');
}

// ─── UI Update ────────────────────────────────────────
function updateUI() {
  const t = G.current;
  const opp = 1 - t;

  // Active team highlight
  document.getElementById('header0').className =
    'team-header' + (t === 0 && G.phase !== 'gameover' ? ' active-team' : '');
  document.getElementById('header1').className =
    'team-header right-hdr' + (t === 1 && G.phase !== 'gameover' ? ' active-team' : '');

  updateScoreDisplay();

  // Turn info label
  const turnEl = document.getElementById('turnInfo');
  if      (G.phase === 'roll')    turnEl.textContent = `${G.teams[t]}의 턴 — 주사위를 굴리세요`;
  else if (G.phase === 'formula') turnEl.textContent = `${G.teams[t]} — 수식 선택 (${TIMER_SECS}초)`;
  else if (G.phase === 'muggins') turnEl.textContent = `${G.teams[opp]} — 머긴스 기회! (${TIMER_SECS}초)`;

  // Timer label
  const lblEl = document.getElementById('timerLabel');
  if      (G.phase === 'formula') lblEl.textContent = '수식';
  else if (G.phase === 'muggins') lblEl.textContent = '머긴스';
  else                            lblEl.textContent = '대기';

  // Section visibility
  const inFormula = G.phase === 'formula';
  const inMuggins = G.phase === 'muggins';

  document.getElementById('rollBtn').disabled = G.phase !== 'roll';
  document.getElementById('rollBtn').style.display = G.phase === 'roll' ? 'block' : 'none';

  document.getElementById('formulaSection').style.display = inFormula ? 'block' : 'none';
  if (inFormula) {
    document.getElementById('formulaHint').textContent = '주사위 3개를 모두 사용하세요';
    document.getElementById('formulaText').textContent = '수식을 입력하세요';
    document.getElementById('formulaResult').textContent = '';
    document.getElementById('placeBtn').disabled = true;
    renderDiceTokenBtns();
  }

  document.getElementById('mugginsArea').style.display = inMuggins ? 'block' : 'none';
  if (inMuggins) {
    document.getElementById('mugginsBtn').disabled = G.mugginsUsed;
  }

  document.getElementById('statusMsg').textContent = '';
}

function updateScoreDisplay() {
  document.getElementById('teamScore0').textContent = G.scores[0] + '점';
  document.getElementById('teamScore1').textContent = G.scores[1] + '점';
}

// ─── Status Message ───────────────────────────────────
function showStatus(msg) {
  const el = document.getElementById('statusMsg');
  el.textContent = msg;
  clearTimeout(el._timeout);
  el._timeout = setTimeout(() => {
    if (el.textContent === msg) el.textContent = '';
  }, 3500);
}

// ─── Game Setup ───────────────────────────────────────
function startGame() {
  const n1 = document.getElementById('team1Name').value.trim() || 'Team 1';
  const n2 = document.getElementById('team2Name').value.trim() || 'Team 2';

  initState();
  G.teams = [n1, n2];
  G.current = Math.random() < 0.5 ? 0 : 1;

  document.getElementById('teamLabel0').textContent = n1;
  document.getElementById('teamLabel1').textContent = n2;
  document.getElementById('setupModal').classList.add('hidden');

  renderBoard();
  updateUI();
  showStatus(`선공: ${G.teams[G.current]}`);
}

function resetGame() {
  stopTimer();
  document.getElementById('gameOverModal').classList.add('hidden');
  document.getElementById('setupModal').classList.remove('hidden');

  // Reset dice display
  for (let i = 0; i < 3; i++) document.getElementById('die' + i).textContent = '?';
}

// ─── Helpers ──────────────────────────────────────────
function permutations(arr) {
  if (arr.length <= 1) return [arr];
  return arr.flatMap((v, i) =>
    permutations([...arr.slice(0, i), ...arr.slice(i + 1)]).map(p => [v, ...p])
  );
}

// ─── Init ─────────────────────────────────────────────
window.onload = () => {
  initState();
  renderBoard();
};
