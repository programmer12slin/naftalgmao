import { GmaoProvider, useGmao } from './context/GmaoContext';
import { ConnexionView } from './components/views/ConnexionView';
import { DemandeurView } from './components/views/DemandeurView';
import { DistrictView } from './components/views/DistrictView';
import { CentreView } from './components/views/CentreView';
import { HseView } from './components/views/HseView';
import { AdminView } from './components/views/AdminView';
import { DepartementTechView } from './components/views/DepartementTechView';
import { MaintenanceView } from './components/views/MaintenanceView';
import { IntervenantView } from './components/views/IntervenantView';

function NaftalRouter() {
  const { currentUser } = useGmao();

  if (!currentUser) {
    return <ConnexionView />;
  }

  switch (currentUser.role) {
    case 'demandeur':
      return <DemandeurView user={currentUser} />;
    case 'district':
      return <DistrictView user={currentUser} />;
    case 'centre':
      return <CentreView user={currentUser} />;
    case 'hse':
      return <HseView user={currentUser} />;
    case 'admin':
      return <AdminView user={currentUser} />;
    case 'departement_tech':
      return <DepartementTechView user={currentUser} />;
    case 'maintenance':
      return <MaintenanceView user={currentUser} />;
    case 'intervenant':
      return <IntervenantView user={currentUser} />;
  }
}

export default function App() {
  return (
    <GmaoProvider>
      <NaftalRouter />
    </GmaoProvider>
  );
}
