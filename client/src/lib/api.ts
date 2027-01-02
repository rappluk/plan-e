import type {
  BootstrapPayload,
  CreateDisplayInput,
  CreateDutyInput,
  CreateLibraryInput,
  CreatePersonInput,
  CreateRecurringAppointmentInput,
  CreateSavedViewInput,
  CreateTemplateInput,
  DailyPlan,
  Display,
  DisplayRenderPayload,
  DisplayViewAssignment,
  DuplicateTemplateInput,
  Duty,
  DutyAutoAssignInput,
  DutyAutoAssignResult,
  DutyHistoryResponse,
  ImportTemplateCommitInput,
  ImportTemplatePreviewInput,
  ImportTemplatePreviewResponse,
  Person,
  PickerBranchResponse,
  PickerOverviewResponse,
  PickerSearchResponse,
  PreviewDisplayPlanInput,
  RecordSymbolUsageInput,
  RecurringAppointment,
  ResolveTemplateIssuesInput,
  SaveDailyPlanInput,
  SavedViewPreset,
  SlotType,
  StatelessViewPreviewInput,
  SymbolItem,
  SymbolLibrary,
  SymbolReference,
  SymbolUsageStat,
  Template,
  TemplateView,
  UpdateDisplayAssignmentInput,
  UpdateDisplayInput,
  UpdateDutyInput,
  UpdateLibraryInput,
  UpdatePersonInput,
  UpdateRecurringAppointmentInput,
  UpdateSavedViewInput,
  UpdateSymbolInput,
  UpdateTemplateInput,
} from '@plan-e/shared';
import { downscaleImageFile } from './imageResize';

export class ConflictError extends Error {
  constructor(
    public readonly code: string,
    public readonly references: SymbolReference[]
  ) {
    super(code);
  }
}

export class TemplateInUseError extends Error {
  constructor(
    public readonly code: string,
    public readonly affectedDates: string[]
  ) {
    super(code);
  }
}

export class TemplateExistsError extends Error {
  constructor(
    public readonly code: string,
    message?: string
  ) {
    super(message || code);
  }
}

function formatHttpErrorMessage(status: number, statusText?: string): string {
  switch (status) {
    case 400:
      return 'Die Anfrage war ungültig. Bitte prüfe deine Eingaben.';
    case 401:
      return 'Bitte melde dich erneut an.';
    case 403:
      return 'Keine Berechtigung für diese Aktion.';
    case 404:
      return 'Der angeforderte Eintrag wurde nicht gefunden.';
    case 500:
    case 502:
    case 503:
    case 504:
      return 'Der Server ist kurzzeitig nicht erreichbar oder hatte einen Fehler. Bitte versuche es gleich erneut.';
    default: {
      const cleanedStatusText = statusText?.trim();
      return cleanedStatusText
        ? `${cleanedStatusText} (HTTP ${status})`
        : `Serverfehler (HTTP ${status})`;
    }
  }
}

async function checkJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const text = await res.text();
    const trimmedText = text.trim();
    let parsed: {
      code?: string;
      references?: SymbolReference[];
      affectedDates?: string[];
      error?: string;
    } | null = null;
    try {
      parsed = JSON.parse(text) as {
        code?: string;
        references?: SymbolReference[];
        affectedDates?: string[];
        error?: string;
      };
    } catch {
      // ignore non-JSON body
    }
    if (res.status === 409 && parsed?.code && Array.isArray(parsed.references)) {
      throw new ConflictError(parsed.code, parsed.references);
    }
    if (res.status === 409 && parsed?.code && Array.isArray(parsed.affectedDates)) {
      throw new TemplateInUseError(parsed.code, parsed.affectedDates);
    }
    if (res.status === 409 && parsed?.code === 'TEMPLATE_EXISTS') {
      throw new TemplateExistsError(parsed.code, parsed.error);
    }
    const parsedError =
      typeof parsed?.error === 'string' && parsed.error.trim()
        ? parsed.error.trim()
        : undefined;
    throw new Error(
      parsedError || trimmedText || formatHttpErrorMessage(res.status, res.statusText)
    );
  }
  return (await res.json()) as T;
}

const inFlightBootstrap = new Map<string, Promise<BootstrapPayload>>();

export async function fetchBootstrap(
  date?: string,
  options?: { symbols?: 'referenced' | 'all' }
): Promise<BootstrapPayload> {
  const params = new URLSearchParams();
  if (date) params.set('date', date);
  const symbolMode = options?.symbols ?? 'referenced';
  if (symbolMode !== 'all') {
    params.set('symbols', symbolMode);
  }
  const qs = params.toString();
  const url = `/api/bootstrap${qs ? `?${qs}` : ''}`;

  const existing = inFlightBootstrap.get(url);
  if (existing) return existing;

  const promise = fetch(url)
    .then((res) => checkJson<BootstrapPayload>(res))
    .finally(() => {
      if (inFlightBootstrap.get(url) === promise) {
        inFlightBootstrap.delete(url);
      }
    });

  inFlightBootstrap.set(url, promise);
  return promise;
}

// People & Photos
export async function createPerson(input: CreatePersonInput): Promise<Person> {
  const res = await fetch('/api/people', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return checkJson<Person>(res);
}

export async function updatePerson(
  id: string,
  input: UpdatePersonInput
): Promise<Person> {
  const res = await fetch(`/api/people/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return checkJson<Person>(res);
}

export async function uploadPersonPhoto(id: string, file: File): Promise<Person> {
  const resizedFile = await downscaleImageFile(file, 512);
  const form = new FormData();
  form.append('file', resizedFile);
  const res = await fetch(`/api/people/${encodeURIComponent(id)}/photo`, {
    method: 'POST',
    body: form,
  });
  return checkJson<Person>(res);
}

export async function deletePersonPhoto(id: string): Promise<Person> {
  const res = await fetch(`/api/people/${encodeURIComponent(id)}/photo`, {
    method: 'DELETE',
  });
  return checkJson<Person>(res);
}

export async function deletePerson(id: string): Promise<void> {
  const res = await fetch(`/api/people/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
}

// Recurring Appointments
export async function createRecurringAppointment(
  input: CreateRecurringAppointmentInput
): Promise<RecurringAppointment> {
  const res = await fetch('/api/recurring-appointments', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return checkJson<RecurringAppointment>(res);
}

export async function updateRecurringAppointment(
  id: string,
  input: UpdateRecurringAppointmentInput
): Promise<RecurringAppointment> {
  const res = await fetch(`/api/recurring-appointments/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return checkJson<RecurringAppointment>(res);
}

export async function deleteRecurringAppointment(id: string): Promise<void> {
  const res = await fetch(`/api/recurring-appointments/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
}

// Libraries & Symbols
export async function fetchLibraries(): Promise<SymbolLibrary[]> {
  const res = await fetch('/api/libraries');
  return checkJson<SymbolLibrary[]>(res);
}

export async function createLibrary(
  input: CreateLibraryInput
): Promise<SymbolLibrary> {
  const res = await fetch('/api/libraries', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return checkJson<SymbolLibrary>(res);
}

export async function updateLibrary(
  id: string,
  input: UpdateLibraryInput
): Promise<SymbolLibrary> {
  const res = await fetch(`/api/libraries/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return checkJson<SymbolLibrary>(res);
}

export async function uploadLibraryCategoryImage(
  libraryId: string,
  category: string,
  file: File
): Promise<SymbolLibrary> {
  const fd = new FormData();
  fd.append('file', file);
  const res = await fetch(
    `/api/libraries/${encodeURIComponent(libraryId)}/categories/${encodeURIComponent(category)}/image`,
    {
      method: 'POST',
      body: fd,
    }
  );
  return checkJson<SymbolLibrary>(res);
}

export async function deleteLibraryCategoryImage(
  libraryId: string,
  category: string
): Promise<SymbolLibrary> {
  const res = await fetch(
    `/api/libraries/${encodeURIComponent(libraryId)}/categories/${encodeURIComponent(category)}/image`,
    {
      method: 'DELETE',
    }
  );
  return checkJson<SymbolLibrary>(res);
}

export async function reorderLibraries(
  orderedLibraryIds: string[]
): Promise<SymbolLibrary[]> {
  const res = await fetch('/api/libraries/reorder', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ orderedLibraryIds }),
  });
  return checkJson<SymbolLibrary[]>(res);
}

export async function deleteLibrary(id: string): Promise<void> {
  const res = await fetch(`/api/libraries/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    await checkJson<never>(res);
  }
}

export function getLibraryExportUrl(id: string): string {
  return `/api/libraries/${encodeURIComponent(id)}/export`;
}

export async function importLibraryZip(
  file: File
): Promise<{ library: SymbolLibrary; symbolCount: number }> {
  const form = new FormData();
  form.append('file', file);
  const res = await fetch('/api/libraries/import', {
    method: 'POST',
    body: form,
  });
  return checkJson<{ library: SymbolLibrary; symbolCount: number }>(res);
}

export async function fetchAllSymbols(libraryId?: string): Promise<SymbolItem[]> {
  const qs = libraryId
    ? `?libraryId=${encodeURIComponent(libraryId)}`
    : '?includeDisabled=true';
  const res = await fetch(`/api/symbols${qs}`);
  return checkJson<SymbolItem[]>(res);
}

export async function fetchEnabledSymbols(date?: string): Promise<SymbolItem[]> {
  const qs = date ? `?date=${encodeURIComponent(date)}` : '';
  const res = await fetch(`/api/symbols${qs}`);
  return checkJson<SymbolItem[]>(res);
}

export async function fetchPickerOverview(params: {
  templateId?: string;
  slotId?: string;
  slotType?: SlotType;
  preferredCategory?: string;
  date?: string;
  limit?: number;
  signal?: AbortSignal;
}): Promise<PickerOverviewResponse> {
  const search = new URLSearchParams();
  if (params.templateId) search.set('templateId', params.templateId);
  if (params.slotId) search.set('slotId', params.slotId);
  if (params.slotType) search.set('slotType', params.slotType);
  if (params.preferredCategory) search.set('preferredCategory', params.preferredCategory);
  if (params.date) search.set('date', params.date);
  if (params.limit !== undefined) search.set('limit', String(params.limit));
  const qs = search.toString();
  const res = await fetch(`/api/symbols/picker/overview${qs ? `?${qs}` : ''}`, {
    signal: params.signal,
  });
  return checkJson<PickerOverviewResponse>(res);
}

export async function fetchPickerBranch(params: {
  path: string[];
  templateId?: string;
  slotId?: string;
  date?: string;
  limit?: number;
  offset?: number;
  topFrequentLimit?: number;
  signal?: AbortSignal;
}): Promise<PickerBranchResponse> {
  const search = new URLSearchParams();
  search.set('path', JSON.stringify(params.path));
  if (params.templateId) search.set('templateId', params.templateId);
  if (params.slotId) search.set('slotId', params.slotId);
  if (params.date) search.set('date', params.date);
  if (params.limit !== undefined) search.set('limit', String(params.limit));
  if (params.offset !== undefined) search.set('offset', String(params.offset));
  if (params.topFrequentLimit !== undefined) {
    search.set('topFrequentLimit', String(params.topFrequentLimit));
  }
  const res = await fetch(`/api/symbols/picker/branch?${search.toString()}`, {
    signal: params.signal,
  });
  return checkJson<PickerBranchResponse>(res);
}

export async function fetchPickerSearch(params: {
  q: string;
  templateId?: string;
  slotId?: string;
  date?: string;
  limit?: number;
  offset?: number;
  categoryLabels?: Record<string, string>;
  lang?: string;
  signal?: AbortSignal;
}): Promise<PickerSearchResponse> {
  const search = new URLSearchParams();
  search.set('q', params.q);
  if (params.templateId) search.set('templateId', params.templateId);
  if (params.slotId) search.set('slotId', params.slotId);
  if (params.date) search.set('date', params.date);
  if (params.limit !== undefined) search.set('limit', String(params.limit));
  if (params.offset !== undefined) search.set('offset', String(params.offset));
  if (params.categoryLabels && Object.keys(params.categoryLabels).length > 0) {
    search.set('categoryLabels', JSON.stringify(params.categoryLabels));
  }
  if (params.lang?.trim()) search.set('lang', params.lang.trim());
  const res = await fetch(`/api/symbols/picker/search?${search.toString()}`, {
    signal: params.signal,
  });
  return checkJson<PickerSearchResponse>(res);
}

export interface SymbolSearchParams {
  q?: string;
  category?: string;
  subcategory?: string;
  libraryId?: string;
  limit?: number;
  offset?: number;
  includeDisabled?: boolean;
  lang?: string;
}

export interface SymbolSearchResponse {
  items: SymbolItem[];
  total: number;
  hasMore: boolean;
}

export async function searchSymbols(
  params: SymbolSearchParams = {}
): Promise<SymbolSearchResponse> {
  const search = new URLSearchParams();
  if (params.q?.trim()) search.set('q', params.q.trim());
  if (params.category?.trim()) search.set('category', params.category.trim());
  if (params.subcategory?.trim()) search.set('subcategory', params.subcategory.trim());
  if (params.libraryId?.trim()) search.set('libraryId', params.libraryId.trim());
  if (params.limit !== undefined) search.set('limit', String(params.limit));
  if (params.offset !== undefined) search.set('offset', String(params.offset));
  if (params.includeDisabled) search.set('includeDisabled', 'true');
  if (params.lang?.trim()) search.set('lang', params.lang.trim());
  const qs = search.toString();
  const res = await fetch(`/api/symbols/search${qs ? `?${qs}` : ''}`);
  return checkJson<SymbolSearchResponse>(res);
}

export async function createCustomSymbol(params: {
  file: File;
  label: string;
  category: string;
  subcategory?: string;
  libraryId?: string;
  validForDate?: string;
  tags?: string[];
  synonyms?: string[];
  translations?: Record<string, string>;
}): Promise<SymbolItem> {
  const form = new FormData();
  form.append('label', params.label);
  form.append('category', params.category);
  if (params.subcategory?.trim()) form.append('subcategory', params.subcategory.trim());
  if (params.libraryId) form.append('libraryId', params.libraryId);
  if (params.validForDate) form.append('validForDate', params.validForDate);
  if (params.tags?.length) form.append('tags', JSON.stringify(params.tags));
  if (params.synonyms?.length) form.append('synonyms', JSON.stringify(params.synonyms));
  if (params.translations && Object.keys(params.translations).length > 0) {
    form.append('translations', JSON.stringify(params.translations));
  }
  const resizedFile = await downscaleImageFile(params.file, 512);
  form.append('file', resizedFile);

  const res = await fetch('/api/symbols', {
    method: 'POST',
    body: form,
  });
  return checkJson<SymbolItem>(res);
}

export async function updateSymbol(
  id: string,
  input: UpdateSymbolInput
): Promise<SymbolItem> {
  const res = await fetch(`/api/symbols/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return checkJson<SymbolItem>(res);
}

export async function replaceSymbolImage(
  id: string,
  file: File
): Promise<SymbolItem> {
  const form = new FormData();
  form.append('file', file);
  const res = await fetch(`/api/symbols/${encodeURIComponent(id)}/image`, {
    method: 'POST',
    body: form,
  });
  return checkJson<SymbolItem>(res);
}

export async function deleteSymbol(id: string): Promise<void> {
  const res = await fetch(`/api/symbols/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    await checkJson<never>(res);
  }
}

/**
 * Records a symbol pick (global + `tpl:<templateId>:slot:<slotId>` + legacy
 * `slot:<slotId>` rollups) and returns the updated usage stat rows for that
 * symbol. Gracefully resolves to `[]` when offline or on non-ok responses so
 * picking a symbol never fails because of usage tracking.
 */
export async function recordSymbolUsage(
  input: RecordSymbolUsageInput
): Promise<SymbolUsageStat[]> {
  try {
    const res = await fetch('/api/symbols/usage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    if (!res.ok) return [];
    const body = (await res.json().catch(() => null)) as unknown;
    if (Array.isArray(body)) return body as SymbolUsageStat[];
    if (
      body &&
      typeof body === 'object' &&
      Array.isArray((body as { stats?: unknown }).stats)
    ) {
      return (body as { stats: SymbolUsageStat[] }).stats;
    }
    return [];
  } catch {
    return [];
  }
}

// Daily Plans & Display Render
export async function saveDailyPlan(
  date: string,
  input: SaveDailyPlanInput
): Promise<DailyPlan> {
  const res = await fetch(`/api/plans/${encodeURIComponent(date)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return checkJson<DailyPlan>(res);
}

export async function resetDailyPlan(date: string): Promise<void> {
  const res = await fetch(`/api/plans/${encodeURIComponent(date)}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.message ?? body?.error ?? `Request failed (${res.status})`);
  }
}

export async function fetchDisplayRender(
  displayId: string,
  date?: string
): Promise<DisplayRenderPayload> {
  const qs = date ? `?date=${encodeURIComponent(date)}` : '';
  const res = await fetch(`/api/displays/${encodeURIComponent(displayId)}/render${qs}`);
  return checkJson<DisplayRenderPayload>(res);
}

export async function createDisplay(input: CreateDisplayInput): Promise<Display> {
  const res = await fetch('/api/displays', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return checkJson<Display>(res);
}

export async function updateDisplay(
  displayId: string,
  input: UpdateDisplayInput
): Promise<Display> {
  const res = await fetch(`/api/displays/${encodeURIComponent(displayId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return checkJson<Display>(res);
}

export async function deleteDisplay(displayId: string): Promise<void> {
  const res = await fetch(`/api/displays/${encodeURIComponent(displayId)}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    await checkJson<never>(res);
  }
}

export async function updateDisplayAssignment(
  displayId: string,
  input: UpdateDisplayAssignmentInput
): Promise<DisplayViewAssignment> {
  const res = await fetch(`/api/displays/${encodeURIComponent(displayId)}/assignment`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return checkJson<DisplayViewAssignment>(res);
}

export async function deleteDisplayAssignment(
  displayId: string,
  templateId: string
): Promise<void> {
  const res = await fetch(
    `/api/displays/${encodeURIComponent(displayId)}/assignment/${encodeURIComponent(templateId)}`,
    { method: 'DELETE' }
  );
  if (!res.ok) {
    await checkJson<never>(res);
  }
}

export async function previewDisplayPlan(
  displayId: string,
  input: PreviewDisplayPlanInput
): Promise<DisplayRenderPayload> {
  const res = await fetch(`/api/displays/${encodeURIComponent(displayId)}/preview`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return checkJson<DisplayRenderPayload>(res);
}

// Saved View Presets & Stateless View Preview
export async function fetchSavedViews(): Promise<{
  builtin: SavedViewPreset[];
  saved: SavedViewPreset[];
}> {
  const res = await fetch('/api/views/presets');
  return checkJson<{ builtin: SavedViewPreset[]; saved: SavedViewPreset[] }>(res);
}

export async function createSavedView(
  input: CreateSavedViewInput
): Promise<SavedViewPreset> {
  const res = await fetch('/api/views/presets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return checkJson<SavedViewPreset>(res);
}

export async function updateSavedView(
  id: string,
  input: UpdateSavedViewInput
): Promise<SavedViewPreset> {
  const res = await fetch(`/api/views/presets/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return checkJson<SavedViewPreset>(res);
}

export async function deleteSavedView(id: string): Promise<void> {
  const res = await fetch(`/api/views/presets/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    await checkJson<never>(res);
  }
}

export async function uploadViewMedia(file: File): Promise<{ imageUrl: string }> {
  const resizedFile = await downscaleImageFile(file, 1600, 0.88);
  const form = new FormData();
  form.append('file', resizedFile);
  const res = await fetch('/api/views/media', {
    method: 'POST',
    body: form,
  });
  return checkJson<{ imageUrl: string }>(res);
}

export async function previewComposableView(
  input: StatelessViewPreviewInput
): Promise<DisplayRenderPayload> {
  const res = await fetch('/api/views/preview', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return checkJson<DisplayRenderPayload>(res);
}

// Templates
export interface TemplateSaveResponse {
  template: Template;
  views: TemplateView[];
}

export async function createTemplate(
  input: CreateTemplateInput
): Promise<TemplateSaveResponse> {
  const res = await fetch('/api/templates', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return checkJson<TemplateSaveResponse>(res);
}

export async function updateTemplate(
  id: string,
  input: UpdateTemplateInput
): Promise<TemplateSaveResponse> {
  const res = await fetch(`/api/templates/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return checkJson<TemplateSaveResponse>(res);
}

export async function duplicateTemplate(
  id: string,
  input: DuplicateTemplateInput = {}
): Promise<TemplateSaveResponse> {
  const res = await fetch(`/api/templates/${encodeURIComponent(id)}/duplicate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return checkJson<TemplateSaveResponse>(res);
}

export async function deleteTemplate(id: string, force = false): Promise<void> {
  const qs = force ? '?force=true' : '';
  const res = await fetch(`/api/templates/${encodeURIComponent(id)}${qs}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    await checkJson<never>(res);
  }
}

export function getTemplateExportUrl(id: string): string {
  return `/api/templates/${encodeURIComponent(id)}/export`;
}

export async function previewTemplateImport(
  input: ImportTemplatePreviewInput
): Promise<ImportTemplatePreviewResponse> {
  const res = await fetch('/api/templates/import/preview', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return checkJson<ImportTemplatePreviewResponse>(res);
}

export async function commitTemplateImport(
  input: ImportTemplateCommitInput
): Promise<TemplateSaveResponse> {
  const res = await fetch('/api/templates/import', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return checkJson<TemplateSaveResponse>(res);
}

export async function resolveTemplateIssues(
  id: string,
  input: ResolveTemplateIssuesInput
): Promise<TemplateSaveResponse> {
  const res = await fetch(`/api/templates/${encodeURIComponent(id)}/resolve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return checkJson<TemplateSaveResponse>(res);
}

// Duties
export async function fetchDuties(): Promise<Duty[]> {
  const res = await fetch('/api/duties');
  return checkJson<Duty[]>(res);
}

export async function createDuty(input: CreateDutyInput): Promise<Duty> {
  const res = await fetch('/api/duties', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return checkJson<Duty>(res);
}

export async function updateDuty(id: string, input: UpdateDutyInput): Promise<Duty> {
  const res = await fetch(`/api/duties/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return checkJson<Duty>(res);
}

export async function deleteDuty(id: string): Promise<void> {
  const res = await fetch(`/api/duties/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    await checkJson<never>(res);
  }
}

export async function fetchDutyHistory(
  id: string,
  beforeDate?: string
): Promise<DutyHistoryResponse> {
  const qs = beforeDate ? `?beforeDate=${encodeURIComponent(beforeDate)}` : '';
  const res = await fetch(`/api/duties/${encodeURIComponent(id)}/history${qs}`);
  return checkJson<DutyHistoryResponse>(res);
}

export async function autoAssignDuty(
  id: string,
  input: DutyAutoAssignInput
): Promise<DutyAutoAssignResult> {
  const res = await fetch(`/api/duties/${encodeURIComponent(id)}/auto-assign`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return checkJson<DutyAutoAssignResult>(res);
}
