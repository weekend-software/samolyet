// Pure terrain logic — no Three.js dependency.
// The planet surface is a Goldberg-style hex mesh: a frequency-20
// subdivided icosahedron, dualised so every mesh vertex becomes a tile
// (12 pentagons at the old icosahedron corners, 3990 hexagons elsewhere).
// Tiles are deterministic; regions (sea/city/village/field) come from a
// coarse 3D grid hash of the tile direction so areas cluster.
(function () {
  const S = globalThis.Sphere;
  const PLANET_RADIUS = S.RADIUS; // 4200 m
  const FREQUENCY = 20;
  const INSET = 0.05; // rim vertices pulled this fraction toward the tile centre

  const PALETTE = [
    '#4a8c3f', '#5aa049', '#6cb35a', // greens
    '#d9c24a', '#e0b84a', '#e8a94a', // yellows/oranges
    '#8a5a3b', '#a06a45', '#c99a5a', // browns/tans
    '#3f7a5a', '#2f5a4a', '#7aa04a'  // deeper greens/teals
  ];
  const SEA_COLOR = '#1d6fa5';
  const CITY_COLOR = '#3a3f4a';
  const VILLAGE_COLOR = '#8a6a4a';

  function hash2(ix, iz) {
    let h = (ix * 73856093) ^ (iz * 19349663);
    h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
    h = h ^ (h >>> 15);
    return Math.abs(h);
  }

  function hash3(ix, iy, iz) {
    let h = (ix * 73856093) ^ (iy * 19349663) ^ (iz * 83492791);
    h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
    h = h ^ (h >>> 15);
    return Math.abs(h);
  }

  // Region type for a surface direction — deterministic, clustered into areas
  // via a coarse 3D grid (cells of 1/3 in normalized coords, ~1.4 km — the
  // scale of the old 3x3-chunk areas). ~20% sea, ~20% city, ~15% village,
  // rest fields. (Plan said K=4 cells of ~2.1 km, but with only ~59 surface
  // cells the per-cell hash variance pushed village share to +10%; K=6 keeps
  // every region within +/-8% of target.)
  function regionOfDir(dir) {
    const ix = Math.floor((dir.x + 1) * 3);
    const iy = Math.floor((dir.y + 1) * 3);
    const iz = Math.floor((dir.z + 1) * 3);
    const h = hash3(ix, iy, iz) % 100;
    if (h < 20) return 'sea';
    if (h < 40) return 'city';
    if (h < 55) return 'village';
    return 'field';
  }

  function colorFor(region, id) {
    if (region === 'sea') return SEA_COLOR;
    if (region === 'city') return CITY_COLOR;
    if (region === 'village') return VILLAGE_COLOR;
    return PALETTE[hash2(id * 2654435761 % 2147483647, id * 40503 + 7) % PALETTE.length];
  }

  // ---------------------------------------------------------------------
  // Goldberg mesh construction
  // ---------------------------------------------------------------------

  const PHI = (1 + Math.sqrt(5)) / 2;
  const ICO_VERTS = [
    [-1, PHI, 0], [1, PHI, 0], [-1, -PHI, 0], [1, -PHI, 0],
    [0, -1, PHI], [0, 1, PHI], [0, -1, -PHI], [0, 1, -PHI],
    [PHI, 0, -1], [PHI, 0, 1], [-PHI, 0, -1], [-PHI, 0, 1]
  ].map((v) => S.normalize({ x: v[0], y: v[1], z: v[2] }));

  function findIcoFaces() {
    // edge length = minimum pairwise distance
    let minDist = Infinity;
    for (let i = 0; i < 12; i++) {
      for (let j = i + 1; j < 12; j++) {
        const d = S.dist(ICO_VERTS[i], ICO_VERTS[j]);
        if (d < minDist) minDist = d;
      }
    }
    const faces = [];
    const eps = 1e-6;
    for (let a = 0; a < 12; a++) {
      for (let b = a + 1; b < 12; b++) {
        if (Math.abs(S.dist(ICO_VERTS[a], ICO_VERTS[b]) - minDist) > eps) continue;
        for (let c = b + 1; c < 12; c++) {
          if (Math.abs(S.dist(ICO_VERTS[a], ICO_VERTS[c]) - minDist) > eps) continue;
          if (Math.abs(S.dist(ICO_VERTS[b], ICO_VERTS[c]) - minDist) > eps) continue;
          // orient outward: (B-A) x (C-A) must point away from the origin
          const n = S.cross(S.sub(ICO_VERTS[b], ICO_VERTS[a]), S.sub(ICO_VERTS[c], ICO_VERTS[a]));
          const centroid = S.normalize(S.add(S.add(ICO_VERTS[a], ICO_VERTS[b]), ICO_VERTS[c]));
          if (S.dot(n, centroid) < 0) faces.push([a, c, b]);
          else faces.push([a, b, c]);
        }
      }
    }
    return faces;
  }

  function buildPlanet() {
    const f = FREQUENCY;
    const verts = ICO_VERTS.map((v) => ({ x: v.x, y: v.y, z: v.z }));
    const edgeCache = new Map(); // "lo:hi:k" -> vertex index

    function edgePoint(lo, hi, k) {
      const key = lo + ':' + hi + ':' + k;
      let idx = edgeCache.get(key);
      if (idx == null) {
        const t = k / f;
        const p = S.normalize(S.add(S.scale(verts[lo], 1 - t), S.scale(verts[hi], t)));
        idx = verts.length;
        verts.push(p);
        edgeCache.set(key, idx);
      }
      return idx;
    }

    // point on the icosahedron edge A->B at fraction t from A
    function onIcoEdge(A, B, t) {
      const lo = Math.min(A, B);
      const hi = Math.max(A, B);
      const k = Math.round((A === lo ? t : 1 - t) * f);
      return edgePoint(lo, hi, k);
    }

    const faces = [];
    const icoFaces = findIcoFaces();
    for (const [A, B, C] of icoFaces) {
      // grid corner lookup: point (i, j), i, j >= 0, i + j <= f
      const corner = (i, j) => {
        if (i === 0 && j === 0) return A;
        if (i === f && j === 0) return B;
        if (i === 0 && j === f) return C;
        if (j === 0) return onIcoEdge(A, B, i / f); // edge A->B
        if (i === 0) return onIcoEdge(A, C, j / f); // edge A->C
        if (i + j === f) return onIcoEdge(B, C, j / f); // edge B->C (fraction j/f from B)
        // interior point of the icosahedron face: unique to this face
        const wA = 1 - i / f - j / f;
        const p = S.normalize({
          x: ICO_VERTS[A].x * wA + ICO_VERTS[B].x * (i / f) + ICO_VERTS[C].x * (j / f),
          y: ICO_VERTS[A].y * wA + ICO_VERTS[B].y * (i / f) + ICO_VERTS[C].y * (j / f),
          z: ICO_VERTS[A].z * wA + ICO_VERTS[B].z * (i / f) + ICO_VERTS[C].z * (j / f)
        });
        const idx = verts.length;
        verts.push(p);
        return idx;
      };
      const grid = [];
      for (let i = 0; i <= f; i++) {
        grid.push([]);
        for (let j = 0; j <= f - i; j++) grid[i].push(corner(i, j));
      }
      for (let i = 0; i < f; i++) {
        for (let j = 0; j <= f - 1 - i; j++) {
          faces.push([grid[i][j], grid[i + 1][j], grid[i][j + 1]]); // up
          if (i + j <= f - 2) {
            faces.push([grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]]); // down
          }
        }
      }
    }

    // adjacency from mesh edges
    const adjSets = verts.map(() => new Set());
    for (const [a, b, c] of faces) {
      adjSets[a].add(b); adjSets[b].add(a);
      adjSets[b].add(c); adjSets[c].add(b);
      adjSets[c].add(a); adjSets[a].add(c);
    }

    // dualise: one tile per mesh vertex; rim = star-triangle centroids sorted CCW
    const star = verts.map(() => []);
    faces.forEach((f3, fi) => {
      star[f3[0]].push(fi);
      star[f3[1]].push(fi);
      star[f3[2]].push(fi);
    });

    const tiles = [];
    let sideSum = 0;
    let sideCount = 0;
    for (let v = 0; v < verts.length; v++) {
      const dir = verts[v];
      const cents = star[v].map((fi) => {
        const [a, b, c] = faces[fi];
        return S.normalize(S.add(S.add(verts[a], verts[b]), verts[c]));
      });
      // reference tangent frame at dir for angle sorting
      let ref = S.cross(dir, { x: 0, y: 1, z: 0 });
      if (S.len(ref) < 1e-6) ref = S.cross(dir, { x: 1, y: 0, z: 0 });
      ref = S.normalize(ref);
      const ref2 = S.normalize(S.cross(dir, ref));
      cents.sort((p, q) =>
        Math.atan2(S.dot(p, ref2), S.dot(p, ref)) - Math.atan2(S.dot(q, ref2), S.dot(q, ref))
      );
      // average rim side length (chord on the unit sphere -> arc metres)
      for (let i = 0; i < cents.length; i++) {
        const j = (i + 1) % cents.length;
        sideSum += 2 * Math.asin(Math.min(1, S.dist(cents[i], cents[j]) / 2)) * PLANET_RADIUS;
        sideCount++;
      }
      tiles.push({
        id: v,
        dir: dir,
        verts: cents,
        neighbors: Array.from(adjSets[v]).sort((a, b) => a - b),
        region: null,
        color: null
      });
    }
    for (const tile of tiles) {
      tile.region = regionOfDir(tile.dir);
      tile.color = colorFor(tile.region, tile.id);
    }
    return { tiles: tiles, avgSideM: sideCount ? sideSum / sideCount : 0 };
  }

  const built = buildPlanet();
  const tiles = built.tiles;
  const TILE_COUNT = tiles.length;
  // flat-to-flat width of an average hex tile
  const TILE_WIDTH_M = built.avgSideM * Math.sqrt(3);

  function tileColor(tile) {
    return colorFor(tile.region, tile.id);
  }

  function nearestTile(dir) {
    let best = null;
    let bestDot = -Infinity;
    for (const tile of tiles) {
      const d = S.dot(tile.dir, dir);
      if (d > bestDot) {
        bestDot = d;
        best = tile;
      }
    }
    return best;
  }

  // Tiles within maxArcM metres of `dir` along the surface (plus a tile-radius
  // slack), found by BFS over tile adjacency. Sorted by id.
  function visibleTiles(dir, maxArcM) {
    const start = nearestTile(dir);
    const limitArc = maxArcM + 150;
    const included = new Set([start.id]);
    const queue = [start.id];
    let head = 0;
    while (head < queue.length) {
      const cur = tiles[queue[head++]];
      for (const nid of cur.neighbors) {
        if (included.has(nid)) continue;
        const arc = S.angleBetween(tiles[nid].dir, dir) * PLANET_RADIUS;
        if (arc <= limitArc) {
          included.add(nid);
          queue.push(nid);
        }
      }
    }
    return Array.from(included).sort((a, b) => a - b);
  }

  // Deterministic building layout for a city tile (tile-local tangent metres:
  // e = east-ish, n = north-ish offsets from the tile centre).
  function cityBuildings(tileId) {
    const count = 2 + (hash2(tileId * 31 + 7, tileId * 17 + 3) % 3);
    const out = [];
    for (let i = 0; i < count; i++) {
      const h = hash2(tileId * 1000 + i, tileId * 7 + i * 13);
      const e = ((h % 1000) / 1000) * 90 - 45;
      const n = ((h % 997) / 997) * 90 - 45;
      const w = 8 + (h % 21);          // 8..28
      const d = 8 + ((h >>> 3) % 19);  // 8..26
      const bh = 15 + ((h >>> 7) % 86); // 15..100
      const yaw = ((h % 991) / 991) * Math.PI * 2;
      out.push({ e: e, n: n, w: w, d: d, h: bh, yaw: yaw });
    }
    return out;
  }

  // Deterministic house layout for a village tile (0..2 houses).
  function villageHouses(tileId) {
    const count = hash2(tileId * 13 + 5, tileId * 29 + 11) % 3;
    const out = [];
    for (let i = 0; i < count; i++) {
      const h = hash2(tileId * 1000 + i + 5000, tileId * 1000 + i * 7 + 5000);
      const e = ((h % 1000) / 1000) * 90 - 45;
      const n = ((h % 997) / 997) * 90 - 45;
      const w = 6 + (h % 9);           // 6..14
      const d = 6 + ((h >>> 4) % 9);   // 6..14
      const bh = 5 + ((h >>> 9) % 7);  // 5..11
      const yaw = ((h % 983) / 983) * Math.PI * 2;
      out.push({ e: e, n: n, w: w, d: d, h: bh, yaw: yaw });
    }
    return out;
  }

  globalThis.Terrain = {
    PLANET_RADIUS: PLANET_RADIUS,
    FREQUENCY: FREQUENCY,
    TILE_COUNT: TILE_COUNT,
    INSET: INSET,
    TILE_WIDTH_M: TILE_WIDTH_M,
    PALETTE: PALETTE,
    SEA_COLOR: SEA_COLOR,
    CITY_COLOR: CITY_COLOR,
    VILLAGE_COLOR: VILLAGE_COLOR,
    tiles: tiles,
    tileColor: tileColor,
    regionOfDir: regionOfDir,
    nearestTile: nearestTile,
    visibleTiles: visibleTiles,
    cityBuildings: cityBuildings,
    villageHouses: villageHouses
  };
})();