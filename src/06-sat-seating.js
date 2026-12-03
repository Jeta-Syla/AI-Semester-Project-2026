const FULL = {
  guests: 100,
  tables: 10,
  seats: 10,
  genderGap: 3,
};

const DEMO = {
  guests: [
    { id: "M1", woman: false },
    { id: "M2", woman: false },
    { id: "M3", woman: false },
    { id: "F1", woman: true },
    { id: "F2", woman: true },
    { id: "F3", woman: true },
  ],
  tables: 2,
  seats: 3,
  forbidden: [["M1", "M2"]],
  together: [["F1", "F2"]],
  genderGap: 1,
};

function variable(guestIndex, table, tableCount) {
  return guestIndex * tableCount + table + 1;
}

function combinations(items, size) {
  const found = [];
  const chosen = [];
  function walk(start) {
    if (chosen.length === size) {
      found.push(chosen.slice());
      return;
    }
    for (let index = start; index < items.length; index++) {
      chosen.push(items[index]);
      walk(index + 1);
      chosen.pop();
    }
  }
  walk(0);
  return found;
}

function buildCnf(problem) {
  const guests = problem.guests;
  const tableCount = problem.tables;
  const clauses = [];
  const women = [];

  function add(clause) {
    clauses.push(clause);
  }

  guests.forEach((guest, guestIndex) => {
    if (guest.woman) women.push(guestIndex);
    const own = [];
    for (let table = 0; table < tableCount; table++) own.push(variable(guestIndex, table, tableCount));
    add(own);
    for (let left = 0; left < tableCount; left++) {
      for (let right = left + 1; right < tableCount; right++) {
        add([-own[left], -own[right]]);
      }
    }
  });

  const guestIndex = new Map(guests.map((guest, index) => [guest.id, index]));

  for (const [leftId, rightId] of problem.forbidden) {
    const left = guestIndex.get(leftId);
    const right = guestIndex.get(rightId);
    for (let table = 0; table < tableCount; table++) {
      add([-variable(left, table, tableCount), -variable(right, table, tableCount)]);
    }
  }

  for (const group of problem.together) {
    for (let first = 0; first < group.length; first++) {
      for (let second = first + 1; second < group.length; second++) {
        const left = guestIndex.get(group[first]);
        const right = guestIndex.get(group[second]);
        for (let table = 0; table < tableCount; table++) {
          const a = variable(left, table, tableCount);
          const b = variable(right, table, tableCount);
          add([-a, b]);
          add([a, -b]);
        }
      }
    }
  }

  const indexes = guests.map((_, index) => index);
  for (let table = 0; table < tableCount; table++) {
    for (const group of combinations(indexes, problem.seats + 1)) {
      add(group.map((guest) => -variable(guest, table, tableCount)));
    }
    for (const group of combinations(indexes, guests.length - problem.seats + 1)) {
      add(group.map((guest) => variable(guest, table, tableCount)));
    }
  }

  const minWomen = Math.ceil((problem.seats - problem.genderGap) / 2);
  const maxWomen = Math.floor((problem.seats + problem.genderGap) / 2);
  for (let table = 0; table < tableCount; table++) {
    if (maxWomen < women.length) {
      for (const group of combinations(women, maxWomen + 1)) {
        add(group.map((guest) => -variable(guest, table, tableCount)));
      }
    }
    if (minWomen > 0) {
      const absentBound = women.length - minWomen + 1;
      for (const group of combinations(women, absentBound)) {
        add(group.map((guest) => variable(guest, table, tableCount)));
      }
    }
  }

  return { clauses, variableCount: guests.length * tableCount, minWomen, maxWomen };
}

function solveSat(clauses, variableCount) {
  const assignment = new Array(variableCount + 1).fill(0);
  let decisions = 0;

  function satisfied(clause) {
    return clause.some((literal) => {
      const value = assignment[Math.abs(literal)];
      if (value === 0) return false;
      return literal > 0 ? value === 1 : value === -1;
    });
  }

  function falsified(clause) {
    return clause.every((literal) => {
      const value = assignment[Math.abs(literal)];
      if (value === 0) return false;
      return literal > 0 ? value === -1 : value === 1;
    });
  }

  function unitLiteral() {
    for (const clause of clauses) {
      if (satisfied(clause)) continue;
      const open = clause.filter((literal) => assignment[Math.abs(literal)] === 0);
      if (open.length === 0) return { conflict: true };
      if (open.length === 1) return { literal: open[0] };
    }
    return { literal: 0 };
  }

  function search() {
    const trail = [];
    for (;;) {
      const unit = unitLiteral();
      if (unit.conflict) {
        while (trail.length > 0) {
          const undone = trail.pop();
          assignment[Math.abs(undone)] = 0;
        }
        return false;
      }
      if (unit.literal !== 0) {
        const variable = Math.abs(unit.literal);
        assignment[variable] = unit.literal > 0 ? 1 : -1;
        trail.push(unit.literal);
        continue;
      }
      break;
    }

    if (clauses.every(satisfied)) return true;
    let chosen = 0;
    for (let variable = 1; variable <= variableCount; variable++) {
      if (assignment[variable] === 0) {
        chosen = variable;
        break;
      }
    }
    if (chosen === 0) return true;

    for (const value of [1, -1]) {
      decisions += 1;
      assignment[chosen] = value;
      if (search()) return true;
      assignment[chosen] = 0;
    }
    return false;
  }

  const solved = search();
  return { solved, assignment, decisions };
}

function seatingFromAssignment(problem, assignment) {
  const tables = Array.from({ length: problem.tables }, () => []);
  problem.guests.forEach((guest, guestIndex) => {
    for (let table = 0; table < problem.tables; table++) {
      if (assignment[variable(guestIndex, table, problem.tables)] === 1) tables[table].push(guest);
    }
  });
  return tables;
}

function checkSeating(problem, tables) {
  const placed = new Map();
  for (let table = 0; table < tables.length; table++) {
    if (tables[table].length !== problem.seats) return false;
    let women = 0;
    for (const guest of tables[table]) {
      if (placed.has(guest.id)) return false;
      placed.set(guest.id, table);
      if (guest.woman) women += 1;
    }
    const men = tables[table].length - women;
    if (Math.abs(men - women) > problem.genderGap) return false;
  }
  if (placed.size !== problem.guests.length) return false;
  for (const [left, right] of problem.forbidden) {
    if (placed.get(left) === placed.get(right)) return false;
  }
  for (const group of problem.together) {
    const table = placed.get(group[0]);
    if (group.some((id) => placed.get(id) !== table)) return false;
  }
  return true;
}

function literalText(literal, problem) {
  const index = Math.abs(literal) - 1;
  const guest = problem.guests[Math.floor(index / problem.tables)].id;
  const table = (index % problem.tables) + 1;
  const sign = literal > 0 ? "" : "¬";
  return `${sign}x(${guest},T${table})`;
}

function clauseText(clause, problem) {
  return "(" + clause.map((literal) => literalText(literal, problem)).join(" ∨ ") + ")";
}

function printFullFormula() {
  const minWomen = Math.ceil((FULL.seats - FULL.genderGap) / 2);
  const maxWomen = Math.floor((FULL.seats + FULL.genderGap) / 2);
  console.log("--- Formula SAT për 100 mysafirë, 10 tavolina ---");
  console.log("Variabla: x(i,t) është e vërtetë kur mysafiri i ulet te tavolina t.");
  console.log("i ∈ {1..100}, t ∈ {1..10}.");
  console.log("");
  console.log("1. Çdo mysafir ulet në të paktën një tavolinë:");
  console.log("   ∧_i ( x(i,1) ∨ x(i,2) ∨ ... ∨ x(i,10) )");
  console.log("2. Çdo mysafir ulet në më së shumti një tavolinë:");
  console.log("   ∧_i ∧_{a<b} ( ¬x(i,a) ∨ ¬x(i,b) )");
  console.log("3. Çdo tavolinë ka saktësisht 10 mysafirë:");
  console.log("   ∧_t Exactly-10( x(1,t), x(2,t), ..., x(100,t) )");
  console.log("4. Çiftet që nuk rrinë bashkë, për çdo tavolinë t:");
  console.log("   ∧_{(a,b) ∈ Ndaluar} ( ¬x(a,t) ∨ ¬x(b,t) )");
  console.log("5. Grupet që duhet të jenë në të njëjtën tavolinë:");
  console.log("   ∧_{a,b ∈ Grup} ∧_t ( (¬x(a,t) ∨ x(b,t)) ∧ (x(a,t) ∨ ¬x(b,t)) )");
  console.log("6. |meshkuj − femra| ≤ 3 në çdo tavolinë me 10 karrige.");
  console.log(`   Kjo është e njëjta gjë me: numri i femrave ∈ {${minWomen}, ..., ${maxWomen}}.`);
  console.log("   ∧_t ( AtLeast-4(femrat, t) ∧ AtMost-6(femrat, t) )");
  console.log("");
  console.log("Exactly-k, AtLeast-k dhe AtMost-k shkruhen në CNF si klauzola kardinaliteti.");
  console.log("AtMost-k: për çdo grup me k+1 variabla, të paktën njëra është false.");
  console.log("AtLeast-k: për çdo grup që lë jashtë më shumë se sa lejohet, të paktën njëra është true.");
  console.log("");
}

function run() {
  console.log("========================================");
  console.log("2. SAT  —  VENDOSJA E MYSAFIRËVE");
  console.log("========================================");
  console.log("");
  printFullFormula();

  console.log("--- Shembull i zgjidhur, e njëjta formulë e zvogëluar ---");
  console.log("6 mysafirë, 2 tavolina me nga 3 karrige, |meshkuj − femra| ≤ 1.");
  console.log("Nuk rrinë bashkë: (M1, M2). Duhet të rrinë bashkë: (F1, F2).");
  console.log("Me 3 karrige, |m − f| ≤ 1 do të thotë 1 ose 2 femra në tavolinë.");
  console.log("");

  const built = buildCnf(DEMO);
  console.log(`Variabla booleane: ${built.variableCount}. Klauzola CNF: ${built.clauses.length}.`);
  console.log(`Femra për tavolinë: nga ${built.minWomen} deri në ${built.maxWomen}.`);
  console.log("Disa klauzola:");
  for (const clause of built.clauses.slice(0, 8)) console.log("  " + clauseText(clause, DEMO));
  console.log("");

  const started = Date.now();
  const result = solveSat(built.clauses, built.variableCount);
  const tables = result.solved ? seatingFromAssignment(DEMO, result.assignment) : [];
  const ok = result.solved && checkSeating(DEMO, tables);
  console.log(`SAT u kënaq: ${result.solved}. Vendosja i plotëson kushtet: ${ok}.`);
  console.log(`Vendime të DPLL: ${result.decisions}. Koha: ${Date.now() - started} ms.`);
  console.log("");
  tables.forEach((table, index) => {
    const women = table.filter((guest) => guest.woman).length;
    const names = table.map((guest) => guest.id).join(", ");
    console.log(`Tavolina ${index + 1}: ${names}. Femra ${women}, meshkuj ${table.length - women}.`);
  });
}

if (require.main === module) run();

module.exports = { run, buildCnf, solveSat, checkSeating, DEMO, FULL };
