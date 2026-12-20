export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  kind: 'circle' | 'ring' | 'confetti';
  rotation: number;
  vRot: number;
}

export class ParticleSystem {
  private particles: Particle[] = [];

  clear(): void {
    this.particles.length = 0;
  }

  get active(): boolean {
    return this.particles.length > 0;
  }

  spawnDust(x: number, y: number, count = 6): void {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 15 + Math.random() * 40;
      this.particles.push({
        x: x + (Math.random() - 0.5) * 10,
        y: y + (Math.random() - 0.5) * 10,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 10,
        size: 2.5 + Math.random() * 3.5,
        color: '#f5efe2',
        alpha: 0.65,
        life: 0,
        maxLife: 0.28 + Math.random() * 0.2,
        kind: 'circle',
        rotation: 0,
        vRot: 0,
      });
    }
  }

  spawnSplash(x: number, y: number, color = '#9be8f2'): void {
    // Expanding water ripple ring
    this.particles.push({
      x,
      y,
      vx: 0,
      vy: 0,
      size: 6,
      color,
      alpha: 0.8,
      life: 0,
      maxLife: 0.42,
      kind: 'ring',
      rotation: 0,
      vRot: 0,
    });

    // Water droplets
    for (let i = 0; i < 12; i++) {
      const angle = (Math.PI * 2 * i) / 12 + (Math.random() - 0.5) * 0.3;
      const speed = 35 + Math.random() * 65;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 24,
        size: 2.5 + Math.random() * 3,
        color,
        alpha: 0.9,
        life: 0,
        maxLife: 0.34 + Math.random() * 0.22,
        kind: 'circle',
        rotation: 0,
        vRot: 0,
      });
    }
  }

  spawnCelebrate(x: number, y: number, count = 24): void {
    const palette = ['#f5c754', '#7ed975', '#ff7b70', '#82e8ce', '#ffeab3'];
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 45 + Math.random() * 115;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 55,
        size: 4 + Math.random() * 4.5,
        color: palette[i % palette.length],
        alpha: 1,
        life: 0,
        maxLife: 0.65 + Math.random() * 0.45,
        kind: 'confetti',
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 10,
      });
    }
  }

  update(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      if (p.kind === 'ring') {
        p.size += dt * 78;
      } else {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.94;
        p.vy = p.vy * 0.94 + (p.kind === 'confetti' ? 140 * dt : 45 * dt);
        p.rotation += p.vRot * dt;
      }
    }
  }

  render(ctx: CanvasRenderingContext2D): void {
    for (const p of this.particles) {
      const t = p.life / p.maxLife;
      const alpha = p.alpha * (1 - t);
      if (alpha <= 0.01) continue;

      ctx.save();
      ctx.globalAlpha = alpha;

      if (p.kind === 'ring') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1, 3 * (1 - t));
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.kind === 'confetti') {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size * 0.5, -p.size * 0.32, p.size, p.size * 0.64);
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1 - t * 0.35), 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }
}
