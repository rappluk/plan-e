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

  afterEach(async () => {
    while (appsToClose.length > 0) {
      const fn = appsToClose.pop();
      if (fn) await fn();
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
    expect(m1.display).toBe('fullscreen');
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
});
