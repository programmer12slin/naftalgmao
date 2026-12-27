import { useMemo, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  HardHat,
  XCircle,
} from 'lucide-react';
import { AppHeader } from '../common/AppHeader';
import { InterventionReportPanel } from '../common/InterventionReportPanel';
import { KpiCard } from '../common/KpiCard';
import { StatusBadge, getRequestStatusDisplay } from '../common/StatusBadge';
import { ToastBanner, ToastMessage } from '../common/ToastBanner';
import { useGmao } from '../../context/GmaoContext';
import { GmaoUser } from '../../types/gmao';

const TABS = [
  { id: 'soumises', label: 'Demandes soumises' },
  { id: 'suivi', label: "Suivi d'avancement" },
  { id: 'stations', label: 'Stations du district' },
];

export function DistrictView({ user }: { user: GmaoUser }) {
  const {
    state,
    stations: apiStations,
    validateRequestDistrict,
    refuseRequestDistrict,
  } = useGmao();
  const [activeTab, setActiveTab] = useState('soumises');
  const [filter, setFilter] = useState<'all' | 'pending' | 'validated'>('all');
  const [selectedId, setSelectedId] = useState('');
  const [showRefusal, setShowRefusal] = useState(false);
  const [refusalReason, setRefusalReason] = useState('');
  const [refusalError, setRefusalError] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const pendingList = useMemo(
    () => state.requests.filter((r) => r.status === 'en_attente_district'),
    [state.requests]
  );

  const filteredRequests = useMemo(() => {
    if (filter === 'pending') return pendingList;
    if (filter === 'validated')
      return state.requests.filter((r) => r.status !== 'en_attente_district');
    return state.requests;
  }, [state.requests, pendingList, filter]);

  const selected =
    state.requests.find((r) => r.id === selectedId) || filteredRequests[0] || state.requests[0];

  const stations = useMemo(() => {
    const counts = new Map<string, { active: number; total: number }>();
    state.requests.forEach((r) => {
      const current = counts.get(r.stationCode) || { active: 0, total: 0 };
      current.total += 1;
      if (r.status !== 'cloturee' && r.status !== 'refusee_district') {
        current.active += 1;
      }
      counts.set(r.stationCode, current);
    });
    return apiStations.map((st) => {
      const c = counts.get(st.code) || { active: 0, total: 0 };
      return {
        code: st.code,
        name: st.name,
        active: c.active,
        total: c.total,
      };
    });
  }, [apiStations, state.requests]);

  const validatedCount = state.requests.filter(
    (r) =>
      r.status === 'validee_district' ||
      r.status === 'transmise_maintenance' ||
      r.status === 'en_cours_maintenance' ||
      r.status === 'fin_a_valider' ||
      r.status === 'cloturee'
  ).length;
  const refusedCount = state.requests.filter(
    (r) => r.status === 'refusee_district'
  ).length;
  const inProgressCount = state.requests.filter(
    (r) =>
      r.status === 'validee_district' ||
      r.status === 'transmise_maintenance' ||
      r.status === 'en_cours_maintenance'
  ).length;

  const handleValidate = async () => {
    if (!selected) return;
    try {
      await validateRequestDistrict(selected.id);
      setShowRefusal(false);
      setToast({
        tone: 'success',
        text: `Demande ${selected.id} validée dans MySQL et transmise au Département Technique.`,
      });
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Erreur lors de la validation.',
      });
    }
  };

  const handleConfirmRefusal = async () => {
    if (!selected) return;
    const trimmed = refusalReason.trim();
    if (!trimmed) {
      setRefusalError(true);
      return;
    }
    try {
      await refuseRequestDistrict(selected.id, trimmed);
      setRefusalReason('');
      setRefusalError(false);
      setShowRefusal(false);
      setToast({
        tone: 'error',
        text: `Refus motivé enregistré dans MySQL pour ${selected.id}.`,
      });
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Erreur lors du refus.',
      });
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      <AppHeader
        user={user}
        tabs={TABS}
        activeTab={activeTab}
        onTabChange={(id) => {
          setActiveTab(id);
          if (id === 'soumises') setFilter('all');
          if (id === 'suivi') setFilter('validated');
        }}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 flex flex-col gap-6">
        <section className="flex flex-col gap-1">
          <h1 className="font-display text-headline-lg font-bold text-light-on-surface">
            Validation des demandes — District Tlemcen
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Consultez les demandes soumises par les stations-service, vérifiez leur conformité, validez ou motivez un refus.
          </p>
        </section>

        <section
          aria-label="Indicateurs du district"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 items-stretch gap-4"
        >
          <KpiCard
            label="À valider"
            value={pendingList.length}
            icon={<Clock3 className="w-5 h-5 text-warning" />}
          />
          <KpiCard
            label="Validées ce mois"
            value={validatedCount}
            icon={<ClipboardCheck className="w-5 h-5 text-success" />}
          />
          <KpiCard
            label="Refusées / motivées"
            value={refusedCount}
            icon={<XCircle className="w-5 h-5 text-light-error" />}
          />
          <KpiCard
            label="En cours de traitement"
            value={inProgressCount}
            icon={<HardHat className="w-5 h-5 text-light-primary" />}
          />
        </section>

        <ToastBanner toast={toast} onClose={() => setToast(null)} />

        {activeTab === 'stations' ? (
          <section className="p-5 rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-title text-title-lg font-semibold text-light-on-surface">
                Stations-service du District Tlemcen
              </h2>
              <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                {stations.length} stations
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {stations.map((st) => (
                <article
                  key={st.code}
                  className="p-4 rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-2"
                >
                  <span className="font-mono text-mono-sm text-light-primary">
                    {st.code}
                  </span>
                  <h3 className="font-title text-title-md font-semibold text-light-on-surface">
                    {st.name}
                  </h3>
                  <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                    {st.active} active{st.active > 1 ? 's' : ''} · {st.total} demande
                    {st.total > 1 ? 's' : ''} au total
                  </p>
                </article>
              ))}
            </div>
          </section>
        ) : (
          <section className="grid grid-cols-1 lg:grid-cols-12 items-start gap-6">
            <div className="lg:col-span-7 p-5 rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h2 className="font-title text-title-lg font-semibold text-light-on-surface">
                  Demandes d&apos;intervention du district
                </h2>
                <div className="flex flex-wrap items-center gap-2">
                  {(
                    [
                      { key: 'all', label: 'Toutes' },
                      { key: 'pending', label: `À valider (${pendingList.length})` },
                      { key: 'validated', label: 'Suivi avancement' },
                    ] as const
                  ).map((chip) => (
                    <button
                      key={chip.key}
                      type="button"
                      onClick={() => setFilter(chip.key)}
                      className={`px-3 py-1.5 rounded-full font-label text-label-sm font-semibold transition-colors cursor-pointer ${
                        filter === chip.key
                          ? 'bg-light-primary text-light-on-primary'
                          : 'bg-light-surface-container-low text-light-on-surface-variant hover:text-light-on-surface'
                      }`}
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="w-full overflow-x-auto rounded border border-light-outline-variant">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                    <tr>
                      <th scope="col" className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant">
                        Référence
                      </th>
                      <th scope="col" className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant">
                        Station &amp; équipement
                      </th>
                      <th scope="col" className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant">
                        Statut
                      </th>
                      <th scope="col" className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant">
                        Date
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant">
                    {filteredRequests.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-8 text-center font-body text-body-sm text-light-on-surface-variant">
                          Aucune demande de panne à valider.
                        </td>
                      </tr>
                    ) : (
                      filteredRequests.map((req) => {
                      const isSelected = req.id === selected?.id;
                      const badge =
                        req.status === 'en_attente_district'
                          ? { label: 'À valider', tone: 'warning' as const }
                          : getRequestStatusDisplay(req.status);
                      return (
                        <tr
                          key={req.id}
                          aria-selected={isSelected}
                          onClick={() => {
                            setSelectedId(req.id);
                            setShowRefusal(false);
                            setRefusalError(false);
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
                            <StatusBadge label={badge.label} tone={badge.tone} />
                          </td>
                          <td className="px-4 py-3.5 text-light-on-surface-variant tabular-nums whitespace-nowrap">
                            <span className="font-mono text-mono-sm">{req.shortDate}</span>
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
                      label={
                        selected.status === 'en_attente_district'
                          ? 'En attente validation'
                          : getRequestStatusDisplay(selected.status).label
                      }
                      tone={getRequestStatusDisplay(selected.status).tone}
                      withDot={false}
                    />
                  </div>
                  <h3 className="font-title text-title-lg font-semibold text-light-on-surface">
                    {selected.status === 'en_attente_district'
                      ? `Vérification — ${selected.equipment}`
                      : `Suivi — ${selected.equipment}`}
                  </h3>
                  <span className="font-body text-body-sm text-light-on-surface-variant">
                    {selected.stationName} · Demandeur : {selected.demandeurName}
                  </span>
                  {selected.reportCode && (
                    <InterventionReportPanel
                      requestRef={selected.id}
                      reportCode={selected.reportCode}
                    />
                  )}
                </header>

                <dl className="grid grid-cols-2 gap-3 p-4 rounded bg-light-surface-container-low">
                  <div className="flex flex-col gap-0.5">
                    <dt className="font-label text-label-sm font-semibold text-light-on-surface-variant">
                      Type de panne
                    </dt>
                    <dd className="font-body text-body-md text-light-on-surface">
                      {selected.failureType}
                    </dd>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <dt className="font-label text-label-sm font-semibold text-light-on-surface-variant">
                      Urgence déclarée
                    </dt>
                    <dd className="font-body text-body-md text-light-on-surface">
                      {selected.urgency}
                    </dd>
                  </div>
                  <div className="col-span-2 flex flex-col gap-0.5 pt-2 border-t border-light-outline-variant">
                    <dt className="font-label text-label-sm font-semibold text-light-on-surface-variant">
                      Description station
                    </dt>
                    <dd className="font-body text-body-sm text-light-on-surface">
                      {selected.description}
                    </dd>
                  </div>
                </dl>

                {showRefusal && (
                  <div className="flex flex-col gap-2 p-4 rounded bg-light-error-container">
                    <label
                      htmlFor="refusal-reason"
                      className="font-label text-label-md font-semibold text-light-on-error-container"
                    >
                      Motif du refus (obligatoire)
                    </label>
                    <textarea
                      id="refusal-reason"
                      rows={2}
                      value={refusalReason}
                      onChange={(e) => {
                        setRefusalReason(e.target.value);
                        setRefusalError(false);
                      }}
                      placeholder="Ex. Demande en doublon avec DI-2026-0412 ou équipement hors périmètre..."
                      className={`w-full px-3 py-2 rounded bg-light-surface-container-lowest border text-body-sm text-light-on-surface focus:outline-none ${
                        refusalError
                          ? 'border-light-error ring-1 ring-light-error'
                          : 'border-light-outline-variant'
                      }`}
                    />
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setShowRefusal(false);
                          setRefusalError(false);
                        }}
                        className="px-3 py-1.5 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-sm font-semibold cursor-pointer"
                      >
                        Annuler
                      </button>
                      <button
                        type="button"
                        onClick={handleConfirmRefusal}
                        className="px-3.5 py-1.5 rounded bg-light-error text-light-on-error font-label text-label-sm font-semibold cursor-pointer"
                      >
                        Confirmer le refus
                      </button>
                    </div>
                  </div>
                )}

                <footer className="pt-3 border-t border-light-outline-variant flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setShowRefusal(true)}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded bg-light-surface-container-lowest text-light-error border border-light-outline-variant hover:bg-light-error-container font-label text-label-lg font-semibold cursor-pointer"
                  >
                    <Ban className="w-4 h-4" aria-hidden="true" />
                    <span>Refuser avec motif</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleValidate}
                    className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-on-primary-container font-label text-label-lg font-semibold cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                    <span>Valider la demande</span>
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
