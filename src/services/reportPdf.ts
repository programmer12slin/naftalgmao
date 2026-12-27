import type { InterventionReport } from '../types/gmao';

export function formatReportDate(value: string | null): string {
  if (!value) return 'Non renseignée';
  const parsed = new Date(value.includes(' ') ? value.replace(' ', 'T') : value);
  return Number.isNaN(parsed.getTime())
    ? value
    : parsed.toLocaleString('fr-FR');
}

export function formatDuration(minutes: number | null): string {
  if (minutes === null) return 'Non calculable à partir des dates enregistrées';
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return hours > 0
    ? `${hours} h ${remainingMinutes.toString().padStart(2, '0')} min`
    : `${remainingMinutes} min`;
}

export async function createReportPdf(
  report: InterventionReport,
  print = false
): Promise<import('jspdf').jsPDF> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const doc = new jsPDF();
  let currentY = 41;
  const drawHeader = () => {
    doc.setFillColor(16, 44, 76);
    doc.rect(0, 0, 210, 34, 'F');
    doc.setFillColor(246, 190, 0);
    doc.rect(15, 32, 180, 2, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('NAFTAL  |  GMAO', 15, 10);
    doc.setFontSize(16);
    doc.text("RAPPORT D'INTERVENTION TECHNIQUE", 15, 20);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(report.reportCode, 195, 28, { align: 'right' });
  };

  const addSection = (title: string, rows: [string, string][]) => {
    autoTable(doc, {
      startY: currentY,
      margin: { top: 41, right: 15, bottom: 20, left: 15 },
      head: [[{ content: title, colSpan: 2 }]],
      body: rows,
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 9,
        cellPadding: 3,
        overflow: 'linebreak',
        textColor: [34, 45, 56],
        lineColor: [214, 221, 228],
      },
      headStyles: {
        fillColor: [16, 44, 76],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      columnStyles: {
        0: { cellWidth: 48, fontStyle: 'bold', fillColor: [245, 247, 249] },
        1: { cellWidth: 132 },
      },
      didDrawPage: ({ cursor }) => {
        drawHeader();
        if (cursor) currentY = cursor.y + 6;
      },
    });
  };

  const technicians = report.technicians.length
    ? report.technicians
        .map((technician) =>
          technician.specialty
            ? `${technician.name} - ${technician.specialty}`
            : `${technician.name} - spécialité non renseignée`
        )
        .join('\n')
    : 'Aucun intervenant enregistré';
  const parts = report.parts.length
    ? report.parts
        .map((part) =>
          `${part.reference} - ${part.nom} : ${part.quantite} ${part.unite}` +
          (part.note ? ` (${part.note})` : '')
        )
        .join('\n')
    : 'Aucune pièce consommée enregistrée';
  const observations = report.observations.length
    ? report.observations.join('\n')
    : 'Aucune observation enregistrée';

  addSection('IDENTIFICATION DU RAPPORT', [
    ['Référence du rapport', report.reportCode],
    ['Demande d’intervention', report.requestReference],
    ['Intervention', report.interventionReference],
    ['Station concernée', `${report.stationCode} - ${report.stationName} (${report.stationDistrict})`],
    ['Date de déclaration', formatReportDate(report.declaredAt)],
    ['Responsable du rapport', report.authorName],
    ['Date de création', formatReportDate(report.createdAt)],
  ]);
  addSection('DESCRIPTION DE LA PANNE', [
    ['Type de panne', report.failureType],
    ['Description', report.description],
  ]);
  addSection('DIAGNOSTIC ET TRAVAUX', [
    ['Diagnostic technique', report.diagnosis || 'Non renseigné dans le dossier'],
    ['Travaux réalisés', report.workDone],
    ['Pièces consommées', parts],
    ['Intervenant(s) et spécialités', technicians],
  ]);
  addSection('DÉROULEMENT ET RÉSULTAT', [
    ['Début de l’intervention', formatReportDate(report.startDate)],
    ['Fin de l’intervention', formatReportDate(report.endDate)],
    ['Durée', formatDuration(report.durationMinutes)],
    ['Résultat / statut', report.result],
    [
      'Recommandations',
      report.recommendations || 'Aucune recommandation enregistrée dans le rapport',
    ],
    ['Observations', observations],
  ]);
  addSection('SIGNATURES', [
    ['Responsable du rapport', 'Nom : ' + report.authorName + '\nSignature :'],
    ['Responsable Maintenance', 'Nom :\nSignature :'],
  ]);

  const pageCount = doc.getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page);
    doc.setDrawColor(246, 190, 0);
    doc.setLineWidth(0.7);
    doc.line(15, 283, 195, 283);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(95, 105, 115);
    doc.text(`${report.reportCode}  |  Page ${page} / ${pageCount}`, 105, 289, {
      align: 'center',
    });
  }

  if (print) doc.autoPrint({ variant: 'javascript' });
  return doc;
}
