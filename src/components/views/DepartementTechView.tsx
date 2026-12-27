import { useMemo, useState } from 'react';
import {
  History,
  Inbox,
  Send,
  XCircle,
} from 'lucide-react';
import { AppHeader } from '../common/AppHeader';
import { KpiCard } from '../common/KpiCard';
import { InterventionReportPanel } from '../common/InterventionReportPanel';
import { StatusBadge, getUrgencyTone } from '../common/StatusBadge';
import { ToastBanner, ToastMessage } from '../common/ToastBanner';
import { useGmao } from '../../context/GmaoContext';
import { MAINTENANCE_SERVICES } from '../../data/seed';
import { GmaoUser } from '../../types/gmao';

const TABS = [
  { id: 'recues', label: 'Demandes reçues' },
  { id: 'historique', label: 'Suivi & historique' },
];

export function DepartementTechView({ user }: { user: GmaoUser }) {
  const { state, transmitRequestTech, rejectRequestTech } = useGmao();
  const [activeTab, setActiveTab] = useState('recues');
  const [selectedId, setSelectedId] = useState('DI-2026-0407');
  const [targetService, setTargetService] = useState(MAINTENANCE_SERVICES[0]);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const techRequests = useMemo(() => {
    const relevant = state.requests.filter(
      (r) =>
        r.status === 'validee_district' ||
        r.status === 'transmise_maintenance' ||
        r.status === 'en_cours_maintenance' ||
        r.status === 'fin_a_valider' ||
        r.status === 'rejetee_tech' ||
        r.status === 'cloturee'
    );
    if (activeTab === 'historique') {
      return relevant.filter((r) => r.status !== 'validee_district');
    }
    return relevant;
  }, [state.requests, activeTab]);

  const selected =
    techRequests.find((r) => r.id === selectedId) || techRequests[0];

  const toOrient = state.requests.filter((r) => r.status === 'validee_district').length;
  const transmitted = state.requests.filter(
    (r) =>
      r.status === 'transmise_maintenance' ||
      r.status === 'en_cours_maintenance' ||
      r.status === 'fin_a_valider'
  ).length;
  const rejected = state.requests.filter((r) => r.status === 'rejetee_tech').length;
  const historyTotal = techRequests.length;

  const handleTransmit = async () => {
    if (!selected) return;
    setRejectError(false);
    try {
      await transmitRequestTech(selected.id, targetService);
      const shortName = targetService.replace('Service Maintenance ', 'Maint. ');
      setToast({
        tone: 'success',
        text: `Demande ${selected.id} acceptée et transmise à ${shortName} (MySQL).`,
      });
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Erreur lors de la transmission.',
      });
    }
  };

  const handleReject = async () => {
    if (!selected) return;
    if (!rejectReason.trim()) {
      setRejectError(true);
      setToast({
        tone: 'error',
        text: 'Veuillez préciser un motif de rejet avant de rejeter la demande.',
      });
      return;
    }
    try {
      await rejectRequestTech(selected.id, rejectReason.trim());
      setRejectReason('');
      setRejectError(false);
      setToast({
        tone: 'error',
        text: `Rejet motivé enregistré dans MySQL pour la demande ${selected.id}.`,
      });
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Erreur lors du rejet.',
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
            Instruction &amp; orientation technique des demandes
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Vérifiez les demandes validées par les districts, acceptez ou rejetez avec motif, et transmettez au service de maintenance concerné.
          </p>
        </section>

        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 items-stretch gap-4">
          <KpiCard
            label="Reçues à instruire"
            value={toOrient}
            icon={<Inbox className="w-5 h-5 text-warning" />}
          />
          <KpiCard
            label="Transmises Maintenance"
            value={transmitted}
            icon={<Send className="w-5 h-5 text-light-primary" />}
          />
          <KpiCard
            label="Rejetées avec motif"
            value={rejected}
            icon={<XCircle className="w-5 h-5 text-light-error" />}
          />
          <KpiCard
            label="Historique traité"
            value={historyTotal}
            icon={<History className="w-5 h-5 text-success" />}
          />
        </section>

        <ToastBanner toast={toast} onClose={() => setToast(null)} />

        <section className="grid grid-cols-1 lg:grid-cols-12 items-start gap-6">
          <div className="lg:col-span-7 p-5 rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-4">
            <h2 className="font-title text-title-lg font-semibold text-light-on-surface">
              Demandes reçues &amp; historique
            </h2>

            <div className="w-full overflow-x-auto rounded border border-light-outline-variant">
              <table className="w-full text-left border-collapse">
                <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant">
                      Référence
                    </th>
                    <th scope="col" className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant">
                      Origine &amp; équipement
                    </th>
                    <th scope="col" className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant">
                      Statut
                    </th>
                    <th scope="col" className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant">
                      Service cible
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {techRequests.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-8 text-center font-body text-body-sm text-light-on-surface-variant">
                        Aucune demande reçue pour instruction technique.
                      </td>
                    </tr>
                  ) : (
                    techRequests.map((req) => {
                    const isSelected = req.id === selected?.id;
                    const badge =
                      req.status === 'validee_district'
                        ? { label: 'À orienter', tone: 'warning' as const }
                        : req.status === 'rejetee_tech'
                        ? { label: 'Rejetée', tone: 'error' as const }
                        : req.status === 'cloturee'
                        ? { label: 'Clôturée', tone: 'success' as const }
                        : { label: 'Transmise', tone: 'primary' as const };
                    return (
                      <tr
                        key={req.id}
                        aria-selected={isSelected}
                        onClick={() => {
                          setSelectedId(req.id);
                          setRejectError(false);
                        }}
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
                            {req.id}
                          </span>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex flex-col">
                            <span className="font-title text-title-md font-semibold text-light-on-surface">
                              {req.stationCode} · {req.equipment}
                            </span>
                            <span className="font-body text-body-sm text-light-on-surface-variant">
                              {req.summary}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <StatusBadge
                            label={badge.label}
                            tone={badge.tone}
                            withDot={false}
                          />
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap font-body text-body-sm text-light-on-surface-variant">
                          {req.assignedService || 'À affecter'}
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
                    {selected.id}
                  </span>
                  <StatusBadge
                    label={selected.status === 'cloturee' ? 'Normale' : selected.urgency}
                    tone={
                      selected.status === 'cloturee'
                        ? 'success'
                        : getUrgencyTone(selected.urgency)
                    }
                    withDot={false}
                  />
                </div>
                <h3 className="font-title text-title-lg font-semibold text-light-on-surface">
                  {selected.equipment} — {selected.stationName}
                </h3>
                <span className="font-body text-body-sm text-light-on-surface-variant">
                  Validée par District Tlemcen (M. Rahmani)
                </span>
                <span className="font-body text-body-sm text-light-on-surface-variant">
                  Type de panne : {selected.failureType}
                </span>
                {selected.reportCode && (
                  <InterventionReportPanel
                    requestRef={selected.id}
                    reportCode={selected.reportCode}
                  />
                )}
              </header>

              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md font-semibold text-light-on-surface">
                  Service de maintenance destinataire
                </span>
                <select
                  value={targetService}
                  onChange={(e) => setTargetService(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-md text-light-on-surface focus:outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                >
                  {MAINTENANCE_SERVICES.map((svc) => (
                    <option key={svc} value={svc}>
                      {svc}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md font-semibold text-light-on-surface">
                  Motif de rejet (si rejetée selon processus)
                </span>
                <textarea
                  rows={2}
                  value={rejectReason}
                  onChange={(e) => {
                    setRejectReason(e.target.value);
                    setRejectError(false);
                  }}
                  placeholder="Obligatoire uniquement en cas de rejet de la demande..."
                  className={`w-full px-3.5 py-2 rounded bg-light-surface-container-lowest border text-body-sm text-light-on-surface focus:outline-none ${
                    rejectError
                      ? 'border-light-error ring-1 ring-light-error'
                      : 'border-light-outline-variant focus:border-light-primary focus:ring-1 focus:ring-light-primary'
                  }`}
                />
              </label>

              <footer className="pt-3 border-t border-light-outline-variant flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={handleReject}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded bg-light-surface-container-lowest text-light-error border border-light-outline-variant hover:bg-light-error-container font-label text-label-lg font-semibold cursor-pointer"
                >
                  <span>Rejeter</span>
                </button>
                <button
                  type="button"
                  onClick={handleTransmit}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-on-primary-container font-label text-label-lg font-semibold cursor-pointer"
                >
                  <Send className="w-4 h-4" aria-hidden="true" />
                  <span>Accepter &amp; transmettre</span>
                </button>
              </footer>
            </article>
          )}
        </section>
      </main>
    </div>
  );
}
