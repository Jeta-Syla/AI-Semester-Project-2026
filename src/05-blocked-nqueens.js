const EXAMPLE = {
  name: "Shembulli i benchmark-ut, n = 4",
  n: 4,
  blocks: [[0, 0], [1, 1], [3, 2]],
};

const LARGER = {
  name: "n = 8 me katër katrorë të bllokuar",
  n: 8,
  blocks: [[0, 1], [2, 2], [5, 5], [7, 7]],
};

function blockKey(row, col) {
  return `${row},${col}`;
}

function blockSet(blocks) {
  return new Set(blocks.map(([row, col]) => blockKey(row, col)));
}

function attacks(row, col, cols) {
  for (let prev = 0; prev < cols.length; prev++) {
    if (cols[prev] === col) return true;
    if (Math.abs(row - prev) === Math.abs(col - cols[prev])) return true;
  }
  return false;
}

function legal(row, col, cols, blocks) {
  if (blocks.has(blockKey(row, col))) return false;
  return !attacks(row, col, cols);
}

function heuristicZero() {
  return 0;
}

function heuristicRemaining(cols, blocks, n) {
  for (let row = cols.length; row < n; row++) {
    let open = false;
    for (let col = 0; col < n; col++) {
      if (legal(row, col, cols, blocks)) {
        open = true;
        break;
      }
    }
    if (!open) return Infinity;
  }
  return n - cols.length;
}

function heuristicFreeSquares(cols, blocks, n) {
  let free = 0;
  for (let row = cols.length; row < n; row++) {
    for (let col = 0; col < n; col++) {
      if (legal(row, col, cols, blocks)) free += 1;
    }
  }
  return free;
}

function better(a, b) {
  if (a.f !== b.f) return a.f < b.f;
  if (a.g !== b.g) return a.g > b.g;
  return a.id < b.id;
}

function createHeap() {
  const data = [];

  function lift(index) {
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (!better(data[index], data[parent])) break;
      [data[index], data[parent]] = [data[parent], data[index]];
      index = parent;
    }
  }

  function sink(index) {
    for (;;) {
      let best = index;
      const left = index * 2 + 1;
      const right = left + 1;
      if (left < data.length && better(data[left], data[best])) best = left;
      if (right < data.length && better(data[right], data[best])) best = right;
      if (best === index) break;
      [data[index], data[best]] = [data[best], data[index]];
      index = best;
    }
  }

  return {
    push(node) {
      data.push(node);
      lift(data.length - 1);
    },
    pop() {
      const top = data[0];
      const last = data.pop();
      if (data.length > 0) {
        data[0] = last;
        sink(0);
      }
      return top;
    },
    get size() {
      return data.length;
    },
  };
}

function solveAstar(n, blocks, heuristic) {
  const blocked = blockSet(blocks);
  const open = createHeap();
  let nextId = 0;
  let expanded = 0;
  let generated = 0;
  let maxExcess = 0;
  const started = Date.now();

  function consider(cols) {
    const g = cols.length;
    const h = heuristic(cols, blocked, n);
    const remaining = n - g;
    if (h !== Infinity && h > remaining) maxExcess = Math.max(maxExcess, h - remaining);
    return { cols, g, h, f: g + h, id: nextId++ };
  }

  open.push(consider([]));
  generated += 1;

  while (open.size > 0) {
    const node = open.pop();
    expanded += 1;
    if (node.h === Infinity) continue;
    if (node.g === n) {
      return {
        solved: true,
        cols: node.cols,
        expanded,
        generated,
        maxExcess,
        milliseconds: Date.now() - started,
      };
    }

    const row = node.g;
    for (let col = 0; col < n; col++) {
      if (!legal(row, col, node.cols, blocked)) continue;
      open.push(consider(node.cols.concat(col)));
      generated += 1;
    }
  }

  return {
    solved: false,
    cols: [],
    expanded,
    generated,
    maxExcess,
    milliseconds: Date.now() - started,
  };
}

function validSolution(n, blocks, cols) {
  if (cols.length !== n) return false;
  const blocked = blockSet(blocks);
  const seen = new Set();
  for (let row = 0; row < n; row++) {
    const col = cols[row];
    if (col < 0 || col >= n || seen.has(col) || blocked.has(blockKey(row, col))) return false;
    seen.add(col);
    for (let prev = 0; prev < row; prev++) {
      if (Math.abs(row - prev) === Math.abs(col - cols[prev])) return false;
    }
  }
  return true;
}

function drawBoard(n, blocks, cols) {
  const blocked = blockSet(blocks);
  const lines = [];
  for (let row = 0; row < n; row++) {
    const cells = [];
    for (let col = 0; col < n; col++) {
      if (cols[row] === col) cells.push("Q");
      else if (blocked.has(blockKey(row, col))) cells.push("#");
      else cells.push(".");
    }
    lines.push(cells.join(" "));
  }
  return lines.join("\n");
}

function queenFacts(cols) {
  return cols.map((col, row) => `queen(${row + 1},${col + 1})`).join(". ") + ".";
}

const HEURISTICS = [
  {
    id: "H1",
    title: "h = 0",
    detail: "Nuk vlerëson asgjë për të ardhmen. A* kthehet në uniform-cost dhe ecën nivel pas niveli.",
    fn: heuristicZero,
  },
  {
    id: "H2",
    title: "h = mbretëreshat që mbeten",
    detail: "Çdo hap vendos një mbretëreshë dhe kushton 1. Mbeten saktësisht n − g hapa, përveç kur një rresht s'ka më katror; atëherë h = pafund.",
    fn: heuristicRemaining,
  },
  {
    id: "H3",
    title: "h = katrorët e lirë që mbeten",
    detail: "Numëron çdo katror të ligjshëm në rreshtat e ardhshëm. Ky numër shpesh është më i madh se hapat që mbeten.",
    fn: heuristicFreeSquares,
  },
];

function runInstance(instance) {
  console.log(`--- ${instance.name} ---`);
  console.log(`Bllokime 0-based: ${instance.blocks.map(([row, col]) => `(${row},${col})`).join(", ")}`);
  console.log("");
  const results = HEURISTICS.map((heuristic) => {
    const result = solveAstar(instance.n, instance.blocks, heuristic.fn);
    const ok = result.solved && validSolution(instance.n, instance.blocks, result.cols);
    return { heuristic, result, ok };
  });

  for (const item of results) {
    const { heuristic, result, ok } = item;
    console.log(`${heuristic.id}. ${heuristic.title}`);
    console.log(`  ${heuristic.detail}`);
    console.log(
      `  U gjet: ${result.solved}. E vlefshme: ${ok}. Nyje të zgjeruara: ${result.expanded}. ` +
        `Të krijuara: ${result.generated}. Koha: ${result.milliseconds} ms.`
    );
    console.log(`  Tejkalimi maksimal i kostos së mbetur (h − (n − g)): ${result.maxExcess}.`);
    if (result.solved) console.log(`  ${queenFacts(result.cols)}`);
    console.log("");
  }

  const found = results.find((item) => item.ok);
  if (found) {
    console.log(drawBoard(instance.n, instance.blocks, found.result.cols));
    console.log("");
  }
  return results;
}

function printModel() {
  console.log("========================================");
  console.log("1. BLOCKED N-QUEENS  (A*)");
  console.log("========================================");
  console.log("");
  console.log("Tabela n×n, n mbretëresha. Disa katrorë janë të bllokuar.");
  console.log("Dy mbretëresha nuk guxojnë të jenë në të njëjtin rresht, kolonë ose diagonal.");
  console.log("");
  console.log("--- Modeli ---");
  console.log("Gjendja: kolonat e mbretëreshave të vendosura në rreshtat 0, 1, ..., k−1.");
  console.log("Veprimi: vendos mbretëreshën e rreshtit tjetër në një kolonë të ligjshme.");
  console.log("Kostoja g: sa mbretëresha janë vendosur. Çdo vendosje kushton 1.");
  console.log("Qëllimi: g = n, pa sulme dhe pa katror të bllokuar.");
  console.log("f(nyje) = g + h. A* zgjeron nyjen me f më të vogël.");
  console.log("");
  console.log("--- Tri heuristikat ---");
  for (const heuristic of HEURISTICS) {
    console.log(`${heuristic.id}. ${heuristic.title}. ${heuristic.detail}`);
  }
  console.log("");
  console.log("Heuristika është admissible kur h nuk e kalon koston e vërtetë të mbetur.");
  console.log("Këtu kostoja e vërtetë, kur zgjidhja ekziston, është saktësisht n − g.");
  console.log("");
}

function run() {
  printModel();
  const small = runInstance(EXAMPLE);
  const large = runInstance(LARGER);

  console.log("--- Çfarë tregojnë rezultatet ---");
  for (const item of small) {
    const admissible = item.result.maxExcess === 0;
    console.log(
      `${item.heuristic.id} te n = 4: tejkalimi ${item.result.maxExcess}, ` +
        `nyje ${item.result.expanded}. ${admissible ? "Nuk e kalon koston e mbetur." : "E kalon koston e mbetur."}`
    );
  }
  console.log("");
  const h2 = large.find((item) => item.heuristic.id === "H2");
  const h1 = large.find((item) => item.heuristic.id === "H1");
  console.log("Heuristika admissible që propozoj është H2, h = mbretëreshat që mbeten.");
  console.log("Arsyeja nga matjet: H1 dhe H2 kanë tejkalim 0, prandaj të dyja janë admissible.");
  console.log("H3 ka tejkalim më të madh se 0 që te gjendja boshe, sepse numëron katrorë, jo hapa.");
  console.log(
    `Ndër të admissible-at, H2 e ngushton kërkimin: te n = 8 zgjeron ${h2.result.expanded} nyje, ` +
      `kurse H1 zgjeron ${h1.result.expanded}.`
  );
  console.log("H2 është edhe e saktë në nyjet që kanë vazhdim: h = n − g = h*.");
}

if (require.main === module) run();

module.exports = { run, solveAstar, validSolution, HEURISTICS, EXAMPLE, LARGER };
