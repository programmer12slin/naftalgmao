
import { useEffect, useState } from 'react';
import {
  Cog,
  Shield,
  UserMinus,
  UserPlus,
  Users,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';

import { AppHeader } from '../common/AppHeader';
import { KpiCard } from '../common/KpiCard';
import { InterventionReportPanel } from '../common/InterventionReportPanel';
import { RequestTimeline } from '../common/RequestTimeline';
import { StatusBadge, getRequestStatusDisplay } from '../common/StatusBadge';
import { ToastBanner, ToastMessage } from '../common/ToastBanner';
import { useGmao } from '../../context/GmaoContext';
import { GmaoAsset, GmaoUser } from '../../types/gmao';

const TABS = [
  { id: 'users', label: 'Utilisateurs & rôles' },
  { id: 'tracking', label: 'Suivi des demandes' },
  { id: 'assets', label: 'Gestion des biens' },
  { id: 'reports', label: 'Rapports d’intervention' },
  { id: 'logs', label: 'Données plateforme' },
];

const USER_ROLES = [
  'Demandeur (Tlemcen)',
  'Responsable District',
  'Responsable Centre',
  'Responsable HSE',
  'Département Technique',
  'Service Maintenance',
  'Administrateur',
];

const isIntervenant = (u: GmaoUser) => {
  const role = String(u.role || '').toLowerCase();
  const label = String(u.roleLabel || '').toLowerCase();

  return (
    role === 'intervenant' ||
    role.includes('intervenant') ||
    label.includes('intervenant')
  );
};

const isDemandeur = (role: string) =>
  role.toLowerCase().includes('demandeur');

export function AdminView({ user }: { user: GmaoUser }) {
  const {
    state,
    stations,
    stationError,
    dashboardStats,
    refreshData,
    addUser,
    updateUser,
    deleteUser,
    toggleUserActive,
    addAsset,
    updateAsset,
  } = useGmao();

  const [activeTab, setActiveTab] = useState('users');

  // Création utilisateur
  const [showUserForm, setShowUserForm] = useState(false);
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserRole, setNewUserRole] = useState('Demandeur (Tlemcen)');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserStation, setNewUserStation] = useState('');

  // Modification utilisateur
  const [editingUser, setEditingUser] = useState<GmaoUser | null>(null);
  const [editUserName, setEditUserName] = useState('');
  const [editUserEmail, setEditUserEmail] = useState('');
  const [editUserStation, setEditUserStation] = useState('');

  // Gestion des biens
  const [showAssetForm, setShowAssetForm] = useState(false);
  const [newAssetName, setNewAssetName] = useState('');
  const [newAssetCode, setNewAssetCode] = useState('');
  const [newAssetStation, setNewAssetStation] = useState(
    stations[0]?.code || 'R1320'
  );

  const [editingAsset, setEditingAsset] = useState<GmaoAsset | null>(null);
  const [editAssetName, setEditAssetName] = useState('');
  const [editAssetZone, setEditAssetZone] = useState('');
  const [editAssetStatus, setEditAssetStatus] =
    useState<GmaoAsset['status']>('Opérationnel');

  const [toast, setToast] = useState<ToastMessage | null>(null);

  // Ne pas afficher les intervenants dans l'administration.
  const adminUsers = state.users.filter((u) => !isIntervenant(u));
  const interventionReports = state.requests.filter((request) => request.reportCode);

  const activeUsersCount =
    dashboardStats?.usersActive ?? state.users.filter((u) => u.active).length;

  const disabledUsersCount =
    dashboardStats?.usersInactive ?? state.users.filter((u) => !u.active).length;

  const totalAssetsCount =
    dashboardStats?.totalAssets ?? state.assets.length;

  useEffect(() => {
    if (stations.length === 0) return;

    setNewUserStation((current) =>
      stations.some((station) => station.code === current)
        ? current
        : stations[0].code
    );
  }, [stations]);

  useEffect(() => {
    if (activeTab !== 'tracking') return;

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
  }, [activeTab, refreshData]);

  // ==========================================
  // CRÉATION UTILISATEUR
  // ==========================================

  const resetUserForm = () => {
    setNewUserName('');
    setNewUserEmail('');
    setNewUserPassword('');
    setNewUserRole('Demandeur (Tlemcen)');
    setNewUserStation(stations[0]?.code || '');
  };

  const handleSaveUser = async () => {
    const name = newUserName.trim();
    const email = newUserEmail.trim();

    if (!name || !email || newUserPassword.length < 8) {
      setToast({
        tone: 'error',
        text: 'Renseignez le nom, un email valide et un mot de passe d’au moins 8 caractères.',
      });
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setToast({
        tone: 'error',
        text: 'Veuillez saisir une adresse email valide.',
      });
      return;
    }

    if (isDemandeur(newUserRole) && !newUserStation) {
      setToast({
        tone: 'error',
        text: 'Veuillez sélectionner une station pour ce Demandeur.',
      });
      return;
    }

    try {
      await addUser(
        name,
        email,
        newUserRole,
        newUserPassword,
        isDemandeur(newUserRole) ? newUserStation : undefined
      );

      resetUserForm();
      setShowUserForm(false);

      setToast({
        tone: 'success',
        text: `Compte ${email} créé avec le rôle ${newUserRole}.`,
      });
    } catch (err) {
      setToast({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Erreur lors de la création du compte.',
      });
    }
  };

  // ==========================================
  // MODIFICATION UTILISATEUR
  // ==========================================

  const handleStartEditUser = (u: GmaoUser) => {
    setEditingUser(u);
    setEditUserName(u.name);
    setEditUserEmail(u.email);
    setEditUserStation(u.stationCode || stations[0]?.code || '');
  };

  const handleConfirmEditUser = async () => {
    if (!editingUser) return;

    const name = editUserName.trim();
    const email = editUserEmail.trim();

    if (!name || !email) {
      setToast({
        tone: 'error',
        text: 'Le nom et l’adresse email sont obligatoires.',
      });
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setToast({
        tone: 'error',
        text: 'Veuillez saisir une adresse email valide.',
      });
      return;
    }

    if (isDemandeur(editingUser.roleLabel) && !editUserStation) {
      setToast({
        tone: 'error',
        text: 'Veuillez sélectionner une station.',
      });
      return;
    }

    try {
      await updateUser(editingUser.id, {
        name,
        email,
        ...(isDemandeur(editingUser.roleLabel)
          ? { stationCode: editUserStation }
          : {}),
      });

      setToast({
        tone: 'success',
        text: `Le compte ${email} a été modifié avec succès.`,
      });

      setEditingUser(null);
    } catch (err) {
      setToast({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Erreur lors de la modification du compte.',
      });
    }
  };

  // ==========================================
  // SUPPRESSION UTILISATEUR
  // ==========================================

  const handleDeleteUser = async (u: GmaoUser) => {
    if (isIntervenant(u)) {
      setToast({
        tone: 'error',
        text: 'La gestion des Intervenants Techniques est réservée au Service Maintenance.',
      });
      return;
    }

    const confirmed = window.confirm(
      `Voulez-vous vraiment supprimer le compte de ${u.name} ?`
    );

    if (!confirmed) return;

    try {
      await deleteUser(u.id);

      setToast({
        tone: 'success',
        text: `Le compte ${u.name} a été supprimé.`,
      });

      if (editingUser?.id === u.id) {
        setEditingUser(null);
      }
    } catch (err) {
      setToast({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Erreur lors de la suppression du compte.',
      });
    }
  };

  // ==========================================
  // ACTIVATION / DÉSACTIVATION
  // ==========================================

  const handleToggleUser = async (u: GmaoUser) => {
    if (isIntervenant(u)) {
      setToast({
        tone: 'error',
        text: 'La gestion des Intervenants Techniques est réservée au Service Maintenance.',
      });
      return;
    }

    try {
      await toggleUserActive(u.id);

      setToast({
        tone: 'success',
        text: `Compte ${u.name} ${
          u.active ? 'désactivé' : 'réactivé'
        } avec succès.`,
      });
    } catch (err) {
      setToast({
        tone: 'error',
        text:
          err instanceof Error ? err.message : 'Action refusée.',
      });
    }
  };

  // ==========================================
  // AJOUT BIEN
  // ==========================================

  const handleSaveAsset = async () => {
    const name = newAssetName.trim();

    if (!name) {
      setToast({
        tone: 'error',
        text: "Veuillez saisir le nom de l'équipement.",
      });
      return;
    }

    const st = stations.find((s) => s.code === newAssetStation) || stations[0];

    if (!st) return;

    try {
      await addAsset(
        name,
        newAssetCode.trim() || `EQ-${st.code}-NEW`,
        'Équipement',
        st.code
      );

      setNewAssetName('');
      setNewAssetCode('');
      setShowAssetForm(false);

      setToast({
        tone: 'success',
        text: `Équipement « ${name} » ajouté au parc ${st.code} (${st.name}).`,
      });
    } catch (err) {
      setToast({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : "Erreur lors de l'ajout de l'équipement.",
      });
    }
  };

  // ==========================================
  // MODIFICATION BIEN
  // ==========================================

  const handleStartEditAsset = (asset: GmaoAsset) => {
    setEditingAsset(asset);
    setEditAssetName(asset.name);
    setEditAssetZone(asset.zone);
    setEditAssetStatus(asset.status);
  };

  const handleConfirmEditAsset = async () => {
    if (!editingAsset) return;

    try {
      await updateAsset(editingAsset.id, {
        name: editAssetName.trim() || editingAsset.name,
        zone: editAssetZone.trim() || editingAsset.zone,
        status: editAssetStatus,
      });

      setToast({
        tone: 'success',
        text: `Bien ${editingAsset.code} mis à jour.`,
      });

      setEditingAsset(null);
    } catch (err) {
      setToast({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Erreur lors de la mise à jour du bien.',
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

        {/* EN-TÊTE */}
        <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h1 className="font-display text-headline-lg font-bold text-light-on-surface">
              Administration — Comptes, rôles &amp; patrimoine biens
            </h1>

            <p className="font-body text-body-md text-light-on-surface-variant">
              Gérez les utilisateurs, les permissions, le parc des biens et les journaux de la plateforme.
            </p>
          </div>

          {activeTab === 'users' && (
            <button
              type="button"
              onClick={() => {
                setShowUserForm((prev) => !prev);
                setActiveTab('users');
              }}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-on-primary-container shrink-0 cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              <span className="font-label text-label-lg font-semibold">
                Ajouter un utilisateur
              </span>
            </button>
          )}
        </section>

        {/* STATISTIQUES */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 items-stretch gap-4">
          <KpiCard
            label="Utilisateurs actifs"
            value={activeUsersCount}
            icon={<Users className="w-5 h-5 text-light-primary" />}
          />

          <KpiCard
            label="Rôles configurés"
            value={8}
            icon={<Shield className="w-5 h-5 text-light-primary" />}
          />

          <KpiCard
            label="Biens enregistrés"
            value={totalAssetsCount}
            icon={<Cog className="w-5 h-5 text-success" />}
          />

          <KpiCard
            label="Comptes désactivés"
            value={disabledUsersCount}
            icon={<UserMinus className="w-5 h-5 text-light-on-surface-variant" />}
          />
        </section>

        <ToastBanner toast={toast} onClose={() => setToast(null)} />

        {/* ===================================== */}
        {/* JOURNAL D'AUDIT */}
        {/* ===================================== */}

        {activeTab === 'tracking' ? (
          <section className="p-5 rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-4">
            <header>
              <h2 className="font-title text-title-lg font-semibold text-light-on-surface">
                Suivi global des demandes
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Les étapes et leurs horodatages proviennent des statuts et de l’historique enregistrés dans MySQL.
              </p>
            </header>

            {state.requests.length === 0 ? (
              <p className="py-8 text-center font-body text-body-sm text-light-on-surface-variant">
                Aucune demande enregistrée.
              </p>
            ) : (
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                {state.requests.map((request) => {
                  const status = getRequestStatusDisplay(request.status);

                  return (
                    <article
                      key={request.id}
                      className="p-5 rounded-md border border-light-outline-variant flex flex-col gap-4"
                    >
                      <header className="flex items-start justify-between gap-3">
                        <div className="flex flex-col gap-1">
                          <span className="font-mono text-mono-sm text-light-primary">
                            {request.id}
                          </span>
                          <h3 className="font-title text-title-md font-semibold text-light-on-surface">
                            {request.stationCode} · {request.equipment}
                          </h3>
                          <span className="font-body text-body-sm text-light-on-surface-variant">
                            {request.stationName} · Demandeur : {request.demandeurName}
                          </span>
                        </div>
                        <StatusBadge label={status.label} tone={status.tone} />
                      </header>

                      <RequestTimeline timeline={request.timeline} />
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        ) : activeTab === 'logs' ? (
          <section className="p-5 rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-title text-title-lg font-semibold text-light-on-surface">
                Journal d&apos;audit &amp; activité plateforme
              </h2>

              <span className="font-mono text-mono-sm text-light-on-surface-variant">
                {state.logs.length} événements récents
              </span>
            </div>

            <div className="w-full overflow-x-auto rounded border border-light-outline-variant">
              <table className="w-full text-left border-collapse">
                <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <tr>
                    <th className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant">
                      Horodatage
                    </th>
                    <th className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant">
                      Acteur
                    </th>
                    <th className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant">
                      Action
                    </th>
                    <th className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant">
                      Cible &amp; détail
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-light-outline-variant">
                  {state.logs.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-8 text-center text-light-on-surface-variant">
                        Aucun événement enregistré pour le moment.
                      </td>
                    </tr>
                  ) : (
                    state.logs.map((log) => (
                      <tr key={log.id} className="hover:bg-light-surface-container-low">
                        <td className="px-4 py-3 font-mono text-mono-sm text-light-on-surface-variant whitespace-nowrap">
                          {log.timestamp}
                        </td>

                        <td className="px-4 py-3">
                          <div className="flex flex-col">
                            <span className="font-title text-body-md font-semibold text-light-on-surface">
                              {log.actor}
                            </span>
                            <span className="font-body text-body-sm text-light-on-surface-variant">
                              {log.roleLabel}
                            </span>
                          </div>
                        </td>

                        <td className="px-4 py-3 font-label text-label-sm font-semibold text-light-primary">
                          {log.action}
                        </td>

                        <td className="px-4 py-3">
                          <span className="font-mono text-mono-sm text-light-on-surface mr-2">
                            {log.target}
                          </span>
                          <span className="font-body text-body-sm text-light-on-surface-variant">
                            {log.details}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

        ) : activeTab === 'reports' ? (
          <section className="p-5 rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-4">
            <div>
              <h2 className="font-title text-title-lg font-semibold text-light-on-surface">
                Rapports d’intervention
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Les détails complets sont chargés depuis l’API après vérification des permissions.
              </p>
            </div>
            <div className="w-full overflow-x-auto rounded border border-light-outline-variant">
              <table className="w-full text-left border-collapse">
                <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <tr>
                    <th className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant">Rapport</th>
                    <th className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant">Demande</th>
                    <th className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant">Station</th>
                    <th className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant">Panne</th>
                    <th className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant">Statut</th>
                    <th className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant">Détails</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {interventionReports.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center font-body text-body-sm text-light-on-surface-variant">
                        Aucun rapport d’intervention enregistré.
                      </td>
                    </tr>
                  ) : (
                    interventionReports.map((request) => (
                      <tr key={request.id} className="hover:bg-light-surface-container-low">
                        <td className="px-4 py-3 font-mono text-mono-sm text-light-primary whitespace-nowrap">
                          {request.reportCode}
                        </td>
                        <td className="px-4 py-3 font-mono text-mono-sm text-light-on-surface whitespace-nowrap">
                          {request.id}
                        </td>
                        <td className="px-4 py-3 font-body text-body-sm text-light-on-surface">
                          {request.stationCode} - {request.stationName}
                        </td>
                        <td className="px-4 py-3 font-body text-body-sm text-light-on-surface">
                          {request.failureType}
                        </td>
                        <td className="px-4 py-3 font-body text-body-sm text-light-on-surface">
                          {request.status}
                        </td>
                        <td className="px-4 py-3">
                          <InterventionReportPanel
                            requestRef={request.id}
                            reportCode={request.reportCode}
                          />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

        ) : activeTab === 'assets' ? (

          /* ===================================== */
          /* GESTION DES BIENS */
          /* ===================================== */

          <section className="p-5 rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-title text-title-lg font-semibold text-light-on-surface">
                  Référentiel complet du parc des biens
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Équipements critiques et utilités suivis dans Naftal GMAO.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowAssetForm((prev) => !prev)}
                className="px-3.5 py-2 rounded bg-light-primary-container text-light-on-primary-container font-label text-label-sm font-semibold cursor-pointer"
              >
                + Nouveau bien
              </button>
            </div>

            {showAssetForm && (
              <div className="p-4 rounded bg-light-surface-container-low border border-light-outline-variant grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                <select
                  value={newAssetStation}
                  onChange={(e) => setNewAssetStation(e.target.value)}
                  className="px-3 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-sm text-light-on-surface"
                >
                  {stations.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.code} — {s.name}
                    </option>
                  ))}
                </select>

                <input
                  type="text"
                  value={newAssetName}
                  onChange={(e) => setNewAssetName(e.target.value)}
                  placeholder="Nom de l'équipement"
                  className="px-3 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-sm text-light-on-surface"
                />

                <input
                  type="text"
                  value={newAssetCode}
                  onChange={(e) => setNewAssetCode(e.target.value)}
                  placeholder="Code de l'équipement"
                  className="px-3 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-sm text-light-on-surface"
                />

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAssetForm(false)}
                    className="px-3 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface cursor-pointer"
                  >
                    Annuler
                  </button>

                  <button
                    type="button"
                    onClick={handleSaveAsset}
                    className="px-3.5 py-2 rounded bg-light-primary text-light-on-primary cursor-pointer"
                  >
                    Ajouter
                  </button>
                </div>
              </div>
            )}

            <div className="w-full overflow-x-auto rounded border border-light-outline-variant">
              <table className="w-full text-left border-collapse">
                <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <tr>
                    <th className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant">Code</th>
                    <th className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant">Équipement</th>
                    <th className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant">Zone &amp; catégorie</th>
                    <th className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant">État</th>
                    <th className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant">Action</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-light-outline-variant">
                  {state.assets.map((asset) => {
                    const tone =
                      asset.status === 'Opérationnel'
                        ? 'success'
                        : asset.status === 'En maintenance'
                          ? 'primary'
                          : 'error';

                    return (
                      <tr key={asset.id} className="hover:bg-light-surface-container-low">
                        <td className="px-4 py-3 font-mono text-mono-sm text-light-primary whitespace-nowrap">
                          {asset.code}
                        </td>

                        <td className="px-4 py-3 font-title text-title-md font-semibold text-light-on-surface">
                          {asset.name}
                        </td>

                        <td className="px-4 py-3 font-body text-body-sm text-light-on-surface-variant">
                          {asset.zone} · {asset.category}
                        </td>

                        <td className="px-4 py-3 whitespace-nowrap">
                          <StatusBadge label={asset.status} tone={tone} />
                        </td>

                        <td className="px-4 py-3 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleStartEditAsset(asset)}
                            className="font-label text-label-sm font-semibold text-light-primary hover:underline cursor-pointer"
                          >
                            Éditer
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

        ) : (

          /* ===================================== */
          /* GESTION DES UTILISATEURS */
          /* ===================================== */

          <section className="grid grid-cols-1 lg:grid-cols-12 items-start gap-6">

            <div className="lg:col-span-7 p-5 rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-4">

              <div className="flex items-center justify-between gap-3">
                <h2 className="font-title text-title-lg font-semibold text-light-on-surface">
                  Comptes utilisateurs
                </h2>

                <span className="font-mono text-mono-sm text-light-on-surface-variant">
                  {adminUsers.length} comptes
                </span>
              </div>

              {/* FORMULAIRE AJOUT */}
              {showUserForm && (
                <div className="p-4 rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-3">

                  <div className="flex items-center justify-between">
                    <h3 className="font-title text-title-md font-semibold text-light-on-surface">
                      Nouveau compte utilisateur
                    </h3>

                    <button
                      type="button"
                      onClick={() => setShowUserForm(false)}
                      className="text-light-on-surface-variant cursor-pointer"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      value={newUserName}
                      onChange={(e) => setNewUserName(e.target.value)}
                      placeholder="Nom complet"
                      className="px-3 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-sm text-light-on-surface"
                    />

                    <input
                      type="email"
                      value={newUserEmail}
                      onChange={(e) => setNewUserEmail(e.target.value)}
                      placeholder="email@naftal.dz"
                      className="px-3 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-sm text-light-on-surface"
                    />

                    <select
                      value={newUserRole}
                      onChange={(e) => setNewUserRole(e.target.value)}
                      className="px-3 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-sm text-light-on-surface"
                    >
                      {USER_ROLES.map((role) => (
                        <option key={role} value={role}>
                          {role}
                        </option>
                      ))}
                    </select>

                    <input
                      type="password"
                      value={newUserPassword}
                      onChange={(e) => setNewUserPassword(e.target.value)}
                      placeholder="Mot de passe initial (min. 8 car.)"
                      autoComplete="new-password"
                      className="px-3 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-sm text-light-on-surface"
                    />
                  </div>

                  {/* Station obligatoire pour Demandeur */}
                  {isDemandeur(newUserRole) && (
                    <div className="flex flex-col gap-1">
                      <label className="font-label text-label-sm font-semibold text-light-on-surface">
                        Station du Demandeur *
                      </label>

                      <select
                        value={newUserStation}
                        onChange={(e) => setNewUserStation(e.target.value)}
                        disabled={stations.length === 0}
                        className="w-full px-3 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-sm text-light-on-surface"
                      >
                        <option value="">
                          {stations.length > 0
                            ? 'Sélectionner une station'
                            : stationError
                              ? 'Stations indisponibles'
                              : 'Chargement des stations...'}
                        </option>

                        {stations.map((s) => (
                          <option key={s.code} value={s.code}>
                            {s.code} — {s.name}
                          </option>
                        ))}
                      </select>

                      {stationError && (
                        <div
                          role="alert"
                          className="flex items-center justify-between gap-2 text-light-error"
                        >
                          <span className="font-body text-body-xs">
                            {stationError}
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

                      <p className="font-body text-body-xs text-light-on-surface-variant">
                        La station est attribuée par l'Administrateur.
                      </p>
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        resetUserForm();
                        setShowUserForm(false);
                      }}
                      className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-label text-label-sm font-semibold cursor-pointer"
                    >
                      Annuler
                    </button>

                    <button
                      type="button"
                      onClick={handleSaveUser}
                      className="px-3.5 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-sm font-semibold cursor-pointer"
                    >
                      Enregistrer
                    </button>
                  </div>
                </div>
              )}

              {/* FORMULAIRE MODIFICATION */}
              {editingUser && (
                <div className="p-4 rounded bg-light-surface-container-low border border-light-primary flex flex-col gap-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-title text-title-md font-semibold text-light-on-surface">
                      Modifier le compte
                    </h3>

                    <button
                      type="button"
                      onClick={() => setEditingUser(null)}
                      className="text-light-on-surface-variant cursor-pointer"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  <input
                    type="text"
                    value={editUserName}
                    onChange={(e) => setEditUserName(e.target.value)}
                    placeholder="Nom complet"
                    className="px-3 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-sm text-light-on-surface"
                  />

                  <input
                    type="email"
                    value={editUserEmail}
                    onChange={(e) => setEditUserEmail(e.target.value)}
                    placeholder="Adresse email"
                    className="px-3 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-sm text-light-on-surface"
                  />

                  {isDemandeur(editingUser.roleLabel) && (
                    <div className="flex flex-col gap-1">
                      <label className="font-label text-label-sm font-semibold text-light-on-surface">
                        Station du Demandeur
                      </label>

                      <select
                        value={editUserStation}
                        onChange={(e) => setEditUserStation(e.target.value)}
                        className="px-3 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-sm text-light-on-surface"
                      >
                        {stations.map((s) => (
                          <option key={s.code} value={s.code}>
                            {s.code} — {s.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingUser(null)}
                      className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-label text-label-sm font-semibold cursor-pointer"
                    >
                      Annuler
                    </button>

                    <button
                      type="button"
                      onClick={handleConfirmEditUser}
                      className="px-3.5 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-sm font-semibold cursor-pointer"
                    >
                      Enregistrer les modifications
                    </button>
                  </div>
                </div>
              )}

              {/* TABLE UTILISATEURS */}
              <div className="w-full overflow-x-auto rounded border border-light-outline-variant">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                    <tr>
                      <th className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant">
                        Utilisateur
                      </th>

                      <th className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant">
                        Rôle métier
                      </th>

                      <th className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant">
                        État
                      </th>

                      <th className="px-4 py-3 font-label text-label-md font-semibold text-light-on-surface-variant">
                        Actions
                      </th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-light-outline-variant">
                    {adminUsers.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-8 text-center text-light-on-surface-variant">
                          Aucun utilisateur enregistré.
                        </td>
                      </tr>
                    ) : (
                      adminUsers.map((u) => (
                        <tr key={u.id} className="hover:bg-light-surface-container-low">
                          <td className="px-4 py-3">
                            <div className="flex flex-col">
                              <span className="font-title text-title-md font-semibold text-light-on-surface">
                                {u.name}
                              </span>

                              <span className="font-mono text-mono-sm text-light-on-surface-variant">
                                {u.email}
                              </span>

                              {isDemandeur(u.roleLabel) && u.stationCode && (
                                <span className="font-body text-body-xs text-light-on-surface-variant">
                                  Station : {u.stationCode}
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="px-4 py-3 font-body text-body-sm text-light-on-surface whitespace-nowrap">
                            {u.roleLabel}
                          </td>

                          <td className="px-4 py-3 whitespace-nowrap">
                            <StatusBadge
                              label={u.active ? 'Actif' : 'Désactivé'}
                              tone={u.active ? 'success' : 'error'}
                              withDot={false}
                            />
                          </td>

                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              <button
                                type="button"
                                title="Modifier"
                                onClick={() => handleStartEditUser(u)}
                                className="text-light-primary hover:opacity-70 cursor-pointer"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>

                              <button
                                type="button"
                                title={u.active ? 'Désactiver' : 'Réactiver'}
                                onClick={() => handleToggleUser(u)}
                                className="font-label text-label-sm font-semibold text-light-primary hover:underline cursor-pointer"
                              >
                                {u.active ? 'Désactiver' : 'Réactiver'}
                              </button>

                              <button
                                type="button"
                                title="Supprimer"
                                onClick={() => handleDeleteUser(u)}
                                className="text-red-600 hover:opacity-70 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <p className="font-body text-body-xs text-light-on-surface-variant">
                La création, la modification et la suppression des comptes Intervenant Technique sont réservées au Service Maintenance.
              </p>
            </div>

            {/* ===================================== */}
            {/* PARC DES BIENS */}
            {/* ===================================== */}

            <article className="lg:col-span-5 p-6 rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-5">
              <header className="flex items-center justify-between gap-2 pb-4 border-b border-light-outline-variant">
                <div className="flex flex-col gap-0.5">
                  <h3 className="font-title text-title-lg font-semibold text-light-on-surface">
                    Parc des biens — District Tlemcen
                  </h3>

                  <span className="font-body text-body-sm text-light-on-surface-variant">
                    Ajouter, modifier ou consulter les équipements
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setShowAssetForm((prev) => !prev)}
                  className="px-3 py-1.5 rounded bg-light-primary-container text-light-on-primary-container font-label text-label-sm font-semibold whitespace-nowrap cursor-pointer"
                >
                  + Nouveau bien
                </button>
              </header>

              {showAssetForm && (
                <div className="p-3.5 rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-2.5">
                  <select
                    value={newAssetStation}
                    onChange={(e) => setNewAssetStation(e.target.value)}
                    className="px-3 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-sm text-light-on-surface"
                  >
                    {stations.map((s) => (
                      <option key={s.code} value={s.code}>
                        {s.code} — {s.name}
                      </option>
                    ))}
                  </select>

                  <input
                    type="text"
                    value={newAssetName}
                    onChange={(e) => setNewAssetName(e.target.value)}
                    placeholder="Nom de l'équipement"
                    className="px-3 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-sm text-light-on-surface"
                  />

                  <input
                    type="text"
                    value={newAssetCode}
                    onChange={(e) => setNewAssetCode(e.target.value)}
                    placeholder="Code de l'équipement"
                    className="px-3 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-sm text-light-on-surface"
                  />

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowAssetForm(false)}
                      className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-label text-label-sm font-semibold cursor-pointer"
                    >
                      Annuler
                    </button>

                    <button
                      type="button"
                      onClick={handleSaveAsset}
                      className="px-3.5 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-sm font-semibold cursor-pointer"
                    >
                      Ajouter
                    </button>
                  </div>
                </div>
              )}

              {editingAsset && (
                <div className="p-3.5 rounded bg-light-surface-container border border-light-primary flex flex-col gap-2.5">
                  <span className="font-label text-label-sm font-semibold text-light-primary">
                    Modifier {editingAsset.code}
                  </span>

                  <input
                    type="text"
                    value={editAssetName}
                    onChange={(e) => setEditAssetName(e.target.value)}
                    className="px-3 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-sm text-light-on-surface"
                  />

                  <input
                    type="text"
                    value={editAssetZone}
                    onChange={(e) => setEditAssetZone(e.target.value)}
                    className="px-3 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-sm text-light-on-surface"
                  />

                  <select
                    value={editAssetStatus}
                    onChange={(e) =>
                      setEditAssetStatus(e.target.value as GmaoAsset['status'])
                    }
                    className="px-3 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-sm text-light-on-surface"
                  >
                    <option value="Opérationnel">Opérationnel</option>
                    <option value="En maintenance">En maintenance</option>
                    <option value="À l’arrêt">À l’arrêt</option>
                  </select>

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingAsset(null)}
                      className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-label text-label-sm font-semibold cursor-pointer"
                    >
                      Annuler
                    </button>

                    <button
                      type="button"
                      onClick={handleConfirmEditAsset}
                      className="px-3.5 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-sm font-semibold cursor-pointer"
                    >
                      Enregistrer
                    </button>
                  </div>
                </div>
              )}

              <ul className="flex flex-col gap-2.5">
                {state.assets.map((asset) => (
                  <li
                    key={asset.id}
                    className="p-3 rounded bg-light-surface-container-low flex items-center justify-between gap-3"
                  >
                    <div className="flex flex-col min-w-0">
                      <span className="font-title text-title-md font-semibold text-light-on-surface truncate">
                        {asset.name}
                      </span>

                      <span className="font-mono text-mono-sm text-light-on-surface-variant truncate">
                        {asset.code} · {asset.zone}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleStartEditAsset(asset)}
                      className="font-label text-label-sm font-semibold text-light-primary hover:underline shrink-0 cursor-pointer"
                    >
                      Éditer
                    </button>
                  </li>
                ))}
              </ul>
            </article>
          </section>
        )}
      </main>
    </div>
  );
}
