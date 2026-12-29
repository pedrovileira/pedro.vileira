// Física da cápsula da navbar. Funções puras (sem React/DOM) para ficarem fáceis de testar e ajustar.

export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export type Spring = { x: number; v: number };

// Mola amortecida integrada em sub-passos (Euler semi-implícito, estável para ω·h pequeno).
// zeta = 1 → amortecimento crítico (sem overshoot, usado no progresso do encolhimento).
// zeta < 1 → leve overshoot (usado no encaixe da cápsula ao soltar).
export function stepSpring(s: Spring, target: number, dt: number, omega: number, zeta: number) {
  const n = Math.max(1, Math.ceil(dt / (1 / 120)));
  const h = dt / n;
  for (let i = 0; i < n; i++) {
    const a = omega * omega * (target - s.x) - 2 * zeta * omega * s.v;
    s.v += a * h;
    s.x += s.v * h;
  }
}

// "Elástico" nas bordas durante o arraste: além do limite, o dedo anda mais que a cápsula,
// que satura em `maxOver` px. Assim a cápsula nunca sai da tela (maxOver < margem de segurança).
export function rubberBand(y: number, min: number, max: number, maxOver: number) {
  if (y < min) return min - maxOver * (1 - Math.exp(-(min - y) / (maxOver * 4)));
  if (y > max) return max + maxOver * (1 - Math.exp(-(y - max) / (maxOver * 4)));
  return y;
}

// Velocidade (px/s) a partir das últimas amostras do arraste (janela curta, para refletir o "arremesso").
export class VelocityTracker {
  private pts: { t: number; y: number }[] = [];
  constructor(private windowMs = 100, private maxSpeed = 3500) {}
  reset() { this.pts = []; }
  push(t: number, y: number) {
    this.pts.push({ t, y });
    while (this.pts.length > 2 && t - this.pts[0].t > this.windowMs) this.pts.shift();
  }
  // Se o usuário parou antes de soltar (última amostra antiga), não há inércia.
  velocity(now: number) {
    const n = this.pts.length;
    if (n < 2 || now - this.pts[n - 1].t > 80) return 0;
    const a = this.pts[0], b = this.pts[n - 1];
    if (b.t - a.t < 1) return 0;
    return clamp(((b.y - a.y) / (b.t - a.t)) * 1000, -this.maxSpeed, this.maxSpeed);
  }
}

// Onde a cápsula deve pousar: posição atual + deslocamento proporcional à velocidade, dentro dos limites.
export const projectRelease = (y: number, v: number, min: number, max: number, seconds: number) =>
  clamp(y + v * seconds, min, max);
