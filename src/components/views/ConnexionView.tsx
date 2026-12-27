import { FormEvent, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BadgeCheck,
  CheckCircle2,
  Eye,
  EyeOff,
  Fuel,
  HardHat,
  Lock,
  RefreshCw,
  ShieldCheck,
  UserPlus,
  Wrench,
} from 'lucide-react';
import { NaftalLogo } from '../common/NaftalLogo';
import { useGmao } from '../../context/GmaoContext';

export function ConnexionView() {
  const {
    login,
    setupFirstAdmin,
    needsSetup,
    apiReady,
    backendError,
    recheckBackend,
  } = useGmao();

  // Connexion
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);

  // Configuration initiale Administrateur (uniquement si 0 utilisateur en base MySQL)
  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminMatricule, setAdminMatricule] = useState('100001');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminPasswordConfirm, setAdminPasswordConfirm] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; ok: boolean } | null>(null);
  const [showResetInfo, setShowResetInfo] = useState(false);

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!identifier.trim() || !password) {
      setFeedback({
        text: 'Veuillez saisir votre email professionnel (ou matricule) et votre mot de passe.',
        ok: false,
      });
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      const user = await login(identifier, password, remember);
      setFeedback({
        text: `Authentification vérifiée — bienvenue ${user.name}.`,
        ok: true,
      });
    } catch (err) {
      setFeedback({
        text:
          err instanceof Error
            ? err.message
            : 'Échec de connexion au serveur PHP/MySQL.',
        ok: false,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetupSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!adminName.trim() || !adminEmail.trim() || !adminPassword) {
      setFeedback({
        text: 'Veuillez remplir tous les champs requis.',
        ok: false,
      });
      return;
    }
    if (adminPassword.length < 8) {
      setFeedback({
        text: 'Le mot de passe doit contenir au moins 8 caractères.',
        ok: false,
      });
      return;
    }
    if (adminPassword !== adminPasswordConfirm) {
      setFeedback({
        text: 'Les deux mots de passe ne correspondent pas.',
        ok: false,
      });
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      await setupFirstAdmin({
        name: adminName.trim(),
        email: adminEmail.trim(),
        matricule: adminMatricule.trim() || '100001',
        password: adminPassword,
      });
    } catch (err) {
      setFeedback({
        text:
          err instanceof Error
            ? err.message
            : 'Impossible de créer le compte Administrateur initial.',
        ok: false,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12">
      {/* Panneau institutionnel Naftal */}
      <aside className="lg:col-span-5 bg-naftal-navy text-light-on-primary p-8 lg:p-12 flex flex-col justify-between gap-8">
        <div className="flex flex-col gap-8">
          <div className="flex items-center gap-4">
            <div className="bg-light-surface-container-lowest rounded-md p-2.5 flex items-center justify-center shrink-0">
              <NaftalLogo className="h-12 w-auto" />
            </div>
            <div className="flex flex-col">
              <span className="font-display text-headline-lg font-bold text-light-on-primary tracking-wide leading-tight">
                NAFTAL GMAO
              </span>
              <span className="font-mono text-mono-sm font-medium text-naftal-gold">
                GESTION DES PANNES &amp; INTERVENTIONS
              </span>
            </div>
          </div>

          <div className="w-16 h-1 bg-naftal-gold rounded-full" aria-hidden="true" />

          <div className="flex flex-col gap-3 max-w-md">
            <h1 className="font-display text-display-lg-mobile lg:text-display-lg font-bold text-light-on-primary text-balance">
              Continuité technique de vos stations-service
            </h1>
            <p className="font-body text-body-lg text-light-primary-container">
              Déclarez les pannes équipements, suivez les validations hiérarchiques et pilotez chaque intervention de maintenance jusqu&apos;à sa clôture.
            </p>
          </div>

          {/* Chaîne opérationnelle */}
          <div className="flex flex-col gap-3 pt-4 border-t border-white/15">
            <span className="font-label text-label-md font-semibold text-naftal-gold">
              Chaîne de traitement intégrée
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex items-center gap-2.5">
                <Fuel className="w-5 h-5 text-naftal-gold shrink-0" aria-hidden="true" />
                <span className="font-body text-body-md text-light-on-primary">
                  Station-service &amp; District
                </span>
              </div>
              <div className="flex items-center gap-2.5">
                <HardHat className="w-5 h-5 text-naftal-gold shrink-0" aria-hidden="true" />
                <span className="font-body text-body-md text-light-on-primary">
                  Département Technique
                </span>
              </div>
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-5 h-5 text-naftal-gold shrink-0" aria-hidden="true" />
                <span className="font-body text-body-md text-light-on-primary">
                  Permis de travail HSE
                </span>
              </div>
              <div className="flex items-center gap-2.5">
                <Wrench className="w-5 h-5 text-naftal-gold shrink-0" aria-hidden="true" />
                <span className="font-body text-body-md text-light-on-primary">
                  Maintenance &amp; Intervenants
                </span>
              </div>
            </div>
          </div>
        </div>

        <footer className="flex items-center justify-between gap-4 pt-6 border-t border-white/15">
          <span className="font-mono text-mono-sm font-medium text-light-primary-container tabular-nums">
            NAFTAL SPA · DISTRICT TLEMCEN
          </span>
        </footer>
      </aside>

      {/* Formulaire de connexion ou configuration initiale */}
      <main className="lg:col-span-7 flex flex-col items-center justify-center p-6 sm:p-12 bg-light-surface">
        <div className="w-full max-w-md flex flex-col gap-6">
          {backendError && (
            <div
              role="alert"
              className="p-4 rounded-md bg-light-error-container text-light-on-error-container border border-light-error/30 flex flex-col gap-2"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="flex flex-col gap-1">
                  <span className="font-label text-label-md font-semibold">
                    Base de données locale inaccessible
                  </span>
                  <span className="font-body text-body-sm">{backendError}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void recheckBackend()}
                className="self-start inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-light-surface-container-lowest text-light-error border border-light-error/40 font-label text-label-sm font-semibold cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Réessayer la connexion</span>
              </button>
            </div>
          )}

          <article className="p-8 rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-6">
            {apiReady && needsSetup ? (
              <>
                <header className="flex flex-col gap-1.5">
                  <h2 className="font-headline text-headline-md font-bold text-light-on-surface">
                    Configuration initiale Administrateur
                  </h2>
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    La base MySQL est prête mais aucun compte n&apos;existe encore. Créez le premier compte Administrateur sécurisé pour démarrer.
                  </p>
                </header>

                <form onSubmit={handleSetupSubmit} className="flex flex-col gap-4" noValidate>
                  <label className="flex flex-col gap-1.5 w-full">
                    <span className="font-label text-label-md font-semibold text-light-on-surface">
                      Nom complet
                    </span>
                    <input
                      type="text"
                      value={adminName}
                      onChange={(e) => setAdminName(e.target.value)}
                      placeholder="Ex. Yacine Cherif"
                      required
                      className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-md text-light-on-surface focus:outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                    />
                  </label>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <label className="sm:col-span-2 flex flex-col gap-1.5">
                      <span className="font-label text-label-md font-semibold text-light-on-surface">
                        Email professionnel
                      </span>
                      <input
                        type="email"
                        value={adminEmail}
                        onChange={(e) => setAdminEmail(e.target.value)}
                        placeholder="admin@naftal.dz"
                        required
                        className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-md text-light-on-surface focus:outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                      />
                    </label>
                    <label className="flex flex-col gap-1.5">
                      <span className="font-label text-label-md font-semibold text-light-on-surface">
                        Matricule
                      </span>
                      <input
                        type="text"
                        value={adminMatricule}
                        onChange={(e) => setAdminMatricule(e.target.value)}
                        required
                        className="w-full px-3 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant font-mono text-mono-md text-light-on-surface focus:outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                      />
                    </label>
                  </div>

                  <label className="flex flex-col gap-1.5 w-full">
                    <span className="font-label text-label-md font-semibold text-light-on-surface">
                      Mot de passe (min. 8 caractères)
                    </span>
                    <input
                      type="password"
                      value={adminPassword}
                      onChange={(e) => setAdminPassword(e.target.value)}
                      autoComplete="new-password"
                      required
                      className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-md text-light-on-surface focus:outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                    />
                  </label>

                  <label className="flex flex-col gap-1.5 w-full">
                    <span className="font-label text-label-md font-semibold text-light-on-surface">
                      Confirmer le mot de passe
                    </span>
                    <input
                      type="password"
                      value={adminPasswordConfirm}
                      onChange={(e) => setAdminPasswordConfirm(e.target.value)}
                      autoComplete="new-password"
                      required
                      className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-md text-light-on-surface focus:outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                    />
                  </label>

                  {feedback && (
                    <div
                      role="status"
                      className={`p-3 rounded flex items-center gap-2 ${
                        feedback.ok
                          ? 'bg-success-container text-on-success-container'
                          : 'bg-light-error-container text-light-on-error-container'
                      }`}
                    >
                      {feedback.ok ? (
                        <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
                      ) : (
                        <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
                      )}
                      <span className="font-body text-body-sm">{feedback.text}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded bg-light-primary text-light-on-primary hover:bg-light-on-primary-container disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    <UserPlus className="w-4 h-4" aria-hidden="true" />
                    <span className="font-label text-label-lg font-semibold">
                      {submitting
                        ? 'Création en cours...'
                        : 'Créer le compte Administrateur'}
                    </span>
                  </button>
                </form>
              </>
            ) : (
              <>
                <header className="flex flex-col gap-1.5">
                  <h2 className="font-headline text-headline-md font-bold text-light-on-surface">
                    Connexion à la plateforme
                  </h2>
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    Saisissez vos identifiants professionnels Naftal pour accéder à votre espace métier.
                  </p>
                </header>

                <form onSubmit={handleLoginSubmit} className="flex flex-col gap-5" noValidate>
                  <label className="flex flex-col gap-1.5 w-full">
                    <span className="font-label text-label-md font-semibold text-light-on-surface">
                      Email professionnel ou matricule
                    </span>
                    <div className="relative flex items-center">
                      <BadgeCheck
                        className="w-5 h-5 absolute left-3 text-light-on-surface-variant pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        type="text"
                        value={identifier}
                        onChange={(e) => {
                          setIdentifier(e.target.value);
                          setFeedback(null);
                        }}
                        placeholder="prenom.nom@naftal.dz ou matricule"
                        autoComplete="username"
                        required
                        className="w-full pl-10 pr-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-md text-light-on-surface placeholder:text-light-on-surface-variant focus:outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                      />
                    </div>
                    <span className="font-body text-body-sm text-light-on-surface-variant">
                      Accédez à votre espace professionnel en toute sécurité.
                    </span>
                  </label>

                  <div className="flex flex-col gap-1.5 w-full">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="login-password"
                        className="font-label text-label-md font-semibold text-light-on-surface"
                      >
                        Mot de passe
                      </label>
                      <button
                        type="button"
                        onClick={() => setShowResetInfo((prev) => !prev)}
                        className="font-label text-label-sm font-semibold text-light-primary hover:underline cursor-pointer"
                      >
                        Mot de passe oublié ?
                      </button>
                    </div>
                    <div className="relative flex items-center">
                      <Lock
                        className="w-5 h-5 absolute left-3 text-light-on-surface-variant pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="login-password"
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Saisissez votre mot de passe"
                        autoComplete="current-password"
                        required
                        className="w-full pl-10 pr-11 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-md text-light-on-surface placeholder:text-light-on-surface-variant focus:outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={
                          showPassword
                            ? 'Masquer le mot de passe'
                            : 'Afficher le mot de passe'
                        }
                        className="absolute right-2 p-1.5 rounded text-light-on-surface-variant hover:text-light-on-surface cursor-pointer"
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                    {showResetInfo && (
                      <p className="font-body text-body-sm text-light-on-surface-variant bg-light-surface-container-low p-2.5 rounded">
                        Pour réinitialiser votre accès, contactez l&apos;Administrateur GMAO ou la DSI Naftal au poste 4400.
                      </p>
                    )}
                  </div>

                  {feedback && (
                    <div
                      role="status"
                      className={`p-3 rounded flex items-center gap-2 ${
                        feedback.ok
                          ? 'bg-success-container text-on-success-container'
                          : 'bg-light-error-container text-light-on-error-container'
                      }`}
                    >
                      {feedback.ok ? (
                        <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
                      ) : (
                        <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
                      )}
                      <span className="font-body text-body-sm">{feedback.text}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded bg-light-primary text-light-on-primary hover:bg-light-on-primary-container disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary transition-colors cursor-pointer"
                  >
                    <span className="font-label text-label-lg font-semibold">
                      {submitting ? 'Connexion...' : 'Se connecter'}
                    </span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </form>
              </>
            )}
          </article>

          <p className="text-center font-body text-body-sm text-light-on-surface-variant text-balance">
            Accès géré par l&apos;Administrateur GMAO · Support DSI Naftal (poste 4400)
          </p>
        </div>
      </main>
    </div>
  );
}
