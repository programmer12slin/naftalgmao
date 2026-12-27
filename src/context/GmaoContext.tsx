
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  ReactNode,
} from 'react';

import {
  DashboardStats,
  FailureType,
  GmaoAsset,
  GmaoState,
  GmaoUser,
  MaintenanceRequest,
  MaintenanceService,
  RequestHistoryEntry,
  SparePart,
  Station,
  UrgencyLevel,
  RoleId,
} from '../types/gmao';

import {
  ApiError,
  gmaoApi,
  setAuthToken,
} from '../services/api';

// ======================================================
// TYPES
// ======================================================

interface UserUpdates {
  name?: string;
  matricule?: string;
  email?: string;
  stationCode?: string;
  specialty?: string;
  serviceMaintenanceId?: number;
  phone?: string;
  active?: boolean;
  password?: string;
}

interface GmaoContextValue {
  state: GmaoState;
  stations: Station[];
  maintenanceServices: MaintenanceService[];
  failureTypes: FailureType[];
  failureTypeError: string | null;
  dashboardStats: DashboardStats | null;
  currentUser: GmaoUser | null;
  apiReady: boolean;
  needsSetup: boolean;
  loading: boolean;
  backendError: string | null;
  stationError: string | null;

  recheckBackend: () => Promise<void>;
  refreshData: () => Promise<void>;
  fetchRequestHistory: (requestId: string) => Promise<RequestHistoryEntry[]>;

  setupFirstAdmin: (input: {
    name: string;
    email: string;
    matricule: string;
    password: string;
  }) => Promise<GmaoUser>;

  login: (
    identifier: string,
    password: string,
    remember: boolean
  ) => Promise<GmaoUser>;

  logout: () => Promise<void>;

  createRequest: (input: {
    stationId?: number | null;
    stationCode?: string;
    failureType: string;
    failureTypeId?: number;
    panneAutre?: string;
    urgency: UrgencyLevel;
    description: string;
    safetyShutdown: boolean;
  }) => Promise<MaintenanceRequest>;

  validateRequestDistrict: (id: string) => Promise<void>;
  refuseRequestDistrict: (id: string, reason: string) => Promise<void>;

  transmitRequestTech: (id: string, service: string) => Promise<void>;
  rejectRequestTech: (id: string, reason: string) => Promise<void>;

  planAndAssignMaintenance: (
    id: string,
    diagnosis: string,
    parts: string,
    technicianIds: string[]
  ) => Promise<void>;

  saveInterventionProgress: (
    requestId: string,
    progressLabel: string,
    startDate: string,
    endDate: string,
    workDone: string
  ) => Promise<void>;

  submitInterventionReport: (
    requestId: string,
    startDate: string,
    endDate: string,
    workDone: string
  ) => Promise<void>;

  closeInterventionCentre: (requestId: string) => Promise<void>;

  togglePermitChecklist: (permitId: string, itemId: string) => Promise<void>;

  decidePermitHse: (
    permitId: string,
    decision: 'valide' | 'refuse',
    observations: string
  ) => Promise<void>;

  addUser: (
    name: string,
    email: string,
    roleLabel: string,
    password: string,
    stationCode?: string,
    specialty?: string,
    serviceMaintenanceId?: number,
    phone?: string,
    active?: boolean,
    matricule?: string
  ) => Promise<void>;

  updateUser: (userId: string, updates: UserUpdates) => Promise<void>;
  deleteUser: (userId: string) => Promise<void>;
  toggleUserActive: (userId: string) => Promise<void>;

  addAsset: (
    name: string,
    codeAndZone: string,
    category?: string,
    stationCode?: string
  ) => Promise<void>;

  updateAsset: (
    assetId: string,
    updates: Partial<Pick<GmaoAsset, 'name' | 'zone' | 'status'>>
  ) => Promise<void>;

  addSparePart: (
    payload: Partial<SparePart>
  ) => Promise<void>;

  updateSparePart: (
    partId: string,
    updates: Partial<SparePart>
  ) => Promise<void>;

  deleteSparePart: (partId: string) => Promise<void>;
}

// ======================================================
// INITIAL STATE
// ======================================================

const EMPTY_STATE: GmaoState = {
  users: [],
  assets: [],
  spareParts: [],
  requests: [],
  permits: [],
  logs: [],
  nextDiNumber: 1,
  nextIntNumber: 1,
  nextPermitNumber: 1,
};

const GmaoContext = createContext<GmaoContextValue | null>(null);

// ======================================================
// ROLE MANAGEMENT
// ======================================================

function getRoleCode(roleLabel: string): RoleId {
  const value = roleLabel.toLowerCase().trim();

  if (value.includes('intervenant')) return 'intervenant';
  if (value.includes('maintenance')) return 'maintenance';
  if (value.includes('administrateur')) return 'admin';
  if (value.includes('district')) return 'district';
  if (value.includes('centre')) return 'centre';
  if (value.includes('hse')) return 'hse';

  if (
    value.includes('département') ||
    value.includes('departement')
  ) {
    return 'departement_tech';
  }

  if (value.includes('demandeur')) return 'demandeur';

  throw new Error('Rôle utilisateur invalide.');
}

// ======================================================
// USER PERMISSIONS
// ======================================================

function checkUserManagementPermission(
  actorRole: RoleId | undefined,
  targetRole?: RoleId
): void {
  if (actorRole !== 'admin' && actorRole !== 'maintenance') {
    throw new Error(
      'Vous n’avez pas la permission de gérer les utilisateurs.'
    );
  }

  if (actorRole === 'admin' && targetRole === 'intervenant') {
    throw new Error(
      'L’Administrateur ne peut pas gérer les Intervenants Techniques.'
    );
  }

  if (
    actorRole === 'maintenance' &&
    targetRole !== 'intervenant'
  ) {
    throw new Error(
      'Le Service Maintenance peut uniquement gérer les Intervenants Techniques.'
    );
  }
}

// ======================================================
// PROVIDER
// ======================================================

export function GmaoProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [state, setState] = useState<GmaoState>(EMPTY_STATE);

  const [stations, setStations] = useState<Station[]>([]);
  const [maintenanceServices, setMaintenanceServices] = useState<MaintenanceService[]>([]);
  const [failureTypes, setFailureTypes] = useState<FailureType[]>([]);
  const [failureTypeError, setFailureTypeError] = useState<string | null>(null);

  const [dashboardStats, setDashboardStats] =
    useState<DashboardStats | null>(null);

  const [currentUser, setCurrentUser] = useState<GmaoUser | null>(null);

  const [apiReady, setApiReady] = useState(false);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [loading, setLoading] = useState(false);
  const [backendError, setBackendError] = useState<string | null>(null);
  const [stationError, setStationError] = useState<string | null>(null);

  // ====================================================
  // VERIFY BACKEND AND SESSION
  // ====================================================

  const recheckBackend = useCallback(async () => {
    setBackendError(null);

    try {
      const status = await gmaoApi.checkAuthStatus();

      if (!status.databaseConnected) {
        throw new Error('Connexion à la base de données MySQL indisponible.');
      }

      setApiReady(true);
      setNeedsSetup(status.needsSetup);

      if (status.authenticated && status.user) {
        setCurrentUser(status.user);
      } else {
        setCurrentUser(null);
        setAuthToken(null);
      }
    } catch (err) {
      setApiReady(false);

      setBackendError(
        err instanceof Error
          ? err.message
          : 'Backend PHP/MySQL inaccessible.'
      );
    }
  }, []);

  // ====================================================
  // REFRESH ALL DATA
  // ====================================================

  const refreshData = useCallback(async () => {
    if (!currentUser) return;

    setLoading(true);

    try {
      const usersRequest =
        currentUser.role === 'admin' || currentUser.role === 'maintenance'
          ? gmaoApi.fetchUsers()
          : Promise.resolve({ success: true as const, users: [] as GmaoUser[] });
      const permitsRequest =
        currentUser.role === 'admin' || currentUser.role === 'hse'
          ? gmaoApi.fetchPermits()
          : Promise.resolve({ success: true as const, permits: [] });
      const [stationsResult, failureTypesResult, dataResult] =
        await Promise.allSettled([
        gmaoApi.fetchStations(),
        gmaoApi.fetchFailureTypes(),
        Promise.all([
          usersRequest,
          gmaoApi.fetchAssets(),
          gmaoApi.fetchRequests(),
          permitsRequest,
          gmaoApi.fetchSpareParts(),
          gmaoApi.fetchLogs(40),
          gmaoApi.fetchDashboardStats(),
        ]),
        ]);

      if (stationsResult.status === 'fulfilled') {
        const loadedStations = stationsResult.value.stations.map(
          (station) => ({
            id: station.id,
            code: station.code,
            name: station.name,
            district: station.district,
          })
        );

        setStations(loadedStations);
        setMaintenanceServices(
          stationsResult.value.services.map((service) => ({
            id: service.id,
            name: service.nom,
            description: service.description,
          }))
        );
        setStationError(
          loadedStations.length === 0
            ? 'Aucune station n’a été retournée par MySQL.'
            : null
        );
      } else {
        setStations([]);
        setMaintenanceServices([]);
        setStationError(
          stationsResult.reason instanceof Error
            ? stationsResult.reason.message
            : 'Erreur lors du chargement des stations depuis MySQL.'
        );

        if (
          stationsResult.reason instanceof ApiError &&
          stationsResult.reason.status === 401
        ) {
          throw stationsResult.reason;
        }
      }

      if (failureTypesResult.status === 'fulfilled') {
        setFailureTypes(failureTypesResult.value.failureTypes);
        setFailureTypeError(
          failureTypesResult.value.failureTypes.length === 0
            ? 'Aucun type de panne actif n’a été retourné par MySQL.'
            : null
        );
      } else {
        setFailureTypes([]);
        setFailureTypeError(
          failureTypesResult.reason instanceof Error
            ? failureTypesResult.reason.message
            : 'Erreur lors du chargement des types de panne depuis MySQL.'
        );

        if (
          failureTypesResult.reason instanceof ApiError &&
          failureTypesResult.reason.status === 401
        ) {
          throw failureTypesResult.reason;
        }
      }

      if (dataResult.status === 'rejected') {
        throw dataResult.reason;
      }

      const [
        usersRes,
        assetsRes,
        requestsRes,
        permitsRes,
        partsRes,
        logsRes,
        statsRes,
      ] = dataResult.value;

      setState({
        users: usersRes.users,
        assets: assetsRes.assets,
        spareParts: partsRes.spareParts,
        requests: requestsRes.requests,
        permits: permitsRes.permits,
        logs: logsRes.logs,
        nextDiNumber: requestsRes.requests.length + 1,
        nextIntNumber:
          requestsRes.requests.filter((r) => r.interventionId).length + 1,
        nextPermitNumber: permitsRes.permits.length + 1,
      });

      setDashboardStats(statsRes.stats);

      setBackendError(null);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setAuthToken(null);
        setCurrentUser(null);
        setState(EMPTY_STATE);
        setStations([]);
        setMaintenanceServices([]);
        setStationError(null);
        setFailureTypes([]);
        setFailureTypeError(null);
        setDashboardStats(null);
      } else {
        setBackendError(
          err instanceof Error
            ? err.message
            : 'Erreur lors du chargement des données MySQL.'
        );
      }
    } finally {
      setLoading(false);
    }
  }, [currentUser]);

  // ====================================================
  // INITIALIZATION
  // ====================================================

  useEffect(() => {
    void recheckBackend();
  }, [recheckBackend]);

  useEffect(() => {
    if (currentUser) {
      void refreshData();
    }
  }, [currentUser, refreshData]);

  // ====================================================
  // FIRST ADMIN
  // ====================================================

  const setupFirstAdmin = async (input: {
    name: string;
    email: string;
    matricule: string;
    password: string;
  }): Promise<GmaoUser> => {
    const res = await gmaoApi.setupFirstAdmin(input);

    setAuthToken(res.token, false);
    setNeedsSetup(false);
    setCurrentUser(res.user);

    return res.user;
  };

  // ====================================================
  // LOGIN
  // ====================================================

  const login = async (
    identifier: string,
    password: string,
    remember: boolean
  ): Promise<GmaoUser> => {
    const res = await gmaoApi.login(
      identifier,
      password,
      remember
    );

    setAuthToken(res.token, remember);
    setCurrentUser(res.user);

    return res.user;
  };

  // ====================================================
  // LOGOUT
  // ====================================================

  const logout = async (): Promise<void> => {
    try {
      await gmaoApi.logout();
    } catch {
      // La session peut être déjà expirée.
    } finally {
      setAuthToken(null);
      setCurrentUser(null);
      setState(EMPTY_STATE);
      setStations([]);
      setMaintenanceServices([]);
      setStationError(null);
      setFailureTypes([]);
      setFailureTypeError(null);
      setDashboardStats(null);
      setBackendError(null);
    }
  };

  // ====================================================
  // CREATE REQUEST
  // ====================================================

  const createRequest = async (input: {
    stationId?: number | null;
    stationCode?: string;
    failureType: string;
    failureTypeId?: number;
    panneAutre?: string;
    urgency: UrgencyLevel;
    description: string;
    safetyShutdown: boolean;
  }): Promise<MaintenanceRequest> => {
    const res = await gmaoApi.createRequest(input);

    setState((current) => ({
      ...current,
      requests: [
        res.request,
        ...current.requests.filter((request) => request.id !== res.request.id),
      ],
    }));
    await refreshData();

    return res.request;
  };

  const fetchRequestHistory = useCallback(
    async (requestId: string): Promise<RequestHistoryEntry[]> => {
      const response = await gmaoApi.fetchLogs(500, requestId);
      return response.logs;
    },
    []
  );

  // ====================================================
  // DISTRICT
  // ====================================================

  const validateRequestDistrict = async (id: string) => {
    await gmaoApi.updateRequestAction({
      id,
      action: 'validate_district',
    });

    await refreshData();
  };

  const refuseRequestDistrict = async (
    id: string,
    reason: string
  ) => {
    await gmaoApi.updateRequestAction({
      id,
      action: 'refuse_district',
      reason,
    });

    await refreshData();
  };

  // ====================================================
  // TECHNICAL DEPARTMENT
  // ====================================================

  const transmitRequestTech = async (
    id: string,
    service: string
  ) => {
    await gmaoApi.updateRequestAction({
      id,
      action: 'transmit_tech',
      service,
    });

    await refreshData();
  };

  const rejectRequestTech = async (
    id: string,
    reason: string
  ) => {
    await gmaoApi.updateRequestAction({
      id,
      action: 'reject_tech',
      reason,
    });

    await refreshData();
  };

  // ====================================================
  // MAINTENANCE SERVICE
  // ====================================================

  const planAndAssignMaintenance = async (
    id: string,
    diagnosis: string,
    parts: string,
    technicianIds: string[]
  ) => {
    await gmaoApi.planIntervention({
      requestId: id,
      diagnosis,
      parts,
      technicianIds: technicianIds.map(Number),
    });

    await refreshData();
  };

  // ====================================================
  // INTERVENANT
  // ====================================================

  const saveInterventionProgress = async (
    requestId: string,
    progressLabel: string,
    startDate: string,
    endDate: string,
    workDone: string
  ) => {
    await gmaoApi.updateInterventionProgress({
      requestId,
      progressLabel,
      startDate,
      endDate,
      workDone,
    });

    await refreshData();
  };

  const submitInterventionReport = async (
    requestId: string,
    startDate: string,
    endDate: string,
    workDone: string
  ) => {
    await gmaoApi.submitInterventionReport({
      requestId,
      startDate,
      endDate,
      workDone,
    });

    await refreshData();
  };

  // ====================================================
  // CENTRE
  // ====================================================

  const closeInterventionCentre = async (requestId: string) => {
    await gmaoApi.updateRequestAction({
      id: requestId,
      action: 'close_centre',
    });

    await refreshData();
  };

  // ====================================================
  // HSE
  // ====================================================

  const togglePermitChecklist = async (
    permitId: string,
    itemId: string
  ) => {
    await gmaoApi.togglePermitChecklist(permitId, itemId);

    await refreshData();
  };

  const decidePermitHse = async (
    permitId: string,
    decision: 'valide' | 'refuse',
    observations: string
  ) => {
    await gmaoApi.decidePermit(
      permitId,
      decision,
      observations
    );

    await refreshData();
  };

  // ====================================================
  // CREATE USER
  // ====================================================

  const addUser = async (
    name: string,
    email: string,
    roleLabel: string,
    password: string,
    stationCode?: string,
    specialty?: string,
    serviceMaintenanceId?: number,
    phone?: string,
    active = true,
    matricule?: string
  ) => {
    const role = getRoleCode(roleLabel);

    checkUserManagementPermission(currentUser?.role, role);

    if (role === 'demandeur' && !stationCode?.trim()) {
      throw new Error(
        'Veuillez sélectionner une station pour le Demandeur.'
      );
    }

    if (role === 'intervenant' && !specialty?.trim()) {
      throw new Error(
        'Veuillez saisir la spécialité de l’intervenant.'
      );
    }
    if (role === 'intervenant' && !serviceMaintenanceId) {
      throw new Error(
        'Veuillez sélectionner le service de maintenance de l’intervenant.'
      );
    }

    await gmaoApi.createUser({
      name,
      email,
      role,
      roleLabel,
      password,
      matricule,
      stationCode,
      specialty,
      serviceMaintenanceId,
      phone,
      active,
    });

    await refreshData();
  };

  // ====================================================
  // UPDATE USER
  // ====================================================

  const updateUser = async (
    userId: string,
    updates: UserUpdates
  ) => {
    const target = state.users.find((u) => u.id === userId);

    if (!target) {
      throw new Error('Utilisateur introuvable.');
    }

    checkUserManagementPermission(
      currentUser?.role,
      target.role
    );

    if (
      target.role === 'intervenant' &&
      updates.specialty !== undefined &&
      !updates.specialty.trim()
    ) {
      throw new Error('La spécialité est obligatoire.');
    }

    if (
      target.role === 'demandeur' &&
      updates.stationCode !== undefined &&
      !updates.stationCode.trim()
    ) {
      throw new Error('Veuillez sélectionner une station.');
    }

    await gmaoApi.updateUser(userId, updates);

    await refreshData();
  };

  // ====================================================
  // DELETE USER
  // ====================================================

  const deleteUser = async (userId: string) => {
    const target = state.users.find((u) => u.id === userId);

    if (!target) {
      throw new Error('Utilisateur introuvable.');
    }

    checkUserManagementPermission(
      currentUser?.role,
      target.role
    );

    await gmaoApi.deleteUser(userId);

    await refreshData();
  };

  // ====================================================
  // ACTIVATE / DEACTIVATE USER
  // ====================================================

  const toggleUserActive = async (userId: string) => {
    const target = state.users.find((u) => u.id === userId);

    if (!target) {
      throw new Error('Utilisateur introuvable.');
    }

    checkUserManagementPermission(
      currentUser?.role,
      target.role
    );

    await gmaoApi.toggleUserActive(
      userId,
      !target.active
    );

    await refreshData();
  };

  // ====================================================
  // SPARE PARTS (PIECES DE RECHANGE)
  // ====================================================

  const addSparePart = async (payload: Partial<SparePart>) => {
    if (
      currentUser?.role !== 'maintenance' &&
      currentUser?.role !== 'admin'
    ) {
      throw new Error(
        'La gestion du stock est réservée au Service Maintenance.'
      );
    }

    await gmaoApi.createSparePart(payload);

    await refreshData();
  };

  const updateSparePart = async (
    partId: string,
    updates: Partial<SparePart>
  ) => {
    if (
      currentUser?.role !== 'maintenance' &&
      currentUser?.role !== 'admin'
    ) {
      throw new Error(
        'La gestion du stock est réservée au Service Maintenance.'
      );
    }

    await gmaoApi.updateSparePart(partId, updates);

    await refreshData();
  };

  const deleteSparePart = async (partId: string) => {
    if (
      currentUser?.role !== 'maintenance' &&
      currentUser?.role !== 'admin'
    ) {
      throw new Error(
        'La gestion du stock est réservée au Service Maintenance.'
      );
    }

    await gmaoApi.deleteSparePart(partId);

    await refreshData();
  };

  // ====================================================
  // CREATE ASSET
  // ====================================================

  const addAsset = async (
    name: string,
    codeAndZone: string,
    category = 'Équipement',
    stationCode?: string
  ) => {
    const parts = codeAndZone.split('·').map((s) => s.trim());

    await gmaoApi.createAsset({
      name,
      code: parts[0] || '',
      zone: parts[1] || 'Piste',
      category,
      stationCode,
    });

    await refreshData();
  };

  // ====================================================
  // UPDATE ASSET
  // ====================================================

  const updateAsset = async (
    assetId: string,
    updates: Partial<
      Pick<GmaoAsset, 'name' | 'zone' | 'status'>
    >
  ) => {
    await gmaoApi.updateAsset(assetId, updates);

    await refreshData();
  };

  // ====================================================
  // CONTEXT VALUE
  // ====================================================

  return (
    <GmaoContext.Provider
      value={{
        state,
        stations,
        maintenanceServices,
        failureTypes,
        failureTypeError,
        dashboardStats,
        currentUser,
        apiReady,
        needsSetup,
        loading,
        backendError,
        stationError,

        recheckBackend,
        refreshData,
        fetchRequestHistory,

        setupFirstAdmin,
        login,
        logout,

        createRequest,
        validateRequestDistrict,
        refuseRequestDistrict,
        transmitRequestTech,
        rejectRequestTech,
        planAndAssignMaintenance,
        saveInterventionProgress,
        submitInterventionReport,
        closeInterventionCentre,
        togglePermitChecklist,
        decidePermitHse,

        addUser,
        updateUser,
        deleteUser,
        toggleUserActive,

        addAsset,
        updateAsset,

        addSparePart,
        updateSparePart,
        deleteSparePart,
      }}
    >
      {children}
    </GmaoContext.Provider>
  );
}

// ======================================================
// HOOK
// ======================================================

export function useGmao(): GmaoContextValue {
  const ctx = useContext(GmaoContext);

  if (!ctx) {
    throw new Error('useGmao must be used within GmaoProvider');
  }

  return ctx;
}
