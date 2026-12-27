import { useState } from 'react';
import { Download, Eye, FileText, Printer, X } from 'lucide-react';
import { gmaoApi } from '../../services/api';
import type { InterventionReport } from '../../types/gmao';
import {
  createReportPdf,
  formatDuration,
  formatReportDate,
} from '../../services/reportPdf';

interface InterventionReportPanelProps {
  requestRef: string;
  reportCode?: string;
}

export function InterventionReportPanel({
  requestRef,
  reportCode,
}: InterventionReportPanelProps) {
  const [report, setReport] = useState<InterventionReport | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!reportCode) return null;

  const openReport = async () => {
    setDialogOpen(true);
    setLoading(true);
    setError(null);
    setReport(null);
    try {
      const response = await gmaoApi.fetchInterventionReport(requestRef);
      setReport(response.report);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Impossible de charger le rapport d’intervention.'
      );
    } finally {
      setLoading(false);
    }
  };

  const showPdf = async (print = false) => {
    if (!report) return;
    const preview = window.open('about:blank', '_blank');
    if (!preview) {
      setError('Autorisez les fenêtres contextuelles pour afficher ou imprimer le PDF.');
      return;
    }
    preview.opener = null;
    try {
      const doc = await createReportPdf(report, print);
      const url = URL.createObjectURL(doc.output('blob'));
      preview.location.href = url;
      window.setTimeout(() => URL.revokeObjectURL(url), 120_000);
    } catch (cause) {
      preview.close();
      setError(
        cause instanceof Error
          ? cause.message
          : 'Impossible de générer le PDF du rapport.'
      );
    }
  };

  const downloadPdf = async () => {
    if (!report) return;
    try {
      const doc = await createReportPdf(report);
      const filename = report.reportCode.toLowerCase().endsWith('.pdf')
        ? report.reportCode
        : `${report.reportCode}.pdf`;
      doc.save(filename);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Impossible de télécharger le PDF du rapport.'
      );
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={openReport}
        disabled={loading}
        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded bg-light-surface-container-lowest text-light-primary border border-light-outline-variant hover:bg-light-surface-container-low font-label text-label-lg font-semibold cursor-pointer disabled:opacity-60"
      >
        <Eye className="w-4 h-4" aria-hidden="true" />
        {loading ? 'Chargement du rapport...' : 'Consulter le rapport PDF'}
      </button>

      {dialogOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="intervention-report-title"
            className="w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-md bg-light-surface-container-lowest border border-light-outline-variant shadow-xl"
          >
            <header className="sticky top-0 z-10 flex items-center justify-between gap-3 p-5 bg-light-surface-container-lowest border-b border-light-outline-variant">
              <div>
                <h2
                  id="intervention-report-title"
                  className="font-title text-title-lg font-semibold text-light-on-surface"
                >
                  Rapport d’intervention technique
                </h2>
                <p className="font-mono text-mono-sm text-light-primary">
                  {report?.reportCode ?? reportCode}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDialogOpen(false)}
                aria-label="Fermer le rapport"
                className="inline-flex items-center justify-center w-9 h-9 rounded border border-light-outline-variant text-light-on-surface cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </header>

            {loading ? (
              <p className="p-6 font-body text-body-md text-light-on-surface-variant">
                Chargement du rapport depuis le serveur...
              </p>
            ) : error ? (
              <p role="alert" className="p-6 font-body text-body-md text-error">
                {error}
              </p>
            ) : report ? (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-5">
                  <section className="p-4 rounded border border-light-outline-variant">
                    <h3 className="mb-3 font-title text-title-md font-semibold text-light-on-surface">
                      Identification
                    </h3>
                    <dl className="flex flex-col gap-2 font-body text-body-sm">
                      <div><dt className="font-semibold">Demande</dt><dd>{report.requestReference}</dd></div>
                      <div><dt className="font-semibold">Intervention</dt><dd>{report.interventionReference}</dd></div>
                      <div><dt className="font-semibold">Station</dt><dd>{report.stationCode} - {report.stationName} ({report.stationDistrict})</dd></div>
                      <div><dt className="font-semibold">Déclarée le</dt><dd>{formatReportDate(report.declaredAt)}</dd></div>
                      <div><dt className="font-semibold">Responsable du rapport</dt><dd>{report.authorName}</dd></div>
                      <div><dt className="font-semibold">Créé le</dt><dd>{formatReportDate(report.createdAt)}</dd></div>
                    </dl>
                  </section>

                  <section className="p-4 rounded border border-light-outline-variant">
                    <h3 className="mb-3 font-title text-title-md font-semibold text-light-on-surface">
                      Panne et diagnostic
                    </h3>
                    <dl className="flex flex-col gap-2 font-body text-body-sm">
                      <div><dt className="font-semibold">Type de panne</dt><dd>{report.failureType}</dd></div>
                      <div><dt className="font-semibold">Description</dt><dd className="whitespace-pre-wrap">{report.description}</dd></div>
                      <div><dt className="font-semibold">Diagnostic</dt><dd className="whitespace-pre-wrap">{report.diagnosis || 'Non renseigné dans le dossier'}</dd></div>
                    </dl>
                  </section>

                  <section className="p-4 rounded border border-light-outline-variant">
                    <h3 className="mb-3 font-title text-title-md font-semibold text-light-on-surface">
                      Travaux et pièces consommées
                    </h3>
                    <p className="mb-3 whitespace-pre-wrap font-body text-body-sm text-light-on-surface">
                      {report.workDone}
                    </p>
                    {report.parts.length ? (
                      <ul className="list-disc pl-5 font-body text-body-sm">
                        {report.parts.map((part) => (
                          <li key={`${part.reference}-${part.nom}`}>
                            {part.reference} - {part.nom} : {part.quantite} {part.unite}
                            {part.note ? ` (${part.note})` : ''}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        Aucune pièce consommée n’est enregistrée.
                      </p>
                    )}
                  </section>

                  <section className="p-4 rounded border border-light-outline-variant">
                    <h3 className="mb-3 font-title text-title-md font-semibold text-light-on-surface">
                      Équipe et durée
                    </h3>
                    <ul className="mb-3 list-disc pl-5 font-body text-body-sm">
                      {report.technicians.length ? (
                        report.technicians.map((technician) => (
                          <li key={`${technician.name}-${technician.specialty ?? ''}`}>
                            {technician.name}
                            {technician.specialty ? ` - ${technician.specialty}` : ' - spécialité non renseignée'}
                          </li>
                        ))
                      ) : (
                        <li>Aucun intervenant enregistré</li>
                      )}
                    </ul>
                    <p className="font-body text-body-sm">
                      Début : {formatReportDate(report.startDate)} · Fin : {formatReportDate(report.endDate)}
                    </p>
                    <p className="font-body text-body-sm">
                      Durée : {formatDuration(report.durationMinutes)}
                    </p>
                  </section>

                  <section className="p-4 rounded border border-light-outline-variant md:col-span-2">
                    <h3 className="mb-3 font-title text-title-md font-semibold text-light-on-surface">
                      Résultat, recommandations et observations
                    </h3>
                    <p className="mb-2 font-body text-body-sm"><strong>Résultat :</strong> {report.result}</p>
                    <p className="mb-2 font-body text-body-sm whitespace-pre-wrap">
                      <strong>Recommandations :</strong>{' '}
                      {report.recommendations || 'Aucune recommandation enregistrée dans le rapport.'}
                    </p>
                    <p className="font-body text-body-sm whitespace-pre-wrap">
                      <strong>Observations :</strong>{' '}
                      {report.observations.length
                        ? report.observations.join('\n')
                        : 'Aucune observation enregistrée.'}
                    </p>
                  </section>
                </div>

                <footer className="sticky bottom-0 flex flex-wrap justify-end gap-2 p-4 bg-light-surface-container-lowest border-t border-light-outline-variant">
                  <button
                    type="button"
                    onClick={() => void showPdf()}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-primary font-label text-label-md font-semibold cursor-pointer"
                  >
                    <FileText className="w-4 h-4" aria-hidden="true" />
                    Générer PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => void downloadPdf()}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-md font-semibold cursor-pointer"
                  >
                    <Download className="w-4 h-4" aria-hidden="true" />
                    Télécharger PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => void showPdf(true)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-label text-label-md font-semibold cursor-pointer"
                  >
                    <Printer className="w-4 h-4" aria-hidden="true" />
                    Imprimer
                  </button>
                </footer>
              </>
            ) : null}
          </section>
        </div>
      )}
    </>
  );
}
