import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Wrench,
  BadgeCheck,
} from 'lucide-react';
import { AppHeader } from '../common/AppHeader';
import { InterventionReportPanel } from '../common/InterventionReportPanel';
import { KpiCard } from '../common/KpiCard';
import { StatusBadge } from '../common/StatusBadge';
import { ToastBanner, ToastMessage } from '../common/ToastBanner';
import { useGmao } from '../../context/GmaoContext';
import { GmaoUser } from '../../types/gmao';

const TABS = [
  { id: 'interventions', label: 'Demandes & interventions' },
  { id: 'rapports', label: "Rapports d'intervention" },
];

export function CentreView({ user }: { user: GmaoUser }) {
  const { state, closeInterventionCentre } = useGmao();
  const [activeTab, setActiveTab] = useState('interventions');
  const [selectedId, setSelectedId] = useState('DI-2026-0411');
  const [confirmed, setConfirmed] = useState(true);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const interventions = useMemo(() => {
    const base = state.requests.filter(
      (r) =>
        r.interventionId ||
        r.status === 'fin_a_valider' ||
        r.status === 'en_cours_maintenance' ||
        r.status === 'cloturee'
    );
    if (activeTab === 'rapports') {
      return base.filter((r) => Boolean(r.reportCode));
    }
    return base;
  }, [state.requests, activeTab]);

  const selected =
    interventions.find((r) => r.id === selectedId) || interventions[0];

  const toValidate = state.requests.filter((r) => r.status === 'fin_a_valider').length;
  const activeInts = state.requests.filter(
    (r) => r.status === 'en_cours_maintenance'
  ).length;
  const reportsCount = state.requests.filter((r) => Boolean(r.reportCode)).length;
  const closedCount = state.requests.filter((r) => r.status === 'cloturee').length;

  const handleClose = async () => {
    if (!selected) return;
    if (!confirmed) {
      setToast({
        tone: 'error',
        text: "Veuillez confirmer la conformité des informations avant de clôturer.",
      });
      return;
    }
    try {
      await closeInterventionCentre(selected.id);
      setToast({
        tone: 'success',
        text: `Fin d'intervention ${selected.interventionId || selected.id} validée et clôturée dans MySQL.`,
      });
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Erreur lors de la clôture.',
      });
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      <AppHeader
        user={user}
        tabs={TABS}
        activeTab={activeTab}
        onTabChange={setActiveTab}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 flex flex-col gap-6">
        <section className="flex flex-col gap-1">
          <h1 className="font-display text-headline-lg font-bold text-light-on-surface">
            Supervision &amp; clôture des interventions — Centre Tlemcen
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Vérifiez les informations des demandes, confirmez les interventions réalisées, validez leur fin et consultez les rapports.
          </p>
        </section>

        <section
          aria-label="Indicateurs du centre"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 items-stretch gap-4"
        >
          <KpiCard
            label="Fins à valider"
            value={toValidate}
            icon={<ClipboardCheck className="w-5 h-5 text-warning" />}
          />
          <KpiCard
            label="Interventions actives"
            value={activeInts}
            icon={<Wrench className="w-5 h-5 text-light-primary" />}
          />
          <KpiCard
            label="Rapports disponibles"
            value={reportsCount}
            icon={<FileText className="w-5 h-5 text-light-primary" />}
          />
          <KpiCard
            label="Clôturées (30 j)"
            value={closedCount}
            icon={<CheckCircle2 className="w-5 h-5 text-success" />}
          />
        </section>

        <ToastBanner toast={toast} onClose={() => setToast(null)} />

        <section className="grid grid-cols-1 lg:grid-cols-12 items-start gap-6">
          <div className="lg:col-span-7 p-5 rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-4">
            <h2 className="font-title text-title-lg font-semibold text-light-on-surface">
              {activeTab === 'rapports'
                ? "Rapports d'intervention disponibles"
                : 'Demandes & interventions du centre'}
            </h2>

            <div className="w-full overflow-x-auto rounded border border-light-outline-variant">
              <table className="w-full text-left border-collapse">
                <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant">
                      Référence
                    </th>
                    <th scope="col" className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant">
                      Intervention
                    </th>
                    <th scope="col" className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant">
                      Statut
                    </th>
                    <th scope="col" className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant">
                      Rapport
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {interventions.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-8 text-center font-body text-body-sm text-light-on-surface-variant">
                        Aucune intervention en cours ou à clôturer.
                      </td>
                    </tr>
                  ) : (
                    interventions.map((req) => {
                    const isSelected = req.id === selected?.id;
                    const badge =
                      req.status === 'fin_a_valider'
                        ? { label: 'Fin à valider', tone: 'warning' as const }
                        : req.status === 'cloturee'
                        ? { label: 'Clôturée', tone: 'success' as const }
                        : { label: 'En cours', tone: 'primary' as const };
                    return (
                      <tr
                        key={req.id}
                        aria-selected={isSelected}
                        onClick={() => setSelectedId(req.id)}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-light-surface-container-low'
                            : 'hover:bg-light-surface-container-low'
                        }`}
                      >
                        <td className="px-4 py-3.5 tabular-nums whitespace-nowrap">
                          <span
                            className={`font-mono text-mono-md font-medium ${
                              isSelected ? 'text-light-primary' : 'text-light-on-surface'
                            }`}
                          >
                            {req.interventionId || req.id}
                          </span>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex flex-col">
                            <span className="font-title text-title-md font-semibold text-light-on-surface">
                              {req.stationCode} · {req.equipment}
                            </span>
                            <span className="font-body text-body-sm text-light-on-surface-variant">
                              {req.id} · Intervenant : {req.assignedTechnicianName || 'À affecter'}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <StatusBadge label={badge.label} tone={badge.tone} />
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          {req.reportCode ? (
                            <span className="font-mono text-mono-sm text-light-primary">
                              {req.reportCode}
                            </span>
                          ) : (
                            <span className="font-body text-body-sm text-light-on-surface-variant">
                              En rédaction
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  }))}
                </tbody>
              </table>
            </div>
          </div>

          {selected && (
            <article className="lg:col-span-5 p-6 rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-5">
              <header className="flex flex-col gap-1 pb-4 border-b border-light-outline-variant">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-mono-md font-medium text-light-primary tabular-nums">
                    {selected.interventionId || selected.id}
                  </span>
                  <StatusBadge
                    label={
                      selected.status === 'fin_a_valider'
                        ? 'Attente confirmation Centre'
                        : selected.status === 'cloturee'
                        ? 'Clôturée'
                        : 'En cours'
                    }
                    tone={
                      selected.status === 'fin_a_valider'
                        ? 'warning'
                        : selected.status === 'cloturee'
                        ? 'success'
                        : 'primary'
                    }
                    withDot={false}
                  />
                </div>
                <h3 className="font-title text-title-lg font-semibold text-light-on-surface">
                  Rapport d&apos;intervention — {selected.equipment}
                </h3>
                <span className="font-body text-body-sm text-light-on-surface-variant">
                  {selected.stationName} · Intervenant :{' '}
                  {selected.assignedTechnicianName || 'A. Mansouri'}
                </span>
                <span className="font-body text-body-sm text-light-on-surface-variant">
                  Type de panne : {selected.failureType}
                </span>
              </header>

              <dl className="grid grid-cols-2 gap-3 p-4 rounded bg-light-surface-container-low">
                <div className="flex flex-col gap-0.5">
                  <dt className="font-label text-label-sm font-semibold text-light-on-surface-variant">
                    Début intervention
                  </dt>
                  <dd className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                    {selected.startDate || selected.shortDate}
                  </dd>
                </div>
                <div className="flex flex-col gap-0.5">
                  <dt className="font-label text-label-sm font-semibold text-light-on-surface-variant">
                    Fin intervention
                  </dt>
                  <dd className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                    {selected.endDate || 'En cours'}
                  </dd>
                </div>
                <div className="col-span-2 flex flex-col gap-0.5 pt-2 border-t border-light-outline-variant">
                  <dt className="font-label text-label-sm font-semibold text-light-on-surface-variant">
                    Travaux effectués &amp; pièces
                  </dt>
                  <dd className="font-body text-body-sm text-light-on-surface">
                    {selected.workDone || selected.preliminaryDiagnosis || selected.description}
                  </dd>
                </div>
              </dl>

              {selected.reportCode && (
                <InterventionReportPanel
                  requestRef={selected.id}
                  reportCode={selected.reportCode}
                />
              )}

              <label className="inline-flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                  className="rounded border-light-outline-variant text-light-primary focus:ring-light-primary"
                />
                <span className="font-body text-body-sm text-light-on-surface">
                  Je confirme la conformité des informations de l&apos;intervention
                </span>
              </label>

              <footer className="pt-3 border-t border-light-outline-variant flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={handleClose}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-on-primary-container font-label text-label-lg font-semibold cursor-pointer"
                >
                  <BadgeCheck className="w-4 h-4" aria-hidden="true" />
                  <span>Valider la fin</span>
                </button>
              </footer>
            </article>
          )}
        </section>
      </main>
    </div>
  );
}
