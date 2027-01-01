import { z } from 'zod';
import { ComposableViewSpecSchema } from './viewComposition.js';

export * from './viewComposition.js';

export const TimeStringSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Expected HH:MM time format');

export const DateStringSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD date format');

export const PersonRoleSchema = z.enum(['client', 'staff']);
export type PersonRole = z.infer<typeof PersonRoleSchema>;

export const IsoWeekdaySchema = z.number().int().min(1).max(7); // 1 = Monday .. 7 = Sunday
export type IsoWeekday = z.infer<typeof IsoWeekdaySchema>;

export const PersonPresenceModeSchema = z.enum(['regular', 'irregular', 'adjacent']);
export type PersonPresenceMode = z.infer<typeof PersonPresenceModeSchema>;

export const PlannedAbsenceSchema = z
  .object({
    id: z.string().min(1),
    startDate: DateStringSchema,
    endDate: DateStringSchema,
    reason: z.string().trim().max(80).optional(),
  })
  .refine((a) => a.endDate >= a.startDate, {
    message: 'endDate must be on or after startDate',
    path: ['endDate'],
  });
export type PlannedAbsence = z.infer<typeof PlannedAbsenceSchema>;

/** Frame/theme colors strictly reserved for role differentiation (never randomized). */
export const ROLE_COLORS = {
  staff: '#059669',
  client: '#2563eb',
} as const;

export const PersonSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  role: PersonRoleSchema,
  photoUrl: z.string().nullable(),
  colorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  staffRoleTitle: z.string().nullable().optional(),
  clientRoom: z.string().nullable().optional(),
  presenceMode: PersonPresenceModeSchema.default('regular'),
  regularWeekdays: z.array(IsoWeekdaySchema).nullable().default(null),
  plannedAbsences: z.array(PlannedAbsenceSchema).default([]),
  validForDate: DateStringSchema.nullable().default(null),
  validUntilDate: DateStringSchema.nullable().optional(),
  createdAt: z.string(),
});
export type Person = z.infer<typeof PersonSchema>;

export const CreatePersonInputSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    role: PersonRoleSchema,
    staffRoleTitle: z.string().trim().max(80).optional(),
    clientRoom: z.string().trim().max(80).optional(),
    colorHex: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .optional(),
    presenceMode: PersonPresenceModeSchema.optional(),
    regularWeekdays: z.array(IsoWeekdaySchema).nullable().optional(),
    plannedAbsences: z.array(PlannedAbsenceSchema).optional(),
    validForDate: DateStringSchema.nullable().optional(),
    validUntilDate: DateStringSchema.nullable().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.validUntilDate) {
      if (!v.validForDate) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'validUntilDate requires validForDate to be set',
          path: ['validUntilDate'],
        });
      } else if (v.validUntilDate < v.validForDate) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'validUntilDate must be on or after validForDate',
          path: ['validUntilDate'],
        });
      }
    }
  });
export type CreatePersonInput = z.infer<typeof CreatePersonInputSchema>;

export const UpdatePersonInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  presenceMode: PersonPresenceModeSchema.optional(),
  regularWeekdays: z.array(IsoWeekdaySchema).nullable().optional(),
  plannedAbsences: z.array(PlannedAbsenceSchema).optional(),
  validUntilDate: DateStringSchema.nullable().optional(),
});
export type UpdatePersonInput = z.infer<typeof UpdatePersonInputSchema>;

export const RecurrenceTypeSchema = z.enum(['daily', 'weekly']);
export type RecurrenceType = z.infer<typeof RecurrenceTypeSchema>;

export const RecurringAppointmentSchema = z.object({
  id: z.string().min(1),
  clientId: z.string().min(1),
  symbolId: z.string().min(1),
  label: z.string().max(120).optional(),
  startTime: TimeStringSchema,
  endTime: TimeStringSchema.optional(),
  endsDay: z.boolean().default(false),
  recurrenceType: RecurrenceTypeSchema,
  weekdays: z.array(IsoWeekdaySchema).default([]),
});
export type RecurringAppointment = z.infer<typeof RecurringAppointmentSchema>;

export const CreateRecurringAppointmentInputSchema = z
  .object({
    clientId: z.string().min(1),
    symbolId: z.string().min(1),
    label: z.string().trim().max(120).optional(),
    startTime: TimeStringSchema,
    endTime: TimeStringSchema.optional(),
    endsDay: z.boolean().default(false),
    recurrenceType: RecurrenceTypeSchema,
    weekdays: z.array(IsoWeekdaySchema).default([]),
  })
  .refine(
    (v) => v.recurrenceType !== 'weekly' || v.weekdays.length >= 1,
    { message: 'Weekly recurring appointments require at least one weekday', path: ['weekdays'] }
  );
export type CreateRecurringAppointmentInput = z.input<typeof CreateRecurringAppointmentInputSchema>;

export const UpdateRecurringAppointmentInputSchema = z
  .object({
    symbolId: z.string().min(1).optional(),
    label: z.string().trim().max(120).nullable().optional(),
    startTime: TimeStringSchema.optional(),
    endTime: TimeStringSchema.nullable().optional(),
    endsDay: z.boolean().optional(),
    recurrenceType: RecurrenceTypeSchema.optional(),
    weekdays: z.array(IsoWeekdaySchema).optional(),
  })
  .refine(
    (v) => v.recurrenceType !== 'weekly' || !v.weekdays || v.weekdays.length >= 1,
    { message: 'Weekly recurring appointments require at least one weekday', path: ['weekdays'] }
  );
export type UpdateRecurringAppointmentInput = z.infer<typeof UpdateRecurringAppointmentInputSchema>;

export const ResolvedPersonSchema = PersonSchema.extend({
  isPlaceholder: z.boolean().optional(),
});
export type ResolvedPerson = z.infer<typeof ResolvedPersonSchema>;

export const SymbolCategoryMetaSchema = z.object({
  colorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional(),
  imageUrl: z.string().min(1).nullable().optional(),
});
export type SymbolCategoryMeta = z.infer<typeof SymbolCategoryMetaSchema>;

export const SymbolLibraryCategoryCountSchema = z.object({
  name: z.string().min(1),
  count: z.number().int().nonnegative(),
  representativeImageUrl: z.string().min(1).nullable().optional(),
});
export type SymbolLibraryCategoryCount = z.infer<
  typeof SymbolLibraryCategoryCountSchema
>;

export const SymbolLibrarySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string(),
  enabled: z.boolean(),
  isBuiltin: z.boolean(),
  priority: z.number().int().default(100),
  categoryMeta: z.record(z.string(), SymbolCategoryMetaSchema).default({}),
  categories: z.array(SymbolLibraryCategoryCountSchema).optional(),
});
export type SymbolLibrary = z.infer<typeof SymbolLibrarySchema>;

export const ReorderLibrariesInputSchema = z.object({
  orderedLibraryIds: z.array(z.string().min(1)).min(1),
});
export type ReorderLibrariesInput = z.infer<typeof ReorderLibrariesInputSchema>;

export const CreateLibraryInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(240).default(''),
});
export type CreateLibraryInput = z.infer<typeof CreateLibraryInputSchema>;

export const UpdateLibraryInputSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  description: z.string().trim().max(240).optional(),
  enabled: z.boolean().optional(),
  categoryMeta: z.record(z.string(), SymbolCategoryMetaSchema).optional(),
});
export type UpdateLibraryInput = z.infer<typeof UpdateLibraryInputSchema>;

export const CategoryPathSchema = z.array(z.string().trim().min(1)).min(1);
export type CategoryPath = z.infer<typeof CategoryPathSchema>;

export const CategoryPathsSchema = z.array(CategoryPathSchema);
export type CategoryPaths = z.infer<typeof CategoryPathsSchema>;

export const SymbolItemSchema = z.object({
  id: z.string().min(1),
  libraryId: z.string().min(1),
  label: z.string().min(1),
  imageUrl: z.string().min(1),
  category: z.string().min(1),
  subcategory: z.string().nullable().default(null),
  categoryPaths: CategoryPathsSchema.default([]),
  validForDate: DateStringSchema.nullable().default(null),
  tags: z.array(z.string()),
  synonyms: z.array(z.string()),
  translations: z.record(z.string(), z.string()).default({}),
  customProps: z.record(z.string(), z.unknown()),
});
export type SymbolItem = z.infer<typeof SymbolItemSchema>;

export const UpdateSymbolInputSchema = z.object({
  label: z.string().trim().min(1).max(80).optional(),
  category: z.string().trim().min(1).max(40).optional(),
  subcategory: z.string().trim().max(40).nullable().optional(),
  categoryPaths: CategoryPathsSchema.optional(),
  tags: z.array(z.string().trim().min(1)).optional(),
  synonyms: z.array(z.string().trim().min(1)).optional(),
  translations: z.record(z.string(), z.string()).optional(),
  customProps: z.record(z.string(), z.unknown()).optional(),
});
export type UpdateSymbolInput = z.infer<typeof UpdateSymbolInputSchema>;

export const SPECIAL_APPOINTMENTS_SLOT_KEY = '__special_appointments__';

export const RecordSymbolUsageInputSchema = z.object({
  symbolId: z.string().min(1),
  templateId: z.string().min(1).optional(),
  slotId: z.string().min(1).optional(),
  planDate: DateStringSchema.optional(),
});
export type RecordSymbolUsageInput = z.infer<typeof RecordSymbolUsageInputSchema>;

export const SymbolUsageStatSchema = z.object({
  symbolId: z.string().min(1),
  contextKey: z.string().min(1),
  useCount: z.number().int().nonnegative(),
  lastUsedAt: z.string(),
});
export type SymbolUsageStat = z.infer<typeof SymbolUsageStatSchema>;

export const SymbolUsageHistoryEntrySchema = z.object({
  id: z.string().min(1),
  symbolId: z.string().min(1),
  templateId: z.string().nullable(),
  slotId: z.string().nullable(),
  planDate: DateStringSchema.nullable(),
  usedAt: z.string(),
});
export type SymbolUsageHistoryEntry = z.infer<typeof SymbolUsageHistoryEntrySchema>;

export const SymbolReferenceSchema = z.object({
  kind: z.enum([
    'template_slot',
    'duty',
    'daily_plan',
    'display_override',
    'recurring_appointment',
  ]),
  label: z.string(),
});
export type SymbolReference = z.infer<typeof SymbolReferenceSchema>;

export const LibraryZipManifestSchema = z.object({
  format: z.literal('plan-e-symbol-library-v1'),
  name: z.string().trim().min(1),
  description: z.string().default(''),
  exportedAt: z.string(),
  categories: z
    .record(
      z.string(),
      z.object({
        colorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
        imageFile: z.string().min(1).optional(),
      })
    )
    .optional(),
  symbols: z.array(
    z.object({
      file: z.string().min(1),
      label: z.string().trim().min(1),
      category: z.string().trim().min(1),
      subcategory: z.string().trim().min(1).optional(),
      categoryPaths: CategoryPathsSchema.optional(),
      tags: z.array(z.string()).default([]),
      synonyms: z.array(z.string()).default([]),
      translations: z.record(z.string(), z.string()).default({}),
      customProps: z.record(z.string(), z.unknown()).default({}),
    })
  ),
});
export type LibraryZipManifest = z.infer<typeof LibraryZipManifestSchema>;

export const DutySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  nameTranslations: z.record(z.string(), z.string()).default({}),
  description: z.string().nullable().default(null),
  symbolId: z.string().nullable(),
  pickerCategory: z.string().nullable().default('duties'),
  assigneeCount: z.number().int().min(1),
  excludedClientIds: z.array(z.string()),
});
export type Duty = z.infer<typeof DutySchema>;

export const CreateDutyInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  nameTranslations: z.record(z.string(), z.string()).default({}),
  description: z.string().trim().max(240).nullable().optional(),
  symbolId: z.string().min(1).nullable().default(null),
  pickerCategory: z.string().trim().max(40).nullable().optional(),
  assigneeCount: z.number().int().min(1).max(20).default(1),
  excludedClientIds: z.array(z.string()).default([]),
});
export type CreateDutyInput = z.input<typeof CreateDutyInputSchema>;

export const UpdateDutyInputSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  nameTranslations: z.record(z.string(), z.string()).optional(),
  description: z.string().trim().max(240).nullable().optional(),
  symbolId: z.string().min(1).nullable().optional(),
  pickerCategory: z.string().trim().max(40).nullable().optional(),
  assigneeCount: z.number().int().min(1).max(20).optional(),
  excludedClientIds: z.array(z.string()).optional(),
});
export type UpdateDutyInput = z.infer<typeof UpdateDutyInputSchema>;

export const DutyAssignmentRecordSchema = z.object({
  id: z.string().min(1),
  date: DateStringSchema,
  dutyId: z.string().min(1),
  clientId: z.string().min(1),
});
export type DutyAssignmentRecord = z.infer<typeof DutyAssignmentRecordSchema>;

export const DutyAutoAssignModeSchema = z.enum(['longest_since', 'random']);
export type DutyAutoAssignMode = z.infer<typeof DutyAutoAssignModeSchema>;

export const DutyAutoAssignInputSchema = z.object({
  date: DateStringSchema,
  presentClientIds: z.array(z.string()),
  mode: DutyAutoAssignModeSchema.default('longest_since'),
});
export type DutyAutoAssignInput = z.infer<typeof DutyAutoAssignInputSchema>;

export const DutyAutoAssignResultSchema = z.object({
  dutyId: z.string().min(1),
  mode: DutyAutoAssignModeSchema,
  assignedClientIds: z.array(z.string()),
  lastAssignedByClientId: z.record(z.string(), DateStringSchema.nullable()),
  excludedClientIds: z.array(z.string()),
  shortfall: z.boolean(),
});
export type DutyAutoAssignResult = z.infer<typeof DutyAutoAssignResultSchema>;

export const DutyHistoryResponseSchema = z.object({
  dutyId: z.string().min(1),
  lastAssignedByClientId: z.record(z.string(), DateStringSchema.nullable()),
  recentAssignments: z.array(DutyAssignmentRecordSchema),
});
export type DutyHistoryResponse = z.infer<typeof DutyHistoryResponseSchema>;

export const SymbolRefRoleSchema = z.enum(['primary', 'alternative', 'food']);
export type SymbolRefRole = z.infer<typeof SymbolRefRoleSchema>;

export const CardSymbolRefKindSchema = z.enum(['symbol', 'note']);
export type CardSymbolRefKind = z.infer<typeof CardSymbolRefKindSchema>;

export const CardSymbolRefSchema = z
  .object({
    kind: CardSymbolRefKindSchema.optional(),
    symbolId: z.string().min(1).optional(),
    noteText: z.string().trim().min(1).max(160).optional(),
    role: SymbolRefRoleSchema.default('primary'),
    customLabel: z.string().max(80).optional(),
  })
  .superRefine((val, ctx) => {
    const isNote = val.kind === 'note' || (!val.symbolId && Boolean(val.noteText));
    if (isNote) {
      if (!val.noteText?.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Note card requires non-empty noteText',
          path: ['noteText'],
        });
      }
    } else if (!val.symbolId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Symbol reference requires symbolId',
        path: ['symbolId'],
      });
    }
  });
export type CardSymbolRef = z.infer<typeof CardSymbolRefSchema>;

export function isNoteSymbolRef(
  ref: Pick<CardSymbolRef, 'kind' | 'symbolId' | 'noteText'> | null | undefined
): boolean {
  if (!ref) return false;
  return ref.kind === 'note' || (!ref.symbolId && Boolean(ref.noteText?.trim()));
}

/**
 * Unified AssociationCard primitive shared across all slot types:
 * - Meal Card (locked meal symbol + 0..N optional food symbols, no people)
 * - Activity Group (primary + optional alternative symbol when allowAlternative is enabled)
 * - Duty Assignment (duty symbol + assigned clients)
 * - Info Slot (1 primary symbol + optional label, no people)
 * - Special Appointment (1 primary symbol + target clients + time)
 */
export const AssociationCardSchema = z.object({
  id: z.string().min(1),
  symbols: z.array(CardSymbolRefSchema),
  staffIds: z.array(z.string()),
  clientIds: z.array(z.string()),
  startTime: TimeStringSchema.optional(),
  endTime: TimeStringSchema.optional(),
  label: z.string().max(120).optional(),
  endsDay: z.boolean().optional(),
  recurringAppointmentId: z.string().min(1).optional(),
});
export type AssociationCard = z.infer<typeof AssociationCardSchema>;

export const SlotSectionSchema = z.enum(['chronology', 'plan_info']);
export type SlotSection = z.infer<typeof SlotSectionSchema>;

export const SlotTypeSchema = z.enum(['meal', 'activity', 'duty', 'info']);
export type SlotType = z.infer<typeof SlotTypeSchema>;

export const SlotFillModeSchema = z.enum(['fixed', 'prompt_daily']);
export type SlotFillMode = z.infer<typeof SlotFillModeSchema>;

export const PortableDutySpecSchema = z.object({
  name: z.string().trim().min(1).max(80),
  symbol: z.string().trim().min(1).nullable().optional(),
  pickerCategory: z.string().trim().max(40).nullable().optional(),
  assigneeCount: z.number().int().min(1).max(20).optional(),
  nameTranslations: z.record(z.string(), z.string()).optional(),
  description: z.string().trim().max(240).nullable().optional(),
});
export type PortableDutySpec = z.infer<typeof PortableDutySpecSchema>;

export const PortableSlotSchema = z.object({
  id: z.string().trim().min(1).max(80),
  title: z.string().trim().min(1).max(80),
  titleTranslations: z.record(z.string(), z.string()).optional(),
  startTime: TimeStringSchema.nullable().optional(),
  endTime: TimeStringSchema.nullable().optional(),
  type: SlotTypeSchema,
  fillMode: SlotFillModeSchema.default('prompt_daily'),
  allowAlternative: z.boolean().optional(),
  symbol: z.string().trim().min(1).nullable().optional(),
  duty: PortableDutySpecSchema.nullable().optional(),
  wizardHint: z.string().trim().max(240).nullable().optional(),
  pickerCategory: z.string().trim().max(40).nullable().optional(),
  alternativePickerCategory: z.string().trim().max(40).nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(32)).default([]),
});
export type PortableSlot = z.infer<typeof PortableSlotSchema>;

export const MissingDutyIssueSchema = z.object({
  slotId: z.string().min(1),
  slotTitle: z.string().min(1),
  dutySpec: PortableDutySpecSchema,
});
export type MissingDutyIssue = z.infer<typeof MissingDutyIssueSchema>;

export const MissingSymbolIssueSchema = z.object({
  slotId: z.string().min(1),
  slotTitle: z.string().min(1),
  symbolRef: z.string().min(1),
});
export type MissingSymbolIssue = z.infer<typeof MissingSymbolIssueSchema>;

export const TemplateResolutionIssuesSchema = z.object({
  missingDuties: z.array(MissingDutyIssueSchema).default([]),
  missingSymbols: z.array(MissingSymbolIssueSchema).default([]),
});
export type TemplateResolutionIssues = z.infer<typeof TemplateResolutionIssuesSchema>;

export const TemplateSlotSchema = z.object({
  id: z.string().min(1),
  templateId: z.string().min(1),
  section: SlotSectionSchema,
  sortOrder: z.number().int(),
  startTime: TimeStringSchema.nullable(),
  endTime: TimeStringSchema.nullable(),
  title: z.string().min(1),
  titleTranslations: z.record(z.string(), z.string()).optional(),
  slotType: SlotTypeSchema,
  fillMode: SlotFillModeSchema,
  allowAlternative: z.boolean().default(false),
  fixedSymbolId: z.string().nullable(),
  dutyId: z.string().nullable(),
  wizardHint: z.string().nullable().optional(),
  pickerCategory: z.string().nullable().default(null),
  alternativePickerCategory: z.string().nullable().default(null),
  tags: z.array(z.string().trim().min(1).max(32)).default([]),
});
export type TemplateSlot = z.infer<typeof TemplateSlotSchema>;

export const TemplateSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string(),
  enableSpecialAppointments: z.boolean(),
  specialAppointmentsPickerCategory: z.string().nullable().default(null),
  slots: z.array(TemplateSlotSchema),
  unresolvedIssues: TemplateResolutionIssuesSchema.optional(),
  filePath: z.string().optional(),
});
export type Template = z.infer<typeof TemplateSchema>;

export const ViewTypeSchema = z.enum([
  'group_overview',
  'single_client',
  'current_item_focus',
  'custom_sections',
]);
export type ViewType = z.infer<typeof ViewTypeSchema>;

export const ChronologyWindowModeSchema = z.enum(['full', 'current_and_next']);
export type ChronologyWindowMode = z.infer<typeof ChronologyWindowModeSchema>;

export const ViewLayoutModeSchema = z.enum(['standard', 'tv_landscape', 'tablet_portrait']);
export type ViewLayoutMode = z.infer<typeof ViewLayoutModeSchema>;

export const TemplateViewConfigSchema = z.object({
  includedSections: z.array(SlotSectionSchema).default(['chronology', 'plan_info']),
  includedSlotIds: z.array(z.string()).default([]),
  focusSlotId: z.string().nullable().default(null),
  showNowIndicator: z.boolean().default(true),
  showCardLabels: z.boolean().default(true),
  colorMode: z.enum(['weekday', 'client', 'none']).default('weekday'),
  chronologyWindowMode: ChronologyWindowModeSchema.default('full'),
  layoutMode: ViewLayoutModeSchema.default('standard'),
  composition: ComposableViewSpecSchema.optional(),
});
export type TemplateViewConfig = z.infer<typeof TemplateViewConfigSchema>;

export const SavedViewPresetSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(240).default(''),
  viewType: ViewTypeSchema,
  config: TemplateViewConfigSchema,
  isBuiltin: z.boolean().default(false),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type SavedViewPreset = z.infer<typeof SavedViewPresetSchema>;

export const CreateSavedViewInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(240).default(''),
  viewType: ViewTypeSchema,
  config: TemplateViewConfigSchema,
});
export type CreateSavedViewInput = z.input<typeof CreateSavedViewInputSchema>;

export const UpdateSavedViewInputSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  description: z.string().trim().max(240).optional(),
  viewType: ViewTypeSchema.optional(),
  config: TemplateViewConfigSchema.optional(),
});
export type UpdateSavedViewInput = z.infer<typeof UpdateSavedViewInputSchema>;

export const PortableTemplateViewSchema = z.object({
  id: z.string().trim().min(1).max(80),
  name: z.string().trim().min(1).max(80),
  viewType: ViewTypeSchema,
  isDefault: z.boolean().optional(),
  config: TemplateViewConfigSchema,
});
export type PortableTemplateView = z.infer<typeof PortableTemplateViewSchema>;

export const PortableTemplateFileSchema = z.object({
  $schema: z.string().optional(),
  format: z.literal('plan-e-template-v2'),
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(240).default(''),
  enableSpecialAppointments: z.boolean().default(true),
  specialAppointmentsPickerCategory: z.string().trim().max(40).nullable().optional(),
  chronology: z.array(PortableSlotSchema).default([]),
  planInfo: z.array(PortableSlotSchema).default([]),
  views: z.array(PortableTemplateViewSchema).default([]),
});
export type PortableTemplateFile = z.infer<typeof PortableTemplateFileSchema>;

export const DutyResolutionActionSchema = z.discriminatedUnion('action', [
  z.object({ slotId: z.string().min(1), action: z.literal('create') }),
  z.object({ slotId: z.string().min(1), action: z.literal('map'), dutyId: z.string().min(1) }),
  z.object({ slotId: z.string().min(1), action: z.literal('remove') }),
]);
export type DutyResolutionAction = z.infer<typeof DutyResolutionActionSchema>;

export const SymbolResolutionActionSchema = z.object({
  slotId: z.string().min(1),
  symbolId: z.string().min(1),
});
export type SymbolResolutionAction = z.infer<typeof SymbolResolutionActionSchema>;

export const ImportTemplatePreviewInputSchema = z.object({
  fileContent: z.unknown(),
  suggestedId: z.string().trim().min(1).max(80).optional(),
});
export type ImportTemplatePreviewInput = z.infer<typeof ImportTemplatePreviewInputSchema>;

export const ImportTemplatePreviewResponseSchema = z.object({
  valid: z.boolean(),
  suggestedId: z.string(),
  name: z.string(),
  description: z.string(),
  slotCount: z.number().int(),
  viewCount: z.number().int(),
  missingDuties: z.array(MissingDutyIssueSchema),
  missingSymbols: z.array(MissingSymbolIssueSchema),
  errors: z.array(z.string()).default([]),
});
export type ImportTemplatePreviewResponse = z.infer<typeof ImportTemplatePreviewResponseSchema>;

export const ImportTemplateCommitInputSchema = z.object({
  fileContent: z.unknown(),
  id: z.string().trim().min(1).max(80).optional(),
  overwrite: z.boolean().default(false),
  dutyResolutions: z.array(DutyResolutionActionSchema).default([]),
  symbolResolutions: z.array(SymbolResolutionActionSchema).default([]),
});
export type ImportTemplateCommitInput = z.input<typeof ImportTemplateCommitInputSchema>;

export const ResolveTemplateIssuesInputSchema = z.object({
  dutyResolutions: z.array(DutyResolutionActionSchema).default([]),
  symbolResolutions: z.array(SymbolResolutionActionSchema).default([]),
});
export type ResolveTemplateIssuesInput = z.input<typeof ResolveTemplateIssuesInputSchema>;

export const DEFAULT_VIEW_CONFIG_BY_TYPE: Record<ViewType, TemplateViewConfig> = {
  group_overview: {
    includedSections: ['chronology', 'plan_info'],
    includedSlotIds: [],
    focusSlotId: null,
    showNowIndicator: true,
    showCardLabels: true,
    colorMode: 'weekday',
    chronologyWindowMode: 'current_and_next',
    layoutMode: 'tv_landscape',
  },
  single_client: {
    includedSections: ['chronology', 'plan_info'],
    includedSlotIds: [],
    focusSlotId: null,
    showNowIndicator: true,
    showCardLabels: true,
    colorMode: 'weekday',
    chronologyWindowMode: 'full',
    layoutMode: 'tablet_portrait',
  },
  current_item_focus: {
    includedSections: ['chronology'],
    includedSlotIds: [],
    focusSlotId: null,
    showNowIndicator: true,
    showCardLabels: true,
    colorMode: 'weekday',
    chronologyWindowMode: 'current_and_next',
    layoutMode: 'standard',
  },
  custom_sections: {
    includedSections: ['chronology', 'plan_info'],
    includedSlotIds: [],
    focusSlotId: null,
    showNowIndicator: true,
    showCardLabels: true,
    colorMode: 'weekday',
    chronologyWindowMode: 'full',
    layoutMode: 'standard',
  },
};

export function getDefaultViewConfig(viewType: ViewType): TemplateViewConfig {
  const base = DEFAULT_VIEW_CONFIG_BY_TYPE[viewType];
  return {
    ...base,
    includedSections: [...base.includedSections],
    includedSlotIds: [...base.includedSlotIds],
  };
}

export const TemplateViewSchema = z.object({
  id: z.string().min(1),
  templateId: z.string().min(1),
  name: z.string().min(1),
  viewType: ViewTypeSchema,
  isDefault: z.boolean(),
  config: TemplateViewConfigSchema,
});
export type TemplateView = z.infer<typeof TemplateViewSchema>;

export const DisplaySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  language: z.string().trim().min(2).max(16).default('de'),
  viewType: ViewTypeSchema.default('group_overview'),
  viewConfig: TemplateViewConfigSchema.default(DEFAULT_VIEW_CONFIG_BY_TYPE.group_overview),
  targetClientId: z.string().nullable().default(null),
  linkedViewId: z.string().min(1).nullable().default(null),
  clientSubsetIds: z.array(z.string().min(1)).default([]),
  activeOverrideViewId: z.string().nullable(),
  onlineCount: z.number().int().nonnegative().optional(),
});
export type Display = z.infer<typeof DisplaySchema>;

export const CreateDisplayInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  language: z.string().trim().min(2).max(16).default('de'),
  viewType: ViewTypeSchema.default('group_overview'),
  viewConfig: TemplateViewConfigSchema.partial().optional(),
  targetClientId: z.string().min(1).nullable().default(null),
  linkedViewId: z.string().min(1).nullable().default(null),
  clientSubsetIds: z.array(z.string().min(1)).default([]),
});
export type CreateDisplayInput = z.input<typeof CreateDisplayInputSchema>;

export const UpdateDisplayInputSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  language: z.string().trim().min(2).max(16).optional(),
  viewType: ViewTypeSchema.optional(),
  viewConfig: TemplateViewConfigSchema.partial().optional(),
  targetClientId: z.string().min(1).nullable().optional(),
  linkedViewId: z.string().min(1).nullable().optional(),
  clientSubsetIds: z.array(z.string().min(1)).optional(),
});
export type UpdateDisplayInput = z.infer<typeof UpdateDisplayInputSchema>;

export const TemplateSlotInputSchema = z.object({
  id: z.string().min(1).optional(),
  section: SlotSectionSchema,
  sortOrder: z.number().int(),
  startTime: TimeStringSchema.nullable().default(null),
  endTime: TimeStringSchema.nullable().default(null),
  title: z.string().trim().min(1).max(80),
  titleTranslations: z.record(z.string(), z.string()).default({}),
  slotType: SlotTypeSchema,
  fillMode: SlotFillModeSchema.default('prompt_daily'),
  allowAlternative: z.boolean().default(false),
  fixedSymbolId: z.string().min(1).nullable().default(null),
  dutyId: z.string().min(1).nullable().default(null),
  wizardHint: z.string().trim().max(240).nullable().optional(),
  pickerCategory: z.string().trim().max(40).nullable().optional(),
  alternativePickerCategory: z.string().trim().max(40).nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(32)).default([]),
});
export type TemplateSlotInput = z.input<typeof TemplateSlotInputSchema>;

export const TemplateViewInputSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().trim().min(1).max(80),
  viewType: ViewTypeSchema,
  isDefault: z.boolean().default(false),
  config: TemplateViewConfigSchema,
});
export type TemplateViewInput = z.input<typeof TemplateViewInputSchema>;

export const CreateTemplateInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(240).default(''),
  enableSpecialAppointments: z.boolean().default(true),
  specialAppointmentsPickerCategory: z.string().trim().max(40).nullable().optional(),
  slots: z.array(TemplateSlotInputSchema).default([]),
  views: z.array(TemplateViewInputSchema).default([]),
});
export type CreateTemplateInput = z.input<typeof CreateTemplateInputSchema>;

export const UpdateTemplateInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(240).default(''),
  enableSpecialAppointments: z.boolean(),
  specialAppointmentsPickerCategory: z.string().trim().max(40).nullable().optional(),
  slots: z.array(TemplateSlotInputSchema),
  views: z.array(TemplateViewInputSchema).optional(),
});
export type UpdateTemplateInput = z.input<typeof UpdateTemplateInputSchema>;

export const DuplicateTemplateInputSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
});
export type DuplicateTemplateInput = z.input<typeof DuplicateTemplateInputSchema>;

export const DisplayViewAssignmentSchema = z.object({
  id: z.string().min(1),
  displayId: z.string().min(1),
  templateId: z.string().min(1),
  viewId: z.string().min(1),
  targetClientId: z.string().nullable().default(null),
});
export type DisplayViewAssignment = z.infer<typeof DisplayViewAssignmentSchema>;

export const UpdateDisplayAssignmentInputSchema = z.object({
  templateId: z.string().min(1).optional(),
  viewId: z.string().min(1).optional(),
  targetClientId: z.string().min(1).nullable().optional(),
});
export type UpdateDisplayAssignmentInput = z.infer<typeof UpdateDisplayAssignmentInputSchema>;

export const DailyPlanStatusSchema = z.enum(['preplanned', 'published']);
export type DailyPlanStatus = z.infer<typeof DailyPlanStatusSchema>;

export const DailyPlanSchema = z.object({
  date: DateStringSchema,
  status: DailyPlanStatusSchema,
  templateId: z.string().min(1),
  presentClientIds: z.array(z.string()),
  presentStaffIds: z.array(z.string()),
  slotEntries: z.record(z.string(), z.array(AssociationCardSchema)),
  specialAppointments: z.array(AssociationCardSchema),
  updatedAt: z.string(),
});
export type DailyPlan = z.infer<typeof DailyPlanSchema>;

export const SaveDailyPlanInputSchema = z.object({
  status: DailyPlanStatusSchema.default('published'),
  templateId: z.string().min(1),
  presentClientIds: z.array(z.string()),
  presentStaffIds: z.array(z.string()),
  slotEntries: z.record(z.string(), z.array(AssociationCardSchema)),
  specialAppointments: z.array(AssociationCardSchema).default([]),
  confirmResetOverrides: z.boolean().optional(),
});
export type SaveDailyPlanInput = z.infer<typeof SaveDailyPlanInputSchema>;

export const PreviewDisplayPlanInputSchema = z.object({
  date: DateStringSchema,
  plan: SaveDailyPlanInputSchema,
  viewType: ViewTypeSchema.optional(),
  viewConfig: TemplateViewConfigSchema.partial().optional(),
  targetClientId: z.string().min(1).nullable().optional(),
  linkedViewId: z.string().min(1).nullable().default(null),
  clientSubsetIds: z.array(z.string().min(1)).default([]),
  language: z.string().trim().min(2).max(16).optional(),
});
export type PreviewDisplayPlanInput = z.input<typeof PreviewDisplayPlanInputSchema>;

export const StatelessViewPreviewInputSchema = z.object({
  date: DateStringSchema,
  plan: SaveDailyPlanInputSchema,
  viewType: ViewTypeSchema,
  viewConfig: TemplateViewConfigSchema.partial().optional(),
  language: z.string().trim().min(2).max(16).default('de'),
  targetClientId: z.string().min(1).nullable().optional(),
  linkedViewId: z.string().min(1).nullable().default(null),
  clientSubsetIds: z.array(z.string().min(1)).default([]),
});
export type StatelessViewPreviewInput = z.input<typeof StatelessViewPreviewInputSchema>;

export const ProjectedSymbolSchema = z.object({
  kind: CardSymbolRefKindSchema.optional(),
  role: SymbolRefRoleSchema,
  symbol: SymbolItemSchema.optional(),
  noteText: z.string().optional(),
  customLabel: z.string().optional(),
});
export type ProjectedSymbol = z.infer<typeof ProjectedSymbolSchema>;

export function isProjectedNoteSymbol(
  ref: ProjectedSymbol | null | undefined
): boolean {
  if (!ref) return false;
  return ref.kind === 'note' || (!ref.symbol && Boolean(ref.noteText?.trim()));
}

export const EmbeddedAppointmentSchema = z.object({
  id: z.string(),
  startTime: z.string().optional(),
  endTime: z.string().optional(),
  label: z.string().optional(),
  endsDay: z.boolean().optional(),
  symbols: z.array(ProjectedSymbolSchema),
});
export type EmbeddedAppointment = z.infer<typeof EmbeddedAppointmentSchema>;

export const ProjectedClientMemberSchema = z.object({
  person: ResolvedPersonSchema,
  embeddedAppointments: z.array(EmbeddedAppointmentSchema).default([]),
});
export type ProjectedClientMember = z.infer<typeof ProjectedClientMemberSchema>;

export const ProjectedCardSchema = z.object({
  id: z.string(),
  symbols: z.array(ProjectedSymbolSchema),
  staff: z.array(ResolvedPersonSchema),
  clients: z.array(ProjectedClientMemberSchema),
  startTime: z.string().optional(),
  endTime: z.string().optional(),
  label: z.string().optional(),
  endsDay: z.boolean().optional(),
  isSpecialAppointment: z.boolean().optional(),
});
export type ProjectedCard = z.infer<typeof ProjectedCardSchema>;

export const ProjectedSlotSchema = z.object({
  slot: TemplateSlotSchema,
  cards: z.array(ProjectedCardSchema),
  isFreeTime: z.boolean().optional(),
});
export type ProjectedSlot = z.infer<typeof ProjectedSlotSchema>;

export const OverrideCanvasItemSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(['symbol_card', 'person_badge', 'group_box', 'text_label']),
  x: z.number(),
  y: z.number(),
  w: z.number().positive(),
  h: z.number().positive(),
  symbol: SymbolItemSchema.optional(),
  person: ResolvedPersonSchema.optional(),
  label: z.string().optional(),
  timeLabel: z.string().optional(),
  colorHex: z.string().optional(),
});
export type OverrideCanvasItem = z.infer<typeof OverrideCanvasItemSchema>;

export const DisplayRenderPayloadSchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('unplanned'),
    display: DisplaySchema,
    date: DateStringSchema,
    serverTimeIso: z.string(),
  }),
  z.object({
    mode: z.literal('structured'),
    display: DisplaySchema,
    view: TemplateViewSchema,
    date: DateStringSchema,
    templateName: z.string(),
    presentClients: z.array(ResolvedPersonSchema),
    presentStaff: z.array(ResolvedPersonSchema),
    slots: z.array(ProjectedSlotSchema),
    specialAppointments: z.array(ProjectedCardSchema),
    targetClient: ResolvedPersonSchema.nullable().optional(),
    targetClientMissing: z.boolean().optional(),
    targetClientAbsent: z.boolean().optional(),
    isUnplanned: z.boolean().default(false),
    staticSymbols: z.record(z.string(), ProjectedSymbolSchema).default({}),
    updatedAt: z.string(),
    serverTimeIso: z.string(),
  }),
  z.object({
    mode: z.literal('override'),
    display: DisplaySchema,
    date: DateStringSchema,
    virtualWidth: z.number().int().positive(),
    virtualHeight: z.number().int().positive(),
    items: z.array(OverrideCanvasItemSchema),
    updatedAt: z.string(),
    serverTimeIso: z.string(),
  }),
]);
export type DisplayRenderPayload = z.infer<typeof DisplayRenderPayloadSchema>;

export const WsDisplayMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('display_snapshot'),
    payload: DisplayRenderPayloadSchema,
  }),
  z.object({
    type: z.literal('pong'),
    serverTimeIso: z.string(),
  }),
]);
export type WsDisplayMessage = z.infer<typeof WsDisplayMessageSchema>;

export const SymbolCategorySummarySchema = z.object({
  category: z.string().min(1),
  count: z.number().int().nonnegative(),
});
export type SymbolCategorySummary = z.infer<typeof SymbolCategorySummarySchema>;

export const PickerCategorySectionSummarySchema = z.object({
  category: z.string().min(1),
  totalCount: z.number().int().nonnegative(),
  representativeSymbol: SymbolItemSchema.nullable(),
});
export type PickerCategorySectionSummary = z.infer<
  typeof PickerCategorySectionSummarySchema
>;

export const PickerOverviewResponseSchema = z.object({
  categories: z.array(SymbolCategorySummarySchema),
  topFrequent: z.array(SymbolItemSchema),
  hasUsageHistory: z.boolean(),
  frequentCategorySections: z.array(PickerCategorySectionSummarySchema),
  totalSymbols: z.number().int().nonnegative(),
});
export type PickerOverviewResponse = z.infer<typeof PickerOverviewResponseSchema>;

export const PickerBranchChildNodeSchema = z.object({
  name: z.string(),
  path: z.array(z.string()),
  pathKey: z.string(),
  totalCount: z.number().int().nonnegative(),
  directCount: z.number().int().nonnegative(),
  imageUrl: z.string().nullable(),
  totalUsage: z.number().int().nonnegative().optional(),
  totalScore: z.number().nonnegative().optional(),
});
export type PickerBranchChildNode = z.infer<typeof PickerBranchChildNodeSchema>;

export const PickerBranchResponseSchema = z.object({
  path: z.array(z.string()),
  breadcrumbs: z.array(z.array(z.string())),
  totalCount: z.number().int().nonnegative(),
  childNodes: z.array(PickerBranchChildNodeSchema),
  topFrequent: z.array(SymbolItemSchema),
  items: z.array(SymbolItemSchema),
  hasMore: z.boolean(),
});
export type PickerBranchResponse = z.infer<typeof PickerBranchResponseSchema>;

export const PickerSearchResponseSchema = z.object({
  items: z.array(SymbolItemSchema),
  total: z.number().int().nonnegative(),
  hasMore: z.boolean(),
});
export type PickerSearchResponse = z.infer<typeof PickerSearchResponseSchema>;

export const BootstrapPayloadSchema = z.object({
  people: z.array(PersonSchema),
  recurringAppointments: z.array(RecurringAppointmentSchema).default([]),
  libraries: z.array(SymbolLibrarySchema),
  symbols: z.array(SymbolItemSchema),
  symbolCategories: z.array(SymbolCategorySummarySchema).optional(),
  symbolUsage: z.array(SymbolUsageStatSchema).default([]),
  duties: z.array(DutySchema).default([]),
  templates: z.array(TemplateSchema),
  views: z.array(TemplateViewSchema),
  savedViews: z.array(SavedViewPresetSchema).default([]),
  displays: z.array(DisplaySchema),
  displayAssignments: z.array(DisplayViewAssignmentSchema).default([]),
  todayDate: DateStringSchema,
  todayPlan: DailyPlanSchema.nullable(),
});
export type BootstrapPayload = z.infer<typeof BootstrapPayloadSchema>;
