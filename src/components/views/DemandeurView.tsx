import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Hourglass,
  PlusCircle,
  Search,
  Wrench,
  X,
} from 'lucide-react';
import { AppHeader } from '../common/AppHeader';
import { KpiCard } from '../common/KpiCard';
import { RequestTimeline } from '../common/RequestTimeline';
import { StatusBadge, getRequestStatusDisplay, getUrgencyTone } from '../common/StatusBadge';
import { ToastBanner, ToastMessage } from '../common/ToastBanner';
import { useGmao } from '../../context/GmaoContext';
import { GmaoUser, UrgencyLevel } from '../../types/gmao';

const TABS = [
  { id: 'demandes', label: 'Mes demandes' },
  { id: 'historique', label: 'Historique' },
  { id: 'declarer', label: 'Déclarer une panne' },
  { id: 'equipements', label: 'Équipements station' },
];

type FilterKey = 'all' | 'district' | 'maintenance' | 'cloturee';

export function DemandeurView({ user }: { user: GmaoUser }) {
  const {
    state,
    stations,
    failureTypes,
    failureTypeError,
    refreshData,
    fetchRequestHistory,
    createRequest,
  } = useGmao();
  const [activeTab, setActiveTab] = useState('demandes');
  const [filter, setFilter] = useState<FilterKey>('all');
  const [search, setSearch] = useState('');
  const [rightPanel, setRightPanel] = useState<'tracking' | 'declare'>('tracking');
  const [selectedId, setSelectedId] = useState('');
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [requestHistory, setRequestHistory] = useState<
    Awaited<ReturnType<typeof fetchRequestHistory>>
  >([]);
  const [requestHistoryError, setRequestHistoryError] = useState<string | null>(null);

  // Formulaire
  const formStationCode = user.stationCode ?? '';
  const assignedStation = useMemo(() => {
    if (!formStationCode) return null;

    return (
      stations.find((station) => station.code === formStationCode) ?? {
        code: formStationCode,
        name: user.stationName ?? '',
      }
    );
  }, [stations, formStationCode, user.stationName]);
  const [failureType, setFailureType] = useState('');
  const [panneAutre, setPanneAutre] = useState('');
  const [urgency, setUrgency] = useState<UrgencyLevel>('Critique');
  const [description, setDescription] = useState('');
  const [safetyShutdown, setSafetyShutdown] = useState(false);

  const selectedFailureTypeObj = useMemo(
    () => failureTypes.find((ft) => ft.name === failureType),
    [failureTypes, failureType]
  );
  const isOtherFailure = Boolean(
    selectedFailureTypeObj?.isOther || failureType === 'Autre'
  );

  useEffect(() => {
    if (failureTypes.length === 0) return;

    setFailureType((current) =>
      failureTypes.some((type) => type.name === current)
        ? current
        : (failureTypes.find((type) => !type.isOther) ?? failureTypes[0]).name
    );
  }, [failureTypes]);

  useEffect(() => {
    const refreshVisibleRequests = () => {
      if (document.visibilityState === 'visible') {
        void refreshData();
      }
    };

    const intervalId = window.setInterval(refreshVisibleRequests, 15000);
    window.addEventListener('focus', refreshVisibleRequests);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', refreshVisibleRequests);
    };
  }, [refreshData]);

  const [stationFilter, setStationFilter] = useState<string>('all');
  const stationRequests = useMemo(
    () =>
      stationFilter === 'all'
        ? state.requests
        : state.requests.filter((r) => r.stationCode === stationFilter),
    [state.requests, stationFilter]
  );

  const filteredRequests = useMemo(() => {
    const q = search.trim().toLowerCase();
    return stationRequests.filter((r) => {
      const matchFilter =
        filter === 'all' ||
        (filter === 'district' &&
          (r.status === 'en_attente_district' || r.status === 'validee_district')) ||
        (filter === 'maintenance' &&
          (r.status === 'transmise_maintenance' ||
            r.status === 'en_cours_maintenance' ||
            r.status === 'fin_a_valider')) ||
        (filter === 'cloturee' && r.status === 'cloturee');
      if (!matchFilter) return false;
      if (!q) return true;
      return (
        r.id.toLowerCase().includes(q) ||
        r.stationCode.toLowerCase().includes(q) ||
        r.stationName.toLowerCase().includes(q) ||
        r.equipment.toLowerCase().includes(q) ||
        r.summary.toLowerCase().includes(q)
      );
    });
  }, [stationRequests, filter, search]);

  const selectedRequest =
    stationRequests.find((r) => r.id === selectedId) || stationRequests[0];
  const historyRequest =
    stationRequests.find((r) => r.id === selectedId) || stationRequests[0];

  useEffect(() => {
    if (activeTab !== 'historique' || !historyRequest) return;

    let active = true;
    setRequestHistory([]);
    setRequestHistoryError(null);
    void fetchRequestHistory(historyRequest.id)
      .then((events) => {
        if (active) setRequestHistory(events);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setRequestHistory([]);
        setRequestHistoryError(
          err instanceof Error
            ? err.message
            : 'Impossible de charger l’historique de cette demande.'
        );
      });

    return () => {
      active = false;
    };
  }, [activeTab, historyRequest?.id, fetchRequestHistory]);

  const kpiActives = stationRequests.filter((r) => r.status !== 'cloturee').length;
  const kpiDistrict = stationRequests.filter((r) => r.status === 'en_attente_district').length;
  const kpiMaintenance = stationRequests.filter(
    (r) => r.status === 'en_cours_maintenance' || r.status === 'transmise_maintenance'
  ).length;
  const kpiCloturees = stationRequests.filter((r) => r.status === 'cloturee').length;

  const handleTabChange = (tabId: string) => {
    setActiveTab(tabId);
    if (tabId === 'declarer') {
      setRightPanel('declare');
    } else if (tabId === 'demandes' || tabId === 'historique') {
      setRightPanel('tracking');
    }
  };

  const openDeclare = () => {
    setRightPanel('declare');
    setActiveTab('declarer');
  };

  const closeDeclare = () => {
    setRightPanel('tracking');
    setActiveTab('demandes');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedFailureTypeObj) {
      setToast({
        tone: 'error',
        text: 'Les types de panne MySQL ne sont pas disponibles. Réessayez le chargement.',
      });
      return;
    }
    if (isOtherFailure && !panneAutre.trim()) {
      setToast({
        tone: 'error',
        text: 'Veuillez préciser la nature de la panne dans le champ « Autre ».',
      });
      return;
    }
    setSubmitting(true);
    try {
      const created = await createRequest({
        failureType,
        failureTypeId: selectedFailureTypeObj?.id,
        panneAutre: isOtherFailure ? panneAutre.trim() : undefined,
        urgency,
        description: description.trim(),
        safetyShutdown,
      });
      setSelectedId(created.id);
      setDescription('');
      setPanneAutre('');
      setSafetyShutdown(false);
      setRightPanel('tracking');
      setActiveTab('demandes');
      setToast({
        tone: 'success',
        text: `Votre demande d'intervention ${created.id} a été envoyée avec succès au ${created.recipient}.`,
      });
    } catch (err) {
      setToast({
        tone: 'error',
        text: 'Votre demande n’a pas pu être envoyée. Vérifiez votre connexion et réessayez. Si le problème persiste, contactez le support.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      <AppHeader
        user={user}
        tabs={TABS}
        activeTab={activeTab}
        onTabChange={handleTabChange}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 flex flex-col gap-6">
        <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h1 className="font-display text-headline-lg font-bold text-light-on-surface">
              {assignedStation
                ? `${assignedStation.code} — ${assignedStation.name}`
                : 'Station non affectée'}
            </h1>
            <p className="font-body text-body-md text-light-on-surface-variant">
              {assignedStation
                ? 'Votre station de rattachement et le suivi de vos déclarations.'
                : 'Contactez l’Administrateur pour associer une station à votre compte.'}
            </p>
          </div>

          <button
            type="button"
            onClick={openDeclare}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-on-primary-container transition-colors shrink-0 cursor-pointer"
          >
            <PlusCircle className="w-4 h-4" aria-hidden="true" />
            <span className="font-label text-label-lg font-semibold">
              Déclarer une panne
            </span>
          </button>
        </section>

        <section
          aria-label="Indicateurs de la station"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 items-stretch gap-4"
        >
          <KpiCard
            label="Demandes actives"
            value={kpiActives}
            icon={<ClipboardList className="w-5 h-5 text-light-primary" />}
          />
          <KpiCard
            label="En attente District"
            value={kpiDistrict}
            icon={<Hourglass className="w-5 h-5 text-warning" />}
          />
          <KpiCard
            label="En cours Maintenance"
            value={kpiMaintenance}
            icon={<Wrench className="w-5 h-5 text-light-primary" />}
          />
          <KpiCard
            label="Clôturées (30 j)"
            value={kpiCloturees}
            icon={<CheckCircle2 className="w-5 h-5 text-success" />}
          />
        </section>

        <ToastBanner toast={toast} onClose={() => setToast(null)} />

        {activeTab === 'historique' ? (
          <section className="p-5 rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-4">
            <header>
              <h2 className="font-title text-title-lg font-semibold text-light-on-surface">
                Historique de vos demandes
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Les demandes et leurs événements de traitement sont rechargés depuis le serveur.
              </p>
            </header>

            {stationRequests.length === 0 ? (
              <p className="py-8 text-center font-body text-body-sm text-light-on-surface-variant">
                Vous n’avez encore enregistré aucune demande.
              </p>
            ) : (
              <>
                <div className="w-full overflow-x-auto rounded border border-light-outline-variant">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                      <tr>
                        <th scope="col" className="px-4 py-3 font-label text-label-sm font-semibold text-light-on-surface-variant">Référence · Date</th>
                        <th scope="col" className="px-4 py-3 font-label text-label-sm font-semibold text-light-on-surface-variant">Station · Type de panne</th>
                        <th scope="col" className="px-4 py-3 font-label text-label-sm font-semibold text-light-on-surface-variant">Description</th>
                        <th scope="col" className="px-4 py-3 font-label text-label-sm font-semibold text-light-on-surface-variant">Destinataire · Statut</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-light-outline-variant">
                      {stationRequests.map((request) => {
                        const statusInfo = getRequestStatusDisplay(request.status);
                        return (
                          <tr
                            key={request.id}
                            aria-selected={request.id === historyRequest?.id}
                            onClick={() => setSelectedId(request.id)}
                            className={`cursor-pointer ${
                              request.id === historyRequest?.id
                                ? 'bg-light-surface-container-low'
                                : 'hover:bg-light-surface-container-low'
                            }`}
                          >
                            <td className="px-4 py-3 align-top">
                              <span className="block font-mono text-mono-sm text-light-primary">{request.id}</span>
                              <span className="font-body text-body-xs text-light-on-surface-variant">{request.shortDate}</span>
                            </td>
                            <td className="px-4 py-3 align-top">
                              <span className="block font-body text-body-sm font-semibold text-light-on-surface">{request.stationCode} — {request.stationName}</span>
                              <span className="font-body text-body-sm text-light-on-surface-variant">{request.failureType}</span>
                            </td>
                            <td className="px-4 py-3 align-top font-body text-body-sm text-light-on-surface-variant">{request.description}</td>
                            <td className="px-4 py-3 align-top">
                              <span className="block font-body text-body-sm text-light-on-surface">{request.recipient}</span>
                              <StatusBadge label={statusInfo.label} tone={statusInfo.tone} />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {historyRequest && (
                  <section className="flex flex-col gap-3 pt-2">
                    <h3 className="font-title text-title-md font-semibold text-light-on-surface">
                      Événements de la demande {historyRequest.id}
                    </h3>
                    {requestHistoryError ? (
                      <p role="alert" className="font-body text-body-sm text-light-error">
                        {requestHistoryError}
                      </p>
                    ) : requestHistory.length === 0 ? (
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        Aucun événement d’historique n’est disponible pour cette demande.
                      </p>
                    ) : (
                      <ol className="flex flex-col divide-y divide-light-outline-variant">
                        {requestHistory.map((event) => (
                          <li key={event.id} className="py-3 flex flex-col gap-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-label text-label-md font-semibold text-light-on-surface">
                                {event.action} · {event.actor} ({event.roleLabel})
                              </span>
                              <time className="font-mono text-mono-xs text-light-on-surface-variant">
                                {event.timestamp}
                              </time>
                            </div>
                            {(event.previousStatus || event.nextStatus) && (
                              <span className="font-body text-body-xs text-light-on-surface-variant">
                                Statut : {event.previousStatus || '—'} → {event.nextStatus || '—'}
                              </span>
                            )}
                            <p className="font-body text-body-sm text-light-on-surface-variant">
                              {event.details}
                            </p>
                          </li>
                        ))}
                      </ol>
                    )}
                  </section>
                )}
              </>
            )}
          </section>
        ) : activeTab === 'equipements' ? (
          <section className="p-5 rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h2 className="font-title text-title-lg font-semibold text-light-on-surface">
                Équipements enregistrés — District Tlemcen
              </h2>
              <span className="font-mono text-mono-sm text-light-on-surface-variant">
                {state.assets.length} équipements
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {state.assets.map((asset) => {
                const tone =
                  asset.status === 'Opérationnel'
                    ? 'success'
                    : asset.status === 'En maintenance'
                    ? 'primary'
                    : 'error';
                return (
                  <article
                    key={asset.id}
                    className="p-4 rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col justify-between gap-3"
                  >
                    <div className="flex flex-col gap-1">
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-mono text-mono-sm text-light-primary">
                          {asset.code}
                        </span>
                        <StatusBadge label={asset.status} tone={tone} />
                      </div>
                      <h3 className="font-title text-title-md font-semibold text-light-on-surface">
                        {asset.name}
                      </h3>
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        {asset.zone} · {asset.category} · Dern. interv. {asset.lastIntervention}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        openDeclare();
                      }}
                      className="self-start px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-primary hover:bg-light-surface-container font-label text-label-sm font-semibold cursor-pointer"
                    >
                      Signaler une panne
                    </button>
                  </article>
                );
              })}
            </div>
          </section>
        ) : (
          <section className="grid grid-cols-1 lg:grid-cols-12 items-start gap-6">
            {/* Liste des demandes */}
            <div className="lg:col-span-7 p-5 rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h2 className="font-title text-title-lg font-semibold text-light-on-surface">
                  Mes demandes d&apos;intervention
                </h2>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
                  <select
                    aria-label="Filtrer par station"
                    value={stationFilter}
                    onChange={(e) => setStationFilter(e.target.value)}
                    className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant text-body-sm text-light-on-surface focus:outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                  >
                    <option value="all">Toutes les stations ({stations.length})</option>
                    {stations.map((s) => (
                      <option key={s.code} value={s.code}>
                        {s.code} — {s.name}
                      </option>
                    ))}
                  </select>
                  <label className="relative flex items-center w-full sm:w-52">
                    <Search
                      className="w-4 h-4 absolute left-3 text-light-on-surface-variant pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Réf. ou équipement..."
                      className="w-full pl-9 pr-3 py-2 rounded bg-light-surface border border-light-outline-variant text-body-sm text-light-on-surface placeholder:text-light-on-surface-variant focus:outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                    />
                  </label>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Filtrer par statut">
                {(
                  [
                    { key: 'all', label: `Toutes (${stationRequests.length})` },
                    { key: 'district', label: 'Attente District' },
                    { key: 'maintenance', label: 'En cours Maintenance' },
                    { key: 'cloturee', label: 'Clôturées' },
                  ] as const
                ).map((chip) => {
                  const active = filter === chip.key;
                  return (
                    <button
                      key={chip.key}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setFilter(chip.key)}
                      className={`px-3 py-1.5 rounded-full font-label text-label-sm font-semibold transition-colors cursor-pointer ${
                        active
                          ? 'bg-light-primary text-light-on-primary'
                          : 'bg-light-surface-container-low text-light-on-surface-variant hover:text-light-on-surface'
                      }`}
                    >
                      {chip.label}
                    </button>
                  );
                })}
              </div>

              <div className="w-full overflow-x-auto rounded border border-light-outline-variant">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                    <tr>
                      <th scope="col" className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant">
                        Référence
                      </th>
                      <th scope="col" className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant">
                        Équipement &amp; panne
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
                          {stationRequests.length === 0
                            ? 'Aucune panne déclarée pour le moment.'
                            : 'Aucune demande ne correspond à ce filtre.'}
                        </td>
                      </tr>
                    ) : (
                      filteredRequests.map((req) => {
                        const isSelected = req.id === selectedRequest?.id;
                        const statusInfo = getRequestStatusDisplay(req.status);
                        return (
                          <tr
                            key={req.id}
                            aria-selected={isSelected}
                            onClick={() => {
                              setSelectedId(req.id);
                              setRightPanel('tracking');
                              setActiveTab('demandes');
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
                              <StatusBadge label={statusInfo.label} tone={statusInfo.tone} />
                            </td>
                            <td className="px-4 py-3.5 text-light-on-surface-variant tabular-nums whitespace-nowrap">
                              <span className="font-mono text-mono-sm">{req.shortDate}</span>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Colonne droite : Suivi OU Formulaire */}
            <div className="lg:col-span-5 flex flex-col gap-4">
              {rightPanel === 'tracking' ? (
                selectedRequest ? (
                <article className="p-6 rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-5">
                  <header className="flex items-start justify-between gap-3 pb-4 border-b border-light-outline-variant">
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-mono-md font-medium text-light-primary tabular-nums">
                          {selectedRequest.id}
                        </span>
                        <StatusBadge
                          label={selectedRequest.urgency}
                          tone={getUrgencyTone(selectedRequest.urgency)}
                          withDot={false}
                        />
                      </div>
                      <h3 className="font-title text-title-lg font-semibold text-light-on-surface">
                        {selectedRequest.equipment} — {selectedRequest.stationName}
                      </h3>
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        {selectedRequest.description}
                      </p>
                    </div>
                  </header>

                  <RequestTimeline timeline={selectedRequest.timeline} />

                  <footer className="pt-4 border-t border-light-outline-variant flex items-center justify-between gap-3">
                    <span className="font-body text-body-sm text-light-on-surface-variant">
                      Besoin de signaler une autre anomalie ?
                    </span>
                    <button
                      type="button"
                      onClick={openDeclare}
                      className="px-3.5 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-primary hover:bg-light-surface-container-low font-label text-label-md font-semibold transition-colors whitespace-nowrap cursor-pointer"
                    >
                      Nouvelle panne
                    </button>
                  </footer>
                </article>
                ) : (
                  <article className="p-6 rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col items-start gap-3">
                    <h3 className="font-title text-title-lg font-semibold text-light-on-surface">
                      Aucune panne en cours
                    </h3>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      Toutes les pannes ont été vidées. Déclarez une nouvelle panne pour lancer le suivi d&apos;intervention.
                    </p>
                    <button
                      type="button"
                      onClick={openDeclare}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded bg-light-primary text-light-on-primary hover:bg-light-on-primary-container font-label text-label-md font-semibold cursor-pointer"
                    >
                      <PlusCircle className="w-4 h-4" aria-hidden="true" />
                      <span>Déclarer une panne</span>
                    </button>
                  </article>
                )
              ) : (
                <article className="p-6 rounded-md bg-light-surface-container-lowest border border-light-primary flex flex-col gap-5">
                  <header className="flex items-center justify-between gap-3 pb-4 border-b border-light-outline-variant">
                    <div className="flex flex-col gap-0.5">
                      <h3 className="font-title text-title-lg font-semibold text-light-on-surface">
                        Nouvelle déclaration de panne
                      </h3>
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        Remplissez les informations pour soumettre une demande d&apos;intervention.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={closeDeclare}
                      aria-label="Fermer le formulaire"
                      className="inline-flex items-center justify-center w-9 h-9 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low cursor-pointer shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </header>

                  <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label className="flex flex-col gap-1.5">
                        <span className="font-label text-label-md font-semibold text-light-on-surface">
                          Type de panne
                        </span>
                        <select
                          value={failureType}
                          onChange={(e) => setFailureType(e.target.value)}
                          required
                          disabled={failureTypes.length === 0}
                          className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-md text-light-on-surface focus:outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                        >
                          <option value="">
                            {failureTypes.length > 0
                              ? 'Sélectionner un type de panne'
                              : failureTypeError
                                ? 'Types de panne indisponibles'
                                : 'Chargement des types de panne...'}
                          </option>
                          {failureTypes.map((ft) => (
                            <option key={ft.id} value={ft.name}>
                              {ft.name}
                            </option>
                          ))}
                        </select>
                        {failureTypeError && (
                          <div
                            role="alert"
                            className="flex items-center justify-between gap-2 text-light-error"
                          >
                            <span className="font-body text-body-xs">
                              {failureTypeError}
                            </span>
                            <button
                              type="button"
                              onClick={() => void refreshData()}
                              className="font-label text-label-sm font-semibold underline"
                            >
                              Réessayer
                            </button>
                          </div>
                        )}
                      </label>

                      <label className="flex flex-col gap-1.5">
                        <span className="font-label text-label-md font-semibold text-light-on-surface">
                          Niveau d&apos;urgence
                        </span>
                        <select
                          value={urgency}
                          onChange={(e) => setUrgency(e.target.value as UrgencyLevel)}
                          className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-md text-light-on-surface focus:outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                        >
                          <option value="Critique">Critique (Arrêt piste)</option>
                          <option value="Haute">Haute</option>
                          <option value="Normale">Normale</option>
                        </select>
                      </label>
                    </div>

                    {isOtherFailure && (
                      <label className="flex flex-col gap-1.5">
                        <span className="font-label text-label-md font-semibold text-light-on-surface">
                          Précisez le type de panne (Autre)
                        </span>
                        <input
                          type="text"
                          required
                          value={panneAutre}
                          onChange={(e) => setPanneAutre(e.target.value)}
                          placeholder="Décrivez brièvement le type de panne..."
                          className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-md text-light-on-surface placeholder:text-light-on-surface-variant focus:outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                        />
                      </label>
                    )}

                    <label className="flex flex-col gap-1.5">
                      <span className="font-label text-label-md font-semibold text-light-on-surface">
                        Description de la panne
                      </span>
                      <textarea
                        rows={3}
                        required
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        placeholder="Précisez les symptômes observés, messages d'erreur ou risques sécurité..."
                        className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-md text-light-on-surface placeholder:text-light-on-surface-variant focus:outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                      />
                    </label>

                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={safetyShutdown}
                        onChange={(e) => setSafetyShutdown(e.target.checked)}
                        className="rounded border-light-outline-variant text-light-primary focus:ring-light-primary"
                      />
                      <span className="font-body text-body-sm text-light-on-surface">
                        Équipement mis à l&apos;arrêt par sécurité
                      </span>
                    </label>

                    <footer className="pt-3 border-t border-light-outline-variant flex items-center justify-end gap-3">
                      <button
                        type="button"
                        onClick={closeDeclare}
                        className="px-4 py-2.5 rounded bg-light-surface-container-lowest text-light-primary border border-light-outline-variant hover:bg-light-surface-container-low font-label text-label-lg font-semibold cursor-pointer"
                      >
                        Annuler
                      </button>
                      <button
                        type="submit"
                        disabled={submitting}
                        className="px-5 py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-on-primary-container disabled:opacity-60 font-label text-label-lg font-semibold cursor-pointer"
                      >
                        {submitting ? 'Enregistrement...' : 'Soumettre la demande'}
                      </button>
                    </footer>
                  </form>
                </article>
              )}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
