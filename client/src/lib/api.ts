import type {
  BootstrapPayload,
  CreatePersonInput,
  DailyPlan,
  DisplayRenderPayload,
  Person,
  SaveDailyPlanInput,
} from '@plan-e/shared';

async function checkJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

export async function fetchBootstrap(): Promise<BootstrapPayload> {
  const res = await fetch('/api/bootstrap');
  return checkJson<BootstrapPayload>(res);
}

export async function createPerson(input: CreatePersonInput): Promise<Person> {
  const res = await fetch('/api/people', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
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

export async function fetchDisplayRender(
  displayId: string,
  date?: string
): Promise<DisplayRenderPayload> {
  const qs = date ? `?date=${encodeURIComponent(date)}` : '';
  const res = await fetch(`/api/displays/${encodeURIComponent(displayId)}/render${qs}`);
  return checkJson<DisplayRenderPayload>(res);
}
