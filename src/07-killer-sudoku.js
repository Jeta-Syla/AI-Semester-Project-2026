const SOURCE = [
  5, 3, 4, 6, 7, 8, 9, 1, 2,
  6, 7, 2, 1, 9, 5, 3, 4, 8,
  1, 9, 8, 3, 4, 2, 5, 6, 7,
  8, 5, 9, 7, 6, 1, 4, 2, 3,
  4, 2, 6, 8, 5, 3, 7, 9, 1,
  7, 1, 3, 9, 2, 4, 8, 5, 6,
  9, 6, 1, 5, 3, 7, 2, 8, 4,
  2, 8, 7, 4, 1, 9, 6, 3, 5,
  3, 4, 5, 2, 8, 6, 1, 7, 9,
];

function buildCages() {
  const cages = [];
  for (let row = 0; row < 9; row++) {
    for (let start = 0; start < 9; start += 3) {
      const cells = [row * 9 + start, row * 9 + start + 1, row * 9 + start + 2];
      cages.push({
        cells,
        sum: cells.reduce((total, cell) => total + SOURCE[cell], 0),
      });
    }
  }
  return cages;
}

const CAGES = buildCages();

function boxIndex(cell) {
  const row = Math.floor(cell / 9);
  const col = cell % 9;
  return Math.floor(row / 3) * 3 + Math.floor(col / 3);
}

function emptyCageState() {
  return CAGES.map(() => ({ filled: 0, sum: 0, used: new Array(10).fill(false) }));
}

function canPlace(grid, rowUsed, colUsed, boxUsed, cageState, cellCage, cell, digit) {
  const row = Math.floor(cell / 9);
  const col = cell % 9;
  if (rowUsed[row][digit] || colUsed[col][digit] || boxUsed[boxIndex(cell)][digit]) return false;

  const cage = CAGES[cellCage[cell]];
  const state = cageState[cellCage[cell]];
  if (state.used[digit]) return false;
  const nextSum = state.sum + digit;
  if (nextSum > cage.sum) return false;
  const left = cage.cells.length - state.filled - 1;
  if (left === 0) return nextSum === cage.sum;

  let low = 0;
  let high = 0;
  let takenLow = 0;
  let takenHigh = 0;
  for (let value = 1; value <= 9 && (takenLow < left || takenHigh < left); value++) {
    if (value === digit || state.used[value]) continue;
    if (takenLow < left) {
      low += value;
      takenLow += 1;
    }
  }
  for (let value = 9; value >= 1 && takenHigh < left; value--) {
    if (value === digit || state.used[value]) continue;
    high += value;
    takenHigh += 1;
  }
  return nextSum + low <= cage.sum && nextSum + high >= cage.sum;
}

function solveCsp() {
  const cellCage = new Array(81);
  CAGES.forEach((cage, index) => {
    for (const cell of cage.cells) cellCage[cell] = index;
  });
  const grid = new Array(81).fill(0);
  const rowUsed = Array.from({ length: 9 }, () => new Array(10).fill(false));
  const colUsed = Array.from({ length: 9 }, () => new Array(10).fill(false));
  const boxUsed = Array.from({ length: 9 }, () => new Array(10).fill(false));
  const cageState = emptyCageState();
  let nodes = 0;
  const started = Date.now();

  function place(cell, digit) {
    const row = Math.floor(cell / 9);
    const col = cell % 9;
    grid[cell] = digit;
    rowUsed[row][digit] = true;
    colUsed[col][digit] = true;
    boxUsed[boxIndex(cell)][digit] = true;
    const state = cageState[cellCage[cell]];
    state.filled += 1;
    state.sum += digit;
    state.used[digit] = true;
  }

  function undo(cell, digit) {
    const row = Math.floor(cell / 9);
    const col = cell % 9;
    grid[cell] = 0;
    rowUsed[row][digit] = false;
    colUsed[col][digit] = false;
    boxUsed[boxIndex(cell)][digit] = false;
    const state = cageState[cellCage[cell]];
    state.filled -= 1;
    state.sum -= digit;
    state.used[digit] = false;
  }

  function options(cell) {
    const values = [];
    for (let digit = 1; digit <= 9; digit++) {
      if (canPlace(grid, rowUsed, colUsed, boxUsed, cageState, cellCage, cell, digit)) values.push(digit);
    }
    return values;
  }

  function search() {
    nodes += 1;
    let chosen = -1;
    let chosenValues = null;
    for (let cell = 0; cell < 81; cell++) {
      if (grid[cell] !== 0) continue;
      const values = options(cell);
      if (values.length === 0) return false;
      if (!chosenValues || values.length < chosenValues.length) {
        chosen = cell;
        chosenValues = values;
        if (values.length === 1) break;
      }
    }
    if (chosen === -1) return true;

    for (const digit of chosenValues) {
      place(chosen, digit);
      if (search()) return true;
      undo(chosen, digit);
    }
    return false;
  }

  const solved = search();
  return { solved, grid, nodes, milliseconds: Date.now() - started };
}

function violates(grid) {
  let score = 0;
  for (let row = 0; row < 9; row++) {
    const seen = new Set();
    for (let col = 0; col < 9; col++) {
      const value = grid[row * 9 + col];
      if (value === 0 || seen.has(value)) score += 1;
      seen.add(value);
    }
  }
  for (let col = 0; col < 9; col++) {
    const seen = new Set();
    for (let row = 0; row < 9; row++) {
      const value = grid[row * 9 + col];
      if (value === 0 || seen.has(value)) score += 1;
      seen.add(value);
    }
  }
  for (let boxRow = 0; boxRow < 3; boxRow++) {
    for (let boxCol = 0; boxCol < 3; boxCol++) {
      const seen = new Set();
      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 3; col++) {
          const value = grid[(boxRow * 3 + row) * 9 + (boxCol * 3 + col)];
          if (value === 0 || seen.has(value)) score += 1;
          seen.add(value);
        }
      }
    }
  }
  for (const cage of CAGES) {
    const seen = new Set();
    let sum = 0;
    for (const cell of cage.cells) {
      const value = grid[cell];
      if (value === 0 || seen.has(value)) score += 1;
      seen.add(value);
      sum += value;
    }
    if (sum !== cage.sum) score += Math.abs(sum - cage.sum);
  }
  return score;
}

function formatGrid(grid) {
  const lines = [];
  for (let row = 0; row < 9; row++) {
    const cells = [];
    for (let col = 0; col < 9; col++) {
      cells.push(String(grid[row * 9 + col]));
      if (col === 2 || col === 5) cells.push("|");
    }
    lines.push(cells.join(" "));
    if (row === 2 || row === 5) lines.push("------+-------+------");
  }
  return lines.join("\n");
}

function formatCages() {
  return CAGES.map((cage, index) => {
    const cells = cage.cells
      .map((cell) => `(${Math.floor(cell / 9) + 1},${(cell % 9) + 1})`)
      .join(" ");
    return `  kafaz ${index + 1}: ${cells} = ${cage.sum}`;
  }).join("\n");
}

function run() {
  console.log("========================================");
  console.log("3. KILLER SUDOKU  (CSP)");
  console.log("========================================");
  console.log("");
  console.log("--- Modeli ---");
  console.log("Variablat: 81 qelizat.");
  console.log("Domeni: {1,2,3,4,5,6,7,8,9} për çdo qelizë. Fillimi është tabelë boshe.");
  console.log("Kufizimet:");
  console.log("  1. Rreshti, kolona dhe kutia 3×3 janë alldifferent.");
  console.log("  2. Çdo kafaz është alldifferent.");
  console.log("  3. Shifrat e kafazit kanë shumën e dhënë.");
  console.log("");
  console.log("--- Funksioni objektiv ---");
  console.log("f = shifra të përsëritura + sa larg është shuma e kafazit nga shuma e kërkuar.");
  console.log("Zgjidhja ka f = 0.");
  console.log("");
  console.log("Instanca: 27 kafaze me nga 3 qeliza. Kafazet mbulojnë të gjithë tabelën.");
  console.log(formatCages());
  console.log("");
  console.log("CSP: backtracking me forward checking dhe MRV.");
  console.log("Zgjidhet qeliza me më pak shifra të ligjshme. Shifra që e thyen rreshtin,");
  console.log("kolonën, kutinë, kafazin ose shumën nuk provohet. Nëse dega dështon, shifra fshihet.");
  console.log("");

  const result = solveCsp();
  if (!result.solved) {
    console.log(`Nuk u gjet zgjidhje. Nyje: ${result.nodes}. Koha: ${result.milliseconds} ms.`);
    return;
  }
  console.log(formatGrid(result.grid));
  console.log("");
  console.log(`f = ${violates(result.grid)}.`);
  console.log(`Nyje: ${result.nodes}. Koha: ${result.milliseconds} ms.`);
}

if (require.main === module) run();

module.exports = { run, solveCsp, violates, CAGES };
