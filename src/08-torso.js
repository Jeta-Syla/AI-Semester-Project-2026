const { spawnSync } = require("child_process");
const path = require("path");

const EXAMPLE_EDGES = [
  [0, 1],
  [0, 2],
  [1, 6],
  [2, 8],
  [3, 8],
  [3, 9],
  [4, 5],
  [4, 6],
  [4, 7],
];

const EXAMPLE_PERM = [0, 1, 2, 4, 5, 3, 6, 8, 9, 7];
const EXAMPLE_T = 6;

function graphSize(edges) {
  return edges.reduce((max, [a, b]) => Math.max(max, a, b), 0) + 1;
}

function widerGraph() {
  const n = 1357;
  const edges = [];
  for (let node = 0; node < n - 1; node++) edges.push([node, node + 1]);
  for (let node = 0; node < n - 8; node += 8) edges.push([node, node + 8]);
  return { n, edges };
}

function decisionVector(perm, t) {
  return perm.concat(t);
}

function validDecisionVector(vector, n) {
  if (vector.length !== n + 1) return false;
  const nodes = vector.slice(0, n);
  const threshold = vector[n];
  if (!Number.isInteger(threshold) || threshold < 0 || threshold >= n) return false;
  const seen = new Set(nodes);
  if (seen.size !== n) return false;
  for (const node of nodes) {
    if (!Number.isInteger(node) || node < 0 || node >= n) return false;
  }
  return true;
}

function tradeoffVectors(perm, profile, n) {
  const bestT = new Map();
  for (let t = 0; t < n; t++) {
    const width = profile.widthBySize[n - t - 1];
    const current = bestT.get(width);
    if (current === undefined || t < current) bestT.set(width, t);
  }
  return [...bestT.entries()]
    .sort((a, b) => a[1] - b[1])
    .slice(0, 20)
    .map(([width, t]) => ({
      width,
      size: n - t,
      t,
      decisionVector: decisionVector(perm, t),
    }));
}

function elimination(n, edges, perm) {
  const position = new Array(n);
  perm.forEach((vertex, index) => {
    position[vertex] = index;
  });
  const adjacent = Array.from({ length: n }, () => new Set());
  for (const [a, b] of edges) {
    adjacent[a].add(b);
    adjacent[b].add(a);
  }

  for (const vertex of perm) {
    const later = [];
    for (const other of adjacent[vertex]) {
      if (position[other] > position[vertex]) later.push(other);
    }
    for (let left = 0; left < later.length; left++) {
      for (let right = left + 1; right < later.length; right++) {
        adjacent[later[left]].add(later[right]);
        adjacent[later[right]].add(later[left]);
      }
    }
  }

  const outdegree = new Array(n).fill(0);
  for (let vertex = 0; vertex < n; vertex++) {
    for (const other of adjacent[vertex]) {
      if (position[other] > position[vertex]) outdegree[vertex] += 1;
    }
  }

  const widthBySize = [];
  let width = 0;
  for (let size = 1; size <= n; size++) {
    width = Math.max(width, outdegree[perm[n - size]]);
    widthBySize.push(width);
  }
  return { outdegree, widthBySize };
}

function scalar(profile) {
  return profile.widthBySize.reduce((sum, width) => sum + width, 0);
}

function objectivePoints(profile, n) {
  const points = [];
  for (let t = 0; t < n; t++) {
    points.push({ width: profile.widthBySize[n - t - 1], t });
  }
  return points;
}

function hypervolume(points, refWidth, refT) {
  const front = points.filter(
    (point) =>
      point.width < refWidth &&
      point.t < refT &&
      !points.some(
        (other) =>
          other !== point &&
          other.width <= point.width &&
          other.t <= point.t &&
          (other.width < point.width || other.t < point.t)
      )
  );
  front.sort((a, b) => a.width - b.width || a.t - b.t);
  let score = 0;
  for (let index = 0; index < front.length; index++) {
    const nextWidth = index + 1 < front.length ? front[index + 1].width : refWidth;
    score += (nextWidth - front[index].width) * (refT - front[index].t);
  }
  return score;
}

function pareto(points) {
  return points.filter((point) => {
    return !points.some(
      (other) =>
        other !== point &&
        other.size >= point.size &&
        other.width <= point.width &&
        (other.size > point.size || other.width < point.width)
    );
  });
}

function pointsOf(perm, profile) {
  return profile.widthBySize.map((width, index) => ({
    size: index + 1,
    width,
    perm,
  }));
}

function shuffled(n, random) {
  const perm = Array.from({ length: n }, (_, index) => index);
  for (let index = n - 1; index > 0; index--) {
    const swap = Math.floor(random() * (index + 1));
    [perm[index], perm[swap]] = [perm[swap], perm[index]];
  }
  return perm;
}

function swapCopy(perm, left, right) {
  const next = perm.slice();
  [next[left], next[right]] = [next[right], next[left]];
  return next;
}

function degreeOrder(n, edges, random, rclSize) {
  const adjacent = Array.from({ length: n }, () => new Set());
  for (const [a, b] of edges) {
    adjacent[a].add(b);
    adjacent[b].add(a);
  }
  const alive = new Set(Array.from({ length: n }, (_, index) => index));
  const degree = adjacent.map((neighbors) => neighbors.size);
  const perm = [];
  while (alive.size > 0) {
    const ranked = [...alive].sort((a, b) => degree[a] - degree[b] || a - b);
    const pool = ranked.slice(0, Math.min(rclSize, ranked.length));
    const pick = pool[Math.floor(random() * pool.length)];
    perm.push(pick);
    alive.delete(pick);
    for (const other of adjacent[pick]) {
      if (alive.has(other)) degree[other] -= 1;
    }
  }
  return perm;
}

function hillClimb(n, edges, random, steps, start) {
  let perm = start ? start.slice() : shuffled(n, random);
  let profile = elimination(n, edges, perm);
  let score = scalar(profile);
  let accepted = 0;
  for (let step = 0; step < steps; step++) {
    const left = Math.floor(random() * n);
    let right = Math.floor(random() * (n - 1));
    if (right >= left) right += 1;
    const candidate = swapCopy(perm, left, right);
    const nextProfile = elimination(n, edges, candidate);
    const nextScore = scalar(nextProfile);
    if (nextScore < score) {
      perm = candidate;
      profile = nextProfile;
      score = nextScore;
      accepted += 1;
    }
  }
  return { perm, profile, score, accepted };
}

function grasp(n, edges, random, builds, steps) {
  let best = null;
  for (let build = 0; build < builds; build++) {
    const seed = degreeOrder(n, edges, random, 3);
    const climbed = hillClimb(n, edges, random, steps, seed);
    if (!best || climbed.score < best.score) best = climbed;
  }
  return best;
}

function anneal(n, edges, random, steps, start) {
  let perm = start ? start.slice() : shuffled(n, random);
  let profile = elimination(n, edges, perm);
  let score = scalar(profile);
  let best = { perm: perm.slice(), profile, score };
  let accepted = 0;
  for (let step = 0; step < steps; step++) {
    const temperature = 3 * (1 - step / steps) + 0.05;
    const left = Math.floor(random() * n);
    let right = Math.floor(random() * (n - 1));
    if (right >= left) right += 1;
    const candidate = swapCopy(perm, left, right);
    const nextProfile = elimination(n, edges, candidate);
    const nextScore = scalar(nextProfile);
    const delta = nextScore - score;
    if (delta <= 0 || random() < Math.exp(-delta / temperature)) {
      perm = candidate;
      profile = nextProfile;
      score = nextScore;
      accepted += 1;
      if (score < best.score) best = { perm: perm.slice(), profile, score };
    }
  }
  return { ...best, accepted };
}

function createRandom(seed) {
  let state = seed;
  return function random() {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

function bestBySize(archive) {
  const best = new Map();
  for (const point of archive) {
    const current = best.get(point.size);
    if (!current || point.width < current) best.set(point.size, point.width);
  }
  return [...best.entries()].sort((a, b) => a[0] - b[0]);
}

function frontScore(profile, n) {
  return hypervolume(objectivePoints(profile, n), n, n);
}

function showScore(score) {
  return (-score).toLocaleString("en-US");
}

function searchGraph(name, n, edges) {
  console.log(`--- ${name}, ${n} nyje, ${edges.length} brinjë ---`);
  const random = createRandom(20260312);
  const start = n <= 40 ? shuffled(n, random) : Array.from({ length: n }, (_, index) => index);
  const startProfile = elimination(n, edges, start);
  const startScore = frontScore(startProfile, n);

  const greedyPerm = degreeOrder(n, edges, () => 0, 1);
  const greedyProfile = elimination(n, edges, greedyPerm);
  const greedyScore = frontScore(greedyProfile, n);

  const climbStarted = Date.now();
  const climbed = hillClimb(n, edges, random, n > 40 ? 8 : 40, greedyPerm);
  const climbScore = frontScore(climbed.profile, n);
  const climbTime = Date.now() - climbStarted;

  const graspStarted = Date.now();
  const grasped = grasp(n, edges, random, n > 40 ? 3 : 6, n > 40 ? 6 : 20);
  const graspScore = frontScore(grasped.profile, n);
  const graspTime = Date.now() - graspStarted;

  const annealStarted = Date.now();
  const cooled = anneal(n, edges, random, n > 40 ? 12 : 40, grasped.perm);
  const annealScore = frontScore(cooled.profile, n);
  const annealTime = Date.now() - annealStarted;

  const archive = [
    ...pointsOf(start, startProfile),
    ...pointsOf(greedyPerm, greedyProfile),
    ...pointsOf(climbed.perm, climbed.profile),
    ...pointsOf(grasped.perm, grasped.profile),
    ...pointsOf(cooled.perm, cooled.profile),
  ];
  const front = pareto(archive);
  const summary = bestBySize(front);
  const finalScore = Math.max(startScore, greedyScore, climbScore, graspScore, annealScore);

  console.log(`Score i rastësishëm: ${showScore(startScore)}. Shuma e gjerësive: ${scalar(startProfile)}.`);
  console.log(`Score pas heuristikës min-degree: ${showScore(greedyScore)}.`);
  console.log(`Hill climbing nga heuristika: score ${showScore(climbScore)}, përmirësime ${climbed.accepted}, ${climbTime} ms.`);
  console.log(`GRASP + hill climbing: score ${showScore(graspScore)}, ${graspTime} ms.`);
  console.log(`Simulated annealing nga GRASP: score ${showScore(annealScore)}, pranime ${cooled.accepted}, ${annealTime} ms.`);
  const ranked = [
    { perm: start, profile: startProfile, score: startScore },
    { perm: greedyPerm, profile: greedyProfile, score: greedyScore },
    { perm: climbed.perm, profile: climbed.profile, score: climbScore },
    { perm: grasped.perm, profile: grasped.profile, score: graspScore },
    { perm: cooled.perm, profile: cooled.profile, score: annealScore },
  ].sort((a, b) => b.score - a.score);
  const best = ranked[0];
  const vectors = tradeoffVectors(best.perm, best.profile, n);

  console.log(`Score: ${showScore(finalScore)}.`);
  console.log("Pika të pandominuara (madhësia e torsos, gjerësia):");
  console.log(summary.map(([size, width]) => `  madhësia ${size}, gjerësia ${width}`).join("\n"));
  console.log("Formati i decision vector: [p1, p2, ..., pn, t]");
  vectors.forEach((item, index) => {
    const ok = validDecisionVector(item.decisionVector, n);
    console.log(
      `  Vektori ${index + 1}: gjatësia ${item.decisionVector.length} = ${n} + t, ` +
        `t = ${item.t}, madhësia ${item.size}, gjerësia ${item.width}, format i vlefshëm: ${ok}.`
    );
    if (n <= 40) console.log(`  [${item.decisionVector.join(", ")}]`);
  });
  console.log("");
  return { startScore, finalScore, summary, vectors, perm: best.perm };
}

function run() {
  console.log("========================================");
  console.log("4. TORSO DECOMPOSITIONS  (local search)");
  console.log("========================================");
  console.log("");
  console.log("--- Modeli ---");
  console.log("Hyrja është një graf i lidhur. Zgjidhja është një permutacion i nyjeve dhe një prag t.");
  console.log("Brinja {u,v} orientohet nga ai që del më parë te ai që del më vonë.");
  console.log("Kur një nyje ka dy fqinjë më vonë në rend, ata fqinjë lidhen me brinjë të re.");
  console.log("Torso është n − t nyjet e fundit. Madhësia duhet të jetë e madhe, pra t i vogël.");
  console.log("Gjerësia është outdegree-i më i madh i një nyjeje brenda torsos, bashkë me brinjët e reja.");
  console.log("");
  console.log("--- Dy objektivat ---");
  console.log("Maksimizo madhësinë n − t. Minimizo gjerësinë.");
  console.log("Score i garës është minus hypervolume i (gjerësi, t) kundrejt pikës (n, n).");
  console.log("Del negativ në të tri instancat. Sa më shumë në minus, aq më i mirë është rezultati.");
  console.log("Lejohen 20 decision vectors. Formati i secilit është [p1, p2, ..., pn, t].");
  console.log("");
  console.log("Metodat, me radhë:");
  console.log("  1. GRASP. Ndërtim i pangopur: nyja me shkallë të vogël zgjidhet rastësisht nga grupi më i mirë.");
  console.log("  2. Hill climbing. Nis nga GRASP. Zhvendosja mbahet vetëm kur fronti përmirësohet.");
  console.log("  3. Simulated annealing. E njëjta lëvizje. Një përkeqësim i vogël pranohet me gjasë që bie me temperaturën.");
  console.log("  4. Algoritëm evolutiv. Çelësat thyejnë barazitë. Kryqëzimi është uniform, mutacioni ndërron një pjesë.");
  console.log("  5. Rrjet nervor. Shkalla, mbushja dhe shkalla e fqinjëve kalojnë në 4 nyje. Peshat stërviten me evolution strategy.");
  console.log("");

  const n = graphSize(EXAMPLE_EDGES);
  const example = elimination(n, EXAMPLE_EDGES, EXAMPLE_PERM);
  const exampleWidth = example.widthBySize[n - EXAMPLE_T - 1];
  const exampleVector = decisionVector(EXAMPLE_PERM, EXAMPLE_T);
  console.log("--- Shembulli i përshkrimit ---");
  console.log("Decision vector = [p1, p2, ..., pn, t]. n numrat e parë janë permutacion, i fundit është t.");
  console.log(`[${exampleVector.join(", ")}]`);
  console.log(
    `Gjatësia ${exampleVector.length} = ${n} nyje + t. t = ${EXAMPLE_T}. ` +
      `Madhësia ${n - EXAMPLE_T}. Gjerësia ${exampleWidth}. ` +
      `Format i vlefshëm: ${validDecisionVector(exampleVector, n)}. Përputhet me gjerësinë 2: ${exampleWidth === 2}.`
  );
  console.log("");

  console.log("--- Tri instancat e garës ---");
  console.log("small-graph, medium-graph dhe large-graph. Çdo metodë nis nga rezultati i së mëparshmes.");
  console.log("");
  const script = path.join(__dirname, "..", "torso-decompositions", "solve_torso.py");
  const result = spawnSync("python", [script], {
    stdio: "inherit",
    env: { ...process.env, PYTHONUTF8: "1", PYTHONIOENCODING: "utf-8" },
  });
  if (result.status !== 0) {
    console.log("Zgjidhja e Torso nuk përfundoi.");
  }
}

if (require.main === module) run();

module.exports = { run, elimination, EXAMPLE_EDGES, EXAMPLE_PERM, EXAMPLE_T };
