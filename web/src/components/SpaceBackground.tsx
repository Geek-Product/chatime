import { useEffect, useRef } from 'react';

type Star = { x: number; y: number; r: number; a: number; speed: number; twinkle: number; phase: number };
type ShootingStar = { x: number; y: number; vx: number; vy: number; life: number; max: number };
type Glyph = { x: number; y: number; text: string; size: number; alpha: number; speed: number; phase: number };

const LAYERS = [
  { count: 90, minR: 0.3, maxR: 0.8, speed: 5, alpha: 0.55 },
  { count: 50, minR: 0.6, maxR: 1.3, speed: 11, alpha: 0.8 },
  { count: 22, minR: 1.0, maxR: 1.9, speed: 19, alpha: 1 },
];

const GLYPHS = ['</>', '{ }', '=>', '0x1A', 'async', 'npm run', 'git push', 'sudo', '1010', 'const', '404', '&&', '::', 'λ', '#!', '[]'];

/** Animated deep-space canvas behind the login screen: stars, shooting stars, and drifting code glyphs. */
export default function SpaceBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const context = el.getContext('2d');
    if (!context) return;
    const canvas = el;
    const ctx = context;

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    let width = 0;
    let height = 0;
    let dpr = 1;
    let stars: Star[] = [];
    let glyphs: Glyph[] = [];
    let shooting: ShootingStar[] = [];
    let raf = 0;
    let last = 0;
    let elapsed = 0;

    const rand = (min: number, max: number) => min + Math.random() * (max - min);

    function seed() {
      const area = width * height;
      stars = LAYERS.flatMap((layer) => {
        const count = Math.max(8, Math.round((layer.count * area) / (1280 * 800)));
        return Array.from({ length: count }, () => ({
          x: Math.random() * width,
          y: Math.random() * height,
          r: rand(layer.minR, layer.maxR),
          a: layer.alpha,
          speed: layer.speed,
          twinkle: rand(0.5, 2.4),
          phase: Math.random() * Math.PI * 2,
        }));
      });
      const glyphCount = Math.max(7, Math.round((14 * area) / (1280 * 800)));
      const pool = [...GLYPHS].sort(() => Math.random() - 0.5);
      glyphs = Array.from({ length: glyphCount }, (_, i) => ({
        x: Math.random() * width,
        y: Math.random() * height,
        text: pool[i % pool.length],
        size: rand(11, 22),
        alpha: rand(0.08, 0.22),
        speed: rand(4, 13),
        phase: Math.random() * Math.PI * 2,
      }));
      shooting = [];
    }

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      seed();
      draw(0);
    }

    function spawnShooting() {
      const fromLeft = Math.random() < 0.6;
      const x = fromLeft ? rand(-0.05, 0.55) * width : rand(0.45, 1.05) * width;
      const y = rand(-0.05, 0.35) * height;
      const angle = fromLeft ? rand(0.35, 0.65) : rand(Math.PI - 0.65, Math.PI - 0.35);
      const speed = rand(520, 820);
      shooting.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0,
        max: rand(0.7, 1.2),
      });
    }

    function draw(dt: number) {
      elapsed += dt;

      ctx.fillStyle = 'rgba(4, 10, 24, 0.28)';
      ctx.fillRect(0, 0, width, height);

      const drift = reduce.matches ? 0 : 1;

      for (const s of stars) {
        if (drift) {
          s.y += s.speed * dt;
          s.x -= s.speed * 0.12 * dt;
          if (s.y > height + 2) {
            s.y = -2;
            s.x = Math.random() * width;
          }
          if (s.x < -2) s.x = width + 2;
        }
        const pulse = reduce.matches ? 1 : 0.68 + 0.32 * Math.sin(elapsed * s.twinkle + s.phase);
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(214, 230, 255, ${(s.a * pulse).toFixed(3)})`;
        ctx.fill();
        if (s.r > 1.35) {
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.r * 3.2, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(150, 190, 255, ${(0.09 * pulse).toFixed(3)})`;
          ctx.fill();
        }
      }

      for (const g of glyphs) {
        if (drift) {
          g.y -= g.speed * dt;
          if (g.y < -30) {
            g.y = height + 24;
            g.x = Math.random() * width;
          }
        }
        const wobble = reduce.matches ? 0 : Math.sin(elapsed * 0.7 + g.phase) * 8;
        const glow = reduce.matches ? 1 : 0.75 + 0.25 * Math.sin(elapsed * 1.1 + g.phase);
        ctx.font = `600 ${g.size}px ui-monospace, SFMono-Regular, Menlo, monospace`;
        ctx.fillStyle = `rgba(120, 220, 255, ${(g.alpha * glow).toFixed(3)})`;
        ctx.fillText(g.text, g.x + wobble, g.y);
      }

      if (drift) {
        if (shooting.length === 0 && Math.random() < dt * 0.4) spawnShooting();
        for (let i = shooting.length - 1; i >= 0; i--) {
          const m = shooting[i];
          m.life += dt;
          m.x += m.vx * dt;
          m.y += m.vy * dt;
          const progress = m.life / m.max;
          if (progress >= 1 || m.x < -120 || m.x > width + 120 || m.y > height + 120) {
            shooting.splice(i, 1);
            continue;
          }
          const fade = Math.sin(Math.min(progress, 1 - progress) * Math.PI);
          const tailX = m.x - m.vx * 0.12;
          const tailY = m.y - m.vy * 0.12;
          const grad = ctx.createLinearGradient(m.x, m.y, tailX, tailY);
          grad.addColorStop(0, `rgba(240, 250, 255, ${(0.9 * fade).toFixed(3)})`);
          grad.addColorStop(1, 'rgba(245, 195, 36, 0)');
          ctx.strokeStyle = grad;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(m.x, m.y);
          ctx.lineTo(tailX, tailY);
          ctx.stroke();
        }
      }
    }

    function frame(now: number) {
      const dt = last ? Math.min((now - last) / 1000, 0.05) : 0;
      last = now;
      draw(dt);
      raf = requestAnimationFrame(frame);
    }

    function start() {
      cancelAnimationFrame(raf);
      if (reduce.matches) {
        draw(0);
        return;
      }
      last = 0;
      raf = requestAnimationFrame(frame);
    }

    resize();
    start();
    window.addEventListener('resize', resize);
    reduce.addEventListener('change', start);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      reduce.removeEventListener('change', start);
    };
  }, []);

  return (
    <div className="space-scene" aria-hidden="true">
      <div className="space-nebula" />
      <canvas ref={canvasRef} className="space-stars" />
      <div className="space-grid" />
      <div className="space-scanlines" />
      <div className="space-vignette" />
    </div>
  );
}
