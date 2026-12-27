import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { Send } from 'lucide-react';
import { AppHeader } from '../common/AppHeader';
import { InterventionReportPanel } from '../common/InterventionReportPanel';
import { StatusBadge, getUrgencyTone } from '../common/StatusBadge';
import { ToastBanner, ToastMessage } from '../common/ToastBanner';
import { useGmao } from '../../context/GmaoContext';
import { GmaoUser } from '../../types/gmao';

const TABS = [
  { id: 'interventions', label: 'Mes interventions' },
  { id: 'rapport', label: "Rapport d'intervention" },
];

export function IntervenantView({ user }: { user: GmaoUser }) {
  const { state, saveInterventionProgress, submitInterventionReport } = useGmao();
  const [activeTab, setActiveTab] = useState('interventions');
  const [selectedId, setSelectedId] = useState('');
  const [progress, setProgress] = useState('En cours (75%)');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [workDone, setWorkDone] = useState('');
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const workTextareaRef = useRef<HTMLTextAreaElement>(null);

  const assigned = useMemo(
    () =>
      state.requests.filter(
        (r) =>
          r.assignedTechnicianIds?.includes(user.id) ||
          r.assignedTechnicianId === user.id
      ),
    [state.requests, user.id]
  );

  const selected = assigned.find((r) => r.id === selectedId) || assigned[0];

  useEffect(() => {
    if (selected) {
      setProgress(selected.progressLabel || 'En cours (75%)');
      setStartDate(selected.startDate || '');
      setEndDate(selected.endDate || '');
      setWorkDone(
        selected.workDone || selected.preliminaryDiagnosis || selected.description
      );
    }
  }, [selected?.id]);

  const handleSaveProgress = async () => {
    if (!selected) return;
    try {
      await saveInterventionProgress(
        selected.id,
        progress,
        startDate,
        endDate,
        workDone
      );
      setToast({
        tone: 'success',
        text: `Avancement des travaux enregistré dans MySQL pour ${selected.interventionId || selected.id}.`,
      });
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Erreur lors de la sauvegarde.',
      });
    }
  };

  const handleSubmitReport = async (e: FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    if (!workDone.trim()) {
      setToast({
        tone: 'error',
        text: 'Veuillez décrire les travaux effectués avant de transmettre le rapport.',
      });
      return;
    }
    try {
      await submitInterventionReport(
        selected.id,
        startDate,
        endDate,
        workDone.trim()
      );
      setToast({
        tone: 'success',
        text: `Rapport ${selected.interventionId || selected.id} enregistré dans MySQL et transmis au Responsable Centre.`,
      });
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Erreur lors de la transmission.',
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
          if (id === 'rapport') {
            window.setTimeout(() => workTextareaRef.current?.focus(), 60);
          }
        }}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 flex flex-col gap-6">
        <section className="flex flex-col gap-1">
          <h1 className="font-display text-headline-lg font-bold text-light-on-surface">
            Mes interventions affectées — Terrain
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Consultez les pannes et pièces requises, mettez à jour l&apos;avancement des travaux, renseignez les dates et transmettez votre rapport.
          </p>
        </section>

        <ToastBanner toast={toast} onClose={() => setToast(null)} />

        <section className="grid grid-cols-1 lg:grid-cols-12 items-start gap-6">
          <div className="lg:col-span-5 flex flex-col gap-3">
            <h2 className="font-title text-title-lg font-semibold text-light-on-surface">
              Interventions affectées ({assigned.length})
            </h2>

            {assigned.length === 0 ? (
              <article className="p-5 rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-1.5">
                <span className="font-title text-title-md font-semibold text-light-on-surface">
                  Aucune intervention affectée
                </span>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Les interventions planifiées par le Service Maintenance apparaîtront ici.
                </p>
              </article>
            ) : (
              assigned.map((req) => {
              const isSelected = req.id === selected?.id;
              const badge =
                req.status === 'fin_a_valider' || req.status === 'cloturee'
                  ? { label: 'Rapport transmis', tone: 'success' as const }
                  : req.status === 'en_cours_maintenance'
                  ? { label: 'En cours', tone: 'primary' as const }
                  : { label: 'Planifiée', tone: 'warning' as const };
              return (
                <article
                  key={req.id}
                  aria-selected={isSelected}
                  onClick={() => setSelectedId(req.id)}
                  className={`p-4 rounded-md bg-light-surface-container-lowest flex flex-col gap-2 cursor-pointer transition-colors ${
                    isSelected
                      ? 'border-2 border-light-primary'
                      : 'border border-light-outline-variant hover:border-light-primary'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`font-mono text-mono-md font-medium tabular-nums ${
                        isSelected ? 'text-light-primary' : 'text-light-on-surface'
                      }`}
                    >
                      {req.interventionId || req.id}
                    </span>
                    <StatusBadge
                      label={badge.label}
                      tone={badge.tone}
                      withDot={false}
                    />
                  </div>
                  <h3 className="font-title text-title-md font-semibold text-light-on-surface">
                    {req.stationCode} · {req.equipment}
                  </h3>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    {req.summary}
                    {req.permitId ? ` · Permis ${req.permitId}` : ''}
                  </p>
                </article>
              );
            }))}
          </div>

          {selected && (
            <article className="lg:col-span-7 p-6 rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-5">
              <header className="flex flex-col gap-1 pb-4 border-b border-light-outline-variant">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-mono-md font-medium text-light-primary tabular-nums">
                    {selected.interventionId || 'INT-2026'} · {selected.id}
                  </span>
                  <StatusBadge
                    label={selected.urgency}
                    tone={getUrgencyTone(selected.urgency)}
                    withDot={false}
                  />
                </div>
                <h3 className="font-title text-title-lg font-semibold text-light-on-surface">
                  {selected.equipment} — {selected.stationName}
                </h3>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Panne signalée : {selected.description}
                </p>
                {selected.reportCode && (
                  <InterventionReportPanel
                    requestRef={selected.id}
                    reportCode={selected.reportCode}
                  />
                )}
              </header>

              <div className="p-4 rounded bg-light-surface-container-low flex flex-col gap-1.5">
                <span className="font-label text-label-md font-semibold text-light-on-surface">
                  Produits et pièces de rechange affectés
                </span>
                <span className="font-body text-body-sm text-light-on-surface">
                  {selected.plannedParts || 'Consommables de maintenance standard'}
                </span>
              </div>

              {selected.status === 'cloturee' && (
                <p
                  role="status"
                  className="font-body text-body-sm text-light-on-surface-variant"
                >
                  Intervention clôturée : le rapport est en lecture seule.
                </p>
              )}

              <form onSubmit={handleSubmitReport} className="flex flex-col gap-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-label-md font-semibold text-light-on-surface">
                      Avancement des travaux
                    </span>
                    <select
                      value={progress}
                      onChange={(e) => setProgress(e.target.value)}
                      disabled={selected.status !== 'en_cours_maintenance'}
                      className="w-full px-3 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-sm text-light-on-surface focus:outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                    >
                      <option value="En cours (75%)">En cours (75%)</option>
                      <option value="Démarrée (25%)">Démarrée (25%)</option>
                      <option value="Terminée (100%)">Terminée (100%)</option>
                      <option value="En attente pièce">En attente pièce</option>
                    </select>
                  </label>

                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-label-md font-semibold text-light-on-surface">
                      Date de début
                    </span>
                    <input
                      type="text"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      disabled={selected.status === 'cloturee'}
                      className="w-full px-3 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant font-mono text-mono-sm text-light-on-surface tabular-nums focus:outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                    />
                  </label>

                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-label-md font-semibold text-light-on-surface">
                      Date de fin
                    </span>
                    <input
                      type="text"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      disabled={selected.status === 'cloturee'}
                      className="w-full px-3 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant font-mono text-mono-sm text-light-on-surface tabular-nums focus:outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                    />
                  </label>
                </div>

                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md font-semibold text-light-on-surface">
                    Travaux effectués &amp; résultats de l&apos;intervention
                  </span>
                  <textarea
                    ref={workTextareaRef}
                    rows={3}
                    value={workDone}
                    onChange={(e) => setWorkDone(e.target.value)}
                    disabled={selected.status === 'cloturee'}
                    className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-sm text-light-on-surface focus:outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                  />
                </label>

                <footer className="pt-3 border-t border-light-outline-variant flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    disabled={selected.status !== 'en_cours_maintenance'}
                    onClick={handleSaveProgress}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded bg-light-surface-container-lowest text-light-primary border border-light-outline-variant hover:bg-light-surface-container-low disabled:opacity-60 disabled:cursor-not-allowed font-label text-label-lg font-semibold cursor-pointer"
                  >
                    <span>Enregistrer l&apos;avancement</span>
                  </button>

                  <button
                    type="submit"
                    disabled={selected.status === 'cloturee'}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-on-primary-container disabled:opacity-60 disabled:cursor-not-allowed font-label text-label-lg font-semibold cursor-pointer"
                  >
                    <Send className="w-4 h-4" aria-hidden="true" />
                    <span>Compléter &amp; transmettre le rapport</span>
                  </button>
                </footer>
              </form>
            </article>
          )}
        </section>
      </main>
    </div>
  );
}
