import { PermitStatus, RequestStatus, UrgencyLevel } from '../../types/gmao';

type BadgeTone = 'primary' | 'success' | 'warning' | 'error' | 'neutral';

const TONE_CLASSES: Record<BadgeTone, { wrap: string; dot: string }> = {
  primary: {
    wrap: 'bg-light-primary-container text-light-on-primary-container',
    dot: 'bg-light-primary',
  },
  success: {
    wrap: 'bg-success-container text-on-success-container',
    dot: 'bg-success',
  },
  warning: {
    wrap: 'bg-warning-container text-on-warning-container',
    dot: 'bg-warning',
  },
  error: {
    wrap: 'bg-light-error-container text-light-on-error-container',
    dot: 'bg-light-error',
  },
  neutral: {
    wrap: 'bg-light-surface-container-low text-light-on-surface-variant',
    dot: 'bg-light-outline',
  },
};

export function StatusBadge({
  label,
  tone,
  withDot = true,
}: {
  label: string;
  tone: BadgeTone;
  withDot?: boolean;
}) {
  const styles = TONE_CLASSES[tone];
  return (
    <span
      role="status"
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full whitespace-nowrap shrink-0 ${styles.wrap}`}
    >
      {withDot && (
        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${styles.dot}`} aria-hidden="true" />
      )}
      <span className="font-label text-label-sm font-semibold">{label}</span>
    </span>
  );
}

export function getRequestStatusDisplay(status: RequestStatus): {
  label: string;
  tone: BadgeTone;
} {
  switch (status) {
    case 'en_attente_district':
      return { label: 'En attente District', tone: 'warning' };
    case 'refusee_district':
      return { label: 'Refusée', tone: 'error' };
    case 'validee_district':
      return { label: 'Validée · Tech', tone: 'error' };
    case 'rejetee_tech':
      return { label: 'Rejetée Tech', tone: 'error' };
    case 'transmise_maintenance':
      return { label: 'À planifier', tone: 'warning' };
    case 'en_cours_maintenance':
      return { label: 'En cours Maintenance', tone: 'primary' };
    case 'fin_a_valider':
      return { label: 'Fin à valider', tone: 'warning' };
    case 'cloturee':
      return { label: 'Clôturée', tone: 'success' };
  }
}

export function getUrgencyTone(urgency: UrgencyLevel): BadgeTone {
  if (urgency === 'Critique') return 'error';
  if (urgency === 'Haute') return 'warning';
  return 'neutral';
}

export function getPermitStatusDisplay(status: PermitStatus): {
  label: string;
  tone: BadgeTone;
} {
  switch (status) {
    case 'a_verifier':
      return { label: 'À vérifier', tone: 'warning' };
    case 'valide':
      return { label: 'Permis validé', tone: 'success' };
    case 'refuse':
      return { label: 'Refusé', tone: 'error' };
  }
}
