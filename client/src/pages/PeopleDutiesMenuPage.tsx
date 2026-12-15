import { ClipboardCheck, UserCheck, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { AdminHeader } from '../components/AdminHeader';
import { Card, ListActionRow, NoticeBanner } from '../components/ui';

export function PeopleDutiesMenuPage() {
  const { t, i18n } = useTranslation();
  const isEn = i18n.language === 'en';

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-magnet-dots">
      <AdminHeader
        backTo="/admin"
        title={t('dashboard.peopleDutiesMenuTitle')}
      />

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain">
        <main className="mx-auto max-w-[780px] space-y-6 px-5 py-8 sm:py-10">
          <NoticeBanner tone="info">
            {isEn
              ? 'Setup area — changes apply to future daily plans.'
              : 'Einrichtungsbereich — Änderungen wirken sich auf künftige Tagespläne aus.'}
          </NoticeBanner>

          <Card variant="paper" padding="none">
            <ListActionRow
              to="/admin/staff"
              icon={<UserCheck className="h-5 w-5" />}
              iconTone="staff"
              title={t('dashboard.staffTileTitle')}
              hint={t('dashboard.staffTileDesc')}
            />
            <ListActionRow
              to="/admin/clients"
              icon={<Users className="h-5 w-5" />}
              iconTone="client"
              title={t('dashboard.clientsTileTitle')}
              hint={t('dashboard.clientsTileDesc')}
            />
            <ListActionRow
              to="/admin/duties"
              icon={<ClipboardCheck className="h-5 w-5" />}
              iconTone="due"
              title={t('dashboard.dutiesTileTitle')}
              hint={t('dashboard.dutiesTileDesc')}
            />
          </Card>
        </main>
      </div>
    </div>
  );
}
