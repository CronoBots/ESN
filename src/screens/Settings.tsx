import { actions, getState, useData } from '../store/store';
import { isDemo, stopDemo } from '../lib/demo';
import { fullName, mySwimmers, sortSwimmers } from '../store/hooks';
import { Avatar, NavBar, Row, Section, Segmented, SheetLayout, Toggle, overlay } from '../components/ui';
import { Icon } from '../components/Icon';
import { navigate } from '../router';
import { ensureClub, groupName, isFollowed, openFollow } from './Club';
import { downloadFile } from '../lib/ics';
import { formatDate, relativeDay, toISO, todayISO } from '../lib/dates';
import { COURSES, eventLabel, ROUND_LABEL, STATUS_LABEL } from '../lib/events';
import { formatTime } from '../lib/time';
import { computePbFlags } from '../lib/stats';
import type { Swim } from '../store/types';
import { isStandalone, promptInstall } from './Install';
import { openShareApp, openShareDemo } from '../components/Invite';
import { WhatsNewRow } from '../components/WhatsNew';
import { AppContact } from '../components/AppContact';
import { openClubRequest, openFeedback } from '../components/Feedback';
import { setUsageOff, usageOff } from '../lib/usage';
import { syncLive } from '../lib/liveResults';
import { resultsMessage } from './autoResults';
import { useEffect, useRef, useState } from 'react';
import { byPointer, DeskPair, useWide } from '../components/Desk';
import { RefreshButton } from '../components/Refresh';
import {
  androidBrowser,
  androidChromeNote,
  browserHelpSteps,
  OPEN_IN_CHROME,
  disablePush,
  enablePush,
  errorDetail,
  permissionGranted,
  pushAdvice,
  pushDevice,
  pushHelpSteps,
  pushPrefs,
  pushState,
  pushTargets,
  pushWaitAdvice,
  PushError,
  refreshPush,
  reportPushProblem,
  setPushPrefs,
  watchPermission,
  type PushPrefs,
  type PushState,
} from '../lib/push';

import { APP_VERSION } from '../version';
import { setThemePref, useThemePref } from '../lib/theme';
export { APP_VERSION };
declare const __BUILD_TIME__: string | undefined;
/** Date et heure (Belgique) de la version installée, ex. « 24/11 à 20:05 ». */
const BUILD_LABEL = (() => {
  const iso = typeof __BUILD_TIME__ === 'string' ? __BUILD_TIME__ : '';
  if (!iso) return '';
  const parts = new Intl.DateTimeFormat('fr-BE', { timeZone: 'Europe/Brussels', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(iso));
  const v = (t: string) => parts.find((x) => x.type === t)?.value ?? '';
  return `version du ${v('day')}/${v('month')} à ${v('hour')}:${v('minute')}`;
})();

async function shareOrDownload(name: string, content: string, type: string) {
  try {
    const file = new File([content], name, { type });
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (nav.canShare?.({ files: [file] }) && /iPhone|iPad|Android/i.test(navigator.userAgent)) {
      await navigator.share({ files: [file], title: name });
      return true;
    }
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') return false;
  }
  downloadFile(name, content, type);
  return true;
}

function exportCsv() {
  const data = getState();
  const sw = new Map(data.swimmers.map((s) => [s.id, s]));
  const meets = new Map(data.meets.map((m) => [m.id, m]));
  const header = ['Nageur', 'Date', 'Épreuve', 'Bassin', 'Temps', 'Statut', 'Tour', 'Place', 'Compétition', 'Lieu', 'Contexte', 'Points', 'Notes'];
  const esc = (v: unknown) => {
    const s = v == null ? '' : String(v);
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = data.swims
    .filter((s) => s.timeCs != null || s.status !== 'OK')
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .map((s) => {
      const m = s.meetId ? meets.get(s.meetId) : undefined;
      const swimmer = sw.get(s.swimmerId);
      return [
        swimmer ? fullName(swimmer) : '',
        s.date,
        eventLabel(s.distance, s.stroke),
        s.course === 'SCM' ? '25m' : '50m',
        s.timeCs != null ? formatTime(s.timeCs) : '',
        STATUS_LABEL[s.status],
        ROUND_LABEL[s.round],
        s.place ?? '',
        m?.name ?? '',
        m?.city ?? '',
        s.context === 'training' ? 'Entraînement' : 'Compétition',
        s.points ?? '',
        s.notes ?? '',
      ]
        .map(esc)
        .join(';');
    });
  const csv = '﻿' + [header.join(';'), ...rows].join('\n');
  shareOrDownload(`esn-competition-resultats-${todayISO()}.csv`, csv, 'text/csv').then((ok) => ok && overlay.toast('Export CSV prêt', '📊'));
}

export function Settings() {
  const data = useData();
  const swimmers = mySwimmers(data.swimmers);
  const club = data.settings.club;
  const s = data.settings;
  const wide = useWide();

  return (
    <>
      <NavBar title="Réglages" subtitle="Nageurs suivis, notifications et application" back="/" wide={wide} action={<RefreshButton />} />
      <div className={`page${wide ? ' wide' : ''}`}>
        {/* Ordinateur : nageurs suivis et notifications à gauche, le reste à droite */}
        <DeskPair
          left={
            <>
              <Section title="Nageurs suivis">
                <div className="list">
                  {swimmers.map((sw) => (
                    <button key={sw.id} className="row" onClick={() => navigate(`/swimmer/${sw.id}`)}>
                      <Avatar swimmer={sw} size={38} />
                      <div className="row-body">
                        <div className="row-title">
                          {fullName(sw)}
                        </div>
                        <div className="row-sub">
                          {[sw.birthYear, groupName(club?.groups ?? [], sw.group) ?? sw.club].filter(Boolean).join('\u00a0· ')}
                        </div>
                      </div>
                      <Icon name="chevronRight" className="chev" />
                    </button>
                  ))}
                  <Row icon="heart" title="Choisir les nageurs suivis" accent onClick={() => openFollow()} />
                </div>
                <div className="section-foot">
                  Les nageurs suivis s’affichent sur l’accueil et dans les sélecteurs. Dans la liste du club, {byPointer('cliquez sur', 'touchez')} le cœur d’un nageur pour le
                  suivre.
                </div>
              </Section>

              <NotificationsSection />
            </>
          }
          right={
            <>
              <Section title="Résultats automatiques">
                <div className="list">
                  <SyncNowRow />
                </div>
                <div className="section-foot">
                  Rien à faire : inscriptions du club, programme et résultats des organisateurs, historique des saisons passées et nouveaux nageurs de
                  l’ESN arrivent tout seuls. Vérification à chaque ouverture, et toutes les 5 minutes pendant une compétition.
                </div>
              </Section>

              <Section title="Données">
                <div className="list">
                  <Row icon="list" iconBg="#8e8e93" title="Exporter les résultats (Excel / CSV)" chevron onClick={exportCsv} />
                </div>
                <div className="section-foot">
                  Les données sont gardées sur cet appareil. Sur un autre téléphone, il suffit d’ouvrir l’application : la liste du club et
                  les résultats reviennent automatiquement&nbsp;; choisissez à nouveau vos nageurs suivis.
                </div>
              </Section>

              <Section title="Préférences">
                <div className="list">
                  <ThemeField />
                  <div className="field">
                    <span className="label">Bassin par défaut</span>
                    <div style={{ flex: 1, maxWidth: 200, marginLeft: 'auto' }}>
                      <Segmented ariaLabel="Bassin par défaut" value={s.defaultCourse} onChange={(v) => actions.updateSettings({ defaultCourse: v })} options={COURSES.map((c) => ({ id: c.id, label: c.label }))} />
                    </div>
                  </div>
                  <div className="field">
                    <span className="label grow">Célébrer les records 🎉</span>
                    <Toggle on={s.celebrate} onChange={(v) => actions.updateSettings({ celebrate: v })} label="Célébrer les records" />
                  </div>
                </div>
              </Section>

              <Section title="Application">
                <div className="list">
                  {!isDemo() && <Row icon="qr" iconBg="#34c759" title="Partager l’application aux parents" sub="Lien d’invitation ou QR code, pour les familles du club" chevron onClick={openShareApp} />}
                  <Row icon="sparkles" iconBg="#5856d6" title="Montrer l’application à un autre club" sub="Démo avec des nageurs fictifs, sans aucune donnée du club" chevron onClick={openShareDemo} />
                  {isDemo() && <Row icon="users" iconBg="#0a84ff" title="Votre club aussi ?" sub="Demander l’application pour votre club, gratuite" chevron onClick={openClubRequest} />}
                  {!isStandalone() && <Row icon="phone" title="Installer sur l’écran d’accueil" chevron onClick={promptInstall} />}
                  <Row icon="edit" iconBg="#ff9500" title="Une idée, un problème ?" sub="Écrire à l’équipe de l’application" chevron onClick={openFeedback} />
                  <WhatsNewRow plain />
                  <Row icon="info" iconBg="#8e8e93" title="À propos" chevron onClick={() => navigate('/about')} />
                </div>
              </Section>

              <AppContact />

              <Section>
                <div className="list">
                  {isDemo() ? (
                    <button className="row danger" onClick={stopDemo}>
                      <div className="row-body center">Quitter la démo</div>
                    </button>
                  ) : (
                  <button
                    className="row danger"
                    onClick={async () => {
                      const ok = await overlay.confirm({
                        title: 'Effacer toutes les données ?',
                        message: 'Nageurs, courses et compétitions seront supprimés de cet appareil. La liste du club et les résultats reviendront automatiquement.',
                        confirmLabel: 'Tout effacer',
                        destructive: true,
                      });
                      if (ok) {
                        actions.resetAll(true);
                        void ensureClub();
                        navigate('/', { replace: true });
                      }
                    }}
                  >
                    <div className="row-body center">Effacer toutes les données</div>
                  </button>
                  )}
                </div>
              </Section>
            </>
          }
        />
        <div className="section-foot center" style={{ marginTop: 18 }}>
          ESN Compétition {APP_VERSION}
          {BUILD_LABEL && ` · ${BUILD_LABEL}`} · gratuit, sans publicité, sans compte
          <br />
          {data.swims.length} courses · {data.meets.length} compétitions&nbsp;· {formatDate(todayISO())}
        </div>
      </div>
    </>
  );
}

export function About() {
  const wide = useWide();
  return (
    <>
      <NavBar title="À propos" back="/settings" wide={wide} />
      <div className={`page${wide ? ' wide' : ''}`}>
        <div className="center" style={{ padding: '8px 0 6px' }}>
          <div className="muted">
            L’application compétition des nageurs de l’Ecole Seraing Natation
          </div>
          <div style={{ marginTop: 10 }}>
            <span className="free-tag">✓ 100 % gratuit · toutes les fonctions</span>
          </div>
        </div>
        <DeskPair
          left={
            <Section title="Points World Aquatics">
              <div className="card pad" style={{ fontSize: 15, lineHeight: 1.5 }}>
                Points = 1000 × (temps de base ÷ temps)³. Le temps de base est le record du monde de l’épreuve (par bassin et par sexe).
                Les points officiels publiés avec les résultats sont conservés ; à défaut, ils sont calculés et peuvent différer de quelques
                points du barème officiel de la saison.
              </div>
            </Section>
          }
          right={
            <>
              <Section title="swimrankings.net">
                <div className="card pad" style={{ fontSize: 15, lineHeight: 1.5 }}>
                  L’application ESN Compétition n’est pas affiliée à swimrankings.net. Elle lit les résultats publiés par les organisateurs sur
                  live.swimrankings.net ou sur le livetiming de la fédération, et l’historique relevé par le club&nbsp;; elle n’y envoie rien.
                </div>
              </Section>
              <Section title="Hors-ligne">
                <div className="card pad" style={{ fontSize: 15, lineHeight: 1.5 }}>
                  Une fois installée, l’application fonctionne sans connexion — pratique au bord du bassin quand le réseau est saturé.
                </div>
              </Section>
              <UsageSection />
            </>
          }
        />
      </div>
    </>
  );
}

/** Compteur anonyme : explication et interrupteur (À propos). */
function UsageSection() {
  const [on, setOn] = useState(() => !usageOff());
  return (
    <Section title="Statistiques anonymes">
      <div className="list">
        <div className="field">
          <span className="label grow">Compter ce téléphone</span>
          <Toggle
            on={on}
            onChange={(v) => {
              setUsageOff(!v);
              setOn(v);
            }}
            label="Compter ce téléphone dans les statistiques anonymes"
          />
        </div>
      </div>
      <div className="section-foot">
        Une fois par jour, l’application ajoute 1 au compteur du jour&#8239;: type d’appareil, application installée ou non, accès du club ou
        visite. Aucun identifiant, aucun nom, rien sur les nageurs suivis&#8239;: seulement le nombre de téléphones qui l’utilisent.
      </div>
    </Section>
  );
}

/** Course nagée (temps, forfait, disqualification), et non une épreuve au programme. */
const swum = (x: Swim) => x.timeCs != null || x.status !== 'OK';

/**
 * Un nageur suivi a-t-il battu un record parmi les résultats arrivés depuis `before` (courses déjà
 * nagées avant la recherche) ? Les records des autres nageurs du club ne se fêtent pas.
 */
export function followedRecord(before: Set<string>): boolean {
  const s = getState();
  const followed = new Set(s.swimmers.filter(isFollowed).map((x) => x.id));
  const flags = computePbFlags(s.swims, s.settings.includeTraining);
  return s.swims.some((x) => swum(x) && !before.has(x.id) && followed.has(x.swimmerId) && !!flags.get(x.id)?.isPB);
}

function SyncNowRow() {
  const data = useData();
  const [busy, setBusy] = useState<string | null>(null);
  const last = data.settings.liveSync.lastCheck;
  return (
    <Row
      icon="download"
      iconBg="#34c759"
      title={busy ?? 'Vérifier maintenant'}
      sub={last ? `Dernière vérification : ${relativeDay(toISO(new Date(last)))}` : 'Jamais vérifié'}
      chevron={!busy}
      onClick={
        busy
          ? undefined
          : async () => {
              setBusy('Recherche des nouveaux résultats…');
              try {
                // Courses déjà nagées : un programme qui reçoit son temps garde son identifiant
                const before = new Set(getState().swims.filter(swum).map((x) => x.id));
                const r = await syncLive({ force: true, onProgress: (p) => p.total && setBusy(`Lecture des résultats… ${p.done}/${p.total}`) });
                if (r.added) {
                  overlay.toast(resultsMessage(r, 'nouveau'), '🏊');
                  if (r.pbs && followedRecord(before)) overlay.celebrate();
                } else overlay.toast('Tout est à jour', '✓');
              } catch {
                overlay.toast(navigator.onLine ? 'Résultats du club indisponibles pour le moment' : 'Pas de connexion internet', '⚠️');
              } finally {
                setBusy(null);
              }
            }
      }
    />
  );
}

/** Notifications des résultats des nageurs suivis, sur cet appareil. */
/**
 * Guide « Autoriser les notifications » : la fenêtre de demande n'est pas apparue (ou l'autorisation est
 * bloquée). Étapes dans les réglages du téléphone ; au retour, l'activation se termine toute seule.
 */
function PushHelpSheet({ close, onGranted }: { close: () => void; onGranted: () => void }) {
  const [notYet, setNotYet] = useState(false);
  const steps = pushHelpSteps();
  useEffect(() => {
    const check = () => {
      if (permissionGranted()) {
        close();
        onGranted();
      }
    };
    const again = () => document.visibilityState === 'visible' && check();
    document.addEventListener('visibilitychange', again);
    const stop = watchPermission(check);
    return () => {
      document.removeEventListener('visibilitychange', again);
      stop();
    };
  }, [close, onGranted]);
  return (
    <SheetLayout
      title="Autoriser les notifications"
      onCancel={close}
      cancelLabel="Fermer"
      doneLabel="J’ai autorisé"
      onDone={() => {
        if (permissionGranted()) {
          close();
          onGranted();
        } else setNotYet(true);
      }}
    >
      <p className="muted" style={{ margin: '4px 2px 0', lineHeight: 1.45 }}>
        Le téléphone n’a pas affiché sa demande d’autorisation : c’est lui qui la gère, et après un refus (ou si les notifications sont coupées pour
        l’application) il ne la propose plus. Il suffit de les autoriser dans ses réglages :
      </p>
      <ol className="guide-steps">
        {steps.map((st, i) => (
          <li key={i}>
            <span className="guide-n" aria-hidden="true">
              {i + 1}
            </span>
            <div>
              <div className="guide-title">{st.title}</div>
              {st.note && <div className="guide-note">{st.note}</div>}
            </div>
          </li>
        ))}
      </ol>
      {pushDevice() === 'android' && (
        <>
          <p className="muted small" style={{ margin: '10px 2px 0' }}>
            {androidChromeNote}
          </p>
          {/* Internet Samsung : dans l'application installée, la demande ne s'affiche pas ; dans un onglet, si */}
          {androidBrowser() === 'samsung' && (
            <>
              <div className="guide-sub">Le plus simple sur ce téléphone : activer depuis Internet Samsung</div>
              <p className="muted" style={{ margin: '4px 2px 0', lineHeight: 1.45 }}>
                L’application tourne dans Internet Samsung, qui n’affiche pas la demande dans l’application installée, mais bien dans un onglet du
                navigateur :
              </p>
              <ol className="guide-steps">
                {[
                  { title: 'Ouvrez Internet Samsung (le navigateur, pas l’icône ESN Compétition)' },
                  { title: 'Tapez cronobots.github.io/ESN dans la barre d’adresse' },
                  { title: 'Réglages › Notifications : touchez l’interrupteur' },
                  { title: 'Touchez « Autoriser » dans la fenêtre qui apparaît en bas', note: 'L’autorisation vaut aussi pour l’application installée.' },
                ].map((st, i) => (
                  <li key={i}>
                    <span className="guide-n" aria-hidden="true">
                      {i + 1}
                    </span>
                    <div>
                      <div className="guide-title">{st.title}</div>
                      {st.note && <div className="guide-note">{st.note}</div>}
                    </div>
                  </li>
                ))}
              </ol>
            </>
          )}
          {/* Notifications déjà autorisées pour l'application : c'est le navigateur qui met la demande de côté */}
          <div className="guide-sub">Déjà autorisées dans le téléphone, et toujours rien ?</div>
          <p className="muted" style={{ margin: '4px 2px 0', lineHeight: 1.45 }}>
            Alors c’est {androidBrowser() === 'samsung' ? 'Internet Samsung' : 'Chrome'}, le navigateur qui fait tourner l’application, qui met la
            demande de côté sans l’afficher :
          </p>
          <ol className="guide-steps">
            {browserHelpSteps().map((st, i) => (
              <li key={i}>
                <span className="guide-n" aria-hidden="true">
                  {i + 1}
                </span>
                <div>
                  <div className="guide-title">{st.title}</div>
                  {st.note && <div className="guide-note">{st.note}</div>}
                </div>
              </li>
            ))}
          </ol>
          <div className="guide-sub">Autre solution : activer depuis Chrome</div>
          <p className="muted" style={{ margin: '4px 2px 8px', lineHeight: 1.45 }}>
            Dans Chrome, la demande apparaît sous forme de cloche dans la barre d’adresse. Ouvrez l’application dans Chrome (ou tapez
            cronobots.github.io/ESN), allez dans Réglages › Notifications, touchez l’interrupteur, puis la cloche › Autoriser.{' '}
            {androidBrowser() === 'samsung'
              ? 'Choisissez à nouveau vos nageurs dans Chrome : les notifications arriveront par Chrome.'
              : 'Les nageurs suivis et l’abonnement sont partagés avec l’application installée.'}
          </p>
          <a className="btn block" href={OPEN_IN_CHROME}>
            Ouvrir dans Chrome
          </a>
        </>
      )}
      {notYet && (
        <p className="section-foot push-warn" style={{ margin: '12px 0 0' }}>
          Pas encore autorisé sur ce téléphone : refaites les étapes ci-dessus, l’interrupteur « Autoriser les notifications » doit être activé.
        </p>
      )}
    </SheetLayout>
  );
}

const PUSH_BLOCKED_TITLE: Partial<Record<PushState, string>> = {
  inapp: 'Ouvrez l’application dans le navigateur',
  install: 'Installez d’abord l’application',
  unsupported: 'Notifications indisponibles ici',
  denied: 'Notifications bloquées sur ce téléphone',
};

function NotificationsSection() {
  const data = useData();
  const [state, setState] = useState<PushState>(() => pushState());
  const [busy, setBusy] = useState(false);
  /** Dernier échec de l'activation : quoi faire, et l'erreur exacte du navigateur. */
  const [problem, setProblem] = useState<{ text: string; detail?: string } | null>(null);
  // Même ordre que « Nageurs suivis » (enfants, puis favoris, par prénom)
  const followed = sortSwimmers(data.swimmers.filter(isFollowed));
  /** Activation demandée et pas encore aboutie : reprise toute seule dès que l'autorisation est accordée. */
  const wanted = useRef(false);
  const busyRef = useRef(false);
  const toggle = async (on: boolean) => {
    busyRef.current = true;
    setBusy(true);
    setProblem(null);
    wanted.current = on;
    try {
      if (on) {
        const next = await enablePush(pushTargets(getState()));
        setState(next);
        if (next === 'denied') {
          reportPushProblem('refusee');
          openHelp();
        }
        if (next === 'on') {
          wanted.current = false;
          overlay.toast('Notifications activées', '🔔');
        }
      } else {
        await disablePush();
        setState('off');
      }
    } catch (e) {
      setProblem(e instanceof PushError ? { text: e.message, detail: e.detail } : { text: 'Activation impossible pour le moment : réessayez.', detail: errorDetail(e) });
      // Rapport de diagnostic anonyme (étape et erreur, sans nom)
      reportPushProblem(e instanceof PushError ? e.stage : 'inattendue', e instanceof PushError ? e.detail : errorDetail(e));
      // Pas de fenêtre de demande : guide pas à pas dans les réglages du téléphone
      if (e instanceof PushError && (e.stage === 'autorisation-sans-reponse' || e.stage === 'autorisation-ignoree')) openHelp();
      setState(pushState());
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };
  // Retour des réglages du téléphone, ou autorisation accordée après coup (demande mise de côté) : état relu,
  // et l'activation demandée se termine toute seule
  const resume = useRef(() => {});
  resume.current = () => {
    const now = pushState();
    setState(now);
    if (wanted.current && !busyRef.current && now === 'off' && permissionGranted()) void toggle(true);
    else if (!busyRef.current) setProblem(null);
  };
  const openHelp = () => overlay.sheet((close) => <PushHelpSheet close={close} onGranted={() => resume.current()} />);
  useEffect(() => {
    const again = () => document.visibilityState === 'visible' && resume.current();
    document.addEventListener('visibilitychange', again);
    const stop = watchPermission(() => resume.current());
    return () => {
      document.removeEventListener('visibilitychange', again);
      stop();
    };
  }, []);
  // Interrupteur jamais grisé : s'il ne peut pas s'activer ici, le toucher explique pourquoi et quoi faire
  const blocked = pushAdvice(state);
  const tap = (on: boolean) => {
    if (busy) return;
    // Démonstration : rien n'est activé sur le téléphone (ses vrais réglages restent intacts)
    if (isDemo()) {
      overlay.toast('Démo : les notifications arrivent avec l’application du club', '🔔');
      return;
    }
    if (on && blocked) {
      reportPushProblem(`bloquee-${state}`);
      // Autorisation bloquée : le guide pas à pas ; autres cas (navigateur, installation) : l'explication
      if (state === 'denied') {
        wanted.current = true;
        openHelp();
      } else overlay.actions({ title: PUSH_BLOCKED_TITLE[state], message: blocked, actions: [], cancelLabel: 'Compris' });
      return;
    }
    // Aucun nageur suivi : choix dans la liste du club, puis activation (le bouton OK compte comme geste)
    if (on && !followed.length) {
      openFollow(() => {
        if (getState().swimmers.some(isFollowed)) void toggle(true);
      });
      return;
    }
    void toggle(on);
  };
  const [prefs, setPrefs] = useState<PushPrefs>(() => pushPrefs());
  const updatePrefs = (p: PushPrefs) => {
    setPrefs(p);
    if (isDemo()) return;
    void setPushPrefs(p, pushTargets(getState())).catch(() => overlay.toast('Mise à jour impossible pour le moment : réessayez', '⚠️'));
  };
  // Choix par nageur suivi (à partir de deux) : notifications coupées pour certains
  const muted = new Set(data.settings.pushMuted ?? []);
  const notified = followed.filter((s) => !muted.has(s.id));
  const names = notified.map((s) => s.firstName).join(', ');
  const setNotified = (id: string, on: boolean) => {
    const next = new Set(getState().settings.pushMuted ?? []);
    if (on) next.delete(id);
    else next.add(id);
    actions.updateSettings({ pushMuted: [...next] });
    void refreshPush(pushTargets(getState())).catch(() => overlay.toast('Mise à jour impossible pour le moment : réessayez', '⚠️'));
  };
  // Choix enregistrés mais grisés tant que les notifications ne sont pas activées
  const pending = state === 'on' ? '' : ' push-pending';
  return (
    <Section title="Notifications">
      <div className="list">
        <div className="field">
          <span className="label grow">Notifications de mes nageurs</span>
          <Toggle
            on={state === 'on'}
            onChange={tap}
            label="Notifications de mes nageurs"
            disabled={busy}
          />
        </div>
        {!followed.length && state !== 'on' && <Row icon="users" iconBg="var(--brand-green)" title="Choisir mes nageurs" sub="Dans la liste du club" chevron onClick={() => openFollow()} />}
        {/* Choix toujours visibles : enregistrés sur le téléphone, appliqués dès l'activation (grisés d'ici là) */}
        {followed.length > 1 &&
          followed.map((sw) => (
            <div className={`field push-swimmer${pending}`} key={sw.id}>
              <Avatar swimmer={sw} size={30} />
              <span className="label grow">{fullName(sw)}</span>
              <Toggle on={!muted.has(sw.id)} onChange={(v) => setNotified(sw.id, v)} label={`Notifications pour ${fullName(sw)}`} />
            </div>
          ))}
        {/* Petit écran : le sélecteur passe sous « Résultats » plutôt que d'être coupé */}
        <div className={`field${pending}`} style={{ flexWrap: 'wrap', paddingBlock: 8 }}>
          <span className="label" style={{ minWidth: 0 }}>
            Résultats
          </span>
          <div style={{ flex: '1 1 240px', marginLeft: 'auto' }}>
            <Segmented
              value={prefs.results}
              onChange={(v) => updatePrefs({ ...prefs, results: v })}
              ariaLabel="Résultats notifiés"
              options={[
                { id: 'all', label: 'Tous' },
                { id: 'pb', label: 'Records perso' },
                { id: 'none', label: 'Aucun' },
              ]}
            />
          </div>
        </div>
        <div className={`field${pending}`}>
          <span className="label grow">Programme, rappels et finales</span>
          <Toggle on={prefs.entries} onChange={(v) => updatePrefs({ ...prefs, entries: v })} label="Programme, rappels et finales" />
        </div>
        <div className={`field${pending}`}>
          <span className="label grow">Infos du club</span>
          <Toggle on={prefs.club} onChange={(v) => updatePrefs({ ...prefs, club: v })} label="Infos du club" />
        </div>
        {/* Rappel de chaque séance (habituelle ou annoncée) pour le groupe d'un nageur suivi : même présentation que « Résultats » */}
        <div className={`field${pending}`} id="rappel-entrainements" style={{ flexWrap: 'wrap', paddingBlock: 8 }}>
          <span className="label" style={{ minWidth: 0 }}>
            Rappel des entraînements
          </span>
          <div style={{ flex: '1 1 240px', marginLeft: 'auto' }}>
            <Segmented
              value={prefs.trainings}
              onChange={(v) => updatePrefs({ ...prefs, trainings: v })}
              ariaLabel="Rappel des entraînements"
              options={[
                { id: 'eve', label: 'La veille' },
                { id: 'day', label: 'Le jour même' },
                { id: 'none', label: 'Aucun' },
              ]}
            />
          </div>
        </div>
      </div>
      <div className={`section-foot${problem || blocked ? ' push-warn' : ''}`}>
        {busy && state !== 'on'
          ? pushWaitAdvice()
          : problem
            ? problem.text
            : (blocked ??
              (!followed.length
                ? 'Suivez d’abord un ou plusieurs nageurs pour recevoir leurs résultats.'
                : !notified.length
                  ? 'Aucun nageur choisi : activez au moins un nageur ci-dessus pour recevoir ses notifications.'
                  : `Pour ${names} : chaque résultat officiel (temps, place, écart à son record, course suivante) ou seulement les records perso, le programme dès sa publication (épreuves, heures, séries et couloirs, qualification en finale) et un rappel une vingtaine de minutes avant chaque course, avec l’épreuve en cours. Infos du club : horaires exceptionnels, stages et annonces, celles d’un groupe seulement s’il est celui de l’un de vos nageurs. Entraînements : un rappel de chaque séance (horaires habituels et séances annoncées par le club) pour le groupe de l’un de vos nageurs, la veille vers 18 h ou le jour même 3 heures avant. Seuls l’adresse de notification de ce téléphone et un code par nageur suivi sont enregistrés, ni nom ni e-mail ; en cas d’échec de l’activation, l’erreur (sans nom) est envoyée au club pour la corriger.`))}
        {problem?.detail && <span className="push-detail">Détail : {problem.detail}</span>}
      </div>
    </Section>
  );
}

/** Thème : foncé (par défaut), clair ou automatique (comme le téléphone). */
function ThemeField() {
  const pref = useThemePref();
  return (
    <div className="field theme-field">
      <span className="label">Thème</span>
      <div className="theme-choice">
        <Segmented
          ariaLabel="Thème de l’application"
          value={pref}
          onChange={setThemePref}
          options={[
            { id: 'dark', label: 'Foncé' },
            { id: 'light', label: 'Clair' },
            { id: 'auto', label: 'Auto' },
          ]}
        />
      </div>
    </div>
  );
}
