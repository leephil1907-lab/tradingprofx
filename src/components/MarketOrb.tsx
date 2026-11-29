import { useEffect, useRef } from "react";

/**
 * Animated market orb — a lightweight canvas "3D" visual (rotating wireframe sphere with
 * orbiting price nodes and a live pulse). No external runtime or assets: it renders in
 * ~60fps on a single 2D canvas and honours prefers-reduced-motion.
 */
export default function MarketOrb({ size = 300 }: { size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const pointer = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dpr = Math.min(2, window.devicePixelRatio || 1);

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const onMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointer.current = {
        x: ((e.clientX - rect.left) / rect.width - 0.5) * 0.6,
        y: ((e.clientY - rect.top) / rect.height - 0.5) * 0.6,
      };
    };
    window.addEventListener("mousemove", onMove);

    const nodes = Array.from({ length: 26 }, (_, i) => ({
      lat: Math.acos(1 - (2 * (i + 0.5)) / 26) - Math.PI / 2,
      lon: i * 2.399963,
      speed: 0.12 + (i % 5) * 0.05,
      size: 1.4 + (i % 4) * 0.7,
      tone: i % 3,
    }));

    let raf = 0;
    let t = 0;
    const draw = () => {
      const w = canvas.width;
      const h = canvas.height;
      const cx = w / 2;
      const cy = h / 2;
      const R = Math.min(w, h) * 0.36;
      ctx.clearRect(0, 0, w, h);
      const rotY = t * (reduced ? 0 : 0.22) + pointer.current.x;
      const tiltX = -0.32 + pointer.current.y;

      const project = (lat: number, lon: number) => {
        const x = Math.cos(lat) * Math.cos(lon + rotY);
        const y = Math.sin(lat);
        const z = Math.cos(lat) * Math.sin(lon + rotY);
        const y2 = y * Math.cos(tiltX) - z * Math.sin(tiltX);
        const z2 = y * Math.sin(tiltX) + z * Math.cos(tiltX);
        return { x: cx + x * R, y: cy + y2 * R, z: z2 };
      };

      // glow core
      const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, R * 1.5);
      g.addColorStop(0, "rgba(183,230,107,0.16)");
      g.addColorStop(0.45, "rgba(143,208,255,0.05)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);

      // wireframe parallels + meridians
      ctx.lineWidth = 1;
      for (let latStep = -3; latStep <= 3; latStep++) {
        const lat = (latStep / 4) * (Math.PI / 2);
        ctx.beginPath();
        for (let lon = 0; lon <= Math.PI * 2 + 0.1; lon += 0.14) {
          const p = project(lat, lon);
          if (lon === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.strokeStyle = latStep === 0 ? "rgba(183,230,107,0.34)" : "rgba(120,150,180,0.13)";
        ctx.stroke();
      }
      for (let m = 0; m < 8; m++) {
        const lon = (m / 8) * Math.PI * 2;
        ctx.beginPath();
        for (let lat = -Math.PI / 2; lat <= Math.PI / 2 + 0.05; lat += 0.12) {
          const p = project(lat, lon);
          if (lat === -Math.PI / 2) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.strokeStyle = "rgba(120,150,180,0.10)";
        ctx.stroke();
      }

      // orbiting nodes
      for (const n of nodes) {
        const p = project(n.lat, n.lon + t * (reduced ? 0 : n.speed));
        const depth = (p.z + 1) / 2;
        const alpha = 0.16 + depth * 0.8;
        const color = n.tone === 0 ? `rgba(183,230,107,${alpha})` : n.tone === 1 ? `rgba(143,208,255,${alpha})` : `rgba(232,196,124,${alpha})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, n.size * dpr * (0.6 + depth * 0.7), 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
      }

      // live pulse ring
      const pulse = (t * 0.55) % 1;
      ctx.beginPath();
      ctx.arc(cx, cy, R * (0.55 + pulse * 0.7), 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(183,230,107,${0.22 * (1 - pulse)})`;
      ctx.lineWidth = 1.4 * dpr;
      ctx.stroke();

      if (!reduced) {
        t += 0.016;
        raf = requestAnimationFrame(draw);
      }
    };
    draw();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("mousemove", onMove);
    };
  }, []);

  return <canvas ref={ref} className="orb-canvas" style={{ height: size }} aria-hidden />;
}
