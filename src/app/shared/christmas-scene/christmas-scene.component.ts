import { isPlatformBrowser } from '@angular/common';
import type { ElementRef } from '@angular/core';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  NgZone,
  PLATFORM_ID,
  afterNextRender,
  inject,
  signal,
  viewChild,
} from '@angular/core';

interface Snowflake {
  x: number;
  y: number;
  r: number;
  speed: number;
  drift: number;
  phase: number;
  alpha: number;
  layer: number;
}

interface Burst {
  x: number;
  y: number;
  life: number;
  vx: number;
  vy: number;
  r: number;
}

@Component({
  selector: 'app-christmas-scene',
  templateUrl: './christmas-scene.component.html',
  styleUrl: './christmas-scene.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChristmasSceneComponent {
  private readonly canvasRef = viewChild.required<ElementRef<HTMLCanvasElement>>('snowCanvas');
  private readonly sceneRef = viewChild.required<ElementRef<HTMLElement>>('sceneRoot');
  private readonly destroyRef = inject(DestroyRef);
  private readonly zone = inject(NgZone);
  private readonly platformId = inject(PLATFORM_ID);

  readonly lightsOn = signal(true);
  readonly smokePuff = signal(false);

  private flakes: Snowflake[] = [];
  private bursts: Burst[] = [];
  private raf = 0;
  private width = 0;
  private height = 0;
  private dpr = 1;
  private pointerX = -9999;
  private pointerY = -9999;
  private pointerActive = false;
  private parallaxX = 0;
  private parallaxY = 0;
  private targetParallaxX = 0;
  private targetParallaxY = 0;
  private lastTime = 0;
  private running = false;
  private reducedMotion = false;
  private resizeObserver?: ResizeObserver;
  private visibilityHandler?: () => void;
  private puffTimeout?: ReturnType<typeof setTimeout>;

  constructor() {
    afterNextRender(() => {
      this.init();
    });
    this.destroyRef.onDestroy(() => this.cleanup());
  }

  onScenePointerMove(event: PointerEvent): void {
    if (!isPlatformBrowser(this.platformId) || this.reducedMotion) return;
    const rect = this.sceneRef().nativeElement.getBoundingClientRect();
    this.pointerX = event.clientX - rect.left;
    this.pointerY = event.clientY - rect.top;
    this.pointerActive = true;
    const nx = this.pointerX / Math.max(rect.width, 1) - 0.5;
    const ny = this.pointerY / Math.max(rect.height, 1) - 0.5;
    this.targetParallaxX = nx * 10;
    this.targetParallaxY = ny * 6;
  }

  onScenePointerLeave(): void {
    this.pointerActive = false;
    this.pointerX = -9999;
    this.pointerY = -9999;
    this.targetParallaxX = 0;
    this.targetParallaxY = 0;
  }

  onSceneClick(event: MouseEvent): void {
    if (!isPlatformBrowser(this.platformId) || this.reducedMotion) return;
    const target = event.target as HTMLElement;
    if (target.closest('.cabin-hit')) return;
    const rect = this.sceneRef().nativeElement.getBoundingClientRect();
    this.spawnBurst(event.clientX - rect.left, event.clientY - rect.top);
  }

  onSceneKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    if (!isPlatformBrowser(this.platformId) || this.reducedMotion) return;
    const rect = this.sceneRef().nativeElement.getBoundingClientRect();
    this.spawnBurst(rect.width / 2, rect.height / 2);
  }

  onCabinActivate(event: Event): void {
    event.stopPropagation();
    this.lightsOn.update((v) => !v);
    this.smokePuff.set(true);
    if (this.puffTimeout) clearTimeout(this.puffTimeout);
    this.puffTimeout = setTimeout(() => this.smokePuff.set(false), 1600);
  }

  onCabinKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.onCabinActivate(event);
    }
  }

  private init(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.resize();
    this.createFlakes();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.sceneRef().nativeElement);
    this.visibilityHandler = () => {
      if (document.hidden) {
        this.stop();
      } else {
        this.start();
      }
    };
    document.addEventListener('visibilitychange', this.visibilityHandler);
    this.start();
  }

  private cleanup(): void {
    this.stop();
    this.resizeObserver?.disconnect();
    if (this.visibilityHandler) document.removeEventListener('visibilitychange', this.visibilityHandler);
    if (this.puffTimeout) clearTimeout(this.puffTimeout);
  }

  private resize(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    const canvas = this.canvasRef().nativeElement;
    const host = this.sceneRef().nativeElement;
    const rect = host.getBoundingClientRect();
    this.width = Math.max(1, Math.floor(rect.width));
    this.height = Math.max(1, Math.floor(rect.height));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(this.width * this.dpr);
    canvas.height = Math.floor(this.height * this.dpr);
    canvas.style.width = `${this.width}px`;
    canvas.style.height = `${this.height}px`;
    this.createFlakes();
  }

  private createFlakes(): void {
    const area = this.width * this.height;
    const mobile = this.width < 768;
    const base = mobile ? 55 : 120;
    const count = this.reducedMotion
      ? Math.min(30, Math.floor(base * 0.4))
      : Math.floor((area / 18000) * (mobile ? 0.55 : 1));
    const target = Math.max(base, Math.min(count, mobile ? 90 : 180));
    this.flakes = Array.from({ length: target }, () => this.makeFlake(true));
  }

  private makeFlake(randomY = false): Snowflake {
    const layer = Math.random() < 0.35 ? 0 : Math.random() < 0.7 ? 1 : 2;
    const rByLayer = [1.2, 2.1, 3.2];
    const speedByLayer = [18, 30, 48];
    return {
      x: Math.random() * this.width,
      y: randomY ? Math.random() * this.height : -10 - Math.random() * 40,
      r: rByLayer[layer] + Math.random() * 1.4,
      speed: speedByLayer[layer] + Math.random() * 16,
      drift: (Math.random() - 0.5) * 18,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.45 + Math.random() * 0.45,
      layer,
    };
  }

  private spawnBurst(x: number, y: number): void {
    for (let i = 0; i < 18; i++) {
      const angle = (Math.PI * 2 * i) / 18 + Math.random() * 0.4;
      const speed = 30 + Math.random() * 70;
      this.bursts.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 20,
        life: 1,
        r: 1 + Math.random() * 2.2,
      });
    }
  }

  private start(): void {
    if (this.running || !isPlatformBrowser(this.platformId)) return;
    this.running = true;
    this.lastTime = performance.now();
    this.zone.runOutsideAngular(() => this.tick(this.lastTime));
  }

  private stop(): void {
    this.running = false;
    if (this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
  }

  private tick = (time: number): void => {
    if (!this.running) return;
    const dt = Math.min((time - this.lastTime) / 1000, 0.05);
    this.lastTime = time;
    this.update(dt);
    this.draw();
    this.raf = requestAnimationFrame(this.tick);
  };

  private update(dt: number): void {
    // Smooth parallax
    this.parallaxX += (this.targetParallaxX - this.parallaxX) * 0.06;
    this.parallaxY += (this.targetParallaxY - this.parallaxY) * 0.06;
    const host = this.sceneRef().nativeElement;
    host.style.setProperty('--px', `${this.parallaxX.toFixed(2)}px`);
    host.style.setProperty('--py', `${this.parallaxY.toFixed(2)}px`);

    if (this.reducedMotion) return;

    for (let i = 0; i < this.flakes.length; i++) {
      const f = this.flakes[i];
      f.phase += dt * (0.7 + f.layer * 0.2);
      f.y += f.speed * dt;
      f.x += Math.sin(f.phase) * (8 + f.layer * 6) * dt + f.drift * dt * 0.15;

      if (this.pointerActive) {
        const dx = f.x - this.pointerX;
        const dy = f.y - this.pointerY;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;
        const radius = 70;
        if (dist < radius) {
          const force = (1 - dist / radius) * 65 * dt;
          f.x += (dx / dist) * force;
          f.y += (dy / dist) * force;
        }
      }

      if (f.y > this.height + 12) {
        this.flakes[i] = this.makeFlake(false);
        this.flakes[i].x = Math.random() * this.width;
      }
      if (f.x < -20) f.x = this.width + 20;
      if (f.x > this.width + 20) f.x = -20;
    }

    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.life -= dt * 1.4;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.vy += 40 * dt;
      if (b.life <= 0) this.bursts.splice(i, 1);
    }
  }

  private draw(): void {
    const canvas = this.canvasRef().nativeElement;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, this.width, this.height);

    for (const f of this.flakes) {
      ctx.beginPath();
      ctx.fillStyle = `rgba(247, 250, 253, ${f.alpha})`;
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const b of this.bursts) {
      ctx.beginPath();
      ctx.fillStyle = `rgba(247, 250, 253, ${Math.max(0, b.life) * 0.9})`;
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}
