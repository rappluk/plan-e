import type { ReactNode } from 'react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { ConfirmDialog } from './ui';

const ADMIN_AREA_CONFIRMED_KEY = 'plan-e:admin-area-confirmed';

export function isAdminAreaConfirmed(): boolean {
  try {
    return window.sessionStorage.getItem(ADMIN_AREA_CONFIRMED_KEY) === 'true';
  } catch {
    return false;
  }
}

export function markAdminAreaConfirmed(): void {
  try {
    window.sessionStorage.setItem(ADMIN_AREA_CONFIRMED_KEY, 'true');
  } catch {
    // Ignore storage errors in restricted kiosk browsers
  }
}

export function clearAdminAreaConfirmed(): void {
  try {
    window.sessionStorage.removeItem(ADMIN_AREA_CONFIRMED_KEY);
  } catch {
    // Ignore storage errors in restricted kiosk browsers
  }
}

export function AdminAreaConfirmModal({
  open,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { t, i18n } = useTranslation();
  const isEn = i18n.language === 'en';

  return (
    <ConfirmDialog
      open={open}
      title={
        isEn ? 'Open Administration Area?' : 'Administratorbereich öffnen?'
      }
      message={
        isEn
          ? 'This area is only intended for setup (schedules, symbol libraries, and displays) and should not be needed during normal daily operations. Do you want to continue?'
          : 'Dieser Bereich ist nur für die Einrichtung (Tagesabläufe, Symbolbibliotheken und Plan-Displays) gedacht und wird im normalen Tagesbetrieb nicht benötigt. Möchtest du trotzdem fortfahren?'
      }
      confirmLabel={isEn ? 'Open anyway' : 'Trotzdem öffnen'}
      cancelLabel={t('common.cancel')}
      destructive={false}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}

export function AdminAreaGuard({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const [confirmed, setConfirmed] = useState<boolean>(() =>
    isAdminAreaConfirmed()
  );

  if (!confirmed) {
    return (
      <div className="h-dvh w-screen overflow-hidden bg-magnet-dots">
        <AdminAreaConfirmModal
          open={true}
          onConfirm={() => {
            markAdminAreaConfirmed();
            setConfirmed(true);
          }}
          onCancel={() => {
            clearAdminAreaConfirmed();
            navigate('/admin', { replace: true });
          }}
        />
      </div>
    );
  }

  return <>{children}</>;
}
