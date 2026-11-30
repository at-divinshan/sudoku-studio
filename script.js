const gridEl = document.getElementById('grid');
const msg = document.getElementById('msg');
const cells = [];
const defaultMessage = 'Enter the numbers you know, then press Solve.';
const difficultyTargets = { easy: 42, medium: 34, hard: 28 };
const difficultyNames = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
const boxOf = i => Math.floor(i / 27) * 3 + Math.floor((i % 9) / 3);
const groups = [];
let currentDifficulty = 'easy';
let currentPuzzle = null;
let currentSolution = null;
let timerInterval = null;
let elapsedSeconds = 0;
let timerStarted = false;
let isPaused = false;
let isComplete = false;

for (let r = 0; r < 9; r++) groups.push(Array.from({ length: 9 }, (_, c) => r * 9 + c));
for (let c = 0; c < 9; c++) groups.push(Array.from({ length: 9 }, (_, r) => r * 9 + c));
for (let br = 0; br < 3; br++) {
  for (let bc = 0; bc < 3; bc++) {
    const group = [];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) group.push((br * 3 + r) * 9 + bc * 3 + c);
    }
    groups.push(group);
  }
}

for (let i = 0; i < 81; i++) {
  const cell = document.createElement('input');
  cell.type = 'text';
  cell.inputMode = 'numeric';
  cell.maxLength = 1;
  cell.autocomplete = 'off';
  cell.spellcheck = false;
  cell.setAttribute('aria-label', `Row ${Math.floor(i / 9) + 1}, column ${(i % 9) + 1}`);
  cell.setAttribute('aria-invalid', 'false');
  cell.addEventListener('beforeinput', event => {
    if (event.data && !/^[1-9]$/.test(event.data)) event.preventDefault();
  });
  cell.addEventListener('input', () => {
    if (cell.readOnly || isPaused || isComplete) return;
    cell.value = cell.value.replace(/[^1-9]/g, '').slice(0, 1);
    if (cell.value && !timerStarted) {
      timerStarted = true;
      startTimer();
    }
    cell.classList.toggle('user-value', !!cell.value && !cell.classList.contains('given'));
    updateConflicts();
    refreshHighlights(i);
    checkForWin();
    if (cell.value) {
      const nextCell = cells.slice(i + 1).concat(cells.slice(0, i))
        .find(next => !next.readOnly && !next.disabled && !next.value);
      if (nextCell) nextCell.focus();
    }
  });
  cell.addEventListener('focus', () => {
    cell.select();
    refreshHighlights(i);
    if (window.matchMedia('(pointer: coarse)').matches) {
      window.setTimeout(() => cell.scrollIntoView({ block: 'center', behavior: 'smooth' }), 100);
    }
  });
  cell.addEventListener('blur', () => {
    cell.classList.remove('active');
    cells.forEach(other => other.classList.remove('related'));
  });
  cell.addEventListener('keydown', event => {
    let next = i;
    if (event.key === 'ArrowRight') next = i + 1;
    else if (event.key === 'ArrowLeft') next = i - 1;
    else if (event.key === 'ArrowDown') next = i + 9;
    else if (event.key === 'ArrowUp') next = i - 9;
    else if (event.key === 'Backspace' && !cell.value) next = i - 1;
    else return;
    if (next >= 0 && next < 81) {
      event.preventDefault();
      cells[next].focus();
    }
  });
  gridEl.appendChild(cell);
  cells.push(cell);
}

function say(text, type = '') {
  msg.textContent = text;
  msg.classList.toggle('error', type === 'error');
  msg.classList.toggle('success', type === 'success');
}

function readBoard() {
  return cells.map(cell => Number(cell.value) || 0);
}

function findConflicts(board) {
  const conflicts = new Set();
  for (const group of groups) {
    const seen = new Map();
    for (const index of group) {
      const value = board[index];
      if (!value) continue;
      if (!seen.has(value)) seen.set(value, []);
      seen.get(value).push(index);
    }
    for (const indexes of seen.values()) {
      if (indexes.length > 1) indexes.forEach(index => conflicts.add(index));
    }
  }
  return conflicts;
}

function updateConflicts() {
  const conflicts = findConflicts(readBoard());
  cells.forEach((cell, index) => {
    cell.classList.toggle('bad', conflicts.has(index));
    cell.setAttribute('aria-invalid', conflicts.has(index) ? 'true' : 'false');
  });
  if (conflicts.size) {
    say('Duplicate numbers found. Check the highlighted cells in the same row, column, or 3×3 box.', 'error');
  } else if (msg.classList.contains('error') || msg.classList.contains('success')) {
    say(defaultMessage);
  }
  return conflicts;
}

function refreshHighlights(activeIndex) {
  const activeCell = cells[activeIndex];
  if (!activeCell) return;
  const value = activeCell.value;
  cells.forEach((cell, index) => {
    cell.classList.toggle('active', index === activeIndex);
    cell.classList.toggle('related', index !== activeIndex && (
      Math.floor(index / 9) === Math.floor(activeIndex / 9) ||
      index % 9 === activeIndex % 9
    ));
    cell.classList.toggle('matching', !!value && cell.value === value);
  });
}

function prepareSearch(board) {
  const row = Array(9).fill(0);
  const col = Array(9).fill(0);
  const box = Array(9).fill(0);

  for (let i = 0; i < 81; i++) {
    const value = board[i];
    if (!value) continue;
    const r = Math.floor(i / 9);
    const c = i % 9;
    const k = boxOf(i);
    const mask = 1 << value;
    if ((row[r] & mask) || (col[c] & mask) || (box[k] & mask)) return null;
    row[r] |= mask;
    col[c] |= mask;
    box[k] |= mask;
  }
  return { row, col, box };
}

function searchSolutions(board, limit = 2, saveFirst = false) {
  const masks = prepareSearch(board);
  if (!masks) return { count: 0, solution: null };
  const { row, col, box } = masks;
  let count = 0;
  let solution = null;

  function search() {
    if (count >= limit) return;

    let best = -1;
    let bestMask = 0;
    let bestCount = 10;
    for (let i = 0; i < 81; i++) {
      if (board[i]) continue;
      const r = Math.floor(i / 9);
      const c = i % 9;
      const k = boxOf(i);
      const candidates = ~(row[r] | col[c] | box[k]) & 0x3fe;
      let candidateCount = 0;
      for (let bits = candidates; bits; bits &= bits - 1) candidateCount++;
      if (candidateCount === 0) return;
      if (candidateCount < bestCount) {
        best = i;
        bestMask = candidates;
        bestCount = candidateCount;
        if (candidateCount === 1) break;
      }
    }

    if (best === -1) {
      count++;
      if (saveFirst && !solution) solution = board.slice();
      return;
    }

    const r = Math.floor(best / 9);
    const c = best % 9;
    const k = boxOf(best);
    for (let value = 1; value <= 9 && count < limit; value++) {
      const mask = 1 << value;
      if (!(bestMask & mask)) continue;
      board[best] = value;
      row[r] |= mask;
      col[c] |= mask;
      box[k] |= mask;
      search();
      board[best] = 0;
      row[r] &= ~mask;
      col[c] &= ~mask;
      box[k] &= ~mask;
    }
  }

  search();
  return { count, solution };
}

function solve(board) {
  const result = searchSolutions(board, 1, true);
  if (!result.solution) return false;
  board.splice(0, board.length, ...result.solution);
  return true;
}

function shuffle(items) {
  const result = items.slice();
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function createSolvedBoard() {
  const bands = shuffle([0, 1, 2]);
  const rows = bands.flatMap(band => shuffle([0, 1, 2]).map(row => band * 3 + row));
  const stacks = shuffle([0, 1, 2]);
  const columns = stacks.flatMap(stack => shuffle([0, 1, 2]).map(column => stack * 3 + column));
  const digits = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const transpose = Math.random() < 0.5;
  const board = [];

  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const sourceRow = transpose ? columns[c] : rows[r];
      const sourceColumn = transpose ? rows[r] : columns[c];
      const pattern = (sourceRow * 3 + Math.floor(sourceRow / 3) + sourceColumn) % 9;
      board.push(digits[pattern]);
    }
  }
  return board;
}

function generatePuzzle(difficulty) {
  const targetClues = difficultyTargets[difficulty];
  let best = null;
  let bestClueCount = 82;

  for (let attempt = 0; attempt < 7; attempt++) {
    const solution = createSolvedBoard();
    const puzzle = solution.slice();
    let clueCount = 81;

    for (const index of shuffle(Array.from({ length: 81 }, (_, i) => i))) {
      if (clueCount <= targetClues) break;
      const original = puzzle[index];
      puzzle[index] = 0;
      if (searchSolutions(puzzle.slice(), 2).count !== 1) {
        puzzle[index] = original;
      } else {
        clueCount--;
      }
    }

    if (clueCount < bestClueCount) {
      best = { puzzle: puzzle.slice(), solution, clueCount };
      bestClueCount = clueCount;
    }
    if (clueCount === targetClues) break;
  }

  return best;
}

function setTimerText() {
  const minutes = Math.floor(elapsedSeconds / 60).toString().padStart(2, '0');
  const seconds = (elapsedSeconds % 60).toString().padStart(2, '0');
  document.getElementById('timer').textContent = `${minutes}:${seconds}`;
}

function stopTimer() {
  if (timerInterval !== null) {
    window.clearInterval(timerInterval);
    timerInterval = null;
  }
}

function startTimer(reset = false) {
  stopTimer();
  if (reset) {
    elapsedSeconds = 0;
    timerStarted = false;
  }
  setTimerText();
  if (!timerStarted || isPaused || isComplete) return;
  timerInterval = window.setInterval(() => {
    elapsedSeconds++;
    setTimerText();
  }, 1000);
}

function syncPauseState() {
  cells.forEach(cell => { cell.disabled = isPaused || isComplete; });
  document.getElementById('pause-overlay').hidden = !isPaused;
  const pauseButton = document.getElementById('pause');
  pauseButton.textContent = isPaused ? 'Resume' : 'Pause';
  pauseButton.disabled = isComplete;
  document.getElementById('solve').disabled = isPaused || isComplete;
}

function beginPuzzle(puzzle, solution, difficultyLabel, statusMessage) {
  currentPuzzle = puzzle.slice();
  currentSolution = solution.slice();
  isPaused = false;
  isComplete = false;
  cells.forEach((cell, index) => {
    const value = puzzle[index];
    cell.value = value ? String(value) : '';
    cell.readOnly = !!value;
    cell.classList.remove('given', 'user-value', 'solved', 'bad', 'matching', 'active', 'related');
    if (value) cell.classList.add('given');
    cell.setAttribute('aria-invalid', 'false');
  });
  document.getElementById('difficulty-label').textContent = difficultyLabel.toUpperCase();
  updateDifficultyButtons();
  say(statusMessage);
  startTimer(true);
  syncPauseState();
}

function updateDifficultyButtons() {
  document.querySelectorAll('.difficulty-option').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.difficulty === currentDifficulty));
  });
}

function startNewPuzzle(difficulty = currentDifficulty) {
  currentDifficulty = difficulty;
  say(`Creating a fresh ${difficultyNames[difficulty].toLowerCase()} puzzle…`);
  const generated = generatePuzzle(difficulty);
  if (!generated || searchSolutions(generated.puzzle.slice(), 2).count !== 1) {
    say('We couldn’t create a verified puzzle. Please try again.', 'error');
    return;
  }
  beginPuzzle(
    generated.puzzle,
    generated.solution,
    difficultyNames[difficulty],
    `${difficultyNames[difficulty]} puzzle ready. Fill the empty squares.`
  );
}

function isCompleteValidSolution(board, original) {
  return board.every(value => value >= 1 && value <= 9) &&
    findConflicts(board).size === 0 &&
    original.every((value, index) => !value || board[index] === value);
}

function checkForWin() {
  const board = readBoard();
  if (board.some(value => value === 0)) return false;
  const conflicts = updateConflicts();
  if (conflicts.size) return false;
  if (!isCompleteValidSolution(board, currentPuzzle || Array(81).fill(0))) return false;
  if (currentSolution && board.some((value, index) => value !== currentSolution[index])) return false;
  isComplete = true;
  stopTimer();
  syncPauseState();
  say(`Puzzle complete — beautifully done! Time: ${document.getElementById('timer').textContent}.`, 'success');
  return true;
}

function togglePause() {
  if (isComplete) return;
  isPaused = !isPaused;
  if (isPaused) {
    stopTimer();
  } else {
    startTimer();
  }
  syncPauseState();
}

document.getElementById('solve').addEventListener('click', () => {
  const board = readBoard();
  const conflicts = updateConflicts();
  if (conflicts.size) return;

  const original = board.slice();
  if (!solve(board)) {
    say('This puzzle has no solution. Check the numbers you entered and try again.', 'error');
    return;
  }
  if (!isCompleteValidSolution(board, original)) {
    say('We couldn’t verify a correct solution for this puzzle. Please try again.', 'error');
    return;
  }

  board.forEach((value, index) => {
    if (!original[index]) {
      cells[index].value = String(value);
      cells[index].classList.add('solved');
      cells[index].classList.remove('user-value', 'bad');
    }
  });
  isComplete = true;
  stopTimer();
  syncPauseState();
  say(`Solved successfully. Your completed grid is valid. Time: ${document.getElementById('timer').textContent}.`, 'success');
});

document.getElementById('clear').addEventListener('click', () => {
  currentPuzzle = null;
  currentSolution = null;
  timerStarted = false;
  isPaused = false;
  isComplete = false;
  cells.forEach(cell => {
    cell.value = '';
    cell.readOnly = false;
    cell.disabled = false;
    cell.classList.remove('solved', 'given', 'user-value', 'bad', 'matching', 'active', 'related');
    cell.setAttribute('aria-invalid', 'false');
  });
  document.getElementById('difficulty-label').textContent = 'CUSTOM';
  document.getElementById('pause-overlay').hidden = true;
  say('Grid cleared. Enter a puzzle or start a new game.');
  startTimer(true);
  syncPauseState();
  cells[0].focus();
});

document.getElementById('example').addEventListener('click', () => {
  const puzzleText = '530070000600195000098000060800060003400803001700020006060000280000419005000080079';
  const puzzle = Array.from(puzzleText, digit => Number(digit));
  const result = searchSolutions(puzzle.slice(), 1, true);
  if (!result.solution) {
    say('The example puzzle could not be verified. Please try again.', 'error');
    return;
  }
  beginPuzzle(puzzle, result.solution, 'Example', 'Example puzzle ready. Fill the empty squares.');
});

document.getElementById('new-game').addEventListener('click', () => startNewPuzzle());
document.querySelectorAll('.difficulty-option').forEach(button => {
  button.addEventListener('click', () => startNewPuzzle(button.dataset.difficulty));
});
document.getElementById('pause').addEventListener('click', togglePause);
document.getElementById('overlay-resume').addEventListener('click', togglePause);

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const toggle = document.getElementById('theme-toggle');
  const label = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
  toggle.setAttribute('aria-label', label);
  toggle.title = label;
  document.querySelector('meta[name="theme-color"]').content = theme === 'dark' ? '#171a20' : '#fffaf0';
}

let initialTheme = 'light';
try {
  const savedTheme = window.localStorage.getItem('sudoku-studio-theme');
  if (savedTheme === 'light' || savedTheme === 'dark') initialTheme = savedTheme;
} catch (error) {
  console.warn('Unable to read the saved theme preference.', error);
}
applyTheme(initialTheme);

document.getElementById('theme-toggle').addEventListener('click', () => {
  const nextTheme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  applyTheme(nextTheme);
  try {
    window.localStorage.setItem('sudoku-studio-theme', nextTheme);
  } catch (error) {
    console.warn('Unable to save the theme preference.', error);
  }
});

startNewPuzzle();
