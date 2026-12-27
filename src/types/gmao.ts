
export type RoleId =
  | 'demandeur'
  | 'district'
  | 'centre'
  | 'hse'
  | 'admin'
  | 'departement_tech'
  | 'maintenance'
  | 'intervenant';

export type UrgencyLevel = 'Critique' | 'Haute' | 'Normale';

export type RequestStatus =
  | 'en_attente_district'
  | 'refusee_district'
  | 'validee_district'
  | 'rejetee_tech'
  | 'transmise_maintenance'
  | 'en_cours_maintenance'
  | 'fin_a_valider'
  | 'cloturee';

export type PermitStatus = 'a_verifier' | 'valide' | 'refuse';

export interface GmaoUser {
  id: string;
  matricule: string;
  name: string;
  shortName: string;
  email: string;
  role: RoleId;
  roleLabel: string;
  unitLabel: string;
  phone?: string | null;
  stationId?: number | null;
  stationCode?: string | null;
  stationName?: string | null;
  serviceMaintenanceId?: number | null;
  serviceName?: string | null;
  specialty?: string;
  active: boolean;
}

export interface MaintenanceService {
  id: number;
  name: string;
  description: string | null;
}

export interface Station {
  id?: number;
  code: string;
  name: string;
  district?: string;
}

export interface FailureType {
  id: number;
  name: string;
  isOther: boolean;
}

export interface DashboardStats {
  totalRequests: number;
  pendingDistrict: number;
  validatedDistrict: number;
  transmittedMaintenance: number;
  inProgressMaintenance: number;
  pendingClosure: number;
  closed: number;
  refused: number;
  permitsToVerify: number;
  permitsActive: number;
  permitsRefused: number;
  usersActive: number;
  usersInactive: number;
  totalAssets: number;
  totalStations: number;
  breakdownByType: { label: string; count: number; pct: number }[];
}

export interface GmaoAsset {
  id: string;
  code: string;
  name: string;
  stationCode: string;
  zone: string;
  category: string;
  status: 'Opérationnel' | 'En maintenance' | 'À l’arrêt';
  lastIntervention: string;
}

export interface SparePart {
  id: string;
  reference: string;
  name: string;
  category: string;
  stock: number;
  minStock: number;
  unit: string;
  location: string;
}

export interface TimelineEntry {
  step: 1 | 2 | 3 | 4 | 5;
  title: string;
  meta: string;
  state: 'done' | 'active' | 'pending' | 'rejected';
}

export interface MaintenanceRequest {
  id: string;
  stationCode: string;
  stationName: string;
  demandeurName: string;
  recipient: string;
  equipment: string;
  equipmentCode: string;
  failureType: string;
  failureTypeId?: number;
  panneAutre?: string | null;
  urgency: UrgencyLevel;
  summary: string;
  description: string;
  safetyShutdown: boolean;
  status: RequestStatus;
  createdAt: string;
  shortDate: string;
  assignedService?: string;
  refusalReason?: string;
  preliminaryDiagnosis?: string;
  plannedParts?: string;
  assignedTechnicianId?: string;
  assignedTechnicianIds?: string[];
  assignedTechnicianName?: string;
  interventionId?: string;
  permitId?: string;
  reportCode?: string;
  progressLabel?: string;
  startDate?: string;
  endDate?: string;
  workDone?: string;
  timeline: TimelineEntry[];
}

export interface InterventionReport {
  reportCode: string;
  requestReference: string;
  interventionReference: string;
  stationCode: string;
  stationName: string;
  stationDistrict: string;
  declaredAt: string;
  failureType: string;
  description: string;
  diagnosis: string | null;
  workDone: string;
  parts: {
    reference: string;
    nom: string;
    unite: string;
    quantite: number;
    note: string | null;
  }[];
  technicians: {
    name: string;
    specialty: string | null;
  }[];
  startDate: string | null;
  endDate: string | null;
  durationMinutes: number | null;
  result: string;
  recommendations: string | null;
  observations: string[];
  authorName: string;
  createdAt: string;
}

export interface WorkPermit {
  id: string;
  requestId: string;
  interventionId?: string;
  stationCode: string;
  equipment: string;
  riskLabel: string;
  riskSummary: string;
  teamLabel: string;
  status: PermitStatus;
  docsAttached: number;
  docsTotal: number;
  checklist: {
    id: string;
    label: string;
    checked: boolean;
  }[];
  observations: string;
  updatedAt: string;
}

export interface PlatformLog {
  id: string;
  timestamp: string;
  createdAt?: string;
  requestId?: string | null;
  interventionId?: string | null;
  actor: string;
  roleLabel: string;
  action: string;
  target: string;
  details: string;
  previousStatus?: string | null;
  nextStatus?: string | null;
}

export type RequestHistoryEntry = PlatformLog;

export interface GmaoState {
  users: GmaoUser[];
  assets: GmaoAsset[];
  spareParts: SparePart[];
  requests: MaintenanceRequest[];
  permits: WorkPermit[];
  logs: PlatformLog[];
  nextDiNumber: number;
  nextIntNumber: number;
  nextPermitNumber: number;
}
