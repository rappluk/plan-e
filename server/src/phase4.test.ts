import type { BootstrapPayload, Display, DisplayRenderPayload } from '@plan-e/shared';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import {
  DEFAULT_CLIENT_DISPLAY_ID,
  DEFAULT_DISPLAY_ID,
  DEFAULT_FOCUS_DISPLAY_ID,
  DEFAULT_TEMPLATE_ID,
  ensureBootstrapData,
  WEEKEND_TEMPLATE_ID,
} from './db/bootstrap.js';
import { seedTestSymbolLibrary } from './testHelpers.js';

describe('Phase 4 Template Builder, Model A Display Routing, Focus Views & Multi-Language', () => {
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
      uploadsDir: path.join(os.tmpdir(), `plan-e-p4-${Date.now()}-${Math.random()}`),
      logger: false,
    });
    seedTestSymbolLibrary(res.dbCtx.db);
    appsToClose.push(() => res.app.close());
    return res;
  }

  it('bootstraps 3 displays, 2 templates (Basis & Wochenende), translated symbols, and one-time guards', async () => {
    const { app, dbCtx, templateFileStore } = await createTestApp();

    const boot = (await app.inject({ method: 'GET', url: '/api/bootstrap' })).json() as BootstrapPayload;
    expect(boot.displays.map((d) => d.id)).toEqual([
      DEFAULT_DISPLAY_ID,
      DEFAULT_CLIENT_DISPLAY_ID,
      DEFAULT_FOCUS_DISPLAY_ID,
    ]);
    expect(boot.templates.map((t) => t.id)).toEqual([
      DEFAULT_TEMPLATE_ID,
      WEEKEND_TEMPLATE_ID,
    ]);

    const focusDisp = boot.displays.find((d) => d.id === DEFAULT_FOCUS_DISPLAY_ID)!;
    expect(focusDisp.viewType).toBe('current_item_focus');
    expect(focusDisp.language).toBe('de');

    // All built-in symbols have 6 foreign translations
    const lunchSym = boot.symbols.find((s) => s.id === 'sym-lunch')!;
    expect(lunchSym.translations).toMatchObject({
      en: 'Lunch',
      tr: 'Öğle yemeği',
      uk: 'Обід',
      ru: 'Обед',
      pl: 'Obiad',
      fr: 'Déjeuner',
    });

    // Deleting disp-3 and wochenende keeps them deleted when ensureBootstrapData runs again
    await app.inject({ method: 'DELETE', url: `/api/displays/${DEFAULT_FOCUS_DISPLAY_ID}` });
    await app.inject({ method: 'DELETE', url: `/api/templates/${WEEKEND_TEMPLATE_ID}` });
    ensureBootstrapData(dbCtx.db, templateFileStore);

    const bootAfterDelete = (
      await app.inject({ method: 'GET', url: '/api/bootstrap' })
    ).json() as BootstrapPayload;
    expect(bootAfterDelete.displays.map((d) => d.id)).not.toContain(DEFAULT_FOCUS_DISPLAY_ID);
    expect(bootAfterDelete.templates.map((t) => t.id)).not.toContain(WEEKEND_TEMPLATE_ID);
  });

  it('supports Template CRUD, duplication with slot ID remapping, atomic live rollout, and delete guards', async () => {
    const { app } = await createTestApp();

    // Create template with a custom view referencing a temporary slot id
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/templates',
      payload: {
        name: 'Ferientag',
        description: 'Lockerer Ferientag',
        enableSpecialAppointments: true,
        slots: [
          {
            id: 'tmp-s1',
            section: 'chronology',
            sortOrder: 1,
            startTime: '10:00',
            endTime: '12:00',
            title: 'Ausflug',
            slotType: 'activity',
            fillMode: 'prompt_daily',
            allowAlternative: true,
          },
          {
            id: 'tmp-s2',
            section: 'plan_info',
            sortOrder: 1,
            title: 'Tagesinfo',
            slotType: 'info',
            fillMode: 'prompt_daily',
          },
        ],
        views: [
          {
            name: 'Nur Ausflug Fokus',
            viewType: 'current_item_focus',
            config: {
              includedSections: ['chronology'],
              includedSlotIds: ['tmp-s1'],
              focusSlotId: 'tmp-s1',
              showNowIndicator: true,
              colorMode: 'weekday',
              chronologyWindowMode: 'current_and_next',
              layoutMode: 'standard',
            },
          },
        ],
      },
    });
    expect(createRes.statusCode).toBe(201);
    const created = createRes.json();
    expect(created.template.id).toBe('ferientag');
    const realSlot1Id = created.template.slots[0].id;
    expect(realSlot1Id).not.toBe('tmp-s1');
    expect(created.template.slots[0].allowAlternative).toBe(true);
    expect(created.views[0].config.focusSlotId).toBe(realSlot1Id);
    expect(created.views[0].config.includedSlotIds).toEqual([realSlot1Id]);

    // Duplicate template and verify slot IDs in cloned views remap to the new template's slots
    const dupRes = await app.inject({
      method: 'POST',
      url: `/api/templates/${created.template.id}/duplicate`,
      payload: { name: 'Ferientag Kopie' },
    });
    expect(dupRes.statusCode).toBe(201);
    const duplicated = dupRes.json();
    const dupSlot1Id = duplicated.template.slots[0].id;
    expect(dupSlot1Id).not.toBe(realSlot1Id);
    expect(duplicated.views[0].config.focusSlotId).toBe(dupSlot1Id);

    // Save a plan on basis-tagesplan, then atomically update basis-tagesplan (preserve slot-forenoon, drop slot-afternoon)
    const staff1 = (
      await app.inject({
        method: 'POST',
        url: '/api/people',
        payload: { name: 'Markus', role: 'staff' },
      })
    ).json();

    await app.inject({
      method: 'PUT',
      url: '/api/plans/2099-05-01',
      payload: {
        templateId: DEFAULT_TEMPLATE_ID,
        presentClientIds: [],
        presentStaffIds: [staff1.id],
        slotEntries: {
          'slot-forenoon': [
            {
              id: 'c-keep',
              symbols: [{ symbolId: 'sym-walk', role: 'primary' }],
              staffIds: [staff1.id],
              clientIds: [],
            },
          ],
          'slot-afternoon': [
            {
              id: 'c-drop',
              symbols: [{ symbolId: 'sym-games', role: 'primary' }],
              staffIds: [staff1.id],
              clientIds: [],
            },
          ],
        },
      },
    });

    const bootNow = (await app.inject({ method: 'GET', url: '/api/bootstrap' })).json() as BootstrapPayload;
    const basicTpl = bootNow.templates.find((t) => t.id === DEFAULT_TEMPLATE_ID)!;
    const keptSlots = basicTpl.slots
      .filter((s) => s.id !== 'slot-afternoon')
      .map((s) =>
        s.id === 'slot-forenoon' ? { ...s, title: 'Vormittags-Runde' } : s
      );

    const putTplRes = await app.inject({
      method: 'PUT',
      url: `/api/templates/${DEFAULT_TEMPLATE_ID}`,
      payload: {
        name: basicTpl.name,
        description: basicTpl.description,
        enableSpecialAppointments: basicTpl.enableSpecialAppointments,
        slots: keptSlots,
      },
    });
    expect(putTplRes.statusCode).toBe(200);

    // Render displays for 2099-05-01: slot-forenoon preserves its card & shows updated title; slot-afternoon is gone
    const tvPayload = (
      await app.inject({
        method: 'GET',
        url: `/api/displays/${DEFAULT_DISPLAY_ID}/render?date=2099-05-01`,
      })
    ).json() as Extract<DisplayRenderPayload, { mode: 'structured' }>;
    const foreSlot = tvPayload.slots.find((s) => s.slot.id === 'slot-forenoon')!;
    expect(foreSlot.slot.title).toBe('Vormittags-Runde');
    expect(foreSlot.cards[0].symbols[0].symbol!.id).toBe('sym-walk');
    expect(tvPayload.slots.some((s) => s.slot.id === 'slot-afternoon')).toBe(false);

    // Guarded delete on basis-tagesplan (in use on 2099-05-01) -> 409 TEMPLATE_IN_USE -> ?force=true removes plan & template
    const blockedDel = await app.inject({
      method: 'DELETE',
      url: `/api/templates/${DEFAULT_TEMPLATE_ID}`,
    });
    expect(blockedDel.statusCode).toBe(409);
    expect(blockedDel.json().affectedDates).toContain('2099-05-01');

    const forceDel = await app.inject({
      method: 'DELETE',
      url: `/api/templates/${DEFAULT_TEMPLATE_ID}?force=true`,
    });
    expect(forceDel.statusCode).toBe(204);

    // Deleting until only 1 template remains returns 400 LAST_TEMPLATE
    await app.inject({ method: 'DELETE', url: `/api/templates/${WEEKEND_TEMPLATE_ID}` });
    await app.inject({ method: 'DELETE', url: `/api/templates/${created.template.id}` });
    const lastDel = await app.inject({
      method: 'DELETE',
      url: `/api/templates/${duplicated.template.id}`,
    });
    expect(lastDel.statusCode).toBe(400);
    expect(lastDel.json().code).toBe('LAST_TEMPLATE');
  });

  it('supports Display CRUD, Model A cross-template routing, 7-language localization, and draft preview', async () => {
    const { app } = await createTestApp();

    const staff = (
      await app.inject({
        method: 'POST',
        url: '/api/people',
        payload: { name: 'Sabine', role: 'staff' },
      })
    ).json();
    const anna = (
      await app.inject({
        method: 'POST',
        url: '/api/people',
        payload: { name: 'Anna', role: 'client' },
      })
    ).json();

    // Create a 4th display configured in Turkish for custom_sections (only Lunch + Kitchen Duty)
    const createDispRes = await app.inject({
      method: 'POST',
      url: '/api/displays',
      payload: {
        name: 'Küchen-Tablet',
        language: 'tr',
        viewType: 'custom_sections',
        viewConfig: {
          includedSections: ['chronology', 'plan_info'],
          includedSlotIds: ['slot-wk-lunch', 'slot-wk-duty'],
        },
      },
    });
    expect(createDispRes.statusCode).toBe(201);
    const kitchenDisp = createDispRes.json() as Display;
    expect(kitchenDisp.language).toBe('tr');

    // Update disp-1's base viewType via Model A PUT /api/displays/disp-1 -> clears seeded assignment shadow immediately
    const updateTvRes = await app.inject({
      method: 'PUT',
      url: `/api/displays/${DEFAULT_DISPLAY_ID}`,
      payload: { viewType: 'current_item_focus' },
    });
    expect(updateTvRes.statusCode).toBe(200);

    // Switch disp-2 to English for Anna
    await app.inject({
      method: 'PUT',
      url: `/api/displays/${DEFAULT_CLIENT_DISPLAY_ID}`,
      payload: {
        language: 'en',
        targetClientId: anna.id,
      },
    });

    // Save today's plan using Weekend template to test Model A across templates + Turkish localization
    await app.inject({
      method: 'PUT',
      url: '/api/plans/2026-11-29',
      payload: {
        templateId: WEEKEND_TEMPLATE_ID,
        presentClientIds: [anna.id],
        presentStaffIds: [staff.id],
        slotEntries: {
          'slot-wk-lunch': [
            {
              id: 'c-wk-lunch',
              symbols: [
                { symbolId: 'sym-lunch', role: 'primary' },
                { symbolId: 'sym-food-pasta', role: 'food' },
              ],
              staffIds: [],
              clientIds: [],
            },
          ],
          'slot-wk-duty': [
            {
              id: 'c-wk-duty',
              symbols: [{ symbolId: 'sym-kitchen-duty', role: 'primary' }],
              staffIds: [],
              clientIds: [anna.id],
            },
          ],
        },
      },
    });

    // disp-3 works seamlessly with Weekend template via Model A base config
    const disp3Wk = (
      await app.inject({
        method: 'GET',
        url: `/api/displays/${DEFAULT_FOCUS_DISPLAY_ID}/render?date=2026-11-29`,
      })
    ).json() as Extract<DisplayRenderPayload, { mode: 'structured' }>;
    expect(disp3Wk.view.viewType).toBe('current_item_focus');
    expect(disp3Wk.slots.some((s) => s.slot.id === 'slot-wk-afternoon')).toBe(true);

    // Kitchen display (Turkish, custom_sections with includedSlotIds) renders only Lunch + Kitchen Duty in Turkish
    const kitchenRender = (
      await app.inject({
        method: 'GET',
        url: `/api/displays/${kitchenDisp.id}/render?date=2026-11-29`,
      })
    ).json() as Extract<DisplayRenderPayload, { mode: 'structured' }>;
    expect(kitchenRender.slots.map((s) => s.slot.id)).toEqual([
      'slot-wk-lunch',
      'slot-wk-duty',
    ]);
    expect(kitchenRender.slots[0].slot.title).toBe('Öğle yemeği');
    expect(kitchenRender.slots[0].cards[0].symbols[1].symbol!.translations.tr).toBe('Makarna');
    expect(kitchenRender.slots[1].slot.title).toBe('Mutfak nöbeti');

    // Test POST /api/displays/:id/preview with unsaved draft plan on basis-tagesplan (English)
    const previewRes = await app.inject({
      method: 'POST',
      url: `/api/displays/${DEFAULT_CLIENT_DISPLAY_ID}/preview`,
      payload: {
        date: '2026-11-30',
        plan: {
          templateId: DEFAULT_TEMPLATE_ID,
          presentClientIds: [anna.id],
          presentStaffIds: [staff.id],
          slotEntries: {
            'slot-forenoon': [
              {
                id: 'c-fore-1',
                symbols: [{ symbolId: 'sym-walk', role: 'primary' }],
                staffIds: [staff.id],
                clientIds: [anna.id],
              },
            ],
          },
        },
      },
    });
    expect(previewRes.statusCode).toBe(200);
    const previewPayload = previewRes.json() as Extract<
      DisplayRenderPayload,
      { mode: 'structured' }
    >;
    const forenoon = previewPayload.slots.find((s) => s.slot.id === 'slot-forenoon');
    expect(forenoon?.slot.title).toBe('Morning activity');

    // Preview must NOT persist a DailyPlan for 2026-11-30
    const checkNoPlan = await app.inject({
      method: 'GET',
      url: '/api/plans/2026-11-30',
    });
    expect(checkNoPlan.statusCode).toBe(404);
  });

  it('persists, updates, duplicates, and clears Duty.description and TemplateSlot.wizardHint', async () => {
    const { app } = await createTestApp();

    // 1. Create Duty with description
    const createDutyRes = await app.inject({
      method: 'POST',
      url: '/api/duties',
      payload: {
        name: 'Blumendienst',
        description: '  Pflanzen im Wintergarten gießen  ',
        assigneeCount: 1,
      },
    });
    expect(createDutyRes.statusCode).toBe(201);
    const createdDuty = createDutyRes.json() as { id: string; description: string | null };
    expect(createdDuty.description).toBe('Pflanzen im Wintergarten gießen');

    // Update Duty description to null
    const clearDutyRes = await app.inject({
      method: 'PUT',
      url: `/api/duties/${createdDuty.id}`,
      payload: { description: null },
    });
    expect(clearDutyRes.statusCode).toBe(200);
    expect((clearDutyRes.json() as { description: string | null }).description).toBeNull();

    // Restore Duty description
    const updateDutyRes = await app.inject({
      method: 'PUT',
      url: `/api/duties/${createdDuty.id}`,
      payload: { description: 'Gießkanne steht im Abstellraum' },
    });
    expect(updateDutyRes.statusCode).toBe(200);
    expect((updateDutyRes.json() as { description: string | null }).description).toBe(
      'Gießkanne steht im Abstellraum'
    );

    // 2. Create Template with slot.wizardHint
    const createTplRes = await app.inject({
      method: 'POST',
      url: '/api/templates',
      payload: {
        name: 'Hinweis-Test',
        enableSpecialAppointments: true,
        slots: [
          {
            section: 'chronology',
            sortOrder: 1,
            startTime: '10:00',
            endTime: '11:30',
            title: 'Ausflug',
            slotType: 'activity',
            fillMode: 'prompt_daily',
            wizardHint: '  Bitte Wetterlage berücksichtigen  ',
          },
        ],
      },
    });
    expect(createTplRes.statusCode).toBe(201);
    const createdTpl = (
      createTplRes.json() as {
        template: { id: string; slots: Array<{ id: string; wizardHint?: string | null }> };
      }
    ).template;
    expect(createdTpl.slots[0].wizardHint).toBe('Bitte Wetterlage berücksichtigen');

    // 3. Duplicate preserves wizardHint
    const dupRes = await app.inject({
      method: 'POST',
      url: `/api/templates/${createdTpl.id}/duplicate`,
      payload: { name: 'Hinweis-Test Kopie' },
    });
    expect(dupRes.statusCode).toBe(201);
    const dupTpl = (
      dupRes.json() as {
        template: { id: string; slots: Array<{ wizardHint?: string | null }> };
      }
    ).template;
    expect(dupTpl.slots[0].wizardHint).toBe('Bitte Wetterlage berücksichtigen');

    // 4. Update clears wizardHint when set to null / whitespace
    const updateTplRes = await app.inject({
      method: 'PUT',
      url: `/api/templates/${createdTpl.id}`,
      payload: {
        name: 'Hinweis-Test',
        description: '',
        enableSpecialAppointments: true,
        slots: [
          {
            id: createdTpl.slots[0].id,
            section: 'chronology',
            sortOrder: 1,
            startTime: '10:00',
            endTime: '11:30',
            title: 'Ausflug',
            slotType: 'activity',
            fillMode: 'prompt_daily',
            wizardHint: '   ',
          },
        ],
      },
    });
    expect(updateTplRes.statusCode).toBe(200);
    const updatedTpl = (
      updateTplRes.json() as {
        template: { slots: Array<{ wizardHint?: string | null }> };
      }
    ).template;
    expect(updatedTpl.slots[0].wizardHint).toBeNull();
  });

  it('persists and projects display showCardLabels toggle on create, update, render, and preview', async () => {
    const { app } = await createTestApp();

    // Create a display with showCardLabels disabled
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/displays',
      payload: {
        name: 'Bild-Only-Tablet',
        viewType: 'group_overview',
        language: 'de',
        viewConfig: {
          showCardLabels: false,
        },
      },
    });
    expect(createRes.statusCode).toBe(201);
    const created = createRes.json() as Display;
    expect(created.viewConfig.showCardLabels).toBe(false);

    // Seed a published plan and verify render payload carries showCardLabels: false
    const staff = (
      await app.inject({
        method: 'POST',
        url: '/api/people',
        payload: { name: 'Tanja', role: 'staff' },
      })
    ).json();

    await app.inject({
      method: 'PUT',
      url: '/api/plans/2026-12-01',
      payload: {
        templateId: DEFAULT_TEMPLATE_ID,
        presentClientIds: [],
        presentStaffIds: [staff.id],
        slotEntries: {
          'slot-forenoon': [
            {
              id: 'c-1',
              symbols: [{ symbolId: 'sym-walk', role: 'primary' }],
              staffIds: [staff.id],
              clientIds: [],
            },
          ],
        },
      },
    });

    const renderHidden = (
      await app.inject({
        method: 'GET',
        url: `/api/displays/${created.id}/render?date=2026-12-01`,
      })
    ).json() as Extract<DisplayRenderPayload, { mode: 'structured' }>;
    expect(renderHidden.mode).toBe('structured');
    expect(renderHidden.view.config.showCardLabels).toBe(false);

    // Toggle showCardLabels back on via PUT /api/displays/:id
    const updateOnRes = await app.inject({
      method: 'PUT',
      url: `/api/displays/${created.id}`,
      payload: { viewConfig: { showCardLabels: true } },
    });
    expect(updateOnRes.statusCode).toBe(200);
    expect((updateOnRes.json() as Display).viewConfig.showCardLabels).toBe(true);

    const renderVisible = (
      await app.inject({
        method: 'GET',
        url: `/api/displays/${created.id}/render?date=2026-12-01`,
      })
    ).json() as Extract<DisplayRenderPayload, { mode: 'structured' }>;
    expect(renderVisible.view.config.showCardLabels).toBe(true);

    // Toggle off on seeded default display and verify preview reflects showCardLabels: false
    const toggleOffDefault = await app.inject({
      method: 'PUT',
      url: `/api/displays/${DEFAULT_DISPLAY_ID}`,
      payload: { viewConfig: { showCardLabels: false } },
    });
    expect(toggleOffDefault.statusCode).toBe(200);
    expect((toggleOffDefault.json() as Display).viewConfig.showCardLabels).toBe(false);

    const previewRes = await app.inject({
      method: 'POST',
      url: `/api/displays/${DEFAULT_DISPLAY_ID}/preview`,
      payload: {
        date: '2026-12-02',
        plan: {
          templateId: DEFAULT_TEMPLATE_ID,
          presentClientIds: [],
          presentStaffIds: [staff.id],
          slotEntries: {},
        },
      },
    });
    expect(previewRes.statusCode).toBe(200);
    const previewPayload = previewRes.json() as Extract<
      DisplayRenderPayload,
      { mode: 'structured' }
    >;
    expect(previewPayload.view.config.showCardLabels).toBe(false);
  });
});
