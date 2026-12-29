import { useData } from '../store/store';
import { phoneDigits, phoneLabel } from '../lib/phone';
import { Row, Section } from './ui';

const MESSAGE = (name: string) => `Bonjour ${name}, j’ai une question sur l’application ESN Compétition : `;

/**
 * Personne à contacter pour l'application (WhatsApp, appel) : lue dans la liste chiffrée du club, donc affichée
 * seulement aux familles qui ont la clé ; rien sans clé, en démo ou si le contact est retiré de la liste.
 */
export function AppContact() {
  const contact = useData().settings.club?.contact;
  if (!contact) return null;
  const digits = phoneDigits(contact.phone);
  return (
    <Section title="Une question sur l’application ?" footer={`${contact.name} répond pour l’application. Pour le club, voir ses coordonnées dans l’onglet Club.`}>
      <div className="list">
        <Row
          icon="message"
          iconBg="#1fa855"
          title={`Écrire à ${contact.name} sur WhatsApp`}
          sub="Question, demande, problème"
          href={`https://wa.me/${digits}?text=${encodeURIComponent(MESSAGE(contact.name))}`}
          external
        />
        <Row icon="call" iconBg="#0a84ff" title={`Appeler ${contact.name}`} sub={phoneLabel(contact.phone)} href={`tel:+${digits}`} chevron />
      </div>
    </Section>
  );
}
