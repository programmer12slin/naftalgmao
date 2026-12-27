import { useEffect, useState } from 'react';
import {
  Ban,
  HeartPulse,
  Shield,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { AppHeader } from '../common/AppHeader';
import { InterventionReportPanel } from '../common/InterventionReportPanel';
import { KpiCard } from '../common/KpiCard';
import { StatusBadge, getPermitStatusDisplay } from '../common/StatusBadge';
import { ToastBanner, ToastMessage } from '../common/ToastBanner';
import { useGmao } from '../../context/GmaoContext';
import { GmaoUser } from '../../types/gmao';

const TABS = [
  { id: 'permis', label: 'Permis de travail' },
  { id: 'conditions', label: 'Conditions de sécurité' },
];

export function HseView({ user }: { user: GmaoUser }) {
  const { state, togglePermitChecklist, decidePermitHse } = useGmao();
  const [activeTab, setActiveTab] = useState('permis');
  const [selectedId, setSelectedId] = useState(state.permits[0]?.id || 'PT-2026-0088');
  const [observations, setObservations] = useState('');
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const selected =
    state.permits.find((p) => p.id === selectedId) || state.permits[0];
  const selectedRequest = state.requests.find(
    (request) => request.id === selected?.requestId
  );

  useEffect(() => {
    if (selected) {
      setObservations(selected.observations);
    }
  }, [selected?.id]);

  const toVerifyCount = state.permits.filter((p) => p.status === 'a_verifier').length;
  const activePermits = state.permits.filter((p) => p.status === 'valide').length;
  const refusedPermits = state.permits.filter((p) => p.status === 'refuse').length;
  const complianceRate =
    state.permits.length > 0
      ? `${Math.round(
          ((state.permits.length - refusedPermits) / state.permits.length) * 100
        )}%`
      : '100%';

  const handleDecision = async (decision: 'valide' | 'refuse') => {
    if (!selected) return;
    try {
      await decidePermitHse(selected.id, decision, observations);
      setToast({
        tone: decision === 'valide' ? 'success' : 'error',
        text:
          decision === 'valide'
            ? `Permis ${selected.id} validé et enregistré dans MySQL.`
            : `Permis ${selected.id} refusé — intervention bloquée jusqu'à mise en conformité.`,
      });
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Erreur lors de la décision HSE.',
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
            Contrôle HSE &amp; Permis de travail
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Vérifiez les documents de sécurité des interventions à risque, validez ou refusez les permis et suivez les conditions terrain.
          </p>
        </section>

        <section
          aria-label="Indicateurs HSE"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 items-stretch gap-4"
        >
          <KpiCard
            label="Permis à instruire"
            value={toVerifyCount}
            icon={<ShieldCheck className="w-5 h-5 text-warning" />}
          />
          <KpiCard
            label="Permis actifs"
            value={activePermits}
            icon={<Shield className="w-5 h-5 text-success" />}
          />
          <KpiCard
            label="Permis refusés"
            value={refusedPermits}
            icon={<ShieldAlert className="w-5 h-5 text-light-error" />}
          />
          <KpiCard
            label="Conformité sécurité"
            value={complianceRate}
            icon={<HeartPulse className="w-5 h-5 text-light-primary" />}
          />
        </section>

        <ToastBanner toast={toast} onClose={() => setToast(null)} />

        {activeTab === 'conditions' ? (
          <section className="p-5 rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-4">
            <h2 className="font-title text-title-lg font-semibold text-light-on-surface">
              Conditions réglementaires de sécurité terrain
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {[
                {
                  title: 'Zone ATEX (GPL & Carburants)',
                  body: 'Explosimètre calibré obligatoire avant ouverture de capot, outillage anti-étincelles et extincteur CO2 à moins de 5 m.',
                },
                {
                  title: 'Espaces confinés (Cuverie)',
                  body: 'Mesure atmosphère O2 / LEL / H2S, ventilation forcée continue et désignation d’un surveillant extérieur permanent.',
                },
                {
                  title: 'Travaux électriques (TGBT)',
                  body: 'Consignation signée en cours de validité, vérificateur d’absence de tension et port des EPI diélectriques certifiés.',
                },
              ].map((item) => (
                <article
                  key={item.title}
                  className="p-4 rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-2"
                >
                  <h3 className="font-title text-title-md font-semibold text-light-on-surface">
                    {item.title}
                  </h3>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    {item.body}
                  </p>
                </article>
              ))}
            </div>
          </section>
        ) : (
          <section className="grid grid-cols-1 lg:grid-cols-12 items-start gap-6">
            <div className="lg:col-span-7 p-5 rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-4">
              <h2 className="font-title text-title-lg font-semibold text-light-on-surface">
                Interventions nécessitant un permis de travail
              </h2>

              <div className="w-full overflow-x-auto rounded border border-light-outline-variant">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                    <tr>
                      <th scope="col" className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant">
                        Permis
                      </th>
                      <th scope="col" className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant">
                        Intervention &amp; risque
                      </th>
                      <th scope="col" className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant">
                        Statut
                      </th>
                      <th scope="col" className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant">
                        Documents
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant">
                    {state.permits.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-8 text-center font-body text-body-sm text-light-on-surface-variant">
                          Aucun permis de travail en attente.
                        </td>
                      </tr>
                    ) : (
                      state.permits.map((permit) => {
                      const isSelected = permit.id === selected?.id;
                      const badge = getPermitStatusDisplay(permit.status);
                      return (
                        <tr
                          key={permit.id}
                          aria-selected={isSelected}
                          onClick={() => setSelectedId(permit.id)}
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
                              {permit.id}
                            </span>
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="flex flex-col">
                              <span className="font-title text-title-md font-semibold text-light-on-surface">
                                {permit.stationCode} · {permit.equipment}
                              </span>
                              <span className="font-body text-body-sm text-light-on-surface-variant">
                                {permit.riskSummary}
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <StatusBadge label={badge.label} tone={badge.tone} />
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <span
                              className={`font-mono text-mono-sm ${
                                permit.status === 'refuse'
                                  ? 'text-light-error'
                                  : permit.status === 'a_verifier'
                                  ? 'text-light-primary'
                                  : 'text-light-on-surface-variant'
                              }`}
                            >
                              {permit.status === 'refuse' &&
                              permit.docsAttached < permit.docsTotal
                                ? 'Attestation exp.'
                                : `${permit.docsAttached} / ${permit.docsTotal} joints`}
                            </span>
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
                      label={selected.riskLabel}
                      tone={
                        selected.riskLabel.toLowerCase().includes('confiné')
                          ? 'warning'
                          : 'error'
                      }
                      withDot={false}
                    />
                  </div>
                  <h3 className="font-title text-title-lg font-semibold text-light-on-surface">
                    Permis de travail — {selected.equipment}
                  </h3>
                  <span className="font-body text-body-sm text-light-on-surface-variant">
                    Station {selected.stationCode} · {selected.teamLabel}
                  </span>
                  {selectedRequest?.reportCode && (
                    <InterventionReportPanel
                      requestRef={selectedRequest.id}
                      reportCode={selectedRequest.reportCode}
                    />
                  )}
                </header>

                <div className="flex flex-col gap-2.5 p-4 rounded bg-light-surface-container-low">
                  <span className="font-label text-label-md font-semibold text-light-on-surface">
                    Documents &amp; conditions vérifiées
                  </span>
                  {selected.checklist.map((item) => (
                    <label
                      key={item.id}
                      className="inline-flex items-center gap-2 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={item.checked}
                        onChange={() => void togglePermitChecklist(selected.id, item.id)}
                        className="rounded border-light-outline-variant text-light-primary focus:ring-light-primary"
                      />
                      <span className="font-body text-body-sm text-light-on-surface">
                        {item.label}
                      </span>
                    </label>
                  ))}
                </div>

                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md font-semibold text-light-on-surface">
                    Observations relatives à la sécurité
                  </span>
                  <textarea
                    rows={2}
                    value={observations}
                    onChange={(e) => setObservations(e.target.value)}
                    placeholder="Saisissez vos consignes ou réserves HSE..."
                    className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-sm text-light-on-surface focus:outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                  />
                </label>

                <footer className="pt-3 border-t border-light-outline-variant flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => handleDecision('refuse')}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded bg-light-surface-container-lowest text-light-error border border-light-outline-variant hover:bg-light-error-container font-label text-label-lg font-semibold cursor-pointer"
                  >
                    <Ban className="w-4 h-4" aria-hidden="true" />
                    <span>Refuser</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDecision('valide')}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-on-primary-container font-label text-label-lg font-semibold cursor-pointer"
                  >
                    <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                    <span>Valider le permis</span>
                  </button>
                </footer>
              </article>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
