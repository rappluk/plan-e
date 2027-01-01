import {
  CreateTemplateInputSchema,
  DEFAULT_DUTY_PICKER_CATEGORY,
  DuplicateTemplateInputSchema,
  getDefaultSlotPickerCategory,
  ImportTemplateCommitInputSchema,
  ImportTemplatePreviewInputSchema,
  PortableTemplateFileSchema,
  pruneCompositionSlotIds,
  remapCompositionSlotIds,
  ResolveTemplateIssuesInputSchema,
  UpdateTemplateInputSchema,
  type DutyResolutionAction,
  type PortableDutySpec,
  type PortableSlot,
  type PortableTemplateFile,
  type SymbolResolutionAction,
  type TemplateSlot,
  type TemplateView,
} from '@plan-e/shared';
import { and, eq, gte, inArray } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import crypto from 'node:crypto';
import type { DatabaseContext } from '../db/index.js';
import {
  dailyPlansTable,
  displayOverridesTable,
  displayViewAssignmentsTable,
  dutiesTable,
  dutyAssignmentsTable,
  symbolsTable,
} from '../db/schema.js';
import { mapDutyRow } from '../services/dutyService.js';
import { getLocalTodayDate, mapSymbolRow } from '../services/repository.js';
import {
  resolveDutyRef,
  resolvePortableTemplate,
  resolveSymbolRef,
  sanitizeTemplateId,
  serializeTemplateToPortableFile,
  slugifyTemplateBase,
  symbolIdToPortableRef,
  TEMPLATE_SCHEMA_REF,
  type TemplateFileStore,
} from '../services/templateFileStore.js';
import type { DisplayHub } from '../ws/displayHub.js';

function remapViewConfigSlotIds(
  cfg: TemplateView['config'],
  slotIdMap: Map<string, string>
): TemplateView['config'] {
  return {
    ...cfg,
    includedSlotIds: (cfg.includedSlotIds ?? []).map((id) => slotIdMap.get(id) ?? id),
    focusSlotId: cfg.focusSlotId ? (slotIdMap.get(cfg.focusSlotId) ?? cfg.focusSlotId) : null,
    ...(cfg.composition
      ? { composition: remapCompositionSlotIds(cfg.composition, slotIdMap) }
      : {}),
  };
}

function pruneDeletedSlotIdsFromViewConfig(
  cfg: TemplateView['config'],
  deletedSlotIds: ReadonlySet<string>
): TemplateView['config'] {
  if (deletedSlotIds.size === 0) return cfg;
  let nextComposition = cfg.composition;
  if (nextComposition) {
    const validIds = new Set<string>();
    for (const block of nextComposition.blocks) {
      for (const id of block.filter.slotIds) {
        if (!deletedSlotIds.has(id)) validIds.add(id);
      }
      if (block.filter.pinnedSlotId && !deletedSlotIds.has(block.filter.pinnedSlotId)) {
        validIds.add(block.filter.pinnedSlotId);
      }
    }
    nextComposition = pruneCompositionSlotIds(nextComposition, validIds);
  }
  return {
    ...cfg,
    includedSlotIds: (cfg.includedSlotIds ?? []).filter((id) => !deletedSlotIds.has(id)),
    focusSlotId:
      cfg.focusSlotId && deletedSlotIds.has(cfg.focusSlotId) ? null : cfg.focusSlotId,
    ...(nextComposition ? { composition: nextComposition } : {}),
  };
}

class ResolutionError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string
  ) {
    super(message);
  }
}

function applyTemplateResolutions(
  dbCtx: DatabaseContext,
  file: PortableTemplateFile,
  dutyResolutions: DutyResolutionAction[],
  symbolResolutions: SymbolResolutionAction[]
): PortableTemplateFile {
  const dutyBySlot = new Map(dutyResolutions.map((r) => [r.slotId, r]));
  const symbolBySlot = new Map(symbolResolutions.map((r) => [r.slotId, r]));

  const nextChronology = file.chronology.map((s) => ({ ...s }));
  const nextPlanInfo = file.planInfo.map((s) => ({ ...s }));
  const nextViews = file.views.map((v) => ({
    ...v,
    config: {
      ...v.config,
      includedSections: [...v.config.includedSections],
      includedSlotIds: [...v.config.includedSlotIds],
      ...(v.config.composition
        ? { composition: remapCompositionSlotIds(v.config.composition, new Map()) }
        : {}),
    },
  }));
  const removedSlotIds = new Set<string>();

  const runTx = dbCtx.sqlite.transaction(() => {
    const symbolsById = new Map(
      dbCtx.db.select().from(symbolsTable).all().map(mapSymbolRow).map((s) => [s.id, s])
    );

    const processSlots = (slots: PortableSlot[]): PortableSlot[] => {
      const kept: PortableSlot[] = [];
      for (const slot of slots) {
        const dutyAction = dutyBySlot.get(slot.id);
        if (dutyAction) {
          if (dutyAction.action === 'remove') {
            removedSlotIds.add(slot.id);
            continue;
          }

          if (dutyAction.action === 'map') {
            const dutyRow = dbCtx.db
              .select()
              .from(dutiesTable)
              .where(eq(dutiesTable.id, dutyAction.dutyId))
              .get();
            if (!dutyRow) {
              throw new ResolutionError(400, `Target duty "${dutyAction.dutyId}" not found`);
            }
            const mapped = mapDutyRow(dutyRow);
            const symRef = symbolIdToPortableRef(mapped.symbolId, symbolsById);
            slot.duty = {
              name: mapped.name,
              ...(symRef ? { symbol: symRef } : {}),
              ...(mapped.pickerCategory !== DEFAULT_DUTY_PICKER_CATEGORY
                ? { pickerCategory: mapped.pickerCategory }
                : {}),
              assigneeCount: mapped.assigneeCount,
              ...(Object.keys(mapped.nameTranslations).length > 0
                ? { nameTranslations: mapped.nameTranslations }
                : {}),
              ...(mapped.description ? { description: mapped.description } : {}),
            };
            delete slot.symbol;
          } else if (dutyAction.action === 'create') {
            const spec: PortableDutySpec = slot.duty ?? { name: slot.title };
            let existing = resolveDutyRef(spec.name, dbCtx.db);
            if (!existing) {
              const symResAction = symbolBySlot.get(slot.id);
              let dutySymbolId: string | null = null;
              if (spec.symbol) {
                dutySymbolId = resolveSymbolRef(spec.symbol, dbCtx.db)?.id ?? null;
              }
              if (!dutySymbolId && symResAction) {
                const chosen = symbolsById.get(symResAction.symbolId);
                if (!chosen) {
                  throw new ResolutionError(
                    400,
                    `Target symbol "${symResAction.symbolId}" not found`
                  );
                }
                dutySymbolId = chosen.id;
              }

              const newDutyId = `duty-${crypto.randomUUID().slice(0, 8)}`;
              dbCtx.db
                .insert(dutiesTable)
                .values({
                  id: newDutyId,
                  name: spec.name,
                  nameTranslationsJson: JSON.stringify(spec.nameTranslations ?? {}),
                  description: spec.description?.trim() || null,
                  symbolId: dutySymbolId,
                  pickerCategory:
                    spec.pickerCategory === undefined
                      ? DEFAULT_DUTY_PICKER_CATEGORY
                      : spec.pickerCategory?.trim() || null,
                  assigneeCount: spec.assigneeCount ?? 1,
                  excludedClientIdsJson: '[]',
                })
                .run();
              existing = mapDutyRow(
                dbCtx.db
                  .select()
                  .from(dutiesTable)
                  .where(eq(dutiesTable.id, newDutyId))
                  .get()!
              );
            }
            const symRef = symbolIdToPortableRef(existing.symbolId, symbolsById);
            slot.duty = {
              name: existing.name,
              ...(symRef ? { symbol: symRef } : {}),
              ...(existing.pickerCategory !== DEFAULT_DUTY_PICKER_CATEGORY
                ? { pickerCategory: existing.pickerCategory }
                : {}),
              assigneeCount: existing.assigneeCount,
              ...(Object.keys(existing.nameTranslations).length > 0
                ? { nameTranslations: existing.nameTranslations }
                : {}),
              ...(existing.description ? { description: existing.description } : {}),
            };
            if (slot.symbol && !resolveSymbolRef(slot.symbol, dbCtx.db)) {
              delete slot.symbol;
            }
          }
        }

        const symAction = symbolBySlot.get(slot.id);
        if (symAction && dutyAction?.action !== 'create' && dutyAction?.action !== 'map') {
          const chosen = symbolsById.get(symAction.symbolId);
          if (!chosen) {
            throw new ResolutionError(400, `Target symbol "${symAction.symbolId}" not found`);
          }
          slot.symbol = chosen.label.trim() || chosen.id;
        }

        kept.push(slot);
      }
      return kept;
    };

    const finalChronology = processSlots(nextChronology);
    const finalPlanInfo = processSlots(nextPlanInfo);

    for (const view of nextViews) {
      if (removedSlotIds.size > 0) {
        view.config = pruneDeletedSlotIdsFromViewConfig(view.config, removedSlotIds);
      }
    }

    return {
      ...file,
      $schema: file.$schema ?? TEMPLATE_SCHEMA_REF,
      chronology: finalChronology,
      planInfo: finalPlanInfo,
      views: nextViews,
    };
  });

  return runTx();
}

export function registerTemplateRoutes(
  app: FastifyInstance,
  dbCtx: DatabaseContext,
  hub: DisplayHub,
  templateFileStore: TemplateFileStore
): void {
  app.get('/api/templates', async () => templateFileStore.listTemplates());

  app.post('/api/templates', async (req, reply) => {
    const parsed = CreateTemplateInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.flatten() });
    }

    const templateId = templateFileStore.allocateTemplateId(parsed.data.name);
    const slotIdMap = new Map<string, string>();

    const runtimeSlots: TemplateSlot[] = parsed.data.slots.map((slot) => {
      const newSlotId =
        slot.id && !slot.id.startsWith('tmp-')
          ? slot.id
          : `slot-${crypto.randomUUID().slice(0, 8)}`;
      if (slot.id) {
        slotIdMap.set(slot.id, newSlotId);
      }
      return {
        id: newSlotId,
        templateId,
        section: slot.section,
        sortOrder: slot.sortOrder,
        startTime: slot.startTime,
        endTime: slot.endTime,
        title: slot.title,
        titleTranslations: slot.titleTranslations ?? {},
        slotType: slot.slotType,
        fillMode: slot.fillMode,
        allowAlternative: slot.slotType === 'activity' ? Boolean(slot.allowAlternative) : false,
        fixedSymbolId: slot.fixedSymbolId,
        dutyId: slot.dutyId,
        wizardHint: slot.wizardHint?.trim() || null,
        pickerCategory:
          slot.pickerCategory !== undefined
            ? slot.pickerCategory?.trim() || null
            : getDefaultSlotPickerCategory(slot.slotType),
        alternativePickerCategory:
          slot.slotType === 'activity'
            ? slot.alternativePickerCategory?.trim() || null
            : null,
        tags: slot.tags ?? [],
      };
    });

    const runtimeViews: TemplateView[] = parsed.data.views.map((view) => {
      const viewId =
        view.id && !view.id.startsWith('tmp-')
          ? view.id
          : `view-${crypto.randomUUID().slice(0, 8)}`;
      return {
        id: viewId,
        templateId,
        name: view.name,
        viewType: view.viewType,
        isDefault: view.isDefault,
        config: remapViewConfigSlotIds(view.config, slotIdMap),
      };
    });

    const portableFile = serializeTemplateToPortableFile(
      {
        name: parsed.data.name,
        description: parsed.data.description,
        enableSpecialAppointments: parsed.data.enableSpecialAppointments,
        specialAppointmentsPickerCategory:
          parsed.data.specialAppointmentsPickerCategory?.trim() || null,
        slots: runtimeSlots,
      },
      runtimeViews,
      dbCtx.db
    );

    templateFileStore.writeRawTemplateFile(templateId, portableFile);
    const saved = templateFileStore.getTemplateWithViews(templateId)!;
    return reply.code(201).send(saved);
  });

  app.post('/api/templates/import/preview', async (req, reply) => {
    const inputParsed = ImportTemplatePreviewInputSchema.safeParse(req.body);
    if (!inputParsed.success) {
      return reply.code(400).send({ error: inputParsed.error.flatten() });
    }

    const fileParsed = PortableTemplateFileSchema.safeParse(inputParsed.data.fileContent);
    if (!fileParsed.success) {
      const errors = fileParsed.error.issues.map((issue) => {
        const pathStr = issue.path.length > 0 ? `${issue.path.join('.')}: ` : '';
        return `${pathStr}${issue.message}`;
      });
      return {
        valid: false,
        suggestedId: '',
        name: '',
        description: '',
        slotCount: 0,
        viewCount: 0,
        missingDuties: [],
        missingSymbols: [],
        errors,
      };
    }

    const file = fileParsed.data;
    const suggestedId = inputParsed.data.suggestedId
      ? (sanitizeTemplateId(inputParsed.data.suggestedId) ??
        slugifyTemplateBase(inputParsed.data.suggestedId))
      : templateFileStore.allocateTemplateId(file.name);

    const { template, views } = resolvePortableTemplate(suggestedId, file, dbCtx.db);
    return {
      valid: true,
      suggestedId,
      name: file.name,
      description: file.description ?? '',
      slotCount: template.slots.length,
      viewCount: views.length,
      missingDuties: template.unresolvedIssues?.missingDuties ?? [],
      missingSymbols: template.unresolvedIssues?.missingSymbols ?? [],
      errors: [],
    };
  });

  app.post('/api/templates/import', async (req, reply) => {
    const inputParsed = ImportTemplateCommitInputSchema.safeParse(req.body);
    if (!inputParsed.success) {
      return reply.code(400).send({ error: inputParsed.error.flatten() });
    }

    const fileParsed = PortableTemplateFileSchema.safeParse(inputParsed.data.fileContent);
    if (!fileParsed.success) {
      return reply.code(400).send({ error: fileParsed.error.flatten() });
    }

    let targetId: string;
    if (inputParsed.data.id) {
      const sanitized = sanitizeTemplateId(inputParsed.data.id);
      if (!sanitized) {
        return reply
          .code(400)
          .send({ error: 'Invalid template id (expected lowercase [a-z0-9-])' });
      }
      if (templateFileStore.hasTemplate(sanitized) && !inputParsed.data.overwrite) {
        return reply.code(409).send({
          code: 'TEMPLATE_EXISTS',
          error: 'Template ID already exists',
          id: sanitized,
        });
      }
      targetId = sanitized;
    } else {
      targetId = templateFileStore.allocateTemplateId(fileParsed.data.name);
    }

    let resolvedFile: PortableTemplateFile;
    try {
      resolvedFile = applyTemplateResolutions(
        dbCtx,
        fileParsed.data,
        inputParsed.data.dutyResolutions,
        inputParsed.data.symbolResolutions
      );
    } catch (err) {
      if (err instanceof ResolutionError) {
        return reply.code(err.statusCode).send({ error: err.message });
      }
      throw err;
    }

    templateFileStore.writeRawTemplateFile(targetId, resolvedFile);
    hub.broadcastAllDisplays();
    const saved = templateFileStore.getTemplateWithViews(targetId)!;
    return reply.code(201).send(saved);
  });

  app.get<{ Params: { id: string } }>('/api/templates/:id/export', async (req, reply) => {
    const safeId = sanitizeTemplateId(req.params.id);
    if (!safeId) {
      return reply.code(404).send({ error: 'Template not found' });
    }
    const existing = templateFileStore.getTemplateWithViews(safeId);
    const rawFile = templateFileStore.getRawTemplateFile(safeId);
    if (!existing || !rawFile) {
      return reply.code(404).send({ error: 'Template not found' });
    }

    const portable = serializeTemplateToPortableFile(
      existing.template,
      existing.views,
      dbCtx.db,
      rawFile
    );
    const toExport: Record<string, unknown> = { ...portable };
    if (portable.views.length === 0) {
      delete toExport.views;
    }

    return reply
      .header('Content-Type', 'application/json; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="${safeId}.json"`)
      .send(JSON.stringify(toExport, null, 2) + '\n');
  });

  app.post<{ Params: { id: string } }>('/api/templates/:id/resolve', async (req, reply) => {
    const safeId = sanitizeTemplateId(req.params.id);
    const rawFile = safeId ? templateFileStore.getRawTemplateFile(safeId) : null;
    if (!safeId || !rawFile) {
      return reply.code(404).send({ error: 'Template not found' });
    }

    const parsed = ResolveTemplateIssuesInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.flatten() });
    }

    let updatedFile: PortableTemplateFile;
    try {
      updatedFile = applyTemplateResolutions(
        dbCtx,
        rawFile,
        parsed.data.dutyResolutions,
        parsed.data.symbolResolutions
      );
    } catch (err) {
      if (err instanceof ResolutionError) {
        return reply.code(err.statusCode).send({ error: err.message });
      }
      throw err;
    }

    templateFileStore.writeRawTemplateFile(safeId, updatedFile);
    hub.broadcastAllDisplays();
    return templateFileStore.getTemplateWithViews(safeId)!;
  });

  app.post<{ Params: { id: string } }>(
    '/api/templates/:id/duplicate',
    async (req, reply) => {
      const safeId = sanitizeTemplateId(req.params.id);
      const sourceRaw = safeId ? templateFileStore.getRawTemplateFile(safeId) : null;
      const source = safeId ? templateFileStore.getTemplateWithViews(safeId) : null;
      if (!safeId || !sourceRaw || !source) {
        return reply.code(404).send({ error: 'Template not found' });
      }

      const parsed = DuplicateTemplateInputSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return reply.code(400).send({ error: parsed.error.flatten() });
      }

      const newName = parsed.data.name || `${source.template.name} (Kopie)`;
      const newTemplateId = templateFileStore.allocateTemplateId(newName);
      const slotIdMap = new Map<string, string>();

      const remapSlot = (slot: PortableSlot): PortableSlot => {
        const newSlotId = `slot-${crypto.randomUUID().slice(0, 8)}`;
        slotIdMap.set(slot.id, newSlotId);
        return { ...slot, id: newSlotId };
      };

      const clonedChronology = sourceRaw.chronology.map(remapSlot);
      const clonedPlanInfo = sourceRaw.planInfo.map(remapSlot);
      const clonedViews = sourceRaw.views.map((view) => ({
        ...view,
        id: `view-${crypto.randomUUID().slice(0, 8)}`,
        config: remapViewConfigSlotIds(view.config, slotIdMap),
      }));

      templateFileStore.writeRawTemplateFile(newTemplateId, {
        ...sourceRaw,
        $schema: TEMPLATE_SCHEMA_REF,
        name: newName,
        chronology: clonedChronology,
        planInfo: clonedPlanInfo,
        views: clonedViews,
      });

      const duplicated = templateFileStore.getTemplateWithViews(newTemplateId)!;
      return reply.code(201).send(duplicated);
    }
  );

  app.put<{ Params: { id: string } }>('/api/templates/:id', async (req, reply) => {
    const templateId = sanitizeTemplateId(req.params.id);
    const prevRaw = templateId ? templateFileStore.getRawTemplateFile(templateId) : null;
    if (!templateId || !prevRaw) {
      return reply.code(404).send({ error: 'Template not found' });
    }

    const parsed = UpdateTemplateInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.flatten() });
    }

    const existingSlotIds = new Set([
      ...prevRaw.chronology.map((s) => s.id),
      ...prevRaw.planInfo.map((s) => s.id),
    ]);
    const slotIdMap = new Map<string, string>();

    const runtimeSlots: TemplateSlot[] = parsed.data.slots.map((slot) => {
      const isExisting = Boolean(slot.id && existingSlotIds.has(slot.id));
      const finalSlotId = isExisting
        ? slot.id!
        : slot.id && !slot.id.startsWith('tmp-')
          ? slot.id
          : `slot-${crypto.randomUUID().slice(0, 8)}`;
      if (slot.id) {
        slotIdMap.set(slot.id, finalSlotId);
      }
      return {
        id: finalSlotId,
        templateId,
        section: slot.section,
        sortOrder: slot.sortOrder,
        startTime: slot.startTime,
        endTime: slot.endTime,
        title: slot.title,
        titleTranslations: slot.titleTranslations ?? {},
        slotType: slot.slotType,
        fillMode: slot.fillMode,
        allowAlternative: slot.slotType === 'activity' ? Boolean(slot.allowAlternative) : false,
        fixedSymbolId: slot.fixedSymbolId,
        dutyId: slot.dutyId,
        wizardHint: slot.wizardHint?.trim() || null,
        pickerCategory:
          slot.pickerCategory !== undefined
            ? slot.pickerCategory?.trim() || null
            : getDefaultSlotPickerCategory(slot.slotType),
        alternativePickerCategory:
          slot.slotType === 'activity'
            ? slot.alternativePickerCategory?.trim() || null
            : null,
        tags: slot.tags ?? [],
      };
    });

    const keptSlotIds = new Set(runtimeSlots.map((s) => s.id));
    const deletedSlotIds = new Set(
      Array.from(existingSlotIds).filter((id) => !keptSlotIds.has(id))
    );

    let runtimeViews: TemplateView[];
    if (parsed.data.views !== undefined) {
      const existingViewIds = new Set(prevRaw.views.map((v) => v.id));
      runtimeViews = parsed.data.views.map((view) => {
        const isExistingView = Boolean(view.id && existingViewIds.has(view.id));
        const finalViewId = isExistingView
          ? view.id!
          : view.id && !view.id.startsWith('tmp-')
            ? view.id
            : `view-${crypto.randomUUID().slice(0, 8)}`;
        const remapped = remapViewConfigSlotIds(view.config, slotIdMap);
        return {
          id: finalViewId,
          templateId,
          name: view.name,
          viewType: view.viewType,
          isDefault: view.isDefault,
          config: pruneDeletedSlotIdsFromViewConfig(remapped, deletedSlotIds),
        };
      });
    } else {
      runtimeViews = templateFileStore.getViewsForTemplate(templateId).map((view) => {
        const remapped = remapViewConfigSlotIds(view.config, slotIdMap);
        return {
          ...view,
          config: pruneDeletedSlotIdsFromViewConfig(remapped, deletedSlotIds),
        };
      });
    }

    const portableFile = serializeTemplateToPortableFile(
      {
        name: parsed.data.name,
        description: parsed.data.description,
        enableSpecialAppointments: parsed.data.enableSpecialAppointments,
        specialAppointmentsPickerCategory:
          parsed.data.specialAppointmentsPickerCategory !== undefined
            ? parsed.data.specialAppointmentsPickerCategory?.trim() || null
            : prevRaw.specialAppointmentsPickerCategory?.trim() || null,
        slots: runtimeSlots,
      },
      runtimeViews,
      dbCtx.db,
      prevRaw
    );

    templateFileStore.writeRawTemplateFile(templateId, portableFile);
    hub.broadcastAllDisplays();
    return templateFileStore.getTemplateWithViews(templateId)!;
  });

  app.delete<{ Params: { id: string }; Querystring: { force?: string } }>(
    '/api/templates/:id',
    async (req, reply) => {
      const templateId = sanitizeTemplateId(req.params.id);
      if (!templateId || !templateFileStore.hasTemplate(templateId)) {
        return reply.code(404).send({ error: 'Template not found' });
      }

      if (templateFileStore.listTemplateIds().length <= 1) {
        return reply.code(400).send({
          code: 'LAST_TEMPLATE',
          error: 'At least one template must remain',
        });
      }

      const todayDate = getLocalTodayDate();
      const affectedPlans = dbCtx.db
        .select()
        .from(dailyPlansTable)
        .where(
          and(
            eq(dailyPlansTable.templateId, templateId),
            gte(dailyPlansTable.date, todayDate)
          )
        )
        .all();

      const force = req.query.force === 'true';
      if (affectedPlans.length > 0 && !force) {
        return reply.code(409).send({
          code: 'TEMPLATE_IN_USE',
          affectedDates: affectedPlans.map((p) => p.date),
        });
      }

      const tx = dbCtx.sqlite.transaction(() => {
        if (affectedPlans.length > 0) {
          const affectedDates = affectedPlans.map((p) => p.date);
          dbCtx.db
            .delete(dailyPlansTable)
            .where(inArray(dailyPlansTable.date, affectedDates))
            .run();
          dbCtx.db
            .delete(displayOverridesTable)
            .where(inArray(displayOverridesTable.date, affectedDates))
            .run();
          dbCtx.db
            .delete(dutyAssignmentsTable)
            .where(inArray(dutyAssignmentsTable.date, affectedDates))
            .run();
        }
        dbCtx.db
          .delete(displayViewAssignmentsTable)
          .where(eq(displayViewAssignmentsTable.templateId, templateId))
          .run();
      });

      tx();
      templateFileStore.deleteTemplateFile(templateId);
      hub.broadcastAllDisplays();
      return reply.code(204).send();
    }
  );
}
