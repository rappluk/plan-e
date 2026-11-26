import { z } from 'zod';

export const TimeStringSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Expected HH:MM time format');

export const DateStringSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD date format');

export const PersonRoleSchema = z.enum(['client', 'staff']);
export type PersonRole = z.infer<typeof PersonRoleSchema>;

export const PersonSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  role: PersonRoleSchema,
  photoUrl: z.string().nullable(),
  colorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  createdAt: z.string(),
});
export type Person = z.infer<typeof PersonSchema>;

export const CreatePersonInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  role: PersonRoleSchema,
  colorHex: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
});
export type CreatePersonInput = z.infer<typeof CreatePersonInputSchema>;

export const ResolvedPersonSchema = PersonSchema.extend({
  isPlaceholder: z.boolean().optional(),
});
export type ResolvedPerson = z.infer<typeof ResolvedPersonSchema>;

export const SymbolLibrarySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string(),
  enabled: z.boolean(),
  isBuiltin: z.boolean(),
});
export type SymbolLibrary = z.infer<typeof SymbolLibrarySchema>;

export const SymbolItemSchema = z.object({
  id: z.string().min(1),
  libraryId: z.string().min(1),
  label: z.string().min(1),
  imageUrl: z.string().min(1),
  category: z.string().min(1),
  tags: z.array(z.string()),
  synonyms: z.array(z.string()),
  customProps: z.record(z.string(), z.unknown()),
});
export type SymbolItem = z.infer<typeof SymbolItemSchema>;

export const SymbolRefRoleSchema = z.enum(['primary', 'alternative']);
export type SymbolRefRole = z.infer<typeof SymbolRefRoleSchema>;

export const CardSymbolRefSchema = z.object({
  symbolId: z.string().min(1),
  role: SymbolRefRoleSchema.default('primary'),
});
export type CardSymbolRef = z.infer<typeof CardSymbolRefSchema>;

/**
 * Unified AssociationCard primitive shared across all slot types:
 * - Symbol-Person Association (Phase 1)
 * - Simple Symbol Slot
 * - Activity Group (+ Alternative)
 * - Duty Assignment
 * - Special Appointment
 */
export const AssociationCardSchema = z.object({
  id: z.string().min(1),
  symbols: z.array(CardSymbolRefSchema),
  staffIds: z.array(z.string()),
  clientIds: z.array(z.string()),
  startTime: TimeStringSchema.optional(),
  endTime: TimeStringSchema.optional(),
  label: z.string().max(120).optional(),
});
export type AssociationCard = z.infer<typeof AssociationCardSchema>;

export const SlotSectionSchema = z.enum(['chronology', 'plan_info', 'sub_chronology']);
export type SlotSection = z.infer<typeof SlotSectionSchema>;

export const SlotTypeSchema = z.enum([
  'symbol_person_assoc',
  'simple_symbol',
  'activity_group',
  'activity_group_alt',
  'duty',
]);
export type SlotType = z.infer<typeof SlotTypeSchema>;

export const SlotFillModeSchema = z.enum(['fixed', 'prompt_daily']);
export type SlotFillMode = z.infer<typeof SlotFillModeSchema>;

export const TemplateSlotSchema = z.object({
  id: z.string().min(1),
  templateId: z.string().min(1),
  section: SlotSectionSchema,
  sortOrder: z.number().int(),
  startTime: TimeStringSchema.nullable(),
  endTime: TimeStringSchema.nullable(),
  timeLabel: z.string().nullable(),
  title: z.string().min(1),
  slotType: SlotTypeSchema,
  fillMode: SlotFillModeSchema,
  fixedSymbolId: z.string().nullable(),
  dutyId: z.string().nullable(),
  targetClientIds: z.array(z.string()),
});
export type TemplateSlot = z.infer<typeof TemplateSlotSchema>;

export const TemplateSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string(),
  enableSpecialAppointments: z.boolean(),
  slots: z.array(TemplateSlotSchema),
});
export type Template = z.infer<typeof TemplateSchema>;

export const ViewTypeSchema = z.enum(['group_overview', 'single_client', 'custom_sections']);
export type ViewType = z.infer<typeof ViewTypeSchema>;

export const TemplateViewConfigSchema = z.object({
  includedSections: z.array(SlotSectionSchema).default(['chronology', 'plan_info']),
  showNowIndicator: z.boolean().default(true),
  colorMode: z.enum(['weekday', 'client', 'none']).default('weekday'),
});
export type TemplateViewConfig = z.infer<typeof TemplateViewConfigSchema>;

export const TemplateViewSchema = z.object({
  id: z.string().min(1),
  templateId: z.string().min(1),
  name: z.string().min(1),
  viewType: ViewTypeSchema,
  targetClientId: z.string().nullable(),
  isDefault: z.boolean(),
  config: TemplateViewConfigSchema,
});
export type TemplateView = z.infer<typeof TemplateViewSchema>;

export const DisplaySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  activeOverrideViewId: z.string().nullable(),
  onlineCount: z.number().int().nonnegative().optional(),
});
export type Display = z.infer<typeof DisplaySchema>;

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

export const ProjectedSymbolSchema = z.object({
  role: SymbolRefRoleSchema,
  symbol: SymbolItemSchema,
});
export type ProjectedSymbol = z.infer<typeof ProjectedSymbolSchema>;

export const EmbeddedAppointmentSchema = z.object({
  id: z.string(),
  startTime: z.string().optional(),
  endTime: z.string().optional(),
  label: z.string().optional(),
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
});
export type ProjectedCard = z.infer<typeof ProjectedCardSchema>;

export const ProjectedSlotSchema = z.object({
  slot: TemplateSlotSchema,
  cards: z.array(ProjectedCardSchema),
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

export const BootstrapPayloadSchema = z.object({
  people: z.array(PersonSchema),
  libraries: z.array(SymbolLibrarySchema),
  symbols: z.array(SymbolItemSchema),
  templates: z.array(TemplateSchema),
  views: z.array(TemplateViewSchema),
  displays: z.array(DisplaySchema),
  todayDate: DateStringSchema,
  todayPlan: DailyPlanSchema.nullable(),
});
export type BootstrapPayload = z.infer<typeof BootstrapPayloadSchema>;
