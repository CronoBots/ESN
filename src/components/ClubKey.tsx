import { useState } from 'react';
import { keyFromText } from '../lib/clubKey';
import { ensureClub } from '../screens/Club';
import { Icon } from './Icon';
import { overlay } from './ui';

/**
 * Lien d'invitation nécessaire : l'application est réservée aux familles du club. Sur iPhone,
 * l'application installée ne reçoit pas le lien ouvert dans Safari : on le colle ici.
 * `renew` : appareil verrouillé dont la clé n'ouvre plus les fichiers (le club a changé de clé).
 */
export function ClubKeyPrompt({ onOpen, renew = false }: { onOpen?: () => void; renew?: boolean }) {
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  const tryText = async (value: string) => {
    const key = keyFromText(value);
    if (!key) {
      overlay.toast('Ce n’est pas le lien d’invitation du club', '⚠️');
      return;
    }
    setBusy(true);
    const ok = await ensureClub(key);
    setBusy(false);
    if (ok) {
      overlay.toast('Bienvenue dans ESN Compétition', '✅');
      onOpen?.();
    } else overlay.toast(navigator.onLine ? 'Ce lien n’ouvre plus l’application : demandez le lien à jour à un parent du club' : 'Pas de connexion internet', '⚠️');
  };

  const paste = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      if (clip) return void tryText(clip);
    } catch {
      /* presse-papiers refusé : champ à remplir */
    }
    setTyping(true);
  };

  return (
    <div className="club-key">
      <div className="onboard-join" role="status">
        <span className="join-icon" aria-hidden="true">
          <Icon name="link" />
        </span>
        <div>
          {renew ? (
            <>
              <b>Nouveau lien d’invitation à ouvrir</b>
              <span>
                Le club a changé la clé d’accès de l’application, par sécurité : la liste du club a été retirée de cet appareil. Ouvrez
                le nouveau lien d’invitation reçu d’un parent du club ; vos nageurs suivis reviendront tout seuls.
              </span>
            </>
          ) : (
            <>
              <b>Lien d’invitation nécessaire</b>
              <span>
                ESN Compétition est réservée aux familles du club. Ouvrez le lien d’invitation reçu d’un parent du club, ou scannez son QR code.
              </span>
            </>
          )}
        </div>
      </div>
      <button className="btn block" onClick={paste} disabled={busy}>
        <Icon name="link" /> {busy ? 'Ouverture…' : 'Coller le lien d’invitation'}
      </button>
      {typing && (
        <form
          className="club-key-form"
          onSubmit={(e) => {
            e.preventDefault();
            void tryText(text);
          }}
        >
          <input
            className="textinput"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Collez ici le lien reçu"
            aria-label="Lien d’invitation"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            autoFocus
          />
          <button className="btn" type="submit" disabled={busy || !text.trim()}>
            Ouvrir
          </button>
        </form>
      )}
      <p className="club-key-help">
        {renew
          ? 'Lien reçu par WhatsApp ou e-mail : copiez-le, puis touchez « Coller le lien d’invitation ». Inutile de réinstaller l’application.'
          : 'Application déjà installée sur iPhone : copiez le lien reçu (WhatsApp, e-mail…), puis touchez « Coller le lien d’invitation ».'}
      </p>
    </div>
  );
}
