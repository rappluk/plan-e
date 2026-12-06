import type { Person, PersonRole } from '@plan-e/shared';
import {
  Camera,
  Check,
  Pencil,
  ShieldAlert,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AdminHeader } from './AdminHeader';
import { PersonAvatar } from './PersonAvatar';
import {
  createPerson,
  deletePerson,
  deletePersonPhoto,
  fetchBootstrap,
  updatePerson,
  uploadPersonPhoto,
} from '../lib/api';

interface PersonManagementViewProps {
  role: PersonRole;
}

export function PersonManagementView({ role }: PersonManagementViewProps) {
  const { t } = useTranslation();
  const isStaff = role === 'staff';

  const [people, setPeople] = useState<Person[]>([]);
  const [name, setName] = useState('');
  const [newPhotoFile, setNewPhotoFile] = useState<File | null>(null);
  const [newPhotoPreview, setNewPhotoPreview] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const boot = await fetchBootstrap();
    setPeople(boot.people.filter((p) => p.role === role));
  }, [role]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    return () => {
      if (newPhotoPreview) URL.revokeObjectURL(newPhotoPreview);
    };
  }, [newPhotoPreview]);

  const handleSelectCreatePhoto = (file: File | null) => {
    if (newPhotoPreview) URL.revokeObjectURL(newPhotoPreview);
    setNewPhotoFile(file);
    setNewPhotoPreview(file ? URL.createObjectURL(file) : null);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      const created = await createPerson({ name: name.trim(), role });
      if (newPhotoFile) {
        await uploadPersonPhoto(created.id, newPhotoFile);
      }
      setName('');
      handleSelectCreatePhoto(null);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const handleUploadExistingPhoto = async (personId: string, file: File | null) => {
    if (!file || busy) return;
    setBusy(true);
    try {
      await uploadPersonPhoto(personId, file);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveExistingPhoto = async (personId: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await deletePersonPhoto(personId);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const handleSaveRename = async (personId: string) => {
    if (!editingName.trim() || busy) return;
    setBusy(true);
    try {
      await updatePerson(personId, { name: editingName.trim() });
      setEditingId(null);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await deletePerson(id);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const pageBg = isStaff ? 'bg-emerald-50/35' : 'bg-sky-50/35';
  const cardBorder = isStaff ? 'border-emerald-500' : 'border-blue-500';
  const listBorder = isStaff ? 'border-emerald-200' : 'border-blue-200';
  const iconBadge = isStaff
    ? 'rounded-2xl bg-emerald-600 text-white'
    : 'rounded-full bg-blue-600 text-white';
  const btnPrimary = isStaff
    ? 'bg-emerald-600 hover:bg-emerald-700'
    : 'bg-blue-600 hover:bg-blue-700';
  const inputFocus = isStaff ? 'focus:border-emerald-600' : 'focus:border-blue-600';

  return (
    <div className={`min-h-screen ${pageBg}`}>
      <AdminHeader
        backTo="/admin/people-duties"
        backLabel={t('dashboard.backToPeopleDuties')}
        title={t(isStaff ? 'people.staffPageTitle' : 'people.clientsPageTitle')}
        subtitle={t(isStaff ? 'people.staffPageSubtitle' : 'people.clientsPageSubtitle')}
      />

      <main className="mx-auto max-w-5xl space-y-8 px-6 py-8">
        {/* Creation Card */}
        <section className={`rounded-3xl border-4 ${cardBorder} bg-white p-7 shadow-xs`}>
          <div className="mb-5 flex items-center gap-3">
            <div className={`flex h-12 w-12 items-center justify-center ${iconBadge}`}>
              {isStaff ? <UserCheck className="h-6 w-6" /> : <Users className="h-6 w-6" />}
            </div>
            <h2 className="text-2xl font-black text-slate-900">
              {t(isStaff ? 'people.addStaffTitle' : 'people.addClientTitle')}
            </h2>
          </div>

          <form
            onSubmit={(e) => void handleCreate(e)}
            className="flex flex-wrap items-end gap-4"
          >
            <label className="min-w-60 flex-1 space-y-1.5">
              <span className="text-sm font-bold text-slate-700">
                {t(isStaff ? 'people.staffNameLabel' : 'people.clientNameLabel')}
              </span>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t(
                  isStaff ? 'people.staffNamePlaceholder' : 'people.clientNamePlaceholder'
                )}
                className={`w-full rounded-xl border-2 border-slate-300 px-4 py-3 text-base ${inputFocus} focus:outline-none`}
              />
            </label>

            <label className="inline-flex cursor-pointer items-center gap-2.5 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-3 text-sm font-bold text-slate-700 hover:border-slate-400 hover:bg-slate-100">
              {newPhotoPreview ? (
                <img
                  src={newPhotoPreview}
                  alt=""
                  className={`h-8 w-8 object-cover ${
                    isStaff ? 'rounded-lg' : 'rounded-full'
                  }`}
                />
              ) : (
                <Camera className="h-5 w-5 text-slate-500" />
              )}
              <span>{t('people.choosePhoto')}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleSelectCreatePhoto(e.target.files?.[0] ?? null)}
              />
            </label>

            <button
              type="submit"
              disabled={busy || !name.trim()}
              className={`inline-flex items-center gap-2 rounded-2xl ${btnPrimary} px-6 py-3.5 text-base font-extrabold text-white shadow-sm disabled:opacity-50`}
            >
              <UserPlus className="h-5 w-5" />
              <span>
                {t(isStaff ? 'people.addStaffButton' : 'people.addClientButton')}
              </span>
            </button>
          </form>
        </section>

        {/* People Grid */}
        <section className={`rounded-3xl border-2 ${listBorder} bg-white p-5 shadow-xs`}>
          <div className="mb-5 flex items-start gap-2.5 rounded-2xl bg-slate-50 p-3.5 text-xs text-slate-600">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
            <span>{t('people.dsgvoHint')}</span>
          </div>

          {people.length === 0 ? (
            <div
              className={`rounded-2xl border-2 border-dashed ${listBorder} p-10 text-center text-slate-500`}
            >
              {t(isStaff ? 'people.noStaffYet' : 'people.noClientsYet')}
            </div>
          ) : (
            <div className="flex flex-wrap gap-2.5">
              {people.map((person) => (
                <div
                  key={person.id}
                  className="flex flex-col items-center gap-1.5 rounded-2xl border border-slate-200 bg-slate-50/60 p-1.5"
                >
                  <PersonAvatar
                    person={person}
                    size="lg"
                    onRemove={() => void handleDelete(person.id)}
                  />

                  {editingId === person.id ? (
                    <div className="flex w-36 items-center gap-1">
                      <input
                        type="text"
                        value={editingName}
                        onChange={(e) => setEditingName(e.target.value)}
                        className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold"
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={() => void handleSaveRename(person.id)}
                        className="rounded-lg bg-emerald-600 p-1 text-white hover:bg-emerald-700"
                        aria-label={t('common.save')}
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="rounded-lg bg-slate-200 p-1 text-slate-700"
                        aria-label={t('common.cancel')}
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-center gap-1.5">
                      <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100">
                        <Camera className="h-3 w-3" />
                        <span>{t('people.changePhoto')}</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            void handleUploadExistingPhoto(
                              person.id,
                              e.target.files?.[0] ?? null
                            );
                            e.target.value = '';
                          }}
                        />
                      </label>

                      {person.photoUrl && (
                        <button
                          type="button"
                          onClick={() => void handleRemoveExistingPhoto(person.id)}
                          title={t('people.removePhoto')}
                          className="inline-flex items-center rounded-lg border border-slate-300 bg-white p-1 text-slate-600 hover:border-rose-300 hover:text-rose-600"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(person.id);
                          setEditingName(person.name);
                        }}
                        title={t('people.rename')}
                        className="inline-flex items-center rounded-lg border border-slate-300 bg-white p-1 text-slate-600 hover:bg-slate-100"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
