import type { BootstrapPayload } from '@plan-e/shared';
import { Images, LayoutGrid, ListTodo, Monitor } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AdminHeader } from '../components/AdminHeader';
import { Card, ListActionRow, NoticeBanner } from '../components/ui';
import { fetchBootstrap } from '../lib/api';

export function AdminAreaMenuPage() {
  const { t, i18n } = useTranslation();
  const isEn = i18n.language === 'en';
  const [data, setData] = useState<BootstrapPayload | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetchBootstrap();
      setData(res);
    } catch {
      // Non-blocking: menu links remain usable even while offline/reloading
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 8000);
    return () => window.clearInterval(timer);
  }, [load]);

  const hasUnresolvedTemplateIssues = Boolean(
    data?.templates.some(
      (tpl) =>
        (tpl.unresolvedIssues?.missingDuties.length ?? 0) > 0 ||
        (tpl.unresolvedIssues?.missingSymbols.length ?? 0) > 0
    )
  );

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-magnet-dots">
      <AdminHeader
        backTo="/admin"
        title={t('dashboard.adminAreaMenuTitle')}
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
              to="/admin/libraries"
              icon={<Images className="h-5 w-5" />}
              iconTone="petrol"
              title={t('dashboard.librariesTile')}
              hint={t('dashboard.librariesTileDesc')}
            />
            <ListActionRow
              to="/admin/templates"
              icon={<ListTodo className="h-5 w-5" />}
              iconTone="honey"
              title={t('dashboard.templatesTile')}
              hint={t('dashboard.templatesTileDesc')}
              statusDot={hasUnresolvedTemplateIssues ? 'warning' : undefined}
            />
            <ListActionRow
              to="/admin/views"
              icon={<LayoutGrid className="h-5 w-5" />}
              iconTone="terracotta"
              title={t('dashboard.viewsTileTitle')}
              hint={t('dashboard.viewsTileDesc')}
            />
            <ListActionRow
              to="/admin/displays"
              icon={<Monitor className="h-5 w-5" />}
              iconTone="stone"
              title={t('dashboard.displaysTileTitle')}
              hint={t('dashboard.displaysTileDesc')}
            />
          </Card>
        </main>
      </div>
    </div>
  );
}
