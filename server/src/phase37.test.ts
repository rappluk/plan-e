import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import {
  DEFAULT_CLIENT_DISPLAY_ID,
  DEFAULT_DISPLAY_ID,
  DEFAULT_FOCUS_DISPLAY_ID,
} from './db/bootstrap.js';

describe('Phase 3.7 PWA Per-Display Manifests', () => {
  const appsToClose: Array<() => Promise<void>> = [];
  const dirsToRemove: string[] = [];

  afterEach(async () => {
    while (appsToClose.length > 0) {
      const fn = appsToClose.pop();
      if (fn) await fn();
    }
    while (dirsToRemove.length > 0) {
      const dir = dirsToRemove.pop();
      if (dir) fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  async function createTestApp() {
    const res = await buildApp({
      dbPath: ':memory:',
      uploadsDir: path.join(os.tmpdir(), `plan-e-p37-${Date.now()}-${Math.random()}`),
      logger: false,
    });
    appsToClose.push(() => res.app.close());
    return res;
  }

  it('serves dynamic per-display PWA manifests with tailored start_url, name, and orientation', async () => {
    const { app } = await createTestApp();

    // disp-1: Speisesaal TV (tv_landscape -> orientation: landscape)
    const res1 = await app.inject({
      method: 'GET',
      url: `/api/displays/${DEFAULT_DISPLAY_ID}/manifest.webmanifest`,
    });
    expect(res1.statusCode).toBe(200);
    expect(res1.headers['content-type']).toContain('application/manifest+json');
    const m1 = res1.json() as Record<string, unknown>;
    expect(m1.id).toBe(`/display/${DEFAULT_DISPLAY_ID}`);
    expect(m1.start_url).toBe(`/display/${DEFAULT_DISPLAY_ID}`);
    expect(m1.display).toBe('standalone');
    expect(m1.display_override).toEqual(['fullscreen', 'standalone']);
    expect(m1.orientation).toBe('landscape');
    expect(m1.name).toContain('Plan E');
    expect(Array.isArray(m1.icons)).toBe(true);
    expect((m1.icons as unknown[]).length).toBe(3);

    // disp-2: Klienten-Tablet (tablet_portrait -> orientation: portrait)
    const res2 = await app.inject({
      method: 'GET',
      url: `/api/displays/${DEFAULT_CLIENT_DISPLAY_ID}/manifest.webmanifest`,
    });
    expect(res2.statusCode).toBe(200);
    const m2 = res2.json() as Record<string, unknown>;
    expect(m2.id).toBe(`/display/${DEFAULT_CLIENT_DISPLAY_ID}`);
    expect(m2.start_url).toBe(`/display/${DEFAULT_CLIENT_DISPLAY_ID}`);
    expect(m2.orientation).toBe('portrait');

    // disp-3: Aktivitätsraum-Tablet (standard -> orientation: any)
    const res3 = await app.inject({
      method: 'GET',
      url: `/api/displays/${DEFAULT_FOCUS_DISPLAY_ID}/manifest.webmanifest`,
    });
    expect(res3.statusCode).toBe(200);
    const m3 = res3.json() as Record<string, unknown>;
    expect(m3.id).toBe(`/display/${DEFAULT_FOCUS_DISPLAY_ID}`);
    expect(m3.start_url).toBe(`/display/${DEFAULT_FOCUS_DISPLAY_ID}`);
    expect(m3.orientation).toBe('any');

    // Unknown display returns 404
    const resMissing = await app.inject({
      method: 'GET',
      url: '/api/displays/non-existent-display/manifest.webmanifest',
    });
    expect(resMissing.statusCode).toBe(404);
  });

  it('rewrites initial HTML manifest and Apple title for /display/:displayId in production serving', async () => {
    const distDir = fs.mkdtempSync(path.join(os.tmpdir(), 'plan-e-dist-'));
    dirsToRemove.push(distDir);
    fs.writeFileSync(
      path.join(distDir, 'index.html'),
      [
        '<!doctype html>',
        '<html><head>',
        '<meta name="apple-mobile-web-app-title" content="Plan E" />',
        '<link rel="manifest" href="/manifest.webmanifest" />',
        '<title>Plan E – Digitaler Tagesplan</title>',
        '</head><body></body></html>',
      ].join(''),
      'utf8'
    );

    const prevNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const { app } = await buildApp({
        dbPath: ':memory:',
        uploadsDir: path.join(os.tmpdir(), `plan-e-p37-prod-${Date.now()}-${Math.random()}`),
        clientDistDir: distDir,
        logger: false,
      });
      appsToClose.push(() => app.close());

      const displayRes = await app.inject({
        method: 'GET',
        url: `/display/${DEFAULT_DISPLAY_ID}`,
      });
      expect(displayRes.statusCode).toBe(200);
      expect(displayRes.headers['content-type']).toContain('text/html');
      expect(displayRes.body).toContain(
        `href="/api/displays/${DEFAULT_DISPLAY_ID}/manifest.webmanifest"`
      );
      expect(displayRes.body).toContain(
        '<meta name="apple-mobile-web-app-title" content="Speisesaal TV" />'
      );
      expect(displayRes.body).toContain('<title>Speisesaal TV – Plan E</title>');

      const adminRes = await app.inject({
        method: 'GET',
        url: '/admin',
      });
      expect(adminRes.statusCode).toBe(200);
      expect(adminRes.body).toContain('href="/manifest.webmanifest"');
    } finally {
      if (prevNodeEnv === undefined) {
        delete process.env.NODE_ENV;
      } else {
        process.env.NODE_ENV = prevNodeEnv;
      }
    }
  });
});
