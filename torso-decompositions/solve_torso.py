"""
Torso Decompositions (ESA SpOC 3).

Vendimi është një përkëndje e nyjeve dhe një prag t.
Pika në tabelë është minus hipervolumi i frontit (gjerësia, pragu).
Të dy objektivat minimizohen. Pika e referencës është (n, n).

Radha e metodave:
  1. GRASP (ndërtim i pangopur i rastësishëm)
  2. Hill climbing
  3. Simulated annealing
  4. Algoritëm evolutiv me çelësa të rastësishëm
  5. Rrjet nervor i vogël, i stërvitur me evolution strategy
"""

from __future__ import annotations

import json
import time
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
OUT = ROOT / "results"
MAX_TW = 500

INSTANCES = [
    ("easy.gr", "small-graph", "small"),
    ("medium.gr", "medium-graph", "medium"),
    ("hard.gr", "large-graph", "large"),
]


def load_graph(path: Path) -> list[set[int]]:
    edges = np.loadtxt(path, dtype=np.int32)
    if edges.ndim == 1:
        edges = edges.reshape(1, 2)
    n = int(edges.max()) + 1
    neigh = [set() for _ in range(n)]
    for a, b in edges:
        a = int(a)
        b = int(b)
        if a == b:
            continue
        neigh[a].add(b)
        neigh[b].add(a)
    return neigh


def copy_graph(neigh: list[set[int]]) -> list[set[int]]:
    return [set(s) for s in neigh]


def eliminate(neigh0: list[set[int]], order: np.ndarray) -> np.ndarray:
    """Shkalla e çdo nyjeje në çastin kur ajo hiqet. Përputhet me vlerësuesin zyrtar."""
    neigh = copy_graph(neigh0)
    deg = np.empty(len(order), dtype=np.int32)
    for i, v in enumerate(order):
        v = int(v)
        nbrs = list(neigh[v])
        deg[i] = len(nbrs)
        for u in nbrs:
            neigh[u].discard(v)
        if len(nbrs) > 1:
            for a_i, a in enumerate(nbrs):
                na = neigh[a]
                for b in nbrs[a_i + 1 :]:
                    if b not in na:
                        na.add(b)
                        neigh[b].add(a)
        neigh[v].clear()
    return deg


def adjacency_matrix(neigh0: list[set[int]]) -> np.ndarray:
    n = len(neigh0)
    adj = np.zeros((n, n), dtype=bool)
    for v, nbrs in enumerate(neigh0):
        if not nbrs:
            continue
        idx = np.fromiter(nbrs, dtype=np.int32, count=len(nbrs))
        adj[v, idx] = True
    return adj


def numpy_eliminate_from(adj: np.ndarray, order: np.ndarray) -> np.ndarray:
    torso = adj.copy()
    deg = np.empty(len(order), dtype=np.int32)
    for i, v in enumerate(order):
        v = int(v)
        nz = np.flatnonzero(torso[v])
        deg[i] = int(nz.size)
        if nz.size > 1:
            torso[np.ix_(nz, nz)] = True
            torso[nz, nz] = False
        torso[v, :] = False
        torso[:, v] = False
    return deg


def numpy_eliminate(neigh0: list[set[int]], order: np.ndarray) -> np.ndarray:
    return numpy_eliminate_from(adjacency_matrix(neigh0), order)


def front_from_degrees(deg: np.ndarray, max_tw: int = MAX_TW) -> list[tuple[int, int]]:
    """Pikat e Pareto-s së një përkëndjeje: (gjerësia, pragu më i vogël për atë gjerësi)."""
    n = len(deg)
    if int(deg.max()) > max_tw:
        return [(max_tw + 1, 0)]
    points: list[tuple[int, int]] = []
    running = 0
    for t in range(n - 1, -1, -1):
        running = max(running, int(deg[t]))
        if not points or running > points[-1][0]:
            points.append((running, t))
        else:
            points[-1] = (running, t)
    points.reverse()
    return points


def hypervolume(points: list[tuple[int, int]], n: int) -> int:
    """Hipervolumi 2D për minimizim, pika e referencës (n, n)."""
    best_t = n
    front: list[tuple[int, int]] = []
    for w, t in sorted((int(w), int(t)) for w, t in points):
        if w < n and t < best_t:
            front.append((w, t))
            best_t = t
    area = 0
    prev_w = n
    for w, t in reversed(front):
        area += (prev_w - w) * (n - t)
        prev_w = w
    return int(area)


def score_of(points: list[tuple[int, int]], n: int) -> int:
    return -hypervolume(points, n)


def own_key(deg: np.ndarray, n: int) -> tuple[int, int, int]:
    """Sa më i vogël, aq më mirë: gjerësia maksimale, pastaj -HV, pastaj shuma."""
    capped = int(deg.max()) > MAX_TW
    width = MAX_TW + 1 if capped else int(deg.max())
    hv = hypervolume(front_from_degrees(deg), n)
    return (width, -hv, int(deg.sum()))


def fill_count(neigh: list[set[int]], v: int) -> int:
    nbrs = neigh[v]
    d = len(nbrs)
    if d <= 1:
        return 0
    missing = 0
    for a in nbrs:
        na = neigh[a]
        linked = 0
        for b in nbrs:
            if b != a and b in na:
                linked += 1
        missing += d - 1 - linked
    return missing // 2


def _advance_min(buckets: list[set[int]], min_d: int) -> int:
    n = len(buckets)
    while min_d < n and not buckets[min_d]:
        min_d += 1
    return min_d


def greedy_order(
    neigh0: list[set[int]],
    rng: np.random.Generator,
    mode: str = "degree",
    slack: int = 0,
    keys: np.ndarray | None = None,
    net=None,
) -> tuple[np.ndarray, np.ndarray]:
    """
    Ndërtim i pangopur.
    mode='degree': shkalla më e vogël, me grup të rastësishëm (RCL).
    mode='fill': ndër kandidatët me shkallë të vogël, zgjidh mbushjen më të vogël.
    keys: çelësa për thyerjen e barazimeve (algoritmi evolutiv).
    net: rrjeti që vlerëson kandidatët.
    """
    n = len(neigh0)
    neigh = copy_graph(neigh0)
    degree = [len(s) for s in neigh]
    buckets: list[set[int]] = [set() for _ in range(n)]
    for v in range(n):
        buckets[degree[v]].add(v)
    order = np.empty(n, dtype=np.int32)
    degs = np.empty(n, dtype=np.int32)
    min_d = _advance_min(buckets, 0)

    for step in range(n):
        min_d = _advance_min(buckets, min_d)
        v = _choose(buckets, min_d, neigh, degree, rng, mode, slack, keys, net)
        buckets[degree[v]].remove(v)
        nbrs = list(neigh[v])
        order[step] = v
        degs[step] = len(nbrs)

        for u in nbrs:
            buckets[degree[u]].remove(u)
            neigh[u].remove(v)
            degree[u] -= 1
        if len(nbrs) > 1:
            for a_i, a in enumerate(nbrs):
                na = neigh[a]
                for b in nbrs[a_i + 1 :]:
                    if b not in na:
                        na.add(b)
                        neigh[b].add(a)
                        degree[a] += 1
                        degree[b] += 1
        for u in nbrs:
            buckets[degree[u]].add(u)
        neigh[v].clear()
        degree[v] = 0
        if nbrs:
            min_d = min(min_d, min(degree[u] for u in nbrs))
        min_d = _advance_min(buckets, min_d)
    return order, degs


def _pool(buckets: list[set[int]], min_d: int, slack: int, cap: int, rng: np.random.Generator) -> list[int]:
    pool: list[int] = []
    d = min_d
    limit = min(len(buckets) - 1, min_d + max(0, slack))
    while d <= limit and len(pool) < cap:
        pool.extend(buckets[d])
        d += 1
    if len(pool) > cap:
        pick = rng.choice(len(pool), size=cap, replace=False)
        pool = [pool[int(i)] for i in pick]
    return pool


def _choose(buckets, min_d, neigh, degree, rng, mode, slack, keys, net) -> int:
    # Gjethet hiqen menjëherë: mbushja e tyre është zero.
    if min_d <= 1 and net is None:
        bucket = list(buckets[min_d])
        if keys is None:
            return int(bucket[int(rng.integers(len(bucket)))])
        return min(bucket, key=lambda u: (keys[u], u))

    extra = slack if mode in ("fill", "degree") or net is not None else 0
    cap = 24 if (mode == "fill" or net is not None) else 48
    pool = _pool(buckets, min_d, extra, cap, rng)
    if not pool:
        pool = list(buckets[min_d])
    if len(pool) == 1:
        return pool[0]

    if net is not None and min_d >= 2:
        feats = np.empty((len(pool), 3), dtype=float)
        for i, v in enumerate(pool):
            nbrs = neigh[v]
            d = len(nbrs)
            fill = 0 if d <= 1 or d > 35 else fill_count(neigh, v)
            nd = sum(len(neigh[u]) for u in nbrs) / d if d else 0.0
            feats[i, 0] = d / 10.0
            feats[i, 1] = fill / 10.0
            feats[i, 2] = nd / 10.0
        scores = net.score(feats)
        return pool[int(np.argmin(scores))]

    if mode == "fill" and 2 <= min_d <= 35:
        best_fill = None
        best_vs: list[int] = []
        for v in pool:
            f = fill_count(neigh, v)
            if best_fill is None or f < best_fill:
                best_fill = f
                best_vs = [v]
            elif f == best_fill:
                best_vs.append(v)
        pool = best_vs

    if keys is not None:
        return min(pool, key=lambda u: (keys[u], u))
    return int(pool[int(rng.integers(len(pool)))])


def relocate(order: np.ndarray, deg: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    n = len(order)
    if rng.random() < 0.75:
        k = min(8, n)
        worst = np.argpartition(deg, -k)[-k:]
        i = int(worst[int(rng.integers(k))])
    else:
        i = int(rng.integers(n))
    j = int(rng.integers(n))
    if i == j:
        j = (j + 1) % n
    seq = [int(x) for x in order]
    vertex = seq.pop(i)
    seq.insert(j, vertex)
    return np.asarray(seq, dtype=np.int32)


def swap_move(order: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    trial = order.copy()
    n = len(trial)
    i = int(rng.integers(n))
    j = int(rng.integers(n - 1))
    if j >= i:
        j += 1
    trial[i], trial[j] = trial[j], trial[i]
    return trial


class Archive:
    def __init__(self, n: int):
        self.n = n
        self.orders: list[np.ndarray] = []
        self.degs: list[np.ndarray] = []
        self._seen: set[bytes] = set()

    def add(self, order: np.ndarray, deg: np.ndarray) -> None:
        token = np.ascontiguousarray(order, dtype=np.int32).tobytes() + np.int32(int(deg.max())).tobytes()
        if token in self._seen:
            return
        self._seen.add(token)
        self.orders.append(np.ascontiguousarray(order, dtype=np.int32))
        self.degs.append(np.ascontiguousarray(deg, dtype=np.int32))

    def all_points(self) -> list[tuple[int, int, int]]:
        found: dict[tuple[int, int], int] = {}
        for idx, deg in enumerate(self.degs):
            for w, t in front_from_degrees(deg):
                key = (w, t)
                if key not in found:
                    found[key] = idx
        return [(w, t, idx) for (w, t), idx in found.items()]

    def hypervolume(self) -> int:
        pts = [(w, t) for w, t, _ in self.all_points()]
        return hypervolume(pts, self.n)

    def submission_hypervolume(self, k: int = 20) -> int:
        chosen = select_vectors(self, k)
        return hypervolume([(w, t) for _o, t, w in chosen], self.n)

    def best_width(self) -> int:
        if not self.degs:
            return MAX_TW + 1
        return min(own_key(d, self.n)[0] for d in self.degs)


def select_vectors(archive: Archive, k: int = 20) -> list[tuple[np.ndarray, int, int]]:
    """Deri në k vektorë që e rrisin hipervolumin. Pastaj plotësohen deri në k."""
    pool = archive.all_points()
    chosen: list[tuple[int, int, int]] = []
    chosen_pts: list[tuple[int, int]] = []
    current = 0
    unused = pool[:]
    while len(chosen) < k and unused:
        best_i = -1
        best_h = current
        for i, (w, t, idx) in enumerate(unused):
            h = hypervolume(chosen_pts + [(w, t)], archive.n)
            if h > best_h:
                best_h = h
                best_i = i
        if best_i < 0:
            break
        w, t, idx = unused.pop(best_i)
        chosen.append((w, t, idx))
        chosen_pts.append((w, t))
        current = best_h

    if len(chosen) < k and archive.orders:
        # Plotëso me pragje të përkëndjes më të mirë, që skedari të ketë 20 vektorë.
        best_idx = min(range(len(archive.degs)), key=lambda i: own_key(archive.degs[i], archive.n))
        deg = archive.degs[best_idx]
        n = archive.n
        already = {(w, t) for w, t, _ in chosen}
        extras = []
        if int(deg.max()) <= MAX_TW:
            running = 0
            suf = np.empty(n, dtype=np.int32)
            for t in range(n - 1, -1, -1):
                running = max(running, int(deg[t]))
                suf[t] = running
            for t in range(n):
                pair = (int(suf[t]), t)
                if pair not in already:
                    extras.append(pair)
        for w, t in extras:
            if len(chosen) >= k:
                break
            chosen.append((w, t, best_idx))
            already.add((w, t))
    out = []
    for w, t, idx in chosen[:k]:
        out.append((archive.orders[idx], t, w))
    return out


def vectors_to_points(vectors: list[tuple[np.ndarray, int, int]]) -> list[tuple[int, int]]:
    return [(w, t) for _, t, w in vectors]


class LinearNet:
    """Një shtresë e fshehur, 3 hyrje -> 4 -> 1. Minimizojmë pikën e nyjes."""

    def __init__(self, rng: np.random.Generator, kind: str = "random"):
        self.W1 = rng.normal(0.0, 0.15, size=(4, 3))
        self.b1 = np.zeros(4)
        self.W2 = rng.normal(0.0, 0.15, size=(4,))
        self.b2 = 0.0
        if kind == "degree":
            self.W1[:] = 0.0
            self.W2[:] = 0.0
            self.W1[0, 0] = 1.0
            self.W2[0] = 1.0
        elif kind == "fill":
            self.W1[:] = 0.0
            self.W2[:] = 0.0
            self.W1[0, 1] = 1.0
            self.W2[0] = 1.0
        elif kind == "both":
            self.W1[:] = 0.0
            self.W2[:] = 0.0
            self.W1[0, 0] = 1.0
            self.W1[1, 1] = 1.0
            self.W2[0] = 1.0
            self.W2[1] = 0.35

    def score(self, feats: np.ndarray) -> np.ndarray:
        hidden = feats @ self.W1.T + self.b1
        np.maximum(hidden, 0.0, out=hidden)
        return hidden @ self.W2 + self.b2

    def mutate(self, rng: np.random.Generator, sigma: float) -> "LinearNet":
        child = LinearNet(rng, kind="random")
        child.W1 = self.W1 + rng.normal(0.0, sigma, size=self.W1.shape)
        child.b1 = self.b1 + rng.normal(0.0, sigma, size=self.b1.shape)
        child.W2 = self.W2 + rng.normal(0.0, sigma, size=self.W2.shape)
        child.b2 = float(self.b2 + rng.normal(0.0, sigma))
        return child


def run_grasp(neigh, rng, archive: Archive, seconds: float, adj: np.ndarray) -> None:
    deadline = time.perf_counter() + seconds
    modes = [("degree", 0), ("degree", 1), ("degree", 2), ("fill", 1), ("fill", 2)]
    i = 0
    while time.perf_counter() < deadline or i < 4:
        mode, slack = modes[i % len(modes)]
        order, deg = greedy_order(neigh, rng, mode=mode, slack=slack)
        archive.add(order, deg)
        i += 1
        if i >= 4 and time.perf_counter() >= deadline:
            break
        if i >= 40:
            break


def run_hill(neigh, rng, archive: Archive, seconds: float, adj: np.ndarray) -> None:
    if not archive.orders:
        return
    deadline = time.perf_counter() + seconds
    ranked = sorted(range(len(archive.degs)), key=lambda i: own_key(archive.degs[i], archive.n))
    starts = ranked[:3]
    moves = 0
    for s_i, idx in enumerate(starts):
        order = archive.orders[idx].copy()
        deg = archive.degs[idx].copy()
        key = own_key(deg, archive.n)
        while time.perf_counter() < deadline or (s_i == 0 and moves < 8):
            if rng.random() < 0.7:
                trial = relocate(order, deg, rng)
            else:
                trial = swap_move(order, rng)
            td = numpy_eliminate_from(adj, trial)
            tk = own_key(td, archive.n)
            moves += 1
            if tk < key:
                order, deg, key = trial, td, tk
                archive.add(order, deg)
            if moves >= 8 and time.perf_counter() >= deadline:
                return
            if moves >= 80:
                return


def run_sa(neigh, rng, archive: Archive, seconds: float, adj: np.ndarray) -> None:
    if not archive.orders:
        return
    deadline = time.perf_counter() + seconds
    idx = min(range(len(archive.degs)), key=lambda i: own_key(archive.degs[i], archive.n))
    order = archive.orders[idx].copy()
    deg = archive.degs[idx].copy()
    key = own_key(deg, archive.n)
    best_order, best_deg, best_key = order.copy(), deg.copy(), key
    temperature = 1.5
    steps = 0
    while time.perf_counter() < deadline or steps < 8:
        trial = relocate(order, deg, rng) if rng.random() < 0.8 else swap_move(order, rng)
        td = numpy_eliminate_from(adj, trial)
        tk = own_key(td, archive.n)
        steps += 1
        delta = (tk[0] - key[0]) + (tk[2] - key[2]) / archive.n
        if tk < key or rng.random() < np.exp(-max(0.0, delta) / max(temperature, 1e-6)):
            order, deg, key = trial, td, tk
            if tk < best_key:
                best_order, best_deg, best_key = order.copy(), deg.copy(), tk
        temperature *= 0.97
        if steps >= 8 and time.perf_counter() >= deadline:
            break
        if steps >= 60:
            break
    archive.add(best_order, best_deg)


def run_ea(neigh, rng, archive: Archive, seconds: float, adj: np.ndarray) -> None:
    deadline = time.perf_counter() + seconds
    n = len(neigh)
    pop = 8
    keys = rng.random((pop, n))
    fitness: list[tuple[int, int, int]] = []
    for i in range(pop):
        order, deg = greedy_order(neigh, rng, mode="degree", slack=0, keys=keys[i])
        archive.add(order, deg)
        fitness.append(own_key(deg, n))
        if time.perf_counter() >= deadline and i >= 3:
            return
    gen = 0
    while time.perf_counter() < deadline or gen < 1:
        gen += 1
        order_idx = sorted(range(len(fitness)), key=lambda i: fitness[i])
        new_keys = [keys[i].copy() for i in order_idx[:2]]
        new_fit = [fitness[i] for i in order_idx[:2]]
        while len(new_keys) < pop:
            contestants = rng.choice(pop, size=3, replace=False)
            parent_a = min(contestants, key=lambda i: fitness[i])
            contestants = rng.choice(pop, size=3, replace=False)
            parent_b = min(contestants, key=lambda i: fitness[i])
            mask = rng.random(n) < 0.5
            child = np.where(mask, keys[parent_a], keys[parent_b])
            mut = rng.choice(n, size=max(1, n // 40), replace=False)
            child[mut] = rng.random(len(mut))
            order, deg = greedy_order(neigh, rng, mode="degree", slack=0, keys=child)
            archive.add(order, deg)
            new_keys.append(child)
            new_fit.append(own_key(deg, n))
            if time.perf_counter() >= deadline and gen >= 1 and len(new_keys) >= 4:
                return
        keys = np.vstack(new_keys[:pop])
        fitness = [tuple(item) for item in new_fit[:pop]]
        if gen >= 6:
            return


def run_neuro(neigh, rng, archive: Archive, seconds: float, adj: np.ndarray) -> None:
    deadline = time.perf_counter() + seconds
    n = archive.n
    seeds = [
        LinearNet(rng, "degree"),
        LinearNet(rng, "fill"),
        LinearNet(rng, "both"),
    ]
    best_net = None
    best_key = None
    evals = 0
    for net in seeds:
        order, deg = greedy_order(neigh, rng, mode="degree", slack=1, net=net)
        archive.add(order, deg)
        key = own_key(deg, n)
        evals += 1
        if best_key is None or key < best_key:
            best_key = key
            best_net = net
        if time.perf_counter() >= deadline and evals >= 3:
            return
    gen = 0
    while best_net is not None and (time.perf_counter() < deadline or gen < 1):
        gen += 1
        improved = False
        for _ in range(3):
            child = best_net.mutate(rng, sigma=0.08)
            order, deg = greedy_order(neigh, rng, mode="degree", slack=1, net=child)
            archive.add(order, deg)
            key = own_key(deg, n)
            evals += 1
            if key < best_key:
                best_key = key
                best_net = child
                improved = True
            if time.perf_counter() >= deadline and gen >= 1:
                return
        if not improved and gen >= 2:
            return
        if gen >= 5:
            return


def phase_seconds(probe: float, share: float) -> float:
    if probe < 0.08:
        budget = 50.0
    elif probe < 0.4:
        budget = 90.0
    elif probe < 1.5:
        budget = 150.0
    else:
        budget = 220.0
    return max(2.0, budget * share)


def write_submission(path: Path, problem: str, vectors: list[tuple[np.ndarray, int, int]], n: int) -> None:
    payload = []
    for order, t, _w in vectors:
        nodes = [int(v) for v in order]
        if len(nodes) != n or sorted(nodes) != list(range(n)):
            raise SystemExit(f"{problem}: përkëndja nuk është permutacion i 0..{n - 1}")
        if not isinstance(t, (int, np.integer)) or int(t) < 0 or int(t) >= n:
            raise SystemExit(f"{problem}: pragu t = {t} është jashtë 0..{n - 1}")
        payload.append(
            {
                "decisionVector": nodes + [int(t)],
                "problem": problem,
                "challenge": "spoc-3-torso-decompositions",
            }
        )
    if len(payload) != 20:
        raise SystemExit(f"{problem}: duhen 20 decision vectors, dolën {len(payload)}")
    path.write_text(json.dumps(payload, indent=2), encoding="utf-8")


def self_check() -> None:
    edges = [(0, 1), (0, 2), (1, 6), (2, 8), (3, 8), (3, 9), (4, 5), (4, 6), (4, 7)]
    neigh = [set() for _ in range(10)]
    for a, b in edges:
        neigh[a].add(b)
        neigh[b].add(a)
    perm = np.array([0, 1, 2, 4, 5, 3, 6, 8, 9, 7], dtype=np.int32)
    deg = eliminate(neigh, perm)
    other = numpy_eliminate(neigh, perm)
    if not np.array_equal(deg, other):
        raise SystemExit(f"Eliminimi nuk përputhet: {deg.tolist()} vs {other.tolist()}")
    if int(deg[6:].max()) != 2:
        raise SystemExit(f"Shembulli zyrtar duhet të ketë gjerësi 2, doli {int(deg[6:].max())}")
    got = front_from_degrees(deg)
    if (3, 0) not in got or (2, 4) not in got:
        raise SystemExit(f"Fronti i shembullit është gabim: {got}")
    if hypervolume(got, 10) != 79:
        raise SystemExit(f"Hipervolumi i shembullit është {hypervolume(got, 10)}, pritet 79")
    if hypervolume([(2, 6)], 10) != 32:
        raise SystemExit("Hipervolumi i një pike është gabim")
    if hypervolume([(2, 6), (4, 0)], 10) != 68:
        raise SystemExit("Hipervolumi i dy pikave është gabim")
    order, built = greedy_order(neigh, np.random.default_rng(0), mode="degree", slack=0)
    again = eliminate(neigh, order)
    if not np.array_equal(built, again):
        raise SystemExit("Ndërtimi dhe eliminimi nuk japin të njëjtën shkallë")


def run_instance(file_name: str, problem: str, label: str, rng: np.random.Generator) -> dict:
    neigh = load_graph(DATA / file_name)
    n = len(neigh)
    edges = sum(len(s) for s in neigh) // 2
    print(f"[{label}] n={n} edges={edges}", flush=True)
    probe_rng = np.random.default_rng(0)
    t0 = time.perf_counter()
    greedy_order(neigh, probe_rng, mode="degree", slack=0)
    probe = time.perf_counter() - t0
    print(f"[{label}] one construction {probe:.2f}s", flush=True)

    archive = Archive(n)
    adj = adjacency_matrix(neigh)
    phases = []
    runners = [
        ("GRASP", 0.34, run_grasp),
        ("Hill climbing", 0.22, run_hill),
        ("Simulated annealing", 0.16, run_sa),
        ("Evolutionary", 0.18, run_ea),
        ("Neural", 0.10, run_neuro),
    ]
    for name, share, fn in runners:
        sec = phase_seconds(probe, share)
        before = archive.submission_hypervolume() if archive.degs else 0
        width_before = archive.best_width() if archive.degs else None
        t1 = time.perf_counter()
        fn(neigh, rng, archive, sec, adj)
        elapsed = time.perf_counter() - t1
        hv = archive.submission_hypervolume()
        phases.append(
            {
                "method": name,
                "seconds": round(elapsed, 1),
                "hv_after": hv,
                "score_after": -hv,
                "gain": hv - before,
                "best_width": archive.best_width(),
                "width_before": width_before,
            }
        )
        print(
            f"[{problem}] {name}: score {-hv}. Gjerësia më e mirë {archive.best_width()}. "
            f"Shtesa {hv - before}. {elapsed:.1f} s.",
            flush=True,
        )

    vectors = select_vectors(archive, 20)
    # Kontrollo përkëndjen më të mirë me implementimin e dytë.
    best_i = min(range(len(archive.degs)), key=lambda i: own_key(archive.degs[i], n))
    check = numpy_eliminate(neigh, archive.orders[best_i])
    if not np.array_equal(check, archive.degs[best_i]):
        raise SystemExit(f"[{label}] kontrolli i eliminimit dështoi")

    points = vectors_to_points(vectors)
    final_hv = hypervolume(points, n)
    write_submission(OUT / f"{problem}.json", problem, vectors, n)
    return {
        "label": label,
        "problem": problem,
        "n": n,
        "edges": edges,
        "phases": phases,
        "vectors": [(int(t), int(w)) for _o, t, w in vectors],
        "score": -final_hv,
        "hv": final_hv,
        "n_vectors": len(vectors),
        "best_width": archive.best_width(),
    }


def write_report(rows: list[dict]) -> None:
    lines = [
        "# Torso Decompositions",
        "",
        "Problemi është nga SpOC 3 (ESA). Për çdo graf kërkohet një përkëndje e nyjeve dhe një prag.",
        "Gjerësia e torsos dhe pragu minimizohen të dy. Pika e platformës është minus hipervolumi,",
        "me pikë referimi (n, n). Prandaj pika del negative. Sa më negative, aq më mirë.",
        "Lejohen deri në 20 vektorë. Skedarët JSON janë gati për dorëzim.",
        "",
        "Metodat, me radhën e kërkuar:",
        "",
        "1. GRASP. Ndërtim i pangopur: hiqet një nyje me shkallë të vogël, e zgjedhur rastësisht nga grupi më i mirë. Disa ndërtime përdorin edhe mbushjen (fill-in).",
        "2. Hill climbing. Nis nga ndërtimet e GRASP. Një nyje zhvendoset, ose dy nyje ndërrohen. Lëvizja mbahet vetëm kur fronti përmirësohet.",
        "3. Simulated annealing. E njëjta lëvizje. Një përkeqësim i vogël pranohet me gjasë që bie bashkë me temperaturën.",
        "4. Algoritëm evolutiv. Çdo individ është një varg çelësash. Ndërtimi i pangopur i përdor çelësat për barazitë. Kryqëzimi është uniform, mutacioni ndërron një pjesë të çelësave.",
        "5. Rrjet nervor. Tri tipare (shkalla, mbushja, shkalla e fqinjëve) kalojnë në një shtresë me 4 nyje dhe një dalje. Peshat stërviten me evolution strategy.",
        "",
        "Dorëzimi merr 20 vektorët që së bashku japin hipervolumin më të madh, nga të gjitha metodat.",
        "",
    ]
    for row in rows:
        lines.append(f"## {row['problem']}")
        lines.append("")
        lines.append(f"- Nyje: {row['n']}. Brinjë: {row['edges']}.")
        lines.append(f"- Gjerësia më e vogël që u arrit për të gjithë grafin: {row['best_width']}.")
        lines.append(f"- Vektorë në skedar: {row['n_vectors']}.")
        lines.append(f"- Pika: **{row['score']}**.")
        lines.append("")
        lines.append("| Metoda | Pika pas kësaj metode | Gjerësia më e mirë | Shtesa e hipervolumit | Sekonda |")
        lines.append("| --- | ---: | ---: | ---: | ---: |")
        for ph in row["phases"]:
            lines.append(
                f"| {ph['method']} | {ph['score_after']} | {ph['best_width']} | {ph['gain']} | {ph['seconds']} |"
            )
        lines.append("")
        lines.append("20 vektorët, si (pragu t, gjerësia):")
        lines.append("")
        for t, w in row["vectors"]:
            lines.append(f"- t = {t}, gjerësia = {w}")
        lines.append("")
    (OUT / "rezultatet.md").write_text("\n".join(lines), encoding="utf-8")


def main() -> None:
    self_check()
    OUT.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(42)
    rows = []
    for file_name, problem, label in INSTANCES:
        rows.append(run_instance(file_name, problem, label, rng))
        write_report(rows)
    print("", flush=True)
    for row in rows:
        print(
            f"{row['problem']}: score {row['score']}. Vektorë {row['n_vectors']}. "
            f"Gjerësia më e mirë {row['best_width']}.",
            flush=True,
        )


if __name__ == "__main__":
    main()
