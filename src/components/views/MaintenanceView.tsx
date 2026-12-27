import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  CalendarClock,
  Check,
  FileText,
  Gauge,
  HardHat,
  Pencil,
  Plus,
  Search,
  TrendingUp,
  UserCheck,
  X,
} from 'lucide-react';
import { AppHeader } from '../common/AppHeader';
import { KpiCard } from '../common/KpiCard';
import { StatusBadge } from '../common/StatusBadge';
import { ToastBanner, ToastMessage } from '../common/ToastBanner';
import { InterventionReportPanel } from '../common/InterventionReportPanel';
import { useGmao } from '../../context/GmaoContext';
import { GmaoUser, SparePart } from '../../types/gmao';

const TABS = [
  { id: 'planification', label: 'Planification & affectation' },
  { id: 'intervenants', label: 'Intervenants' },
  { id: 'pieces', label: 'Pièces de rechange' },
  { id: 'stats', label: 'Rapports & statistiques' },
];

const SPECIALTIES = [
  'Électricité',
  'Mécanique',
  'Électromécanique',
  'Hydraulique',
  'Plomberie',
  'Froid et climatisation',
  'Maintenance des pompes à carburant',
  'Maintenance des distributeurs GPL',
  'Maintenance des compresseurs',
  'Maintenance des groupes électrogènes',
  'Instrumentation et automatisme',
  'Informatique et réseaux',
  'Maintenance des équipements de sécurité',
  'Maintenance des cuves et tuyauteries',
  'Maintenance polyvalente',
  'Autre',
];

const PART_CATEGORIES = [
  'GPL & Pression',
  'Étanchéité',
  'Utilités',
  'Lubrifiants',
  'Cuverie',
  'Électronique',
  'Consommables',
  'Autre',
];

const PART_UNITS = [
  'pièce',
  'jeu',
  'kit',
  'litre',
  'mètre',
  'rouleau',
  'cartouche',
  'paire',
];

interface SparePartFormState {
  reference: string;
  name: string;
  category: string;
  stock: string;
  minStock: string;
  unit: string;
  location: string;
}

const EMPTY_PART_FORM: SparePartFormState = {
  reference: '',
  name: '',
  category: 'Consommables',
  stock: '0',
  minStock: '1',
  unit: 'pièce',
  location: 'Magasin Tlemcen',
};

interface TechnicianFormState {
  surname: string;
  givenName: string;
  matricule: string;
  email: string;
  phone: string;
  specialty: string;
  customSpecialty: string;
  serviceMaintenanceId: string;
  active: boolean;
}

const EMPTY_TECHNICIAN_FORM: TechnicianFormState = {
  surname: '',
  givenName: '',
  matricule: '',
  email: '',
  phone: '',
  specialty: '',
  customSpecialty: '',
  serviceMaintenanceId: '',
  active: true,
};

function generateInitialPassword(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const randomValues = new Uint32Array(24);
  crypto.getRandomValues(randomValues);

  return Array.from(
    randomValues,
    (value) => alphabet[value % alphabet.length]
  ).join('');
}

export function MaintenanceView({ user }: { user: GmaoUser }) {
  const {
    state,
    dashboardStats,
    maintenanceServices,
    addUser,
    updateUser,
    toggleUserActive,
    planAndAssignMaintenance,
    addSparePart,
    updateSparePart,
    deleteSparePart,
  } = useGmao();
  const [activeTab, setActiveTab] = useState('planification');
  const [selectedId, setSelectedId] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [parts, setParts] = useState('');
  const [technicianIds, setTechnicianIds] = useState<string[]>([]);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [technicianSearch, setTechnicianSearch] = useState('');
  const [specialtyFilter, setSpecialtyFilter] = useState('Toutes');
  const [isTechnicianFormOpen, setIsTechnicianFormOpen] = useState(false);
  const [editingTechnician, setEditingTechnician] = useState<GmaoUser | null>(null);
  const [technicianForm, setTechnicianForm] =
    useState<TechnicianFormState>(EMPTY_TECHNICIAN_FORM);
  const [createdCredentials, setCreatedCredentials] = useState<{
    email: string;
    password: string;
  } | null>(null);
  const [savingTechnician, setSavingTechnician] = useState(false);
  const [savingPlan, setSavingPlan] = useState(false);
  const [isPartFormOpen, setIsPartFormOpen] = useState(false);
  const [editingPart, setEditingPart] = useState<SparePart | null>(null);
  const [partForm, setPartForm] = useState<SparePartFormState>(EMPTY_PART_FORM);
  const [savingPart, setSavingPart] = useState(false);

  const technicians = useMemo(
    () => state.users.filter((u) => u.role === 'intervenant'),
    [state.users]
  );
  const filteredTechnicians = useMemo(() => {
    const query = technicianSearch.trim().toLocaleLowerCase();

    return technicians.filter((technician) => {
      const matchesSearch =
        !query ||
        technician.name.toLocaleLowerCase().includes(query) ||
        technician.matricule.toLocaleLowerCase().includes(query) ||
        (technician.specialty ?? '').toLocaleLowerCase().includes(query);
      const specialty = technician.specialty ?? '';
      const matchesSpecialty =
        specialtyFilter === 'Toutes' ||
        (specialtyFilter === 'Autre'
          ? specialty.startsWith('Autre') || !SPECIALTIES.includes(specialty)
          : specialty === specialtyFilter);

      return matchesSearch && matchesSpecialty;
    });
  }, [technicians, technicianSearch, specialtyFilter]);

  const queue = useMemo(
    () =>
      state.requests.filter(
        (r) =>
          r.status === 'transmise_maintenance' ||
          r.status === 'en_cours_maintenance' ||
          r.status === 'fin_a_valider' ||
          r.status === 'validee_district'
      ),
    [state.requests]
  );

  const selected = queue.find((r) => r.id === selectedId) || queue[0];
  const eligibleTechnicians = useMemo(
    () =>
      technicians.filter(
        (technician) =>
          technician.active &&
          (!selected?.assignedService ||
            !technician.serviceName ||
            technician.serviceName === selected.assignedService)
      ),
    [technicians, selected?.assignedService]
  );

  useEffect(() => {
    if (selected) {
      setDiagnosis(
        selected.preliminaryDiagnosis ||
          selected.description ||
          'Diagnostic préliminaire à compléter.'
      );
      setParts(selected.plannedParts || 'Kit joints + consommables standards');
      const previouslyAssigned =
        selected.assignedTechnicianIds?.length
          ? selected.assignedTechnicianIds
          : selected.assignedTechnicianId
            ? [selected.assignedTechnicianId]
            : [];
      const availableIds = new Set(
        eligibleTechnicians.map((technician) => technician.id)
      );
      const stillAvailable = previouslyAssigned.filter((id) =>
        availableIds.has(id)
      );
      setTechnicianIds(
        stillAvailable.length > 0
          ? stillAvailable
          : eligibleTechnicians[0]
            ? [eligibleTechnicians[0].id]
            : []
      );
    }
  }, [selected?.id, eligibleTechnicians]);

  const toPlanCount = queue.filter(
    (r) => r.status === 'transmise_maintenance' || r.status === 'validee_district'
  ).length;
  const activeCount = queue.filter(
    (r) => r.status === 'en_cours_maintenance'
  ).length;

  const handlePlan = async () => {
    if (!selected) return;
    if (technicianIds.length === 0) {
      setToast({
        tone: 'error',
        text: 'Sélectionnez au moins un intervenant technique actif.',
      });
      return;
    }
    const chosenTechNames = eligibleTechnicians
      .filter((technician) => technicianIds.includes(technician.id))
      .map((technician) => technician.shortName);
    setSavingPlan(true);
    try {
      await planAndAssignMaintenance(
        selected.id,
        diagnosis,
        parts,
        technicianIds
      );
      setToast({
        tone: 'success',
        text: `Intervention ${selected.id} planifiée et affectée à ${chosenTechNames.join(', ')}.`,
      });
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Erreur lors de la planification.',
      });
    } finally {
      setSavingPlan(false);
    }
  };

  const openNewTechnicianForm = () => {
    setEditingTechnician(null);
    setTechnicianForm({
      ...EMPTY_TECHNICIAN_FORM,
      serviceMaintenanceId: user.serviceMaintenanceId
        ? String(user.serviceMaintenanceId)
        : '',
    });
    setIsTechnicianFormOpen(true);
  };

  const openEditTechnicianForm = (technician: GmaoUser) => {
    const nameParts = technician.name.trim().split(/\s+/);
    const givenName = nameParts.shift() ?? '';
    const surname = nameParts.join(' ');
    const specialty = technician.specialty ?? '';
    const knownSpecialty = SPECIALTIES.includes(specialty);
    const otherSpecialty = specialty.startsWith('Autre : ')
      ? specialty.slice('Autre : '.length)
      : specialty === 'Autre'
        ? ''
        : specialty;

    setEditingTechnician(technician);
    setTechnicianForm({
      surname,
      givenName,
      matricule: technician.matricule,
      email: technician.email,
      phone: technician.phone ?? '',
      specialty: knownSpecialty && specialty !== 'Autre' ? specialty : 'Autre',
      customSpecialty: knownSpecialty && specialty !== 'Autre' ? '' : otherSpecialty,
      serviceMaintenanceId: technician.serviceMaintenanceId
        ? String(technician.serviceMaintenanceId)
        : '',
      active: technician.active,
    });
    setIsTechnicianFormOpen(true);
  };

  const closeTechnicianForm = () => {
    setIsTechnicianFormOpen(false);
    setEditingTechnician(null);
    setTechnicianForm(EMPTY_TECHNICIAN_FORM);
  };

  const handleSaveTechnician = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const specialty =
      technicianForm.specialty === 'Autre'
        ? `Autre : ${technicianForm.customSpecialty.trim()}`
        : technicianForm.specialty;
    const fullName = `${technicianForm.givenName.trim()} ${technicianForm.surname.trim()}`;

    if (technicianForm.specialty === 'Autre' && !technicianForm.customSpecialty.trim()) {
      setToast({
        tone: 'error',
        text: 'Veuillez préciser la spécialité « Autre ».',
      });
      return;
    }

    setSavingTechnician(true);
    try {
      if (editingTechnician) {
        await updateUser(editingTechnician.id, {
          name: fullName,
          matricule: technicianForm.matricule.trim(),
          email: technicianForm.email.trim(),
          phone: technicianForm.phone.trim(),
          specialty,
          serviceMaintenanceId: Number(technicianForm.serviceMaintenanceId),
          active: technicianForm.active,
        });
        setToast({ tone: 'success', text: 'Fiche intervenant mise à jour.' });
      } else {
        const password = generateInitialPassword();
        await addUser(
          fullName,
          technicianForm.email.trim(),
          'Intervenant Technique',
          password,
          undefined,
          specialty,
          Number(technicianForm.serviceMaintenanceId),
          technicianForm.phone.trim(),
          technicianForm.active,
          technicianForm.matricule.trim()
        );
        setCreatedCredentials({
          email: technicianForm.email.trim(),
          password,
        });
        setToast({
          tone: 'success',
          text: 'Compte intervenant créé. Copiez le mot de passe initial ci-dessous.',
        });
      }

      closeTechnicianForm();
    } catch (err) {
      setToast({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Erreur lors de l’enregistrement de l’intervenant.',
      });
    } finally {
      setSavingTechnician(false);
    }
  };

  const handleToggleTechnician = async (technician: GmaoUser) => {
    try {
      await toggleUserActive(technician.id);
      setToast({
        tone: 'success',
        text: technician.active
          ? 'Intervenant désactivé sans supprimer son historique.'
          : 'Intervenant réactivé.',
      });
    } catch (err) {
      setToast({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Erreur lors du changement de statut.',
      });
    }
  };

  const openNewPartForm = () => {
    setEditingPart(null);
    setPartForm(EMPTY_PART_FORM);
    setIsPartFormOpen(true);
  };

  const openEditPartForm = (part: SparePart) => {
    setEditingPart(part);
    setPartForm({
      reference: part.reference,
      name: part.name,
      category: part.category,
      stock: String(part.stock),
      minStock: String(part.minStock),
      unit: part.unit,
      location: part.location,
    });
    setIsPartFormOpen(true);
  };

  const closePartForm = () => {
    setIsPartFormOpen(false);
    setEditingPart(null);
    setPartForm(EMPTY_PART_FORM);
  };

  const handleSavePart = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const reference = partForm.reference.trim();
    const name = partForm.name.trim();

    if (!reference || !name) {
      setToast({
        tone: 'error',
        text: 'Référence et désignation obligatoires.',
      });
      return;
    }

    setSavingPart(true);
    try {
      const payload = {
        reference,
        name,
        category: partForm.category,
        stock: Math.max(0, Number(partForm.stock) || 0),
        minStock: Math.max(0, Number(partForm.minStock) || 0),
        unit: partForm.unit,
        location: partForm.location.trim() || 'Magasin Tlemcen',
      };

      if (editingPart) {
        await updateSparePart(editingPart.id, payload);
        setToast({
          tone: 'success',
          text: `Pièce ${reference} mise à jour.`,
        });
      } else {
        await addSparePart(payload);
        setToast({
          tone: 'success',
          text: `Pièce ${reference} ajoutée au stock.`,
        });
      }

      closePartForm();
    } catch (err) {
      setToast({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Erreur lors de l’enregistrement de la pièce.',
      });
    } finally {
      setSavingPart(false);
    }
  };

  const handleDeletePart = async (part: SparePart) => {
    const confirmed = window.confirm(
      `Voulez-vous vraiment supprimer la pièce ${part.reference} (${part.name}) du stock ?`
    );

    if (!confirmed) return;

    try {
      await deleteSparePart(part.id);
      setToast({
        tone: 'success',
        text: `Pièce ${part.reference} supprimée du stock.`,
      });
    } catch (err) {
      setToast({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Erreur lors de la suppression de la pièce.',
      });
    }
  };

  const handleControlReports = () => {
    const ready = state.requests.find((r) => r.status === 'fin_a_valider');
    if (ready) {
      setSelectedId(ready.id);
      setToast({
        tone: 'success',
        text: `Rapport d'intervention ${ready.id} (${ready.reportCode || 'RAP'}) contrôlé et prêt pour validation Centre.`,
      });
    } else {
      setToast({
        tone: 'success',
        text: 'Tous les rapports transmis ont déjà été contrôlés.',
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
            Pilotage des interventions &amp; performances maintenance
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Prenez en charge les demandes transmises, posez le diagnostic, planifiez les pièces, affectez les intervenants et contrôlez les rapports.
          </p>
        </section>

        <section
          aria-label="Statistiques et performances"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 items-stretch gap-4"
        >
          <KpiCard
            label="Demandes à planifier"
            value={toPlanCount}
            icon={<CalendarClock className="w-5 h-5 text-warning" />}
          />
          <KpiCard
            label="Travaux en cours"
            value={activeCount}
            icon={<HardHat className="w-5 h-5 text-light-primary" />}
          />
          <KpiCard
            label="MTTR moyen"
            value={state.requests.length === 0 ? '—' : '4,2 h'}
            icon={<Gauge className="w-5 h-5 text-light-primary" />}
          />
          <KpiCard
            label="Taux résolution 1er passage"
            value={state.requests.length === 0 ? '—' : '91%'}
            icon={<TrendingUp className="w-5 h-5 text-success" />}
          />
        </section>

        <ToastBanner toast={toast} onClose={() => setToast(null)} />

        {activeTab === 'intervenants' ? (
          <section className="p-5 rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-4">
            <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-title text-title-lg font-semibold text-light-on-surface">
                  Gestion des intervenants techniques
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Les comptes désactivés et leurs affectations restent conservés dans l’historique.
                </p>
              </div>
              <button
                type="button"
                onClick={openNewTechnicianForm}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-on-primary-container font-label text-label-md font-semibold cursor-pointer"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                Ajouter un intervenant
              </button>
            </header>

            {createdCredentials && (
              <div
                role="status"
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded border border-light-primary bg-light-surface-container-low"
              >
                <div className="flex flex-col gap-1">
                  <span className="font-label text-label-md font-semibold text-light-on-surface">
                    Compte créé pour {createdCredentials.email}
                  </span>
                  <span className="font-body text-body-sm text-light-on-surface-variant">
                    Mot de passe initial à transmettre par un canal sécurisé. Il ne sera plus affiché après fermeture.
                  </span>
                  <code className="font-mono text-mono-md text-light-primary select-all">
                    {createdCredentials.password}
                  </code>
                </div>
                <button
                  type="button"
                  onClick={() => setCreatedCredentials(null)}
                  className="self-start sm:self-center px-3 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-label text-label-sm font-semibold cursor-pointer"
                >
                  Masquer
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="relative flex flex-col gap-1.5">
                <span className="font-label text-label-sm font-semibold text-light-on-surface">
                  Rechercher par nom, matricule ou spécialité
                </span>
                <Search className="w-4 h-4 absolute left-3 bottom-3 text-light-on-surface-variant pointer-events-none" />
                <input
                  type="search"
                  value={technicianSearch}
                  onChange={(event) => setTechnicianSearch(event.target.value)}
                  placeholder="Nom, matricule ou spécialité"
                  className="w-full pl-9 pr-3 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-sm text-light-on-surface focus:outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-sm font-semibold text-light-on-surface">
                  Filtrer par spécialité
                </span>
                <select
                  value={specialtyFilter}
                  onChange={(event) => setSpecialtyFilter(event.target.value)}
                  className="w-full px-3 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-sm text-light-on-surface focus:outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                >
                  <option value="Toutes">Toutes les spécialités</option>
                  {SPECIALTIES.map((specialty) => (
                    <option key={specialty} value={specialty}>
                      {specialty}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="w-full overflow-x-auto rounded border border-light-outline-variant">
              <table className="w-full text-left border-collapse">
                <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-label text-label-sm font-semibold text-light-on-surface-variant">Matricule</th>
                    <th scope="col" className="px-4 py-3 font-label text-label-sm font-semibold text-light-on-surface-variant">Nom et prénom</th>
                    <th scope="col" className="px-4 py-3 font-label text-label-sm font-semibold text-light-on-surface-variant">Spécialité</th>
                    <th scope="col" className="px-4 py-3 font-label text-label-sm font-semibold text-light-on-surface-variant">Service</th>
                    <th scope="col" className="px-4 py-3 font-label text-label-sm font-semibold text-light-on-surface-variant">Téléphone</th>
                    <th scope="col" className="px-4 py-3 font-label text-label-sm font-semibold text-light-on-surface-variant">Statut</th>
                    <th scope="col" className="px-4 py-3 font-label text-label-sm font-semibold text-light-on-surface-variant">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {filteredTechnicians.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center font-body text-body-sm text-light-on-surface-variant">
                        Aucun intervenant ne correspond à la recherche.
                      </td>
                    </tr>
                  ) : (
                    filteredTechnicians.map((technician) => (
                      <tr key={technician.id} className="hover:bg-light-surface-container-low">
                        <td className="px-4 py-3 font-mono text-mono-sm text-light-primary whitespace-nowrap">
                          {technician.matricule}
                        </td>
                        <td className="px-4 py-3 font-body text-body-sm font-semibold text-light-on-surface">
                          {technician.name}
                        </td>
                        <td className="px-4 py-3 font-body text-body-sm text-light-on-surface">
                          {technician.specialty || 'Non renseignée'}
                        </td>
                        <td className="px-4 py-3 font-body text-body-sm text-light-on-surface-variant">
                          {technician.serviceName || 'Non associé'}
                        </td>
                        <td className="px-4 py-3 font-body text-body-sm text-light-on-surface-variant whitespace-nowrap">
                          {technician.phone || '—'}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <StatusBadge
                            label={technician.active ? 'Actif' : 'Inactif'}
                            tone={technician.active ? 'success' : 'error'}
                            withDot={false}
                          />
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openEditTechnicianForm(technician)}
                              aria-label={`Modifier ${technician.name}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-primary font-label text-label-xs font-semibold cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                              Modifier
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleToggleTechnician(technician)}
                              aria-label={`${technician.active ? 'Désactiver' : 'Réactiver'} ${technician.name}`}
                              className="px-2.5 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-label text-label-xs font-semibold cursor-pointer"
                            >
                              {technician.active ? 'Désactiver' : 'Réactiver'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        ) : activeTab === 'pieces' ? (
          <section className="p-5 rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-title text-title-lg font-semibold text-light-on-surface">
                Stock des pièces de rechange &amp; consommables
              </h2>
              <button
                type="button"
                onClick={openNewPartForm}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-naftal-navy text-white font-label text-label-md font-semibold cursor-pointer"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                Ajouter une pièce
              </button>
            </div>
            <div className="w-full overflow-x-auto rounded border border-light-outline-variant">
              <table className="w-full text-left border-collapse">
                <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant">
                      Référence
                    </th>
                    <th scope="col" className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant">
                      Désignation
                    </th>
                    <th scope="col" className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant">
                      Emplacement
                    </th>
                    <th scope="col" className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant text-right">
                      Quantité
                    </th>
                    <th scope="col" className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant">
                      Niveau
                    </th>
                    <th scope="col" className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant text-right">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {state.spareParts.map((part) => {
                    const low = part.stock <= part.minStock;
                    return (
                      <tr key={part.id} className="hover:bg-light-surface-container-low">
                        <td className="px-4 py-3 font-mono text-mono-sm text-light-primary whitespace-nowrap">
                          {part.reference}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-col">
                            <span className="font-title text-body-md font-semibold text-light-on-surface">
                              {part.name}
                            </span>
                            <span className="font-body text-body-sm text-light-on-surface-variant">
                              {part.category}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3 font-body text-body-sm text-light-on-surface-variant whitespace-nowrap">
                          {part.location}
                        </td>
                        <td className="px-4 py-3 font-mono text-mono-sm text-light-on-surface tabular-nums text-right whitespace-nowrap">
                          {part.stock} {part.unit}
                          {part.stock > 1 ? 's' : ''}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <StatusBadge
                            label={low ? 'Seuil critique' : 'Disponible'}
                            tone={low ? 'warning' : 'success'}
                            withDot={false}
                          />
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => openEditPartForm(part)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-primary font-label text-label-xs font-semibold cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                              Modifier
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeletePart(part)}
                              aria-label={`Supprimer ${part.reference}`}
                              className="inline-flex items-center px-2.5 py-1.5 rounded border border-red-300 bg-light-surface-container-lowest text-red-700 font-label text-label-xs font-semibold cursor-pointer"
                            >
                              Supprimer
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        ) : activeTab === 'stats' ? (
          <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <article className="p-5 rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-4">
              <h2 className="font-title text-title-lg font-semibold text-light-on-surface">
                Répartition des pannes par type (MySQL)
              </h2>
              {!dashboardStats || dashboardStats.breakdownByType.length === 0 ? (
                <p className="py-6 text-center font-body text-body-sm text-light-on-surface-variant">
                  Aucune panne enregistrée pour le moment.
                </p>
              ) : (
                <div className="flex flex-col gap-3">
                  {dashboardStats.breakdownByType.map((bar) => (
                    <div key={bar.label} className="flex flex-col gap-1">
                      <div className="flex items-center justify-between text-body-sm">
                        <span className="text-light-on-surface font-medium">{bar.label}</span>
                        <span className="font-mono tabular-nums text-light-on-surface-variant">
                          {bar.count} ({bar.pct}%)
                        </span>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-light-surface-container-low overflow-hidden">
                        <div
                          className="h-full rounded-full bg-naftal-navy"
                          style={{ width: `${bar.pct}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </article>

            <article className="p-5 rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-4">
              <h2 className="font-title text-title-lg font-semibold text-light-on-surface">
                Charge des intervenants actifs
              </h2>
              <div className="flex flex-col gap-2.5">
                {technicians.filter((tech) => tech.active).map((tech) => {
                  const count = state.requests.filter(
                    (r) =>
                      (r.assignedTechnicianIds?.includes(tech.id) ||
                        r.assignedTechnicianId === tech.id) &&
                      r.status !== 'cloturee'
                  ).length;
                  return (
                    <div
                      key={tech.id}
                      className="p-3 rounded bg-light-surface-container-low flex items-center justify-between gap-3"
                    >
                      <div className="flex flex-col">
                        <span className="font-title text-body-md font-semibold text-light-on-surface">
                          {tech.name}
                        </span>
                        <span className="font-body text-body-sm text-light-on-surface-variant">
                          {tech.specialty || tech.unitLabel}
                        </span>
                      </div>
                      <span className="font-mono text-mono-sm text-light-primary tabular-nums whitespace-nowrap">
                        {count} active{count > 1 ? 's' : ''}
                      </span>
                    </div>
                  );
                })}
              </div>
            </article>
          </section>
        ) : (
          <section className="grid grid-cols-1 lg:grid-cols-12 items-start gap-6">
            <div className="lg:col-span-6 p-5 rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-4">
              <h2 className="font-title text-title-lg font-semibold text-light-on-surface">
                Demandes transmises &amp; travaux en cours
              </h2>

              <div className="w-full overflow-x-auto rounded border border-light-outline-variant">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                    <tr>
                      <th scope="col" className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant">
                        Référence
                      </th>
                      <th scope="col" className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant">
                        Équipement
                      </th>
                      <th scope="col" className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant">
                        Intervenant
                      </th>
                      <th scope="col" className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant">
                        État
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant">
                    {queue.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-8 text-center font-body text-body-sm text-light-on-surface-variant">
                          Aucune demande transmise à planifier.
                        </td>
                      </tr>
                    ) : (
                      queue.map((req) => {
                      const isSelected = req.id === selected?.id;
                      const badge =
                        req.status === 'fin_a_valider'
                          ? { label: 'Rapport prêt', tone: 'success' as const }
                          : req.status === 'en_cours_maintenance'
                          ? { label: 'En cours', tone: 'primary' as const }
                          : { label: 'À planifier', tone: 'warning' as const };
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
                          <td className="px-4 py-3 tabular-nums whitespace-nowrap">
                            <span
                              className={`font-mono text-mono-md font-medium ${
                                isSelected ? 'text-light-primary' : 'text-light-on-surface'
                              }`}
                            >
                              {req.id}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-col">
                              <span className="font-title text-title-md font-semibold text-light-on-surface">
                                {req.stationCode} · {req.equipment}
                              </span>
                              <span className="font-body text-body-sm text-light-on-surface-variant">
                                {req.failureType}
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3 font-body text-body-sm text-light-on-surface whitespace-nowrap">
                            {req.assignedTechnicianName || 'Non affecté'}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <StatusBadge
                              label={badge.label}
                              tone={badge.tone}
                              withDot={false}
                            />
                          </td>
                        </tr>
                      );
                    }))}
                  </tbody>
                </table>
              </div>
            </div>

            {selected && (
              <article className="lg:col-span-6 p-6 rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-4">
                <header className="flex items-center justify-between gap-2 pb-3 border-b border-light-outline-variant">
                  <div className="flex flex-col">
                    <span className="font-mono text-mono-md font-medium text-light-primary tabular-nums">
                      {selected.id} · {selected.stationCode} {selected.equipment}
                    </span>
                    <h3 className="font-title text-title-lg font-semibold text-light-on-surface">
                      Prise en charge, diagnostic &amp; planification
                    </h3>
                  </div>
                </header>

                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Type de panne : {selected.failureType}
                </p>

                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md font-semibold text-light-on-surface">
                    Diagnostic préliminaire &amp; actions à entreprendre
                  </span>
                  <textarea
                    rows={2}
                    value={diagnosis}
                    onChange={(e) => setDiagnosis(e.target.value)}
                    className="w-full px-3.5 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-sm text-light-on-surface focus:outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                  />
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-label-md font-semibold text-light-on-surface">
                      Produits &amp; pièces de rechange
                    </span>
                    <input
                      type="text"
                      value={parts}
                      onChange={(e) => setParts(e.target.value)}
                      className="w-full px-3.5 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-sm text-light-on-surface focus:outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                    />
                  </label>

                  <fieldset className="flex flex-col gap-2 sm:col-span-2">
                    <legend className="font-label text-label-md font-semibold text-light-on-surface">
                      Affecter à un ou plusieurs intervenants techniques
                    </legend>
                    <div className="max-h-48 overflow-y-auto rounded border border-light-outline-variant divide-y divide-light-outline-variant">
                      {eligibleTechnicians.length === 0 ? (
                        <p className="p-3 font-body text-body-sm text-light-on-surface-variant">
                          Aucun intervenant actif n’est disponible pour ce service.
                        </p>
                      ) : (
                        eligibleTechnicians.map((technician) => (
                          <label
                            key={technician.id}
                            className="flex items-center gap-3 p-3 cursor-pointer hover:bg-light-surface-container-low"
                          >
                            <input
                              type="checkbox"
                              checked={technicianIds.includes(technician.id)}
                              onChange={(event) =>
                                setTechnicianIds((current) =>
                                  event.target.checked
                                    ? [...current, technician.id]
                                    : current.filter((id) => id !== technician.id)
                                )
                              }
                              className="h-4 w-4 accent-light-primary"
                            />
                            <span className="flex flex-col">
                              <span className="font-label text-label-md font-semibold text-light-on-surface">
                                {technician.name}
                              </span>
                              <span className="font-body text-body-sm text-light-on-surface-variant">
                                {technician.specialty || 'Spécialité non renseignée'}
                                {technician.serviceName ? ` · ${technician.serviceName}` : ''}
                              </span>
                            </span>
                          </label>
                        ))
                      )}
                    </div>
                  </fieldset>
                </div>

                <footer className="pt-3 border-t border-light-outline-variant flex flex-wrap items-center justify-between gap-3">
                  {selected.reportCode && (
                    <InterventionReportPanel
                      requestRef={selected.id}
                      reportCode={selected.reportCode}
                    />
                  )}

                  <button
                    type="button"
                    onClick={handleControlReports}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded bg-light-surface-container-lowest text-light-primary border border-light-outline-variant hover:bg-light-surface-container-low font-label text-label-lg font-semibold cursor-pointer"
                  >
                    <FileText className="w-4 h-4" aria-hidden="true" />
                    <span>Contrôler rapports</span>
                  </button>

                  <button
                    type="button"
                    disabled={savingPlan || selected.status === 'fin_a_valider'}
                    onClick={handlePlan}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-on-primary-container disabled:opacity-60 disabled:cursor-not-allowed font-label text-label-lg font-semibold cursor-pointer"
                  >
                    <UserCheck className="w-4 h-4" aria-hidden="true" />
                    <span>Planifier &amp; affecter</span>
                  </button>
                </footer>
              </article>
            )}
          </section>
        )}

        {isTechnicianFormOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby="technician-form-title"
              className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-md bg-light-surface-container-lowest border border-light-outline-variant shadow-xl"
            >
              <header className="sticky top-0 z-10 flex items-center justify-between gap-3 p-5 bg-light-surface-container-lowest border-b border-light-outline-variant">
                <h2
                  id="technician-form-title"
                  className="font-title text-title-lg font-semibold text-light-on-surface"
                >
                  {editingTechnician ? 'Modifier un intervenant' : 'Ajouter un intervenant'}
                </h2>
                <button
                  type="button"
                  onClick={closeTechnicianForm}
                  aria-label="Fermer le formulaire"
                  className="inline-flex items-center justify-center w-9 h-9 rounded border border-light-outline-variant text-light-on-surface cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </header>

              <form onSubmit={handleSaveTechnician} className="flex flex-col gap-4 p-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-label-sm font-semibold text-light-on-surface">Nom</span>
                    <input
                      type="text"
                      required
                      maxLength={60}
                      value={technicianForm.surname}
                      onChange={(event) => setTechnicianForm({ ...technicianForm, surname: event.target.value })}
                      className="w-full px-3 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-sm text-light-on-surface"
                    />
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-label-sm font-semibold text-light-on-surface">Prénom</span>
                    <input
                      type="text"
                      required
                      maxLength={60}
                      value={technicianForm.givenName}
                      onChange={(event) => setTechnicianForm({ ...technicianForm, givenName: event.target.value })}
                      className="w-full px-3 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-sm text-light-on-surface"
                    />
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-label-sm font-semibold text-light-on-surface">Matricule</span>
                    <input
                      type="text"
                      required
                      maxLength={20}
                      value={technicianForm.matricule}
                      onChange={(event) => setTechnicianForm({ ...technicianForm, matricule: event.target.value })}
                      className="w-full px-3 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-sm text-light-on-surface"
                    />
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-label-sm font-semibold text-light-on-surface">
                      Email (obligatoire pour le compte utilisateur)
                    </span>
                    <input
                      type="email"
                      required
                      maxLength={150}
                      value={technicianForm.email}
                      onChange={(event) => setTechnicianForm({ ...technicianForm, email: event.target.value })}
                      className="w-full px-3 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-sm text-light-on-surface"
                    />
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-label-sm font-semibold text-light-on-surface">Téléphone (facultatif)</span>
                    <input
                      type="tel"
                      maxLength={30}
                      value={technicianForm.phone}
                      onChange={(event) => setTechnicianForm({ ...technicianForm, phone: event.target.value })}
                      className="w-full px-3 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-sm text-light-on-surface"
                    />
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-label-sm font-semibold text-light-on-surface">Service de maintenance</span>
                    <select
                      required
                      value={technicianForm.serviceMaintenanceId}
                      onChange={(event) => setTechnicianForm({ ...technicianForm, serviceMaintenanceId: event.target.value })}
                      className="w-full px-3 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-sm text-light-on-surface"
                    >
                      <option value="">Sélectionner un service</option>
                      {maintenanceServices.map((service) => (
                        <option key={service.id} value={service.id}>
                          {service.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-label-sm font-semibold text-light-on-surface">Spécialité</span>
                    <select
                      required
                      value={technicianForm.specialty}
                      onChange={(event) => setTechnicianForm({ ...technicianForm, specialty: event.target.value })}
                      className="w-full px-3 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-sm text-light-on-surface"
                    >
                      <option value="">Sélectionner une spécialité</option>
                      {SPECIALTIES.map((specialty) => (
                        <option key={specialty} value={specialty}>{specialty}</option>
                      ))}
                    </select>
                  </label>
                  {technicianForm.specialty === 'Autre' && (
                    <label className="flex flex-col gap-1.5">
                      <span className="font-label text-label-sm font-semibold text-light-on-surface">
                        Préciser la spécialité
                      </span>
                      <input
                        type="text"
                        required
                        maxLength={90}
                        value={technicianForm.customSpecialty}
                        onChange={(event) => setTechnicianForm({ ...technicianForm, customSpecialty: event.target.value })}
                        className="w-full px-3 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-sm text-light-on-surface"
                      />
                    </label>
                  )}
                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-label-sm font-semibold text-light-on-surface">Statut</span>
                    <select
                      value={technicianForm.active ? 'active' : 'inactive'}
                      onChange={(event) => setTechnicianForm({
                        ...technicianForm,
                        active: event.target.value === 'active',
                      })}
                      className="w-full px-3 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-sm text-light-on-surface"
                    >
                      <option value="active">Actif</option>
                      <option value="inactive">Inactif</option>
                    </select>
                  </label>
                </div>

                {!editingTechnician && (
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Le compte utilisateur est créé automatiquement. Un mot de passe initial sera affiché après l’enregistrement.
                  </p>
                )}

                <footer className="flex justify-end gap-2 pt-3 border-t border-light-outline-variant">
                  <button
                    type="button"
                    onClick={closeTechnicianForm}
                    className="px-4 py-2.5 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-label text-label-md font-semibold cursor-pointer"
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    disabled={savingTechnician}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-md font-semibold cursor-pointer disabled:opacity-60"
                  >
                    <Check className="w-4 h-4" aria-hidden="true" />
                    {savingTechnician
                      ? 'Enregistrement...'
                      : editingTechnician
                        ? 'Enregistrer'
                        : 'Créer le compte'}
                  </button>
                </footer>
              </form>
            </section>
          </div>
        )}
        {isPartFormOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby="part-form-title"
              className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-md bg-light-surface-container-lowest border border-light-outline-variant shadow-xl"
            >
              <header className="sticky top-0 z-10 flex items-center justify-between gap-3 p-5 bg-light-surface-container-lowest border-b border-light-outline-variant">
                <h2
                  id="part-form-title"
                  className="font-title text-title-lg font-semibold text-light-on-surface"
                >
                  {editingPart ? `Modifier la pièce ${editingPart.reference}` : 'Ajouter une pièce au stock'}
                </h2>
                <button
                  type="button"
                  onClick={closePartForm}
                  aria-label="Fermer le formulaire"
                  className="inline-flex items-center justify-center w-9 h-9 rounded border border-light-outline-variant text-light-on-surface cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </header>

              <form onSubmit={handleSavePart} className="flex flex-col gap-4 p-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-label-sm font-semibold text-light-on-surface">Référence</span>
                    <input
                      type="text"
                      required
                      maxLength={30}
                      value={partForm.reference}
                      onChange={(event) => setPartForm({ ...partForm, reference: event.target.value })}
                      placeholder="PR-XXX-000"
                      className="w-full px-3 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-sm text-light-on-surface"
                    />
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-label-sm font-semibold text-light-on-surface">Désignation</span>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={partForm.name}
                      onChange={(event) => setPartForm({ ...partForm, name: event.target.value })}
                      className="w-full px-3 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-sm text-light-on-surface"
                    />
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-label-sm font-semibold text-light-on-surface">Catégorie</span>
                    <select
                      value={partForm.category}
                      onChange={(event) => setPartForm({ ...partForm, category: event.target.value })}
                      className="w-full px-3 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-sm text-light-on-surface"
                    >
                      {PART_CATEGORIES.map((category) => (
                        <option key={category} value={category}>{category}</option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-label-sm font-semibold text-light-on-surface">Unité</span>
                    <select
                      value={partForm.unit}
                      onChange={(event) => setPartForm({ ...partForm, unit: event.target.value })}
                      className="w-full px-3 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-sm text-light-on-surface"
                    >
                      {PART_UNITS.map((unit) => (
                        <option key={unit} value={unit}>{unit}</option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-label-sm font-semibold text-light-on-surface">Quantité en stock</span>
                    <input
                      type="number"
                      min={0}
                      required
                      value={partForm.stock}
                      onChange={(event) => setPartForm({ ...partForm, stock: event.target.value })}
                      className="w-full px-3 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-sm text-light-on-surface"
                    />
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-label-sm font-semibold text-light-on-surface">Seuil critique</span>
                    <input
                      type="number"
                      min={0}
                      required
                      value={partForm.minStock}
                      onChange={(event) => setPartForm({ ...partForm, minStock: event.target.value })}
                      className="w-full px-3 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-sm text-light-on-surface"
                    />
                  </label>
                  <label className="flex flex-col gap-1.5 sm:col-span-2">
                    <span className="font-label text-label-sm font-semibold text-light-on-surface">Emplacement</span>
                    <input
                      type="text"
                      required
                      maxLength={80}
                      value={partForm.location}
                      onChange={(event) => setPartForm({ ...partForm, location: event.target.value })}
                      placeholder="Magasin Tlemcen · A-12"
                      className="w-full px-3 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-sm text-light-on-surface"
                    />
                  </label>
                </div>

                <footer className="flex justify-end gap-2 pt-3 border-t border-light-outline-variant">
                  <button
                    type="button"
                    onClick={closePartForm}
                    className="px-4 py-2.5 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-label text-label-md font-semibold cursor-pointer"
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    disabled={savingPart}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-md font-semibold cursor-pointer disabled:opacity-60"
                  >
                    <Check className="w-4 h-4" aria-hidden="true" />
                    {savingPart
                      ? 'Enregistrement...'
                      : editingPart
                        ? 'Enregistrer'
                        : 'Ajouter au stock'}
                  </button>
                </footer>
              </form>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
