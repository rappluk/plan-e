import { normalizeLanguageCode } from '@plan-e/shared';

export interface DisplayMessages {
  now: string;
  next: string;
  following: string;
  done: string;
  dayCompleteTitle: string;
  dayCompleteSubtitle: string;
  waitingTitle: string;
  waitingSubtitle: string;
  cachedOfflineHint: string;
  staffLabel: string;
  clientsLabel: string;
  otherClientsLabel: string;
  emptySlot: string;
  alternativeBadge: string;
  specialAppointmentBadge: string;
  planInfoTitle: string;
  yourDutyBadge: string;
  freeTimeTitle: string;
  freeTimeSubtitle: string;
  clientMissingTitle: string;
  clientMissingSubtitle: string;
  clientAbsentTitle: string;
  clientAbsentSubtitle: string;
  betweenAppointmentCallout: string;
  simulatedTimeBadge: string;
  focusPinnedBadge: string;
  focusStartsInMinutes: string;
  focusNextUp: string;
  customSectionsEmpty: string;
  appointmentsTitle: string;
  appointmentsEmpty: string;
  clientFocusSummaryTitle: string;
  clientFocusNoItems: string;
  calmEmptyFallback: string;
  staffRosterTitle: string;
  staffRosterEmpty: string;
  countdownPrefix: string;
  unplannedBlockWaiting: string;
  staticBoardTitle: string;
  posterEmpty: string;
}

const DE_MESSAGES: DisplayMessages = {
  now: 'JETZT',
  next: 'Als Nächstes',
  following: 'Danach',
  done: 'Erledigt',
  dayCompleteTitle: 'Tag abgeschlossen',
  dayCompleteSubtitle: 'Für heute stehen keine weiteren Programmpunkte an. Schönen Feierabend!',
  waitingTitle: 'Tagesplan wird vorbereitet',
  waitingSubtitle: 'Sobald der Plan für heute freigegeben wurde, erscheint er automatisch hier.',
  cachedOfflineHint: 'Offline-Zwischenspeicher aktiv – Verbindung wird wiederhergestellt...',
  staffLabel: 'Begleitung (Mitarbeiter)',
  clientsLabel: 'Teilnehmer (Klienten)',
  otherClientsLabel: 'Mit dabei',
  emptySlot: 'Kein Eintrag gesteckt',
  alternativeBadge: 'Bei Regen / Alternative',
  specialAppointmentBadge: 'Besonderer Termin',
  planInfoTitle: 'Plan-Infos & Dienste',
  yourDutyBadge: 'Dein Dienst',
  freeTimeTitle: 'Freie Zeit',
  freeTimeSubtitle: 'Gerade kein festes Gruppenangebot',
  clientMissingTitle: 'Kein Klient ausgewählt',
  clientMissingSubtitle: 'Bitte wähle in den Plan-Displays einen Klienten für dieses Tablet aus.',
  clientAbsentTitle: 'Heute nicht da',
  clientAbsentSubtitle: '{{name}} ist heute als abwesend eingetragen.',
  betweenAppointmentCallout: 'Zwischentermin',
  simulatedTimeBadge: 'Testzeit {{time}}',
  focusPinnedBadge: 'Fester Programmpunkt',
  focusStartsInMinutes: 'Startet in {{minutes}} Min.',
  focusNextUp: 'Danach',
  customSectionsEmpty: 'Keine Einträge für diese Ansicht',
  appointmentsTitle: 'Besondere Termine',
  appointmentsEmpty: 'Keine besonderen Termine heute',
  clientFocusSummaryTitle: 'Heute für dich',
  clientFocusNoItems: 'Heute keine besonderen Termine oder Dienste',
  calmEmptyFallback: 'Aktuell keine Einträge',
  staffRosterTitle: 'Heute im Dienst',
  staffRosterEmpty: 'Noch kein Team eingetragen',
  countdownPrefix: 'Noch',
  unplannedBlockWaiting: 'Tagesplan wird vorbereitet',
  staticBoardTitle: 'Hinweise',
  posterEmpty: 'Noch kein Bild hochgeladen',
};

const DISPLAY_DICTIONARIES: Record<string, DisplayMessages> = {
  de: DE_MESSAGES,
  en: {
    now: 'NOW',
    next: 'Up Next',
    following: 'Later',
    done: 'Completed',
    dayCompleteTitle: 'Day Complete',
    dayCompleteSubtitle: 'No more scheduled activities for today. Have a relaxing evening!',
    waitingTitle: "Preparing Today's Schedule",
    waitingSubtitle: "As soon as today's schedule is published, it will appear here automatically.",
    cachedOfflineHint: 'Showing cached schedule – reconnecting...',
    staffLabel: 'Staff (Support)',
    clientsLabel: 'Clients (Participants)',
    otherClientsLabel: 'With',
    emptySlot: 'No item pinned',
    alternativeBadge: 'Rain / Alternative',
    specialAppointmentBadge: 'Special Appointment',
    planInfoTitle: 'Plan Info & Duties',
    yourDutyBadge: 'Your Duty',
    freeTimeTitle: 'Free Time',
    freeTimeSubtitle: 'No fixed group activity right now',
    clientMissingTitle: 'No Client Selected',
    clientMissingSubtitle: 'Please select a client for this tablet in Plan Displays.',
    clientAbsentTitle: 'Not Here Today',
    clientAbsentSubtitle: '{{name}} is marked absent today.',
    betweenAppointmentCallout: 'Appointment',
    simulatedTimeBadge: 'Test time {{time}}',
    focusPinnedBadge: 'Pinned Activity',
    focusStartsInMinutes: 'Starts in {{minutes}} min',
    focusNextUp: 'Up next',
    customSectionsEmpty: 'No items configured for this view',
    appointmentsTitle: 'Special Appointments',
    appointmentsEmpty: 'No special appointments today',
    clientFocusSummaryTitle: 'For you today',
    clientFocusNoItems: 'No special appointments or duties today',
    calmEmptyFallback: 'No items right now',
    staffRosterTitle: 'On duty today',
    staffRosterEmpty: 'No staff checked in yet',
    countdownPrefix: 'In',
    unplannedBlockWaiting: 'Daily plan is being prepared',
    staticBoardTitle: 'Notes',
    posterEmpty: 'No image uploaded yet',
  },
  tr: {
    now: 'ŞİMDİ',
    next: 'Sıradaki',
    following: 'Sonra',
    done: 'Tamamlandı',
    dayCompleteTitle: 'Gün Tamamlandı',
    dayCompleteSubtitle: 'Bugün için başka program bulunmuyor. İyi akşamlar!',
    waitingTitle: 'Günlük Plan Hazırlanıyor',
    waitingSubtitle: 'Bugünün planı yayınlandığında otomatik olarak burada görünecektir.',
    cachedOfflineHint: 'Çevrimdışı önbellek etkin – yeniden bağlanılıyor...',
    staffLabel: 'Personel (Refakat)',
    clientsLabel: 'Katılımcılar',
    otherClientsLabel: 'Birlikte',
    emptySlot: 'Öğe eklenmedi',
    alternativeBadge: 'Yağmur / Alternatif',
    specialAppointmentBadge: 'Özel Randevu',
    planInfoTitle: 'Günlük Bilgiler & Nöbetler',
    yourDutyBadge: 'Senin Görevin',
    freeTimeTitle: 'Serbest Zaman',
    freeTimeSubtitle: 'Şu anda sabit bir grup etkinliği yok',
    clientMissingTitle: 'Kişi Seçilmedi',
    clientMissingSubtitle: 'Lütfen Plan Ekranları bölümünden bu tablet için bir kişi seçin.',
    clientAbsentTitle: 'Bugün Yok',
    clientAbsentSubtitle: '{{name}} bugün izinli / yok olarak işaretlendi.',
    betweenAppointmentCallout: 'Ara Randevu',
    simulatedTimeBadge: 'Test saati {{time}}',
    focusPinnedBadge: 'Sabit Program',
    focusStartsInMinutes: '{{minutes}} dk içinde başlıyor',
    focusNextUp: 'Sonraki',
    customSectionsEmpty: 'Bu görünüm için öğe yok',
    appointmentsTitle: 'Özel Randevular',
    appointmentsEmpty: 'Bugün özel randevu yok',
    clientFocusSummaryTitle: 'Bugün senin için',
    clientFocusNoItems: 'Bugün özel randevu veya görev yok',
    calmEmptyFallback: 'Şu anda öğe yok',
    staffRosterTitle: 'Bugün görevde',
    staffRosterEmpty: 'Henüz personel kaydedilmedi',
    countdownPrefix: 'Kalan',
    unplannedBlockWaiting: 'Günlük plan hazırlanıyor',
    staticBoardTitle: 'Notlar',
    posterEmpty: 'Henüz görsel yüklenmedi',
  },
  uk: {
    now: 'ЗАРАЗ',
    next: 'Далі',
    following: 'Потім',
    done: 'Виконано',
    dayCompleteTitle: 'День завершено',
    dayCompleteSubtitle: 'На сьогодні більше немає запланованих занять. Гарного вечора!',
    waitingTitle: 'Розклад готується',
    waitingSubtitle: 'Щойно розклад на сьогодні буде опубліковано, він з’явиться тут автоматично.',
    cachedOfflineHint: 'Показано збережений розклад – відновлення з’єднання...',
    staffLabel: 'Персонал (Супровід)',
    clientsLabel: 'Учасники',
    otherClientsLabel: 'Разом із',
    emptySlot: 'Нічого не вибрано',
    alternativeBadge: 'У дощ / Альтернатива',
    specialAppointmentBadge: 'Особлива подія',
    planInfoTitle: 'Інформація дня та чергування',
    yourDutyBadge: 'Твоє чергування',
    freeTimeTitle: 'Вільний час',
    freeTimeSubtitle: 'Зараз немає запланованого групового заняття',
    clientMissingTitle: 'Учасника не вибрано',
    clientMissingSubtitle: 'Будь ласка, виберіть учасника для цього планшета в налаштуваннях екранів.',
    clientAbsentTitle: 'Сьогодні відсутній',
    clientAbsentSubtitle: '{{name}} сьогодні відсутній у закладі.',
    betweenAppointmentCallout: 'Подія',
    simulatedTimeBadge: 'Тестовий час {{time}}',
    focusPinnedBadge: 'Закріплений пункт',
    focusStartsInMinutes: 'Почнеться через {{minutes}} хв',
    focusNextUp: 'Далі',
    customSectionsEmpty: 'Немає записів для цього вигляду',
    appointmentsTitle: 'Особливі події',
    appointmentsEmpty: 'Сьогодні немає особливих подій',
    clientFocusSummaryTitle: 'Сьогодні для тебе',
    clientFocusNoItems: 'Сьогодні немає особливих подій чи чергувань',
    calmEmptyFallback: 'Зараз немає записів',
    staffRosterTitle: 'Сьогодні на зміні',
    staffRosterEmpty: 'Персонал ще не відмічений',
    countdownPrefix: 'Ще',
    unplannedBlockWaiting: 'Розклад готується',
    staticBoardTitle: 'Нотатки',
    posterEmpty: 'Зображення ще не завантажено',
  },
  ru: {
    now: 'СЕЙЧАС',
    next: 'Далее',
    following: 'Потом',
    done: 'Выполнено',
    dayCompleteTitle: 'День завершён',
    dayCompleteSubtitle: 'На сегодня больше нет запланированных дел. Хорошего вечера!',
    waitingTitle: 'Расписание готовится',
    waitingSubtitle: 'Как только расписание на сегодня будет опубликовано, оно появится здесь автоматически.',
    cachedOfflineHint: 'Показано сохранённое расписание – переподключение...',
    staffLabel: 'Сотрудники (Сопровождение)',
    clientsLabel: 'Участники',
    otherClientsLabel: 'Вместе с',
    emptySlot: 'Ничего не выбрано',
    alternativeBadge: 'В дождь / Альтернатива',
    specialAppointmentBadge: 'Особая встреча',
    planInfoTitle: 'Информация дня и дежурства',
    yourDutyBadge: 'Твоё дежурство',
    freeTimeTitle: 'Свободное время',
    freeTimeSubtitle: 'Сейчас нет группового занятия',
    clientMissingTitle: 'Участник не выбран',
    clientMissingSubtitle: 'Пожалуйста, выберите участника для этого планшета в настройках экранов.',
    clientAbsentTitle: 'Сегодня отсутствует',
    clientAbsentSubtitle: '{{name}} сегодня отмечен как отсутствующий.',
    betweenAppointmentCallout: 'Встреча',
    simulatedTimeBadge: 'Тест. время {{time}}',
    focusPinnedBadge: 'Закреплённый пункт',
    focusStartsInMinutes: 'Начнётся через {{minutes}} мин.',
    focusNextUp: 'Далее',
    customSectionsEmpty: 'Нет элементов для этого вида',
    appointmentsTitle: 'Особые встречи',
    appointmentsEmpty: 'Сегодня нет особых встреч',
    clientFocusSummaryTitle: 'Сегодня для тебя',
    clientFocusNoItems: 'Сегодня нет особых встреч или дежурств',
    calmEmptyFallback: 'Сейчас нет записей',
    staffRosterTitle: 'Сегодня на смене',
    staffRosterEmpty: 'Сотрудники ещё не отмечены',
    countdownPrefix: 'Через',
    unplannedBlockWaiting: 'Расписание готовится',
    staticBoardTitle: 'Заметки',
    posterEmpty: 'Изображение ещё не загружено',
  },
  pl: {
    now: 'TERAZ',
    next: 'Następnie',
    following: 'Później',
    done: 'Zakończono',
    dayCompleteTitle: 'Koniec dnia',
    dayCompleteSubtitle: 'Na dziś nie ma już więcej zaplanowanych punktów. Miłego wieczoru!',
    waitingTitle: 'Przygotowywanie planu dnia',
    waitingSubtitle: 'Gdy tylko dzisiejszy plan zostanie opublikowany, pojawi się tu automatycznie.',
    cachedOfflineHint: 'Tryb offline – ponowne łączenie...',
    staffLabel: 'Opiekunowie (Personel)',
    clientsLabel: 'Uczestnicy',
    otherClientsLabel: 'Razem z',
    emptySlot: 'Brak wpisu',
    alternativeBadge: 'W razie deszczu / Alternatywa',
    specialAppointmentBadge: 'Ważny termin',
    planInfoTitle: 'Informacje dnia i dyżury',
    yourDutyBadge: 'Twój dyżur',
    freeTimeTitle: 'Czas wolny',
    freeTimeSubtitle: 'Teraz brak stałych zajęć grupowych',
    clientMissingTitle: 'Nie wybrano osoby',
    clientMissingSubtitle: 'Wybierz osobę dla tego tabletu w ustawieniach ekranów.',
    clientAbsentTitle: 'Dzisiaj nieobecny',
    clientAbsentSubtitle: '{{name}} jest dzisiaj oznaczony jako nieobecny.',
    betweenAppointmentCallout: 'Termin',
    simulatedTimeBadge: 'Czas testowy {{time}}',
    focusPinnedBadge: 'Przypięty punkt',
    focusStartsInMinutes: 'Start za {{minutes}} min',
    focusNextUp: 'Następnie',
    customSectionsEmpty: 'Brak wpisów dla tego widoku',
    appointmentsTitle: 'Ważne terminy',
    appointmentsEmpty: 'Brak ważnych terminów dzisiaj',
    clientFocusSummaryTitle: 'Na dziś dla ciebie',
    clientFocusNoItems: 'Brak ważnych terminów i dyżurów dzisiaj',
    calmEmptyFallback: 'Brak wpisów',
    staffRosterTitle: 'Dzisiaj na dyżurze',
    staffRosterEmpty: 'Nie wpisano jeszcze personelu',
    countdownPrefix: 'Za',
    unplannedBlockWaiting: 'Przygotowywanie planu dnia',
    staticBoardTitle: 'Notatki',
    posterEmpty: 'Nie przesłano jeszcze obrazu',
  },
  fr: {
    now: 'MAINTENANT',
    next: 'Ensuite',
    following: 'Plus tard',
    done: 'Terminé',
    dayCompleteTitle: 'Journée terminée',
    dayCompleteSubtitle: "Plus d'activités prévues pour aujourd'hui. Bonne soirée !",
    waitingTitle: 'Préparation du programme',
    waitingSubtitle: "Dès que le programme du jour est publié, il s'affichera ici automatiquement.",
    cachedOfflineHint: 'Affichage hors ligne – reconnexion en cours...',
    staffLabel: 'Accompagnement (Équipe)',
    clientsLabel: 'Participants (Résidents)',
    otherClientsLabel: 'Avec',
    emptySlot: 'Aucun élément choisi',
    alternativeBadge: 'Pluie / Alternative',
    specialAppointmentBadge: 'Rendez-vous spécial',
    planInfoTitle: 'Infos du jour et services',
    yourDutyBadge: 'Ton service',
    freeTimeTitle: 'Temps libre',
    freeTimeSubtitle: "Pas d'activité de groupe prévue pour le moment",
    clientMissingTitle: 'Aucun résident sélectionné',
    clientMissingSubtitle: 'Veuillez sélectionner un résident pour cette tablette dans Écrans.',
    clientAbsentTitle: "Absent aujourd'hui",
    clientAbsentSubtitle: "{{name}} est indiqué comme absent aujourd'hui.",
    betweenAppointmentCallout: 'Rendez-vous',
    simulatedTimeBadge: 'Heure test {{time}}',
    focusPinnedBadge: 'Activité épinglée',
    focusStartsInMinutes: 'Commence dans {{minutes}} min',
    focusNextUp: 'Ensuite',
    customSectionsEmpty: 'Aucun élément pour cette vue',
    appointmentsTitle: 'Rendez-vous spéciaux',
    appointmentsEmpty: 'Aucun rendez-vous spécial aujourd’hui',
    clientFocusSummaryTitle: 'Pour toi aujourd’hui',
    clientFocusNoItems: 'Aucun rendez-vous spécial ni service aujourd’hui',
    calmEmptyFallback: 'Aucun élément pour le moment',
    staffRosterTitle: 'En service aujourd’hui',
    staffRosterEmpty: 'Aucune équipe enregistrée',
    countdownPrefix: 'Dans',
    unplannedBlockWaiting: 'Préparation du programme',
    staticBoardTitle: 'Notes',
    posterEmpty: 'Aucune image importée',
  },
};

export function createDisplayTranslator(language?: string | null) {
  const norm = normalizeLanguageCode(language);
  const base = norm.split('-')[0];
  const dict = DISPLAY_DICTIONARIES[norm] ?? DISPLAY_DICTIONARIES[base] ?? DE_MESSAGES;

  return (key: keyof DisplayMessages, params?: Record<string, string | number>): string => {
    let text = dict[key] ?? DE_MESSAGES[key];
    if (params) {
      for (const [paramKey, paramVal] of Object.entries(params)) {
        text = text.replaceAll(`{{${paramKey}}}`, String(paramVal));
      }
    }
    return text;
  };
}
