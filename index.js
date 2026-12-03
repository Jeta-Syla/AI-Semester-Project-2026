const readline = require("readline");

const problems = [
  { id: "1", title: "Social Golfers (DFS + backtracking)", run: () => require("./src/01-social-golfers").run() },
  { id: "2", title: "Sudoku (BFS + krasitje)", run: () => require("./src/02-sudoku").run() },
  { id: "3", title: "Latin Square (IDDFS + backtracking)", run: () => require("./src/03-latin-square").run(5) },
  { id: "4", title: "Search Trees", run: () => require("./src/04-search-trees").run() },
];

const phaseTwo = [
  { id: "6", title: "Blocked N-Queens (A*)", run: () => require("./src/05-blocked-nqueens").run() },
  { id: "7", title: "SAT — vendosja e mysafirëve", run: () => require("./src/06-sat-seating").run() },
  { id: "8", title: "Killer Sudoku (CSP)", run: () => require("./src/07-killer-sudoku").run() },
  { id: "9", title: "Torso Decompositions (local search)", run: () => require("./src/08-torso").run() },
];

function runAll() {
  for (const problem of problems) problem.run();
  console.log("");
}

function runPhaseTwo() {
  for (const problem of phaseTwo) problem.run();
  console.log("");
}

function runChoice(choice) {
  if (choice === "5") {
    runAll();
    return true;
  }
  if (choice === "10") {
    runPhaseTwo();
    return true;
  }
  const problem = problems.concat(phaseTwo).find((item) => item.id === choice);
  if (!problem) return false;
  problem.run();
  return true;
}

function main() {
  const choice = process.argv[2];
  if (choice) {
    if (!runChoice(choice)) {
      console.log("Zgjedh 1–4, 5, 6–9 ose 10.");
      process.exitCode = 1;
    }
    return;
  }

  if (!process.stdin.isTTY) {
    runAll();
    return;
  }

  console.log("Detyra 1 — kërkim i painformuar");
  for (const problem of problems) console.log(`  ${problem.id}. ${problem.title}`);
  console.log("  5. Të gjitha nga detyra 1");
  console.log("");
  console.log("Detyra 2 — kërkim i informuar, SAT, CSP, metaheuristika");
  for (const problem of phaseTwo) console.log(`  ${problem.id}. ${problem.title}`);
  console.log("  10. Të gjitha nga detyra 2");
  console.log("");

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  rl.question("Zgjedhja: ", (answer) => {
    rl.close();
    if (!runChoice(answer.trim())) console.log("Zgjedh 1–4, 5, 6–9 ose 10.");
  });
}

main();
