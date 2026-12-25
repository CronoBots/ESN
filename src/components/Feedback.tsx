import { useState } from 'react';
import { Segmented, SheetLayout, overlay } from './ui';
import { installedApp, sendFeedback, platformOf } from '../lib/usage';
import { APP_VERSION } from '../version';

type Kind = 'idee' | 'probleme' | 'autre';

/** « Une idée, un problème ? » : message des familles à l'équipe de l'application (sans compte, sans e-mail obligatoire). */
function FeedbackSheet({ close }: { close: () => void }) {
  const [kind, setKind] = useState<Kind>('idee');
  const [message, setMessage] = useState('');
  const [contact, setContact] = useState('');
  const [busy, setBusy] = useState(false);
  const ready = message.trim().length >= 3 && !busy;

  const send = async () => {
    if (!ready) return;
    setBusy(true);
    try {
      const device = `${platformOf(navigator.userAgent, navigator.maxTouchPoints)}${installedApp() ? ' · installée' : ''}`;
      if (await sendFeedback(kind, message, contact, APP_VERSION, device)) {
        overlay.toast('Merci, message envoyé', '💬');
        close();
      } else overlay.toast('Envoi refusé pour le moment, réessayez plus tard', '⚠️');
    } catch {
      overlay.toast(navigator.onLine ? 'Envoi impossible pour le moment' : 'Pas de connexion internet', '⚠️');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SheetLayout title="Une idée, un problème ?" onCancel={close} onDone={send} doneLabel={busy ? 'Envoi…' : 'Envoyer'} doneDisabled={!ready}>
      <div className="feedback">
        <Segmented
          value={kind}
          onChange={setKind}
          ariaLabel="Type de message"
          options={[
            { id: 'idee', label: 'Une idée' },
            { id: 'probleme', label: 'Un problème' },
            { id: 'autre', label: 'Autre' },
          ]}
        />
        <label className="feedback-label" htmlFor="feedback-text">
          {kind === 'probleme' ? 'Que s’est-il passé ? Sur quel écran ?' : kind === 'idee' ? 'Votre idée pour l’application' : 'Votre message'}
        </label>
        <textarea
          id="feedback-text"
          className="feedback-text"
          rows={6}
          maxLength={2000}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder={kind === 'probleme' ? 'Ex.\u202f: le programme de samedi ne s’affiche pas' : 'Ex.\u202f: voir les temps de passage sur la courbe'}
        />
        <label className="feedback-label" htmlFor="feedback-contact">
          Pour une réponse (facultatif)
        </label>
        <input
          id="feedback-contact"
          className="feedback-input"
          type="text"
          autoComplete="email"
          maxLength={160}
          value={contact}
          onChange={(e) => setContact(e.target.value)}
          placeholder="Prénom et e-mail ou téléphone"
        />
        <p className="feedback-note">
          Le message est lu par le parent bénévole qui fait l’application (pas par le club), avec la version et le type d’appareil. Inutile
          d’écrire le nom d’un enfant. Gardé un an au plus.
        </p>
      </div>
    </SheetLayout>
  );
}

export function openFeedback() {
  overlay.sheet((close) => <FeedbackSheet close={close} />);
}
