// Draws a tracked skeleton over a picture.
const LINES = [[0, 1], [1, 2], [2, 3], [3, 7], [0, 4], [4, 5], [5, 6], [6, 8], [9, 10], [11, 12], [11, 13], [13, 15], [15, 17], [15, 19], [15, 21], [12, 14], [14, 16], [16, 18], [16, 20], [16, 22], [11, 23], [12, 24], [23, 24], [23, 25], [24, 26], [25, 27], [26, 28], [27, 29], [28, 30], [27, 31], [28, 32], [29, 31], [30, 32]];
/** L: 33 points with x and y from 0 to 1. */
export function drawSkeleton(g, L, w, h, size = 1) {
  const ok = i => (L[i].visibility ?? 1) > .4; g.lineCap = "round"; g.lineWidth = 5 * size;
  // Teal is the person's left side, coral their right.
  for (const [a, b] of LINES) if (ok(a) && ok(b)) { g.strokeStyle = a % 2 === b % 2 && a > 10 ? (a % 2 ? "#58d6cb" : "#ff8d6b") : "#f2bd45"; g.beginPath(); g.moveTo(L[a].x * w, L[a].y * h); g.lineTo(L[b].x * w, L[b].y * h); g.stroke() }
  g.fillStyle = "#fff4df"; for (let i = 11; i < 29; i++) if (ok(i) && (i < 17 || i > 22)) { g.beginPath(); g.arc(L[i].x * w, L[i].y * h, 4.5 * size, 0, 7); g.fill() }
}
